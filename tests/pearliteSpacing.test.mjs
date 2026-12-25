import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pearliteSpacingUm, spacingFromTemperature, cementiteFractionInPearlite } from '../src/model/pearliteSpacing.js';

test('S = 8.02 / dT micrometres: 77 K undercooling gives about 104 nm', () => {
  assert.ok(Math.abs(pearliteSpacingUm(77) - 8.02 / 77) < 1e-12);
  assert.ok(Math.abs(pearliteSpacingUm(77) * 1000 - 104.2) < 0.2);
});
test('spacing decreases as undercooling increases; none without undercooling', () => {
  assert.ok(pearliteSpacingUm(100) < pearliteSpacingUm(50));
  assert.equal(pearliteSpacingUm(0), null);
  assert.equal(pearliteSpacingUm(-5), null);
});
test('measured-range flag: below 20 K and above 200 K undercooling is extrapolated', () => {
  assert.equal(spacingFromTemperature(720).extrapolated, true);    // dT 7
  assert.equal(spacingFromTemperature(650).extrapolated, false);   // dT 77
  assert.equal(spacingFromTemperature(450).extrapolated, true);    // dT 277
});
test('cementite share of pearlite is the lever-rule 0.111', () => {
  assert.ok(Math.abs(cementiteFractionInPearlite() - 0.111) < 1e-3);
});
