/**
 * @fileoverview Hardened Netlify Serverless Function for CampusUrja OS.
 * Enforces payload size limits (16 KB), per-IP sliding-window rate limiting,
 * CORS origin lockdown, strict input validation, and safe error responses.
 */

import {
  DEFAULT_ROOMS,
  DEFAULT_TARIFF_INR_PER_KWH,
  ISSUE_CATALOG,
} from '../../src/data/campusData.mjs';
import { optimizeCampus, triageFaultTicket } from '../../src/js/engine.mjs';
import {
  sanitizeDecisionIds,
  validateContextInput,
  validateTicketInput,
} from '../../src/js/validators.mjs';

const ALLOWED_ROOMS = new Set(DEFAULT_ROOMS.map((r) => r.id));
const ALLOWED_ISSUES = new Set(ISSUE_CATALOG.map((i) => i.id));
const ENGINE_VERSION = 'v2.0-hardened';
const MAX_TRACKED_IPS = 1000;

export const MAX_BODY_BYTES = 16 * 1024;
export const RATE_LIMIT_WINDOW_MS = 60 * 1000;
export const RATE_LIMIT_MAX_REQUESTS = 60;

const ALLOWED_ORIGINS = new Set([
  'https://campus-urja-os.netlify.app',
  'http://localhost:3000',
  'http://127.0.0.1:4173',
  'http://localhost:8888',
]);

/** @type {Map<string, number[]>} */
const ipRequestLog = new Map();

/**
 * Resets rate-limit tracking (exported for unit tests).
 */
export function resetRateLimiter() {
  ipRequestLog.clear();
}

/**
 * Checks whether the request Origin header is permitted.
 * @param {string} origin - HTTP Origin header or empty string for same-origin calls.
 * @returns {boolean}
 */
function isOriginAllowed(origin) {
  return !origin || ALLOWED_ORIGINS.has(origin);
}

/**
 * Prunes expired IP rate-limit buckets to bound memory usage.
 * @param {number} nowMs - Current epoch timestamp in milliseconds.
 */
function pruneStaleIpBuckets(nowMs) {
  if (ipRequestLog.size < MAX_TRACKED_IPS) return;
  for (const [ip, timestamps] of ipRequestLog.entries()) {
    const active = timestamps.filter((ts) => nowMs - ts < RATE_LIMIT_WINDOW_MS);
    if (active.length === 0) {
      ipRequestLog.delete(ip);
    } else {
      ipRequestLog.set(ip, active);
    }
  }
}

/**
 * Sliding-window per-IP rate limiter.
 * @param {string} clientIp - Client IP address.
 * @param {number} [nowMs] - Current epoch timestamp in milliseconds.
 * @returns {boolean} True if request is within quota.
 */
function checkRateLimit(clientIp, nowMs = Date.now()) {
  pruneStaleIpBuckets(nowMs);
  const history = ipRequestLog.get(clientIp) ?? [];
  const recent = history.filter((ts) => nowMs - ts < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    ipRequestLog.set(clientIp, recent);
    return false;
  }
  recent.push(nowMs);
  ipRequestLog.set(clientIp, recent);
  return true;
}

/**
 * Constructs a standardized JSON HTTP response with security and CORS headers.
 * @param {number} statusCode - HTTP status code.
 * @param {Object} body - Serializable response payload.
 * @param {string} [origin] - Validated request origin.
 * @param {Record<string, string>} [extraHeaders] - Additional HTTP headers.
 * @returns {{ statusCode: number, headers: Record<string, string>, body: string }}
 */
function buildResponse(statusCode, body, origin = '', extraHeaders = {}) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
    ...extraHeaders,
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
  }
  return { statusCode, headers, body: JSON.stringify(body) };
}

/**
 * Extracts normalized origin, client IP, and HTTP method from the Netlify event.
 * @param {{ httpMethod?: string, headers?: Record<string, string> }} event
 * @returns {{ origin: string, clientIp: string, method: string }}
 */
function getHeader(headers, lowerName, titleName) {
  return String(headers[lowerName] || headers[titleName] || '');
}

