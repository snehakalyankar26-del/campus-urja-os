/**
 * @fileoverview Context-aware deterministic decision engine for CampusUrja OS.
 * Performs room/lab consolidation, MSEDCL ToD solar load shifting, phantom-load
 * detection, fault triage scoring, and campus/national impact forecasting.
 */

import {
  DEFAULT_ROOMS,
  DEFAULT_TARIFF_INR_PER_KWH,
  ENERGY_MODEL_CONSTANTS,
  GRID_CO2_KG_PER_KWH,
  HOURLY_PROFILE_TEMPLATE,
  ISSUE_CATALOG,
  MERGE_CAPACITY_CEILING_RATIO,
  MIN_SOLAR_SHIFT_THRESHOLD_KW,
  SLOT_DURATION_HOURS,
  TIME_SLOTS,
  TOD_SLABS,
  WORKING_DAYS_PER_MONTH,
} from '../data/campusData.mjs';
import {
  clampNumber,
  sanitizeDecisionIds,
  validateContextInput,
  validateImpactInput,
} from './validators.mjs';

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

function getSlotSlab(slotId) {
  const slot = TIME_SLOTS.find((s) => s.id === slotId);
  return TOD_SLABS[slot?.slabId ?? 'normal'];
}

/**
 * Finds safe, accessibility-preserving room/lab merge recommendations.
 * @param {Array<Object>} scaledRooms
 * @param {number} thermalFactor
 * @param {Set<string>} appliedIds
 * @returns {Array<Object>}
 */
function findConsolidationDecisions(scaledRooms, thermalFactor, appliedIds) {
  const decisions = [];
  const consumedIds = new Set();
  const bySlotAndType = new Map();

  for (const room of scaledRooms) {
    if (room.effectivePresent === 0) {
      const wasteKw = computeRoomDemandKw(room, thermalFactor, 0);
      const slab = getSlotSlab(room.slotId);
      const id = `PHANTOM-${room.id}`;
      decisions.push({
        id,
        type: 'phantom_shutdown',
        priorityScore: 94,
        roomId: room.id,
        targetRoomId: null,
        block: room.block,
        title: `Shut down idle ${room.name} (${room.slotId})`,
        rationale: `0 students scheduled, yet HVAC & standby lights pull ${wasteKw} kW.`,
        kwSaved: wasteKw,
        inrSavedPerDay: Number(
          (wasteKw * SLOT_DURATION_HOURS * slab.effectiveTariffInr).toFixed(0)
        ),
        applied: appliedIds.has(id),
      });
      continue;
    }

    if (room.heavyBatchLoad) continue;
    const key = `${room.slotId}::${room.roomType}`;
    const bucket = bySlotAndType.get(key) ?? [];
    bucket.push(room);
    bySlotAndType.set(key, bucket);
  }

  for (const group of bySlotAndType.values()) {
    if (group.length < 2) continue;
    group.sort((a, b) => a.effectivePresent - b.effectivePresent);

    for (let i = 0; i < group.length; i += 1) {
      const donor = group[i];
      if (consumedIds.has(donor.id)) continue;

      for (let j = group.length - 1; j > i; j -= 1) {
        const host = group[j];
        if (consumedIds.has(host.id)) continue;

        const combined = donor.effectivePresent + host.effectivePresent;
        const maxAllowed = Math.floor(host.capacity * MERGE_CAPACITY_CEILING_RATIO);
        const wheelchairOk = !donor.wheelchairAccess || host.wheelchairAccess;

        if (combined <= maxAllowed && wheelchairOk) {
          consumedIds.add(donor.id);
          consumedIds.add(host.id);
          const donorKw = computeRoomDemandKw(donor, thermalFactor, donor.effectivePresent);
          const carryover = donor.equipmentKw * ENERGY_MODEL_CONSTANTS.donorEquipCarryoverRatio;
          const netKwSaved = Number(
            Math.max(ENERGY_MODEL_CONSTANTS.minMergeSavingsKw, donorKw - carryover).toFixed(2)
          );
          const slab = getSlotSlab(donor.slotId);
          const id = `MERGE-${donor.id}-${host.id}`;

          decisions.push({
            id,
            type: 'room_merge',
            priorityScore: 86,
            roomId: donor.id,
            targetRoomId: host.id,
            block: donor.block,
            title: `Merge ${donor.name} → ${host.name} (${donor.slotId})`,
            rationale: `Combined ${combined}/${host.capacity} seats (≤90% comfort cap, accessible). Powers down ${donor.id}.`,
            kwSaved: netKwSaved,
            inrSavedPerDay: Number(
              (netKwSaved * SLOT_DURATION_HOURS * slab.effectiveTariffInr).toFixed(0)
            ),
            applied: appliedIds.has(id),
          });
          break;
        }
      }
    }
  }

  return decisions;
}

