import { test } from 'node:test';
import assert from 'node:assert/strict';
import { msAndrews } from '../src/model/steelAlloy.js';

test('plain 0.40 wt% C steel: Ms = 539 - 423*0.4', () => {
  assert.ok(Math.abs(msAndrews({ C: 0.4 }).value - (539 - 169.2)) < 1e-9);
});
test('4140-type composition: C 0.40, Mn 0.9, Cr 1.0, Mo 0.2 gives the hand-computed value', () => {
  const r = msAndrews({ C: 0.4, Mn: 0.9, Cr: 1.0, Mo: 0.2 });
  assert.ok(Math.abs(r.value - (539 - 169.2 - 27.36 - 12.1 - 1.5)) < 1e-9);
  assert.equal(r.extrapolated, false);
});
test('every element lowers Ms; carbon most per wt%', () => {
  const base = msAndrews({ C: 0.3 }).value;
  for (const el of ['Mn', 'Ni', 'Cr', 'Mo']) assert.ok(msAndrews({ C: 0.3, [el]: 1 }).value < base, el);
  assert.ok(base - msAndrews({ C: 1.3 }).value > base - msAndrews({ C: 0.3, Mn: 1 }).value);
});
test('outside the fitted range is flagged extrapolated', () => {
  const r = msAndrews({ C: 0.8, Cr: 8 });
  assert.equal(r.extrapolated, true);
  assert.deepEqual(r.outside.sort(), ['C', 'Cr']);
});

import { ae3Andrews } from '../src/model/steelAlloy.js';
import { T_A3_PURE, T_EUTECTOID, X_EUTECTOID } from '../src/model/feC.js';

test('Andrews Ae3 hand check: plain 0.40 wt% C is 910 - 203 sqrt(0.4) = 781.6 C', () => {
  assert.ok(Math.abs(ae3Andrews({ C: 0.4 }).value - (910 - 203 * Math.sqrt(0.4))) < 1e-9);
});
test('Ae3 rises with Si, V, Mo and falls with Ni, Mn, Cr', () => {
  const base = ae3Andrews({ C: 0.3 }).value;
  for (const el of ['Si', 'V', 'Mo']) assert.ok(ae3Andrews({ C: 0.3, [el]: 0.5 }).value > base, el);
  for (const el of ['Ni', 'Mn', 'Cr']) assert.ok(ae3Andrews({ C: 0.3, [el]: 0.5 }).value < base, el);
});
test('Ae3 is flagged extrapolated above 0.6 wt% C', () => {
  assert.equal(ae3Andrews({ C: 0.8 }).extrapolated, true);
  assert.equal(ae3Andrews({ C: 0.4 }).extrapolated, false);
});

// Comparison of this project's linear A3 line with Andrews' empirical Ae3 for plain carbon steel.
// Band declared before running: +/-15 C. Andrews is a fit to steel data, not a measurement itself.
// KNOWN FAILURE (todo): the linear A3 line is 13-44 C above Andrews over 0.1-0.6 wt% C.
test('linear A3 line vs Andrews Ae3, plain carbon, 0.1-0.6 wt% C', { todo: 'known: linear A3 is 13-44 C above Andrews over 0.1-0.6 wt% C (largest at 0.1-0.2)' }, () => {
  const a3 = (x) => T_A3_PURE - (T_A3_PURE - T_EUTECTOID) * (x / X_EUTECTOID);
  let worst = 0;
  for (const x of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]) {
    const model = a3(x), ref = ae3Andrews({ C: x }).value;
    console.log(`  C=${x}: model A3 ${model.toFixed(1)}  Andrews ${ref.toFixed(1)}  resid ${(model - ref).toFixed(1)} C`);
    worst = Math.max(worst, Math.abs(model - ref));
  }
  assert.ok(worst <= 15, `max |resid| = ${worst.toFixed(1)} C`);
});
