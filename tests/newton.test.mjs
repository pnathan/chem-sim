// Tests for the Newton solver (src/thermo/newton.js) and its use in equilibrium.js.
// Stages: one phase; two ideal phases (common tangent by brute force); regular-solution gap; Fe-C
// fcc + cementite; steels from a column-generation answer perturbed by 1 %; start 25 K away.
// Database tests run only if the generated thermo.json exists.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makePhase, R as GAS } from '../src/thermo/gibbs.js';
import { createSolver } from '../src/thermo/equilibrium.js';
import { solveMultiphase } from '../src/thermo/newton.js';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const dbPath = repoRoot + 'src/data/calphad/thermo.json';
const hasDb = fs.existsSync(dbPath);
const db = hasDb ? JSON.parse(fs.readFileSync(dbPath, 'utf8')) : null;

// Builds a database in the thermo.json schema. params: [kind, sublatticeNames, order, a, b] with the
// value a + b*T (basis "1", "T", "TLNT").
function makeDb(elements, defs) {
  const values = [];
  const phases = {};
  for (const [name, d] of Object.entries(defs)) {
    const params = d.params.map(([k, c, o, a, b = 0]) => {
      values.push([[1e9, [[0, a], [1, b]]]]);
      return { k, c, o, v: values.length - 1 };
    });
    phases[name] = { label: name, sites: d.sites, cons: d.cons, mag: null, params };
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

// Phase objects for an element set, indexed by database order (as solveMultiphase expects).
function phaseList(database, els) {
  const names = Object.keys(database.phases);
  const phases = names.map((nm) => makePhase(database, nm, els));
  return { names, phases };
}

// Brute-force equilibrium of two phases (functions g1, g2 of x = atom fraction of B, per atom) for
// overall composition z: the minimum over one phase alone and over two phases on a grid.
function twoPhaseBrute(g1, g2, z, N = 500) {
  let best = Math.min(g1(z), g2(z));
  for (let i = 1; i < N; i++) {
    const xa = i / N;
    for (let j = 1; j < N; j++) {
      const xb = j / N;
      if (!(xa < z && z < xb) && !(xb < z && z < xa)) continue;
      const f = (xb - z) / (xb - xa);
      if (f < 0 || f > 1) continue;
      const v = f * g1(xa) + (1 - f) * g2(xb);
      if (v < best) best = v;
    }
  }
  return best;
}

// Ideal solution g(x) per atom: (1-x) GA + x GB + RT (x ln x + (1-x) ln(1-x)) (+ excess Omega x (1-x)).
function binaryG(T, GA, GB, Omega = 0) {
  const RT = GAS * T;
  return (x) => {
    const xl = x > 0 ? x * Math.log(x) : 0;
    const ol = x < 1 ? (1 - x) * Math.log(1 - x) : 0;
    return (1 - x) * GA + x * GB + RT * (xl + ol) + Omega * x * (1 - x);
  };
}

const rnd = (seed) => {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
};

// ---------- stage 1: one phase absorbs the whole charge ----------

test('stage 1: one ideal phase, P = 1, reproduces the charge with mu = G + RT ln x', () => {
  const T = 1000;
  const database = makeDb([['A', 10], ['B', 20]], {
    SOL: {
      sites: [1],
      cons: [['A', 'B']],
      params: [
        ['G', [['A']], 0, -2000],
        ['G', [['B']], 0, 1000],
      ],
    },
  });
  const { names, phases } = phaseList(database, ['A', 'B']);
  const pi = names.indexOf('SOL');
  const nAt = Float64Array.from([0.3, 0.7]);
  const y0 = Float64Array.from([0.5, 0.5]);
  const r = solveMultiphase({ T, K: 2, nAt, phases, instances: [{ pi, y: y0, L: 0.9 }], maxIt: 60 });
  assert.equal(r.ok, true, r.reason);
  assert.ok(r.history.length <= 12, `iterations ${r.history.length}`);
  const y = r.inst[0].y;
  assert.ok(Math.abs(y[0] - 0.3) < 1e-7 && Math.abs(y[1] - 0.7) < 1e-7, `y = ${Array.from(y)}`);
  assert.ok(Math.abs(r.inst[0].L - 1) < 1e-7, `L = ${r.inst[0].L}`);
  // Ideal solution: mu_i = G_i + RT ln x_i.
  const RT = GAS * T;
  assert.ok(Math.abs(r.mu[0] - (-2000 + RT * Math.log(0.3))) < 1e-3, `mu_A ${r.mu[0]}`);
  assert.ok(Math.abs(r.mu[1] - (1000 + RT * Math.log(0.7))) < 1e-3, `mu_B ${r.mu[1]}`);
});

// ---------- stage 2: two ideal phases (common tangent) ----------

test('stage 2: two ideal phases reach the common tangent of the brute-force lens', () => {
  const T = 1000;
  const database = makeDb([['A', 10], ['B', 20]], {
    ALPHA: {
      sites: [1],
      cons: [['A', 'B']],
      params: [
        ['G', [['A']], 0, 0],
        ['G', [['B']], 0, 4000],
      ],
    },
    BETA: {
      sites: [1],
      cons: [['A', 'B']],
      params: [
        ['G', [['A']], 0, 3000],
        ['G', [['B']], 0, 0],
      ],
    },
  });
  const els = ['A', 'B'];
  const { names, phases } = phaseList(database, els);
  const z = 0.5;
  const nAt = Float64Array.from([1 - z, z]);
  const gA = binaryG(T, 0, 4000);
  const gB = binaryG(T, 3000, 0);
  const r = solveMultiphase({
    T,
    K: 2,
    nAt,
    phases,
    instances: [
      { pi: names.indexOf('ALPHA'), y: Float64Array.from([0.85, 0.15]), L: 0.5 },
      { pi: names.indexOf('BETA'), y: Float64Array.from([0.15, 0.85]), L: 0.5 },
    ],
    maxIt: 60,
  });
  assert.equal(r.ok, true, r.reason);
  const total = r.inst.reduce((s, q) => {
    const ph = phases[q.pi];
    const g = ph.at(T).G(q.y);
    return s + q.L * g;
  }, 0);
  const brute = twoPhaseBrute(gA, gB, z);
  assert.ok(Math.abs(total - brute) < 0.5, `G ${total} brute ${brute}`);
  // Equal chemical potentials: the mu from the solver is the tangent of both phases.
  for (const q of r.inst) {
    const ph = phases[q.pi];
    const N = ph.N(q.y, new Float64Array(2));
    const D = ph.natoms(q.y);
    const F = (ph.at(T).G(q.y) - (r.mu[0] * N[0] + r.mu[1] * N[1])) / D;
    assert.ok(Math.abs(F) < 1e-3, `phase row residual ${F}`);
  }
});

// ---------- stage 3: regular solution gap ----------

test('stage 3: regular solution with a miscibility gap splits into two compositions', () => {
  const T = 800;
  const Omega = 20000; // Omega / RT = 3 > 2: gap at this temperature
  const database = makeDb([['A', 10], ['B', 20]], {
    REG: {
      sites: [1],
      cons: [['A', 'B']],
      params: [
        ['G', [['A']], 0, 0],
        ['G', [['B']], 0, 0],
        ['L', [['A', 'B']], 0, Omega],
      ],
    },
  });
  const { names, phases } = phaseList(database, ['A', 'B']);
  const pi = names.indexOf('REG');
  const z = 0.5;
  const nAt = Float64Array.from([1 - z, z]);
  const g = binaryG(T, 0, 0, Omega);
  const r = solveMultiphase({
    T,
    K: 2,
    nAt,
    phases,
    instances: [
      { pi, y: Float64Array.from([0.9, 0.1]), L: 0.5 },
      { pi, y: Float64Array.from([0.1, 0.9]), L: 0.5 },
    ],
    maxIt: 60,
  });
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.inst.length, 2, 'two compositions remain');
  const total = r.inst.reduce((s, q) => s + q.L * phases[pi].at(T).G(q.y), 0);
  const brute = twoPhaseBrute(g, g, z);
  assert.ok(Math.abs(total - brute) < 0.5, `G ${total} brute ${brute}`);
  const xs = r.inst.map((q) => q.y[1]).sort((a, b) => a - b);
  assert.ok(xs[0] < 0.2 && xs[1] > 0.8, `compositions ${xs}`);
});

// ---------- database stages (run when thermo.json exists) ----------

const sumMol = (n) => Object.values(n).reduce((a, b) => a + b, 0);
function molesFromWt(wt) {
  const n = {};
  for (const [e, w] of Object.entries(wt)) n[e] = w / db.elements[e].mass;
  return n;
}

// Newton from a column-generation answer (instances from the phases), with each site fraction
// multiplied by (1 + pert * u), u in [-1, 1].
function fromAnswer(answer, names, phases, pert, seed) {
  const u = rnd(seed);
  return answer.phases.map((p) => {
    const pi = names.indexOf(p.name);
    const y = Float64Array.from(p.y, (v) => Math.max(v * (1 + pert * (2 * u() - 1)), 1e-12));
    const D = phases[pi].natoms(y);
    return { pi, y, L: p.moles / D };
  });
}

function checkAgainstAnswer(T, n, answer, instances, names, phases) {
  const els = Object.keys(n).filter((e) => n[e] > 0).sort();
  const nAt = Float64Array.from(els, (e) => n[e]);
  const r = solveMultiphase({ T, K: els.length, nAt, phases, instances, maxIt: 60 });
  assert.equal(r.ok, true, r.reason);
  assert.ok(r.history.length <= 15, `iterations ${r.history.length}`);
  for (let i = 0; i < els.length; i++) {
    const ref = answer.mu[els[i]];
    assert.ok(Math.abs(r.mu[i] - ref) < 2, `mu ${els[i]} ${r.mu[i]} vs ${ref}`);
  }
  return r;
}

test('stage 4: Fe-3.5C at 1000 K, fcc + cementite, from a 1 % perturbed answer', { skip: !hasDb }, () => {
  const T = 1000;
  const n = molesFromWt({ FE: 96.5, C: 3.5 });
  const s = createSolver(db);
  const answer = s.equilibrate({ T, n, suspend: ['GRAPHITE'] });
  assert.ok(answer.ok);
  const els = Object.keys(n).sort();
  const { names, phases } = phaseList(db, els);
  const inst = fromAnswer(answer, names, phases, 0.01, 11);
  checkAgainstAnswer(T, n, answer, inst, names, phases);
});

for (const [label, wt, T] of [
  ['1080 steel', { FE: 98.2, C: 0.8, MN: 0.75, SI: 0.25 }, 1000],
  ['304 stainless', { FE: 70, CR: 18, NI: 8, MN: 1, C: 0.05, SI: 0.5 }, 1300],
  ['high-speed steel', { FE: 81.1, C: 0.9, CR: 4, W: 6, MO: 5, V: 2 }, 1500],
]) {
  test(`stage 5: ${label} at ${T} K, from a 1 % perturbed answer`, { skip: !hasDb }, () => {
    const n = molesFromWt(wt);
    const s = createSolver(db);
    const answer = s.equilibrate({ T, n, suspend: ['GRAPHITE'] });
    assert.ok(answer.ok);
    const els = Object.keys(n).filter((e) => n[e] > 0).sort();
    const { names, phases } = phaseList(db, els);
    const inst = fromAnswer(answer, names, phases, 0.01, 7);
    checkAgainstAnswer(T, n, answer, inst, names, phases);
  });
}

test('stage 6: warm start from the answer 25 K away reaches the same equilibrium', { skip: !hasDb }, () => {
  const n = molesFromWt({ FE: 98.2, C: 0.8, MN: 0.75, SI: 0.25 });
  const s = createSolver(db);
  const T = 1000;
  const away = s.equilibrate({ T: T - 25, n, suspend: ['GRAPHITE'] });
  const answer = s.equilibrate({ T, n, suspend: ['GRAPHITE'] });
  const warm = s.equilibrate({ T, n, suspend: ['GRAPHITE'], warm: away });
  assert.ok(answer.ok && away.ok);
  assert.equal(warm.ok, true, warm.stop);
  assert.equal(warm.method, 'newton');
  // Same phase set, same chemical potentials and Gibbs energy as the cold answer.
  assert.deepEqual(
    warm.phases.map((p) => p.name).sort(),
    answer.phases.map((p) => p.name).sort(),
  );
  for (const e of Object.keys(n)) assert.ok(Math.abs(warm.mu[e] - answer.mu[e]) < 2, `mu ${e}`);
  assert.ok(Math.abs(warm.G - answer.G) < 1, `G ${warm.G} vs ${answer.G}`);
});

test('equilibrate: warm steps use Newton, and the solver counts them', { skip: !hasDb }, () => {
  const n = molesFromWt({ FE: 99.6, C: 0.4 });
  const s = createSolver(db);
  let w = s.equilibrate({ T: 900, n, suspend: ['GRAPHITE'] });
  assert.ok(w.ok);
  const before = s.stats.newton;
  for (let T = 925; T <= 1000; T += 25) {
    w = s.equilibrate({ T, n, suspend: ['GRAPHITE'], warm: w });
    assert.equal(w.ok, true);
    assert.equal(w.method, 'newton');
  }
  assert.ok(s.stats.newton >= before + 4);
});

test('equilibrate: a 6-element steel converges with graphite allowed', { skip: !hasDb }, () => {
  const n = molesFromWt({ FE: 97, C: 1.2, MN: 0.5, SI: 0.4, CR: 1, NI: 0.5 });
  const s = createSolver(db);
  const r = s.equilibrate({ T: 1000, n, suspend: [] });
  assert.equal(r.ok, true, r.stop);
  assert.ok(r.phases.some((p) => p.name === 'GRAPHITE') || r.phases.length >= 1);
  assert.ok(Math.abs(sumMol(n) - r.phases.reduce((a, p) => a + p.moles, 0)) < 1e-6 * sumMol(n));
});

test('equilibrate: 40 random 3-8 element mixtures (400-2500 K) all converge', { skip: !hasDb }, () => {
  const pool = ['FE', 'C', 'CR', 'NI', 'MN', 'SI', 'MO', 'V', 'W', 'CU', 'AL', 'ZN', 'SN', 'PB', 'AG', 'TI', 'CO', 'MG', 'ZR', 'NB', 'BI', 'SB'].filter(
    (e) => db.elements[e],
  );
  const u = rnd(20260101);
  const s = createSolver(db);
  const failures = [];
  for (let i = 0; i < 40; i++) {
    const k = 3 + Math.floor(u() * 6);
    const els = new Set(['FE']);
    while (els.size < k) els.add(pool[Math.floor(u() * pool.length)]);
    const n = {};
    for (const e of els) n[e] = 0.02 + u();
    const T = 400 + u() * 2100;
    const r = s.equilibrate({ T, n, suspend: ['GRAPHITE'] });
    if (!r.ok) failures.push([i, [...els].join('-'), T.toFixed(0), r.stop]);
  }
  assert.deepEqual(failures, []);
});
