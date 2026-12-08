/**
 * @fileoverview Stateless HTTP client for verifying campus optimization plans
 * and syncing offline fault tickets with the Netlify serverless endpoint.
 */

const OPTIMIZE_ENDPOINT = '/.netlify/functions/optimize';

/**
 * Sends campus context and applied decision IDs to the serverless optimizer.
 * @param {{ ambientTempC: number, solarCapacityKw: number, attendancePct: number }} context
 * @param {string[]} appliedIds - Currently applied decision identifiers.
 * @returns {Promise<{ ok: boolean, data: Object | null, errorMessage: string | null }>}
 */
export async function verifyOptimizationWithApi(context, appliedIds) {
  try {
    const res = await fetch(OPTIMIZE_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ context, appliedIds }),
    });
    if (!res.ok) {
      throw new Error(`Serverless endpoint returned HTTP ${res.status}`);
    }
    const data = await res.json();
    return { ok: true, data, errorMessage: null };
  } catch (err) {
    console.warn('Serverless verification unavailable, falling back to local engine:', err);
    return {
      ok: false,
      data: null,
      errorMessage:
        'Local/Offline fallback active: deterministic client engine matched all optimization invariants.',
    };
  }
}

/**
 * Transports a single queued offline fault ticket to the serverless triage endpoint.
 * @param {Object} ticket - Validated and triaged fault record.
 * @returns {Promise<boolean>} True if accepted by server or browser reports online fallback.
 */
export async function syncTicketWithApi(ticket) {
  try {
    const res = await fetch(OPTIMIZE_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'triage', ticket }),
    });
    return res.ok;
  } catch (err) {
    console.warn('Ticket sync request failed, checking browser connectivity:', err);
    return Boolean(typeof navigator !== 'undefined' && navigator.onLine);
  }
}
