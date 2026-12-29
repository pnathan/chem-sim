// Compound-energy Gibbs energy of one phase, restricted to a set of elements.
//
// makePhase(db, name, elements) -> phase | null
//   phase.N(y, out?)      atoms of each chosen element per formula unit (array length nEl)
//   phase.natoms(y)       atoms per formula unit
//   phase.at(T)           { G(y), dG(y, out), dGex(y, out), dGdT(y) }   J per formula unit; dG fills out and returns G;
//                         dGex is the excess part only (no RT sum a y ln y), accepts unnormalised y;
//                         dGdT(y) is the analytic T derivative at fixed y (segment containing T, magnetic term included)
//   phase.endmembers      flat-index arrays, one per endmember (one constituent per sublattice)
//   phase.missing         endmember labels without a G parameter (penalised by +1e5 J per atom)
//
// y is a flat Float64Array over (sublattice, constituent), sublattice order as in the database.
// The energy is G = sum_end y G + RT sum_s a_s sum_i y ln y + excess + Inden magnetic term.

export const R = 8.314462618;
const YMIN = 1e-12;
const MISSING_J_PER_ATOM = 1e5;

const compiledDb = new WeakMap();

function parseBasis(s) {
  if (s === '1') return { k: 0, n: 0 };
  if (s === 'T') return { k: 1, n: 1 };
  if (s === 'TLNT') return { k: 2, n: 0 };
  const m = /^T\^(-?\d+(?:\.\d+)?)$/.exec(s);
  if (m) return { k: 3, n: Number(m[1]) };
  throw new Error(`unsupported basis function "${s}"`);
}

function compileDb(db) {
  let c = compiledDb.get(db);
  if (!c) {
    c = { bases: db.basis.map(parseBasis) };
    compiledDb.set(db, c);
  }
  return c;
}

function basisValues(bases, T, out) {
  for (let i = 0; i < bases.length; i++) {
    const b = bases[i];
    out[i] = b.k === 0 ? 1 : b.k === 1 ? T : b.k === 2 ? T * Math.log(T) : Math.pow(T, b.n);
  }
  return out;
}

// d/dT of each basis function at T (for dG/dT at fixed y).
function basisDerivs(bases, T, out) {
  for (let i = 0; i < bases.length; i++) {
    const b = bases[i];
    out[i] = b.k === 0 ? 0 : b.k === 1 ? 1 : b.k === 2 ? Math.log(T) + 1 : b.n * Math.pow(T, b.n - 1);
  }
  return out;
}

// Piecewise value: pieces ascending in Tmax; the first piece with T <= Tmax applies,
// T beyond the last Tmax uses the last piece.
function valueAt(db, v, T, bv) {
  const pieces = db.values[v];
  let piece = pieces[pieces.length - 1];
  for (let i = 0; i < pieces.length; i++) {
    if (T <= pieces[i][0]) {
      piece = pieces[i];
      break;
    }
  }
  let s = 0;
  const terms = piece[1];
  for (let i = 0; i < terms.length; i++) s += terms[i][1] * bv[terms[i][0]];
  return s;
}

// Inden / Hillert-Jarl magnetic function g(tau) and its derivative, written to scratch.
let magG = 0;
let magDG = 0;
function magEval(tau, p) {
  const q = 1 / p - 1;
  const D = 518 / 1125 + (11692 / 15975) * q;
  if (tau < 1) {
    const t2 = tau * tau;
    const X =
      79 / (140 * p * tau) +
      (474 / 497) * q * ((tau * t2) / 6 + Math.pow(tau, 9) / 135 + Math.pow(tau, 15) / 600);
    const dX =
      -79 / (140 * p * t2) +
      (474 / 497) * q * (t2 / 2 + Math.pow(tau, 8) / 15 + Math.pow(tau, 14) / 40);
    magG = 1 - X / D;
    magDG = -dX / D;
  } else {
    const Y = Math.pow(tau, -5) / 10 + Math.pow(tau, -15) / 315 + Math.pow(tau, -25) / 1500;
    const dY = -Math.pow(tau, -6) / 2 - Math.pow(tau, -16) / 21 - Math.pow(tau, -26) / 60;
    magG = -Y / D;
    magDG = -dY / D;
  }
}

