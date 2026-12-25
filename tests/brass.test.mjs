// Alpha-brass from the Clement & Auger (2022) Cu-Zn EAM (NIST setfl). Random substitutional Zn on fcc Cu, atoms relaxed.
// Experimental lattice constants RECALLED (alpha brass: a = 3.6147 A for Cu rising by about 0.0026 A per at% Zn, about 3.69 A at 30 at% Zn), not re-verified here.
// Band declared before running: +/-1 % on the lattice constant at each composition. These are properties the potential's authors probably targeted: consistency, not held out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { parseSetfl } from '../src/model/eamMD.js';
import { alloyLattice } from '../src/model/alloyLattice.js';

const table = parseSetfl(zlib.gunzipSync(fs.readFileSync(new URL('../src/data/eam/CuZn_Clement2022.eam.alloy.gz', import.meta.url))).toString('utf8'));
const cu = table.elements.findIndex((e) => e.symbol === 'Cu'), zn = table.elements.findIndex((e) => e.symbol === 'Zn');

test('table has Zn and Cu; Cu lattice constant filled from the standard value', () => {
  assert.ok(cu >= 0 && zn >= 0); assert.equal(table.elements[cu].a0, 3.615);
});
for (const x of [0, 0.2, 0.3]) {
  test(`Cu-${100 * x} at% Zn lattice constant within 1 % of 3.6147 + 0.0026 per at% Zn`, () => {
    const r = alloyLattice(table, cu, zn, x, 3), exp = 3.6147 + 0.0026 * 100 * x;
    console.log(`  Cu-${100 * x}Zn: a = ${r.a.toFixed(4)} A (recalled experiment ${exp.toFixed(4)}), ${(100 * (r.a / exp - 1)).toFixed(2)} %`);
    assert.ok(Math.abs(r.a / exp - 1) < 0.01, `a ${r.a}`);
  });
}
test('lattice constant grows monotonically with Zn content (size effect arises from the potential, not from a rule)', () => {
  const a = [0, 0.15, 0.3].map((x) => alloyLattice(table, cu, zn, x, 5).a);
  assert.ok(a[0] < a[1] && a[1] < a[2], a.join(' '));
});
