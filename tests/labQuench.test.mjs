// Quench of a lab charge (src/lab/quenchCharge.js) on REAL equilibrium paths (src/thermo, src/data/calphad/thermo.json):
// melt-then-quench for the common alloys, the austenite switch, the stainless and Al-Cu rules, energy closure, validity
// warnings. One hand-made stub (copper, other-solid rule) is kept because it isolates the frozen-products rule.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runQuench } from '../src/lab/quenchCharge.js';
import { createSolver } from '../src/thermo/equilibrium.js';
import { computePath } from '../src/thermo/path.js';
import { ELEMENTS } from '../src/data/elements.js';

const massOf = (EL) => ELEMENTS[EL[0] + EL.slice(1).toLowerCase()].mass_u;
const BATH_LABEL = 'Bucket of water (20 C, still)';

// ---- real paths (cached per process; the solver is shared) -------------------------------------------------
let solver = null;
const pathCache = new Map();
async function realPath(wt) {
  const key = JSON.stringify(wt);
  if (!pathCache.has(key)) {
    if (!solver) solver = createSolver(JSON.parse(readFileSync(new URL('../src/data/calphad/thermo.json', import.meta.url), 'utf8')));
    const n = {};
    for (const [el, g] of Object.entries(wt)) n[el] = g / massOf(el);
    let p = null;
    for (let attempt = 0; attempt < 3 && !p; attempt++) {
      // T1 is fixed: the solver is slow above the liquidus
      try { p = await computePath(solver, n, { dT: 25, T1: 1850, suspend: ['GRAPHITE'] }); } catch (e) { if (attempt === 2) throw e; }
    }
    pathCache.set(key, p);
  }
  return pathCache.get(key);
}

const ALLOYS = {
  '1020': { FE: 99.35, C: 0.2, MN: 0.45 },
  '1045': { FE: 98.8, C: 0.45, MN: 0.75 },
  '1080': { FE: 98.45, C: 0.8, MN: 0.75 },
  '304': { FE: 71.3, CR: 19, NI: 9.25, MN: 1.0, SI: 0.5, C: 0.04 },
  'Cu-30Zn': { CU: 70, ZN: 30 },
  'Al-4.5Cu': { AL: 95.5, CU: 4.5 },
  'Cu-10Sn': { CU: 90, SN: 10 },
  'grey iron': { FE: 94.1, C: 3.3, SI: 2.1, MN: 0.6 },
  'Fe-Pb 50/50': { FE: 50, PB: 50 },
};

const rows = [];
const TABLE_HEAD = 'alloy | start | T0 C | regime | Tsw C | surface products | surface mart % | centre mart % | closure';

function summarise(name, startLabel, T0K, r) {
  const fmt = (ps) => ps.map((p) => `${p.label} ${(p.frac * 100).toFixed(1)}%`).join(', ');
  const surf = r.positions.find((p) => p.name === 'surface');
  const cen = r.positions.find((p) => p.name === 'center');
  rows.push([name, startLabel, (T0K - 273.15).toFixed(0), r.regime, r.switchK == null ? '-' : (r.switchK - 273.15).toFixed(0),
    fmt(surf.products), (surf.martensite * 100).toFixed(1), (cen.martensite * 100).toFixed(1),
    r.energyClosure.relativeResidual.toExponential(1)].join(' | '));
  return { surf, cen };
}

function checkProducts(r, label) {
  for (const pos of r.positions) {
    assert.ok(pos.products.length > 0, `${label} ${pos.name}: products non-empty`);
    const sum = pos.products.reduce((a, p) => a + p.frac, 0);
    assert.ok(Math.abs(sum - 1) < 1e-6, `${label} ${pos.name}: fractions sum to ${sum}`);
    for (const p of pos.products) {
      assert.notEqual(p.name, 'LIQUID', `${label} ${pos.name}: no liquid product`);
      assert.doesNotMatch(p.label, /liquid/i, `${label} ${pos.name}: no liquid product`);
    }
  }
}

// Start temperatures for one alloy: liquidus + 50 K (the melt), and 1123 K where the alloy is solid.
async function starts(name) {
  const p = await realPath(ALLOYS[name]);
  // melt: liquidus + 50 K; the solver reports no liquidus for some alloys inside the computed range: then the top of the path
  const melt = p.liquidus != null ? p.liquidus + 50 : p.T[p.T.length - 1];
  const out = [{ label: 'melt (liquidus+50 K)', T0K: melt }];
  if (1123.15 < p.solidus) out.push({ label: '850 C solid', T0K: 1123.15 });
  return { p, out };
}

before(async () => {
  // warm the cache once for the steel rows (other tests reuse it)
  await realPath(ALLOYS['1080']);
});

