// Composition-independent carbon diffusivity in austenite (Bhadeshia 1981). Structural and consistency checks.
// The concentration factor is NOT included (documented approximation), so these do not certify D_V.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dPrimeCm2s, dPrimeM2s } from '../src/model/carbonDiffusion.js';

test('D-prime is increasing in temperature (Arrhenius-like)', () => {
  let prev = 0;
  for (const T of [900, 1000, 1100, 1200, 1300]) {
    const d = dPrimeCm2s(T);
    assert.ok(d > prev, `not increasing at ${T} K`);
    prev = d;
  }
});

test('D-prime at 1000 K is about 1.7e-10 cm^2/s, consistent with Bhadeshia 1981 Fig. 1 (within a factor 3)', () => {
  const d = dPrimeCm2s(1000);
  assert.ok(d > 0.5e-10 && d < 5e-10, `D' = ${d}`);
});

test('unit conversion: m^2/s = 1e-4 cm^2/s', () => {
  assert.ok(Math.abs(dPrimeM2s(1000) - dPrimeCm2s(1000) * 1e-4) < 1e-30);
});
