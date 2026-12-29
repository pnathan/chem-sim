// Equilibrium path of one charge over temperature (see docs/ONE_LAB.md, section 4).
//
// Stage 1: a coarse grid (100 K) from T0 up to the melt. The grid stops 200 K above the first fully liquid point, once two
//          points in a row are fully liquid. The first usable path (partial, not yet refined) is reported as soon as the melt
//          is reached.
// Stage 2: refinement. An interval whose phase set changes is bisected to 1 K; an interval wider than 12.5 K whose midpoint
//          H departs from the chord by more than 0.5 % of its rise is split. Solidus and liquidus are refined first; then
//          a second partial path (refined: true) is reported.
// Stage 3: the finished path (partial: false) is returned.
//
// H is the enthalpy of the whole charge (J), strictly increasing in T. Each point keeps its phases ({name,label,frac,x,w}).
// The module is plain ES: it runs in the worker, in the page (pathAt) and in node (tests).

const FULL = 1e-4;             // a liquid or solid fraction below this counts as absent
const SIG_MIN = 1e-5;          // phases below this fraction are not part of the phase set
const GRID_K = 100;            // stage 1 step (opts.dT overrides)
const ABOVE_LIQUIDUS_K = 200;  // stage 1 runs this far above the first fully liquid point
const TCAP = 4000;
const BRACKET_K = 1;           // a phase change is located to this width
const CHORD_K = 12.5;          // the widest interval left without a midpoint probe
const CHORD_TOL = 0.005;       // midpoint H deviation from the chord, relative to the interval's rise
const YIELD_MS = 15;           // do not yield more often than this (setTimeout would be clamped to 4 ms)
const IN_NODE = typeof process !== 'undefined' && !!process.versions?.node;

// ---------- yielding -----------------------------------------------------------------------------------------------
// A MessageChannel message runs as a macrotask without the 4 ms clamp of setTimeout. In node (tests) setImmediate is used,
// because an unreferenced port could let the process exit with a yield still pending.
const waiters = [];
let channel = null;
function yieldNow() {
  if (IN_NODE || typeof MessageChannel === 'undefined') return new Promise((r) => setImmediate(r));
  return new Promise((resolve) => {
    if (!channel) {
      channel = new MessageChannel();
      channel.port1.onmessage = () => waiters.shift()?.();
    }
    waiters.push(resolve);
    channel.port2.postMessage(null);
  });
}

// ---------- small helpers ------------------------------------------------------------------------------------------
const isLiquidName = (name) => name.startsWith('LIQUID');
const liquidFrac = (r) => r.phases.reduce((s, p) => s + (isLiquidName(p.name) ? p.frac : 0), 0);
const solidFrac = (r) => r.phases.reduce((s, p) => s + (isLiquidName(p.name) ? 0 : p.frac), 0);
const phaseSig = (r) => sigOfList(r.phases);
const sigOfList = (list) => {
  const keys = phaseKeys(list);
  return list.map((p, i) => (p.frac > SIG_MIN ? keys[i] : null)).filter(Boolean).sort().join('|');
};
const isFull = (e) => solidFrac(e.r) < FULL;

// Identity of a phase: its name and its richest element (by wt, or by x when there is no wt). Two phases with the same
// structure (two FCC_A1 copies, a copper-rich fcc and an iron-rich fcc) are different phases: the name alone is not an
// identity. Shared with src/lab/quenchCharge.js (PathCurve) and src/lab/phaseStyle.js.
export function richestOf(p) {
  const comp = p?.w && Object.keys(p.w).length ? p.w : (p?.x ?? {});
  let top = '', best = -Infinity;
  for (const [el, v] of Object.entries(comp)) if (v > best) { best = v; top = el; }
  return top;
}
// One key per entry of a list: name|richest element, with #2, #3 for a repeat of the same identity within one list.
export function phaseKeys(list) {
  const seen = new Map();
  return (list ?? []).map((p) => {
    const base = `${p.name}|${richestOf(p)}`;
    const k = seen.get(base) ?? 0;
    seen.set(base, k + 1);
    return k ? `${base}#${k + 1}` : base;
  });
}

function copyPhases(list) {
  return list.map((p) => ({ name: p.name, label: p.label, frac: p.frac, x: { ...p.x }, w: { ...p.w } }));
}

// Normalised key of a request: composition rounded to 1e-6 mole fraction, plus the suspended phases.
export function pathKey(n, suspend = []) {
  const tot = Object.values(n).reduce((a, b) => a + b, 0) || 1;
  const comp = Object.keys(n).sort().filter((el) => n[el] > 0).map((el) => `${el}:${Math.round((n[el] / tot) * 1e6)}`);
  return `${comp.join(',')}|${[...suspend].sort().join(',')}`;
}

