// Quenching a round steel bar: radial heat conduction in an infinite cylinder with a temperature-dependent surface heat-transfer coefficient h(T_surface) for the quenchant.
//   rho c dT/dt = (1/r) d/dr ( r k dT/dr ),   -k dT/dr = h(T_s) (T_s - T_medium) at the surface, symmetry at the axis. Enthalpy form (c from the Fe-C heat-capacity model of furnace.js).
// STATUS of the inputs: conduction is standard; the surface coefficients are TYPICAL boiling-curve shapes recalled from the quenching literature (order-of-magnitude, vapour-film / nucleate-boiling / convection regimes), NOT
// a measurement of a particular bath (the water and brine curves were scaled so that their Grossmann severity matches the textbook values, which are recalled, not re-verified); real values depend on agitation, surface condition, bar size and bath temperature. Still air is computed: radiation (emissivity 0.8 oxidised steel) + 10 W/m2K natural convection.
// k(T) for a 0.8 wt% C steel is a recalled typical curve. The heat of the austenite decomposition (about 80 kJ/kg) is NOT added back after transformation. The Grossmann severity of each quenchant (H = h_eff / 2k) is compared with textbook values in tests.
import { gammaEnthalpy, gammaTemperature } from './feCTable.js';

const SIGMA = 5.670374419e-8;
const lerp = (tab, T) => { if (T <= tab[0][0]) return tab[0][1]; for (let i = 0; i < tab.length - 1; i++) if (T <= tab[i + 1][0]) return tab[i][1] + ((tab[i + 1][1] - tab[i][1]) * (T - tab[i][0])) / (tab[i + 1][0] - tab[i][0]); return tab[tab.length - 1][1]; };
const sortedAsc = (tab) => tab.slice().sort((a, b) => a[0] - b[0]);

// run length (s) that lets a 25-100 mm bar reach the bath temperature, per quenchant
export const QUENCH_RUN_S = { airStill: 3600, airFan: 1800, oil: 400, oilFast: 400, water: 150, brine: 150 };
export const QUENCHANTS = {
  airStill: { label: 'Still air', TmediumC: 20, h: (Ts, Tm) => { const T = Ts + 273.15, Ta = Tm + 273.15; return 10 + 0.8 * SIGMA * (T * T + Ta * Ta) * (T + Ta); }, textbookH: [0.01, 0.05], note: 'radiation (emissivity 0.8) plus 10 W/m2K natural convection: computed' },
  airFan: { label: 'Forced air (fan)', TmediumC: 20, h: (Ts, Tm) => { const T = Ts + 273.15, Ta = Tm + 273.15; return 50 + 0.8 * SIGMA * (T * T + Ta * Ta) * (T + Ta); }, textbookH: [0.02, 0.1], note: 'radiation plus about 50 W/m2K forced convection (typical)' },
  oilFast: { label: 'Fast quench oil (60 C, still; calibrated to a cooling-curve test)', TmediumC: 60, tab: sortedAsc([[20, 200], [100, 250], [200, 300], [300, 330], [347, 420], [400, 1150], [470, 3000], [540, 5400], [600, 2600], [680, 900], [850, 700]]), textbookH: [0.3, 0.9], note: 'CALIBRATED (a fit, not a prediction) to the ASTM D6200-type probe data of MacKenzie 2017, Table 3: 12.5 mm Inconel 600 probe, 850 C, oil at 60 C, no agitation: max cooling rate 94.6 (86-103) C/s at 596 C, 5.9 C/s at 300 C, 6.8 / 10.5 / 45.7 s to 600 / 400 / 200 C' },
  oil: { label: 'Slow quench oil (60 C, mild agitation)', TmediumC: 60, tab: sortedAsc([[850, 400], [700, 700], [550, 1000], [400, 900], [300, 600], [200, 350], [100, 250], [20, 150]]), textbookH: [0.15, 0.5], note: 'typical mineral-oil boiling curve' },
  // Measured on a steel probe (Hasan et al. 2011, Cambridge), Fig. 3b, read off the plot by eye: about +/-15 %. The 20 C end and the values above 800 C are assumed.
  water: { label: 'Bucket of water (20 C, still)', TmediumC: 20, tab: sortedAsc([[20, 800], [100, 2000], [200, 3000], [375, 4400], [600, 3500], [800, 1000], [1000, 1000]]), textbookH: [0.7, 1.6], note: 'measured on a steel probe, Hasan et al. 2011 (Cambridge), Fig. 3b, read off the plot by eye, about +/-15 %; the 20 C end and values above 800 C are assumed' },
  brine: { label: 'Brine (10 % NaCl, 20 C)', TmediumC: 20, tab: sortedAsc([[850, 2500], [700, 4000], [550, 6000], [400, 7000], [300, 6500], [200, 5000], [100, 2500], [20, 1200]]), textbookH: [1.5, 3.5], note: 'brine breaks the vapour blanket; scaled to the textbook severity (about 2 per inch)' },
};
for (const q of Object.values(QUENCHANTS)) if (q.tab) q.h = (Ts) => lerp(q.tab, Ts);

