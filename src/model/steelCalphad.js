// Critical temperatures of steels from CALPHAD thermodynamics (tables precomputed from the MatCalc open steel database, see src/data/steelCalphad.js).
// The base curves are Fe-C alone; the effect of each alloying element is the CALPHAD-computed shift at the same carbon content, interpolated bilinearly in carbon and content, and the effects of
// several elements are ADDED (interactions between alloying elements are not computed). Valid for 0.02-1.4 wt% C and up to 3 wt% of each element; cells with detection artefacts are excluded.
import { STEEL_CALPHAD as T } from '../data/steelCalphad.js';

const KEYS = { a1: 'a1', aEnd: 'a_end', solidus: 'solidus', liquidus: 'liquidus' };
function locate(arr, x) { const n = arr.length; if (x <= arr[0]) return [0, 0, 0]; if (x >= arr[n - 1]) return [n - 1, n - 1, 0]; let i = 0; while (arr[i + 1] < x) i++; return [i, i + 1, (x - arr[i]) / (arr[i + 1] - arr[i])]; }
function baseAt(key, C) { const [i, j, f] = locate(T.C, C); return T.base[key][i] * (1 - f) + T.base[key][j] * f; }
// shift of one element: wt grid starts at 0 (zero shift) then T.wt
function shiftAt(X, key, C, w) {
  if (!(w > 0)) return 0;
  const [ci, cj, cf] = locate(T.C, C), wts = [0, ...T.wt];
  const [wi, wj, wf] = locate(wts, w);
  const val = (c, k) => (k === 0 ? 0 : T.shift[X][key][c][k - 1]);
  const corners = [[ci, wi, (1 - cf) * (1 - wf)], [ci, wj, (1 - cf) * wf], [cj, wi, cf * (1 - wf)], [cj, wj, cf * wf]];
  let s = 0;
  for (const [c, k, wgt] of corners) { if (wgt === 0) continue; const v = val(c, k); if (v === null) return null; s += wgt * v; }
  return s;
}
export function criticalTemperatures({ C = 0, Mn = 0, Cr = 0, Ni = 0, Si = 0, Mo = 0 }) {
  const out = { inRange: C >= T.C[0] && C <= T.C[T.C.length - 1] && Mn <= 3 && Cr <= 3 && Ni <= 3 && Si <= 3 && Mo <= 3, unavailable: [] };
  const els = { MN: Mn, CR: Cr, NI: Ni, SI: Si, MO: Mo };
  for (const [name, key] of Object.entries(KEYS)) {
    let v = baseAt(key, Math.min(Math.max(C, T.C[0]), T.C[T.C.length - 1]));
    for (const [X, w] of Object.entries(els)) {
      const s = shiftAt(X, key, Math.min(Math.max(C, T.C[0]), T.C[T.C.length - 1]), Math.min(w, 3));
      if (s === null) { out.unavailable.push(`${X} (${name})`); v = null; break; }
      v += s;
    }
    out[name] = v;
  }
  return out;
}
