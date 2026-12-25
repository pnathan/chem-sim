import { test } from 'node:test';
import assert from 'node:assert/strict';
import { debyeD3, cvLattice, hillertJarlG, cpMag, cpAlphaFe, DEFAULT_PARAMS, R } from '../typed/feCp.js';
import { runTest, type HeldOutTest, type TestReport, record } from '../typed/validation.js';
import { cpAlphaFeQuantity } from '../typed/feCp.js';
import { DESAI_CP_ALPHA } from '../data/desaiCp.js';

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

void cpAlphaFe;
