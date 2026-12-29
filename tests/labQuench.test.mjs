// Quench of a lab charge (src/lab/quenchCharge.js) on REAL equilibrium paths (src/thermo, src/data/calphad/thermo.json).
// One path per alloy and one quench per (alloy, start, diameter) are computed once per process and shared by the tests.
// The copper stub isolates the "other solid" rule. The printed table covers all listed alloys, 10 and 30 mm, water.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runQuench, PathCurve } from '../src/lab/quenchCharge.js';
import { createCharge } from '../src/lab/charge.js';
import { createSolver } from '../src/thermo/equilibrium.js';
import { computePath } from '../src/thermo/path.js';
import { ELEMENTS } from '../src/data/elements.js';

const massOf = (EL) => ELEMENTS[EL[0] + EL.slice(1).toLowerCase()].mass_u;
const BATH_LABEL = 'water';

const ALLOYS = {
  '1020': { FE: 99.35, C: 0.2, MN: 0.45 },
  '1045': { FE: 98.8, C: 0.45, MN: 0.75 },
  '1080': { FE: 98.45, C: 0.8, MN: 0.75 },
  '4140': { FE: 97.0, C: 0.4, MN: 0.875, CR: 0.95, SI: 0.225, MO: 0.2 },
  '304': { FE: 70.3, CR: 18.5, NI: 9, MN: 1.5, SI: 0.6, C: 0.06 },
  '410': { FE: 86.4, CR: 12.5, C: 0.1, MN: 0.5, SI: 0.4 },
  'Cu-30Zn': { CU: 70, ZN: 30 },
  'Al-4.5Cu': { AL: 95.5, CU: 4.5 },
  'Cu-10Sn': { CU: 90, SN: 10 },
  'grey iron': { FE: 94.1, C: 3.3, SI: 2.1, MN: 0.6 },
  'Fe-Pb 50/50': { FE: 50, PB: 50 },
  'Al-Fe 50/50': { AL: 50, FE: 50 },
  'pure Fe': { FE: 100 },
  'Fe-50Cu': { FE: 50, CU: 50 },
  'Fe-50Ag': { FE: 50, AG: 50 },
};
const IRON_BINARIES = ['pure Fe', 'Fe-50Cu', 'Fe-50Ag', 'Fe-Pb 50/50'];

// ---- caches -------------------------------------------------------------------------------------------------------
let solver = null;
const paths = new Map();
const results = new Map();
function getSolver() {
  if (!solver) solver = createSolver(JSON.parse(readFileSync(new URL('../src/data/calphad/thermo.json', import.meta.url), 'utf8')));
  return solver;
}
async function pathFor(key, wt, suspend = ['GRAPHITE']) {
  if (!paths.has(key)) {
    const n = {};
    for (const [el, g] of Object.entries(wt)) n[el] = g / massOf(el);
    // T1 is fixed: the solver is slow far above the liquidus
    paths.set(key, await computePath(getSolver(), n, { dT: 25, T1: 1850, suspend }));
  }
  return paths.get(key);
}
const pathOf = (name) => pathFor(name, ALLOYS[name]);
// melt = liquidus + 50 K (top of the path if the solver reports no liquidus); solid = 850 C or 20 K below the solidus if lower
function startsOf(p) {
  const top = p.T[p.T.length - 1];
  const melt = p.liquidus != null ? Math.min(p.liquidus + 50, top) : top;
  return { melt, solid: Math.min(1123.15, p.solidus - 20) };
}
async function quenchOf(name, start, d) {
  const key = `${name}|${start}|${d}`;
  if (!results.has(key)) {
    const p = await pathOf(name);
    const T0K = startsOf(p)[start];
    const t0 = performance.now();
    const r = runQuench({ path: p, T0K, diameter_mm: d, bath: 'water' });
    results.set(key, { r, T0K, ms: performance.now() - t0 });
  }
  return results.get(key);
}

