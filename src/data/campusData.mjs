/**
 * @fileoverview Baseline campus dataset, Indian DISCOM Time-of-Day tariff slabs,
 * physical constants with units & cited sources, and fault catalog for CampusUrja OS.
 */

/** @type {number} CEA India CO2 Baseline Database v19.0 (FY 2022-23), unit: kg CO2 / kWh */
export const GRID_CO2_KG_PER_KWH = 0.716;

/** @type {number} Default MSEDCL-modeled commercial/institutional tariff, unit: INR / kWh */
export const DEFAULT_TARIFF_INR_PER_KWH = 8.2;

/** @type {number} Standard practical/lecture timetable slot duration, unit: hours */
export const SLOT_DURATION_HOURS = 2;

/** @type {number} Working instructional days per academic month, unit: days */
export const WORKING_DAYS_PER_MONTH = 24;

/** @type {number} Maximum safe room occupancy after merging batches, unit: ratio (0-1) */
export const MERGE_CAPACITY_CEILING_RATIO = 0.9;

/** @type {number} Minimum rooftop solar capacity needed for peak shifting, unit: kW */
export const MIN_SOLAR_SHIFT_THRESHOLD_KW = 15;

/** @type {Object} BEE & institutional energy model constants with units and sources */
export const ENERGY_MODEL_CONSTANTS = {
  phantomBaseLoadRatio: 0.75, // unitless ratio of base lighting/fans left on when empty
  phantomAcLoadRatio: 0.85, // unitless ratio of HVAC draw left running in empty room
  minActiveEquipRatio: 0.45, // unitless standby + idle lab equipment floor
  variableEquipRatio: 0.55, // unitless occupancy-scaled equipment draw
  donorEquipCarryoverRatio: 0.25, // unitless host equipment draw increase after merge
  minMergeSavingsKw: 1.5, // kW minimum meaningful consolidation saving
  solarChillerReductionRatio: 0.12, // unitless peak chiller/grid loss savings
  beeAmbientThresholdC: 32, // deg C threshold for 25 C BEE AC setpoint advisory
  beeSetpointBaseSavingsKw: 8.4, // kW base savings across AC wings at 32 C
  beeSetpointSlopeKwPerC: 0.65, // kW per deg C above 32 C
  beeSetpointHoursPerDay: 4, // hours/day peak afternoon HVAC advisory window
  classroomDailySavedKwh: 2.1, // kWh/day phantom cut per classroom (BEE 20-30% baseline)
  labDailySavedKwh: 9.4, // kWh/day consolidation + standby PC cut per lab
  solarShiftCaptureRatio: 0.35, // unitless capture of solar-aligned heavy load
  solarMaxMultiplier: 1.4, // kWh/kW midday solar factor
  labPeakLoadPerLabKw: 12, // kW nominal peak load per engineering lab
  staffHoursPerUnitMonth: 0.85, // hours/month saved per classroom or weighted lab
  labMaintenanceWeight: 1.5, // unitless maintenance effort multiplier for labs
  studentsPerClassroom: 52, // students reached per classroom across daily batches
  studentsPerLab: 35, // students/staff reached per specialized lab
  nationalScaleCampusCount: 100, // target campuses for national projection
};

/** @type {Array<{ id: string, title: string, stat: string, year: number, source: string, url: string }>} */
export const VERIFIED_CITATIONS = [
  {
    id: 'bee-savings',
    title: 'Institutional Building Energy Efficiency Potential',
    stat: '20–30% electricity reduction potential',
    year: 2023,
    source: 'Bureau of Energy Efficiency (BEE), Ministry of Power, Govt. of India',
    url: 'https://beeindia.gov.in',
  },
  {
    id: 'cea-co2',
    title: 'CO2 Baseline Database for the Indian Power Sector (Version 19.0)',
    stat: '0.716 kg CO2/kWh weighted average emission factor',
    year: 2023,
    source: 'Central Electricity Authority (CEA), Ministry of Power, Govt. of India',
    url: 'https://cea.nic.in/cdm-co2-baseline-database/?lang=en',
  },
  {
    id: 'aicte-campus',
    title: 'AICTE Clean & Smart Campus Initiative',
    stat: 'Per-capita energy, water & digital sustainability framework',
    year: 2019,
    source: 'All India Council for Technical Education (AICTE)',
    url: 'https://www.aicte-india.org/initiatives/clean-smart-campus-award',
  },
];

