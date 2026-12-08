/**
 * @fileoverview Context-aware deterministic optimization engine for CampusUrja OS.
 * Performs room/lab consolidation, MSEDCL ToD solar load shifting, and phantom-load detection,
 * and re-exports triage and impact modules for unified domain access.
 */

import {
  DEFAULT_ROOMS,
  ENERGY_MODEL_CONSTANTS,
  HOURLY_PROFILE_TEMPLATE,
  MERGE_CAPACITY_CEILING_RATIO,
  MIN_SOLAR_SHIFT_THRESHOLD_KW,
  PRIORITY_SCORES,
  SLOT_DURATION_HOURS,
  TIME_SLOTS,
  TOD_SLABS,
  WORKING_DAYS_PER_MONTH,
} from '../data/campusData.mjs';
import { sanitizeDecisionIds, validateContextInput } from './validators.mjs';

export { calculateCampusImpact } from './impact.mjs';
export { triageFaultTicket } from './triage.mjs';

const THERMAL_COOL_THRESHOLD_C = 24;
const THERMAL_MODERATE_THRESHOLD_C = 30;
const THERMAL_WARM_THRESHOLD_C = 36;
const THERMAL_COOL_FACTOR = 0.35;
const THERMAL_MODERATE_FACTOR = 0.72;
const THERMAL_WARM_FACTOR = 1.0;
const THERMAL_MAX_FACTOR = 1.28;
const THERMAL_SLOPE_PER_C = 0.035;

/**
 * Computes thermal AC multiplier based on ambient temperature in India.
 * @param {number} ambientTempC - Ambient dry-bulb temperature in degrees Celsius.
 * @returns {number} Dimensionless HVAC load multiplier.
 */
export function computeThermalFactor(ambientTempC) {
  if (ambientTempC <= THERMAL_COOL_THRESHOLD_C) return THERMAL_COOL_FACTOR;
  if (ambientTempC <= THERMAL_MODERATE_THRESHOLD_C) return THERMAL_MODERATE_FACTOR;
  if (ambientTempC <= THERMAL_WARM_THRESHOLD_C) return THERMAL_WARM_FACTOR;
  const elevated =
    THERMAL_WARM_FACTOR + (ambientTempC - THERMAL_WARM_THRESHOLD_C) * THERMAL_SLOPE_PER_C;
  return Number(Math.min(THERMAL_MAX_FACTOR, elevated).toFixed(2));
}

/**
 * Computes effective room kW demand given thermal and attendance context.
 * @param {Object} room - Room/lab descriptor with base, AC, and equipment kW ratings.
 * @param {number} thermalFactor - Dimensionless thermal multiplier.
 * @param {number} effectivePresent - Estimated headcount in the room.
 * @returns {number} Estimated electrical load in kW.
 */
export function computeRoomDemandKw(room, thermalFactor, effectivePresent) {
  if (effectivePresent === 0) {
    const phantomBase = room.baseLoadKw * ENERGY_MODEL_CONSTANTS.phantomBaseLoadRatio;
    const phantomAc = room.acLoadKw * ENERGY_MODEL_CONSTANTS.phantomAcLoadRatio * thermalFactor;
    return Number((phantomBase + phantomAc).toFixed(2));
  }
  const occupancyRatio = Math.min(1, effectivePresent / Math.max(1, room.capacity));
  const equipmentActive =
    room.equipmentKw *
    (ENERGY_MODEL_CONSTANTS.minActiveEquipRatio +
      ENERGY_MODEL_CONSTANTS.variableEquipRatio * occupancyRatio);
  const acActive = room.acLoadKw * thermalFactor;
  return Number((room.baseLoadKw + acActive + equipmentActive).toFixed(2));
}

/**
 * Resolves the Time-of-Day tariff slab for a given timetable slot ID.
 * @param {string} slotId - Slot identifier (e.g. '09-11').
 * @returns {Object} Tariff slab metadata.
 */
