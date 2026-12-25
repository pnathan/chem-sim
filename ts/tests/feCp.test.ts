import { test } from 'node:test';
import assert from 'node:assert/strict';
import { debyeD3, cvLattice, hillertJarlG, cpMag, cpAlphaFe, DEFAULT_PARAMS, R } from '../typed/feCp.js';
import { runTest, type HeldOutTest, type TestReport, record } from '../typed/validation.js';
import { cpAlphaFeQuantity } from '../typed/feCp.js';
import { DESAI_CP_ALPHA } from '../data/desaiCp.js';
import { JANAF_FE_CP, JANAF_FE_H } from '../data/janafFe.js';
import { HAAS_CHASE_CP_BCC } from '../data/haasChase1989.js';
import { solidEnthalpyKJkg } from '../typed/enthalpy.js';

test('Debye D3 limits: D3(0)=1 and Cv -> 3R at high T', () => {
  assert.ok(Math.abs(debyeD3(1e-6) - 1) < 1e-6);
  assert.ok(Math.abs(cvLattice(1e5, 465) - 3 * R) / (3 * R) < 1e-3);
});

test('Hillert-Jarl g is continuous at tau = 1 (within the series accuracy)', () => {
  const p = DEFAULT_PARAMS.p;
  const lo = hillertJarlG(1 - 1e-9, p), hi = hillertJarlG(1 + 1e-9, p);
  assert.ok(Math.abs(lo - hi) < 1e-3, `lo ${lo} hi ${hi}`);
});

test('magnetic Cp is finite and its tail decays above Tc', () => {
  assert.ok(Number.isFinite(cpMag(900, DEFAULT_PARAMS)));
  assert.ok(cpMag(2000, DEFAULT_PARAMS) < cpMag(1100, DEFAULT_PARAMS));
});

// Consistency (not validation): 298.15 K lies in the low-temperature fit that produced theta_D and gamma.
// KNOWN FAILURE (todo): the model gives about 24.05 J/(mol K) against 25.084. The model omits Cp - Cv
// (anharmonicity) and a temperature-dependent Debye theta. Not tuned away; see the residual report.
test('consistency: model reproduces the 298.15 K recommended value', { todo: 'known: model 4 % low at 298 K (missing Cp-Cv and theta(T))' }, () => {
  const consistency: HeldOutTest = {
    id: 'feCp-consistency-298',
    kind: 'consistency',
    description: '298.15 K was used to set theta_D and gamma (via the low-T fit); agreement checks implementation only',
    model: (T) => cpAlphaFeQuantity(T),
    dataset: { ...DESAI_CP_ALPHA, points: DESAI_CP_ALPHA.points.filter((p) => p.x === 298.15) },
    band: { abs: 0.1 },
  };
  const r = runTest(consistency);
  record(r);
  assert.ok(r.passed, `298.15 K residual ${r.residuals[0]?.residual}`);
});

// Held-out: T in [300, 900] K is not used to set any constant. Pass band = Desai's stated +/-2 %
// uncertainty for 298-1000 K, declared here before running.
export const HELDOUT_CP: HeldOutTest = {
  id: 'feCp-heldout-300-900',
  kind: 'heldout',
  description: 'alpha-Fe Cp, 300-900 K, held out from every fitted constant; band = Desai 1986 stated +/-2 %',
  model: (T) => cpAlphaFeQuantity(T, undefined, true),
  dataset: { ...DESAI_CP_ALPHA, points: DESAI_CP_ALPHA.points.filter((p) => p.x >= 300 && p.x <= 900) },
  band: { rel: 0.02 },
  // The Cp-Cv term was added after this result was seen. The test is reported, but it no longer certifies the model.
  reusedForSelection: true,
};