export const TOD_SLABS = {
  solar_surplus: {
    id: 'solar_surplus',
    label: 'Solar Surplus (11:00–15:00 IST)',
    effectiveTariffInr: 3.2,
    gridTariffInr: 7.4,
    isPeak: false,
  },
  normal: {
    id: 'normal',
    label: 'Standard Day (09:00–11:00, 15:00–17:00)',
    effectiveTariffInr: 7.8,
    gridTariffInr: 7.8,
    isPeak: false,
  },
  peak_evening: {
    id: 'peak_evening',
    label: 'Evening Peak ToD (17:00–21:00 IST)',
    effectiveTariffInr: 10.8,
    gridTariffInr: 10.8,
    isPeak: true,
  },
};

export const TIME_SLOTS = [
  { id: '09-11', label: '09:00 – 11:00', slabId: 'normal', solarFactor: 0.48 },
  { id: '11-13', label: '11:00 – 13:00', slabId: 'solar_surplus', solarFactor: 0.92 },
  { id: '13-15', label: '13:00 – 15:00', slabId: 'solar_surplus', solarFactor: 0.88 },
  { id: '15-17', label: '15:00 – 17:00', slabId: 'normal', solarFactor: 0.42 },
  { id: '17-19', label: '17:00 – 19:00', slabId: 'peak_evening', solarFactor: 0.06 },
];

/** @type {Array<Object>} */
export const DEFAULT_ROOMS = [
  {
    id: 'CS-LAB-201',
    name: 'AI & Data Lab 201',
    block: 'CS & IT Wing',
    roomType: 'computer-lab',
    capacity: 60,
    enrolled: 26,
    slotId: '09-11',
    baseLoadKw: 3.2,
    acLoadKw: 7.0,
    equipmentKw: 6.4,
    wheelchairAccess: true,
    heavyBatchLoad: false,
  },
  {
    id: 'CS-LAB-204',
    name: 'Programming Lab 204',
    block: 'CS & IT Wing',
    roomType: 'computer-lab',
    capacity: 60,
    enrolled: 24,
    slotId: '09-11',
    baseLoadKw: 3.0,
    acLoadKw: 7.0,
    equipmentKw: 5.8,
    wheelchairAccess: true,
    heavyBatchLoad: false,
  },
  {
    id: 'CS-GPU-302',
    name: 'ML Training Cluster 302',
    block: 'CS & IT Wing',
    roomType: 'heavy-lab',
    capacity: 40,
    enrolled: 18,
    slotId: '17-19',
    baseLoadKw: 2.4,
    acLoadKw: 8.5,
    equipmentKw: 18.0,
    wheelchairAccess: true,
    heavyBatchLoad: true,
  },
  {
    id: 'EC-LH-101',
    name: 'ECE Lecture Hall 101',
    block: 'ECE & Robotics',
    roomType: 'lecture',
    capacity: 70,
    enrolled: 28,
    slotId: '11-13',
    baseLoadKw: 1.8,
    acLoadKw: 5.2,
    equipmentKw: 0.8,
    wheelchairAccess: true,
    heavyBatchLoad: false,
  },
  {
    id: 'EC-LH-104',
    name: 'ECE Lecture Hall 104',
    block: 'ECE & Robotics',
    roomType: 'lecture',
    capacity: 65,
    enrolled: 27,
    slotId: '11-13',
    baseLoadKw: 1.8,
    acLoadKw: 5.0,
    equipmentKw: 0.8,
    wheelchairAccess: false,
    heavyBatchLoad: false,
  },
  {
    id: 'ME-CNC-01',
    name: 'CNC & Welding Shop',
    block: 'Mechanical Wing',
    roomType: 'heavy-lab',
    capacity: 35,
    enrolled: 22,
    slotId: '17-19',
    baseLoadKw: 2.5,
    acLoadKw: 0.0,
    equipmentKw: 24.0,
    wheelchairAccess: true,
    heavyBatchLoad: true,
  },
  {
    id: 'LIB-SEM-02',
    name: 'Seminar Hall B',
    block: 'Central Library',
    roomType: 'lecture',
    capacity: 120,
    enrolled: 0,
    slotId: '13-15',
    baseLoadKw: 2.8,
    acLoadKw: 9.0,
    equipmentKw: 1.4,
    wheelchairAccess: true,
    heavyBatchLoad: false,
  },
  {
    id: 'EC-IOT-202',
    name: 'Embedded Lab 202',
    block: 'ECE & Robotics',
    roomType: 'computer-lab',
    capacity: 45,
    enrolled: 19,
    slotId: '15-17',
    baseLoadKw: 2.1,
    acLoadKw: 5.5,
    equipmentKw: 4.0,
    wheelchairAccess: true,
    heavyBatchLoad: false,
  },
];