function checkProducts(r, label) {
  for (const pos of r.positions) {
    assert.ok(pos.products.length > 0, `${label} ${pos.name}: products non-empty`);
    const sum = pos.products.reduce((a, p) => a + p.frac, 0);
    assert.ok(Math.abs(sum - 1) < 1e-6, `${label} ${pos.name}: fractions sum to ${sum}`);
    for (const p of pos.products) {
      assert.ok(!/^LIQUID/.test(p.name ?? '') && !/liquid/i.test(p.label), `${label} ${pos.name}: no liquid product (${p.label})`);
    }
  }
}
const surfaceOf = (r) => r.positions.find((q) => q.name === 'surface');
const centreOf = (r) => r.positions.find((q) => q.name === 'center');
const hasLabel = (pos, re) => pos.products.some((q) => re.test(q.label));

test('every listed alloy quenches from the melt and from solid, 10 and 30 mm: products complete, closure holds', async () => {
  for (const name of Object.keys(ALLOYS)) {
    for (const start of ['melt', 'solid']) {
      for (const d of [10, 30]) {
        const { r } = await quenchOf(name, start, d);
        checkProducts(r, `${name} ${start} ${d} mm`);
        assert.ok(r.energyClosure.relativeResidual < 1e-9, `${name} ${start} ${d} mm closure ${r.energyClosure.relativeResidual}`);
      }
    }
  }
});

test('the table of quench results (all listed alloys, 10 and 30 mm, water, from the melt and from solid)', async () => {
  const head = 'alloy | start | T0 C | d mm | regime | Tsw C | surface products | surface mart % | centre mart % | run ms';
  const lines = [head];
  for (const name of Object.keys(ALLOYS)) {
    for (const start of ['melt', 'solid']) {
      for (const d of [10, 30]) {
        const { r, T0K, ms } = await quenchOf(name, start, d);
        const prod = surfaceOf(r).products.map((q) => `${q.label} ${(q.frac * 100).toFixed(0)}`).join(', ');
        lines.push(`${name} | ${start} | ${(T0K - 273.15).toFixed(0)} | ${d} | ${r.regime} | ${r.switchK == null ? '-' : (r.switchK - 273.15).toFixed(0)} | ${prod} | ${(100 * surfaceOf(r).martensite).toFixed(0)} | ${(100 * centreOf(r).martensite).toFixed(0)} | ${ms.toFixed(0)}`);
      }
    }
  }
  console.log(`\n${lines.join('\n')}\n`);
  assert.equal(lines.length, 1 + Object.keys(ALLOYS).length * 2 * 2);
});

test('1080 from the melt: martensitic at the surface (10 mm); no carbide or cementite from the melt', async () => {
  const { r } = await quenchOf('1080', 'melt', 10);
  assert.equal(r.regime, 'austenite');
  assert.ok(surfaceOf(r).martensite > 0.5, `surface martensite ${surfaceOf(r).martensite}`);
  assert.ok(r.switchK > 990 && r.switchK < 1000, `switch at the eutectoid, ${r.switchK} K`);
  for (const pos of r.positions) assert.ok(!hasLabel(pos, /cementite|carbide|sigma/i), `${pos.name}: no compounds from the melt`);
  assert.equal(r.bathLabel, BATH_LABEL);
});

test('1080 from 850 C (solid): no compounds (none present at the start); same austenite route', async () => {
  const { r } = await quenchOf('1080', 'solid', 10);
  for (const pos of r.positions) assert.ok(!hasLabel(pos, /cementite|carbide|sigma/i), `${pos.name}: no compounds`);
  assert.ok(surfaceOf(r).martensite > 0.5);
});

test('410 (12.5 Cr, 0.1 C): Andrews Ms named, martensitic at the surface', async () => {
  const { r } = await quenchOf('410', 'melt', 10);
  assert.ok(r.warnings.some((w) => /Andrews/.test(w)), 'Andrews named');
  assert.ok(surfaceOf(r).martensite > 0.5, `410 surface martensite ${surfaceOf(r).martensite}`);
});

