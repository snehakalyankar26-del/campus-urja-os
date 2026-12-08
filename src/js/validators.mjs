/**
 * @fileoverview Strict input validation and sanitization utilities shared between
 * the browser UI and Netlify serverless function.
 */

const SAFE_ROOM_ID_RE = /^[A-Z0-9-]{3,24}$/;
const SAFE_REPORTER_RE = /^[a-zA-Z0-9._\-\s@/]{2,40}$/;
const SAFE_DECISION_ID_RE = /^(PHANTOM|MERGE|SOLAR|HVAC)-[A-Z0-9-]{3,40}$/;

const MAX_APPLIED_DECISIONS = 50;
const MAX_NOTES_LENGTH = 220;

const CONTEXT_FIELD_SPECS = [
  {
    key: 'ambientTempC',
    min: 12,
    max: 52,
    fallback: 34,
    msg: 'Ambient temperature must be between 12°C and 52°C.',
  },
  {
    key: 'solarCapacityKw',
    min: 0,
    max: 1000,
    fallback: 95,
    msg: 'Solar capacity must be between 0 kW and 1000 kW.',
  },
  {
    key: 'attendancePct',
    min: 10,
    max: 100,
    fallback: 72,
    msg: 'Attendance factor must be between 10% and 100%.',
  },
];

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
 * @param {unknown} value - Untrusted input value.
 * @returns {string} HTML-escaped string.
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
 * @param {unknown} raw - Raw user/API value.
 * @param {number} min - Inclusive lower bound.
 * @param {number} max - Inclusive upper bound.
 * @param {number} fallback - Default value when input is non-finite.
 * @returns {number} Clamped finite number.
 */
export function clampNumber(raw, min, max, fallback) {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

/**
 * Filters and validates applied optimization decision IDs against whitelist pattern.
 * @param {unknown} ids - Candidate array of decision identifiers.
 * @returns {string[]} Validated decision IDs capped at MAX_APPLIED_DECISIONS.
 */
export function sanitizeDecisionIds(ids) {
  if (!Array.isArray(ids)) return [];
  const cleaned = [];
  for (const item of ids) {
    if (typeof item === 'string' && SAFE_DECISION_ID_RE.test(item)) {
      cleaned.push(item);
      if (cleaned.length >= MAX_APPLIED_DECISIONS) break;
    }
  }
  return cleaned;
}

/**
 * Shared declarative validator for bounded numeric objects.
 * @param {unknown} input - Candidate object payload.
 * @param {Array<{ key: string, min: number, max: number, fallback: number, msg: string }>} specs
 * @param {string} objectErrorMsg - Error shown when input is not an object.
 * @returns {{ valid: boolean, data: Record<string, number>, errors: string[] }}
 */
function validateBoundedObject(input, specs, objectErrorMsg) {
  const defaults = Object.fromEntries(specs.map((spec) => [spec.key, spec.fallback]));
  if (!input || typeof input !== 'object') {
    return { valid: false, data: defaults, errors: [objectErrorMsg] };
  }

  const errors = [];
  const data = {};
  for (const spec of specs) {
    const val = Number(input[spec.key]);
    if (!Number.isFinite(val) || val < spec.min || val > spec.max) {
      errors.push(spec.msg);
    }
    data[spec.key] = clampNumber(val, spec.min, spec.max, spec.fallback);
  }
  return { valid: errors.length === 0, data, errors };
}

/**
 * Validates live campus context parameters.
 * @param {Record<string, unknown>} input - Ambient temperature, solar capacity, attendance.
 * @returns {{ valid: boolean, data: { ambientTempC: number, solarCapacityKw: number, attendancePct: number }, errors: string[] }}
 */
export function validateContextInput(input) {
  return validateBoundedObject(
    input,
    CONTEXT_FIELD_SPECS,
    'Context payload must be a JSON object.'
  );
}

/**
 * Normalizes and sanitizes raw QR fault ticket input fields.
 * @param {Record<string, unknown>} payload - Raw ticket fields.
 * @returns {{ roomId: string, issueId: string, severity: string, reporterId: string, notes: string }}
 */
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
        .slice(0, MAX_NOTES_LENGTH)
    ),
  };
}

/**
 * Validates a QR maintenance / phantom-load report submission.
 * @param {Record<string, unknown>} payload - Ticket fields from UI or API.
 * @param {Set<string>} allowedRoomIds - Valid campus room IDs.
 * @param {Set<string>} allowedIssueIds - Valid fault category IDs.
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
 * @param {Record<string, unknown>} input - Classrooms, labs, solar kW, tariff, working days.
 * @returns {{ valid: boolean, data: { classrooms: number, labs: number, solarKw: number, tariffInr: number, workingDays: number }, errors: string[] }}
 */
export function validateImpactInput(input) {
  return validateBoundedObject(input, IMPACT_FIELD_SPECS, 'Impact parameters must be an object.');
}