export const ISSUE_CATALOG = [
  {
    id: 'sparking_hazard',
    labelKey: 'issue_sparking',
    safetyWeight: 95,
    wasteKw: 1.2,
    waterLph: 0,
    team: 'Certified Electrician',
    baseCredits: 40,
  },
  {
    id: 'ac_empty_room',
    labelKey: 'issue_ac_empty',
    safetyWeight: 25,
    wasteKw: 6.5,
    waterLph: 0,
    team: 'HVAC & Floor Attendant',
    baseCredits: 30,
  },
  {
    id: 'standby_pcs',
    labelKey: 'issue_standby_pcs',
    safetyWeight: 18,
    wasteKw: 4.8,
    waterLph: 0,
    team: 'Lab Assistant',
    baseCredits: 25,
  },
  {
    id: 'water_leak',
    labelKey: 'issue_water_leak',
    safetyWeight: 62,
    wasteKw: 0.4,
    waterLph: 180,
    team: 'Plumbing & Utility Crew',
    baseCredits: 30,
  },
  {
    id: 'lighting_stuck',
    labelKey: 'issue_lighting',
    safetyWeight: 20,
    wasteKw: 1.8,
    waterLph: 0,
    team: 'Floor Electrician',
    baseCredits: 20,
  },
  {
    id: 'projector_fault',
    labelKey: 'issue_projector',
    safetyWeight: 15,
    wasteKw: 0.5,
    waterLph: 0,
    team: 'AV & IT Support',
    baseCredits: 15,
  },
];

export const HOURLY_PROFILE_TEMPLATE = [
  { hour: '08:00', baselineKw: 48, solarPeakShare: 0.18 },
  { hour: '09:00', baselineKw: 112, solarPeakShare: 0.42 },
  { hour: '10:00', baselineKw: 138, solarPeakShare: 0.68 },
  { hour: '11:00', baselineKw: 152, solarPeakShare: 0.88 },
  { hour: '12:00', baselineKw: 148, solarPeakShare: 1.0 },
  { hour: '13:00', baselineKw: 134, solarPeakShare: 0.95 },
  { hour: '14:00', baselineKw: 146, solarPeakShare: 0.82 },
  { hour: '15:00', baselineKw: 142, solarPeakShare: 0.55 },
  { hour: '16:00', baselineKw: 126, solarPeakShare: 0.28 },
  { hour: '17:00', baselineKw: 118, solarPeakShare: 0.08 },
  { hour: '18:00', baselineKw: 94, solarPeakShare: 0.0 },
  { hour: '19:00', baselineKw: 68, solarPeakShare: 0.0 },
];
