// Multi-phase equilibrium by column generation (see docs/ONE_LAB.md, section 3).
//
// Master LP over candidate columns (phase, y), each column is one mole of atoms of that phase
// at composition a (per atom) with Gibbs energy g (J per atom). Constraints: sum_k l_k a_k = z,
// where z is the overall atom fraction. Duals are the chemical potentials (J per mole of atoms).
// Pricing minimises (G - sum mu N) / natoms per phase in softmax variables.

import { makePhase } from './gibbs.js';
import { solveMultiphase } from './newton.js';

const BIG_COST = 1e7;
const DRIVE_TOL = 0.05; // J per mole of atoms
const MAX_ROUNDS = 80;
const MAX_ENDMEMBERS = 400;
const MERGE_TOL = 0.003;
const RED_TOL = 1e-7;
const MAX_COLS_PER_PHASE = 6;
const MAX_SAMPLE_COLS = 30;
const FINAL_STARTS = 12; // local starts per phase in the final verification round
const HIGH_F = 15000; // J per mole of atoms: light scans skip phases above this (see pricingRound)
const PRUNE_F = 3000; // J per mole of atoms: intermediate rounds skip phases above this sampled F
const RATIOS = [0.1, 0.3, 0.5, 0.7, 0.9];

function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Start composition for a phase from overall composition zc (over the charge elements).
// Interstitial sublattices (with VA) get an occupancy from the interstitial/metal ratio.
function makeStartY(ph, zc) {
  const y = new Float64Array(ph.ny);
  const EPS = 1e-4;
  let zM = 0;
  let Msites = 0;
  for (const sub of ph.subs) {
    if (sub.va >= 0) continue;
    Msites += sub.site;
    for (let f = sub.off; f < sub.off + sub.n; f++) if (ph.flatEl[f] >= 0) zM += zc[ph.flatEl[f]];
  }
  for (const sub of ph.subs) {
    const end = sub.off + sub.n;
    if (sub.va < 0) {
      let tot = 0;
      for (let f = sub.off; f < end; f++) {
        const e = ph.flatEl[f];
        y[f] = (e >= 0 ? zc[e] : 0) + EPS;
        tot += y[f];
      }
      for (let f = sub.off; f < end; f++) y[f] /= tot;
    } else {
      let zI = 0;
      for (let f = sub.off; f < end; f++) if (ph.flatEl[f] >= 0) zI += zc[ph.flatEl[f]];
      const occ = zM > 0 ? Math.min(0.95, Math.max(1e-3, ((zI / zM) * Msites) / sub.site)) : 0.5;
      let tot = 0;
      for (let f = sub.off; f < end; f++) {
        if (ph.flatEl[f] < 0) continue;
        y[f] = zc[ph.flatEl[f]] + EPS;
        tot += y[f];
      }
      if (tot > 0) for (let f = sub.off; f < end; f++) if (ph.flatEl[f] >= 0) y[f] = (occ * y[f]) / tot;
      let used = 0;
      for (let f = sub.off; f < end; f++) if (ph.flatEl[f] >= 0) used += y[f];
      y[sub.va] = 1 - used;
    }
  }
  return y;
}

// Softmax variables per sublattice: y = softmax(u) within each sublattice.
function softmaxInto(ph, u, y) {
  for (const sub of ph.subs) {
    const end = sub.off + sub.n;
    let m = -Infinity;
    for (let f = sub.off; f < end; f++) if (u[f] > m) m = u[f];
    let s = 0;
    for (let f = sub.off; f < end; f++) {
      y[f] = Math.exp(u[f] - m);
      s += y[f];
    }
    for (let f = sub.off; f < end; f++) y[f] /= s;
  }
  return y;
}

// Objective F(u) = (G - sum mu N) / natoms and its gradient in u.
function makeObjective(ph, at, mu) {
  const ny = ph.ny;
  const y = new Float64Array(ny);
  const gy = new Float64Array(ny);
  return function fg(u, gu) {
    softmaxInto(ph, u, y);
    const G = at.dG(y, gy);
    const D = ph.natoms(y);
    if (!(D > 1e-9)) {
      gu.fill(0);
      return 1e9;
    }
    let muN = 0;
    for (let f = 0; f < ny; f++) {
      const e = ph.flatEl[f];
      if (e >= 0) muN += mu[e] * ph.flatSite[f] * y[f];
    }
    const H = G - muN;
    const F = H / D;
    for (let f = 0; f < ny; f++) {
      const e = ph.flatEl[f];
      const st = ph.flatSite[f];
      if (e >= 0) gy[f] = (gy[f] - mu[e] * st) / D - ((H / (D * D)) * st);
      else gy[f] = gy[f] / D;
    }
    for (const sub of ph.subs) {
      const end = sub.off + sub.n;
      let dot = 0;
      for (let f = sub.off; f < end; f++) dot += y[f] * gy[f];
      for (let f = sub.off; f < end; f++) gu[f] = y[f] * (gy[f] - dot);
    }
    return F;
  };
}

