// Morse molecular dynamics for Cu. Parameters verified against the NIST Interatomic Potentials Repository tabulation of the
// Girifalco-Weizer (1959) potential. Consistency = quantities the potential was fitted to; held-out = predictions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MorseMD, MORSE_CU } from '../src/model/morseMD.js';
import { morseE, equilibrium, elasticConstants, bulkModulusFromVolume } from '../src/model/morseLattice.js';

// NIST diatomic table (eV vs angstrom), 2026-12-25: the tabulated potential is the Morse form plus a constant shift of 3.429e-4 eV.
const NIST = [[2.0, 1.383697223], [2.5, -0.2002072108], [2.86, -0.3425341211], [3.5, -0.228212303], [4.0, -0.1308187116], [5.0, -0.03636531655], [6.0, -0.009288318901]];
test('Morse parameters reproduce the NIST tabulated Cu potential to 1e-5 eV at 7 points', () => {
  for (const [r, e] of NIST) assert.ok(Math.abs(morseE(MORSE_CU, r) + 3.429e-4 - e) < 1e-5, `r=${r}: ${morseE(MORSE_CU, r) + 3.429e-4} vs ${e}`);
});

test('NVE energy conservation: relative drift below 1e-4 over 1000 steps (256 atoms, 300 K start)', () => {
  const md = new MorseMD({ cells: 4, T: 300, seed: 3 });
  const E0 = md.totalEnergy();
  for (let i = 0; i < 1000; i++) md.step(0.2);
  const drift = Math.abs((md.totalEnergy() - E0) / E0);
  console.log(`  NVE drift ${drift.toExponential(2)}`);
  assert.ok(drift < 1e-4, `drift ${drift}`);
});

// CONSISTENCY (fitted quantities): lattice constant, cohesive energy and bulk modulus were inputs to the Girifalco-Weizer fit.
test('consistency: infinite-range lattice sum recovers the fitted lattice constant, cohesive energy and bulk modulus', () => {
  const eq = equilibrium();
  const c = elasticConstants(MORSE_CU, eq.a);
  console.log(`  a = ${eq.a.toFixed(3)} A (exp 3.615), E = ${eq.e.toFixed(3)} eV (exp about -3.5), B = ${c.B.toFixed(1)} GPa (exp about 137)`);
  assert.ok(Math.abs(eq.a - 3.615) / 3.615 < 0.005);
  assert.ok(Math.abs(eq.e + 3.5) / 3.5 < 0.02);
  assert.ok(Math.abs(c.B - 137) / 137 < 0.03);
});

// HELD-OUT elastic constants. Experimental Cu values RECALLED (Overton & Gaffney 1955): C11 168.4, C12 121.4, C44 75.4 GPa; not verified here.
// Band declared before running: +/-10 %.
test('held-out: C11 and C12 within 10 % of the recalled experimental values', () => {
  const c = elasticConstants();
  console.log(`  model C11 ${c.C11.toFixed(1)} C12 ${c.C12.toFixed(1)} C44 ${c.C44.toFixed(1)} GPa; recalled experiment 168.4, 121.4, 75.4`);
  assert.ok(Math.abs(c.C11 - 168.4) / 168.4 < 0.10);
  assert.ok(Math.abs(c.C12 - 121.4) / 121.4 < 0.10);
});
test('pair-potential property: the Cauchy relation C12 = C44 holds exactly', () => {
  const c = elasticConstants();
  assert.ok(Math.abs(c.C12 - c.C44) < 0.5, `C12 ${c.C12} C44 ${c.C44}`);
});
test('held-out: C44 within 10 % of the recalled experimental value', { todo: 'known: C44 is 63 % too high; a pair potential forces C12 = C44, while real Cu has C12/C44 about 1.6' }, () => {
  const c = elasticConstants();
  assert.ok(Math.abs(c.C44 - 75.4) / 75.4 < 0.10, `C44 ${c.C44}`);
});

// MD with cutoff 6.5 A plus the analytic tail correction reproduces the infinite-range lattice sum at low temperature.
// Band declared before running: lattice constant within 0.5 %, energy within 0.05 eV per atom.
test('MD at 5 K (NPT, tail-corrected) matches the infinite lattice sum: a = 3.606 A, E = -3.543 eV', () => {
  const md = new MorseMD({ cells: 4, T: 5, seed: 5 });
  for (let i = 0; i < 3000; i++) md.step(0.2, { Ttarget: 5, tauT: 10, Ptarget: 0, tauP: 50 });
  const a = md.L / 4, e = md.potentialPerAtom();
  console.log(`  MD 5 K: a = ${a.toFixed(4)} A, E = ${e.toFixed(3)} eV`);
  assert.ok(Math.abs(a - 3.606) / 3.606 < 0.005, `a ${a}`);
  assert.ok(Math.abs(e + 3.543) < 0.05, `E ${e}`);
});

