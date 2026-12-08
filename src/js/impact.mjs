/**
 * @fileoverview Campus and national scale impact calculator grounded in BEE and CEA benchmarks.
 */

import { ENERGY_MODEL_CONSTANTS, GRID_CO2_KG_PER_KWH } from '../data/campusData.mjs';
import { validateImpactInput } from './validators.mjs';

const MONTHS_PER_YEAR = 12;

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
  const annualInrSaved = monthlyInrSaved * MONTHS_PER_YEAR;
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
