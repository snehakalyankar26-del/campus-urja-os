/**
 * @fileoverview Strict input validation and sanitization utilities shared between
 * the browser UI and Netlify serverless function.
 */

const SAFE_ROOM_ID_RE = /^[A-Z0-9-]{3,24}$/;
const SAFE_REPORTER_RE = /^[a-zA-Z0-9._\-\s@/]{2,40}$/;
const SAFE_DECISION_ID_RE = /^(PHANTOM|MERGE|SOLAR|HVAC)-[A-Z0-9-]{3,40}$/;

/**
 * Escapes HTML special characters to prevent XSS if rendered inside markup.
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Clamps a numeric input into [min, max], returning fallback if invalid.
 * @param {unknown} raw
 * @param {number} min
 * @param {number} max
 * @param {number} fallback
 * @returns {number}
 */
export function clampNumber(raw, min, max, fallback) {
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, num));
}

/**
 * Filters and validates applied optimization decision IDs against whitelist pattern.
 * @param {unknown} ids
 * @returns {string[]}
 */
export function sanitizeDecisionIds(ids) {
  if (!Array.isArray(ids)) return [];
  const cleaned = [];
  for (const item of ids) {
    if (typeof item === 'string' && SAFE_DECISION_ID_RE.test(item)) {
      cleaned.push(item);
      if (cleaned.length >= 50) break;
    }
  }
  return cleaned;
}

/**
 * Validates live campus context parameters.
 * @param {Record<string, unknown>} input
 * @returns {{ valid: boolean, data: { ambientTempC: number, solarCapacityKw: number, attendancePct: number }, errors: string[] }}
 */
export function validateContextInput(input) {
  const errors = [];
  if (!input || typeof input !== 'object') {
    return {
      valid: false,
      data: { ambientTempC: 34, solarCapacityKw: 95, attendancePct: 72 },
      errors: ['Context payload must be a JSON object.'],
    };
  }

  const ambientTempC = Number(input.ambientTempC);
  const solarCapacityKw = Number(input.solarCapacityKw);
  const attendancePct = Number(input.attendancePct);

  if (!Number.isFinite(ambientTempC) || ambientTempC < 12 || ambientTempC > 52) {
    errors.push('Ambient temperature must be between 12°C and 52°C.');
  }
  if (!Number.isFinite(solarCapacityKw) || solarCapacityKw < 0 || solarCapacityKw > 1000) {
    errors.push('Solar capacity must be between 0 kW and 1000 kW.');
  }
  if (!Number.isFinite(attendancePct) || attendancePct < 10 || attendancePct > 100) {
    errors.push('Attendance factor must be between 10% and 100%.');
  }

  return {
    valid: errors.length === 0,
    data: {
      ambientTempC: clampNumber(ambientTempC, 12, 52, 34),
      solarCapacityKw: clampNumber(solarCapacityKw, 0, 1000, 95),
      attendancePct: clampNumber(attendancePct, 10, 100, 72),
    },
    errors,
  };
}

/**
 * Validates a QR maintenance / phantom-load report submission.
 * @param {Record<string, unknown>} payload
 * @param {Set<string>} allowedRoomIds
 * @param {Set<string>} allowedIssueIds
 * @returns {{ valid: boolean, errors: string[], sanitized: Object|null }}
 */
export function validateTicketInput(payload, allowedRoomIds, allowedIssueIds) {
  const errors = [];
  if (!payload || typeof payload !== 'object') {
    return { valid: false, errors: ['Invalid ticket payload.'], sanitized: null };
  }

  const roomId = String(payload.roomId ?? '')
    .trim()
    .toUpperCase();
  const issueId = String(payload.issueId ?? '').trim();
  const severity = String(payload.severity ?? '')
    .trim()
    .toLowerCase();
  const reporterId = String(payload.reporterId ?? '').trim();
  const notes = escapeHtml(
    String(payload.notes ?? '')
      .trim()
      .slice(0, 220)
  );

  if (!SAFE_ROOM_ID_RE.test(roomId) || (allowedRoomIds.size > 0 && !allowedRoomIds.has(roomId))) {
    errors.push('Select a valid campus room code.');
  }
  if (!allowedIssueIds.has(issueId)) {
    errors.push('Select a valid issue category.');
  }
  if (!['low', 'medium', 'high'].includes(severity)) {
    errors.push('Severity must be low, medium, or high.');
  }
  if (!SAFE_REPORTER_RE.test(reporterId)) {
    errors.push('Campus ID/Role must be 2–40 safe alphanumeric characters.');
  }

  if (errors.length > 0) {
    return { valid: false, errors, sanitized: null };
  }

  return {
    valid: true,
    errors: [],
    sanitized: {
      roomId,
      issueId,
      severity,
      reporterId,
      notes,
    },
  };
}

/**
 * Validates Impact Calculator inputs.
 * @param {Record<string, unknown>} input
 * @returns {{ valid: boolean, data: { classrooms: number, labs: number, solarKw: number, tariffInr: number, workingDays: number }, errors: string[] }}
 */
export function validateImpactInput(input) {
  if (!input || typeof input !== 'object') {
    return {
      valid: false,
      data: { classrooms: 36, labs: 14, solarKw: 95, tariffInr: 8.2, workingDays: 24 },
      errors: ['Impact parameters must be an object.'],
    };
  }

  const errors = [];
  const classrooms = Number(input.classrooms);
  const labs = Number(input.labs);
  const solarKw = Number(input.solarKw);
  const tariffInr = Number(input.tariffInr);
  const workingDays = Number(input.workingDays);

  if (!Number.isFinite(classrooms) || classrooms < 1 || classrooms > 500) {
    errors.push('Classrooms must be between 1 and 500.');
  }
  if (!Number.isFinite(labs) || labs < 0 || labs > 200) {
    errors.push('Labs must be between 0 and 200.');
  }
  if (!Number.isFinite(solarKw) || solarKw < 0 || solarKw > 2000) {
    errors.push('Solar kW must be between 0 and 2000.');
  }
  if (!Number.isFinite(tariffInr) || tariffInr < 2 || tariffInr > 25) {
    errors.push('Tariff must be between ₹2 and ₹25 per kWh.');
  }
  if (!Number.isFinite(workingDays) || workingDays < 1 || workingDays > 31) {
    errors.push('Working days must be between 1 and 31.');
  }

  return {
    valid: errors.length === 0,
    data: {
      classrooms: clampNumber(classrooms, 1, 500, 36),
      labs: clampNumber(labs, 0, 200, 14),
      solarKw: clampNumber(solarKw, 0, 2000, 95),
      tariffInr: clampNumber(tariffInr, 2, 25, 8.2),
      workingDays: clampNumber(workingDays, 1, 31, 24),
    },
    errors,
  };
}