test('1080 (0.8C-0.75Mn) from the melt: martensitic at the surface; the austenite switch is inside the path', async () => {
  const { p, out } = await starts('1080');
  const r = runQuench({ path: p, T0K: out[0].T0K, diameter_mm: 10, bath: 'water' });
  checkProducts(r, '1080 melt');
  const { surf } = summarise('1080', out[0].label, out[0].T0K, r);
  assert.equal(r.regime, 'austenite');
  assert.ok(r.switchK > 900 && r.switchK < 1000, `switch at ${r.switchK} K (eutectoid-ish for 0.8C)`);
  assert.ok(surf.martensite > 0.5, `surface martensite ${surf.martensite}`);
  assert.ok(r.energyClosure.relativeResidual < 1e-9, `closure ${r.energyClosure.relativeResidual}`);
  assert.equal(r.bathLabel, BATH_LABEL);
});

test('1080 from 850 C (solid): same austenite route, products sum to one, closure holds', async () => {
  const { p, out } = await starts('1080');
  const T0K = out.find((o) => o.label.startsWith('850')).T0K;
  const r = runQuench({ path: p, T0K, diameter_mm: 10, bath: 'water' });
  checkProducts(r, '1080 solid');
  const { surf } = summarise('1080', '850 C solid', T0K, r);
  assert.ok(surf.martensite > 0.5);
  assert.ok(r.energyClosure.relativeResidual < 1e-9);
});

for (const name of ['1020', '1045']) {
  test(`${name} from the melt and from 850 C: runs, products complete, closure holds`, async () => {
    const { p, out } = await starts(name);
    for (const o of out) {
      const r = runQuench({ path: p, T0K: o.T0K, diameter_mm: 10, bath: 'water' });
      checkProducts(r, `${name} ${o.label}`);
      summarise(name, o.label, o.T0K, r);
      assert.ok(r.energyClosure.relativeResidual < 1e-9, `${name} closure ${r.energyClosure.relativeResidual}`);
    }
  });
}

test('304 stays austenite: alloy above 5 wt%, KV suppressed, retained austenite (Ms below the bath)', async () => {
  const { p, out } = await starts('304');
  const r = runQuench({ path: p, T0K: out[0].T0K, diameter_mm: 10, bath: 'water' });
  checkProducts(r, '304 melt');
  const { surf, cen } = summarise('304', out[0].label, out[0].T0K, r);
  assert.equal(r.regime, 'austenite');
  assert.equal(r.austenite.kvOn, false);
  assert.ok(r.warnings.some((w) => /suppressed/.test(w)), 'warning names the suppression');
  assert.ok(r.austenite.Ms < 20, `Ms ${r.austenite.Ms} is below the bath`);
  const ret = surf.products.find((q) => /retained|fcc|austenite/.test(q.label));
  assert.ok(ret && ret.frac > 0.9, `austenite (retained) ${JSON.stringify(surf.products)}`);
  assert.equal(surf.martensite, 0);
  assert.equal(cen.martensite, 0);
});

test('Al-4.5Cu retains supersaturated fcc (other-solid rule); the 850 C start is liquid and is not run', async () => {
  const { p, out } = await starts('Al-4.5Cu');
  assert.equal(out.length, 1, 'Al-4.5Cu is liquid at 850 C');
  const r = runQuench({ path: p, T0K: out[0].T0K, diameter_mm: 10, bath: 'water' });
  checkProducts(r, 'Al-Cu melt');
  const { surf } = summarise('Al-4.5Cu', out[0].label, out[0].T0K, r);
  assert.equal(r.regime, 'other solid');
  const fcc = surf.products.find((q) => /fcc/.test(q.label));
  assert.ok(fcc && fcc.frac > 0.9, `supersaturated fcc ${JSON.stringify(surf.products)}`);
  assert.match(surf.note, /retained, supersaturated/);
});

for (const name of ['Cu-30Zn', 'Cu-10Sn', 'grey iron', 'Fe-Pb 50/50']) {
  test(`${name} from the melt and where solid: products complete, no liquid left in the products`, async () => {
    const { p, out } = await starts(name);
    for (const o of out) {
      const r = runQuench({ path: p, T0K: o.T0K, diameter_mm: 10, bath: 'water' });
      checkProducts(r, `${name} ${o.label}`);
      summarise(name, o.label, o.T0K, r);
      assert.ok(r.energyClosure.relativeResidual < 1e-9, `${name} closure ${r.energyClosure.relativeResidual}`);
    }
  });
}

test('the printed table of all real-path quenches', async () => {
  // runs every row once more if the table is still empty (e.g. when run on its own)
  const names = Object.keys(ALLOYS);
  for (const name of names) {
    const { p, out } = await starts(name);
    for (const o of out) {
      if (!rows.some((row) => row.startsWith(`${name} | ${o.label} `) || row.startsWith(`${name} | ${o.label} |`))) {
        const r = runQuench({ path: p, T0K: o.T0K, diameter_mm: 10, bath: 'water' });
        summarise(name, o.label, o.T0K, r);
      }
    }
  }
  console.log(`\n${TABLE_HEAD}\n${rows.map((row) => row).join('\n')}\n`);
  assert.ok(rows.length >= 9);
});

