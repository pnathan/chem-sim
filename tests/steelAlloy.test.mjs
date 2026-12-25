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
