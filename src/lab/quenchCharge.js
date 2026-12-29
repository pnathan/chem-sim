// Quench of THIS charge as a cast round bar (docs/ONE_LAB.md, section 6).
//
// Radial conduction in an infinite cylinder: N = 16 cell-centred radial cells, explicit finite volumes in enthalpy form,
// with an automatic stable time step. Surface heat transfer h(T) from src/model/quench.js (QUENCHANTS).
//
// The regime is a property of each node at its CURRENT temperature:
//   * Above the austenite switch Tsw, a node follows the equilibrium path (freezing; delta to gamma is assumed to be in
//     equilibrium at these temperatures, stated once in warnings).
//   * Tsw is the lowest temperature on the path at which FCC_A1 is the main solid with x.FE > 0.85, found by searching
//     downwards from the solidus. When a node cools below Tsw it switches to retained austenite: Kirkaldy-Venugopalan
//     kinetics, latent heat at the node, the conductivity blend, Ms and Koistinen-Marburger below Ms. The austenite
//     composition is the one at Tsw; phases other than austenite present at Tsw are carried through. The enthalpy is
//     continuous at the switch (an offset in the austenite enthalpy); the residual is reported as switchJperM.
//   * Alloy total > 5 wt% in the austenite: the KV kinetics are not applied (they are outside their range); only Ms and
//     Koistinen-Marburger are used, so an austenitic steel keeps retained austenite. Stated in warnings.
//   * No Fe-rich FCC_A1 main solid on the path (ferritic steels, non-ferrous): the "other solid" rule. The products are the
//     path phases just below the solidus, or at T0 if T0 is lower; LIQUID is never a product.
//   * T0 below Tsw: nothing transforms; the products are the path phases at T0.
//
// Units: temperatures K inside, C only where a correlation needs them. Enthalpy per kg in J/kg. Reported radii in mm.

import { ELEMENTS } from '../data/elements.js';
import { QUENCHANTS, QUENCH_RUN_S, steelK } from '../model/quench.js';
import { gammaEnthalpy, gammaTemperature, tableEnthalpy } from '../model/feCTable.js';
import { kvCritical, kvRates } from '../model/hardenability.js';

export const LIQUID = 'LIQUID';
// liquid phases are named LIQUID, or LIQUID with a suffix when there are two immiscible liquids (as src/thermo/path.js)
export const isLiquidName = (name) => String(name).startsWith(LIQUID);
const N = 16;                 // radial cells
const K_MARTENSITE = 30;      // W/(m K), as coreDiffusional
const KINETICS_TMAX_C = 899;  // transformation gate, as coreDiffusional
const ALLOY_LIMIT_WT = 5;     // KV kinetics are not applied above this alloy total in the austenite
const C_LIMIT_WT = 1.0;

// Thermal conductivity of the pure elements, W/(m K): RECALLED rough values near 600 K (not checked against a table here).
const K_EL = { FE: 65, C: 90, MN: 8, CR: 80, NI: 75, SI: 85, MO: 130, V: 33, W: 150, CU: 380, AL: 225, ZN: 110, SN: 60,
  PB: 33, AG: 410, BI: 7, SB: 17, TI: 20, CO: 85, MG: 140, ZR: 25, TA: 55 };

export const elKey = (EL) => EL[0] + EL.slice(1).toLowerCase();
export function elementInfo(EL) {
  const e = ELEMENTS[elKey(EL)];
  if (!e) throw new Error(`unknown element ${EL}`);
  return e;
}
export const massOf = (EL) => elementInfo(EL).mass_u;

export function liquidOf(list) {
  let s = 0;
  for (const p of list ?? []) if (isLiquidName(p.name)) s += p.frac ?? 0;
  return s;
}

// lowest index i with arr[i] <= v < arr[i+1] (clamped to the ends)
function seg(arr, v) {
  const n = arr.length;
  if (v <= arr[0]) return 0;
  if (v >= arr[n - 1]) return n - 2;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (arr[m] <= v) lo = m; else hi = m; }
  return lo;
}

