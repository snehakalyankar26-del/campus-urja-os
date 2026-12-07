/**
 * @fileoverview Strict input validation and sanitization utilities shared between
 * the browser UI and Netlify serverless function.
 */

const SAFE_ROOM_ID_RE = /^[A-Z0-9-]{3,24}$/;
const SAFE_REPORTER_RE = /^[a-zA-Z0-9._\-\s@/]{2,40}$/;
const SAFE_DECISION_ID_RE = /^(PHANTOM|MERGE|SOLAR|HVAC)-[A-Z0-9-]{3,40}$/;

const IMPACT_FIELD_SPECS = [
  {
    key: 'classrooms',
    min: 1,
    max: 500,
    fallback: 36,
    msg: 'Classrooms must be between 1 and 500.',
  },
  { key: 'labs', min: 0, max: 200, fallback: 14, msg: 'Labs must be between 0 and 200.' },
  { key: 'solarKw', min: 0, max: 2000, fallback: 95, msg: 'Solar kW must be between 0 and 2000.' },
  {
    key: 'tariffInr',
    min: 2,
    max: 25,
    fallback: 8.2,
    msg: 'Tariff must be between ₹2 and ₹25 per kWh.',
  },
  {
    key: 'workingDays',
    min: 1,
    max: 31,
    fallback: 24,
    msg: 'Working days must be between 1 and 31.',
  },
];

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
  if (!Number.isFinite(num)) return fallback;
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

function normalizeTicketFields(payload) {
  return {
    roomId: String(payload.roomId ?? '')
      .trim()
      .toUpperCase(),
    issueId: String(payload.issueId ?? '').trim(),
    severity: String(payload.severity ?? '')
      .trim()
      .toLowerCase(),
    reporterId: String(payload.reporterId ?? '').trim(),
    notes: escapeHtml(
      String(payload.notes ?? '')
        .trim()
        .slice(0, 220)
    ),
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
  if (!payload || typeof payload !== 'object') {
    return { valid: false, errors: ['Invalid ticket payload.'], sanitized: null };
  }

  const sanitized = normalizeTicketFields(payload);
  const errors = [];
  const roomAllowed = allowedRoomIds.size === 0 || allowedRoomIds.has(sanitized.roomId);

  if (!SAFE_ROOM_ID_RE.test(sanitized.roomId) || !roomAllowed) {
    errors.push('Select a valid campus room code.');
  }
  if (!allowedIssueIds.has(sanitized.issueId)) {
    errors.push('Select a valid issue category.');
  }
  if (!['low', 'medium', 'high'].includes(sanitized.severity)) {
    errors.push('Severity must be low, medium, or high.');
  }
  if (!SAFE_REPORTER_RE.test(sanitized.reporterId)) {
    errors.push('Campus ID/Role must be 2–40 safe alphanumeric characters.');
  }

  return errors.length > 0
    ? { valid: false, errors, sanitized: null }
    : { valid: true, errors: [], sanitized };
}

/**
 * Validates Impact Calculator inputs via a declarative bounds table.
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
  const data = {};
  for (const spec of IMPACT_FIELD_SPECS) {
    const val = Number(input[spec.key]);
    if (!Number.isFinite(val) || val < spec.min || val > spec.max) {
      errors.push(spec.msg);
    }
    data[spec.key] = clampNumber(val, spec.min, spec.max, spec.fallback);
  }

  return { valid: errors.length === 0, data, errors };
}
