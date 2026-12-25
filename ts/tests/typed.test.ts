import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quantity, derive, badge, celsiusToKelvin, kelvinToCelsius } from '../typed/quantity.js';
import { record, passedHeldOut } from '../typed/validation.js';

test('derived provenance is the weakest input; sources and validity combine', () => {
  const a = quantity(2, 'J/mol/K', { provenance: 'measured', sources: ['A'], validity: { T: [300, 900] } });
  const b = quantity(3, 'J/mol/K', { provenance: 'calibrated', sources: ['B'], validity: { T: [500, 1200] } });
  const c = derive(a.value + b.value, 'J/mol/K', [a, b]);
  assert.equal(c.provenance, 'calibrated');
  assert.deepEqual([...c.sources].sort(), ['A', 'B']);
  assert.deepEqual(c.validity.T, [500, 900]);
});

test('celsius and kelvin convert explicitly, with validity shifted', () => {
  const t = quantity(800, 'C', { provenance: 'measured', sources: [], validity: { T: [0, 1000] } });
  const k = celsiusToKelvin(t as never);
  assert.ok(Math.abs(k.value - 1073.15) < 1e-9);
  assert.deepEqual(k.validity.T, [273.15, 1273.15]);
  assert.ok(Math.abs(kelvinToCelsius(k).value - 800) < 1e-9);
});

test('badge: extrapolated outside validity; calibrated-only; tested inside a passing held-out', () => {
  const q = quantity(1, 'J/mol/K', { provenance: 'literature', sources: [], validity: { T: [300, 900] } });
  assert.equal(badge(q, { T: 1000 }, { heldOutPassed: true }), 'extrapolated');
  assert.equal(badge(q, { T: 500 }, { heldOutPassed: true }), 'within tested range');
  assert.equal(badge(q, { T: 500 }, { heldOutPassed: false }), 'untested');
  const cal = quantity(1, 'J/mol/K', { provenance: 'calibrated', sources: [], validity: {} });
  assert.equal(badge(cal, {}, { heldOutPassed: true }), 'calibrated only');
  assert.equal(badge(q, { T: 500 }, { heldOutPassed: true, knownWrong: true }), 'known wrong');
});

test('non-finite values are rejected at construction', () => {
  assert.throws(() => quantity(Number.NaN, 'K', { provenance: 'measured', sources: [] }), RangeError);
});

test('registry only reports passing held-out tests', () => {
  record({ id: 'x', kind: 'heldout', n: 1, residuals: [], maxAbs: 0, meanSigned: 0, passed: true, datasetStatus: 'read', validRange: null, reusedForSelection: false });
  record({ id: 'z', kind: 'heldout', n: 1, residuals: [], maxAbs: 0, meanSigned: 0, passed: true, datasetStatus: 'read', validRange: null, reusedForSelection: true });
  assert.equal(passedHeldOut('z'), false);
  record({ id: 'y', kind: 'consistency', n: 1, residuals: [], maxAbs: 0, meanSigned: 0, passed: true, datasetStatus: 'read', validRange: null, reusedForSelection: false });
  assert.equal(passedHeldOut('x'), true);
  assert.equal(passedHeldOut('y'), false);
});
