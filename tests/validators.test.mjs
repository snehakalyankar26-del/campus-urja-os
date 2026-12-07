import test from 'node:test';
import assert from 'node:assert/strict';

import {
  escapeHtml,
  sanitizeDecisionIds,
  validateContextInput,
  validateImpactInput,
  validateTicketInput,
} from '../src/js/validators.mjs';

test('escapeHtml neutralizes HTML and script injection tokens', () => {
  const dirty = '<script>alert("xss")</script> & \'quote\'';
  const clean = escapeHtml(dirty);
  assert.equal(clean, '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;quote&#39;');
  assert.equal(escapeHtml(null), '');
});

test('sanitizeDecisionIds whitelists valid IDs and drops injections', () => {
  assert.deepEqual(sanitizeDecisionIds('invalid'), []);
  const res = sanitizeDecisionIds([
    'PHANTOM-LIB-SEM-02',
    'SOLAR-ME-CNC-01',
    '<script>',
    'DROP TABLE',
  ]);
  assert.deepEqual(res, ['PHANTOM-LIB-SEM-02', 'SOLAR-ME-CNC-01']);
});

test('validateContextInput handles non-objects, out-of-range inputs, and valid objects', () => {
  const nonObj = validateContextInput(null);
  assert.equal(nonObj.valid, false);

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

test('validateTicketInput rejects null, invalid fields, and escapes notes', () => {
  const rooms = new Set(['CS-LAB-201']);
  const issues = new Set(['ac_empty_room']);

  assert.equal(validateTicketInput(null, rooms, issues).valid, false);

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
      notes: '  <b>AC left on</b>  ',
    },
    rooms,
    issues
  );
  assert.equal(good.valid, true);
  assert.equal(good.sanitized.roomId, 'CS-LAB-201');
  assert.equal(good.sanitized.severity, 'high');
  assert.equal(good.sanitized.notes, '&lt;b&gt;AC left on&lt;/b&gt;');
});

test('validateImpactInput handles non-objects and rejects out-of-bounds values', () => {
  assert.equal(validateImpactInput(null).valid, false);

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