function getSlotSlab(slotId) {
  const slot = TIME_SLOTS.find((s) => s.id === slotId);
  return TOD_SLABS[slot?.slabId ?? 'normal'];
}

/**
 * Builds an idle-room phantom-load shutdown recommendation.
 * @param {Object} room - Scaled room object with zero attendees.
 * @param {number} thermalFactor - Dimensionless HVAC multiplier.
 * @param {Set<string>} appliedIds - Currently applied decision IDs.
 * @returns {Object} Phantom shutdown decision object.
 */
function createPhantomDecision(room, thermalFactor, appliedIds) {
  const wasteKw = computeRoomDemandKw(room, thermalFactor, 0);
  const slab = getSlotSlab(room.slotId);
  const id = `PHANTOM-${room.id}`;
  return {
    id,
    type: 'phantom_shutdown',
    priorityScore: PRIORITY_SCORES.phantomShutdown,
    roomId: room.id,
    targetRoomId: null,
    block: room.block,
    title: `Shut down idle ${room.name} (${room.slotId})`,
    rationale: `0 students scheduled, yet HVAC & standby lights pull ${wasteKw} kW.`,
    kwSaved: wasteKw,
    inrSavedPerDay: Number((wasteKw * SLOT_DURATION_HOURS * slab.effectiveTariffInr).toFixed(0)),
    applied: appliedIds.has(id),
  };
}

/**
 * Evaluates whether donor room can safely merge into host room.
 * @param {Object} donor - Smaller-attendance room to power down.
 * @param {Object} host - Destination room absorbing donor batch.
 * @param {number} thermalFactor - Dimensionless HVAC multiplier.
 * @param {Set<string>} appliedIds - Currently applied decision IDs.
 * @returns {Object | null} Merge decision or null if capacity/accessibility fails.
 */
function buildMergeDecision(donor, host, thermalFactor, appliedIds) {
  const combined = donor.effectivePresent + host.effectivePresent;
  const maxAllowed = Math.floor(host.capacity * MERGE_CAPACITY_CEILING_RATIO);
  const wheelchairOk = !donor.wheelchairAccess || host.wheelchairAccess;
  if (combined > maxAllowed || !wheelchairOk) return null;

  const donorKw = computeRoomDemandKw(donor, thermalFactor, donor.effectivePresent);
  const carryover = donor.equipmentKw * ENERGY_MODEL_CONSTANTS.donorEquipCarryoverRatio;
  const netKwSaved = Number(
    Math.max(ENERGY_MODEL_CONSTANTS.minMergeSavingsKw, donorKw - carryover).toFixed(2)
  );
  const slab = getSlotSlab(donor.slotId);
  const id = `MERGE-${donor.id}-${host.id}`;

  return {
    id,
    type: 'room_merge',
    priorityScore: PRIORITY_SCORES.roomMerge,
    roomId: donor.id,
    targetRoomId: host.id,
    block: donor.block,
    title: `Merge ${donor.name} → ${host.name} (${donor.slotId})`,
    rationale: `Combined ${combined}/${host.capacity} seats (≤90% comfort cap, accessible). Powers down ${donor.id}.`,
    kwSaved: netKwSaved,
    inrSavedPerDay: Number((netKwSaved * SLOT_DURATION_HOURS * slab.effectiveTariffInr).toFixed(0)),
    applied: appliedIds.has(id),
  };
}

/**
 * Greedily pairs smallest and largest compatible rooms in a slot bucket.
 * @param {Array<Object>} group - Compatible rooms sharing slotId and roomType.
 * @param {Set<string>} consumedIds - Rooms already merged in this cycle.
 * @param {number} thermalFactor - Dimensionless HVAC multiplier.
 * @param {Set<string>} appliedIds - Currently applied decision IDs.
 * @returns {Array<Object>} Generated merge decisions.
 */
