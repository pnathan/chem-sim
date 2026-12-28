// Hardenability of a plain or low-alloy steel round bar from kinetics, not from three measured TTT points.
//   * Diffusional transformation (ferrite, pearlite, bainite) with the Kirkaldy-Venugopalan (KV) rate law as revised for low-alloy steels:
//       dX/dt = g dT^n D X^(2(1-X)/3) (1-X)^(2X/3) / F,   g = 1.8 * 2^(G/8) (G = ASTM austenite grain size number), D, F, n per phase.
//     Constants are RECALLED / read from a thesis OCR (eqs 3.54-3.75 of the OHSU electro-slag-cladding thesis) and are NOT independently checked: they carry the validation below.
//   * Heat flow in an infinite cylinder with (i) the enthalpy of RETAINED austenite from the CALPHAD table, (ii) a conductivity that depends on the local phase (austenite -> pearlitic -> martensitic),
//     (iii) the transformation heat released at the node where it forms (L = H_austenite - H_equilibrium from the two CALPHAD tables).
//   * Criterion: the ideal critical diameter DI is the bar whose centre is 50 % martensite after an ideal quench (surface at the bath temperature at once), the definition used by Grossmann and ASTM A255.
// Validation (tests/hardenability.test.mjs): A255 multiplying-factor DI (read from an open secondary transcription of the standard) for plain-carbon steels.
import { gammaEnthalpy, tableEnthalpy } from './feCTable.js';
import { steelK } from './quench.js';

const R = 1.987;   // cal/(mol K)

// Critical temperatures (C) and Ms (C) from empirical composition formulas used with the KV model (Andrews Ae1/Ae3 forms; Ms of Andrews 1965). comp: wt% {C, Mn, Si, Ni, Cr, Mo}
export function kvCritical(s) {
  return {
    Ae3: (1570 - 323 * s.C - 25 * s.Mn + 80 * s.Si - 32 * s.Ni - 3 * s.Cr - 32) / 1.8,
    Ae1: (1333 - 25 * s.Mn + 40 * s.Si - 26 * s.Ni + 42 * s.Cr - 32) / 1.8,
    Bs: 637 - 58 * s.C - 35 * s.Mn - 15 * s.Ni - 34 * s.Cr - 41 * s.Mo,
    Ms: 539 - 423 * s.C - 30.4 * s.Mn - 17.7 * s.Ni - 12.1 * s.Cr - 7.5 * s.Mo,
  };
}

// Rate coefficients (1/s, before the X-dependent factor) of ferrite F, pearlite P, bainite B at temperature T (C)
export function kvRates(s, G = 7) {
  const c = kvCritical(s), g = 1.8 * 2 ** (G / 8);
  const Fden = 60 * s.Mn + 2 * s.Ni + 68 * s.Cr + 244 * s.Mo + 1e-9;
  const Pden = 1.79 + 5.42 * (s.Cr + s.Mo + 4 * s.Mo * s.Ni);
  const Bden = (2.34 + 10.1 * s.C + 3.8 * s.Cr + 19 * s.Mo) * 1e-4;
  return (T) => {
    const K = T + 273.15, a = Math.exp(-27500 / R / K);
    const D = 1 / (1 / a + (0.01 * s.Cr + 0.52 * s.Mo) / Math.exp(-37000 / R / K));
    return {
      F: T < c.Ae3 ? g * (c.Ae3 - T) ** 3 * Math.exp(-23500 / R / K) / Fden : 0,
      P: T < c.Ae1 ? g * (c.Ae1 - T) ** 3 * D / Pden : 0,
      B: T < c.Bs ? g * (c.Bs - T) ** 2 * a / Bden : 0,
    };
  };
}

// ASTM A255 multiplying factors (open secondary transcription; grain size No. 7): DI in mm
export function a255DI(s) {
  const C = s.C;
  const fC = C <= 0.39 ? 0.54 * C : C <= 0.55 ? 0.171 + 0.001 * C + 0.265 * C * C : C <= 0.65 ? 0.115 + 0.268 * C - 0.038 * C * C : C <= 0.75 ? 0.143 + 0.2 * C : 0.062 + 0.409 * C - 0.135 * C * C;
  const fMn = s.Mn <= 1.2 ? 3.3333 * s.Mn + 1 : 5.1 * s.Mn - 1.12;
  return 25.4 * fC * fMn * (1 + 0.7 * s.Si) * (1 + 0.363 * s.Ni) * (1 + 2.16 * s.Cr) * (1 + 3 * s.Mo);
}

const kAustenite = (T) => 16 + 0.0115 * T;   // W/(m K), RECALLED, +/-15 %

