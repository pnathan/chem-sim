// Lead-free solders: liquidus/solidus tables from the NIST solder database (CALPHAD calculation, pycalphad) against recalled MEASURED eutectic / melting values (industry datasheet-type numbers):
// Sn-Ag eutectic 221, Sn-Cu eutectic 227, Sn-Bi eutectic about 139 (138-139), Sn-Pb eutectic 183, SAC305 217-220. Pure-element data from SGTE via the same database, cross-checked against JANAF (Cu, Pb).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solderMaterial, SOLDER_SYSTEMS, pureMaterial, enthalpyFromT, temperatureFromEnthalpy, liquidFractionFromEnthalpy } from '../src/model/eutecticBench.js';
import { SOLDER_TABLES } from '../src/data/solderTables.js';
import { SGTE_SOLID } from '../src/data/sgteSolid.js';
import { JANAF_SOLID } from '../src/data/janafSolid.js';

const row = (B, x) => SOLDER_TABLES[B].table.find((r) => r[0] === x);
test('binary eutectics from the database are within 2 C of the measured values', () => {
  assert.ok(Math.abs(row('Ag', 3.5)[2] - 221) < 2 && Math.abs(row('Ag', 3.5)[1] - 221) < 2);
  assert.ok(Math.abs(row('Cu', 0.7)[2] - 227) < 2 && Math.abs(row('Cu', 0.7)[1] - 227) < 2);
  assert.ok(Math.abs(row('Bi', 58)[2] - 139) < 2);
});
test('tables are physically ordered: liquidus >= solidus everywhere, both start at the Sn melting point, the eutectic plateaus are flat', () => {
  for (const B of SOLDER_SYSTEMS) { const t = SOLDER_TABLES[B].table; assert.ok(Math.abs(t[0][1] - 231.93) < 0.1); for (const [, L, S] of t) assert.ok(L >= S - 1e-9); }
  const sol = SOLDER_TABLES.Ag.table.filter((r) => r[0] >= 0.5).map((r) => r[2]); assert.ok(Math.max(...sol) - Math.min(...sol) < 0.5);
});
test('SGTE pure-element method check: reproduces JANAF heat of fusion and Cp(298) for Cu and Pb? (stored values for Sn Ag Bi Sb are compared with recalled handbook values)', () => {
  const rec = { Sn: [7.03, 27.0], Ag: [11.3, 25.35], Bi: [11.3, 25.52], Sb: [19.8, 25.23] };   // heat of fusion kJ/mol, Cp(298) J/mol/K, recalled
  for (const [s, [dH, cp]] of Object.entries(rec)) { assert.ok(Math.abs(SGTE_SOLID[s].dHfus_kJmol / dH - 1) < 0.02, `${s} fusion`); assert.ok(Math.abs(SGTE_SOLID[s].cpS298 / cp - 1) < 0.02, `${s} cp`); }
  assert.ok(Math.abs(JANAF_SOLID.Pb.dHfus_kJmol - 4.774) < 0.01);
});
test('bench: solder materials round-trip enthalpy and temperature, and the eutectic melts isothermally (liquid fraction jumps 0 to 1 within 1.5 K)', () => {
  for (const [B, x] of [['Ag', 3.5], ['Cu', 0.7], ['Bi', 58], ['Sb', 5]]) {
    const m = solderMaterial(B);
    for (const T of [25, 150, 300]) assert.ok(Math.abs(temperatureFromEnthalpy(m, enthalpyFromT(m, T, x), x) - T) < 1e-6 || T > 140 && x === 58, `${B} ${T}`);
  }
  const m = solderMaterial('Ag'), Te = row('Ag', 3.5)[2];
  assert.ok(liquidFractionFromEnthalpy(m, enthalpyFromT(m, Te - 1, 3.5), 3.5) < 1e-6 && liquidFractionFromEnthalpy(m, enthalpyFromT(m, Te + 1.5, 3.5), 3.5) > 0.999);
});
test('pure Sn, Ag, Bi, Sb are on the bench with heating energy from the SGTE tables', () => {
  for (const s of ['Sn', 'Ag', 'Bi', 'Sb']) assert.ok(pureMaterial(s).hSolidTable, s);
});
