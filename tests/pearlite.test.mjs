// Pearlite growth law (Seo et al. 2015, eq. 1): structural checks only. Known factors (equal lamellae,
// linear boundaries, mole fraction) are documented in src/model/pearlite.js and NOT applied, so these
// tests do not certify magnitudes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { growthRate, cGA, cGT, DB, scRatio } from '../src/model/pearlite.js';

test('no driving force at the eutectoid (727 C): the two gamma compositions meet', () => {
  assert.ok(Math.abs(cGA(727) - cGT(727)) < 1e-12);
  assert.equal(growthRate({ TC: 727, S: 1e-7, DV: 1e-15 }), 0);
});

test('driving force is positive below 727 C and grows with undercooling', () => {
  assert.ok(cGA(700) - cGT(700) > 0);
  assert.ok(cGA(650) - cGT(650) > cGA(700) - cGT(700));
});

test('no growth above the eutectoid', () => {
  assert.equal(growthRate({ TC: 740, S: 1e-7, DV: 1e-15 }), 0);
});

test('S_C/S lies between the volume-limit 1/2 and boundary-limit 2/3 (eq. 7 limits)', () => {
  for (const S of [1e-8, 1e-7, 1e-6]) {
    const r = scRatio({ S, DV: 1e-15, TC: 650 });
    assert.ok(r > 0.5 - 1e-9 && r < 2 / 3 + 1e-9, `S_C/S = ${r} at S=${S}`);
  }
});

test('boundary diffusion D_B follows Seo eq. 8 (Arrhenius, activation 124995 J/mol)', () => {
  const r = DB(700) / DB(650);
  const expected = Math.exp(-124995 / 8.314462618 * (1 / 973.15 - 1 / 923.15));
  assert.ok(Math.abs(Math.log(r) - Math.log(expected)) < 1e-9);
});

test('growth rate is finite and non-negative over a grid', () => {
  for (const TC of [500, 600, 650, 700, 726]) for (const S of [1e-8, 1e-7, 1e-6]) {
    const v = growthRate({ TC, S, DV: 1e-15 });
    assert.ok(Number.isFinite(v) && v >= 0, `v=${v} at ${TC} C, S=${S}`);
  }
});