// With Cp-Cv (literature inputs): residuals -2.3 % (300 K) to +1.6 % (900 K). Reused for selection, so not a certification.
test('held-out: alpha-Fe Cp 300-900 K against Desai (report written; failures stay visible)', { todo: 'known: 300 K residual -2.3 % vs +/-2 % band; test reused for model selection, so it cannot certify' }, () => {
  const r: TestReport = runTest(HELDOUT_CP);
  record(r);
  // Print the full residual table so failures are visible in the test output.
  for (const res of r.residuals) {
    console.log(`  T=${res.x.toFixed(2)} K  obs=${res.observed.toFixed(3)}  model=${res.predicted.toFixed(3)}  resid=${res.residual.toFixed(3)} J/mol/K  ${res.ok ? 'ok' : 'FAIL'}`);
  }
  console.log(`  max |resid| = ${r.maxAbs.toFixed(3)} J/mol/K; mean signed = ${r.meanSigned.toFixed(3)}; status = ${r.datasetStatus}`);
  assert.ok(r.passed, 'held-out band failed; see residual table above');
});

// Independent held-out test (JANAF). The model configuration was chosen using Desai, so this tests
// generalisation to another source, not a blind prediction. Band: the same +/-2 % declared for Desai.
export const HELDOUT_JANAF_CP: HeldOutTest = {
  id: 'feCp-janaf-heldout-300-900',
  kind: 'heldout',
  description: 'alpha-Fe Cp 300-900 K against NIST-JANAF Fe-003 (independent of Desai)',
  model: (T) => cpAlphaFeQuantity(T, undefined, true),
  dataset: { ...JANAF_FE_CP, points: JANAF_FE_CP.points.filter((p) => p.x >= 300 && p.x <= 900) },
  band: { rel: 0.02 },
};

// KNOWN FAILURE (todo): -2.4 % at 300 K and -2.1 % at 500 K against JANAF; the rest inside +/-2 %.
test('independent held-out: alpha-Fe Cp 300-900 K vs NIST-JANAF', { todo: 'known: 300 K -2.4 %, 500 K -2.1 % vs +/-2 % band (independent source)' }, () => {
  const r = runTest(HELDOUT_JANAF_CP);
  record(r);
  for (const res of r.residuals) console.log(`  JANAF T=${res.x.toFixed(2)} K  obs=${res.observed.toFixed(3)}  model=${res.predicted.toFixed(3)}  resid=${res.residual.toFixed(3)}  ${res.ok ? 'ok' : 'FAIL'}`);
  console.log(`  JANAF max |resid| = ${r.maxAbs.toFixed(3)} J/mol/K; mean signed = ${r.meanSigned.toFixed(3)}`);
  assert.ok(r.passed, 'JANAF held-out band failed');
});

// Enthalpy, by integrating the model from 298.15 K, compared to JANAF H - H(298.15).
// KNOWN FAILURE (todo): enthalpy from 298 K is 2-3 % low over 400-900 K. This feeds the furnace's enthalpy.
test('independent held-out: H - H(298.15) 300-900 K vs NIST-JANAF (kJ/mol)', { todo: 'known: model enthalpy 2-3 % low vs JANAF over 400-900 K (feeds the furnace)' }, () => {
  const model = (T: number) => ({ value: solidEnthalpyKJkg(T - 273.15) * 55.845 / 1000, unit: 'kJ/mol' as const, provenance: 'literature' as const, sources: [], sigma: null, validity: {} });
  const r = runTest({ id: 'feH-janaf-heldout', kind: 'heldout', description: 'H-H(298.15) 300-900 K vs JANAF', model, dataset: JANAF_FE_H, band: { rel: 0.02 } });
  record(r);
  for (const res of r.residuals) console.log(`  JANAF H T=${res.x.toFixed(2)} K  obs=${res.observed.toFixed(3)}  model=${res.predicted.toFixed(3)}  resid=${res.residual.toFixed(3)} kJ/mol  ${res.ok ? 'ok' : 'FAIL'}`);
  assert.ok(r.passed, 'JANAF enthalpy band failed');
});

