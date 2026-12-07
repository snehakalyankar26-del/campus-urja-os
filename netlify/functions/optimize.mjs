/**
 * @fileoverview Netlify Serverless Function for CampusUrja OS.
 * Validates context inputs and executes the deterministic optimization or fault
 * triage engine with strict HTTP method, header, and payload checks.
 */

import { DEFAULT_ROOMS, ISSUE_CATALOG } from '../../src/data/campusData.mjs';
import { optimizeCampus, triageFaultTicket } from '../../src/js/engine.mjs';
import {
  validateContextInput,
  validateTicketInput,
} from '../../src/js/validators.mjs';

const ALLOWED_ROOMS = new Set(DEFAULT_ROOMS.map((r) => r.id));
const ALLOWED_ISSUES = new Set(ISSUE_CATALOG.map((i) => i.id));

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-store',
};

function response(statusCode, body) {
  return {
    statusCode,
    headers: JSON_HEADERS,
    body: JSON.stringify(body),
  };
}

/**
 * Netlify Function handler.
 * Supports:
 * - GET: health and engine capability check
 * - POST: context optimization or fault ticket triage
 * @param {{ httpMethod?: string, body?: string | null }} event
 * @returns {Promise<{ statusCode: number, headers: Record<string, string>, body: string }>}
 */
export async function handler(event) {
  const method = (event?.httpMethod || 'GET').toUpperCase();

  if (method === 'GET') {
    return response(200, {
      ok: true,
      service: 'campus-urja-optimize',
      engineVersion: 'v1.0-deterministic',
    });
  }

  if (method !== 'POST') {
    return response(405, { error: 'Method not allowed. Use GET or POST.' });
  }

  let parsed;
  try {
    parsed = event?.body ? JSON.parse(event.body) : {};
  } catch {
    return response(400, { error: 'Malformed JSON body.' });
  }

  if (parsed?.action === 'triage') {
    const check = validateTicketInput(parsed.ticket, ALLOWED_ROOMS, ALLOWED_ISSUES);
    if (!check.valid) {
      return response(400, { error: 'Invalid ticket input.', details: check.errors });
    }
    const triaged = triageFaultTicket(check.sanitized, Number(parsed.tariffInr) || 8.2);
    return response(200, {
      ok: true,
      engineVersion: 'v1.0-deterministic',
      ticket: triaged,
    });
  }

  const ctxCheck = validateContextInput(parsed?.context ?? parsed);
  if (!ctxCheck.valid) {
    return response(400, { error: 'Invalid context parameters.', details: ctxCheck.errors });
  }

  const appliedIds = Array.isArray(parsed?.appliedIds)
    ? parsed.appliedIds.filter((id) => typeof id === 'string').slice(0, 50)
    : [];

  const result = optimizeCampus(ctxCheck.data, appliedIds);
  return response(200, {
    ok: true,
    engineVersion: 'v1.0-deterministic',
    ...result,
  });
}