test('a 0.8C-0.75Mn start at 850 C in still air: little martensite (the cooling is slow)', async () => {
  const { p, out } = await starts('1080');
  const T0K = out.find((o) => o.label.startsWith('850')).T0K;
  const r = runQuench({ path: p, T0K, diameter_mm: 10, bath: 'airStill' });
  checkProducts(r, '1080 air');
  const surf = r.positions.find((q) => q.name === 'surface');
  console.log(`  1080 still air 10 mm: surface martensite ${(surf.martensite * 100).toFixed(4)} %`);
  assert.ok(surf.martensite < 0.1, `air martensite ${surf.martensite}`);
});

test('validity: austenite above 1.0 wt% C (grey iron) warns; alloy above 5 wt% warns and is suppressed', async () => {
  // the austenite composition used is the one at the switch: a hypereutectoid steel switches at 0.76 wt% C, so the
  // carbon limit is exercised by cast iron, whose austenite at the switch holds about 1.8 wt% C
  const grey = await realPath(ALLOYS['grey iron']);
  const r1 = runQuench({ path: grey, T0K: grey.liquidus != null ? grey.liquidus + 50 : grey.T[grey.T.length - 1], diameter_mm: 10, bath: 'water' });
  assert.ok(r1.warnings.some((w) => /1\.0 wt%/.test(w)), r1.warnings.join(' | '));
  checkProducts(r1, 'grey iron');
  const alloyed = await realPath({ FE: 90.5, C: 0.5, CR: 4, MO: 2, MN: 3 });
  const r2 = runQuench({ path: alloyed, T0K: alloyed.liquidus + 50, diameter_mm: 10, bath: 'water' });
  assert.ok(r2.warnings.some((w) => /5 wt%/.test(w)), r2.warnings.join(' | '));
  assert.equal(r2.austenite.kvOn, false);
});

test('below the austenite range nothing transforms: products are the path phases at the start', async () => {
  const p = await realPath(ALLOYS['1045']);
  const r = runQuench({ path: p, T0K: 873.15, diameter_mm: 10, bath: 'water' });   // 600 C
  checkProducts(r, '1045 600 C');
  const surf = r.positions.find((q) => q.name === 'surface');
  assert.equal(r.regime, 'below austenite');
  assert.match(surf.note, /nothing transforms/);
});

test('non-austenite solid (copper stub): diffusion frozen, products = path phases at the start, labelled as an assumption', () => {
  // hand-made stub: one FCC phase with x.FE = 0, a solidus at 1357 K
  const cp = 0.385, Tsol = 1357, Tliq = 1360;
  const grid = new Set([298.15, Tsol, Tliq]);
  for (let T = 298.15; T <= Tliq + 500; T += 10) grid.add(T);
  const Ts = [...grid].sort((a, b) => a - b), Hs = [], phases = [];
  for (const TK of Ts) {
    const f = TK <= Tsol ? 0 : TK >= Tliq ? 1 : (TK - Tsol) / (Tliq - Tsol);
    Hs.push((cp * (TK - 298.15) + 200 * f) * 100);
    const list = [];
    if (1 - f > 1e-12) list.push({ name: 'FCC_A1', label: 'fcc copper', frac: 1 - f, x: { CU: 1 }, w: { CU: 100 } });
    if (f > 1e-12) list.push({ name: 'LIQUID', label: 'liquid', frac: f, x: { CU: 1 }, w: { CU: 100 } });
    phases.push(list);
  }
  const stub = { T: Ts, H: Hs, phases, n: { CU: 100 / massOf('CU') } };
  const r = runQuench({ path: stub, T0K: 1200, diameter_mm: 10, bath: 'water' });
  assert.equal(r.regime, 'other solid');
  assert.ok(r.warnings.some((w) => /rule-of-mixtures/.test(w)));
  const surface = r.positions.find((p) => p.name === 'surface');
  assert.match(surface.note, /retained, supersaturated: assumption, not a kinetic result/);
  assert.ok(surface.products.some((q) => q.label === 'fcc copper' && q.frac > 0.99));
  assert.equal(surface.martensite, 0);
  assert.ok(r.energyClosure.relativeResidual < 1e-9);
});

test('the bar is cast from the charge: the warning says the sample mass is not used', async () => {
  const p = await realPath(ALLOYS['1080']);
  const r = runQuench({ path: p, T0K: 1123.15, diameter_mm: 10, bath: 'water' });
  assert.ok(r.warnings.some((w) => /sample mass is not used/.test(w)));
  assert.ok(r.hardnessNote.length > 0);
});
