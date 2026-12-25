// Carbon in bcc iron from the Hepburn & Ackland (2008) Fe-C EAM/FS potential (NIST). The potential was fitted to first-principles defect energies, NOT to
// martensite or carbon diffusion, so the tetragonality and the migration barrier are held out. Experimental values RECALLED, not re-verified here.
// FS density-table convention: rho_i += table of the neighbour's element block indexed by i (LAMMPS pair_eam_fs); recorded as a risk in MILESTONES.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { parseSetfl } from '../src/model/eamMD.js';
import { staticSurvey } from '../src/model/eamSurvey.js';
import { zenerOrderedFeC, carbonMigrationBarrier } from '../src/model/interstitial.js';

const table = parseSetfl(zlib.gunzipSync(fs.readFileSync(new URL('../src/data/eam/FeC_HepburnAckland2008.eam.fs.gz', import.meta.url))).toString('utf8'), { fs: true });

test('Fe-C table: two elements, Finnis-Sinclair density tables, Fe is bcc', () => {
  assert.deepEqual(table.elements.map((e) => e.symbol), ['Fe', 'C']); assert.ok(table.fs); assert.equal(table.elements[0].lattice, 'bcc');
});
test('pure Fe of this potential: a within 1 % of 2.866 A, B within 10 % of 168 GPa, Ecoh within 10 % of 4.28 eV, C-prime within 10 % of 48.4 GPa', () => {
  const r = staticSurvey(table, 'Fe');
  console.log(`  Fe: a ${r.a.toFixed(3)} Ecoh ${r.Ecoh.toFixed(2)} B ${r.B.toFixed(0)} C' ${r.Cprime.toFixed(1)}`);
  assert.ok(Math.abs(r.a / 2.866 - 1) < 0.01); assert.ok(Math.abs(r.B / 168 - 1) < 0.1); assert.ok(Math.abs(r.Ecoh / 4.28 - 1) < 0.1); assert.ok(Math.abs(r.Cprime / 48.4 - 1) < 0.1);
});
// HELD OUT. Kurdjumov-Kaminsky: martensite tetragonality c/a = 1 + 0.045 wt% C (valid to about 1.4 wt%). Band declared before running: slope within 10 %.
test('held out: Zener-ordered carbon gives c/a - 1 = 0.045 per wt% C within 10 % (martensite tetragonality from the atoms)', () => {
  const pts = [];
  for (const n of [2, 4, 6]) { const v = []; let wt = 0; for (const seed of [1, 2, 3]) { const r = zenerOrderedFeC(table, n, 4, seed); assert.ok(r.relax.converged, `n ${n} seed ${seed}`); v.push(r.ca - 1); wt = r.wtPct; } pts.push([wt, v.reduce((p, c) => p + c, 0) / v.length]); }
  const slope = pts.reduce((p, r) => p + r[0] * r[1], 0) / pts.reduce((p, r) => p + r[0] * r[0], 0);
  console.log(`  tetragonality slope ${slope.toFixed(4)} per wt% C (Kurdjumov 0.045)`);
  assert.ok(Math.abs(slope / 0.045 - 1) < 0.1, `slope ${slope}`);
});
test('carbon prefers the octahedral site: tetrahedral site is higher in energy by more than 0.3 eV', () => {
  const r = carbonMigrationBarrier(table);
  assert.ok(r.barrier > 0.3, `barrier ${r.barrier}`);
});
test('held out: octahedral-to-octahedral migration barrier within 10 % of 0.85 eV', { todo: 'known: model barrier 0.68 eV, 20 % low (measured activation energy for C diffusion in alpha-Fe is 0.83-0.87 eV, recalled)' }, () => {
  const r = carbonMigrationBarrier(table);
  assert.ok(Math.abs(r.barrier / 0.85 - 1) < 0.1, `barrier ${r.barrier}`);
});
