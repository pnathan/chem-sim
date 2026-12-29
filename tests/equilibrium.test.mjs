// Tests for the thermo core: Gibbs energy gradients, equilibrium and paths.
// Analytic cases use small synthetic databases in the thermo.json schema. Comparisons against the
// generated database and reference fixture run only if those files exist.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makePhase, R } from '../src/thermo/gibbs.js';
import { createSolver } from '../src/thermo/equilibrium.js';
import { computePath } from '../src/thermo/path.js';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

// Builds a database in the thermo.json schema. A parameter is [kind, sublatticeNames, order, a, b]
// with value a + b*T (basis "1", "T", "TLNT").
function makeDb(elements, defs) {
  const values = [];
  const phases = {};
  for (const [name, d] of Object.entries(defs)) {
    const params = d.params.map(([k, c, o, a, b = 0]) => {
      values.push([[1e9, [[0, a], [1, b]]]]);
      return { k, c, o, v: values.length - 1 };
    });
    phases[name] = { label: d.label ?? name, sites: d.sites, cons: d.cons, mag: d.mag ?? null, params };
  }
  return {
    sources: [],
    elements: Object.fromEntries(elements.map(([s, m]) => [s, { mass: m }])),
    basis: ['1', 'T', 'TLNT'],
    values,
    phases,
    pairs: {},
  };
}