test('304 stays austenite on a water quench: Eichelman-Hull Ms below the bath, KV suppressed, no martensite', async () => {
  for (const start of ['melt', 'solid']) {
    const { r } = await quenchOf('304', start, 10);
    checkProducts(r, `304 ${start}`);
    assert.equal(r.regime, 'austenite');
    assert.equal(r.austenite.kvOn, false, 'alloy above 5 wt%: diffusional products suppressed');
    assert.ok(r.austenite.Ms < 20, `Ms ${r.austenite.Ms} below the bath`);
    assert.ok(r.warnings.some((w) => /Eichelman-Hull/.test(w)), 'Eichelman-Hull named');
    assert.equal(surfaceOf(r).martensite, 0);
    assert.equal(centreOf(r).martensite, 0);
    const aust = surfaceOf(r).products.find((q) => /retained|fcc|austenite/.test(q.label));
    assert.ok(aust && aust.frac > 0.9, `austenite ${JSON.stringify(surfaceOf(r).products)}`);
  }
  const melt = (await quenchOf('304', 'melt', 10)).r;
  for (const pos of melt.positions) assert.ok(!hasLabel(pos, /sigma|M23C6|carbide/i), `304 melt ${pos.name}: no sigma or carbides`);
});

test('Al-4.5Cu retains supersaturated fcc (other-solid rule); the solid start is liquid, so only the melt is run', async () => {
  const { r, T0K } = await quenchOf('Al-4.5Cu', 'melt', 10);
  assert.equal(r.regime, 'other solid');
  const fcc = surfaceOf(r).products.find((q) => /fcc/.test(q.label));
  assert.ok(fcc && fcc.frac > 0.9, `supersaturated fcc ${JSON.stringify(surfaceOf(r).products)}`);
  assert.match(surfaceOf(r).note, /retained, supersaturated/);
  assert.ok(T0K > 900, 'melt start');
});

test('Fe-Pb 50/50: the two-liquid warning, "lead-rich fcc" in the products, and the run finishes quickly', async () => {
  const { r, ms } = await quenchOf('Fe-Pb 50/50', 'melt', 10);
  assert.ok(r.warnings.some((w) => /two liquids would separate into layers/.test(w)), r.warnings.join(' | '));
  assert.ok(ms < 5000, `quench took ${ms} ms`);
  checkProducts(r, 'Fe-Pb melt');
  const lead = surfaceOf(r).products.find((q) => /lead-rich fcc/.test(q.label));
  assert.ok(lead && lead.frac > 0.1, `lead solid among the products ${JSON.stringify(surfaceOf(r).products)}`);
});

test('iron binaries (pure Fe, Fe-50Cu, Fe-50Ag, Fe-Pb): no retained austenite where Ms is far above the bath', async () => {
  for (const name of IRON_BINARIES) {
    const { r } = await quenchOf(name, 'melt', 10);
    if (r.regime !== 'austenite') continue;
    if (r.austenite.Ms - 20 <= 250) continue;
    for (const pos of r.positions) {
      assert.ok(!hasLabel(pos, /retained austenite/), `${name} ${pos.name}: no retained austenite (${JSON.stringify(pos.products)})`);
    }
  }
});

test('grey iron: the carbon limit of the kinetics is named (austenite about 1.8 wt% C at the switch)', async () => {
  const { r } = await quenchOf('grey iron', 'melt', 10);
  assert.ok(r.warnings.some((w) => /1\.0 wt%/.test(w)), r.warnings.join(' | '));
  checkProducts(r, 'grey iron');
});

