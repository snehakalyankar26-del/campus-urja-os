/**
 * @fileoverview Rule-based fault triage engine for QR maintenance reports.
 * Scores urgency from safety hazard weight, severity, and hourly resource waste.
 */

import { DEFAULT_TARIFF_INR_PER_KWH, ISSUE_CATALOG, PRIORITY_SCORES } from '../data/campusData.mjs';
import { clampNumber } from './validators.mjs';

const SEVERITY_MULTIPLIERS = { low: 0.75, medium: 1.0, high: 1.35 };
const TOKEN_MIN = 1000;
const TOKEN_SPAN = 9000;

/**
 * Generates a 4-digit pseudo-random suffix using Web Crypto when available.
 * @returns {number} Integer in [1000, 9999].
 */
function generateTokenSuffix() {
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const buffer = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buffer);
    return TOKEN_MIN + (buffer[0] % TOKEN_SPAN);
  }
  return Math.floor(TOKEN_MIN + Math.random() * TOKEN_SPAN);
}

/**
 * Maps numeric urgency score (0-100) to priority tier and target SLA.
 * @param {number} urgencyScore - Computed composite urgency score.
 * @returns {{ priority: string, slaLabel: string }}
 */
function mapUrgencyToSla(urgencyScore) {
  if (urgencyScore >= PRIORITY_SCORES.triageCriticalThreshold) {
    return { priority: 'P1-CRITICAL', slaLabel: '15 mins' };
  }
  if (urgencyScore >= PRIORITY_SCORES.triageHighThreshold) {
    return { priority: 'P2-HIGH', slaLabel: '1 hr' };
  }
  if (urgencyScore >= PRIORITY_SCORES.triageMediumThreshold) {
    return { priority: 'P3-MEDIUM', slaLabel: '4 hrs' };
  }
  return { priority: 'P4-ROUTINE', slaLabel: '24 hrs' };
}

/**
 * Scores and routes a validated QR maintenance report.
 * @param {{ roomId: string, issueId: string, severity: string, reporterId: string, notes?: string }} ticket
 * @param {number} [tariffInr] - Electricity tariff in INR/kWh.
 * @returns {Object} Prioritized ticket with SLA, team assignment, and Green Credits.
 */
export function triageFaultTicket(ticket, tariffInr = DEFAULT_TARIFF_INR_PER_KWH) {
  const issue = ISSUE_CATALOG.find((item) => item.id === ticket.issueId) ?? ISSUE_CATALOG[0];
  const severityMultiplier = SEVERITY_MULTIPLIERS[ticket.severity] ?? 1.0;

  const boundedTariff = clampNumber(tariffInr, 2, 25, DEFAULT_TARIFF_INR_PER_KWH);
  const wasteInrPerHour = Number((issue.wasteKw * boundedTariff).toFixed(1));
  const waterBonus = issue.waterLph > 0 ? PRIORITY_SCORES.triageWaterBonus : 0;
  const energyImpactScore = Math.min(
    PRIORITY_SCORES.triageMaxEnergyImpact,
    issue.wasteKw * PRIORITY_SCORES.triageWasteKwMultiplier + waterBonus
  );
  const urgencyScore = Math.min(
    100,
    Math.round(
      issue.safetyWeight * PRIORITY_SCORES.triageSafetyWeightShare * severityMultiplier +
        energyImpactScore
    )
  );
  const { priority, slaLabel } = mapUrgencyToSla(urgencyScore);

  return {
    token: `CU-2026-${generateTokenSuffix()}`,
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
    creditsEarned: Math.round(issue.baseCredits * severityMultiplier),
    createdAt: new Date().toISOString(),
  };
}