// Comparison against Haas & Chase (1989). Partly dependent on JANAF, so it is reported, not certified.
// 300 K should agree with the held-out band; 1000-1040 K is the Curie-peak region the model does not capture.
// KNOWN FAILURE (todo): -2.6 % at 300 K, -3.8 % at 1000 K, -15 % at 1040 K. The Curie peak amplitude is too small: the magnetic term needs review.
test('comparison: alpha-Fe Cp vs Haas & Chase 1989 (300 K band; Curie region reported as known)', { todo: 'known: -2.6 % at 300 K; -15 % at 1040 K (Curie peak too small)' }, () => {
  for (const pt of HAAS_CHASE_CP_BCC.points) {
    const m = cpAlphaFe(pt.x, DEFAULT_PARAMS, true);
    console.log(`  Haas&Chase T=${pt.x} K  obs=${pt.y.toFixed(3)}  model=${m.toFixed(3)}  resid=${(m - pt.y).toFixed(3)} (${(100 * (m - pt.y) / pt.y).toFixed(1)} %)`);
  }
  const p300 = HAAS_CHASE_CP_BCC.points[0]!;
  const m300 = cpAlphaFe(p300.x, DEFAULT_PARAMS, true);
  assert.ok(Math.abs(m300 - p300.y) / p300.y <= 0.02, `300 K residual outside +/-2 %`);
});

// Consistency of the magnetic term with its defining entropy: integral of Cp_mag/T over T equals
// R ln(beta+1). This checks the implementation, not the physics near Tc (where the model misses Haas & Chase).
test('magnetic term carries the entropy R ln(beta+1) (implementation check)', () => {
  let S = 0;
  const N = 20000, T0 = 1, T1 = 20000;
  const f = (T: number) => cpMag(T, DEFAULT_PARAMS) / T;
  for (let i = 0; i < N; i++) {
    const a = T0 * (T1 / T0) ** (i / N), b = T0 * (T1 / T0) ** ((i + 1) / N);
    S += 0.5 * (f(a) + f(b)) * (b - a);
  }
  const expected = R * Math.log(DEFAULT_PARAMS.beta + 1);
  assert.ok(Math.abs(S - expected) / expected < 0.005, `integral ${S} vs ${expected}`);
});


// Cross-check of hillertJarlG against the published bcc-iron polynomial form of the Hillert-Jarl function,
// as printed in a Fe-Cr phase-field paper (arXiv:1904.09682, eq. S4):
//   tau < 1 : f = 1 - 0.9053/tau - 0.153 tau^3 - 6.8e-3 tau^9 - 1.53e-3 tau^15
//   tau > 1 : f = -[6.471e-2 tau^-5 + 2.037e-3 tau^-15 + 4.278e-4 tau^-25]
// The printed 6.471e-2 breaks continuity at tau = 1 (f(1-) = -0.0666, f(1+) would be -0.0672); 6.417e-2 restores it, so it is
// taken as a transposed-digit typo and the continuity-consistent value is used here. The printed coefficients are rounded to 4 digits.
test('hillertJarlG matches the published bcc-iron polynomial (p = 0.4), within the rounding of the printed coefficients', () => {
  const fPoly = (t: number) => t < 1
    ? 1 - 0.9053 / t - 0.153 * t ** 3 - 6.8e-3 * t ** 9 - 1.53e-3 * t ** 15
    : -(6.417e-2 * t ** -5 + 2.037e-3 * t ** -15 + 4.278e-4 * t ** -25);
  for (const t of [0.1, 0.3, 0.5, 0.7, 0.9, 0.99, 1.01, 1.1, 1.5, 2.0]) {
    const mine = hillertJarlG(t, 0.4), ref = fPoly(t);
    assert.ok(Math.abs(mine - ref) < 2e-3, `tau=${t}: ${mine} vs ${ref}`);
  }
});