test('validity: alloy above 5 wt% in the austenite warns and suppresses the KV products', async () => {
  const p = await pathFor('custom-alloyed', { FE: 90.5, C: 0.5, CR: 4, MO: 2, MN: 3 });
  const melt = p.liquidus != null ? p.liquidus + 50 : p.T[p.T.length - 1];
  const r = runQuench({ path: p, T0K: melt, diameter_mm: 10, bath: 'water' });
  assert.ok(r.warnings.some((w) => /5 wt%/.test(w)), r.warnings.join(' | '));
  assert.equal(r.austenite.kvOn, false);
});

test('below the austenite range nothing transforms: products are the path phases at the start', async () => {
  const p = await pathOf('1045');
  const r = runQuench({ path: p, T0K: 873.15, diameter_mm: 10, bath: 'water' });   // 600 C
  checkProducts(r, '1045 600 C');
  assert.equal(r.regime, 'below austenite');
  assert.match(surfaceOf(r).note, /nothing transforms/);
});

test('non-austenite solid (copper stub): diffusion frozen, products = path phases at the start, labelled as an assumption', () => {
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
  const surface = surfaceOf(r);
  assert.match(surface.note, /retained, supersaturated: assumption, not a kinetic result/);
  assert.ok(surface.products.some((q) => /copper-rich fcc/.test(q.label) && q.frac > 0.99));
  assert.equal(surface.martensite, 0);
  assert.ok(r.energyClosure.relativeResidual < 1e-9);
});

test('the bar is cast from the charge: the warning says the sample mass is not used', async () => {
  const { r } = await quenchOf('1080', 'solid', 10);
  assert.ok(r.warnings.some((w) => /sample mass is not used/.test(w)));
  assert.ok(r.hardnessNote.length > 0);
});

// Enthalpy of the path at TK (total J), by linear interpolation in T.
function pathH(p, TK) {
  const T = p.T, H = p.H;
  let i = 0;
  while (i < T.length - 2 && T[i + 1] < TK) i++;
  return H[i] + ((TK - T[i]) / (T[i + 1] - T[i])) * (H[i + 1] - H[i]);
}
// A charge with the given grams, at temperature TK on the real path (the enthalpy is spread evenly over the metal poured).
async function chargeAt(wt, TK) {
  const p = await pathFor('charge|' + JSON.stringify(wt), wt);
  const gT = Object.values(wt).reduce((a, b) => a + b, 0);
  const hPerG = pathH(p, TK) / gT;
  const ch = createCharge({ elementEnthalpy: () => hPerG });
  for (const [el, g] of Object.entries(wt)) ch.pour(el, g, { TK: 298.15 });
  ch.setPath(p);
  return ch;
}

test('naming: only iron-rich fcc is austenite; lead-rich and aluminium-rich fcc keep the fcc lattice with their own label', async () => {
  const fepb = await chargeAt(ALLOYS['Fe-Pb 50/50'], 1123.15);
  fepb.quench({ diameter_mm: 10, bath: 'water' });
  const fe = fepb.state().phases;
  assert.ok(!fe.some((q) => q.name === 'FCC_RETAINED'), `Fe-Pb: no austenite named ${JSON.stringify(fe.map((q) => q.name))}`);
  const lead = fe.find((q) => /lead-rich fcc/.test(q.label));
  assert.ok(lead && lead.name === 'FCC_A1', `Fe-Pb lead phase ${JSON.stringify(lead)}`);
  assert.ok(lead.x && lead.x.PB > 0.5, 'the lead phase keeps its own composition');

  const alcu = await chargeAt(ALLOYS['Al-4.5Cu'], 1123.15);
  alcu.quench({ diameter_mm: 10, bath: 'water' });
  const al = alcu.state().phases;
  assert.ok(!al.some((q) => q.name === 'FCC_RETAINED'), 'Al-4.5Cu: no austenite named');
  const alFcc = al.find((q) => /aluminium-rich fcc/.test(q.label));
  assert.ok(alFcc && alFcc.name === 'FCC_A1', `Al-4.5Cu fcc ${JSON.stringify(alFcc)}`);
});

