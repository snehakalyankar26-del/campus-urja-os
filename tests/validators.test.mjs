import test from 'node:test';
import assert from 'node:assert/strict';

import {
  escapeHtml,
  validateContextInput,
  validateImpactInput,
  validateTicketInput,
} from '../src/js/validators.mjs';

test('escapeHtml neutralizes HTML and script injection tokens', () => {
  const dirty = '<script>alert("xss")</script> & \'quote\'';
  const clean = escapeHtml(dirty);
  assert.equal(
    clean,
    '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;quote&#39;'
  );
});

test('validateContextInput rejects out-of-range inputs and clamps fallback safely', () => {
  const invalid = validateContextInput({
    ambientTempC: 85,
    solarCapacityKw: -20,
    attendancePct: 5,
  });
  assert.equal(invalid.valid, false);
  assert.equal(invalid.errors.length, 3);
  assert.equal(invalid.data.ambientTempC, 52);
  assert.equal(invalid.data.solarCapacityKw, 0);
  assert.equal(invalid.data.attendancePct, 10);

  const valid = validateContextInput({
    ambientTempC: 32,
    solarCapacityKw: 80,
    attendancePct: 78,
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.errors.length, 0);
});

test('validateTicketInput rejects invalid rooms, issues, and unsafe reporter IDs', () => {
  const rooms = new Set(['CS-LAB-201']);
  const issues = new Set(['ac_empty_room']);

  const bad = validateTicketInput(
    {
      roomId: 'UNKNOWN-999',
      issueId: 'bad_issue',
      severity: 'extreme',
      reporterId: '<script>',
    },
    rooms,
    issues
  );
  assert.equal(bad.valid, false);
  assert.equal(bad.errors.length, 4);

  const good = validateTicketInput(
    {
      roomId: 'cs-lab-201',
      issueId: 'ac_empty_room',
      severity: 'HIGH',
      reporterId: 'NMIET-TE-42',
      notes: '  AC left on after practicals  ',
    },
    rooms,
    issues
  );
  assert.equal(good.valid, true);
  assert.equal(good.sanitized.roomId, 'CS-LAB-201');
  assert.equal(good.sanitized.severity, 'high');
  assert.equal(good.sanitized.notes, 'AC left on after practicals');
});

test('validateImpactInput rejects negative tariff and extreme classroom counts', () => {
  const bad = validateImpactInput({
    classrooms: 0,
    labs: -1,
    solarKw: 100,
    tariffInr: 1,
    workingDays: 40,
  });
  assert.equal(bad.valid, false);
  assert.equal(bad.errors.length, 4);
});