// ---------- the path -----------------------------------------------------------------------------------------------
// The charge enthalpy must rise with T (its heat capacity is positive). Solver points are used as they are; a tie
// (equal H at neighbouring points, e.g. a phase change with no latent heat) is nudged up by 1e-6 relative.
// pts: solved points sorted by T; each { T, r, ok }.
function buildPath(pts0, n, { T0, partial, refined, complete, failedT }) {
  const pts = pts0.slice();
  const T = pts.map((e) => e.T);
  const H = pts.map((e) => e.r.H);
  for (let i = 1; i < H.length; i++) {
    if (!(H[i] > H[i - 1])) H[i] = H[i - 1] + 1e-6 * Math.max(1, Math.abs(H[i - 1]));
  }
  const iSol = pts.findIndex((e) => liquidFrac(e.r) > FULL);
  const iLiq = pts.findIndex((e) => solidFrac(e.r) < FULL);
  return {
    T,
    H,
    phases: pts.map((e) => copyPhases(e.r.phases)),
    ok: pts.map((e) => !!e.ok),
    failedT: failedT.slice(),
    // the upper end of the bracket: within the bracket width of the true temperature
    solidus: iSol >= 0 ? pts[iSol].T : null,
    liquidus: iLiq >= 0 ? pts[iLiq].T : null,
    n: { ...n },
    T0,
    Tmax: T.length ? T[T.length - 1] : T0,
    partial,
    refined,
    complete,
  };
}

const lerpObj = (a = {}, b = {}, t) => {
  const out = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) out[k] = (a[k] ?? 0) + t * ((b[k] ?? 0) - (a[k] ?? 0));
  return out;
};

// Enthalpy and phases at temperature TK, from a path (any object with T, H, phases). H is linear between points, and
// the fractions and compositions are linear between two points with the same phase set; otherwise the nearer point's
// phases are used (the bracket of a phase change is 1 K, so the jump is small).
export function pathAt(path, TK) {
  const { T, H, phases: P } = path;
  const m = T.length;
  let i;
  if (TK <= T[0]) i = 0;
  else if (TK >= T[m - 1]) i = m - 2;
  else {
    let lo = 0, hi = m - 1;
    while (hi - lo > 1) { const k = (lo + hi) >> 1; if (T[k] <= TK) lo = k; else hi = k; }
    i = lo;
  }
  const t = (TK - T[i]) / (T[i + 1] - T[i]);
  const Hk = H[i] + t * (H[i + 1] - H[i]);
  const a = P[i], b = P[i + 1];
  if (sigOfList(a) === sigOfList(b)) {
    // phases are matched by identity (name and richest element), so two phases of one name stay two phases
    const ka = phaseKeys(a), kb = phaseKeys(b);
    const byA = new Map(a.map((q, j) => [ka[j], q])), byB = new Map(b.map((q, j) => [kb[j], q]));
    const out = [];
    for (const key of new Set([...byA.keys(), ...byB.keys()])) {
      const qa = byA.get(key), qb = byB.get(key);
      const frac = (qa?.frac ?? 0) + t * ((qb?.frac ?? 0) - (qa?.frac ?? 0));
      if (frac <= 1e-12) continue;
      const ref = qa ?? qb;
      out.push({ name: ref.name, label: ref.label, frac, x: lerpObj(qa?.x, qb?.x, t), w: lerpObj(qa?.w, qb?.w, t) });
    }
    return { T: TK, H: Hk, phases: out };
  }
  return { T: TK, H: Hk, phases: copyPhases(t <= 0.5 ? a : b) };
}