test('naming: a steel from 850 C keeps austenite-derived products (martensite) and its austenite is named as austenite', async () => {
  const steel = await chargeAt(ALLOYS['1080'], 1123.15);
  steel.quench({ diameter_mm: 10, bath: 'water' });
  const names = steel.state().phases.map((q) => q.name);
  assert.ok(names.includes('MARTENSITE'), `names ${names.join(', ')}`);
});

test('grey iron with graphite allowed: GRAPHITE is carried through the quench as a product', async () => {
  const p = await pathFor('grey-graphite', ALLOYS['grey iron'], []);
  const melt = p.liquidus != null ? Math.min(p.liquidus + 50, p.T[p.T.length - 1]) : p.T[p.T.length - 1];
  const r = runQuench({ path: p, T0K: melt, diameter_mm: 10, bath: 'water' });
  checkProducts(r, 'grey iron with graphite');
  const graphite = surfaceOf(r).products.find((q) => q.name === 'GRAPHITE' || /graphite/.test(q.label));
  assert.ok(graphite && graphite.frac > 0.01, `graphite in the products ${JSON.stringify(surfaceOf(r).products)}`);
  assert.ok(r.energyClosure.relativeResidual < 1e-9);
});

// ---- phase identity, fractions, and the diamond / cementite check (added with the one-lab fixes) ----
const sumFrac = (list) => list.reduce((a, q) => a + q.frac, 0);
const FE_C_CU = { FE: 100, C: 1, CU: 30 };

test('Fe + 1 C + 30 Cu at 900 C: two fcc phases are listed, fractions sum to 100 %, and the quench keeps the austenite composition', async () => {
  const ch = await chargeAt(FE_C_CU, 1173.15);
  const phases = ch.state().phases;
  const names = phases.map((q) => q.display);
  assert.ok(names.includes('iron-rich fcc (austenite)'), `iron-rich fcc listed: ${names.join(', ')}`);
  assert.ok(names.includes('copper-rich fcc'), `copper-rich fcc listed: ${names.join(', ')}`);
  assert.ok(Math.abs(sumFrac(phases) - 1) < 1e-6, `fractions at 900 C sum to ${sumFrac(phases)}`);
  const aust = phases.find((q) => q.display === 'iron-rich fcc (austenite)');
  assert.ok(aust.frac > 0.7, `austenite fraction ${aust.frac}`);
  ch.quench({ diameter_mm: 10, bath: 'water' });
  const fz = ch.state().phases;
  assert.ok(Math.abs(sumFrac(fz) - 1) < 1e-6, `quenched fractions sum to ${sumFrac(fz)}`);
  const mart = fz.find((q) => q.name === 'MARTENSITE');
  assert.ok(mart, `martensite present: ${fz.map((q) => q.name).join(', ')}`);
  assert.ok((mart.w.FE ?? 0) > 0.85 && (mart.w.CU ?? 0) < 0.15, `martensite carries the austenite composition: ${JSON.stringify(mart.w)}`);
  for (const q of fz.filter((q) => /retained|FCC/.test(q.name) && q.name !== 'FCC_A1')) {
    assert.ok((q.w.FE ?? 0) > 0.85, `${q.name} carries the iron-rich composition: ${JSON.stringify(q.w)}`);
  }
  // the solid start (900 C) is not a melt: no false two-liquid warning
  assert.ok(!ch.state().frozen.warnings.some((w) => /separate into layers/.test(w)), 'no two-liquid warning from a solid start');
});

test('Fe-0.8C with graphite suspended: ferrite and cementite at 25 C (no other carbon-bearing phase)', async () => {
  const p = await pathFor('fe08c-nograph', { FE: 99.2, C: 0.8 });   // graphite suspended (default)
  const ph = new PathCurve(p).phasesAt(298.15).filter((q) => q.frac > 0.01);
  const names = ph.map((q) => q.name).sort();
  assert.deepEqual(names, ['BCC_A2', 'CEMENTITE'], `phases at 25 C: ${names.join(', ')}`);
});
