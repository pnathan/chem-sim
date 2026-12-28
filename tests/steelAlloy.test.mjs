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
import { a3Temperature } from '../src/model/feC.js';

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

// The model's A3 curve (Andrews form, held to 912 C at pure iron) against Andrews' own Ae3 for plain carbon steel.
// Band declared before running: +/-5 C. This checks the implementation of the shape, not an independent measurement.
// (The earlier straight line was 13-44 C high over 0.1-0.6 wt% C.)
test('model A3 curve vs Andrews Ae3, plain carbon, 0.1-0.6 wt% C', () => {
  const a3 = a3Temperature;
  let worst = 0;
  for (const x of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]) {
    const model = a3(x), ref = ae3Andrews({ C: x }).value;
    console.log(`  C=${x}: model A3 ${model.toFixed(1)}  Andrews ${ref.toFixed(1)}  resid ${(model - ref).toFixed(1)} C`);
    worst = Math.max(worst, Math.abs(model - ref));
  }
  assert.ok(worst <= 5, `max |resid| = ${worst.toFixed(1)} C`);
});

import { msSigmaForCarbon, MS_BENCHMARK } from '../src/model/steelAlloy.js';
test('Ms uncertainty follows the measured benchmark by carbon range (values from the 1,543-record database; see steelAlloy.js)', () => {
  assert.equal(msSigmaForCarbon(0.45), 18.7); assert.equal(msSigmaForCarbon(0.2), 31.9); assert.equal(msSigmaForCarbon(0.05), 145.4);
  assert.equal(MS_BENCHMARK.reduce((s, b) => s + b.n, 0), 1126);   // 605 + 444 + 77 rows with C below 0.6 inside the composition limits
  assert.equal(msAndrews({ C: 0.05 }).unreliable, true); assert.equal(msAndrews({ C: 0.4 }).unreliable, false);
});
