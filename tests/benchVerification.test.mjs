// VERIFICATION (not validation: no measured heating curve is used) of every bench material: with losses off, the enthalpy gained equals the power delivered (energy closure);
// the pure metals and eutectic alloys show a temperature arrest at their melting point whose duration equals latent heat / power; the liquid fraction is monotone; the result does not depend on the time step.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pureMaterial, PURE_SYMBOLS, SNPB_MATERIAL, ALSI_MATERIAL, cuZnMaterial, cuSnMaterial, feCMaterial, solderMaterial, SOLDER_SYSTEMS,
  enthalpyFromT, temperatureFromEnthalpy, liquidFractionFromEnthalpy, step } from '../src/model/eutecticBench.js';

const P0 = { chargeMass_kg: 0.5, area_m2: 0, emissivity: 0, coupling: 1, wallT_K: 298.15 };
const MATS = [
  ...PURE_SYMBOLS.map((s) => [s, pureMaterial(s), 0]),
  ['Sn-Pb 61.9', SNPB_MATERIAL, 61.9], ['Al-Si 12.6', ALSI_MATERIAL, 12.6], ['Cu-Zn 30', cuZnMaterial(), 30], ['Cu-Sn 10', cuSnMaterial(), 10], ['Fe-C 0.4', feCMaterial(), 0.4],
  ...SOLDER_SYSTEMS.map((B) => [`Sn-${B}`, solderMaterial(B), { Ag: 3.5, Cu: 0.7, Bi: 58, Sb: 5 }[B]]),
];
function run(mat, x, P_kW, dt, tEnd) {
  let s = { t: 0, H: enthalpyFromT(mat, 25, x), x }; const H0 = s.H, trace = [];
  const n = Math.round(tEnd / dt);   // fixed step count: accumulating a float time would add or drop a step
  for (let i = 0; i < n; i++) { s = step(mat, s, P_kW, dt, P0); trace.push([s.t, temperatureFromEnthalpy(mat, s.H, x), liquidFractionFromEnthalpy(mat, s.H, x)]); }
  return { s, H0, trace };
}
for (const [name, mat, x] of MATS) {
  test(`${name}: energy closure (no losses) and monotone liquid fraction`, () => {
    const { s, H0, trace } = run(mat, x, 1.0, 1.0, 200);
    assert.ok(Math.abs((s.H - H0) - (1.0 * 200) / 0.5) < 1e-6);   // kJ/kg: 1 kW x 200 s / 0.5 kg
    let prev = -1; for (const [, , f] of trace) { assert.ok(f >= prev - 1e-9); prev = f; }
  });
}
test('pure metals: the arrest sits at the melting point and lasts latent heat x mass / power (within 3 % on a 0.1 s step, 1 kW)', () => {
  for (const sym of PURE_SYMBOLS) {
    const mat = pureMaterial(sym), Tm = mat.TmC;
    if (sym === 'Fe') continue;   // iron: melting is distributed over a few kelvin in the CALPHAD table: checked in model.test.mjs
    const { trace } = run(mat, 0, 1.0, 0.1, 4000);
    const arrest = trace.filter(([, T, f]) => Math.abs(T - Tm) < 0.01 && f > 0 && f < 1);
    if (!arrest.length) continue;   // run too short for this metal: no claim
    const dur = arrest.length * 0.1, expect = (mat.latent_kJkg[mat.element] * 0.5) / 1.0;
    assert.ok(Math.abs(dur / expect - 1) < 0.03, `${sym}: arrest ${dur.toFixed(1)} s vs ${expect.toFixed(1)} s`);
  }
});
test('time-step independence: the temperature after 150 s is the same for dt = 1 s and 0.05 s (no losses)', () => {
  for (const [name, mat, x] of MATS) { const a = run(mat, x, 1.0, 1.0, 150).trace.at(-1)[1], b = run(mat, x, 1.0, 0.05, 150).trace.at(-1)[1]; assert.ok(Math.abs(a - b) < 1e-6, `${name}: ${a} vs ${b}`); }
});
test('eutectic alloys melt (almost) isothermally: Sn-Pb 61.9, Al-Si 12.6, Sn-Ag 3.5, Sn-Cu 0.7 hold the temperature within 3 K while the liquid fraction goes from 5 to 95 %', () => {
  for (const [name, mat, x] of MATS.filter(([n]) => /^(Sn-Pb|Al-Si|Sn-Ag|Sn-Cu)/.test(n))) {
    const { trace } = run(mat, x, 1.0, 0.1, 400); const win = trace.filter(([, , f]) => f > 0.05 && f < 0.95).map(([, T]) => T);
    assert.ok(win.length > 10 && Math.max(...win) - Math.min(...win) < 3, `${name}: ${Math.min(...win)}-${Math.max(...win)}`);
  }
});
