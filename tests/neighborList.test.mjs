// Verlet neighbour list for the EAM force loop. The list must be exact: forces, energy and dynamics must match the all-pairs loop
// (useNeighborList = false) to rounding. Cu (fcc) and Fe (bcc) from the Zhou 2004 setfl table.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { parseSetfl, EamMD } from '../src/model/eamMD.js';

const table = parseSetfl(zlib.gunzipSync(fs.readFileSync(new URL('../src/data/eam/Zhou04_16metals.eam.alloy.gz', import.meta.url))).toString('utf8'));

// mulberry32: small seeded PRNG in [0, 1)
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Random displacement of every coordinate by up to +-amp (A), seeded.
function displace(md, seed, amp) {
  const rnd = mulberry32(seed);
  for (let i = 0; i < md.x.length; i++) md.x[i] += amp * (2 * rnd() - 1);
}

// Forces, pair energy and virial with the list and with the all-pairs loop, from the same positions.
function forcesBothWays(md) {
  md.useNeighborList = false; md.computeForces();
  const fRef = Float64Array.from(md.f), peRef = md.pe, vRef = md.virial;
  md.useNeighborList = true; md.buildNeighborList(); md.computeForces();
  return { fRef, peRef, vRef, fList: Float64Array.from(md.f), peList: md.pe, vList: md.virial };
}

function maxForceDiff(a, b) { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; }

for (const [element, cells] of [['Cu', 4], ['Fe', 4]]) {
  test(`${element}, ${cells} cells: list forces equal all-pairs forces after 0.1 A random displacement`, () => {
    // 4 cells is below twice the Zhou cutoff (7.83 A): skipBoxCheck. Both paths use the same one-step minimum image, so they still must agree.
    const md = new EamMD({ table, element, cells, T: 0.001, seed: 7, skipBoxCheck: true });
    displace(md, 11, 0.1);
    const r = forcesBothWays(md);
    assert.ok(maxForceDiff(r.fRef, r.fList) < 1e-9, `max force diff ${maxForceDiff(r.fRef, r.fList)}`);
    assert.ok(Math.abs(r.peRef - r.peList) < 1e-9, `energy diff ${r.peRef - r.peList}`);
    assert.ok(Math.abs(r.vRef - r.vList) < 1e-9, `virial diff ${r.vRef - r.vList}`);
  });
}

// Cell-list build needs >= 3 cells per axis at cutoff + skin = 8.43 A: Cu 7 cells (L 25.3 A), Fe 10 cells (L 28.7 A). Smaller boxes scan all j.
for (const [element, cells] of [['Cu', 7], ['Fe', 10]]) {
  test(`${element}, ${cells} cells (cell-list build): list forces equal all-pairs forces`, () => {
    const md = new EamMD({ table, element, cells, T: 0.001, seed: 9 });
    displace(md, 5, 0.1);
    const r = forcesBothWays(md);
    assert.ok(maxForceDiff(r.fRef, r.fList) < 1e-9, `max force diff ${maxForceDiff(r.fRef, r.fList)}`);
    assert.ok(Math.abs(r.peRef - r.peList) < 1e-9, `energy diff ${r.peRef - r.peList}`);
  });
}

test('Cu, 7 cells: 300 NVE steps at 300 K agree with and without the list to 1e-6 relative', () => {
  const a = new EamMD({ table, element: 'Cu', cells: 7, T: 300, seed: 3 });
  const b = new EamMD({ table, element: 'Cu', cells: 7, T: 300, seed: 3 });
  b.useNeighborList = false;
  for (let s = 0; s < 300; s++) { a.step(0.2); b.step(0.2); }
  const Ea = a.totalEnergy(), Eb = b.totalEnergy();
  assert.ok(Math.abs(Ea - Eb) / Math.abs(Eb) < 1e-6, `E list ${Ea} vs all-pairs ${Eb}`);
});

test('Cu, 7 cells: hot NVE run (1500 K, 200 steps) forces list rebuilds and still agrees with all-pairs to 1e-6', () => {
  const a = new EamMD({ table, element: 'Cu', cells: 7, T: 1500, seed: 8 });
  const b = new EamMD({ table, element: 'Cu', cells: 7, T: 1500, seed: 8 });
  b.useNeighborList = false;
  for (let s = 0; s < 200; s++) { a.step(0.2); b.step(0.2); }
  const Ea = a.totalEnergy(), Eb = b.totalEnergy();
  assert.ok(Math.abs(Ea - Eb) / Math.abs(Eb) < 1e-6, `E list ${Ea} vs all-pairs ${Eb}`);
  assert.ok(a._nlBuilds > 3, `the list was rebuilt ${a._nlBuilds} time(s) in 200 steps`);
});

test('the list is rebuilt when the atom count or the position array changes', () => {
  const md = new EamMD({ table, element: 'Cu', cells: 6, T: 0.001, seed: 2 });
  const b0 = md._nlBuilds;
  md.computeForces();
  assert.equal(md._nlBuilds, b0, 'no rebuild for an unchanged cell');
  md.x = Float64Array.from(md.x);   // same contents, new array object
  md.computeForces();
  assert.equal(md._nlBuilds, b0 + 1, 'rebuild after the position array is replaced');
});

test('a uniform box scaling with positions (barostat-like) gives the same forces as the all-pairs loop', () => {
  const md = new EamMD({ table, element: 'Cu', cells: 6, T: 0.001, seed: 4 });
  const mu = 1.02;
  for (let i = 0; i < md.x.length; i++) md.x[i] *= mu;
  md.Lx *= mu; md.Ly *= mu; md.Lz *= mu;
  const r = forcesBothWays(md);
  assert.ok(maxForceDiff(r.fRef, r.fList) < 1e-9, `max force diff ${maxForceDiff(r.fRef, r.fList)}`);
  assert.ok(Math.abs(r.peRef - r.peList) < 1e-9);
});

test('timing sanity (printed only): 4000-atom Cu, 10 cells, force evaluation', () => {
  const md = new EamMD({ table, element: 'Cu', cells: 10, T: 300, seed: 6 });   // 10 cells: L 36.2 A, cell path
  assert.equal(md.n, 4000);
  const reps = 3;
  md.useNeighborList = true; md.buildNeighborList(); md.computeForces();
  let t0 = performance.now();
  for (let k = 0; k < reps; k++) md.computeForces();
  const tList = (performance.now() - t0) / reps;
  md.useNeighborList = false; md.computeForces();
  t0 = performance.now();
  for (let k = 0; k < reps; k++) md.computeForces();
  const tAll = (performance.now() - t0) / reps;
  console.log(`4000-atom Cu force evaluation: list ${tList.toFixed(1)} ms, all-pairs ${tAll.toFixed(1)} ms, speed-up ${(tAll / tList).toFixed(1)}x`);
});
