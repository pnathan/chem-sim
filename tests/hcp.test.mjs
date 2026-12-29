// hcp support in the MD engine: Co (Zhou 2004) and Mg (Sun-Mendelev 2006) cohesive energies and lattice forces; 4-atom orthorhombic hcp cell a x a sqrt3 x c.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import zlib from 'node:zlib';
import { parseSetfl, EamMD } from '../src/model/eamMD.js';

const rd = (p) => zlib.gunzipSync(fs.readFileSync(new URL(p, import.meta.url))).toString('utf8');
test('Co in the Zhou potential: hcp a = 2.506 A, c/a 1.623, E = -4.41 eV/atom (measured cohesive energy 4.39 eV: +0.5 %), zero force in the perfect lattice', () => {
  const t = parseSetfl(rd('../src/data/eam/Zhou04_16metals.eam.alloy.gz')), i = t.elements.findIndex((e) => e.symbol === 'Co'), e = t.elements[i];
  assert.equal(e.lattice, 'hcp'); assert.ok(Math.abs(e.a0 - 2.507) < 0.01); assert.equal(e.ca, 1.623);
  const md = new EamMD({ table: t, element: i, nx: 5, ny: 3, nz: 4, T: 0.001, seed: 1, skipBoxCheck: true });
  assert.equal(md.n, 4 * 5 * 3 * 4);
  assert.ok(Math.abs(md.pe / md.n + 4.39) / 4.39 < 0.02, `E ${md.pe / md.n}`);
  assert.ok(Math.max(...md.f.map(Math.abs)) < 1e-4);
});
test('Mg in the Sun-Mendelev potential: E = -1.528 eV/atom at a = 3.209, c/a = 1.623 (measured cohesive energy 1.51 eV: +1 %), zero force', () => {
  const t = parseSetfl(rd('../src/data/eam/Mg_Sun2006.eam.fs.gz'), { fs: true });
  const md = new EamMD({ table: t, element: 0, nx: 7, ny: 4, nz: 6, a: 3.209, ca: 1.623, structure: 'hcp', T: 0.001, seed: 1, skipBoxCheck: true });
  assert.ok(Math.abs(md.pe / md.n + 1.51) / 1.51 < 0.02, `E ${md.pe / md.n}`);
  assert.ok(Math.max(...md.f.map(Math.abs)) < 1e-4);
});
test('hcp nearest-neighbour count: every atom has 12 neighbours within 1.1 a (periodic) in the orthorhombic cell', () => {
  const t = parseSetfl(rd('../src/data/eam/Zhou04_16metals.eam.alloy.gz')), i = t.elements.findIndex((e) => e.symbol === 'Co'), md = new EamMD({ table: t, element: i, nx: 4, ny: 3, nz: 3, T: 0.001, seed: 1, skipBoxCheck: true });
  const a = t.elements[i].a0, L = [md.Lx, md.Ly, md.Lz]; let bad = 0;
  for (let p = 0; p < md.n; p++) { let c = 0; for (let q = 0; q < md.n; q++) if (q !== p) { let r2 = 0; for (let m = 0; m < 3; m++) { let d = md.x[3 * q + m] - md.x[3 * p + m]; d -= L[m] * Math.round(d / L[m]); r2 += d * d; } if (r2 < (1.1 * a) ** 2) c++; } if (c !== 12) bad++; }
  assert.equal(bad, 0);
});