// The equilibrium path for one composition, as arrays. H is per kg of charge (J/kg), T in K.
export class PathCurve {
  constructor(path) {
    const { T, H, phases, n } = path ?? {};
    if (!T || !H || !phases || !n) throw new Error('path needs T, H, phases and n');
    if (T.length < 2 || T.length !== H.length || T.length !== phases.length) throw new Error('path arrays must have equal length (>= 2)');
    let mass = 0;
    for (const [el, mol] of Object.entries(n)) mass += mol * massOf(el);
    this.massKg = mass / 1000;
    if (!(this.massKg > 0)) throw new Error('path has no mass');
    for (let i = 1; i < T.length; i++) if (!(T[i] > T[i - 1] && H[i] > H[i - 1])) throw new Error('path T and H must increase');
    this.T = Float64Array.from(T);
    this.H = Float64Array.from(H, (h) => h / this.massKg);
    this.phases = phases;
    this.n = n;
    // solidus: highest T with no liquid; liquidus: lowest T with all liquid (derived from the phases)
    let sol = T[0], liq = T[T.length - 1];
    const lf = phases.map(liquidOf);
    for (let i = 0; i < T.length; i++) if (lf[i] <= 1e-9) sol = T[i];
    for (let i = T.length - 1; i >= 0; i--) if (lf[i] >= 1 - 1e-6) liq = T[i];
    this.solidusK = sol;
    this.liquidusK = liq;
  }
  get Tmin() { return this.T[0]; }
  get Tmax() { return this.T[this.T.length - 1]; }
  hAt(TK) { const i = seg(this.T, TK), T = this.T, H = this.H; return H[i] + (TK - T[i]) * (H[i + 1] - H[i]) / (T[i + 1] - T[i]); }   // J/kg
  tAtH(h) { const i = seg(this.H, h), T = this.T, H = this.H; return T[i] + (h - H[i]) * (T[i + 1] - T[i]) / (H[i + 1] - H[i]); }   // K
  dTdH(h) { const i = seg(this.H, h); return (this.T[i + 1] - this.T[i]) / (this.H[i + 1] - this.H[i]); }   // K per (J/kg)
  index(TK) { const i = seg(this.T, TK); return TK - this.T[i] > this.T[i + 1] - TK ? i + 1 : i; }
  phasesAt(TK) { return this.phases[this.index(TK)]; }
  liquidFracAt(TK) { return liquidOf(this.phasesAt(TK)); }
  // non-liquid phases with a positive fraction at index i
  solidsAtIndex(i) { return this.phases[i].filter((p) => !isLiquidName(p.name) && p.frac > 1e-9); }
}

// Element fractions and wt% from the path's mole amounts.
function compositionOf(n) {
  const nTot = Object.values(n).reduce((a, b) => a + b, 0);
  const at = {}, wt = {};
  let massTot = 0;
  for (const [el, mol] of Object.entries(n)) massTot += mol * massOf(el);
  for (const [el, mol] of Object.entries(n)) { at[el] = mol / nTot; wt[el] = (mol * massOf(el)) / massTot; }
  return { at, wt };
}

// Phase compositions from the solver are weight FRACTIONS (sum 1); the quench works in wt%.
function wtPct(w = {}) {
  const sum = Object.values(w).reduce((a, b) => a + b, 0);
  return Object.fromEntries(Object.entries(w).map(([el, v]) => [el, sum <= 1 + 1e-6 ? 100 * v : v]));
}

// Austenite switch: the top of the austenite decomposition. F(i) is the charge fraction of Fe-rich FCC_A1 on the path.
// Searching downwards from the highest point of the maximum of F (the single-phase or maximum austenite region), the
// switch is the lowest temperature of that region, where the path starts to lose austenite. Null: no Fe-rich FCC_A1.
function austenitePoint(curve) {
  const isFeFcc = (p) => p.name === 'FCC_A1' && ((p.x?.FE ?? 0) > 0.85 || (wtPct(p.w).FE ?? 0) > 50);
  const F = (i) => curve.phases[i].filter(isFeFcc).reduce((a, p) => a + p.frac, 0);
  let fmax = 0;
  for (let i = 0; i < curve.T.length; i++) fmax = Math.max(fmax, F(i));
  if (fmax < 1e-3) return null;
  const tol = 0.02;   // 2 % of the charge: the solver's residual fractions near the eutectoid are not zero
  let iTop = -1;
  for (let i = curve.T.length - 1; i >= 0; i--) if (F(i) >= fmax - tol) { iTop = i; break; }
  let iLow = iTop;
  while (iLow > 0 && F(iLow - 1) >= fmax - tol) iLow--;
  const solids = curve.solidsAtIndex(iLow);
  const aust = solids.filter(isFeFcc).reduce((a, b) => (b.frac > a.frac ? b : a));
  const carried = solids.filter((p) => p !== aust).map((p) => ({ name: p.name, label: p.label, frac: p.frac }));
  return { Tsw: curve.T[iLow], aust, carried, austFrac: aust.frac, F };
}