// Internal consistency of two independent calculations: B from strain energies (C11 + 2 C12)/3 vs B from the E(V) curvature.
test('bulk modulus from the elastic constants equals the bulk modulus from the energy-volume curvature', () => {
  const eq = equilibrium();
  const c = elasticConstants(MORSE_CU, eq.a);
  const bV = bulkModulusFromVolume(MORSE_CU, eq.a);
  console.log(`  B from strain energies ${c.B.toFixed(2)} GPa; from E(V) curvature ${bV.toFixed(2)} GPa`);
  assert.ok(Math.abs(c.B - bV) / bV < 0.01, `${c.B} vs ${bV}`);
});

import { deriveMorse } from '../src/model/morseFit.js';
import { morsePotential, MD_METALS, SLAB_MELT_RATIO, MD_REJECTED } from '../src/data/morsePotentials.js';
import { energyPerAtom } from '../src/model/morseLattice.js';

// METHOD CHECK: deriving Cu parameters from (Ecoh 3.49 eV, a 3.615 A, B 137 GPa) reproduces the NIST-verified Girifalco-Weizer values.
// Declared band: 2 % on each parameter. (GW used slightly different input values, so exact equality is not expected.)
test('the Girifalco-Weizer derivation reproduces the verified Cu parameters within 2 %', () => {
  const r = deriveMorse({ Ecoh_eV: 3.49, a: 3.615, B_GPa: 137 });
  const ref = { D: 0.3429, alpha: 1.3588, r0: 2.866 };
  for (const k of ['D', 'alpha', 'r0']) {
    console.log(`  ${k}: derived ${r[k].toFixed(4)} vs verified ${ref[k]} (${(100 * (r[k] / ref[k] - 1)).toFixed(2)} %)`);
    assert.ok(Math.abs(r[k] / ref[k] - 1) < 0.02, `${k}`);
  }
});

test('each derived potential recovers its own inputs through the lattice sum (consistency)', () => {
  for (const sym of ['Al', 'Ni']) {
    const pot = morsePotential(sym), inp = pot.inputs;
    const eq = equilibrium(pot, pot.a0 - 0.15, pot.a0 + 0.15, 0.001);
    const c = elasticConstants(pot, eq.a);
    console.log(`  ${sym}: a ${eq.a.toFixed(3)} (input ${pot.a0.toFixed(3)}), E ${eq.e.toFixed(3)} (input -${inp.Ecoh_eV}), B ${c.B.toFixed(1)} (input ${inp.B_GPa})`);
    assert.ok(Math.abs(eq.a - pot.a0) / pot.a0 < 0.005);
    assert.ok(Math.abs(eq.e + inp.Ecoh_eV) / inp.Ecoh_eV < 0.01);
    assert.ok(Math.abs(c.B - inp.B_GPa) / inp.B_GPa < 0.03);
  }
});

test('registry: Cu, Al, Ni offered with measured slab ratios; Pb rejected with the reason recorded', () => {
  assert.deepEqual(MD_METALS, ['Cu', 'Al', 'Ni', 'Fe']);
  for (const m of MD_METALS) assert.ok(SLAB_MELT_RATIO[m] > 0.5 && SLAB_MELT_RATIO[m] < 2);
  assert.ok(MD_REJECTED.Pb);
  assert.ok(morsePotential('Cu').status.startsWith('verified'));
});

import { vacancyEnergies } from '../src/model/vacancy.js';
// Vacancy energetics. THEORY (not fitted): for a pure pair potential, E_f is close to the cohesive energy (the Cauchy-type relation; real metals have
// E_f / E_coh about 0.3-0.4). Band declared before the run: E_f within 15 % of the lattice-sum cohesive energy. Experiment values (recalled, unverified):
// Cu E_f 1.28 eV, self-diffusion Q 2.04 eV.
test('Cu: relaxed vacancy formation energy is close to the cohesive energy, as a pair potential requires; migration barrier is positive', () => {
  const r = vacancyEnergies(MORSE_CU, 3.6153);
  console.log(`  Cu Morse: E_f ${r.Ef.toFixed(2)} eV, E_m ${r.Em.toFixed(2)} eV, Q ${r.Q.toFixed(2)} eV (recalled experiment: 1.28, about 0.7-0.8, 2.04)`);
  assert.ok(r.converged);
  assert.ok(Math.abs(r.Ef - 3.543) / 3.543 < 0.15, `E_f ${r.Ef}`);
  assert.ok(r.Em > 0.3 && r.Em < 1.2, `E_m ${r.Em}`);
});
test('Cu: vacancy formation energy within 20 % of the recalled experimental 1.28 eV', { todo: 'known: a pair potential gives E_f about the cohesive energy (3.2 eV), 2.5 times the measured value' }, () => {
  const r = vacancyEnergies(MORSE_CU, 3.6153);
  assert.ok(Math.abs(r.Ef - 1.28) / 1.28 < 0.2, `E_f ${r.Ef}`);
});