// ---------- computePath --------------------------------------------------------------------------------------------
// computePath(solver, n, { T0, dT, T1, suspend, isStale, onPartial, onProgress, budgetMs })
//   onPartial(path)  partial paths: first at the melt (refined: false), then after solidus and liquidus (refined: true)
//   isStale()        checked at each yield; true resolves the call to null (superseded)
//   budgetMs         when exceeded, the points so far are returned with complete: false
// Resolves to the finished path (partial: false, complete: true), or null if superseded.
export async function computePath(solver, n, opts = {}) {
  const T0 = opts.T0 ?? 298.15;
  const stepK = opts.dT ?? GRID_K;
  const T1 = opts.T1 ?? null;
  const suspend = opts.suspend;
  const isStale = opts.isStale ?? (() => false);
  const onPartial = opts.onPartial ?? (() => {});
  const onProgress = opts.onProgress ?? (() => {});
  const budgetMs = opts.budgetMs ?? 20000;
  const t0 = performance.now();
  let lastYield = -Infinity;
  const failedT = [];
  const pts = [];
  const byT = new Map();

  const overBudget = () => performance.now() - t0 > budgetMs;
  // Yields at most every YIELD_MS; true when the request has been superseded.
  async function checkpoint() {
    if (performance.now() - lastYield < YIELD_MS) return false;
    await yieldNow();
    lastYield = performance.now();
    return isStale();
  }
  const finish = (partial, complete, refined) => buildPath(pts, n, { T0, partial, refined, complete, failedT });

  // solved neighbours of T (T is not yet in pts): nearest first
  function neighbours(T) {
    let lo = 0, hi = pts.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (pts[m].T < T) lo = m + 1; else hi = m; }
    const c = [pts[lo - 1], pts[lo]].filter(Boolean);
    return c.sort((a, b) => Math.abs(a.T - T) - Math.abs(b.T - T));
  }
  function insert(e) {
    let lo = 0, hi = pts.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (pts[m].T < e.T) lo = m + 1; else hi = m; }
    pts.splice(lo, 0, e);
    byT.set(e.T, e);
  }
  // Solves at T, warm-started from the nearest solved point; a failure is retried once from the other neighbour.
  function solveAt(T) {
    const nb = neighbours(T);
    let r = solver.equilibrate({ T, n, suspend, warm: nb[0]?.r ?? null });
    if (!r.ok && nb[1]) {
      const r2 = solver.equilibrate({ T, n, suspend, warm: nb[1].r });
      if (r2.ok) r = r2;
    }
    const e = { T, r, ok: !!r.ok };
    if (!e.ok) failedT.push(T);
    insert(e);
    return e;
  }

  // ---- stage 1: coarse grid to the melt ----
  const e0 = solveAt(T0);
  let firstFull = isFull(e0) ? T0 : null;
  let fullRun = isFull(e0) ? 1 : 0;
  let meltSent = false;
  let T = T0;
  while (T < TCAP) {
    if (T1 !== null) { if (T >= T1 - 1e-9) break; }
    else if (firstFull !== null && fullRun >= 2 && T >= firstFull + ABOVE_LIQUIDUS_K) break;
    if (overBudget()) return finish(false, false, false);
    if (await checkpoint()) return null;
    const Tn = Math.min(T + stepK, T1 ?? TCAP);
    const e = solveAt(Tn);
    T = Tn;
    fullRun = isFull(e) ? fullRun + 1 : 0;
    if (firstFull === null && isFull(e)) firstFull = Tn;
    if (!meltSent && firstFull !== null && pts.length >= 2) {
      meltSent = true;
      onPartial(finish(true, false, false));
    }
    onProgress(0.5 * Math.min(1, pts.length / 20));
  }

  // ---- stage 2: refinement ----
  // A queue item is an interval [a, b] of solved temperatures: prio 0 = a solidus or liquidus crossing, 1 = another phase
  // change, 2 = a probe of an interval wider than CHORD_K.
  const queue = [];
  const classify = (a, b) => {
    const ra = byT.get(a).r, rb = byT.get(b).r;
    const w = b - a;
    const liqCross = (liquidFrac(ra) > FULL) !== (liquidFrac(rb) > FULL) || (solidFrac(ra) < FULL) !== (solidFrac(rb) < FULL);
    if (w > BRACKET_K && liqCross) return { prio: 0, kind: 'bisect' };
    if (w > BRACKET_K && phaseSig(ra) !== phaseSig(rb)) return { prio: 1, kind: 'bisect' };
    if (w > CHORD_K) return { prio: 2, kind: 'probe' };
    return null;
  };
  const enqueue = (a, b, probeOk) => {
    const c = classify(a, b);
    if (!c || (c.kind === 'probe' && !probeOk)) return;
    queue.push({ a, b, ...c });
  };
  for (let i = 1; i < pts.length; i++) enqueue(pts[i - 1].T, pts[i].T, true);

  let refinedSent = false;
  let done = 0;
  while (queue.length) {
    if (overBudget()) return finish(false, false, false);
    if (await checkpoint()) return null;
    let best = 0;
    for (let i = 1; i < queue.length; i++) if (queue[i].prio < queue[best].prio) best = i;
    const it = queue.splice(best, 1)[0];
    if (!refinedSent && it.prio > 0) {
      // every solidus and liquidus crossing is bracketed to 1 K
      refinedSent = true;
      onPartial(finish(true, false, true));
    }
    const m = 0.5 * (it.a + it.b);
    const e = solveAt(m);
    if (it.kind === 'probe') {
      const Ha = byT.get(it.a).r.H, Hb = byT.get(it.b).r.H;
      const nonlinear = Math.abs(e.r.H - 0.5 * (Ha + Hb)) > CHORD_TOL * Math.abs(Hb - Ha);
      enqueue(it.a, m, nonlinear);
      enqueue(m, it.b, nonlinear);
    } else {
      enqueue(it.a, m, true);
      enqueue(m, it.b, true);
    }
    done++;
    onProgress(0.5 + 0.5 * done / (done + queue.length));
  }

  onProgress(1);
  return finish(false, true, true);
}
