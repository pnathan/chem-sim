// Newton solver for multicomponent, multiphase equilibrium at fixed T and fixed element amounts.
// See docs/ONE_LAB.md, section 3. Energies are divided by RT inside the solver (dimensionless); mu is
// returned in J per mole of atoms.
//
// Unknowns: mu (K, absolute, per RT) and dL (P, increments of formula-unit amounts) and, per phase,
// the site-fraction step. Per phase p, with g the full gradient of G per formula unit and H its Hessian:
//   stationarity in y:  H dy + A^T w = -(g - B^T mu)          (A: sublattice sums, B: N = B y)
//   phase row:          N_p . mu = G_p                          (exact stationarity in L_p)
//   mass row, element i: sum_p dL_p N_pi + sum_p L_p (B dy_p)_i = n_i - sum_p L_p N_pi
// The y-step is solved in log space: dy = Y z, which gives M z + (AY)^T w = Y(-g + B^T mu) with
// M = Y H Y = diag(RT a y) + Y H_ex Y. Then z = c + C mu, and the global system is linear in (mu, dL).
// The excess Hessian is a central difference of the excess gradient; an inexact Hessian only changes the
// convergence rate, not the fixed point, because g, G and the residuals are exact.

const H_STEP = 1e-5; // absolute finite-difference step on each constituent (no renormalisation)
const YFLOOR = 1e-300; // lower bound for log arguments
const MFLOOR = 1e-14; // added to the diagonal of M (scaled units) for tiny site fractions
const CLIP_LO = -3;
const CLIP_HI = 1.5;
const Z_DAMP = 1.5;
const Y_START_FLOOR = 1e-8; // starting floor for site fractions of new instances
const TAUS = [0, 1, 4, 16, 64, 256, 1024];

// Dense LU with partial pivoting (flat row-major n*n). Returns null if singular.
export function luFactor(M, n) {
  const A = Float64Array.from(M);
  const piv = new Int32Array(n);
  // Singular when a pivot is tiny relative to the largest diagonal entry of the input.
  let scale = 0;
  for (let k = 0; k < n; k++) scale = Math.max(scale, Math.abs(A[k * n + k]));
  const tiny = 1e-13 * scale;
  for (let k = 0; k < n; k++) {
    let p = k;
    let best = Math.abs(A[k * n + k]);
    for (let r = k + 1; r < n; r++) {
      const v = Math.abs(A[r * n + k]);
      if (v > best) {
        best = v;
        p = r;
      }
    }
    if (!(best > tiny) || !Number.isFinite(best)) return null;
    piv[k] = p;
    if (p !== k) for (let j = 0; j < n; j++) [A[k * n + j], A[p * n + j]] = [A[p * n + j], A[k * n + j]];
    const akk = A[k * n + k];
    for (let r = k + 1; r < n; r++) {
      const f = A[r * n + k] / akk;
      A[r * n + k] = f;
      if (f !== 0) for (let j = k + 1; j < n; j++) A[r * n + j] -= f * A[k * n + j];
    }
  }
  return { A, piv, n };
}

export function luSolve(F, b) {
  const { A, piv, n } = F;
  const x = Float64Array.from(b);
  for (let k = 0; k < n; k++) {
    const p = piv[k];
    if (p !== k) [x[k], x[p]] = [x[p], x[k]];
  }
  for (let i = 0; i < n; i++) {
    let s = x[i];
    for (let j = 0; j < i; j++) s -= A[i * n + j] * x[j];
    x[i] = s;
  }
  for (let i = n - 1; i >= 0; i--) {
    let s = x[i];
    for (let j = i + 1; j < n; j++) s -= A[i * n + j] * x[j];
    x[i] = s / A[i * n + i];
  }
  return x;
}

// True if the symmetric matrix M (n*n) admits a Cholesky factorisation with positive pivots.
function isPositiveDefinite(M, n) {
  const L = new Float64Array(n * n);
  for (let j = 0; j < n; j++) {
    let d = M[j * n + j];
    for (let k = 0; k < j; k++) d -= L[j * n + k] * L[j * n + k];
    if (!(d > 0) || !Number.isFinite(d)) return false;
    const ljj = Math.sqrt(d);
    L[j * n + j] = ljj;
    for (let i = j + 1; i < n; i++) {
      let s = M[i * n + j];
      for (let k = 0; k < j; k++) s -= L[i * n + k] * L[j * n + k];
      L[i * n + j] = s / ljj;
    }
  }
  return true;
}