/**
 * Flags heavy workshop/GPU loads scheduled during expensive peak ToD tariff
 * and recommends shifting them into the Solar Surplus window (11:00–15:00 IST).
 * @param {Array<Object>} scaledRooms
 * @param {number} thermalFactor
 * @param {number} solarCapacityKw
 * @param {Set<string>} appliedIds
 * @returns {Array<Object>}
 */
function findSolarShiftDecisions(scaledRooms, thermalFactor, solarCapacityKw, appliedIds) {
  if (solarCapacityKw < MIN_SOLAR_SHIFT_THRESHOLD_KW) {
    return [];
  }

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
      priorityScore: 90,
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
 * Adds adaptive HVAC setpoint guidance when ambient temperature exceeds BEE norm.
 * @param {number} ambientTempC
 * @param {Set<string>} appliedIds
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
      priorityScore: 76,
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
    const currentKw = computeRoomDemandKw(room, thermalFactor, effectivePresent);
    return { ...room, effectivePresent, currentKw };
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

  const heavyTotalKw = scaledRooms
    .filter((r) => r.heavyBatchLoad)
    .reduce((sum, r) => sum + r.currentKw, 0);
  const heavyAlignedKw = scaledRooms
    .filter(
      (r) =>
        r.heavyBatchLoad &&
        (r.slotId === '11-13' || r.slotId === '13-15' || appliedSet.has(`SOLAR-${r.id}`))
    )
    .reduce((sum, r) => sum + r.currentKw, 0);
  const solarAlignedPct =
    heavyTotalKw > 0 ? Math.round((heavyAlignedKw / heavyTotalKw) * 100) : 100;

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
  const blockBreakdown = Array.from(blockMap.values()).map((b) => ({
    block: b.block,
    baselineKw: b.baselineKw,
    optimizedKw: Number(Math.max(0, b.baselineKw - b.savedKw).toFixed(2)),
  }));

  const savingsShare = decisions.reduce((sum, d) => sum + d.kwSaved, 0);
  const hourlySeries = HOURLY_PROFILE_TEMPLATE.map((pt) => {
    const demandKw = Number((pt.baselineKw * (0.75 + 0.25 * thermalFactor)).toFixed(1));
    const solarKw = Number((ctx.solarCapacityKw * pt.solarPeakShare).toFixed(1));
    const hourNum = Number(pt.hour.slice(0, 2));
    const activeSavings = hourNum >= 9 && hourNum <= 18 ? savingsShare * 0.72 : savingsShare * 0.15;
    const optimizedKw = Number(Math.max(12, demandKw - activeSavings).toFixed(1));
    return { hour: pt.hour, demandKw, optimizedKw, solarKw };
  });

  return {
    context: ctx,
    thermalFactor,
    decisions,
    summary: {
      totalAvoidableKw,
      projectedMonthlyInrSaved: Math.round(dailyInrSaved * WORKING_DAYS_PER_MONTH),
      appliedMonthlyInrSaved: Math.round(appliedInrSaved * WORKING_DAYS_PER_MONTH),
      solarAlignedPct,
      decisionCount: decisions.length,
    },
    blockBreakdown,
    hourlySeries,
  };
}

/**
 * Rule-based intelligent fault triage engine for QR reports.
 * @param {{ roomId: string, issueId: string, severity: string, reporterId: string, notes?: string }} ticket
 * @param {number} [tariffInr] - Electricity tariff in INR/kWh.
 * @returns {Object} Prioritized ticket with SLA, team assignment, and Green Credits.
 */
