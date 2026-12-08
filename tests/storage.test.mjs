import test from 'node:test';
import assert from 'node:assert/strict';

import {
  enqueueTicket,
  getDefaultAppState,
  loadAppState,
  markTicketRetry,
  saveAppState,
  syncQueuedTickets,
} from '../src/js/storage.mjs';
import { syncTicketWithApi, verifyOptimizationWithApi } from '../src/js/api.mjs';
import { debounce, translate } from '../src/js/ui.mjs';

test('getDefaultAppState, saveAppState, and loadAppState persist safely in fallback memory', () => {
  const base = getDefaultAppState();
  assert.equal(base.lang, 'en');
  assert.equal(base.theme, 'dark');
  assert.equal(base.greenCredits, 120);

  saveAppState({ ...base, lang: 'mr', theme: 'light', greenCredits: 210 });
  const loaded = loadAppState();
  assert.equal(loaded.lang, 'mr');
  assert.equal(loaded.theme, 'light');
  assert.equal(loaded.greenCredits, 210);

  // Invalid values reset gracefully
  saveAppState({
    lang: 'fr',
    theme: 'sepia',
    appliedIds: 'bad',
    tickets: null,
    greenCredits: 'NaN',
  });
  const sanitized = loadAppState();
  assert.equal(sanitized.lang, 'en');
  assert.equal(sanitized.theme, 'dark');
  assert.deepEqual(sanitized.appliedIds, []);
  assert.deepEqual(sanitized.tickets, []);
  assert.equal(sanitized.greenCredits, 120);
});

test('enqueueTicket sets queued status offline and deduplicates within 10-minute window', () => {
  const now = Date.parse('2026-12-07T12:00:00.000Z');
  const first = {
    token: 'CU-2026-1001',
    roomId: 'CS-LAB-201',
    issueId: 'ac_empty_room',
    notes: 'AC left on',
    createdAt: new Date(now).toISOString(),
  };

  const step1 = enqueueTicket([], first, false, now);
  assert.equal(step1.deduplicated, false);
  assert.equal(step1.tickets.length, 1);
  assert.equal(step1.tickets[0].syncStatus, 'queued');

  const duplicate = {
    ...first,
    token: 'CU-2026-1002',
    notes: 'Still running after 3 mins',
    createdAt: new Date(now + 3 * 60 * 1000).toISOString(),
  };
  const step2 = enqueueTicket(step1.tickets, duplicate, false, now + 3 * 60 * 1000);
  assert.equal(step2.deduplicated, true);
  assert.equal(step2.tickets.length, 1);
  assert.equal(step2.tickets[0].duplicateCount, 2);
  assert.equal(step2.tickets[0].notes, 'Still running after 3 mins');

  // After 15 mins it should create a new ticket
  const later = {
    ...first,
    token: 'CU-2026-1003',
    createdAt: new Date(now + 15 * 60 * 1000).toISOString(),
  };
  const step3 = enqueueTicket(step2.tickets, later, true, now + 15 * 60 * 1000);
  assert.equal(step3.deduplicated, false);
  assert.equal(step3.tickets.length, 2);
  assert.equal(step3.tickets[0].syncStatus, 'synced');
});

test('markTicketRetry and syncQueuedTickets handle retries, failures, and recovery', async () => {
  const queued = [
    { token: 'CU-1', syncStatus: 'queued', retryCount: 0 },
    { token: 'CU-2', syncStatus: 'queued', retryCount: 2 },
    { token: 'CU-3', syncStatus: 'synced', retryCount: 0 },
  ];

  // First sync: CU-1 succeeds, CU-2 throws -> reaches max retry 3 -> failed
  const pass1 = await syncQueuedTickets(queued, async (item) => {
    if (item.token === 'CU-2') throw new Error('Network timeout');
    return true;
  });

  assert.equal(pass1.syncedCount, 1);
  assert.equal(pass1.failedCount, 1);
  assert.equal(pass1.tickets[0].syncStatus, 'synced');
  assert.equal(pass1.tickets[1].syncStatus, 'failed');
  assert.equal(pass1.tickets[1].retryCount, 3);
  assert.equal(pass1.tickets[2].syncStatus, 'synced');

  const retriedOnce = markTicketRetry({ token: 'CU-4', syncStatus: 'queued', retryCount: 0 });
  assert.equal(retriedOnce.retryCount, 1);
  assert.equal(retriedOnce.syncStatus, 'queued');
});

test('api client verifies optimization and handles HTTP errors cleanly', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ ok: true, engineVersion: 'v2.0-hardened', summary: { decisionCount: 6 } }),
  });
  const okRes = await verifyOptimizationWithApi(
    { ambientTempC: 34, solarCapacityKw: 95, attendancePct: 72 },
    []
  );
  assert.equal(okRes.ok, true);
  assert.equal(okRes.data.summary.decisionCount, 6);

  globalThis.fetch = async () => ({ ok: false, status: 503 });
  const failRes = await verifyOptimizationWithApi(
    { ambientTempC: 34, solarCapacityKw: 95, attendancePct: 72 },
    []
  );
  assert.equal(failRes.ok, false);
  assert.ok(failRes.errorMessage.includes('Local/Offline fallback active'));

  const syncOk = await syncTicketWithApi({ token: 'CU-1' });
  assert.equal(syncOk, false);

  globalThis.fetch = async () => {
    throw new Error('offline');
  };
  const syncThrow = await syncTicketWithApi({ token: 'CU-1' });
  assert.equal(syncThrow, false);
});

test('storage handles throwing localStorage and malformed JSON cleanly', (t) => {
  const origStorage = globalThis.localStorage;
  t.after(() => {
    globalThis.localStorage = origStorage;
  });

  globalThis.localStorage = {
    getItem() {
      return '{malformed-json';
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
  };
  const parsedFallback = loadAppState();
  assert.equal(parsedFallback.lang, 'en');
  saveAppState(parsedFallback);

  globalThis.localStorage = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('SecurityError');
    },
  };
  const secFallback = loadAppState();
  assert.equal(secFallback.theme, 'dark');
});

test('translate falls back cleanly and debounce coalesces rapid calls', async () => {
  assert.equal(translate('mr', 'brandTitle'), 'कॅम्पसऊर्जा OS');
  assert.equal(translate('xx', 'brandTitle'), 'CampusUrja OS');
  assert.equal(translate('en', 'unknownKeyXYZ'), 'unknownKeyXYZ');

  let calls = 0;
  const debounced = debounce(() => {
    calls += 1;
  }, 15);
  debounced();
  debounced();
  debounced();
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(calls, 1);
});
