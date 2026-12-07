import test from 'node:test';
import assert from 'node:assert/strict';

import {
  calculateCampusImpact,
  computeThermalFactor,
  optimizeCampus,
  triageFaultTicket,
} from '../src/js/engine.mjs';
import { handler } from '../netlify/functions/optimize.mjs';

test('computeThermalFactor scales responsibly across Indian climate bands', () => {
  assert.equal(computeThermalFactor(22), 0.35);
  assert.equal(computeThermalFactor(28), 0.72);
  assert.equal(computeThermalFactor(34), 1.0);
  assert.ok(computeThermalFactor(42) > 1.15);
});

test('optimizeCampus identifies phantom loads, accessible room merges, and solar shifts', () => {
  const result = optimizeCampus(
    { ambientTempC: 36, solarCapacityKw: 100, attendancePct: 75 },
    []
  );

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
  const result = optimizeCampus(
    { ambientTempC: 26, solarCapacityKw: 5, attendancePct: 80 },
    []
  );
  const solarShifts = result.decisions.filter((d) => d.type === 'solar_shift');
  assert.equal(solarShifts.length, 0);
});

test('triageFaultTicket assigns P1-CRITICAL to electrical sparking hazards', () => {
  const critical = triageFaultTicket(
    {
      roomId: 'CS-LAB-201',
      issueId: 'sparking_hazard',
      severity: 'high',
      reporterId: 'NMIET-CS-01',
    },
    8.5
  );
  assert.equal(critical.priority, 'P1-CRITICAL');
  assert.equal(critical.slaLabel, '15 mins');
  assert.match(critical.token, /^CU-2026-\d{4}$/);

  const routine = triageFaultTicket(
    {
      roomId: 'EC-LH-101',
      issueId: 'projector_fault',
      severity: 'low',
      reporterId: 'NMIET-EC-09',
    },
    8.5
  );
  assert.equal(routine.priority, 'P4-ROUTINE');
});

test('calculateCampusImpact produces consistent financial and CO2 figures', () => {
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

test('Netlify optimize function handles GET, invalid JSON, valid POST, and 405', async () => {
  const getRes = await handler({ httpMethod: 'GET' });
  assert.equal(getRes.statusCode, 200);

  const badMethod = await handler({ httpMethod: 'DELETE' });
  assert.equal(badMethod.statusCode, 405);

  const badJson = await handler({ httpMethod: 'POST', body: '{bad-json' });
  assert.equal(badJson.statusCode, 400);

  const validPost = await handler({
    httpMethod: 'POST',
    body: JSON.stringify({
      context: { ambientTempC: 35, solarCapacityKw: 90, attendancePct: 70 },
      appliedIds: ['SOLAR-ME-CNC-01'],
    }),
  });
  assert.equal(validPost.statusCode, 200);
  const parsed = JSON.parse(validPost.body);
  assert.equal(parsed.ok, true);
  assert.ok(parsed.summary.appliedMonthlyInrSaved > 0);
});