function pairSlotGroup(group, consumedIds, thermalFactor, appliedIds) {
  const decisions = [];
  group.sort((a, b) => a.effectivePresent - b.effectivePresent);

  for (let i = 0; i < group.length; i += 1) {
    const donor = group[i];
    if (consumedIds.has(donor.id)) continue;

    for (let j = group.length - 1; j > i; j -= 1) {
      const host = group[j];
      if (consumedIds.has(host.id)) continue;

      const decision = buildMergeDecision(donor, host, thermalFactor, appliedIds);
      if (!decision) continue;

      consumedIds.add(donor.id);
      consumedIds.add(host.id);
      decisions.push(decision);
      break;
    }
  }
  return decisions;
}

/**
 * Finds phantom shutdowns and safe, accessibility-preserving room/lab merges.
 * @param {Array<Object>} scaledRooms - Rooms with effectivePresent and currentKw.
 * @param {number} thermalFactor - Dimensionless HVAC multiplier.
 * @param {Set<string>} appliedIds - Applied decision IDs.
 * @returns {Array<Object>}
 */
function findConsolidationDecisions(scaledRooms, thermalFactor, appliedIds) {
  const decisions = [];
  const consumedIds = new Set();
  const bySlotAndType = new Map();

  for (const room of scaledRooms) {
    if (room.effectivePresent === 0) {
      decisions.push(createPhantomDecision(room, thermalFactor, appliedIds));
      continue;
    }
    if (room.heavyBatchLoad) continue;
    const key = `${room.slotId}::${room.roomType}`;
    const bucket = bySlotAndType.get(key) ?? [];
    bucket.push(room);
    bySlotAndType.set(key, bucket);
  }

  for (const group of bySlotAndType.values()) {
    if (group.length >= 2) {
      decisions.push(...pairSlotGroup(group, consumedIds, thermalFactor, appliedIds));
    }
  }

  return decisions;
}

/**
 * Recommends shifting evening peak heavy batches into midday rooftop solar hours.
 * @param {Array<Object>} scaledRooms - Rooms with effectivePresent and currentKw.
 * @param {number} thermalFactor - Dimensionless HVAC multiplier.
 * @param {number} solarCapacityKw - Campus rooftop solar capacity in kW.
 * @param {Set<string>} appliedIds - Applied decision IDs.
 * @returns {Array<Object>}
 */
function findSolarShiftDecisions(scaledRooms, thermalFactor, solarCapacityKw, appliedIds) {
  if (solarCapacityKw < MIN_SOLAR_SHIFT_THRESHOLD_KW) return [];

  const decisions = [];
  const peakTariff = TOD_SLABS.peak_evening.effectiveTariffInr;
  const solarTariff = TOD_SLABS.solar_surplus.effectiveTariffInr;

  for (const room of scaledRooms) {
    if (!room.heavyBatchLoad || room.slotId !== '17-19') continue;
    const kwLoad = computeRoomDemandKw(room, thermalFactor, room.effectivePresent);
    const dailyInrSaved = Number(
      (kwLoad * SLOT_DURATION_HOURS * (peakTariff - solarTariff)).toFixed(0)
    );
    const id = `SOLAR-${room.id}`;

    decisions.push({
      id,
      type: 'solar_shift',
      priorityScore: PRIORITY_SCORES.solarShift,
      roomId: room.id,
      targetRoomId: '13-15',
      block: room.block,
      title: `Shift ${room.name} from 17:00 Peak → 13:00 Solar`,
      rationale: `Moves ${kwLoad} kW batch out of ₹${peakTariff}/kWh ToD peak into rooftop solar surplus (₹${solarTariff}/kWh).`,
      kwSaved: Number((kwLoad * ENERGY_MODEL_CONSTANTS.solarChillerReductionRatio).toFixed(2)),
      peakShiftedKw: kwLoad,
      inrSavedPerDay: dailyInrSaved,
      applied: appliedIds.has(id),
    });
  }

  return decisions;
}

/**
 * Generates adaptive BEE 25°C HVAC setpoint advisory during hot ambient conditions.
 * @param {number} ambientTempC - Ambient temperature in Celsius.
 * @param {Set<string>} appliedIds - Applied decision IDs.
 * @returns {Array<Object>}
 */
