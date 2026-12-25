// Sn-Pb bench model. Tests are consistency and conservation checks, NOT validation (M1 needs measured cooling data).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SNPB_MATERIAL as M, enthalpyFromT, temperatureFromEnthalpy, step, DEFAULTS_SNPB as P } from '../src/model/eutecticBench.js';

const close = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `expected ${a} ~ ${b} (tol ${tol})`);

test('round trip across composition and temperature (non-plateau)', () => {
  for (const x of [5, 40, 61.9, 80, 95]) {
    for (let T = 40; T <= 320; T += 10) {
      if (x === 61.9 && T === 183) continue;
      close(temperatureFromEnthalpy(M, enthalpyFromT(M, T, x), x), T, 1e-6);
    }
  }
});

test('eutectic composition melts on a plateau at 183 C spanning the latent heat', () => {
  const H1 = enthalpyFromT(M, 183, 61.9);
  close(temperatureFromEnthalpy(M, H1 + 10, 61.9), 183, 1e-9);
  close(temperatureFromEnthalpy(M, H1 + 30, 61.9), 183, 1e-9);
  assert.ok(temperatureFromEnthalpy(M, H1 + 60, 61.9) > 183);
});

test('energy conservation with no radiation: dH = eta P t / m', () => {
  const p = { ...P, emissivity: 0 };
  let s = { t: 0, H: enthalpyFromT(M, 25, 61.9), x: 61.9 };
  const H0 = s.H, Pk = 1;
  for (let i = 0; i < 4000; i++) s = step(M, s, Pk, 0.05, p);
  const expected = (p.coupling * Pk * 1000 * 200) / p.chargeMass_kg / 1000;
  close(s.H - H0, expected, 1e-6);
});

test('pure Pb and pure Sn melt at their own melting points', () => {
  close(temperatureFromEnthalpy(M, enthalpyFromT(M, 327.5, 0) + 1, 0), 327.5, 1e-3);
  close(temperatureFromEnthalpy(M, enthalpyFromT(M, 231.9, 100) + 1, 100), 231.9, 1e-3);
});

import { liquidFractionFromEnthalpy } from '../src/model/eutecticBench.js';
test('liquid fraction on the eutectic plateau follows enthalpy (linear across the latent heat)', () => {
  const H1 = enthalpyFromT(M, 183, 61.9);
  close(liquidFractionFromEnthalpy(M, H1, 61.9), 0, 1e-12);
  const L = 0.619 * M.latent_kJkg.Sn + 0.381 * M.latent_kJkg.Pb; // composition-weighted latent heat at 61.9 wt% Sn (~45.3)
  close(liquidFractionFromEnthalpy(M, H1 + L / 2, 61.9), 0.5, 1e-9);
  close(liquidFractionFromEnthalpy(M, H1 + L + 5, 61.9), 1, 1e-12);
});

// Measured latent heat check: Chang, Hon & Wang (2004), Materials Transactions 45, 606, states the
// Sn-37Pb eutectic melts at 183 C with a heat of fusion of 45.2 J/g. Band +/-2 J/g, declared here.
// Their table lists 104.2 J/g for the same alloy, which exceeds pure Sn (60.6 J/g); that entry is not used.
test('latent heat at 61.9 wt% Sn agrees with the measured DSC value (45.2 J/g, Chang 2004)', () => {
  const L = 0.619 * M.latent_kJkg.Sn + 0.381 * M.latent_kJkg.Pb;
  console.log(`  model latent ${L.toFixed(2)} J/g vs measured 45.2 J/g`);
  assert.ok(Math.abs(L - 45.2) <= 2, `latent ${L} outside 45.2 +/- 2 J/g`);
});
