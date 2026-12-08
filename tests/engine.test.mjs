import test from 'node:test';
import assert from 'node:assert/strict';

import {
  calculateCampusImpact,
  computeThermalFactor,
  optimizeCampus,
  triageFaultTicket,
} from '../src/js/engine.mjs';
import {
  MAX_BODY_BYTES,
  RATE_LIMIT_MAX_REQUESTS,
  handler,
  resetRateLimiter,
} from '../netlify/functions/optimize.mjs';

test('computeThermalFactor scales responsibly across Indian climate bands', () => {
  assert.equal(computeThermalFactor(22), 0.35);
  assert.equal(computeThermalFactor(28), 0.72);
  assert.equal(computeThermalFactor(34), 1.0);
  assert.ok(computeThermalFactor(42) > 1.15);
});

test('optimizeCampus identifies phantom loads, accessible room merges, and solar shifts', () => {
  const result = optimizeCampus({ ambientTempC: 36, solarCapacityKw: 100, attendancePct: 75 }, []);

  assert.ok(result.decisions.length >= 4);
  assert.ok(result.summary.totalAvoidableKw > 20);
  assert.ok(result.summary.projectedMonthlyInrSaved > 5000);
  assert.equal(result.hourlySeries.length, 12);
  assert.equal(result.blockBreakdown.length, 4);

  const types = new Set(result.decisions.map((d) => d.type));
  assert.ok(types.has('phantom_shutdown'));
  assert.ok(types.has('room_merge'));
  assert.ok(types.has('solar_shift'));
  assert.ok(types.has('hvac_setpoint'));
});

test('optimizeCampus skips solar shift when rooftop solar capacity is negligible', () => {
  const result = optimizeCampus({ ambientTempC: 26, solarCapacityKw: 5, attendancePct: 80 }, []);
  const solarShifts = result.decisions.filter((d) => d.type === 'solar_shift');
  assert.equal(solarShifts.length, 0);
});

test('triageFaultTicket assigns P1 through P4 priorities accurately', () => {
  const p1 = triageFaultTicket(
    { roomId: 'CS-LAB-201', issueId: 'sparking_hazard', severity: 'high', reporterId: 'NMIET-1' },
    8.5
  );
  assert.equal(p1.priority, 'P1-CRITICAL');
  assert.equal(p1.slaLabel, '15 mins');

  const p2 = triageFaultTicket(
    { roomId: 'CS-LAB-201', issueId: 'water_leak', severity: 'medium', reporterId: 'NMIET-1' },
    8.5
  );
  assert.equal(p2.priority, 'P2-HIGH');
  assert.equal(p2.slaLabel, '1 hr');

  const p3 = triageFaultTicket(
    { roomId: 'CS-LAB-201', issueId: 'ac_empty_room', severity: 'high', reporterId: 'NMIET-1' },
    8.5
  );
  assert.equal(p3.priority, 'P3-MEDIUM');
  assert.equal(p3.slaLabel, '4 hrs');

  const p4 = triageFaultTicket(
    { roomId: 'EC-LH-101', issueId: 'projector_fault', severity: 'low', reporterId: 'NMIET-9' },
    8.5
  );
  assert.equal(p4.priority, 'P4-ROUTINE');
  assert.equal(p4.slaLabel, '24 hrs');
});

test('calculateCampusImpact produces consistent financial, time, people, and CO2 figures', () => {
  const impact = calculateCampusImpact({
    classrooms: 40,
    labs: 15,
    solarKw: 100,
    tariffInr: 8.5,
    workingDays: 24,
  });

  assert.ok(impact.monthlyKwhSaved > 5000);
  assert.equal(impact.annualInrSaved, impact.monthlyInrSaved * 12);
  assert.ok(impact.staffHoursSavedMonth > 40);
  assert.equal(impact.peopleReached, 40 * 52 + 15 * 35);
  assert.equal(impact.national100CampusesAnnualInr, impact.annualInrSaved * 100);
});