function dot(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

// Limited-memory BFGS with Armijo backtracking. Stops when the objective changes by less than tol.
function lbfgs(fg, u0, maxIt, tol) {
  const n = u0.length;
  const x = Float64Array.from(u0);
  const g = new Float64Array(n);
  let f = fg(x, g);
  const M = 5;
  const S = [];
  const Y = [];
  const Rho = [];
  const d = new Float64Array(n);
  const q = new Float64Array(n);
  const xn = new Float64Array(n);
  const gn = new Float64Array(n);
  for (let it = 0; it < maxIt; it++) {
    q.set(g);
    const alpha = new Array(S.length);
    for (let i = S.length - 1; i >= 0; i--) {
      const a = Rho[i] * dot(S[i], q);
      alpha[i] = a;
      for (let j = 0; j < n; j++) q[j] -= a * Y[i][j];
    }
    const gamma = S.length ? dot(S[S.length - 1], Y[S.length - 1]) / dot(Y[S.length - 1], Y[S.length - 1]) : 1;
    for (let j = 0; j < n; j++) d[j] = gamma * q[j];
    for (let i = 0; i < S.length; i++) {
      const b = Rho[i] * dot(Y[i], d);
      for (let j = 0; j < n; j++) d[j] += S[i][j] * (alpha[i] - b);
    }
    for (let j = 0; j < n; j++) d[j] = -d[j];
    let gd = dot(g, d);
    if (!(gd < 0)) {
      for (let j = 0; j < n; j++) d[j] = -g[j];
      gd = dot(g, d);
      S.length = 0;
      Y.length = 0;
      Rho.length = 0;
    }
    // Cap the step in log-space (at most 1 per iteration); the first step is otherwise far too long.
    let mx = 0;
    for (let j = 0; j < n; j++) mx = Math.max(mx, Math.abs(d[j]));
    if (mx > 1) {
      for (let j = 0; j < n; j++) d[j] /= mx;
      gd /= mx;
    }
    let t = 1;
    let fn = Infinity;
    let accepted = false;
    for (let ls = 0; ls < 40; ls++) {
      for (let j = 0; j < n; j++) xn[j] = x[j] + t * d[j];
      fn = fg(xn, gn);
      if (fn <= f + 1e-4 * t * gd) {
        accepted = true;
        break;
      }
      t *= 0.5;
    }
    if (!accepted) {
      if (S.length === 0) break;
      S.length = 0;
      Y.length = 0;
      Rho.length = 0;
      continue;
    }
    const s = new Float64Array(n);
    const yv = new Float64Array(n);
    for (let j = 0; j < n; j++) {
      s[j] = xn[j] - x[j];
      yv[j] = gn[j] - g[j];
    }
    const sy = dot(s, yv);
    if (sy > 1e-14) {
      S.push(s);
      Y.push(yv);
      Rho.push(1 / sy);
      if (S.length > M) {
        S.shift();
        Y.shift();
        Rho.shift();
      }
    }
    const df = f - fn;
    x.set(xn);
    g.set(gn);
    f = fn;
    if (Math.abs(df) < tol) break;
  }
  return { F: f, u: x };
}

// Revised simplex on the master LP with an explicit K x K basis inverse.
class Master {
  constructor(K, cols, isBasic, z) {
    this.K = K;
    this.cols = cols;
    this.isBasic = isBasic;
    this.z = z;
    this.basis = Array.from({ length: K }, (_, i) => i);
    for (let i = 0; i < K; i++) isBasic[i] = true;
    this.Binv = new Float64Array(K * K);
    for (let i = 0; i < K; i++) this.Binv[i * K + i] = 1;
    this.xB = Float64Array.from(z);
    this.pivots = 0;
    this.mu = new Float64Array(K);
    this.alpha = new Float64Array(K);
  }

  // Restarts from the all-artificial basis (always feasible). Used when the basis is numerically singular.
  resetToArtificial() {
    const { K, cols, isBasic } = this;
    for (let k = 0; k < cols.length; k++) isBasic[k] = k < K;
    this.basis = Array.from({ length: K }, (_, i) => i);
    this.Binv.fill(0);
    for (let i = 0; i < K; i++) this.Binv[i * K + i] = 1;
    for (let r = 0; r < K; r++) this.xB[r] = this.z[r];
    this.pivots = 0;
  }

  refresh() {
    const K = this.K;
    const W = 2 * K;
    const A = new Float64Array(K * W);
    for (let c = 0; c < K; c++) {
      const a = this.cols[this.basis[c]].a;
      for (let r = 0; r < K; r++) A[r * W + c] = a[r];
    }
    for (let r = 0; r < K; r++) A[r * W + K + r] = 1;
    for (let c = 0; c < K; c++) {
      let piv = c;
      for (let r = c + 1; r < K; r++) if (Math.abs(A[r * W + c]) > Math.abs(A[piv * W + c])) piv = r;
      if (Math.abs(A[piv * W + c]) < 1e-14) return this.resetToArtificial();
      if (piv !== c) for (let j = 0; j < W; j++) [A[c * W + j], A[piv * W + j]] = [A[piv * W + j], A[c * W + j]];
      const d = A[c * W + c];
      for (let j = 0; j < W; j++) A[c * W + j] /= d;
      for (let r = 0; r < K; r++) {
        if (r === c) continue;
        const f = A[r * W + c];
        if (f !== 0) for (let j = 0; j < W; j++) A[r * W + j] -= f * A[c * W + j];
      }
    }
    for (let r = 0; r < K; r++) for (let j = 0; j < K; j++) this.Binv[r * K + j] = A[r * W + K + j];
    for (let r = 0; r < K; r++) {
      let s = 0;
      for (let j = 0; j < K; j++) s += this.Binv[r * K + j] * this.z[j];
      this.xB[r] = s;
    }
  }

  duals() {
    const { K, cols, basis, Binv } = this;
    const mu = new Float64Array(K);
    for (let r = 0; r < K; r++) {
      const c = cols[basis[r]].g;
      if (c !== 0) for (let j = 0; j < K; j++) mu[j] += c * Binv[r * K + j];
    }
    return mu;
  }

  solve() {
    const { K, cols, isBasic, Binv, xB, basis, alpha } = this;
    this.failed = null;
    let degen = 0;
    let bland = false;
    for (let iter = 0; iter < 50000; iter++) {
      const mu = this.duals();
      this.mu = mu;
      let enter = -1;
      let best = -RED_TOL;
      for (let k = 0; k < cols.length; k++) {
        if (isBasic[k]) continue;
        const col = cols[k];
        let d = col.g;
        for (let j = 0; j < K; j++) d -= mu[j] * col.a[j];
        if (d < best) {
          best = d;
          enter = k;
          if (bland) break;
        }
      }
      if (enter < 0) return true;
      const ea = cols[enter].a;
      for (let r = 0; r < K; r++) {
        let s = 0;
        for (let j = 0; j < K; j++) s += Binv[r * K + j] * ea[j];
        alpha[r] = s;
      }
      let leave = -1;
      let bestRatio = Infinity;
      for (let r = 0; r < K; r++) {
        if (alpha[r] <= 1e-11) continue;
        const ratio = Math.max(xB[r], 0) / alpha[r];
        if (
          leave < 0 ||
          ratio < bestRatio - 1e-12 ||
          (ratio <= bestRatio + 1e-12 && (bland ? basis[r] < basis[leave] : alpha[r] > alpha[leave]))
        ) {
          leave = r;
          bestRatio = ratio;
        }
      }
      if (leave < 0) {
        this.failed = 'unbounded';
        return false;
      }
      const theta = bestRatio;
      degen = theta < 1e-12 ? degen + 1 : 0;
      bland = degen > 30;
      for (let r = 0; r < K; r++) xB[r] -= theta * alpha[r];
      xB[leave] = theta;
      const piv = alpha[leave];
      for (let j = 0; j < K; j++) Binv[leave * K + j] /= piv;
      for (let r = 0; r < K; r++) {
        if (r === leave) continue;
        const f = alpha[r];
        if (f !== 0) for (let j = 0; j < K; j++) Binv[r * K + j] -= f * Binv[leave * K + j];
      }
      isBasic[basis[leave]] = false;
      basis[leave] = enter;
      isBasic[enter] = true;
      if (++this.pivots % 20 === 0) this.refresh();
    }
    this.failed = 'iteration limit';
    return false;
  }
}

// Per-phase sample set for the global pricing round: all endmembers plus SAMPLES Dirichlet-like
// points per phase (fixed seed; alpha from sparse to flat, so corners, edges and interior are covered).
// Depends only on the phase (element set), not on T or mu, so it is cached on the phase object.
const SAMPLES = 200;
const NODE_DT = 150; // temperature spacing of the cached sample-G nodes (K)
const NEG_CHECK_F = 30; // J per mole of atoms: samples below this are checked exactly
const LOCAL_F = 2000; // J per mole of atoms: light scans refine every phase whose best sample is below this
const LIGHT_PHASES = 6; // light scan: local minimisation for this many phases with the lowest sampled F
const EARLY_ROUNDS = 12; // column generation rounds before the early stop (see runCG)
const EARLY_F = 200; // J per mole of atoms: early stop once the best driving force is above -EARLY_F
const NEWTON_REPEATS = 10; // Newton solves per call (each followed by a global scan)
const READD_MAX = 3; // a phase is added as an instance at most this many times per call
// Solver counters: newton = results from Newton, newtonIters = Newton iterations, cg = results from full
// column generation, fallback = Newton attempts that failed (column generation ran instead), lastFail = the
// reason of the last failed Newton attempt (diagnostic).
const STATS = { newton: 0, newtonIters: 0, cg: 0, fallback: 0 };

// Sampled G of a phase at the grid nodes T = i * NODE_DT, computed lazily and cached on the phase.
function nodeSampleG(ph, idx) {
  if (!ph.gNodes) ph.gNodes = new Map();
  let g = ph.gNodes.get(idx);
  if (!g) {
    const S = samplesOf(ph);
    const at = ph.at(idx * NODE_DT);
    g = new Float64Array(S.Y.length);
    for (let s = 0; s < S.Y.length; s++) g[s] = at.G(S.Y[s]);
    ph.gNodes.set(idx, g);
  }
  return g;
}

// Quadratic Lagrange interpolation in T through three neighbouring nodes.
function interpolatedSampleG(ph, T) {
  const b = Math.max(1, Math.floor(T / NODE_DT) - 1);
  const x0 = b * NODE_DT;
  const x1 = x0 + NODE_DT;
  const x2 = x1 + NODE_DT;
  const w0 = ((T - x1) * (T - x2)) / ((x0 - x1) * (x0 - x2));
  const w1 = ((T - x0) * (T - x2)) / ((x1 - x0) * (x1 - x2));
  const w2 = ((T - x0) * (T - x1)) / ((x2 - x0) * (x2 - x1));
  const G0 = nodeSampleG(ph, b);
  const G1 = nodeSampleG(ph, b + 1);
  const G2 = nodeSampleG(ph, b + 2);
  const out = new Float64Array(G0.length);
  for (let s = 0; s < out.length; s++) out[s] = w0 * G0[s] + w1 * G1[s] + w2 * G2[s];
  return out;
}
const sampleCache = new WeakMap();
function samplesOf(ph) {
  let S = sampleCache.get(ph);
  if (S) return S;
  const rng = lcg(1000 + ph.ny * 7919 + ph.nEl);
  const Y = [];
  for (const combo of ph.endmembers) {
    const y = new Float64Array(ph.ny);
    for (const f of combo) y[f] = 1;
    Y.push(y);
  }
  const alphas = [0.1, 0.3, 1, 3];
  for (let s = 0; s < SAMPLES; s++) {
    const alpha = alphas[s % alphas.length];
    const y = new Float64Array(ph.ny);
    for (const sub of ph.subs) {
      let tot = 0;
      for (let f = sub.off; f < sub.off + sub.n; f++) {
        const u = Math.max(rng(), 1e-12);
        y[f] = Math.pow(-Math.log(u), 1 / alpha) + 1e-9;
        tot += y[f];
      }
      for (let f = sub.off; f < sub.off + sub.n; f++) y[f] /= tot;
    }
    Y.push(y);
  }
  const N = [];
  const D = [];
  const keep = [];
  for (const y of Y) {
    const d = ph.natoms(y);
    if (!(d > 1e-9)) continue;
    keep.push(y);
    D.push(d);
    N.push(Array.from(ph.N(y, new Float64Array(ph.nEl))));
  }
  const A = new Float64Array(keep.length * ph.nEl);
  for (let s = 0; s < keep.length; s++) for (let k = 0; k < ph.nEl; k++) A[s * ph.nEl + k] = N[s][k] / D[s];
  S = { Y: keep, N, D, A };
  sampleCache.set(ph, S);
  return S;
}

function pickSubset(list, count, rng) {
  const idx = Array.from({ length: list.length }, (_, i) => i);
  for (let i = 0; i < count; i++) {
    const j = i + Math.floor(rng() * (idx.length - i));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx.slice(0, count).map((i) => list[i]);
}

export function createSolver(db) {
  const names = Object.keys(db.phases);
  const cache = new Map();
  function phasesFor(els) {
    const key = els.join(',');
    let m = cache.get(key);
    if (!m) {
      if (cache.size > 8) cache.clear();
      m = new Map();
      for (const nm of names) {
        const ph = makePhase(db, nm, els);
        if (ph) m.set(nm, ph);
      }
      cache.set(key, m);
    }
    return m;
  }
  return {
    stats: STATS,
    phaseNames: names,
    equilibrate: (opts) => equilibrate(db, phasesFor, opts),
  };
}

function equilibrate(db, phasesFor, opts) {
  const T = opts.T;
  const n = opts.n;
  const els = Object.keys(n)
    .filter((e) => n[e] > 0)
    .sort();
  const K = els.length;
  if (K === 0) throw new Error('equilibrate: empty charge');
  let ntot = 0;
  for (const e of els) ntot += n[e];
  const z = Float64Array.from(els, (e) => n[e] / ntot);
  const suspend = new Set(opts.suspend || []);
  const pm = phasesFor(els);
  const phases = [];
  for (const [nm, ph] of pm) if (!suspend.has(nm)) phases.push(ph);
  const ats = phases.map((ph) => ph.at(T));
  const rng = lcg(12345);
  const tmpN = new Float64Array(K);

  const cols = [];
  const isBasic = [];
  for (let k = 0; k < K; k++) {
    const a = new Float64Array(K);
    a[k] = 1;
    cols.push({ p: -1, y: null, a, g: BIG_COST });
    isBasic.push(false);
  }

  // Column for phase pi at y, or null if the phase has no atoms there.
  function columnOf(pi, y) {
    const ph = phases[pi];
    const D = ph.natoms(y);
    if (!(D > 1e-9)) return null;
    ph.N(y, tmpN);
    const a = new Float64Array(K);
    for (let k = 0; k < K; k++) a[k] = tmpN[k] / D;
    return { a, g: ats[pi].G(y) / D };
  }

  function addColumn(pi, y, col) {
    for (let c = K; c < cols.length; c++) {
      const e = cols[c];
      if (e.p !== pi) continue;
      let same = true;
      for (let f = 0; f < y.length && same; f++) if (Math.abs(e.y[f] - y[f]) > 1e-7) same = false;
      if (same) return -1;
    }
    cols.push({ p: pi, y, a: col.a, g: col.g });
    isBasic.push(false);
    return cols.length - 1;
  }

  function addPhaseY(pi, y) {
    const c = columnOf(pi, y);
    return c ? addColumn(pi, y, c) : -1;
  }

  // Initial columns: endmembers, and for solution phases the overall composition and binary mixes.
  function initialColumns() {
  phases.forEach((ph, pi) => {
    let em = ph.endmembers.filter((combo) => {
      let atoms = 0;
      for (const f of combo) atoms += ph.flatEl[f] >= 0 ? 1 : 0;
      return atoms > 0;
    });
    if (em.length > MAX_ENDMEMBERS) em = pickSubset(em, MAX_ENDMEMBERS, rng);
    for (const combo of em) {
      const y = new Float64Array(ph.ny);
      for (const f of combo) y[f] = 1;
      addPhaseY(pi, y);
    }
    if (ph.isSolution) {
      addPhaseY(pi, makeStartY(ph, z));
      for (let e = 0; e < K; e++) {
        for (const r of RATIOS) {
          const zm = new Float64Array(K);
          for (let k = 0; k < K; k++) zm[k] = (1 - r) * z[k] + (k === e ? r : 0);
          addPhaseY(pi, makeStartY(ph, zm));
        }
      }
    }
  });

  }

  // Warm start: seed columns from the previous result when the element list matches.
  const warmIn = opts.warm && (opts.warm.warm || opts.warm);
  const sameEls = !!(warmIn && Array.isArray(warmIn.phases) && warmIn.els && warmIn.els.join(',') === els.join(','));
  function seedWarm() {
    if (sameEls) {
      for (const wp of warmIn.phases) {
        const pi = phases.findIndex((p) => p.name === wp.name);
        if (pi >= 0 && wp.y && wp.y.length === phases[pi].ny) addPhaseY(pi, Float64Array.from(wp.y));
      }
    }
  }

  const master = new Master(K, cols, isBasic, z);
  const nAt = Float64Array.from(els, (e) => n[e]);

  function startsFor(pi) {
    const ph = phases[pi];
    const starts = [];
    const basics = [];
    for (let r = 0; r < K; r++) {
      const k = master.basis[r];
      if (k >= K && master.xB[r] > 1e-10 && cols[k].p === pi) basics.push({ k, amt: master.xB[r] });
    }
    basics.sort((a, b) => b.amt - a.amt);
    for (const b of basics.slice(0, 2)) starts.push(cols[b.k].y);
    starts.push(makeStartY(ph, z));
    const order = Array.from({ length: K }, (_, k) => k).sort((a, b) => z[b] - z[a]);
    for (const e of order.slice(0, 2)) {
      const zc = new Float64Array(K);
      for (let k = 0; k < K; k++) zc[k] = 0.1 * z[k] + (k === e ? 0.9 : 0);
      starts.push(makeStartY(ph, zc));
    }
    return starts;
  }

  // Sampled G values of phase pi at this T (computed once per call; independent of mu).
  const sampleG = new Map();
  function sampledG(pi) {
    let g = sampleG.get(pi);
    if (!g) {
      g = interpolatedSampleG(phases[pi], T);
      sampleG.set(pi, g);
    }
    return g;
  }

  // Scores the endmembers and samples of phase pi with the duals; returns the best sampled F and up
  // to 4 distinct best points (by composition).
  function scoreSamples(pi, mu, nStarts = 4) {
    const S = samplesOf(phases[pi]);
    const G = sampledG(pi);
    const n = S.Y.length;
    if (!S.F) S.F = new Float64Array(n);
    const F = S.F;
    let bestF = Infinity;
    for (let s = 0; s < n; s++) {
      let muN = 0;
      const o = s * K;
      for (let k = 0; k < K; k++) muN += mu[k] * S.A[o + k];
      F[s] = (G[s] - muN * S.D[s]) / S.D[s];
      if (F[s] < bestF) bestF = F[s];
    }
    // Sub-threshold samples enter the pool directly (no local refinement).
    const negs = [];
    for (let s = 0; s < n && negs.length < MAX_SAMPLE_COLS; s++) if (F[s] < NEG_CHECK_F) negs.push(s);
    negs.sort((x, y) => F[x] - F[y]);
    // Up to nStarts distinct best points by composition: the best 4 * nStarts samples (one pass,
    // kept sorted by insertion), then the first distinct ones.
    const picked = [];
    const M = 4 * nStarts;
    const top = [];
    for (let s = 0; s < n; s++) {
      if (top.length === M && F[s] >= F[top[M - 1]]) continue;
      let j = top.length < M ? top.length : M - 1;
      if (top.length < M) top.push(s);
      while (j > 0 && F[top[j - 1]] > F[s]) {
        top[j] = top[j - 1];
        j--;
      }
      top[j] = s;
    }
    for (let attempt = 0; attempt < top.length && picked.length < nStarts; attempt++) {
      const bi = top[attempt];
      let distinct = true;
      for (const q of picked) {
        let dmax = 0;
        for (let k = 0; k < K; k++) dmax = Math.max(dmax, Math.abs(q.comp[k] - S.A[bi * K + k]));
        if (dmax < 1e-3) {
          distinct = false;
          break;
        }
      }
      if (distinct) picked.push({ comp: Float64Array.from(S.A.subarray(bi * K, bi * K + K)), y: S.Y[bi] });
    }
    return { bestF, cands: picked.map((q) => q.y), negs: negs.map((s) => S.Y[s]) };
  }

  // One pricing round over the phases. Intermediate rounds skip phases whose best sampled F is above
  // PRUNE_F; the final verification round prices every phase.
  function pricingRound(mu, final, light = false) {
    let added = 0;
    let minRC = Infinity;
    const found = []; // candidates with negative driving force, new or already in the pool
    const scores = [];
    for (let pi = 0; pi < phases.length; pi++) {
      const ph = phases[pi];
      // Light scans skip a phase whose samples stayed above HIGH_F at two scans, until T moved 100 K.
      if (light && ph.hi && ph.hi.n >= 2 && Math.abs(T - ph.hi.T0) < 100) continue;
      const sc = scoreSamples(pi, mu, final && !light ? FINAL_STARTS : 4);
      if (light) {
        if (sc.bestF > HIGH_F) {
          if (!ph.hi || Math.abs(T - ph.hi.T0) >= 100) ph.hi = { T0: T, n: 1 };
          else ph.hi.n++;
        } else ph.hi = null;
      }
      if (!final && sc.bestF > PRUNE_F) continue;
      scores.push({ pi, sc });
    }
    // Light scan: local minimisation only for the phases with the lowest sampled F.
    // Light scan: local minimisation for the phases whose best sample is within LOCAL_F of the plane
    // (at least the LIGHT_PHASES lowest). Sampling alone can miss a phase, so the threshold is loose.
    let localSet = null;
    if (light) {
      const order = scores.slice().sort((a, b) => a.sc.bestF - b.sc.bestF);
      localSet = new Set(order.slice(0, LIGHT_PHASES).map((o) => o.pi));
      for (const o of order) if (o.sc.bestF < LOCAL_F) localSet.add(o.pi);
    }
    for (const { pi, sc } of scores) {
      for (const y of sc.negs) {
        const c = columnOf(pi, y);
        if (!c) continue;
        let rc = c.g;
        for (let j = 0; j < K; j++) rc -= mu[j] * c.a[j];
        if (rc < -DRIVE_TOL) {
          found.push({ pi, y, rc });
          if (addColumn(pi, y, c) >= 0) added++;
        }
      }
      if (localSet && !localSet.has(pi)) continue;
      for (const cand of price(pi, mu, sc.cands)) {
        const c = columnOf(pi, cand.y);
        let rc = c.g;
        for (let j = 0; j < K; j++) rc -= mu[j] * c.a[j];
        if (rc < minRC) minRC = rc;
        if (rc < -DRIVE_TOL) {
          found.push({ pi, y: cand.y, rc });
          if (addColumn(pi, cand.y, c) >= 0) added++;
        }
      }
    }
    return { added, minRC, found };
  }

  // Local minimisation of phase pi from the starts; returns the distinct minima, best first.
  function price(pi, mu, extra = []) {
    const ph = phases[pi];
    const fg = makeObjective(ph, ats[pi], mu);
    const found = [];
    const starts = extra.length ? [...extra, ...startsFor(pi)] : startsFor(pi);
    for (const y0 of starts) {
      const u0 = new Float64Array(ph.ny);
      for (let f = 0; f < ph.ny; f++) u0[f] = Math.log(Math.max(y0[f], 1e-6));
      const r = lbfgs(fg, u0, 60, 1e-3);
      found.push({ F: r.F, y: Float64Array.from(softmaxInto(ph, r.u, new Float64Array(ph.ny))) });
    }
    found.sort((a, b) => a.F - b.F);
    const out = [];
    for (const f of found) {
      const cf = columnOf(pi, f.y);
      if (!cf) continue;
      const dup = out.some((o) => {
        let d = 0;
        for (let k = 0; k < K; k++) d = Math.max(d, Math.abs(o.a[k] - cf.a[k]));
        return d < 1e-6;
      });
      if (!dup) out.push({ y: f.y, a: cf.a });
      if (out.length >= MAX_COLS_PER_PHASE) break;
    }
    return out;
  }

  // Groups: entries of one phase, merged only when the physics says so. Two entries (lever-averaged
  // y over formula units) merge when G at the averaged y, times the atoms involved, is no higher than
  // the linear combination of the two energies plus 0.5 J per mole of atoms. A true miscibility gap
  // has positive excess curvature there and stays split.
  const groupsOf = (list, colArr) => {
    list.sort((a, b) => b.amt - a.amt);
    const groups = list.map(({ k, amt }) => {
      const col = colArr[k];
      return {
        p: col.p,
        amt,
        a: Float64Array.from(col.a, (v) => v * amt),
        g: col.g * amt,
        y: col.y,
      };
    });
    let merged = true;
    while (merged) {
      merged = false;
      outer: for (let i = 0; i < groups.length; i++) {
        for (let j = i + 1; j < groups.length; j++) {
          const gi = groups[i];
          const gj = groups[j];
          if (gi.p !== gj.p) continue;
          const ph = phases[gi.p];
          const Di = ph.natoms(gi.y);
          const Dj = ph.natoms(gj.y);
          if (!(Di > 1e-9) || !(Dj > 1e-9)) continue;
          const Fi = gi.amt / Di;
          const Fj = gj.amt / Dj;
          const ym = new Float64Array(ph.ny);
          for (let f = 0; f < ph.ny; f++) ym[f] = (Fi * gi.y[f] + Fj * gj.y[f]) / (Fi + Fj);
          const Dm = ph.natoms(ym);
          if (!(Dm > 1e-9)) continue;
          const A = gi.amt + gj.amt;
          const gm = ats[gi.p].G(ym) / Dm;
          if (A * gm <= gi.g + gj.g + 0.5 * A) {
            const a = Float64Array.from(gi.a, (v, k) => v + gj.a[k]);
            groups[i] = { p: gi.p, amt: A, a, g: gi.g + gj.g, y: ym };
            groups.splice(j, 1);
            merged = true;
            break outer;
          }
        }
      }
    }
    return groups;
  };
  // ---- Newton stage: fixed phase instances, solved by solveMultiphase (newton.js) ----

  // Exact mass balance for converged instances: LP over the instance compositions (as in column generation).
  function polishInstances(inst) {
    const repCols = [];
    const isB = [];
    for (let k = 0; k < K; k++) {
      const a = new Float64Array(K);
      a[k] = 1;
      repCols.push({ p: -1, y: null, a, g: BIG_COST });
      isB.push(false);
    }
    for (const q of inst) {
      const ph = phases[q.pi];
      const D = ph.natoms(q.y);
      const N = ph.N(q.y, new Float64Array(K));
      repCols.push({ p: q.pi, y: q.y, a: N.map((v) => v / D), g: ats[q.pi].G(q.y) / D });
      isB.push(false);
    }
    const M2 = new Master(K, repCols, isB, z);
    if (!M2.solve()) return null;
    const list = [];
    let art = 0;
    for (let r = 0; r < K; r++) {
      const k = M2.basis[r];
      const amt = Math.max(M2.xB[r], 0);
      if (k < K) art += amt;
      else if (amt > 1e-12) list.push({ k, amt });
    }
    if (art > 1e-9) return null;
    return groupsOf(list, repCols);
  }

  function finishNewton(inst, mu, gap) {
    const groups = polishInstances(inst);
    if (!groups) return null;
    return finishResultNewton(groups, mu, gap);
  }
  function finishResultNewton(groups, mu, gap) {
    return finishResult(groups, true, true, mu, gap, { method: 'newton', stop: 'converged', rounds: 0, fallback: false });
  }
  // Newton from phase instances, then a global scan. Every phase found with negative driving force
  // is added as an instance and Newton repeats (at most NEWTON_REPEATS times, and each phase is added
  // at most READD_MAX times, so a two-phase region cannot cycle). Returns the result, or null if Newton
  // failed (the caller falls back to column generation).
  const addCount = new Int32Array(phases.length);
  function newtonAttempt(init) {
    let inst = init;
    for (let outer = 0; outer < NEWTON_REPEATS; outer++) {
      const r = solveMultiphase({ T, K, nAt, phases, instances: inst });
      STATS.newtonIters += r.iters;
      if (!r.ok) {
        STATS.lastFail = { reason: r.reason, iters: r.iters, last: r.history.slice(-2), P: inst.length };
        return null;
      }
      inst = r.inst;
      const pr = pricingRound(r.mu, true, true);
      if (pr.minRC >= -DRIVE_TOL) return finishNewton(inst, r.mu, pr.minRC);
      let pushed = 0;
      pr.found.sort((a, b) => a.rc - b.rc);
      const seenPhase = new Set();
      for (const c of pr.found) {
        // One candidate per phase per scan (the best one): near-identical candidates of one phase
        // only make the phase rows ill-conditioned.
        if (addCount[c.pi] >= READD_MAX || seenPhase.has(c.pi)) continue;
        seenPhase.add(c.pi);
        addCount[c.pi]++;
        const D = phases[c.pi].natoms(c.y);
        inst.push({ pi: c.pi, y: Float64Array.from(c.y), L: (1e-6 * ntot) / D, fresh: true });
        pushed++;
        if (pushed >= 2) break;
      }
      if (pushed === 0) {
        STATS.lastFail = { reason: 'scan found no new phase', phases: inst.map((q) => q.pi) };
        return null;
      }
    }
    return null;
  }

  // Initial instances of the warm start.
  if (sameEls) {
    const init = [];
    for (const wp of warmIn.phases) {
      const pi = phases.findIndex((p) => p.name === wp.name);
      if (pi < 0 || !wp.y || wp.y.length !== phases[pi].ny || !(wp.moles > 0)) continue;
      const y = Float64Array.from(wp.y);
      const D = phases[pi].natoms(y);
      if (!(D > 1e-9)) continue;
      init.push({ pi, y, L: wp.moles / D });
    }
    if (init.length) {
      const nr = newtonAttempt(init);
      if (nr) {
        STATS.newton++;
        return nr;
      }
    }
    STATS.fallback++;
  }

  // Cold start, or warm start that failed: column generation, stopped early, then Newton from its
  // basis. Full column generation only if that fails.
  initialColumns();
  seedWarm();
  // Phase instances from the current master basis (positive phase columns).
  function instancesFromBasis() {
    const list = [];
    for (let r = 0; r < K; r++) {
      const k = master.basis[r];
      const amt = Math.max(master.xB[r], 0);
      if (k < K || !(amt > 1e-10)) continue;
      list.push({ k, amt });
    }
    // Same merge test as the final result: one phase split into two near-identical columns is one phase.
    const out = [];
    for (const gr of groupsOf(list, cols)) {
      const D = phases[gr.p].natoms(gr.y);
      if (!(D > 1e-9)) continue;
      out.push({ pi: gr.p, y: Float64Array.from(gr.y), L: gr.amt / D });
    }
    return out;
  }
  // Moles of artificial (element) columns still in the master basis: the start is feasible when zero.
  function artificialAmount() {
    let a = 0;
    for (let r = 0; r < K; r++) if (master.basis[r] < K) a += Math.max(master.xB[r], 0);
    return a;
  }
  // Column generation rounds. early: return 'early' once the phase set is roughly right
  // (best driving force above EARLY_F, or EARLY_ROUNDS rounds).
  const cg = { round: 0, converged: false, gap: Infinity, stop: 'round limit' };
  function runCG(limit, early) {
    for (; cg.round < limit; cg.round++) {
      if (!master.solve()) {
        cg.stop = 'master LP: ' + master.failed;
        return 'stop';
      }
      const mu = master.duals();
      const r1 = pricingRound(mu, false);
      cg.gap = r1.minRC;
      if (r1.minRC < -DRIVE_TOL) {
        if (r1.added === 0) {
          cg.stop = 'improving column is a duplicate';
          return 'stop';
        }
        if (early && (cg.round + 1 >= EARLY_ROUNDS || r1.minRC > -EARLY_F) && artificialAmount() < 1e-8 * ntot) {
          cg.round++;
          return 'early';
        }
        continue;
      }
      // Pruned pricing has converged: verify over every phase before declaring success.
      const r2 = pricingRound(mu, true);
      cg.gap = Math.min(r1.minRC, r2.minRC);
      if (r2.minRC >= -DRIVE_TOL) {
        cg.converged = true;
        cg.stop = 'converged';
        return 'done';
      }
      if (r2.added === 0) {
        cg.stop = 'improving column is a duplicate';
        return 'stop';
      }
    }
    return 'stop';
  }

  if (runCG(MAX_ROUNDS, true) === 'early') {
    const nr = newtonAttempt(instancesFromBasis());
    if (nr) {
      STATS.newton++;
      return nr;
    }
    STATS.fallback++;
    runCG(MAX_ROUNDS, false);
  }
  // Column generation stopped without converging: Newton from its final basis, if that is feasible.
  if (!cg.converged && artificialAmount() < 1e-8 * ntot) {
    const nr = newtonAttempt(instancesFromBasis());
    if (nr) {
      STATS.newton++;
      return nr;
    }
  }
  STATS.cg++;
  const converged = cg.converged;
  const gap = cg.gap;
  const stop = cg.stop;
  const round = cg.round;
  const lpFinal = master.solve();
  const mu = master.duals();
  let artificial = 0;
  for (let r = 0; r < K; r++) if (master.basis[r] < K) artificial += Math.max(master.xB[r], 0);
  const feasible = artificial < 1e-8;
  const ok = converged && feasible && lpFinal;

  // Collect basic phase columns and merge columns of one phase with the same composition.
  const basics = [];
  for (let r = 0; r < K; r++) {
    const k = master.basis[r];
    const amt = Math.max(master.xB[r], 0);
    if (k >= K && amt > 1e-10) basics.push({ k, amt });
  }
  const groups0 = groupsOf(basics, cols);

  // Polish: re-solve the master LP on the merged representative columns. This drops tiny amounts
  // and keeps the mass balance exact, because each group carries its weighted-average composition.
  const repCols = [];
  const repIsBasic = [];
  for (let k = 0; k < K; k++) {
    repCols.push({ p: -1, y: null, a: cols[k].a, g: BIG_COST });
    repIsBasic.push(false);
  }
  for (const gr of groups0) {
    repCols.push({ p: gr.p, y: gr.y, a: Float64Array.from(gr.a, (v) => v / gr.amt), g: gr.g / gr.amt });
    repIsBasic.push(false);
  }
  const polish = new Master(K, repCols, repIsBasic, z);
  const polishOk = polish.solve();
  const polished = [];
  let artPolish = 0;
  for (let r = 0; r < K; r++) {
    const k = polish.basis[r];
    const amt = Math.max(polish.xB[r], 0);
    if (k < K) artPolish += amt;
    else if (amt > 1e-10) polished.push({ k, amt });
  }
  const groups = groupsOf(polished, repCols);
  const feasibleFinal = feasible && artPolish < 1e-8;
  const okFinal = ok && feasibleFinal && polishOk;

  return finishResult(groups, okFinal, feasibleFinal, mu, gap, { method: 'cg', stop, rounds: round, fallback: sameEls });

  function finishResult(groups, ok, feasible, mu, gap, meta) {
  const total = groups.reduce((s, g) => s + g.amt, 0);
  const mass = {};
  for (const e of els) mass[e] = db.elements?.[e]?.mass ?? NaN;
  const phasesOut = groups.map((gr) => {
    const frac = gr.amt / total;
    const a = gr.a;
    const x = {};
    const w = {};
    let mtot = 0;
    for (let k = 0; k < K; k++) {
      const comp = a[k] / gr.amt;
      x[els[k]] = comp;
      mtot += comp * mass[els[k]];
    }
    for (let k = 0; k < K; k++) w[els[k]] = ((a[k] / gr.amt) * mass[els[k]]) / mtot;
    const moles = frac * ntot;
    return {
      name: phases[gr.p].name,
      label: phases[gr.p].label,
      moles,
      frac,
      G: moles * (gr.g / gr.amt),
      x,
      w,
      y: Array.from(gr.y),
    };
  });

  // Enthalpy: H = G - T dG/dT at fixed y (central difference over 1 K).
  let G = 0;
  let dGdT = 0;
  for (const p of phasesOut) {
    G += p.G;
    const ph = phases[phases.findIndex((q) => q.name === p.name)];
    const yy = Float64Array.from(p.y);
    const Dn = ph.natoms(yy);
    const gp = ph.at(T + 0.5).G(yy);
    const gm = ph.at(T - 0.5).G(yy);
    dGdT += p.moles * ((gp - gm) / Dn);
  }
  const H = G - T * dGdT;

  const muObj = {};
  for (let k = 0; k < K; k++) muObj[els[k]] = mu[k];
  const warmOut = { els, phases: phasesOut.map((p) => ({ name: p.name, y: p.y, moles: p.moles })) };
  return {
    T,
    G,
    H,
    mu: muObj,
    phases: phasesOut,
    ok,
    gap, // most negative driving force (J per mole of atoms)
    feasible,
    ...meta,
    els,
    warm: warmOut,
  };
  }
}
