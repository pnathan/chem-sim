// EAM Cu (Mishin et al. 2001, NIST setfl table). CONSISTENCY = quantities the authors fitted (lattice constant, cohesive energy, elastic constants,
// vacancy formation energy); HELD-OUT = vacancy migration barrier, self-diffusion activation energy, melting point. Experimental values below are
// RECALLED, not verified here. Bands declared before the runs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseSetfl, EamMD } from '../src/model/eamMD.js';
import { elasticConstantsEam, vacancyEnergiesEam } from '../src/model/eamProps.js';

const table = parseSetfl(fs.readFileSync(new URL('../src/data/eam/Cu01.eam.alloy', import.meta.url), 'utf8'));

test('table parses: 10000-point F, f, r*phi; cutoff 5.5068 A; Cu, a0 3.615', () => {
  assert.equal(table.Nrho, 10000); assert.equal(table.Nr, 10000);
  assert.ok(Math.abs(table.cutoff - 5.506786) < 1e-6); assert.equal(table.Z, 29);
});

test('forces equal the numerical gradient of the energy (random displaced cell, tolerance 1e-4 eV/A)', () => {
  const md = new EamMD({ table, cells: 3, a: 3.615, T: 0.001, seed: 4 });
  for (let i = 0; i < md.x.length; i++) md.x[i] += 0.08 * (Math.sin(7.3 * i) + Math.cos(3.1 * i)) / 2;
  md.computeForces();
  const h = 1e-4;
  for (const [i, c] of [[3, 0], [10, 1], [20, 2], [50, 0]]) {
    const k = 3 * i + c, f = md.f[k], x0 = md.x[k];
    md.x[k] = x0 + h; md.computeForces(); const ep = md.pe;
    md.x[k] = x0 - h; md.computeForces(); const em = md.pe;
    md.x[k] = x0; md.computeForces();
    assert.ok(Math.abs(f + (ep - em) / (2 * h)) < 1e-4, `atom ${i} comp ${c}: F ${f} vs ${-(ep - em) / (2 * h)}`);
  }
});

test('NVE energy drift below 1e-4 over 1000 steps at 300 K', () => {
  const md = new EamMD({ table, cells: 4, a: 3.615, T: 300, seed: 2 });
  const E0 = md.totalEnergy(); for (let i = 0; i < 1000; i++) md.step(0.2);
  assert.ok(Math.abs((md.totalEnergy() - E0) / E0) < 1e-4);
});

test('consistency (fitted): cohesive energy -3.54 eV at a = 3.615 A', () => {
  const md = new EamMD({ table, cells: 4, a: 3.615, T: 0.001, seed: 1 });
  assert.ok(Math.abs(md.pe / md.n + 3.54) < 0.005, `${md.pe / md.n}`);
});

test('consistency (fitted): C11, C12, C44 within 2 % of 169.9 / 122.6 / 76.2 GPa; the Cauchy relation is broken as in real Cu (C12 / C44 about 1.6)', () => {
  const c = elasticConstantsEam(table);
  console.log(`  EAM Cu: C11 ${c.C11.toFixed(1)} C12 ${c.C12.toFixed(1)} C44 ${c.C44.toFixed(1)} GPa (Morse: 173.9 / 122.8 / 122.8)`);
  assert.ok(Math.abs(c.C11 / 169.9 - 1) < 0.02); assert.ok(Math.abs(c.C12 / 122.6 - 1) < 0.02); assert.ok(Math.abs(c.C44 / 76.2 - 1) < 0.02);
  assert.ok(c.C12 / c.C44 > 1.4 && c.C12 / c.C44 < 1.8);
});

// The pair potential failed these (E_f 3.2 eV, Q 3.9 eV vs 1.28 and 2.04).
test('vacancy: E_f within 5 % of 1.28 eV (fitted), E_m within 0.6-0.85 eV and Q within 10 % of 2.04 eV (held out)', () => {
  const v = vacancyEnergiesEam(table);
  console.log(`  EAM Cu vacancy: E_f ${v.Ef.toFixed(3)} E_m ${v.Em.toFixed(3)} Q ${v.Q.toFixed(3)} eV (Morse: 3.22 / 0.73 / 3.95)`);
  assert.ok(v.converged);
  assert.ok(Math.abs(v.Ef / 1.28 - 1) < 0.05); assert.ok(v.Em > 0.6 && v.Em < 0.85); assert.ok(Math.abs(v.Q / 2.04 - 1) < 0.1);
});