test('Netlify optimize function handles valid, triage, CORS, size limit, and rate limiting', async () => {
  resetRateLimiter();

  const getRes = await handler({
    httpMethod: 'GET',
    headers: { origin: 'https://campus-urja-os.netlify.app' },
  });
  assert.equal(getRes.statusCode, 200);
  assert.equal(getRes.headers['Access-Control-Allow-Origin'], 'https://campus-urja-os.netlify.app');

  const optionsRes = await handler({
    httpMethod: 'OPTIONS',
    headers: { origin: 'https://campus-urja-os.netlify.app' },
  });
  assert.equal(optionsRes.statusCode, 204);

  const badOrigin = await handler({
    httpMethod: 'GET',
    headers: { origin: 'https://evil-attacker.example' },
  });
  assert.equal(badOrigin.statusCode, 403);

  const badMethod = await handler({ httpMethod: 'DELETE' });
  assert.equal(badMethod.statusCode, 405);

  const oversized = await handler({
    httpMethod: 'POST',
    body: 'x'.repeat(MAX_BODY_BYTES + 10),
  });
  assert.equal(oversized.statusCode, 413);

  const badJson = await handler({ httpMethod: 'POST', body: '{bad-json' });
  assert.equal(badJson.statusCode, 400);

  const badContext = await handler({
    httpMethod: 'POST',
    body: JSON.stringify({ context: { ambientTempC: 999, solarCapacityKw: -5, attendancePct: 1 } }),
  });
  assert.equal(badContext.statusCode, 400);

  const badTriage = await handler({
    httpMethod: 'POST',
    body: JSON.stringify({ action: 'triage', ticket: { roomId: 'BAD', issueId: 'NOPE' } }),
  });
  assert.equal(badTriage.statusCode, 400);

  const goodTriage = await handler({
    httpMethod: 'POST',
    body: JSON.stringify({
      action: 'triage',
      ticket: {
        roomId: 'CS-LAB-201',
        issueId: 'sparking_hazard',
        severity: 'high',
        reporterId: 'NMIET-CS-01',
        notes: '<b>Sparking outlet</b>',
      },
    }),
  });
  assert.equal(goodTriage.statusCode, 200);
  const triagedBody = JSON.parse(goodTriage.body);
  assert.equal(triagedBody.ticket.priority, 'P1-CRITICAL');
  assert.equal(triagedBody.ticket.notes, '&lt;b&gt;Sparking outlet&lt;/b&gt;');

  const validPost = await handler({
    httpMethod: 'POST',
    body: JSON.stringify({
      context: { ambientTempC: 35, solarCapacityKw: 90, attendancePct: 70 },
      appliedIds: ['SOLAR-ME-CNC-01', '<script>bad</script>'],
    }),
  });
  assert.equal(validPost.statusCode, 200);
  const parsed = JSON.parse(validPost.body);
  assert.equal(parsed.ok, true);
  assert.ok(parsed.summary.appliedMonthlyInrSaved > 0);

  // Verify rate limit enforcement
  resetRateLimiter();
  for (let i = 0; i < RATE_LIMIT_MAX_REQUESTS; i += 1) {
    const okRes = await handler({
      httpMethod: 'GET',
      headers: { 'x-nf-client-connection-ip': '203.0.113.9' },
    });
    assert.equal(okRes.statusCode, 200);
  }
  const limited = await handler({
    httpMethod: 'GET',
    headers: { 'x-nf-client-connection-ip': '203.0.113.9' },
  });
  assert.equal(limited.statusCode, 429);
  assert.equal(limited.headers['Retry-After'], '60');

  const wrongMediaType = await handler({
    httpMethod: 'POST',
    headers: { 'content-type': 'text/plain' },
    body: '{}',
  });
  assert.equal(wrongMediaType.statusCode, 415);

  // Trigger IP bucket pruning (MAX_TRACKED_IPS = 1000)
  resetRateLimiter();
  for (let idx = 0; idx < 1005; idx += 1) {
    const ip = `198.51.${Math.floor(idx / 250)}.${idx % 250}`;
    const res = await handler({ httpMethod: 'GET', headers: { 'x-forwarded-for': ip } });
    assert.equal(res.statusCode, 200);
  }
});
