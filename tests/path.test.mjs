// Equilibrium path (src/thermo/path.js) on the real thermo.json: pure-metal transitions and melting points, eutectic and alloy
// solidus, monotone H, partial paths before the final one, superseded requests, budget exit, pathAt and pathKey.
// Times are printed: first usable path (partial) and final path, in ms, per alloy.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSolver } from '../src/thermo/equilibrium.js';
import { computePath, pathAt, pathKey } from '../src/thermo/path.js';
import { ELEMENTS } from '../src/data/elements.js';

const massOf = (EL) => ELEMENTS[EL[0] + EL.slice(1).toLowerCase()].mass_u;
const molesFromWt = (wt) => Object.fromEntries(Object.entries(wt).map(([el, w]) => [el, w / massOf(el)]));
const SUSPEND = ['GRAPHITE'];

let solver = null;
before(() => {
  solver = createSolver(JSON.parse(readFileSync(new URL('../src/data/calphad/thermo.json', import.meta.url), 'utf8')));
});

// Runs a path and records the arrival times of the partial paths and of the final one.
async function run(name, n, opts = {}) {
  const t0 = performance.now();
  const partials = [];
  const p = await computePath(solver, n, {
    suspend: SUSPEND,
    ...opts,
    onPartial: (q) => partials.push({ path: q, ms: performance.now() - t0 }),
  });
  const ms = performance.now() - t0;
  const first = partials[0]?.ms ?? ms;
  console.log(`${name}: first usable ${first.toFixed(0)} ms, final ${ms.toFixed(0)} ms, ${p.T.length} points`);
  return { p, partials, ms, first };
}

function assertMonotone(p) {
  assert.equal(p.T.length, p.H.length);
  assert.equal(p.T.length, p.phases.length);
  for (let i = 1; i < p.T.length; i++) {
    assert.ok(p.T[i] > p.T[i - 1], `T increases at ${i}`);
    assert.ok(p.H[i] > p.H[i - 1], `H increases at ${i}: ${p.H[i - 1]} -> ${p.H[i]}`);
  }
}

// Phase-set changes: the [lo, hi] bracket of each (hi - lo <= 1 K in a refined path), and its midpoint.
function transitions(p) {
  const sig = (i) => p.phases[i].filter((q) => q.frac > 1e-5).map((q) => q.name).sort().join('|');
  const out = [];
  for (let i = 1; i < p.T.length; i++) if (sig(i) !== sig(i - 1)) out.push({ lo: p.T[i - 1], hi: p.T[i], mid: 0.5 * (p.T[i - 1] + p.T[i]) });
  return out;
}

// The bracket is 1 K where the solver's enthalpy is consistent. Near the iron melting point the solver's liquid H is
// inconsistent by about 1.5 kJ between 1810.6 and 1811.5 K (see path.dropped), and the bracket there can widen to 2 K.
function hasTransitionNear(p, Texp, tol, width = 1) {
  return transitions(p).some((t) => Math.abs(t.mid - Texp) <= tol && t.hi - t.lo <= width + 1e-9);
}

const CU_ZN = { CU: 70, ZN: 30 };
const AL_CU = { AL: 95.5, CU: 4.5 };
const FE_PB = { FE: 50, PB: 50 };
const STEEL_1080 = { FE: 98.2, C: 0.8, MN: 0.75, SI: 0.25 };
const SN_37PB = { SN: 63, PB: 37 };

test('Cu-30Zn: monotone H, solidus and liquidus in the brass range, refined, finished', async () => {
  const { p, partials, first, ms } = await run('Cu-30Zn', molesFromWt(CU_ZN));
  assertMonotone(p);
  assert.equal(p.partial, false);
  assert.equal(p.complete, true);
  assert.equal(p.refined, true);
  assert.ok(p.solidus > 1150 && p.solidus < 1220, `solidus ${p.solidus}`);
  assert.ok(p.liquidus > p.solidus && p.liquidus < 1260, `liquidus ${p.liquidus}`);
  assert.ok(partials.length >= 1 && first < ms, 'a partial path arrives before the final one');
});

test('Al-4.5Cu: monotone H, solidus near 820 K, liquidus above it', async () => {
  const { p } = await run('Al-4.5Cu', molesFromWt(AL_CU));
  assertMonotone(p);
  assert.ok(p.solidus > 800 && p.solidus < 870, `solidus ${p.solidus}`);
  assert.ok(p.liquidus > p.solidus + 10 && p.liquidus < 960, `liquidus ${p.liquidus}`);
});

test('50/50 Fe-Pb: monotone H, a finished path with a liquid', async () => {
  const { p } = await run('Fe-Pb 50/50', molesFromWt(FE_PB));
  assertMonotone(p);
  assert.equal(p.complete, true);
  assert.ok(p.solidus != null && p.liquidus != null, 'solidus and liquidus found');
});

