// Fe-C enthalpy and liquid fraction from the CALPHAD table (src/data/feCEnthalpy.js): bilinear interpolation in composition and temperature; temperature from enthalpy by bisection.
// kJ/kg, zero at 25 C at each composition. Above 1700 C the last slope is extended (liquid heat capacity).
import { FEC_TABLE as T } from '../data/feCEnthalpy.js';

const loc = (arr, v) => { const n = arr.length; if (v <= arr[0]) return [0, 0, 0]; if (v >= arr[n - 1]) return [n - 1, n - 1, 0]; let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (arr[m] <= v) lo = m; else hi = m; } return [lo, hi, (v - arr[lo]) / (arr[hi] - arr[lo])]; };
function bil(table, x, TC) {
  const [xi, xj, xf] = loc(T.xs, x), [ti, tj, tf] = loc(T.Ts, TC);
  const row = (r) => table[r][ti] * (1 - tf) + table[r][tj] * tf;
  return row(xi) * (1 - xf) + row(xj) * xf;
}
const last = T.Ts.length - 1;
export function tableEnthalpy(TC, x) {
  if (TC <= T.Ts[0]) return bil(T.H, x, T.Ts[0]) + 0.46 * (TC - T.Ts[0]);          // below 25 C: ~0.46 kJ/kg/K
  if (TC <= T.Ts[last]) return bil(T.H, x, TC);
  const slope = (bil(T.H, x, T.Ts[last]) - bil(T.H, x, T.Ts[last - 1])) / (T.Ts[last] - T.Ts[last - 1]);
  return bil(T.H, x, T.Ts[last]) + slope * (TC - T.Ts[last]);
}
// Inverse by binary search on a cached 0.5 C grid per composition (the furnace and the quench solver invert the table millions of times at fixed composition).
const inverseCache = new Map();
function inverseFor(x) {
  let o = inverseCache.get(x);
  if (!o) {
    if (inverseCache.size > 24) inverseCache.clear();
    const n = Math.round((T.Ts[last] - T.Ts[0]) / 0.5) + 1, Hs = new Float64Array(n);
    for (let i = 0; i < n; i++) Hs[i] = bil(T.H, x, T.Ts[0] + 0.5 * i);
    o = { Hs, T0: T.Ts[0], n }; inverseCache.set(x, o);
  }
  return o;
}
export function tableTemperature(H, x) {
  const { Hs, T0, n } = inverseFor(x), hLo = Hs[0], hHi = Hs[n - 1];
  if (H <= hLo) return T.Ts[0] + (H - hLo) / 0.46;
  if (H >= hHi) { const slope = (hHi - Hs[n - 21]) / 10; return T.Ts[last] + (H - hHi) / slope; }
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (Hs[m] <= H) lo = m; else hi = m; }
  const d = Hs[hi] - Hs[lo];
  return T0 + 0.5 * (lo + (d > 0 ? (H - Hs[lo]) / d : 0));
}
export function tableLiquidFraction(TC, x) { return Math.min(1, Math.max(0, bil(T.liq, x, Math.min(Math.max(TC, T.Ts[0]), T.Ts[last])))); }
export const FEC_TABLE_RANGE = { xMax: T.xs[T.xs.length - 1], TMax: T.Ts[last] };

// Retained (undercooled) austenite: no transformation heat. Valid 25-1100 C; used by the quench solver.
import { FEC_GAMMA_TABLE as G } from '../data/feCGammaEnthalpy.js';
const gloc = loc;
function gbil(x, TC) {
  const [xi, xj, xf] = gloc(G.xs, x), [ti, tj, tf] = gloc(G.Ts, TC);
  const row = (r) => G.H[r][ti] * (1 - tf) + G.H[r][tj] * tf;
  return row(xi) * (1 - xf) + row(xj) * xf;
}
const glast = G.Ts.length - 1;
export function gammaEnthalpy(TC, x) {
  if (TC <= G.Ts[0]) return gbil(x, G.Ts[0]) + 0.46 * (TC - G.Ts[0]);
  if (TC <= G.Ts[glast]) return gbil(x, TC);
  return gbil(x, G.Ts[glast]) + ((gbil(x, G.Ts[glast]) - gbil(x, G.Ts[glast - 1])) / 10) * (TC - G.Ts[glast]);
}
const ginv = new Map();
export function gammaTemperature(H, x) {
  let o = ginv.get(x);
  if (!o) { if (ginv.size > 24) ginv.clear(); const n = Math.round((G.Ts[glast] - G.Ts[0]) / 0.5) + 1, Hs = new Float64Array(n); for (let i = 0; i < n; i++) Hs[i] = gbil(x, G.Ts[0] + 0.5 * i); o = { Hs, n }; ginv.set(x, o); }
  const { Hs, n } = o;
  if (H <= Hs[0]) return G.Ts[0] + (H - Hs[0]) / 0.46;
  if (H >= Hs[n - 1]) return G.Ts[glast] + (H - Hs[n - 1]) / ((Hs[n - 1] - Hs[n - 21]) / 10);
  let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (Hs[m] <= H) lo = m; else hi = m; }
  const d = Hs[hi] - Hs[lo]; return G.Ts[0] + 0.5 * (lo + (d > 0 ? (H - Hs[lo]) / d : 0));
}