// recalled typical thermal conductivity of 0.8 wt% C steel, W/(m K), by temperature in C
const K_TAB = [[20, 46], [200, 43], [400, 38], [600, 32], [800, 27], [1000, 27], [1200, 29]];
export const steelK = (T) => lerp(K_TAB, T);
export const STEEL_RHO = 7800;
// Enthalpy of RETAINED austenite from the CALPHAD table (no transformation heat: in a quench austenite is undercooled and transforms later, so the equilibrium A1 arrest must not appear). The heat released by the later
// transformation (about 80 kJ/kg for pearlite) is not added back.
const DEFAULT_PROPS = (x) => ({ k: steelK, rho: STEEL_RHO, H: (T) => gammaEnthalpy(T, x), T: (H) => gammaTemperature(H, x) });

// Simulate; returns arrays sampled every `sampleS` seconds.
export function simulateQuench({ radius_m = 0.0125, quenchant = 'water', T0C = 850, x = 0.8, dtS = 0.004, tEndS = 120, nodes = 30, sampleS = 0.25, props = null, hOverride = null, TmediumC = null } = {}) {
  const Q = typeof quenchant === 'string' ? QUENCHANTS[quenchant] : quenchant, P = props || DEFAULT_PROPS(x);
  const Tmed = TmediumC ?? Q.TmediumC, hf = hOverride || Q.h;
  const N = nodes, dr = radius_m / N, r = Array.from({ length: N + 1 }, (_, i) => i * dr);
  const H = new Float64Array(N + 1).fill(P.H(T0C) * P.rho * 1000);   // J/m3 (H in kJ/kg -> J/kg -> J/m3)
  const T = new Float64Array(N + 1).fill(T0C), out = { t: [], surface: [], mid: [], center: [], h: [] };
  // explicit scheme: keep the step below 0.4 dr^2 / alpha_max (alpha = k / (rho c)) so thin bars do not go unstable
  let kMax = 0; for (let Tq = Math.min(Tmed, T0C); Tq <= Math.max(Tmed, T0C); Tq += 25) kMax = Math.max(kMax, P.k(Tq));
  const cMin = (P.H(100) - P.H(25)) / 75 * 1000 * P.rho;                     // volumetric heat capacity J/(m3 K) at low temperature (smallest)
  const dtStable = (0.4 * dr * dr) / (kMax / Math.max(cMin, 1e5));
  if (dtS > dtStable) dtS = dtStable;
  const sampleEvery = Math.max(1, Math.round(sampleS / dtS));
  for (let step = 0; step <= Math.round(tEndS / dtS); step++) {
    if (step % sampleEvery === 0) { out.t.push(step * dtS); out.surface.push(T[N]); out.mid.push(T[N >> 1]); out.center.push(T[0]); out.h.push(hf(T[N], Tmed)); }
    // fluxes through the faces between nodes i and i+1 (area per unit length 2 pi r_face)
    const dHdt = new Float64Array(N + 1);
    for (let i = 0; i < N; i++) {
      const rf = r[i] + 0.5 * dr, kf = 0.5 * (P.k(T[i]) + P.k(T[i + 1])), q = -kf * (T[i + 1] - T[i]) / dr;     // W/m2 outward (positive when T falls outward)
      const flux = q * rf;                                                            // per radian
      dHdt[i] -= flux; dHdt[i + 1] += flux;
    }
    dHdt[N] -= hf(T[N], Tmed) * (T[N] - Tmed) * r[N];                                  // surface loss per radian
    // control-volume "areas" per radian: centre cell r in [0, dr/2], interior cells r_i dr, surface cell half cell
    for (let i = 0; i <= N; i++) {
      const vol = i === 0 ? (dr / 2) ** 2 / 2 : i === N ? r[N] * (dr / 2) - (dr / 2) ** 2 / 2 * 0 : r[i] * dr;   // area per radian: integral of r dr
      const area = i === 0 ? (dr * dr) / 8 : i === N ? (r[N] * dr) / 2 - (dr * dr) / 8 : r[i] * dr;
      H[i] += (dHdt[i] / area) * dtS; T[i] = P.T(H[i] / (P.rho * 1000));
    }
  }
  out.dr = dr; out.TmediumC = Tmed; return out;
}
// Effective surface coefficient over the hardening range (800 -> 300 C), averaged over temperature (simple mean on a 10 C grid), and the Grossmann severity H = h / (2 k) in 1/inch.
export function effectiveH(quenchant) {
  const Q = typeof quenchant === 'string' ? QUENCHANTS[quenchant] : quenchant; let s = 0, n = 0;
  for (let T = 300; T <= 800; T += 10) { s += Q.h(T, Q.TmediumC); n++; }
  const h = s / n, k = 32;      // thermal conductivity near 600 C (W/mK)
  return { h_W_m2K: h, grossmannH_per_inch: (h / (2 * k)) / 39.37 };
}
