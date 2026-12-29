// Live atoms view (src/atoms): the fast EAM engine against src/model/eamMD.js, and the behaviour the learner is shown.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { EamMD } from '../src/model/eamMD.js';
import { FastEam } from '../src/atoms/fastEam.js';
import { Sim, latticeFor } from '../src/atoms/sim.js';
import { plan } from '../src/atoms/plan.js';
import { loadTable, tableIndex } from '../src/atoms/potentials.js';
import { createOrder, updateOrder, orderedFraction } from '../src/atoms/order.js';
import { mulberry32 } from '../src/util/rng.js';

const read = async (file, gz) => { const b = fs.readFileSync(new URL(`../src/data/eam/${file}`, import.meta.url)); return (gz ? zlib.gunzipSync(b) : b).toString('utf8'); };
const liquid = (x) => ({ name: 'LIQUID', label: 'liquid', frac: 1, x });
const solid = (name, x, frac = 1) => ({ name, label: name, frac, x });
const run = (sim, ps, each = () => {}) => { const t0 = sim.timePs; let k = 0; while (sim.timePs - t0 < ps) { sim.tick(12, 0.033); each(++k); } };
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;

for (const [label, model, element, cells, a, mix] of [['Cu', 'cu-mishin', 'Cu', 4, 3.615, null], ['Cu-Ni alloy', 'zhou', 'Cu', 5, 3.57, 'Ni'], ['bcc Fe', 'fe-mendelev', 'Fe', 5, 2.87, null]]) {
  test(`fast engine agrees with EamMD: ${label}`, async () => {
    const table = await loadTable(model, read);
    const md = new EamMD({ table, element, cells, a, T: 0.001, seed: 4 });
    const main = tableIndex(table, element.toUpperCase()), types = new Uint8Array(md.n).fill(main);
    if (mix) { for (let i = 0; i < md.n; i += 3) types[i] = tableIndex(table, mix.toUpperCase()); md.setTypes(types); }
    const rnd = mulberry32(8);
    for (let i = 0; i < md.x.length; i++) md.x[i] += 0.5 * (rnd() - 0.5);
    md.computeForces();
    const species = [...new Set(types)];
    const fast = new FastEam({ table, species, types: Array.from(types, (t) => species.indexOf(t)), pos: md.x, box: [md.Lx, md.Ly, md.Lz] });
    let err = 0; for (let i = 0; i < md.f.length; i++) err = Math.max(err, Math.abs(md.f[i] - fast.f[i]));
    assert.ok(err < 1e-3, `max force error ${err} eV/A`);
    assert.ok(Math.abs(md.pe - fast.pe) / md.n < 1e-4, `energy error ${(md.pe - fast.pe) / md.n} eV/atom`);
  });
}

// thin Cu slab as the view builds it
async function slab(T) {
  const table = await loadTable('cu-mishin', read);
  const lat = latticeFor('fcc', 2.556 * 1.012, false, table.cutoff);
  const pos = new Float64Array(3 * lat.n);
  for (let i = 0; i < 3 * lat.n; i++) pos[i] = lat.frac[i] * lat.box[i % 3];
  const eng = new FastEam({ table, species: [0], types: new Uint8Array(lat.n), pos, box: lat.box, skin: 0.9 });
  eng.setTemperature(T, mulberry32(3));
  return eng;
}
const thermostat = (eng, T, only = null) => {
  let ke = 0, n = 0;
  for (let i = 0; i < eng.n; i++) if (!only || only[i]) { n++; for (let k = 0; k < 3; k++) ke += eng.mass[i] * eng.v[3 * i + k] ** 2; }
  const s = Math.sqrt(Math.max(0.8, 1 + 0.03 * (T / (ke / (3 * n * 8.617333262e-5)) - 1)));
  for (let i = 0; i < eng.n; i++) if (!only || only[i]) for (let k = 0; k < 3; k++) eng.v[3 * i + k] *= s;
};

// zero pressure on each axis: melting changes the volume, and a fixed box would raise the melting point
const barostat = (eng) => eng.scale(eng.pressure().map((p, a) => Math.max((eng.rc + 1.2) / eng.L[a], 1 + Math.max(-0.003, Math.min(0.003, 0.02 * p)))));

test('NVE energy drift is below 1e-4 eV/atom/ps', async () => {
  const eng = await slab(600);
  for (let k = 0; k < 200; k++) eng.step(2);
  const e0 = eng.energyPerAtom();
  for (let k = 0; k < 500; k++) eng.step(2);
  const drift = Math.abs(eng.energyPerAtom() - e0) / 1.0;
  assert.ok(drift < 1e-4, `drift ${drift}`);
});

