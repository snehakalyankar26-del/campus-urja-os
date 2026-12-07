/**
 * @fileoverview Hardened Netlify Serverless Function for CampusUrja OS.
 * Enforces payload size limits (16 KB), per-IP sliding-window rate limiting,
 * CORS origin lockdown, strict input validation, and safe error responses.
 */

import { DEFAULT_ROOMS, ISSUE_CATALOG } from '../../src/data/campusData.mjs';
import { optimizeCampus, triageFaultTicket } from '../../src/js/engine.mjs';
import {
  sanitizeDecisionIds,
  validateContextInput,
  validateTicketInput,
} from '../../src/js/validators.mjs';

const ALLOWED_ROOMS = new Set(DEFAULT_ROOMS.map((r) => r.id));
const ALLOWED_ISSUES = new Set(ISSUE_CATALOG.map((i) => i.id));
const ENGINE_VERSION = 'v2.0-hardened';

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

function isOriginAllowed(origin) {
  return !origin || ALLOWED_ORIGINS.has(origin);
}

function checkRateLimit(clientIp, nowMs = Date.now()) {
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

function buildResponse(statusCode, body, origin = '', extraHeaders = {}) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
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

function extractRequestMeta(event) {
  const rawHeaders = event?.headers ?? {};
  const forwarded = rawHeaders['x-forwarded-for']?.split(',')[0]?.trim();
  return {
    origin: rawHeaders.origin || rawHeaders.Origin || '',
    clientIp: rawHeaders['x-nf-client-connection-ip'] || forwarded || '127.0.0.1',
    method: (event?.httpMethod || 'GET').toUpperCase(),
  };
}

function handleTriageRequest(parsed, origin) {
  const check = validateTicketInput(parsed.ticket, ALLOWED_ROOMS, ALLOWED_ISSUES);
  if (!check.valid) {
    return buildResponse(400, { error: 'Invalid ticket input.', details: check.errors }, origin);
  }
  const triaged = triageFaultTicket(check.sanitized, Number(parsed.tariffInr) || 8.2);
  return buildResponse(200, { ok: true, engineVersion: ENGINE_VERSION, ticket: triaged }, origin);
}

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
  const { origin, clientIp, method } = extractRequestMeta(event);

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

  return handlePostBody(typeof event?.body === 'string' ? event.body : '', origin);
}
