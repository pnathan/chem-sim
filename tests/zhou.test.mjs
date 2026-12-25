// Zhou, Johnson & Wadley (2004) 16-metal EAM table, from the NIST Interatomic Potentials Repository (setfl, gzipped in src/data/eam).
// CONSISTENCY (the authors fitted these): lattice constant, cohesive energy, elastic constants. Handbook values below are RECALLED (Kittel-type), not
// re-verified here. Band declared before running: +/-10 % on every quantity, per the user's standing target.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { parseSetfl, EamMD } from '../src/model/eamMD.js';
import { staticSurvey } from '../src/model/eamSurvey.js';

const table = parseSetfl(zlib.gunzipSync(fs.readFileSync(new URL('../src/data/eam/Zhou04_16metals.eam.alloy.gz', import.meta.url))).toString('utf8'));

test('16 elements parsed; bcc header constants converted to the conventional bcc constant (Fe 2.866 A)', () => {
  assert.equal(table.elements.length, 16);
  const fe = table.elements.find((e) => e.symbol === 'Fe');
  assert.equal(fe.lattice, 'bcc'); assert.ok(Math.abs(fe.a0 - 2.866) < 0.002);
});

const REF = { Cu: [3.615, 3.49, 137.8], Ag: [4.086, 2.95, 100.7], Au: [4.078, 3.81, 173.2], Ni: [3.524, 4.44, 186], Pd: [3.891, 3.89, 180.8], Pt: [3.924, 5.84, 278.3], Al: [4.05, 3.39, 76], Pb: [4.95, 2.03, 43], Fe: [2.866, 4.28, 168.3], Mo: [3.147, 6.82, 272.5], Ta: [3.306, 8.10, 200], W: [3.165, 8.90, 323] };
for (const [sym, [a, E, B]] of Object.entries(REF)) {
  test(`${sym}: lattice constant, cohesive energy and bulk modulus within 10 % of handbook values (fitted quantities)`, () => {
    const r = staticSurvey(table, sym);
    console.log(`  ${sym} ${r.lattice}: a ${r.a.toFixed(3)} (${(100 * (r.a / a - 1)).toFixed(1)}%), Ecoh ${r.Ecoh.toFixed(2)} (${(100 * (r.Ecoh / E - 1)).toFixed(1)}%), B ${r.B.toFixed(0)} (${(100 * (r.B / B - 1)).toFixed(1)}%)`);
    assert.ok(Math.abs(r.a / a - 1) < 0.1); assert.ok(Math.abs(r.Ecoh / E - 1) < 0.1); assert.ok(Math.abs(r.B / B - 1) < 0.1);
  });
}

test('bcc Fe crystal conserves energy (NVE drift < 1e-4 over 500 steps, 300 K)', () => {
  const md = new EamMD({ table, element: 'Fe', cells: 6, T: 300, seed: 3 });
  const E0 = md.totalEnergy(); for (let i = 0; i < 500; i++) md.step(0.2);
  assert.ok(Math.abs((md.totalEnergy() - E0) / E0) < 1e-4);
});
