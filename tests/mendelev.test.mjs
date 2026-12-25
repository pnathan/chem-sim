// Mendelev et al. EAM potentials from the NIST repository: Al (Mendelev, Kramer, Becker & Asta 2008, fitted with melting properties and liquid structure in mind) and
// Fe (Mendelev et al. 2003, potential #5; crystal and liquid iron). Handbook values RECALLED, not re-verified here. Bands declared before running.
// Static properties: consistency (fitted). Elastic C' = (C11 - C12)/2 and melting point: held out. Melting points were measured with scripts/coexistence.mjs
// (4 temperatures, 40 ps each, 2026-12-25), too slow for the automated suite; results are in MILESTONES.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { parseSetfl } from '../src/model/eamMD.js';
import { staticSurvey } from '../src/model/eamSurvey.js';

const load = (f) => parseSetfl(zlib.gunzipSync(fs.readFileSync(new URL(`../src/data/eam/${f}`, import.meta.url))).toString('utf8'));
const al = load('Al_Mendelev2008.eam.fs.gz'), fe = load('Fe_Mendelev2003_5.eam.fs.gz');

test('Al (Mendelev 2008): a, Ecoh, B within 5 % of 4.05 A, 3.39 eV, 76 GPa; C-prime within 10 % of 23.5 GPa (held out; experiment (108.2 - 61.3)/2 recalled)', () => {
  const r = staticSurvey(al, 'Al');
  console.log(`  Al: a ${r.a.toFixed(3)} Ecoh ${r.Ecoh.toFixed(2)} B ${r.B.toFixed(1)} C' ${r.Cprime.toFixed(1)}`);
  assert.ok(Math.abs(r.a / 4.05 - 1) < 0.05); assert.ok(Math.abs(r.Ecoh / 3.39 - 1) < 0.05); assert.ok(Math.abs(r.B / 76 - 1) < 0.05); assert.ok(Math.abs(r.Cprime / 23.5 - 1) < 0.1);
});
test('Fe (Mendelev 2003 #5): a, Ecoh, B within 7 % of 2.866 A, 4.28 eV, 168 GPa; C-prime within 10 % of 48.4 GPa (held out; (231.4 - 134.7)/2 recalled)', () => {
  const r = staticSurvey(fe, 'Fe');
  console.log(`  Fe: a ${r.a.toFixed(3)} Ecoh ${r.Ecoh.toFixed(2)} B ${r.B.toFixed(1)} C' ${r.Cprime.toFixed(1)}`);
  assert.equal(r.lattice, 'bcc');
  assert.ok(Math.abs(r.a / 2.866 - 1) < 0.07); assert.ok(Math.abs(r.Ecoh / 4.28 - 1) < 0.07); assert.ok(Math.abs(r.B / 168 - 1) < 0.07); assert.ok(Math.abs(r.Cprime / 48.4 - 1) < 0.1);
});
