// Meyer & Entel (1998) Fe EAM (NIST funcfl file, pair_style eam), built for the martensite-austenite transformation in Fe-Ni.
// Static results only: melting in this potential was NOT obtained (see MILESTONES.md). Handbook values RECALLED, not re-verified here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { parseFuncfl, EamMD } from '../src/model/eamMD.js';

const table = parseFuncfl(zlib.gunzipSync(fs.readFileSync(new URL('../src/data/eam/Fe_MeyerEntel1998.eam.gz', import.meta.url))).toString('utf8'));
const E = (a, structure) => { const cells = Math.ceil(2.05 * table.cutoff / a); const md = new EamMD({ table, element: 0, cells, a, T: 0.001, structure }); return md.pe / md.n; };
const scan = (structure, lo, hi) => { let best = [Infinity, 0]; for (let a = lo; a <= hi; a += 0.004) { const v = E(a, structure); if (v < best[0]) best = [v, a]; } return best; };

test('funcfl parser: Fe, bcc, a0 2.867 A, 20001-point tables, cutoff 4.41 A; pair term r*phi = 27.2*0.529*Z^2 is positive and decays', () => {
  assert.equal(table.elements[0].symbol, 'Fe'); assert.equal(table.elements[0].lattice, 'bcc'); assert.equal(table.Nr, 20001); assert.ok(Math.abs(table.cutoff - 4.409) < 0.01);
  assert.ok(table.rphi[10000] > 0 && table.rphi[20000] < table.rphi[10000]);
});
test('bcc Fe: lattice constant within 1 % of 2.866 A and cohesive energy within 5 % of 4.28 eV', () => {
  const [e, a] = scan('bcc', 2.8, 2.95);
  console.log(`  bcc a ${a.toFixed(3)} A, Ecoh ${(-e).toFixed(3)} eV`);
  assert.ok(Math.abs(a / 2.866 - 1) < 0.01); assert.ok(Math.abs(-e / 4.28 - 1) < 0.05);
});
test('fcc Fe is a stable minimum slightly above bcc: 0 < E(fcc) - E(bcc) < 0.15 eV/atom (CALPHAD-type estimates are a few hundredths of an eV; recalled)', () => {
  const [eb] = scan('bcc', 2.8, 2.95), [ef, af] = scan('fcc', 3.5, 3.8);
  console.log(`  fcc a ${af.toFixed(3)} A, E(fcc)-E(bcc) = ${(ef - eb).toFixed(4)} eV`);
  assert.ok(ef - eb > 0 && ef - eb < 0.15);
});