function extractRequestMeta(event) {
  const rawHeaders = event?.headers ?? {};
  const forwarded = rawHeaders['x-forwarded-for']?.split(',')[0]?.trim();
  return {
    origin: getHeader(rawHeaders, 'origin', 'Origin'),
    clientIp: rawHeaders['x-nf-client-connection-ip'] || forwarded || '127.0.0.1',
    method: (event?.httpMethod || 'GET').toUpperCase(),
    contentType: getHeader(rawHeaders, 'content-type', 'Content-Type'),
  };
}

/**
 * Validates and scores a QR fault triage request.
 * @param {Record<string, unknown>} parsed - Parsed JSON request body.
 * @param {string} origin - Request origin.
 * @returns {{ statusCode: number, headers: Record<string, string>, body: string }}
 */
function handleTriageRequest(parsed, origin) {
  const check = validateTicketInput(parsed.ticket, ALLOWED_ROOMS, ALLOWED_ISSUES);
  if (!check.valid) {
    return buildResponse(400, { error: 'Invalid ticket input.', details: check.errors }, origin);
  }
  const tariff = Number(parsed.tariffInr) || DEFAULT_TARIFF_INR_PER_KWH;
  const triaged = triageFaultTicket(check.sanitized, tariff);
  return buildResponse(200, { ok: true, engineVersion: ENGINE_VERSION, ticket: triaged }, origin);
}

/**
 * Validates and computes campus optimization results.
 * @param {Record<string, unknown>} parsed - Parsed JSON request body.
 * @param {string} origin - Request origin.
 * @returns {{ statusCode: number, headers: Record<string, string>, body: string }}
 */
function handleOptimizeRequest(parsed, origin) {
  const ctxCheck = validateContextInput(parsed?.context ?? parsed);
  if (!ctxCheck.valid) {
    return buildResponse(
      400,
      { error: 'Invalid context parameters.', details: ctxCheck.errors },
      origin
    );
  }
  const appliedIds = sanitizeDecisionIds(parsed?.appliedIds);
  const result = optimizeCampus(ctxCheck.data, appliedIds);
  return buildResponse(200, { ok: true, engineVersion: ENGINE_VERSION, ...result }, origin);
}

/**
 * Enforces payload byte limits, parses JSON, and dispatches POST actions.
 * @param {string} rawBody - Raw UTF-8 request body string.
 * @param {string} origin - Request origin.
 * @returns {{ statusCode: number, headers: Record<string, string>, body: string }}
 */
function handlePostBody(rawBody, origin) {
  if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
    return buildResponse(413, { error: 'Payload exceeds 16 KB limit.' }, origin);
  }
  let parsed;
  try {
    parsed = rawBody ? JSON.parse(rawBody) : {};
  } catch {
    return buildResponse(400, { error: 'Malformed JSON body.' }, origin);
  }
  return parsed?.action === 'triage'
    ? handleTriageRequest(parsed, origin)
    : handleOptimizeRequest(parsed, origin);
}

/**
 * Netlify Function handler.
 * @param {{ httpMethod?: string, body?: string | null, headers?: Record<string, string> }} event
 * @returns {Promise<{ statusCode: number, headers: Record<string, string>, body: string }>}
 */
export async function handler(event) {
  const { origin, clientIp, method, contentType } = extractRequestMeta(event);

  if (!isOriginAllowed(origin)) return buildResponse(403, { error: 'Origin not permitted.' });
  if (method === 'OPTIONS') return buildResponse(204, {}, origin);
  if (!checkRateLimit(clientIp)) {
    return buildResponse(429, { error: 'Too many requests. Try again shortly.' }, origin, {
      'Retry-After': '60',
    });
  }
  if (method === 'GET') {
    return buildResponse(
      200,
      { ok: true, service: 'campus-urja-optimize', engineVersion: ENGINE_VERSION },
      origin
    );
  }
  if (method !== 'POST') {
    return buildResponse(405, { error: 'Method not allowed. Use GET or POST.' }, origin);
  }
  if (contentType && !contentType.toLowerCase().includes('application/json')) {
    return buildResponse(415, { error: 'Content-Type must be application/json.' }, origin);
  }

  return handlePostBody(typeof event?.body === 'string' ? event.body : '', origin);
}