export function runQuench({ path, T0K, diameter_mm, bath = 'water', tEndS = null }) {
  const warnings = [];
  const Q = typeof bath === 'string' ? QUENCHANTS[bath] : bath;
  if (!Q || typeof Q.h !== 'function') throw new Error(`unknown quenchant ${bath}`);
  if (!(diameter_mm > 0)) throw new Error('diameter_mm must be positive');
  const bathKey = typeof bath === 'string' ? bath : 'custom';
  const curve = new PathCurve(path);
  const runLen = tEndS ?? QUENCH_RUN_S[bathKey] ?? 600;
  const TmK = Q.TmediumC + 273.15;
  const R = diameter_mm / 2000, dr = R / N;

  let T0 = T0K ?? curve.Tmin;
  if (T0 < curve.Tmin || T0 > curve.Tmax) {
    warnings.push(`start temperature ${(T0 - 273.15).toFixed(0)} C is outside the path range; clamped`);
    T0 = Math.min(Math.max(T0, curve.Tmin), curve.Tmax);
  }
  const startLiquid = curve.liquidFracAt(T0) > 1e-6;
  if (startLiquid) warnings.push('the start is (partly) liquid: freezing follows the equilibrium path and segregation is ignored');

  // ---- regime of the path -------------------------------------------------------------------
  const asp = austenitePoint(curve);                // null: no Fe-rich FCC_A1 main solid on the path
  // a start above the switch is in the austenite range (liquid included: it freezes into austenite); below it, only if austenite is present there
  const austHere = asp !== null && (T0 >= asp.Tsw || asp.F(curve.index(T0)) > 0.01);
  const austRange = austHere;
  const belowRange = asp !== null && !austHere;     // no austenite at the start: nothing transforms
  const aw = asp ? wtPct(asp.aust.w) : {};
  const C = asp ? (aw.C ?? 0) : 0;
  const alloyTotal = asp ? Object.entries(aw).filter(([el]) => el !== 'FE' && el !== 'C').reduce((a, [, v]) => a + v, 0) : 0;
  const kvOn = austRange && alloyTotal <= ALLOY_LIMIT_WT;
  const s = { C, Mn: aw.MN ?? 0, Si: aw.SI ?? 0, Ni: aw.NI ?? 0, Cr: aw.CR ?? 0, Mo: aw.MO ?? 0 };
  const crit = asp ? kvCritical(s) : null;
  const rates = asp ? kvRates(s, 7) : null;
  const fe = asp ? Math.max(0, 1 - C / 0.77) : 0;
  const xg = Math.min(C, 1.4);
  const offLat = asp ? gammaEnthalpy(1000, xg) - tableEnthalpy(1000, xg) : 0;
  const Lat = (TC) => Math.max(0, 1000 * ((gammaEnthalpy(TC, xg) - tableEnthalpy(TC, xg)) - offLat));   // J/kg released by complete transformation
  // continuity offset: gamma enthalpy (J/kg) = 1000 gammaEnthalpy(T) + gOff; equal to the path enthalpy at Tsw
  const gOff = asp ? curve.hAt(asp.Tsw) - 1000 * gammaEnthalpy(asp.Tsw - 273.15, xg) : 0;

  if (asp) {
    if (C > C_LIMIT_WT) warnings.push(`carbon in the austenite is ${C.toFixed(2)} wt%: above the ${C_LIMIT_WT.toFixed(1)} wt% limit of the kinetics; outside the validity range`);
    if (alloyTotal > ALLOY_LIMIT_WT) {
      warnings.push(`alloy content of the austenite is ${alloyTotal.toFixed(1)} wt%: above the ${ALLOY_LIMIT_WT} wt% limit; the KV diffusional products are suppressed (extrapolated outside their range), and only Ms (Andrews) and Koistinen-Marburger are applied`);
    }
    if (austRange) warnings.push(`austenite switch at ${(asp.Tsw - 273.15).toFixed(0)} C: above it the equilibrium path is followed (delta to gamma assumed in equilibrium); below it retained austenite with KV kinetics`);
    if (kvOn) warnings.push('austenite kinetics use recalled empirical constants (Kirkaldy-Venugopalan, Andrews Ms): an estimate, not a measurement');
  } else {
    warnings.push('no Fe-rich austenite on the path: the "other solid" rule applies; the products are the phases at the start (or just below the solidus), retained, an assumption, not a kinetic result');
  }
  if (belowRange) warnings.push('the start is below the austenite range: nothing transforms, the products are the path phases at the start');
  warnings.push('this bar is cast from this charge: the sample mass is not used; the bar has the chosen diameter');

  // ---- properties ---------------------------------------------------------------------------
  const { at, wt } = compositionOf(curve.n);
  let rhoInv = 0;
  for (const [el, w] of Object.entries(wt)) rhoInv += w / elementInfo(el).density_kgm3;
  const rhoMix = 1 / rhoInv;
  const majority = Object.entries(at).reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  const solutesOver5 = Object.entries(at).some(([el, x]) => el !== majority && x > 0.05);
  let kRoM = 0;
  for (const [el, x] of Object.entries(at)) kRoM += x * (K_EL[el] ?? 50);
  if (solutesOver5) kRoM *= 0.5;
  if (!kvOn) warnings.push(`thermal conductivity is a rough rule-of-mixtures estimate from recalled pure-metal values${solutesOver5 ? ', halved because a solute exceeds 5 at%' : ''} (austenite nodes use the steel blend)`);

  let cpMin = Infinity;
  for (let k = 0; k < curve.H.length - 1; k++) {
    const dT = curve.T[k + 1] - curve.T[k];
    if (dT > 0) cpMin = Math.min(cpMin, (curve.H[k + 1] - curve.H[k]) / dT);
  }
  if (asp) for (let TC = 25; TC < 1095; TC += 5) cpMin = Math.min(cpMin, 1000 * (gammaEnthalpy(TC + 5, xg) - gammaEnthalpy(TC, xg)) / 5);
  let hMax = 0;
  for (let TC = 20; TC <= 1000; TC += 10) hMax = Math.max(hMax, Q.h(TC, Q.TmediumC));
  const kMax = Math.max(60, kRoM, asp ? 50 : 0);
  let dt = Infinity;
  for (let i = 0; i < N; i++) {
    const V = ((2 * i + 1) * dr * dr) / 2;
    const G = kMax * i + kMax * (i + 1) + (i === N - 1 ? kMax * R / (dr / 2) + hMax * R : 0);
    dt = Math.min(dt, (0.5 * rhoMix * cpMin * V) / G);
  }
  const rhoV = new Float64Array(N);
  for (let i = 0; i < N; i++) rhoV[i] = rhoMix * ((2 * i + 1) * dr * dr) / 2;

  // ---- initial state ------------------------------------------------------------------------
  // gam[i] = 1: node is in the austenite regime (below Tsw). Otherwise it follows the path.
  const H = new Float64Array(N), gam = new Uint8Array(N);
  const X = new Float64Array(N).fill(1e-9), XF = new Float64Array(N), XP = new Float64Array(N), XB = new Float64Array(N);
  const Tn = new Float64Array(N), kn = new Float64Array(N), Qf = new Float64Array(N + 1), dXa = new Float64Array(N), Lsrc = new Float64Array(N);
  for (let i = 0; i < N; i++) H[i] = curve.hAt(T0);
  // a start below the switch with austenite present is in the austenite regime from the start (re-referenced, not a jump)
  if (austRange && T0 < asp.Tsw) for (let i = 0; i < N; i++) { gam[i] = 1; H[i] = 1000 * gammaEnthalpy(T0 - 273.15, xg) + gOff; }
  const tNode = (i) => (gam[i] ? gammaTemperature((H[i] - gOff) / 1000, xg) + 273.15 : curve.tAtH(H[i]));
  const kNode = (i, TC) => {
    if (!gam[i]) return kRoM;
    let kk = (16 + 0.0115 * TC) * (1 - X[i]) + steelK(TC) * X[i];
    if (kvOn && TC < crit.Ms) { const m = 1 - Math.exp(-0.011 * (crit.Ms - TC)); kk = kk * (1 - m) + K_MARTENSITE * m; }
    return kk;
  };
  const energy0 = (() => { let e = 0; for (let i = 0; i < N; i++) e += rhoV[i] * H[i]; return e; })();   // after the initial re-referencing
  let boundaryJ = 0, latentJ = 0, switchJ = 0;
  const sampleEvery = Math.max(1, Math.round(Math.max(dt, runLen / 600) / dt));
  const out = { t: [], surface: [], mid: [], center: [] };
  const MID = 8;   // cell 8 (centre at 8.5 dr = 0.53 R): the mid-radius cell
  let t = 0;
  const maxSteps = Math.ceil(runLen / dt) + 2;
  let Ts = T0;
  const Tsw = asp ? asp.Tsw : 0;

  for (let step = 0; ; step++) {
    for (let i = 0; i < N; i++) Tn[i] = tNode(i);
    for (let i = 0; i < N; i++) kn[i] = kNode(i, Tn[i] - 273.15);
    // surface temperature: half-cell conduction in series with the film (fixed point, as coreDiffusional)
    const Gb = kn[N - 1] * R / (dr / 2);
    Ts = Tn[N - 1];
    for (let q = 0; q < 6; q++) { const hh = Q.h(Ts - 273.15, Q.TmediumC); Ts = (Gb * Tn[N - 1] + hh * R * TmK) / (Gb + hh * R); }
    let maxT = 0;
    for (let i = 0; i < N; i++) if (Tn[i] > maxT) maxT = Tn[i];
    const done = t >= runLen || (t > 0 && maxT - TmK < 3) || step > maxSteps;
    if (step % sampleEvery === 0 || done) { out.t.push(t); out.surface.push(Ts); out.mid.push(Tn[MID]); out.center.push(Tn[0]); }
    if (done) break;

    // conduction: face k lies between cells k-1 and k at radius k*dr; Qf[k] > 0 means heat flows outward
    Qf[0] = 0;
    for (let k = 1; k < N; k++) Qf[k] = 0.5 * (kn[k - 1] + kn[k]) * k * (Tn[k - 1] - Tn[k]);
    const Qb = Gb * (Tn[N - 1] - Ts);   // W/m per radian leaving the surface cell
    boundaryJ += Qb * dt;

    // transformation of the austenite regime: KV increments, heat released at the node
    for (let i = 0; i < N; i++) {
      dXa[i] = 0; Lsrc[i] = 0;
      if (!gam[i] || !kvOn) continue;
      const TC = Tn[i] - 273.15;
      if (TC > crit.Ms && TC < KINETICS_TMAX_C) {
        const r = rates(TC), x = X[i];
        const w = x ** ((2 / 3) * (1 - x)) * (1 - x) ** ((2 / 3) * x) * dt;
        const a = XF[i] < fe ? r.F * w : 0;
        const pb = (r.P + r.B) * w;
        const dX = Math.min(0.999999 - x, a + pb);
        const fa = Math.min(a, dX), rest = dX - fa;
        XF[i] += fa;
        if (pb > 0) { XP[i] += rest * (r.P * w) / pb; XB[i] += rest * (r.B * w) / pb; }
        X[i] += dX;
        dXa[i] = dX;
        Lsrc[i] = Lat(TC) * dX;
      }
    }

    // energy update (finite volumes): cell i gains the face to its left and loses the face to its right
    for (let i = 0; i < N; i++) {
      const inflow = i > 0 ? Qf[i] : 0, outflow = i < N - 1 ? Qf[i + 1] : Qb;
      H[i] += (dt * (inflow - outflow)) / rhoV[i] + Lsrc[i];
      latentJ += rhoV[i] * Lsrc[i];
    }

    // switch to the austenite regime when a path node cools below Tsw (enthalpy kept continuous)
    if (austRange) {
      for (let i = 0; i < N; i++) {
        if (gam[i]) continue;
        const TK = curve.tAtH(H[i]);
        if (TK < Tsw) {
          const Hold = H[i];
          gam[i] = 1;
          H[i] = 1000 * gammaEnthalpy(TK - 273.15, xg) + gOff;
          switchJ += rhoV[i] * (H[i] - Hold);
        }
      }
    }
    t += dt;
  }

  let energyEnd = 0;
  for (let i = 0; i < N; i++) energyEnd += rhoV[i] * H[i];
  const stored = energyEnd - energy0;
  const expected = -boundaryJ + latentJ + switchJ;
  const scale = Math.abs(boundaryJ) + Math.abs(latentJ) + Math.abs(switchJ) + Math.abs(stored) + 1e-30;
  const energyClosure = { storedJperM: stored, boundaryJperM: boundaryJ, latentJperM: latentJ, switchJperM: switchJ, residualJperM: stored - expected, relativeResidual: Math.abs(stored - expected) / scale };

  // ---- products at the end of the run ---------------------------------------------------------
  const phaseList = (list) => list.filter((p) => !isLiquidName(p.name) && p.frac > 1e-9).map((p) => ({ name: p.name, label: p.label, frac: p.frac }));
  const normalise = (list) => {
    const sum = list.reduce((a, q) => a + q.frac, 0);
    return sum > 0 ? list.filter((q) => q.frac > 1e-12).map((q) => ({ ...q, frac: q.frac / sum })) : list;
  };
  const Ms = asp ? crit.Ms : 0;
  const productsOf = (i) => {
    const TK = tNode(i);
    if (gam[i]) {
      const TC = TK - 273.15;
      const aust = asp.austFrac;
      const mart = Math.max(0, (1 - X[i]) * (1 - Math.exp(-0.011 * Math.max(0, Ms - TC))));
      const ret = Math.max(0, 1 - X[i] - mart);
      const list = kvOn
        ? [{ label: 'ferrite', frac: XF[i] * aust }, { label: 'pearlite', frac: XP[i] * aust }, { label: 'bainite', frac: XB[i] * aust },
          { label: 'martensite', frac: mart * aust }, { label: 'retained austenite', frac: ret * aust }, ...asp.carried]
        : [{ label: 'martensite', frac: mart * aust }, { label: 'retained austenite', frac: (1 - mart) * aust }, ...asp.carried];
      return {
        products: normalise(list.filter((p) => p.frac > 1e-12)),
        note: kvOn
          ? `austenite below ${(Tsw - 273.15).toFixed(0)} C: Kirkaldy-Venugopalan kinetics, Koistinen-Marburger below Ms ${Ms.toFixed(0)} C (estimate)`
          : `austenite below ${(Tsw - 273.15).toFixed(0)} C: diffusional KV products suppressed (alloy > ${ALLOY_LIMIT_WT} wt%); only Ms ${Ms.toFixed(0)} C and Koistinen-Marburger`,
      };
    }
    if (asp && !belowRange && TK >= Tsw) {
      return { products: normalise(phaseList(curve.phasesAt(TK))), note: 'above the austenite switch: equilibrium phases of the path at the final temperature' };
    }
    if (belowRange) return { products: normalise(phaseList(curve.phasesAt(T0))), note: 'below the austenite range: nothing transforms (path phases at the start)' };
    if (!asp) {
      const Tref = Math.min(T0, curve.solidusK);
      return { products: normalise(phaseList(curve.phasesAt(Tref))), note: 'retained, supersaturated: assumption, not a kinetic result' };
    }
    return { products: normalise(phaseList(curve.phasesAt(TK))), note: 'equilibrium phases of the path at the final temperature' };
  };
  const positionOf = (name, i) => {
    const pr = productsOf(i);
    const mart = pr.products.find((p) => p.label === 'martensite')?.frac ?? 0;
    return { name, r: (i + 0.5) * dr * 1000, products: pr.products, martensite: mart, note: pr.note };
  };
  const positions = [positionOf('surface', N - 1), positionOf('mid', MID), positionOf('center', 0)];
  const sMart = positions[0].martensite, cMart = positions[2].martensite;
  const hardnessNote = asp && kvOn
    ? `Martensite at the surface ${(sMart * 100).toFixed(0)} %, at the centre ${(cMart * 100).toFixed(0)} %. Hardness is not computed; the hardness of martensite depends on its carbon content (not modelled here).`
    : 'Hardness is not modelled for this charge.';

  return {
    bathKey, bathLabel: Q.label ?? bathKey, diameter_mm, T0K: T0, runTimeS: t,
    regime: asp ? (belowRange ? 'below austenite' : 'austenite') : 'other solid',
    t: out.t, surface: out.surface, mid: out.mid, center: out.center,
    positions, hardnessNote, warnings, energyClosure,
    switchK: asp ? Tsw : null,
    austenite: asp ? { C, alloyTotal, Ms: crit.Ms, Ae3: crit.Ae3, Ae1: crit.Ae1, kvOn } : null,
  };
}