// Deterministic pseudo-random numbers for test inputs.
function rnd(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const sumBy = (arr, f) => arr.reduce((s, x) => s + f(x), 0);

// ---------- gradient check ----------

const gradDb = makeDb(
  [['A', 10], ['B', 20], ['C', 30], ['D', 40]],
  {
    SUB: {
      sites: [1, 1],
      cons: [['A', 'B', 'C'], ['VA', 'D']],
      params: [
        ['G', [['A'], ['VA']], 0, 1000, 0.5],
        ['G', [['A'], ['D']], 0, 2000, -0.3],
        ['G', [['B'], ['VA']], 0, 500, 0.1],
        ['G', [['B'], ['D']], 0, -800, 0.2],
        ['G', [['C'], ['VA']], 0, 1500, 0],
        ['G', [['C'], ['D']], 0, 300, 0.4],
        ['G', [['A', 'B'], ['VA']], 0, 4000, 0.1],
        ['G', [['A', 'B'], ['VA']], 1, -1000, 0],
        ['G', [['A', 'B', 'C'], ['VA']], 0, 3000, 0],
        ['G', [['A', 'B', 'C'], ['VA']], 1, 800, 0],
        ['G', [['A', 'B', 'C'], ['VA']], 2, -500, 0],
        ['G', [['A', 'B'], ['D']], 0, 2500, 0],
        ['G', [['A', 'B'], ['VA', 'D']], 0, 6000, 0],
      ],
    },
    MAG: {
      sites: [1, 3],
      cons: [['A', 'B'], ['VA']],
      mag: { p: 0.4, afm: -1 },
      params: [
        ['G', [['A'], ['VA']], 0, 0, 0],
        ['G', [['B'], ['VA']], 0, 0, 0],
        ['G', [['A', 'B'], ['VA']], 0, 1000, 0],
        ['TC', [['A'], ['VA']], 0, 1043, 0],
        ['TC', [['B'], ['VA']], 0, 600, 0],
        ['TC', [['A', 'B'], ['VA']], 0, 200, 0],
        ['BM', [['A'], ['VA']], 0, 2.2, 0],
        ['BM', [['B'], ['VA']], 0, 1, 0.001],
      ],
    },
  },
);

test('dG/dy matches central differences (ideal, excess, ternary, reciprocal, magnetic)', () => {
  const rng = rnd(7);
  for (const [name, Ts] of [
    ['SUB', [900]],
    ['MAG', [500, 1500]],
  ]) {
    const ph = makePhase(gradDb, name, ['A', 'B', 'C', 'D']);
    assert.ok(ph, `${name} should exist`);
    for (const T of Ts) {
      const at = ph.at(T);
      for (let trial = 0; trial < 5; trial++) {
        const y = Float64Array.from({ length: ph.ny }, () => 0.05 + 0.9 * rng());
        const g = new Float64Array(ph.ny);
        const G0 = at.dG(y, g);
        assert.ok(Math.abs(G0 - at.G(y)) < 1e-9 * (1 + Math.abs(G0)));
        for (let f = 0; f < ph.ny; f++) {
          const h = 1e-6 * Math.max(1, Math.abs(y[f]));
          const yp = Float64Array.from(y);
          const ym = Float64Array.from(y);
          yp[f] += h;
          ym[f] -= h;
          const num = (at.G(yp) - at.G(ym)) / (2 * h);
          assert.ok(
            Math.abs(num - g[f]) < 1e-4 * (1 + Math.abs(g[f])),
            `${name} T=${T} f=${f} (${ph.names[f]}): analytic ${g[f]} numeric ${num}`,
          );
        }
      }
    }
  }
});

test('magnetic term is active at 500 K and vanishes without a Curie temperature', () => {
  const ph = makePhase(gradDb, 'MAG', ['A', 'B', 'C', 'D']);
  const y = Float64Array.from([0.6, 0.4, 0.8, 0.2]);
  const withMag = ph.at(500).G(y);
  const noMagDb = makeDb([['A', 10], ['B', 20]], {
    M: { sites: [1, 3], cons: [['A', 'B'], ['VA']], params: [['G', [['A'], ['VA']], 0, 0, 0], ['G', [['B'], ['VA']], 0, 0, 0], ['G', [['A', 'B'], ['VA']], 0, 1000, 0]] },
  });
  const ideal = makePhase(noMagDb, 'M', ['A', 'B']).at(500).G(Float64Array.from([0.6, 0.4, 0.8, 0.2]));
  assert.notEqual(withMag, ideal);
});

// ---------- ideal binary lens ----------

const RT = (T) => R * T;
const lensDb = makeDb(
  [['A', 27], ['B', 56]],
  {
    LIQUID: {
      sites: [1],
      cons: [['A', 'B']],
      params: [
        ['G', [['A']], 0, 9000, -9],
        ['G', [['B']], 0, 12000, -12000 / 1400],
      ],
    },
    SOLID: {
      sites: [1],
      cons: [['A', 'B']],
      params: [
        ['G', [['A']], 0, 0, 0],
        ['G', [['B']], 0, 0, 0],
      ],
    },
  },
);
// Ideal solutions: ln(x_i^S / x_i^L) = (G_i^L - G_i^S) / RT; lens closed form in x_B.
const dGA = (T) => 9000 - 9 * T;
const dGB = (T) => 12000 - (12000 / 1400) * T;
function lens(T) {
  const kA = Math.exp(dGA(T) / RT(T));
  const kB = Math.exp(dGB(T) / RT(T));
  const xL = (1 - kA) / (kB - kA);
  return { xL, xS: kB * xL };
}
function root(f, lo, hi) {
  let flo = f(lo);
  for (let i = 0; i < 200 && hi - lo > 1e-9; i++) {
    const mid = 0.5 * (lo + hi);
    const fm = f(mid);
    if (Math.sign(fm) === Math.sign(flo)) {
      lo = mid;
      flo = fm;
    } else hi = mid;
  }
  return 0.5 * (lo + hi);
}

test('ideal binary lens: solidus and liquidus match the closed form', async () => {
  const solver = createSolver(lensDb);
  const zB = 0.5;
  const Tsol = root((T) => lens(T).xS - zB, 1050, 1300);
  const Tliq = root((T) => lens(T).xL - zB, 1050, 1300);
  const path = await computePath(solver, { A: 1, B: 1 }, { dT: 25 });
  assert.ok(Math.abs(path.solidus - Tsol) < 1.5, `solidus ${path.solidus} vs ${Tsol}`);
  assert.ok(Math.abs(path.liquidus - Tliq) < 1.5, `liquidus ${path.liquidus} vs ${Tliq}`);

  const T = 0.5 * (Tsol + Tliq); // inside the two-phase region
  const r = solver.equilibrate({ T, n: { A: 1, B: 1 } });
  const an = lens(T);
  assert.equal(r.ok, true);
  const liq = r.phases.find((p) => p.name === 'LIQUID');
  const sol = r.phases.find((p) => p.name === 'SOLID');
  assert.ok(liq && sol, 'both liquid and solid expected');
  assert.ok(Math.abs(liq.x.B - an.xL) < 2e-3, `liquid x_B ${liq.x.B} vs ${an.xL}`);
  assert.ok(Math.abs(sol.x.B - an.xS) < 2e-3, `solid x_B ${sol.x.B} vs ${an.xS}`);
  const leverLiq = (zB - an.xS) / (an.xL - an.xS);
  assert.ok(Math.abs(liq.frac - leverLiq) < 2e-3, `liquid fraction ${liq.frac} vs lever ${leverLiq}`);
});

// ---------- regular solution miscibility gap ----------

test('regular solution gap at 1000 K: two FCC copies at the common-tangent compositions', () => {
  const L = 20000;
  const T = 1000;
  const regDb = makeDb([['A', 27], ['B', 56]], {
    FCC: {
      sites: [1],
      cons: [['A', 'B']],
      params: [
        ['G', [['A']], 0, 0, 0],
        ['G', [['B']], 0, 0, 0],
        ['G', [['A', 'B']], 0, L, 0],
      ],
    },
  });
  // mu_A(x_B) = L x_B^2 + RT ln(1 - x_B); equal at x and 1 - x gives L(2x - 1) = RT ln(x/(1-x)).
  const x1 = root((x) => L * (2 * x - 1) - RT(T) * Math.log(x / (1 - x)), 0.05, 0.3);
  const solver = createSolver(regDb);
  const r = solver.equilibrate({ T, n: { A: 1, B: 1 } });
  assert.equal(r.ok, true, `gap ${r.gap}`);
  assert.equal(r.phases.length, 2);
  assert.ok(r.phases.every((p) => p.name === 'FCC'));
  const xs = r.phases.map((p) => p.x.B).sort((a, b) => a - b);
  assert.ok(Math.abs(xs[0] - x1) < 3e-3, `x1 ${xs[0]} vs ${x1}`);
  assert.ok(Math.abs(xs[1] - (1 - x1)) < 3e-3, `x2 ${xs[1]} vs ${1 - x1}`);
  for (const p of r.phases) assert.ok(Math.abs(p.frac - 0.5) < 2e-3);
});

// ---------- stoichiometric compound ----------

test('stoichiometric compound forms with the pure element left over', () => {
  const compDb = makeDb([['A', 27], ['B', 56]], {
    COMP: { sites: [1, 1], cons: [['A'], ['B']], params: [['G', [['A'], ['B']], 0, -10000, 0]] },
    A_PHASE: { sites: [1], cons: [['A']], params: [['G', [['A']], 0, 0, 0]] },
    B_PHASE: { sites: [1], cons: [['B']], params: [['G', [['B']], 0, 0, 0]] },
  });
  const solver = createSolver(compDb);
  const r1 = solver.equilibrate({ T: 800, n: { A: 1, B: 1 } });
  assert.equal(r1.ok, true);
  assert.equal(r1.phases.length, 1);
  assert.equal(r1.phases[0].name, 'COMP');
  assert.ok(Math.abs(r1.phases[0].frac - 1) < 1e-9);
  assert.ok(Math.abs(r1.phases[0].x.A - 0.5) < 1e-9);

  const r2 = solver.equilibrate({ T: 800, n: { A: 1, B: 3 } });
  assert.equal(r2.ok, true);
  const comp = r2.phases.find((p) => p.name === 'COMP');
  const bph = r2.phases.find((p) => p.name === 'B_PHASE');
  assert.ok(comp && bph);
  assert.ok(Math.abs(comp.frac - 0.5) < 1e-6, `compound frac ${comp.frac}`);
  assert.ok(Math.abs(bph.frac - 0.5) < 1e-6, `B frac ${bph.frac}`);
  assert.ok(Math.abs(r2.G - (-10000 * 1 + 0)) < 1e-3, `G ${r2.G}`);
});

// ---------- mass balance ----------

function massBalanceError(r, n) {
  let worst = 0;
  for (const e of r.els) {
    const got = sumBy(r.phases, (p) => p.moles * p.x[e]);
    worst = Math.max(worst, Math.abs(got - n[e]) / n[e]);
  }
  return worst;
}

test('mass balance holds to 1e-9 relative', () => {
  const solver = createSolver(lensDb);
  const n = { A: 2.5, B: 1.5 };
  for (const T of [1100, 1150, 1200]) {
    const r = solver.equilibrate({ T, n });
    assert.ok(massBalanceError(r, n) < 1e-9, `T=${T} error ${massBalanceError(r, n)}`);
  }
  const reg = createSolver(
    makeDb([['A', 27], ['B', 56]], {
      FCC: { sites: [1], cons: [['A', 'B']], params: [['G', [['A']], 0, 0, 0], ['G', [['B']], 0, 0, 0], ['G', [['A', 'B']], 0, 20000, 0]] },
    }),
  );
  const r = reg.equilibrate({ T: 1000, n: { A: 3, B: 1 } });
  assert.ok(massBalanceError(r, { A: 3, B: 1 }) < 1e-9);
});

// ---------- generated database and reference fixture (skipped when absent) ----------

const dbPath = `${repoRoot}src/data/calphad/thermo.json`;
const refPath = `${repoRoot}tests/fixtures/thermo_reference.json`;
const haveDb = fs.existsSync(dbPath);

test('generated thermo.json: 6-element steel timing', { skip: !haveDb && 'thermo.json not generated yet' }, () => {
  const db = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
  const solver = createSolver(db);
  const n = { FE: 0.97, C: 0.004, MN: 0.008, SI: 0.003, CR: 0.007, NI: 0.005 };
  let r = null;
  const warm = solver.equilibrate({ T: 1200, n });
  const times = [];
  for (const T of [1190, 1180, 1170, 1160, 1150]) {
    const t0 = performance.now();
    r = solver.equilibrate({ T, n, warm });
    times.push(performance.now() - t0);
  }
  const med = times.sort((a, b) => a - b)[2];
  console.log(`steel 6-element equilibrium (warm): median ${med.toFixed(1)} ms, phases at 1150 K: ${r.phases.map((p) => p.name).join(', ')}, ok=${r.ok}`);
  assert.ok(massBalanceError(r, n) < 1e-9);
});

// Reference points: { name, T, n, GM (J per mole of atoms), phases: [{ name, frac, x }] }.
// Rules: same phase names (multiset) for phases with frac > 0.01; per-name frac sums within 0.02;
// GM within 5 J/mol. Failing points are printed; tolerances are not loosened.
test('generated thermo.json vs thermo_reference.json', { skip: !(haveDb && fs.existsSync(refPath)) && 'reference fixture or thermo.json missing' }, () => {
  const db = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
  const ref = JSON.parse(fs.readFileSync(refPath, 'utf8'));
  const solver = createSolver(db);
  const failures = [];
  const sumByName = (list) => {
    const m = new Map();
    for (const p of list) m.set(p.name, (m.get(p.name) ?? 0) + p.frac);
    return m;
  };
  for (const pt of ref) {
    const ntot = Object.values(pt.n).reduce((a, b) => a + b, 0);
    const r = solver.equilibrate({ T: pt.T, n: pt.n, suspend: ['GRAPHITE'] });
    const issues = [];
    if (!r.ok) issues.push(`solver not converged (gap ${r.gap.toFixed(3)})`);
    const refNames = pt.phases.filter((p) => p.frac > 0.01).map((p) => p.name).sort().join(',');
    const gotNames = r.phases.filter((p) => p.frac > 0.01).map((p) => p.name).sort().join(',');
    if (refNames !== gotNames) issues.push(`phases ref [${refNames}] ours [${gotNames}]`);
    const refSum = sumByName(pt.phases);
    const gotSum = sumByName(r.phases);
    for (const nm of new Set([...refSum.keys(), ...gotSum.keys()])) {
      const d = Math.abs((refSum.get(nm) ?? 0) - (gotSum.get(nm) ?? 0));
      if (d > 0.02) issues.push(`${nm} frac ${(gotSum.get(nm) ?? 0).toFixed(4)} vs ${(refSum.get(nm) ?? 0).toFixed(4)}`);
    }
    const GM = r.G / ntot;
    if (pt.GM !== undefined && Math.abs(GM - pt.GM) > 5) issues.push(`GM ${GM.toFixed(2)} vs ${pt.GM.toFixed(2)} (diff ${(GM - pt.GM).toFixed(2)})`);
    if (issues.length) failures.push(`${pt.name} T=${pt.T}: ${issues.join('; ')}`);
  }
  console.log(`reference points: ${ref.length}, failing: ${failures.length}`);
  for (const f of failures) console.log('  FAIL ' + f);
  assert.equal(failures.length, 0, `${failures.length} of ${ref.length} reference points differ`);
});