test('Cu with a solid-liquid interface keeps its crystal at 0.9 Tm and loses it at 1.2 Tm; the liquid diffuses at least 10x the solid', async () => {
  const Tm = 1330;
  const result = {};
  for (const f of [0.9, 1.2]) {
    const eng = await slab(0.9 * Tm);
    const metal = new Array(eng.n).fill(1), order = createOrder(eng.n);
    const right = Array.from({ length: eng.n }, (_, i) => eng.x[3 * i] > 0.6 * eng.L[0]);
    for (let k = 0; k < 700; k++) { eng.step(2.5); thermostat(eng, 2.6 * Tm, right); thermostat(eng, 0.6 * Tm, right.map((v) => !v)); if (k % 10 === 0) barostat(eng); }
    updateOrder(order, eng, 1.35 * 2.57, metal, 1);
    const before = orderedFraction(order, metal);
    for (let k = 0; k < 3200; k++) { eng.step(2.5); thermostat(eng, f * Tm); if (k % 10 === 0) barostat(eng); }
    order.first = true; updateOrder(order, eng, 1.35 * 2.57, metal, 1);
    result[f] = { before, after: orderedFraction(order, metal) };
  }
  console.log('  ordered fraction', JSON.stringify(result));
  assert.ok(result[0.9].before > 0.35 && result[0.9].before < 0.8, 'an interface was made');
  assert.ok(result[0.9].after >= result[0.9].before - 0.03, 'at 0.9 Tm the crystal does not shrink');
  assert.ok(result[1.2].after < 0.5 * result[1.2].before, 'at 1.2 Tm the crystal goes');

  const msd = async (T, melt) => {
    const eng = await slab(T);
    for (let k = 0; k < 600; k++) { eng.step(2.5); thermostat(eng, melt && k < 400 ? 2.5 * Tm : T); }
    eng.disp.fill(0);
    for (let k = 0; k < 600; k++) { eng.step(2.5); thermostat(eng, T); }
    let s = 0; for (let i = 0; i < 3 * eng.n; i++) s += eng.disp[i] ** 2;
    return s / eng.n;
  };
  const s = await msd(0.8 * Tm, false), l = await msd(1.15 * Tm, true);
  console.log(`  MSD over 1.5 ps: solid ${s.toFixed(3)} A^2, liquid ${l.toFixed(2)} A^2`);
  assert.ok(l > 10 * s, `liquid ${l} solid ${s}`);
});

test('the ordered fraction follows the bench liquid fraction within 0.1', async () => {
  for (const lf of [0.3, 0.7]) {
    const sim = new Sim({ read });
    await sim.apply({ TK: 1358, liquidFrac: lf, liquidusK: 1358, solidusK: 1357, selected: null, phases: [solid('FCC_A1', { CU: 1 }, 1 - lf), { ...liquid({ CU: 1 }), frac: lf }] });
    run(sim, 6);
    const got = [];
    run(sim, 8, () => got.push(sim.cell.sFrac));
    console.log(`  liquid ${lf}: solid fraction ${mean(got).toFixed(2)} (bench ${(1 - lf).toFixed(1)})`);
    assert.ok(Math.abs(mean(got) - (1 - lf)) < 0.1, `solid fraction ${mean(got)} at liquidFrac ${lf}`);
  }
});

test('copper and lead stirred together separate with time', async () => {
  const sim = new Sim({ read });
  await sim.apply({ TK: 1400, liquidFrac: 1, liquidusK: 1370, selected: null, phases: [{ ...liquid({ CU: 1 }), frac: 0.5 }, { ...liquid({ PB: 1 }), frac: 0.5 }] });
  const s0 = sim.segregation();
  run(sim, 8);
  const s1 = sim.segregation();
  console.log(`  like-neighbour excess ${s0.toFixed(3)} -> ${s1.toFixed(3)} after 8 ps`);
  assert.ok(s1 > s0 + 0.06);
});

test('martensite: c/a above 1 with carbon, 1 without', async () => {
  const ratio = {};
  for (const C of [0.036, 0]) {
    const sim = new Sim({ read });
    await sim.apply({ TK: 300, liquidFrac: 0, liquidusK: 1780, selected: null, frozen: {}, phases: [solid('MARTENSITE', C ? { FE: 1 - C, C } : { FE: 1 })] });
    assert.ok(Math.abs(sim.ca() - Math.SQRT2) < 0.02, 'starts as austenite');
    for (let k = 0; k < 34; k++) sim.tick(3, 0.2);
    assert.ok(!sim.cell.drive, 'the driven shear has ended');
    run(sim, 1.2);
    const got = []; run(sim, 0.8, () => got.push(sim.ca()));
    ratio[C] = mean(got);
  }
  console.log(`  c/a with 3.6 at% C ${ratio[0.036].toFixed(3)}, without ${ratio[0].toFixed(3)}`);
  assert.ok(ratio[0.036] > 1.012, `with carbon ${ratio[0.036]}`);
  assert.ok(Math.abs(ratio[0] - 1) < 0.008, `without carbon ${ratio[0]}`);
  assert.ok(ratio[0.036] - ratio[0] > 0.01);
});

