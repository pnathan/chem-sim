// CALPHAD enthalpy of Fe-C (open MatCalc steel database via pycalphad) vs NIST-JANAF iron (Fe-003, read earlier and stored in ts/data/janafFe.ts; data in dist/ after the TypeScript build).
// The Gibbs-energy model is fitted to measured iron data by its authors, so this is a check of an evaluated thermodynamic model against the JANAF evaluation, not a prediction. The old physics model is shown for comparison.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tableEnthalpy, tableTemperature, tableLiquidFraction, gammaEnthalpy } from '../src/model/feCTable.js';
import { enthalpyFromTPhysics } from '../src/model/furnace.js';
import { JANAF_FE_H, JANAF_FE_CP } from '../dist/data/janafFe.js';

const M = 55.845;
test('pure iron H(T) - H(298 K) from CALPHAD is within 1.5 % of JANAF at 400-900 K (the old physics model is 3-4 % low there)', () => {
  let worstOld = 0;
  for (const p of JANAF_FE_H.points) {
    if (p.x < 400) continue;
    const TC = p.x - 273.15, ref = (p.y * 1000) / M, tab = tableEnthalpy(TC, 0) - tableEnthalpy(25, 0), old = enthalpyFromTPhysics(TC, 0) - enthalpyFromTPhysics(25, 0);
    assert.ok(Math.abs(tab / ref - 1) < 0.015, `${p.x} K: ${tab} vs ${ref}`);
    worstOld = Math.max(worstOld, Math.abs(old / ref - 1));
  }
  console.log(`  worst old-physics-model error over the same points: ${(100 * worstOld).toFixed(1)} %`);
  assert.ok(worstOld > 0.03);
});
test('Curie anomaly: the heat capacity of iron at 1000 K (727 C) from the table is within 10 % of JANAF (54.43 J/mol/K); the old model was 15 % low there', () => {
  const ref = JANAF_FE_CP.points.find((p) => p.x === 1000).y / M;   // kJ/kg/K
  const cp = (tableEnthalpy(731.85, 0) - tableEnthalpy(721.85, 0)) / 10;
  console.log(`  Cp(1000 K): table ${(cp * M).toFixed(1)} J/mol/K vs JANAF ${(ref * M).toFixed(1)}`);
  assert.ok(Math.abs(cp / ref - 1) < 0.1);
});
test('heat of fusion of iron from the table equals the measured 13.8 kJ/mol (247 kJ/kg) within 5 %', () => {
  const step = tableEnthalpy(1550, 0) - tableEnthalpy(1530, 0) - 20 * 0.8;
  assert.ok(Math.abs(step / 247 - 1) < 0.05, `${step}`);
});
test('eutectoid steel: the equilibrium table has the transformation heat step at 727 C (50-120 kJ/kg); retained austenite has none', () => {
  const step = tableEnthalpy(735, 0.76) - tableEnthalpy(720, 0.76) - 15 * 0.65, gstep = gammaEnthalpy(735, 0.76) - gammaEnthalpy(720, 0.76) - 15 * 0.65;
  console.log(`  transformation heat at 727 C: ${step.toFixed(0)} kJ/kg; retained austenite step: ${gstep.toFixed(1)} kJ/kg`);
  assert.ok(step > 50 && step < 120); assert.ok(Math.abs(gstep) < 12);
});
test('inversion round-trips and the liquid fraction is monotone with temperature', () => {
  for (const x of [0, 0.4, 0.85, 3.5]) { let prev = -1; for (let T = 25; T <= 1650; T += 17) { assert.ok(Math.abs(tableTemperature(tableEnthalpy(T, x), x) - T) < 1e-3); const f = tableLiquidFraction(T, x); assert.ok(f >= prev - 1e-9); prev = f; } }
});