// Phase data at (T, y), all in RT units except the amounts.
// Returns { G, D, N, g, Hex } with G per formula unit (RT units), D atoms per formula unit, N per
// formula unit (length K), g full gradient (RT units), Hex excess Hessian (RT units, ny*ny).
function evalPhase(ph, at, y, RT, work) {
  const ny = ph.ny;
  const gx = work.gx;
  const Gex = at.dGex(y, gx);
  let Gid = 0;
  for (const sub of ph.subs) {
    const end = sub.off + sub.n;
    for (let f = sub.off; f < end; f++) {
      const yy = y[f] > YFLOOR ? y[f] : YFLOOR;
      Gid += sub.site * yy * Math.log(yy);
    }
  }
  Gid *= RT;
  const g = new Float64Array(ny);
  for (const sub of ph.subs) {
    const end = sub.off + sub.n;
    for (let f = sub.off; f < end; f++) {
      const yy = y[f] > YFLOOR ? y[f] : YFLOOR;
      g[f] = gx[f] / RT + sub.site * (Math.log(yy) + 1);
    }
  }
  // Excess Hessian by central differences of the excess gradient, one constituent at a time.
  const Hex = new Float64Array(ny * ny);
  const yp = work.yp;
  const ym = work.ym;
  yp.set(y);
  ym.set(y);
  for (let f = 0; f < ny; f++) {
    yp[f] = y[f] + H_STEP;
    ym[f] = y[f] - H_STEP;
    at.dGex(yp, work.gp);
    at.dGex(ym, work.gm);
    for (let j = 0; j < ny; j++) Hex[f * ny + j] = (work.gp[j] - work.gm[j]) / (2 * H_STEP * RT);
    yp[f] = y[f];
    ym[f] = y[f];
  }
  for (let f = 0; f < ny; f++) {
    for (let j = f + 1; j < ny; j++) {
      const v = 0.5 * (Hex[f * ny + j] + Hex[j * ny + f]);
      Hex[f * ny + j] = v;
      Hex[j * ny + f] = v;
    }
  }
  const N = ph.N(y, new Float64Array(work.K));
  const D = ph.natoms(y);
  return { G: (Gid + Gex) / RT, D, N, g, Hex };
}