export function triageFaultTicket(ticket, tariffInr = DEFAULT_TARIFF_INR_PER_KWH) {
  const issue = ISSUE_CATALOG.find((item) => item.id === ticket.issueId) ?? ISSUE_CATALOG[0];
  const severityMultiplier = { low: 0.75, medium: 1.0, high: 1.35 }[ticket.severity] ?? 1.0;

  const boundedTariff = clampNumber(tariffInr, 2, 25, DEFAULT_TARIFF_INR_PER_KWH);
  const wasteInrPerHour = Number((issue.wasteKw * boundedTariff).toFixed(1));
  const energyImpactScore = Math.min(35, issue.wasteKw * 4.5 + (issue.waterLph > 0 ? 18 : 0));
  const rawScore = issue.safetyWeight * 0.72 * severityMultiplier + energyImpactScore;
  const urgencyScore = Math.min(100, Math.round(rawScore));

  let priority = 'P4-ROUTINE';
  let slaLabel = '24 hrs';
  if (urgencyScore >= 78) {
    priority = 'P1-CRITICAL';
    slaLabel = '15 mins';
  } else if (urgencyScore >= 55) {
    priority = 'P2-HIGH';
    slaLabel = '1 hr';
  } else if (urgencyScore >= 35) {
    priority = 'P3-MEDIUM';
    slaLabel = '4 hrs';
  }

  const tokenSuffix = Math.floor(1000 + Math.random() * 9000);
  const creditsEarned = Math.round(issue.baseCredits * severityMultiplier);

  return {
    token: `CU-2026-${tokenSuffix}`,
    roomId: ticket.roomId,
    issueId: issue.id,
    severity: ticket.severity,
    reporterId: ticket.reporterId,
    notes: ticket.notes || '',
    urgencyScore,
    priority,
    slaLabel,
    assignedTeam: issue.team,
    wasteKw: issue.wasteKw,
    waterLph: issue.waterLph,
    wasteInrPerHour,
    creditsEarned,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Calculates Campus & National Scale Impact metrics using BEE & CEA benchmarks.
 * @param {Object} rawInput - Classrooms, labs, solar kW, tariff INR/kWh, working days.
 * @returns {Object} Monthly/annual savings, CO2 avoided, staff hours, and people reached.
 */
export function calculateCampusImpact(rawInput) {
  const { data } = validateImpactInput(rawInput);

  const classroomKwhSavedDay = data.classrooms * ENERGY_MODEL_CONSTANTS.classroomDailySavedKwh;
  const labKwhSavedDay = data.labs * ENERGY_MODEL_CONSTANTS.labDailySavedKwh;
  const solarShiftBase = Math.min(
    data.solarKw * ENERGY_MODEL_CONSTANTS.solarMaxMultiplier,
    data.labs * ENERGY_MODEL_CONSTANTS.labPeakLoadPerLabKw
  );
  const solarPeakShiftValueDay = solarShiftBase * ENERGY_MODEL_CONSTANTS.solarShiftCaptureRatio;

  const dailyKwhSaved = Number(
    (classroomKwhSavedDay + labKwhSavedDay + solarPeakShiftValueDay).toFixed(2)
  );
  const monthlyKwhSaved = Math.round(dailyKwhSaved * data.workingDays);
  const monthlyInrSaved = Math.round(monthlyKwhSaved * data.tariffInr);
  const annualInrSaved = monthlyInrSaved * 12;
  const monthlyCo2Kg = Math.round(monthlyKwhSaved * GRID_CO2_KG_PER_KWH);
  const staffHoursSavedMonth = Math.round(
    (data.classrooms + data.labs * ENERGY_MODEL_CONSTANTS.labMaintenanceWeight) *
      ENERGY_MODEL_CONSTANTS.staffHoursPerUnitMonth
  );
  const peopleReached =
    data.classrooms * ENERGY_MODEL_CONSTANTS.studentsPerClassroom +
    data.labs * ENERGY_MODEL_CONSTANTS.studentsPerLab;
  const national100CampusesAnnualInr =
    annualInrSaved * ENERGY_MODEL_CONSTANTS.nationalScaleCampusCount;

  return {
    inputs: data,
    dailyKwhSaved,
    monthlyKwhSaved,
    monthlyInrSaved,
    annualInrSaved,
    monthlyCo2Kg,
    staffHoursSavedMonth,
    peopleReached,
    national100CampusesAnnualInr,
  };
}