// Sum of parameter terms. Each term: c * prod(y over mono) * poly.
// Accumulates the gradient into grad when given. Returns the value.
function termsEval(terms, pv, y, grad) {
  let s = 0;
  for (let t = 0; t < terms.length; t++) {
    const tm = terms[t];
    const c = pv[tm.pi];
    const mono = tm.mono;
    const nm = mono.length;
    let m = 1;
    for (let q = 0; q < nm; q++) m *= y[mono[q]];
    let p = 1;
    let d = 0;
    if (tm.ptype === 1) {
      d = y[tm.a] - y[tm.b];
      p = tm.o === 0 ? 1 : Math.pow(d, tm.o);
    } else if (tm.ptype === 2) {
      p = y[tm.oi] + (1 - y[tm.i] - y[tm.j] - y[tm.k]) / 3;
    }
    s += c * m * p;
    if (grad) {
      for (let q = 0; q < nm; q++) {
        let dm = 1;
        for (let r = 0; r < nm; r++) if (r !== q) dm *= y[mono[r]];
        grad[mono[q]] += c * dm * p;
      }
      if (tm.ptype === 1 && tm.o > 0) {
        const dp = tm.o * Math.pow(d, tm.o - 1);
        grad[tm.a] += c * m * dp;
        grad[tm.b] -= c * m * dp;
      } else if (tm.ptype === 2) {
        grad[tm.oi] += c * m * (2 / 3);
        const others = [tm.i, tm.j, tm.k];
        for (const x of others) if (x !== tm.oi) grad[x] += c * m * (-1 / 3);
      }
    }
  }
  return s;
}