// Bordered solve for one phase: returns c (ny) and C (ny*K) with z = c + C mu, where dy = Y z.
function borderedSolve(ph, y, g, Hex, K) {
  const ny = ph.ny;
  const S = ph.subs.length;
  const m = ny + S;
  const M = new Float64Array(ny * ny);
  const wdiag = new Float64Array(ny);
  for (let f = 0; f < ny; f++) wdiag[f] = ph.flatSite[f] * y[f];
  for (let f = 0; f < ny; f++) {
    for (let j = 0; j < ny; j++) M[f * ny + j] = y[f] * y[j] * Hex[f * ny + j];
    M[f * ny + f] += wdiag[f] + MFLOOR;
  }
  // Positive definiteness is needed only on the null space of the sublattice sums (AY z = 0). A basis
  // of that space: for each sublattice, v = y_f0 e_f - y_f e_f0 for the other constituents f.
  const V = [];
  for (const sub of ph.subs) {
    const f0 = sub.off;
    for (let f = sub.off + 1; f < sub.off + sub.n; f++) {
      const v = new Float64Array(ny);
      v[f] = y[f0];
      v[f0] = -y[f];
      V.push(v);
    }
  }
  const nv = V.length;
  const reduce = (A) => {
    const R = new Float64Array(nv * nv);
    const Av = new Float64Array(ny);
    for (let b = 0; b < nv; b++) {
      for (let f = 0; f < ny; f++) {
        let s = 0;
        for (let j = 0; j < ny; j++) s += A[f * ny + j] * V[b][j];
        Av[f] = s;
      }
      for (let a = 0; a < nv; a++) {
        let s = 0;
        for (let f = 0; f < ny; f++) s += V[a][f] * Av[f];
        R[a * nv + b] = s;
      }
    }
    return R;
  };
  const Mred = reduce(M);
  const Dred = new Float64Array(ny * ny);
  for (let f = 0; f < ny; f++) Dred[f * ny + f] = wdiag[f];
  const Dr = reduce(Dred);
  let tau = 0;
  for (const t of TAUS) {
    tau = t;
    const Rt = Float64Array.from(Mred);
    for (let k = 0; k < nv * nv; k++) Rt[k] += t * Dr[k];
    if (isPositiveDefinite(Rt, nv)) break;
  }
  const Mt = Float64Array.from(M);
  for (let f = 0; f < ny; f++) Mt[f * ny + f] += tau * wdiag[f];
  // Symmetric diagonal scaling (rows and columns of the constituent block by 1/sqrt(diagonal)): the
  // diagonal of M is ~y for trace constituents, and unscaled pivoting loses their steps to round-off.
  const sc = new Float64Array(ny);
  for (let f = 0; f < ny; f++) sc[f] = 1 / Math.sqrt(Math.abs(Mt[f * ny + f]) + wdiag[f] + MFLOOR);
  const B = new Float64Array(m * m);
  for (let f = 0; f < ny; f++) for (let j = 0; j < ny; j++) B[f * m + j] = sc[f] * Mt[f * ny + j] * sc[j];
  for (let s = 0; s < S; s++) {
    const sub = ph.subs[s];
    for (let f = sub.off; f < sub.off + sub.n; f++) {
      B[f * m + ny + s] = sc[f] * y[f];
      B[(ny + s) * m + f] = sc[f] * y[f];
    }
  }
  const F = luFactor(B, m);
  if (!F) return null;
  const rhs = new Float64Array(m);
  for (let f = 0; f < ny; f++) rhs[f] = -sc[f] * y[f] * g[f];
  const xc = luSolve(F, rhs);
  const c = new Float64Array(ny);
  for (let f = 0; f < ny; f++) c[f] = sc[f] * xc[f];
  const C = new Float64Array(ny * K);
  for (let j = 0; j < K; j++) {
    const r = new Float64Array(m);
    for (let f = 0; f < ny; f++) if (ph.flatEl[f] === j) r[f] = sc[f] * y[f] * ph.flatSite[f];
    const xj = luSolve(F, r);
    for (let f = 0; f < ny; f++) C[f * K + j] = sc[f] * xj[f];
  }
  return { c, C };
}

function renormalise(ph, y) {
  for (const sub of ph.subs) {
    let tot = 0;
    for (let f = sub.off; f < sub.off + sub.n; f++) tot += y[f];
    for (let f = sub.off; f < sub.off + sub.n; f++) y[f] /= tot;
  }
}

// Solves the global linear system for mu (K, RT units) and dLhat (P, in units of total moles).
function globalSolve(data, insts, K, nHat, ntot) {
  const P = insts.length;
  const Q = K + P;
  const M = new Float64Array(Q * Q);
  const rhs = new Float64Array(Q);
  for (let p = 0; p < P; p++) {
    const d = data[p];
    for (let i = 0; i < K; i++) M[p * Q + i] = d.N[i] / d.D;
    rhs[p] = d.G / d.D;
  }
  for (let i = 0; i < K; i++) {
    const row = P + i;
    let r = nHat[i];
    for (let p = 0; p < P; p++) {
      const d = data[p];
      const ph = insts[p].ph;
      const Lh = insts[p].L / ntot;
      M[row * Q + K + p] = d.N[i];
      r -= Lh * d.N[i];
      for (let f = 0; f < ph.ny; f++) {
        if (ph.flatEl[f] !== i) continue;
        const w = Lh * ph.flatSite[f] * insts[p].y[f];
        r -= w * d.c[f];
        for (let j = 0; j < K; j++) M[row * Q + j] += w * d.C[f * K + j];
      }
    }
    rhs[row] = r;
  }
  const F = luFactor(M, Q);
  if (!F) return null;
  const x = luSolve(F, rhs);
  return { mu: x.slice(0, K), dLh: x.slice(K, Q) };
}