function buildThermalAdvisory(ambientTempC, appliedIds) {
  if (ambientTempC < ENERGY_MODEL_CONSTANTS.beeAmbientThresholdC) return [];
  const id = 'HVAC-SETPOINT-25C';
  const deltaC = ambientTempC - ENERGY_MODEL_CONSTANTS.beeAmbientThresholdC;
  const kwSaved = Number(
    (
      ENERGY_MODEL_CONSTANTS.beeSetpointBaseSavingsKw +
      deltaC * ENERGY_MODEL_CONSTANTS.beeSetpointSlopeKwPerC
    ).toFixed(2)
  );
  const dailyInr = Number(
    (
      kwSaved *
      ENERGY_MODEL_CONSTANTS.beeSetpointHoursPerDay *
      TOD_SLABS.normal.effectiveTariffInr
    ).toFixed(0)
  );

  return [
    {
      id,
      type: 'hvac_setpoint',
      priorityScore: PRIORITY_SCORES.hvacSetpoint,
      roomId: 'ALL-AC-WINGS',
      targetRoomId: null,
      block: 'CS & IT Wing',
      title: 'Lock Campus AC Setpoint at 25°C (BEE Norm)',
      rationale: `At ${ambientTempC}°C ambient, shifting from 21°C to 25°C + ceiling fans cuts compressor draw ~18%.`,
      kwSaved,
      inrSavedPerDay: dailyInr,
      applied: appliedIds.has(id),
    },
  ];
}

/**
 * Aggregates baseline vs. optimized kW across each campus academic block.
 * @param {Array<Object>} scaledRooms - Rooms with currentKw.
 * @param {Array<Object>} decisions - Active optimization decisions.
 * @returns {Array<{ block: string, baselineKw: number, optimizedKw: number }>}
 */
function buildBlockBreakdown(scaledRooms, decisions) {
  const blockMap = new Map();
  for (const room of scaledRooms) {
    const entry = blockMap.get(room.block) ?? { block: room.block, baselineKw: 0, savedKw: 0 };
    entry.baselineKw = Number((entry.baselineKw + room.currentKw).toFixed(2));
    blockMap.set(room.block, entry);
  }
  for (const d of decisions) {
    const entry = blockMap.get(d.block);
    if (entry) {
      entry.savedKw = Number(Math.min(entry.baselineKw, entry.savedKw + d.kwSaved).toFixed(2));
    }
  }
  return Array.from(blockMap.values()).map((b) => ({
    block: b.block,
    baselineKw: b.baselineKw,
    optimizedKw: Number(Math.max(0, b.baselineKw - b.savedKw).toFixed(2)),
  }));
}

/**
 * Generates the 12-hour demand, optimized load, and solar generation series.
 * @param {{ solarCapacityKw: number }} ctx - Validated campus context.
 * @param {number} thermalFactor - Dimensionless HVAC multiplier.
 * @param {Array<Object>} decisions - Active optimization decisions.
 * @returns {Array<{ hour: string, demandKw: number, optimizedKw: number, solarKw: number }>}
 */
function buildHourlySeries(ctx, thermalFactor, decisions) {
  const savingsShare = decisions.reduce((sum, d) => sum + d.kwSaved, 0);
  const {
    hourlyBaseDemandWeight,
    hourlyThermalDemandWeight,
    hourlyActiveStartHour,
    hourlyActiveEndHour,
    hourlyActiveSavingsShare,
    hourlyIdleSavingsShare,
    minBaseCampusLoadKw,
  } = ENERGY_MODEL_CONSTANTS;

  return HOURLY_PROFILE_TEMPLATE.map((pt) => {
    const demandKw = Number(
      (
        pt.baselineKw *
        (hourlyBaseDemandWeight + hourlyThermalDemandWeight * thermalFactor)
      ).toFixed(1)
    );
    const solarKw = Number((ctx.solarCapacityKw * pt.solarPeakShare).toFixed(1));
    const hourNum = Number(pt.hour.slice(0, 2));
    const isCampusActive = hourNum >= hourlyActiveStartHour && hourNum <= hourlyActiveEndHour;
    const activeSavings = isCampusActive
      ? savingsShare * hourlyActiveSavingsShare
      : savingsShare * hourlyIdleSavingsShare;
    const optimizedKw = Number(Math.max(minBaseCampusLoadKw, demandKw - activeSavings).toFixed(1));
    return { hour: pt.hour, demandKw, optimizedKw, solarKw };
  });
}