// Core transformed fraction (diffusional) at the moment the centre reaches Ms, for a bar of diameter D_mm.
// h(Ts) is the surface heat-transfer coefficient (W/m2K) as a function of surface temperature; the bath is at 20 C. opts: G, latent (true), kBlend (true), T0C, nodes
export function coreDiffusional(D_mm, s, h, { G = 7, latent = true, kBlend = true, T0C = 860, nodes = 16, kMart = 30, Tbath = 20 } = {}) {
  const N = nodes, Rr = D_mm / 2000, dr = Rr / N, rho = 7800, c = kvCritical(s), rates = kvRates(s, G), x = Math.min(s.C, 1.4);
  const fe = Math.max(0, 1 - s.C / 0.77);   // proeutectoid ferrite is allowed only below the eutectoid composition
  // heat capacity of retained austenite (J/kg/K) tabulated on 5 C
  const cpTab = []; for (let T = 0; T <= 1000; T += 5) cpTab.push(1000 * (gammaEnthalpy(T + 5, x) - gammaEnthalpy(T, x)) / 5);
  const cp = (T) => cpTab[Math.max(0, Math.min(cpTab.length - 1, Math.floor(T / 5)))];
  // Both tables are zeroed at 25 C (retained austenite vs the equilibrium phases), so their difference carries an offset; at 1000 C both are austenite and the true difference is zero.
  const off = gammaEnthalpy(1000, x) - tableEnthalpy(1000, x);
  const Lat = (T) => Math.max(0, 1000 * ((gammaEnthalpy(T, x) - tableEnthalpy(T, x)) - off));   // J/kg released by complete transformation at T (0 above A1)
  const T = new Float64Array(N).fill(T0C), X = new Float64Array(N).fill(1e-9), XF = new Float64Array(N);
  const alphaMax = 40 / (rho * 450), dt = 0.2 * dr * dr / alphaMax;
  const k = (i) => {
    if (!kBlend) return steelK(T[i]);
    let kk = kAustenite(T[i]) * (1 - X[i]) + steelK(T[i]) * X[i];
    if (T[i] < c.Ms) { const m = 1 - Math.exp(-0.011 * (c.Ms - T[i])); kk = kk * (1 - m) + kMart * m; }
    return kk;
  };
  const flux = new Float64Array(N + 1);
  for (let step = 0; step < 4e6; step++) {
    flux.fill(0);
    for (let i = 1; i < N; i++) flux[i] = ((k(i) + k(i - 1)) / 2) * (T[i - 1] - T[i]) / dr * i * dr;
    // surface node: half-cell conduction in series with the film
    const kN = k(N - 1); let Ts = T[N - 1]; for (let q = 0; q < 6; q++) { const hh = h(Ts); Ts = (2 * kN / dr * T[N - 1] + hh * Tbath) / (2 * kN / dr + hh); }
    flux[N] = h(Ts) * (Ts - Tbath) * Rr;
    for (let i = 0; i < N; i++) {
      let dX = 0;
      if (T[i] > c.Ms && T[i] < 899) {
        const r = rates(T[i]), w = X[i] ** ((2 / 3) * (1 - X[i])) * (1 - X[i]) ** ((2 / 3) * X[i]) * dt;
        const a = XF[i] < fe ? r.F * w : 0;
        dX = Math.min(0.999999 - X[i], a + (r.P + r.B) * w);
        XF[i] += Math.min(a, dX); X[i] += dX;
      }
      const q = (flux[i] - flux[i + 1]) * dt / ((i + 0.5) * dr * dr) / rho + (latent ? Lat(T[i]) * dX : 0) / 1;
      T[i] += q / cp(T[i]);
    }
    if (T[0] < c.Ms || X[0] > 0.55) break;
  }
  return X[0];
}

// Diameter (mm) at which the centre is 50 % martensite (diffusional fraction 0.5 when the centre reaches Ms); bisection on log D.
export function diameter50(s, h, opts = {}) {
  let lo = 3, hi = 250;
  for (let i = 0; i < 9; i++) { const D = Math.sqrt(lo * hi); (coreDiffusional(D, s, h, opts) < 0.5 ? (lo = D) : (hi = D)); }
  return Math.sqrt(lo * hi);
}
export const IDEAL_H = () => 6e4;   // W/m2K: surface held at the bath temperature (Grossmann H -> infinity)

// Diffusional products along a given cooling history [{t, TC}] (no heat-flow coupling): ferrite, pearlite, bainite fractions when the history reaches Ms (or the end), and the martensite fraction formed below Ms by
// Koistinen-Marburger (beta 0.011 /K, Andrews Ms). Starts counting at Ae3 (Ae1 for the eutectoid and hypereutectoid).
export function kvPath(samples, s, G = 7) {
  const c = kvCritical(s), rates = kvRates(s, G), fe = Math.max(0, 1 - s.C / 0.77);
  let X = 1e-9, XF = 0, XP = 0, XB = 0, Tend = samples[samples.length - 1].TC;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i], n = Math.max(1, Math.ceil(Math.abs(b.TC - a.TC) / 2));
    for (let j = 0; j < n; j++) {
      const T = a.TC + (b.TC - a.TC) * (j + 0.5) / n, dt = (b.t - a.t) / n;
      if (T < c.Ms) { Tend = T; i = samples.length; break; }
      const r = rates(T), w = X ** ((2 / 3) * (1 - X)) * (1 - X) ** ((2 / 3) * X) * dt;
      const f = XF < fe ? r.F * w : 0, p = r.P * w, bb = r.B * w, tot = Math.min(0.999999 - X, f + p + bb), sc = f + p + bb > 0 ? tot / (f + p + bb) : 0;
      XF += f * sc; XP += p * sc; XB += bb * sc; X += tot;
    }
  }
  const final = samples[samples.length - 1].TC;
  const mart = Math.max(0, (1 - X) * (1 - Math.exp(-0.011 * Math.max(0, c.Ms - final))));
  return { ferrite: XF, pearlite: XP, bainite: XB, martensite: mart, retained: Math.max(0, 1 - X - mart), Ms: c.Ms, finalC: final };
}