export function makePhase(db, name, elements) {
  const spec = db.phases[name];
  if (!spec) throw new Error(`unknown phase ${name}`);
  const { bases } = compileDb(db);
  const allowed = new Set(elements);
  const cons = spec.cons.map((names) => names.filter((c) => c === 'VA' || allowed.has(c)));
  if (cons.some((c) => c.length === 0)) return null;
  const nsub = cons.length;
  const elIndex = new Map(elements.map((e, k) => [e, k]));

  const subs = [];
  let ny = 0;
  for (let s = 0; s < nsub; s++) {
    const sub = { off: ny, n: cons[s].length, site: spec.sites[s], names: cons[s], va: -1 };
    cons[s].forEach((c, k) => {
      if (c === 'VA') sub.va = ny + k;
    });
    subs.push(sub);
    ny += cons[s].length;
  }
  const flatEl = new Int32Array(ny);
  const flatSite = new Float64Array(ny);
  for (const sub of subs) {
    for (let k = 0; k < sub.n; k++) {
      const nm = sub.names[k];
      flatEl[sub.off + k] = nm === 'VA' ? -1 : elIndex.get(nm);
      flatSite[sub.off + k] = sub.site;
    }
  }
  const flatIdx = (s, c) => {
    const k = subs[s].names.indexOf(c);
    return k < 0 ? -1 : subs[s].off + k;
  };

  // Parameter slots: one per kept parameter, plus constants for missing endmembers.
  const P = [];
  const terms = { 0: [], 1: [], 2: [] };
  const kindOf = { G: 0, L: 0, TC: 1, BM: 2 }; // G: endmember, L: interaction (both go into the energy)
  const hasEndmember = new Set();
  const ternaries = [];
  for (const p of spec.params) {
    const kind = kindOf[p.k];
    if (kind === undefined) continue;
    if (kind > 0 && !spec.mag) continue;
    if (p.c.length !== nsub) throw new Error(`${name}: parameter sublattice count mismatch`);
    const mono = [];
    let ok = true;
    for (let s = 0; s < nsub && ok; s++) {
      for (const c of p.c[s]) {
        const f = flatIdx(s, c);
        if (f < 0) {
          ok = false;
          break;
        }
        mono.push(f);
      }
    }
    if (!ok) continue;
    const multi = [];
    for (let s = 0; s < nsub; s++) if (p.c[s].length > 1) multi.push(s);
    const pi = P.length;
    P.push({ v: p.v });
    const tm = { pi, mono: Int32Array.from(mono), ptype: 0, a: 0, b: 0, i: 0, j: 0, k: 0, oi: 0, o: p.o || 0 };
    if (multi.length === 0) {
      if (kind === 0 && p.k === 'G') hasEndmember.add(p.c.map((x) => x[0]).join('|'));
    } else if (multi.length === 1) {
      const s = multi[0];
      const names = p.c[s];
      if (names.length === 2) {
        tm.ptype = 1;
        tm.a = flatIdx(s, names[0]);
        tm.b = flatIdx(s, names[1]);
      } else if (names.length === 3) {
        if (tm.o > 2) throw new Error(`${name}: ternary order ${tm.o} unsupported`);
        tm.ptype = 2;
        tm.i = flatIdx(s, names[0]);
        tm.j = flatIdx(s, names[1]);
        tm.k = flatIdx(s, names[2]);
        tm.oi = flatIdx(s, names[tm.o]);
        ternaries.push({ tm, key: `${kind}|${s}|${[...names].sort().join(',')}` });
      } else {
        // Quaternary and higher (not in the spec; the database has a few): product only, order 0.
        if (tm.o !== 0) throw new Error(`${name}: order ${tm.o} for a ${names.length}-name interaction unsupported`);
      }
    } else {
      // Reciprocal (two or more multi-name sublattices). Order > 0 uses the pair (y_i - y_j)^o
      // of the last multi-name sublattice (matches pycalphad on MNNI; the spec only covers order 0).
      if (tm.o !== 0) {
        const s = multi[multi.length - 1];
        const names = p.c[s];
        if (names.length !== 2) throw new Error(`${name}: reciprocal order ${tm.o} with ${names.length} names unsupported`);
        tm.ptype = 1;
        tm.a = flatIdx(s, names[0]);
        tm.b = flatIdx(s, names[1]);
      }
    }
    terms[kind].push(tm);
  }
  // Ternary: multiply by v_o only when more than one order exists for the same name set.
  const orders = new Map();
  for (const { tm, key } of ternaries) {
    if (!orders.has(key)) orders.set(key, new Set());
    orders.get(key).add(tm.o);
  }
  for (const { tm, key } of ternaries) tm.ptype = orders.get(key).size > 1 ? 2 : 0;

  // Endmembers: enumerate combinations; missing G gets a +1e5 J/atom constant.
  const endmembers = [];
  const missing = [];
  let combos = [[]];
  for (let s = 0; s < nsub; s++) {
    const next = [];
    for (const pre of combos) for (let k = 0; k < subs[s].n; k++) next.push([...pre, subs[s].off + k]);
    combos = next;
  }
  for (const combo of combos) {
    endmembers.push(Int32Array.from(combo));
    const label = combo.map((f) => names_of(f)).join('|');
    if (!hasEndmember.has(label)) {
      missing.push(label);
      let atoms = 0;
      for (const f of combo) if (flatEl[f] >= 0) atoms += flatSite[f];
      const pi = P.length;
      P.push({ c: MISSING_J_PER_ATOM * (atoms > 0 ? atoms : 1) });
      terms[0].push({ pi, mono: Int32Array.from(combo), ptype: 0, a: 0, b: 0, i: 0, j: 0, k: 0, oi: 0, o: 0 });
    }
  }
  function names_of(f) {
    for (const sub of subs) if (f >= sub.off && f < sub.off + sub.n) return sub.names[f - sub.off];
    return '?';
  }

  const gT = terms[0];
  const tcT = terms[1];
  const bmT = terms[2];
  const mag = spec.mag || null;
  const bv = new Float64Array(bases.length);
  const bvd = new Float64Array(bases.length);
  const gradTC = new Float64Array(ny);
  const gradBM = new Float64Array(ny);
  let cacheT = NaN;
  let cacheAt = null;

  function at(T) {
    if (T === cacheT) return cacheAt;
    basisValues(bases, T, bv);
    basisDerivs(bases, T, bvd);
    const pv = new Float64Array(P.length);
    // dpv: d/dT of each parameter in the segment that contains T (the same segment valueAt uses).
    const dpv = new Float64Array(P.length);
    for (let q = 0; q < P.length; q++) {
      if (P[q].c !== undefined) {
        pv[q] = P[q].c;
      } else {
        pv[q] = valueAt(db, P[q].v, T, bv);
        dpv[q] = valueAt(db, P[q].v, T, bvd);
      }
    }
    // Analytic dG/dT at fixed y (J/mol per formula unit): ideal entropy, parameter derivatives, and the magnetic term
    // through tau = T / TC(y, T) and BM(y, T), with the chain rule on ln(BM + 1) g(tau).
    const dGdTfn = (y) => {
      let dG = 0;
      for (const sub of subs) {
        const end = sub.off + sub.n;
        for (let f = sub.off; f < end; f++) {
          const yy = y[f] > YMIN ? y[f] : YMIN;
          dG += sub.site * yy * Math.log(yy);
        }
      }
      dG = R * dG + termsEval(gT, dpv, y, null);
      if (mag) {
        const tcRaw = termsEval(tcT, pv, y, null);
        const bmRaw = termsEval(bmT, pv, y, null);
        const tcRawD = termsEval(tcT, dpv, y, null);
        const bmRawD = termsEval(bmT, dpv, y, null);
        const afm = mag.afm;
        let sTC = 1;
        let sBM = 1;
        if (tcRaw < 0 && afm) sTC = 1 / afm;
        if (bmRaw < 0 && afm) sBM = 1 / afm;
        const tc = tcRaw * sTC;
        const bm = bmRaw * sBM;
        if (tc > 0 && bm > 0) {
          const dtc = tcRawD * sTC;
          const dbm = bmRawD * sBM;
          magEval(T / tc, mag.p);
          const lnb = Math.log(bm + 1);
          const dtau = 1 / tc - (T * dtc) / (tc * tc);
          dG += R * (lnb * magG + T * ((dbm / (bm + 1)) * magG + lnb * magDG * dtau));
        }
      }
      return dG;
    };
    const RT = R * T;
    // ideal = false evaluates the excess part only (no RT sum a y ln y), for the Newton solver.
    const evalFn = (y, out, ideal = true) => {
      const grad = out || null;
      if (grad) grad.fill(0);
      let G = 0;
      if (ideal) {
        for (const sub of subs) {
          const rt = RT * sub.site;
          const end = sub.off + sub.n;
          for (let f = sub.off; f < end; f++) {
            const yy = y[f];
            const ly = Math.log(yy > YMIN ? yy : YMIN);
            G += rt * yy * ly;
            if (grad) grad[f] += rt * (ly + 1);
          }
        }
      }
      G += termsEval(gT, pv, y, grad);
      if (mag) {
        if (grad) {
          gradTC.fill(0);
          gradBM.fill(0);
        }
        const tcRaw = termsEval(tcT, pv, y, grad ? gradTC : null);
        const bmRaw = termsEval(bmT, pv, y, grad ? gradBM : null);
        const afm = mag.afm;
        let sTC = 1;
        let sBM = 1;
        if (tcRaw < 0 && afm) sTC = 1 / afm;
        if (bmRaw < 0 && afm) sBM = 1 / afm;
        const tc = tcRaw * sTC;
        const bm = bmRaw * sBM;
        if (tc > 0 && bm > 0) {
          magEval(T / tc, mag.p);
          const lnb = Math.log(bm + 1);
          G += RT * lnb * magG;
          if (grad) {
            const dTC = RT * lnb * magDG * (-T / (tc * tc)) * sTC;
            const dBM = (RT * magG) / (bm + 1) * sBM;
            for (let f = 0; f < ny; f++) grad[f] += dTC * gradTC[f] + dBM * gradBM[f];
          }
        }
      }
      return G;
    };
    cacheAt = {
      T,
      G: (y) => evalFn(y, null),
      dG: (y, out) => evalFn(y, out),
      dGex: (y, out) => evalFn(y, out, false),
      dGdT: (y) => dGdTfn(y),
    };
    cacheT = T;
    return cacheAt;
  }

  const isSolution = subs.some((s) => s.n > 1);
  return {
    name,
    label: spec.label ?? name,
    nEl: elements.length,
    ny,
    subs,
    flatEl,
    flatSite,
    names: subs.flatMap((s) => s.names),
    isSolution,
    mag: !!mag,
    endmembers,
    missing,
    at,
    N(y, out) {
      const o = out || new Float64Array(elements.length);
      o.fill(0);
      for (let f = 0; f < ny; f++) {
        const e = flatEl[f];
        if (e >= 0) o[e] += flatSite[f] * y[f];
      }
      return o;
    },
    natoms(y) {
      let s = 0;
      for (let f = 0; f < ny; f++) if (flatEl[f] >= 0) s += flatSite[f] * y[f];
      return s;
    },
  };
}
