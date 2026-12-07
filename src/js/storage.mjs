/**
 * @fileoverview Offline-first storage and resilient outbox queue manager for CampusUrja OS.
 * Supports ticket deduplication, retry tracking, and batch sync with serverless fallback.
 */

const STORAGE_KEY = 'campus_urja_state_v2';
const DEDUPE_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MAX_RETRY_ATTEMPTS = 3;

const memoryFallback = new Map();

function readRaw() {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota/security errors and use fallback
  }
  return memoryFallback.get(STORAGE_KEY) ?? null;
}

function writeRaw(serialized) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, serialized);
      return;
    }
  } catch {
    // Ignore storage quota/security errors and use fallback
  }
  memoryFallback.set(STORAGE_KEY, serialized);
}

/**
 * Returns default clean state for CampusUrja OS.
 * @returns {{ lang: string, theme: string, appliedIds: string[], tickets: Array<Object>, greenCredits: number }}
 */
export function getDefaultAppState() {
  return {
    lang: 'en',
    theme: 'dark',
    appliedIds: [],
    tickets: [],
    greenCredits: 120,
  };
}

/**
 * Loads persisted application state safely.
 * @returns {{ lang: string, theme: string, appliedIds: string[], tickets: Array<Object>, greenCredits: number }}
 */
export function loadAppState() {
  const defaults = getDefaultAppState();
  const raw = readRaw();
  if (!raw) return defaults;

  try {
    const parsed = JSON.parse(raw);
    return {
      lang: ['en', 'hi', 'mr'].includes(parsed.lang) ? parsed.lang : 'en',
      theme: ['dark', 'light'].includes(parsed.theme) ? parsed.theme : 'dark',
      appliedIds: Array.isArray(parsed.appliedIds) ? parsed.appliedIds.slice(0, 50) : [],
      tickets: Array.isArray(parsed.tickets) ? parsed.tickets.slice(0, 40) : [],
      greenCredits: Number.isFinite(Number(parsed.greenCredits))
        ? Number(parsed.greenCredits)
        : 120,
    };
  } catch {
    return defaults;
  }
}

/**
 * Saves application state safely.
 * @param {Object} state
 */
export function saveAppState(state) {
  writeRaw(JSON.stringify(state));
}

/**
 * Enqueues a triaged ticket into the list with time-window deduplication
 * (prevents duplicate submissions for the same room + issue within 10 minutes).
 * @param {Array<Object>} existingTickets
 * @param {Object} ticket
 * @param {boolean} isOnline
 * @param {number} [nowMs]
 * @returns {{ tickets: Array<Object>, deduplicated: boolean }}
 */
export function enqueueTicket(existingTickets, ticket, isOnline, nowMs = Date.now()) {
  const list = Array.isArray(existingTickets) ? [...existingTickets] : [];
  const duplicateIndex = list.findIndex((item) => {
    if (item.roomId !== ticket.roomId || item.issueId !== ticket.issueId) return false;
    const itemMs = Date.parse(item.createdAt || '');
    return Number.isFinite(itemMs) && Math.abs(nowMs - itemMs) <= DEDUPE_WINDOW_MS;
  });

  if (duplicateIndex !== -1) {
    const existing = list[duplicateIndex];
    list[duplicateIndex] = {
      ...existing,
      duplicateCount: (existing.duplicateCount || 1) + 1,
      notes: ticket.notes || existing.notes,
    };
    return { tickets: list, deduplicated: true };
  }

  const record = {
    ...ticket,
    syncStatus: isOnline ? 'synced' : 'queued',
    retryCount: 0,
    duplicateCount: 1,
  };
  return {
    tickets: [record, ...list].slice(0, 40),
    deduplicated: false,
  };
}

/**
 * Increments retry count for a failed sync item and flags max-retry items as failed.
 * @param {Object} ticket
 * @returns {Object}
 */
export function markTicketRetry(ticket) {
  const nextRetry = (ticket.retryCount || 0) + 1;
  return {
    ...ticket,
    retryCount: nextRetry,
    syncStatus: nextRetry >= MAX_RETRY_ATTEMPTS ? 'failed' : 'queued',
  };
}

/**
 * Synchronizes queued offline tickets via an async transport callback.
 * Preserves failed items for retry up to MAX_RETRY_ATTEMPTS.
 * @param {Array<Object>} existingTickets
 * @param {(ticket: Object) => Promise<boolean>} transportFn
 * @returns {Promise<{ tickets: Array<Object>, syncedCount: number, failedCount: number }>}
 */
export async function syncQueuedTickets(existingTickets, transportFn) {
  const list = Array.isArray(existingTickets) ? existingTickets : [];
  let syncedCount = 0;
  let failedCount = 0;
  const updated = [];

  for (const item of list) {
    if (item.syncStatus !== 'queued') {
      updated.push(item);
      continue;
    }

    let ok = false;
    try {
      ok = Boolean(await transportFn(item));
    } catch {
      ok = false;
    }

    if (ok) {
      syncedCount += 1;
      updated.push({ ...item, syncStatus: 'synced' });
    } else {
      failedCount += 1;
      updated.push(markTicketRetry(item));
    }
  }

  return { tickets: updated, syncedCount, failedCount };
}