/**
 * Calculates percentage of heavy lab kW aligned with solar surplus hours.
 * @param {Array<Object>} scaledRooms - Rooms with heavyBatchLoad metadata.
 * @param {Set<string>} appliedSet - Applied decision IDs.
 * @returns {number} Alignment percentage (0-100).
 */
function computeSolarAlignmentPct(scaledRooms, appliedSet) {
  let heavyTotalKw = 0;
  let heavyAlignedKw = 0;
  for (const r of scaledRooms) {
    if (!r.heavyBatchLoad) continue;
    heavyTotalKw += r.currentKw;
    const isSolarSlot = r.slotId === '11-13' || r.slotId === '13-15';
    if (isSolarSlot || appliedSet.has(`SOLAR-${r.id}`)) {
      heavyAlignedKw += r.currentKw;
    }
  }
  return heavyTotalKw > 0 ? Math.round((heavyAlignedKw / heavyTotalKw) * 100) : 100;
}

/**
 * Main context-aware campus optimizer.
 * @param {Object} rawContext - Ambient temp (C), rooftop solar (kW), attendance (%).
 * @param {Array<string>} [appliedDecisionIds] - Validated decision IDs toggled by user.
 * @param {Array<Object>} [rooms] - Optional custom campus room catalog.
 * @returns {Object} Optimization summary, decision list, block breakdown, and hourly curve.
 */
export function optimizeCampus(rawContext, appliedDecisionIds = [], rooms = DEFAULT_ROOMS) {
  const { data: ctx } = validateContextInput(rawContext);
  const appliedSet = new Set(sanitizeDecisionIds(appliedDecisionIds));
  const thermalFactor = computeThermalFactor(ctx.ambientTempC);

  const scaledRooms = rooms.map((room) => {
    const effectivePresent =
      room.enrolled === 0 ? 0 : Math.max(1, Math.round((room.enrolled * ctx.attendancePct) / 100));
    return {
      ...room,
      effectivePresent,
      currentKw: computeRoomDemandKw(room, thermalFactor, effectivePresent),
    };
  });

  const decisions = [
    ...findConsolidationDecisions(scaledRooms, thermalFactor, appliedSet),
    ...findSolarShiftDecisions(scaledRooms, thermalFactor, ctx.solarCapacityKw, appliedSet),
    ...buildThermalAdvisory(ctx.ambientTempC, appliedSet),
  ].sort((a, b) => b.priorityScore - a.priorityScore);

  const totalAvoidableKw = Number(
    decisions.reduce((sum, item) => sum + item.kwSaved, 0).toFixed(2)
  );
  const dailyInrSaved = decisions.reduce((sum, item) => sum + item.inrSavedPerDay, 0);
  const appliedInrSaved = decisions
    .filter((d) => d.applied)
    .reduce((sum, d) => sum + d.inrSavedPerDay, 0);

  return {
    context: ctx,
    thermalFactor,
    decisions,
    summary: {
      totalAvoidableKw,
      projectedMonthlyInrSaved: Math.round(dailyInrSaved * WORKING_DAYS_PER_MONTH),
      appliedMonthlyInrSaved: Math.round(appliedInrSaved * WORKING_DAYS_PER_MONTH),
      solarAlignedPct: computeSolarAlignmentPct(scaledRooms, appliedSet),
      decisionCount: decisions.length,
    },
    blockBreakdown: buildBlockBreakdown(scaledRooms, decisions),
    hourlySeries: buildHourlySeries(ctx, thermalFactor, decisions),
  };
}