test('honesty: elements without a model are named or nothing moves', () => {
  const steel = plan({ TK: 900, liquidFrac: 0, selected: null, phases: [solid('BCC_A2', { FE: 0.99, MN: 0.007, SI: 0.003 })] });
  assert.equal(steel.kind, 'cell');
  assert.deepEqual(steel.omitted.map((o) => o.el), ['MN', 'SI']);
  assert.match(plan({ TK: 400, selected: null, phases: [solid('BCT_A5', { SN: 1 })] }).headline, /No atom model for tin/);
  assert.equal(plan({ TK: 900, selected: 0, phases: [solid('CEMENTITE', { FE: 0.75, C: 0.25 })] }).kind, 'unsupported');
  assert.equal(plan({ TK: 1850, liquidFrac: 1, selected: null, phases: [liquid({ FE: 1 }), { ...liquid({ PB: 1 }) }] }).kind, 'unsupported');
  assert.equal(plan({ phases: [] }).kind, 'empty');
});

test('steel: carbide carbon spreads out in austenite, the quench traps it spread, tempering clumps it', async () => {
  const sim = new Sim({ read });
  const C = 0.045, base = { liquidFrac: 0, liquidusK: 1750, selected: null };
  const view = (seconds) => { for (let k = 0; k < seconds * 15; k++) sim.tick(8, 1 / 15); };
  await sim.apply({ ...base, TK: 300, phases: [solid('BCC_A2', { FE: 0.999, C: 0.001 }, 0.82), solid('CEMENTITE', { FE: 0.75, C: 0.25 }, 0.18)] });
  view(1);
  const start = sim.carbonClustering();
  await sim.apply({ ...base, TK: 1173, phases: [solid('FCC_A1', { FE: 1 - C, C })] });
  view(1);
  assert.match(sim.info().headline, /Carbide dissolves/);
  view(6);
  const aus = sim.carbonClustering(), ausOrder = sim.cell.sFrac;
  await sim.apply({ ...base, TK: 300, frozen: {}, temper: { fraction: 0, stage: 'as quenched' }, phases: [solid('MARTENSITE', { FE: 1 - C, C })] });
  view(8);
  const mart = sim.carbonClustering(), martOrder = sim.cell.sFrac, ca = sim.ca();
  await sim.apply({ ...base, TK: 673, frozen: {}, temper: { fraction: 0.95, stage: 'cementite forming' }, phases: [solid('MARTENSITE', { FE: 1 - C, C })] });
  view(6);
  const tempered = sim.carbonClustering();
  console.log(`  carbon clustering (1 = random): start ${start.toFixed(1)}, austenite ${aus.toFixed(2)}, martensite ${mart.toFixed(2)}, tempered ${tempered.toFixed(1)}; order ${ausOrder.toFixed(2)} / ${martOrder.toFixed(2)}; c/a ${ca.toFixed(3)}`);
  assert.ok(start > 3, `starts clumped (${start})`);
  assert.ok(aus < 1.3 && mart < 1.3, `spread out: ${aus}, ${mart}`);
  assert.ok(tempered > 2.5, `clumped again: ${tempered}`);
  assert.ok(ausOrder > 0.9 && martOrder > 0.9, `order ${ausOrder} ${martOrder}`);
  assert.ok(ca > 1.01, `c/a ${ca}`);
});

test('steel: quenching before the carbide has finished dissolving finishes it at once', async () => {
  const sim = new Sim({ read });
  const C = 0.045, base = { liquidFrac: 0, liquidusK: 1750, selected: null };
  await sim.apply({ ...base, TK: 300, phases: [solid('BCC_A2', { FE: 0.999, C: 0.001 }, 0.82), solid('CEMENTITE', { FE: 0.75, C: 0.25 }, 0.18)] });
  sim.tick(4, 0.2);
  await sim.apply({ ...base, TK: 1173, phases: [solid('FCC_A1', { FE: 1 - C, C })] });
  sim.tick(4, 0.2);
  await sim.apply({ ...base, TK: 300, frozen: {}, temper: { fraction: 0, stage: 'as quenched' }, phases: [solid('MARTENSITE', { FE: 1 - C, C })] });
  sim.tick(4, 0.2);
  assert.ok(sim.carbonClustering() < 1.3, `clustering ${sim.carbonClustering()}`);
  assert.ok(sim.cell.carbons.every((q) => !q.carbide && !q.path));
});