test('1080 steel (0.8C 0.75Mn 0.25Si): monotone H, solidus and liquidus, austenitising transition 950-1100 K', async () => {
  const { p } = await run('1080 steel', molesFromWt(STEEL_1080));
  assertMonotone(p);
  assert.ok(p.solidus > 1600 && p.solidus < 1780, `solidus ${p.solidus}`);
  assert.ok(p.liquidus > p.solidus && p.liquidus < 1820, `liquidus ${p.liquidus}`);
  assert.ok(transitions(p).some((t) => t.mid > 950 && t.mid < 1100), 'a transition in the eutectoid range');
});

test('pure Fe: transitions at 1184.8, 1667.5 and 1811 K within 1.5 K', async () => {
  const { p } = await run('pure Fe', { FE: 1 });
  assertMonotone(p);
  assert.ok(hasTransitionNear(p, 1184.8, 1.5), 'alpha to gamma');
  assert.ok(hasTransitionNear(p, 1667.5, 1.5), 'gamma to delta');
  assert.ok(hasTransitionNear(p, 1811, 1.5, 2), 'melting');
  assert.ok(Math.abs(p.solidus - 1811) <= 1.5, `solidus ${p.solidus}`);
});

test('pure Cu: melting at 1357.8 K within 1.5 K', async () => {
  const { p } = await run('pure Cu', { CU: 1 });
  assertMonotone(p);
  assert.ok(Math.abs(p.solidus - 1357.8) <= 1.5, `solidus ${p.solidus}`);
  assert.ok(Math.abs(p.liquidus - 1357.8) <= 1.5, `liquidus ${p.liquidus}`);
});

test('pure Pb: melting at 600.6 K within 1.5 K', async () => {
  const { p } = await run('pure Pb', { PB: 1 });
  assertMonotone(p);
  assert.ok(Math.abs(p.solidus - 600.6) <= 1.5, `solidus ${p.solidus}`);
});

test('Sn-37Pb: solidus (eutectic) 456 K within 3 K', async () => {
  const { p } = await run('Sn-37Pb', molesFromWt(SN_37PB));
  assertMonotone(p);
  assert.ok(Math.abs(p.solidus - 456) <= 3, `solidus ${p.solidus}`);
});

test('partial paths: the melt is reported first (refined false), then the sharp one (refined true), then the final', async () => {
  const { p, partials } = await run('Cu-30Zn (partials)', molesFromWt(CU_ZN));
  assert.ok(partials.length >= 2, `${partials.length} partial paths`);
  assert.equal(partials[0].path.partial, true);
  assert.equal(partials[0].path.refined, false);
  assert.equal(partials[partials.length - 1].path.refined, true);
  for (const q of partials) assertMonotone(q.path);
  assert.ok(partials[0].ms < partials[partials.length - 1].ms);
  assert.equal(p.refined, true);
});

test('a superseded request resolves to null', async () => {
  let calls = 0;
  const p = await computePath(solver, molesFromWt(CU_ZN), {
    suspend: SUSPEND,
    isStale: () => calls++ > 0,        // superseded at the first check
  });
  assert.equal(p, null);
});

test('budget exceeded: the points so far are returned, incomplete', async () => {
  const p = await computePath(solver, molesFromWt(CU_ZN), { suspend: SUSPEND, budgetMs: 0 });
  assert.equal(p.complete, false);
  assert.ok(p.T.length >= 1);
});

test('pathAt: H is linear between points; fractions interpolate within one phase set and stay normalised', async () => {
  const p = await computePath(solver, molesFromWt(AL_CU), { suspend: SUSPEND });
  const i = p.T.findIndex((T, k) => k > 0 && p.phases[k].length === p.phases[k - 1].length && T > 800);
  assert.ok(i > 0);
  const a = pathAt(p, p.T[i]);
  assert.ok(Math.abs(a.H - p.H[i]) < 1e-6 * Math.abs(p.H[i]), 'at a point H is the point H');
  const Tm = 0.5 * (p.T[i - 1] + p.T[i]);
  const m = pathAt(p, Tm);
  assert.ok(Math.abs(m.H - 0.5 * (p.H[i - 1] + p.H[i])) < 1e-6 * Math.abs(p.H[i]), 'H midway is the mean');
  const sum = m.phases.reduce((s, q) => s + q.frac, 0);
  assert.ok(Math.abs(sum - 1) < 0.02, `fractions sum ${sum}`);
  for (const q of m.phases) assert.ok(q.frac >= -1e-9 && q.frac <= 1 + 1e-9, `fraction ${q.frac}`);
});

test('pathKey: the same mixture in other amounts has the same key; suspended phases change it', () => {
  const a = pathKey({ CU: 0.5, ZN: 0.2 }, ['GRAPHITE']);
  assert.equal(pathKey({ CU: 5, ZN: 2 }, ['GRAPHITE']), a);
  assert.notEqual(pathKey({ CU: 0.5, ZN: 0.2 }, []), a);
  assert.notEqual(pathKey({ CU: 0.5, ZN: 0.3 }, ['GRAPHITE']), a);
});