// Newton solve for fixed phase instances.
//
// opts: { T, K, nAt (K moles), phases (makePhase objects for the element set, indexed by pi),
//         instances: [{ pi, y, L }] (L in moles of formula units), maxIt = 60, trace = null }
// Returns { ok, reason, iters, mu (K, J/mol), inst: [{ pi, L, y }], history: [{ it, maxZ, massRes, phRes, P }] }.
// ok means converged; the caller still has to verify the result by a global scan.
export function solveMultiphase(opts) {
  const { T, K, nAt, phases } = opts;
  const maxIt = opts.maxIt ?? 60;
  const RT = 8.314462618 * T;
  let ntot = 0;
  for (let i = 0; i < K; i++) ntot += nAt[i];
  const nHat = Float64Array.from(nAt, (v) => v / ntot);
  const ats = phases.map((ph) => (ph ? ph.at(T) : null));
  const work = {
    K,
    gx: null,
    yp: null,
    ym: null,
    gp: null,
    gm: null,
  };
  const history = [];
  let insts = [];
  // Instances of one phase with the same composition are one instance (their phase rows coincide).
  const merged = [];
  for (const q of opts.instances) {
    const ph = phases[q.pi];
    if (!ph || !(q.L > 0)) continue;
    const same = merged.find(
      (m) => m.pi === q.pi && m.y.every((v, f) => Math.abs(v - q.y[f]) < 1e-6),
    );
    if (same) same.L += q.L;
    else merged.push({ pi: q.pi, y: q.y, L: q.L, fresh: q.fresh });
  }
  for (const q of merged) {
    const ph = phases[q.pi];
    // Constituents at exactly zero (endmembers in a column basis) start at a small floor: the log-space
    // step cannot leave an exact zero, and a zero would be accepted as converged.
    const y = Float64Array.from(q.y, (v) => Math.max(v, Y_START_FLOOR));
    renormalise(ph, y);
    insts.push({ pi: q.pi, ph, y, L: q.L, neg: 0, fresh: !!q.fresh });
  }
  // Drops the instance with the smallest amount. A fresh instance (just found by a global scan) is
  // dropped only when no other instance is left to drop, so that it gets a chance to grow.
  const dropSmallest = () => {
    let k = -1;
    let best = Infinity;
    let kOld = -1;
    let bestOld = Infinity;
    insts.forEach((q, p) => {
      const v = q.L * q.ph.natoms(q.y);
      if (v < best) {
        best = v;
        k = p;
      }
      if (!q.fresh && v < bestOld) {
        bestOld = v;
        kOld = p;
      }
    });
    const drop = kOld >= 0 ? kOld : k;
    if (drop >= 0) insts.splice(drop, 1);
  };
  let reason = 'iteration limit';
  let iters = 0;
  let mu = null;
  for (let it = 0; it < maxIt; it++) {
    iters = it + 1;
    insts = insts.filter((q) => q.L > 0 && q.L * q.ph.natoms(q.y) >= 1e-9 * ntot);
    while (insts.length > K) dropSmallest();
    if (insts.length === 0) {
      reason = 'no phase left';
      break;
    }
    let data = null;
    let sol = null;
    // A singular global system (or one with more phases than elements) drops an instance and retries.
    for (;;) {
      if (insts.length === 0) break;
      data = [];
      let bad = false;
      for (const q of insts) {
        const ph = q.ph;
        if (!work.gx || work.gx.length !== ph.ny) {
          work.gx = new Float64Array(ph.ny);
          work.yp = new Float64Array(ph.ny);
          work.ym = new Float64Array(ph.ny);
          work.gp = new Float64Array(ph.ny);
          work.gm = new Float64Array(ph.ny);
        }
        const ev = evalPhase(ph, ats[q.pi], q.y, RT, work);
        const bs = borderedSolve(ph, q.y, ev.g, ev.Hex, K);
        if (!bs) {
          bad = true;
          break;
        }
        data.push({ G: ev.G, D: ev.D, N: ev.N, c: bs.c, C: bs.C });
      }
      if (bad) {
        reason = 'bordered system singular';
        insts = [];
        break;
      }
      sol = globalSolve(data, insts, K, nHat, ntot);
      if (sol) break;
      dropSmallest();
      if (insts.length === 0) break;
    }
    if (!sol || insts.length === 0) {
      if (reason === 'iteration limit') reason = 'global system singular';
      break;
    }
    // Log-space steps and residuals at the current iterate.
    const P = insts.length;
    const zs = [];
    let maxZ = 0;
    let maxZbound = 0;
    for (let p = 0; p < P; p++) {
      const d = data[p];
      const q = insts[p];
      const z = new Float64Array(q.ph.ny);
      for (let f = 0; f < z.length; f++) {
        let v = d.c[f];
        for (let j = 0; j < K; j++) v += d.C[f * K + j] * sol.mu[j];
        z[f] = v;
        const a = Math.abs(v);
        if (a > maxZ) maxZ = a;
        // Constituents at the floor (y <= 1e-12) must not want to grow; shrinking is blocked by the floor.
        if (q.y[f] > 1e-12) {
          if (a > maxZbound) maxZbound = a;
        } else if (v > maxZbound) {
          maxZbound = v;
        }
      }
      zs.push(z);
    }
    let massRes = 0;
    for (let i = 0; i < K; i++) {
      let s = nHat[i];
      for (let p = 0; p < P; p++) s -= (insts[p].L / ntot) * data[p].N[i];
      massRes = Math.max(massRes, Math.abs(s));
    }
    let phRes = 0;
    for (let p = 0; p < P; p++) {
      let s = -data[p].G;
      for (let i = 0; i < K; i++) s += data[p].N[i] * sol.mu[i];
      phRes = Math.max(phRes, Math.abs(s) * RT / data[p].D);
    }
    mu = sol.mu;
    history.push({ it, maxZ: maxZbound, massRes, phRes, P });
    if (opts.trace) opts.trace(history[history.length - 1], { zs, insts, mu: sol.mu, dLh: sol.dLh });
    if (maxZbound < 1e-7 && massRes < 1e-11 && phRes < 1e-6) {
      reason = 'converged';
      break;
    }
    // Global damping from the constituents above the floor; a constituent at the floor is limited by
    // the per-entry clip alone (otherwise one trace constituent would stall every other step).
    let maxZdamp = 0;
    for (let p = 0; p < P; p++) {
      const q = insts[p];
      for (let f = 0; f < q.y.length; f++) if (q.y[f] > 1e-12) maxZdamp = Math.max(maxZdamp, Math.abs(zs[p][f]));
    }
    // The amount step is limited to one total charge per iteration (same factor for y and L).
    let maxdL = 0;
    for (let p = 0; p < P; p++) maxdL = Math.max(maxdL, Math.abs(sol.dLh[p]));
    const sL = maxdL > 1 ? 1 / maxdL : 1;
    const s = Math.min(maxZdamp > Z_DAMP ? Z_DAMP / maxZdamp : 1, sL);
    for (let p = 0; p < P; p++) {
      const q = insts[p];
      const z = zs[p];
      for (let f = 0; f < z.length; f++) {
        const zf = Math.min(CLIP_HI, Math.max(CLIP_LO, s * z[f]));
        q.y[f] = Math.max(q.y[f] * Math.exp(zf), YFLOOR);
      }
      renormalise(q.ph, q.y);
      const dL = s * sol.dLh[p] * ntot;
      const Lnew = q.L + dL;
      if (Lnew < 0) q.neg++;
      else q.neg = 0;
      q.L = Math.max(Lnew, 0.1 * q.L);
    }
    for (const q of insts) q.fresh = false;
    insts = insts.filter((q) => q.neg < 3 && q.L * q.ph.natoms(q.y) >= 1e-9 * ntot);
    if (insts.some((q) => !Number.isFinite(q.L) || q.L > 1e3 * ntot)) {
      reason = 'diverged';
      break;
    }
    if (insts.length === 0) {
      reason = 'all phases vanished';
      break;
    }
  }
  if (reason === 'converged' && insts.length === 0) reason = 'no phase left';
  return {
    ok: reason === 'converged',
    reason,
    iters,
    mu: mu ? Float64Array.from(mu, (v) => v * RT) : null,
    inst: insts.map((q) => ({ pi: q.pi, L: q.L, y: Float64Array.from(q.y) })),
    history,
  };
}
