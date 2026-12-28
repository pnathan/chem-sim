// Shear-coupled motion of a Sigma5 (310)[001] symmetric tilt boundary in an EAM metal: opposite body forces along y on the two grains give a shear stress at the boundaries;
// the boundary position is tracked from centrosymmetry. Reports boundary velocity v and (with the coupling factor beta from geometry) the mobility M = v / (beta * sigma).
// usage: node scripts/gbShear.mjs <potential file> <element index> <T K> <sigma GPa> <ps> [W] [periodsY]
import fs from 'fs'; import zlib from 'zlib';
import { parseSetfl, EamMD } from '../src/model/eamMD.js';
import { buildSigma5 } from '../src/model/grainBoundary.js';
import { fireRelax } from '../src/model/interstitial.js';
import { INTERNAL_TIME_FS } from '../src/model/morseMD.js';
const [,, path, el, Tk, sigG, ps, Wa, pYa] = process.argv;
const T = +Tk, sigma = +sigG, runPs = +ps, W = +(Wa || 30), periodsY = +(pYa || 4);
const raw = fs.readFileSync(path), table = parseSetfl((path.endsWith('.gz') ? zlib.gunzipSync(raw) : raw).toString('utf8'));
const E = table.elements[+el], a = E.a0;
const { md, area, n } = buildSigma5(table, { element: +el, W, periodsY, cellsZ: 4, shift: [0.0, 0, 0] });
fireRelax(md, { fmax: 3e-3, maxIter: 3000 });
const EV_A3_PER_GPA = 1 / 160.21766;
const grain = new Int8Array(n);                // +1 grain 1 (x < W), -1 grain 2
const Lx0 = md.Lx; for (let i = 0; i < n; i++) grain[i] = md.x[3 * i] < Lx0 / 2 ? 1 : -1;
const N1 = grain.reduce((s, g) => s + (g > 0), 0);
const fy = sigma * EV_A3_PER_GPA * 2 * area / N1;     // eV/A per atom: stress at each boundary = f N1 / (2 area)
const base = md.computeForces.bind(md);
md.computeForces = function () { base(); for (let i = 0; i < n; i++) this.f[3 * i + 1] += grain[i] * fy; };
md.computeForces(); md.initVelocities(T);
// centrosymmetry parameter of every atom (12 nearest neighbours of fcc)
function csp() {
  const x = md.x, L = [md.Lx, md.Ly, md.Lz], rc2 = (1.2 * a / Math.SQRT2) ** 2, out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const nb = [];
    for (let j = 0; j < n; j++) if (j !== i) {
      let d = [0, 0, 0], r2 = 0; for (let m = 0; m < 3; m++) { let t = x[3 * j + m] - x[3 * i + m]; t -= L[m] * Math.round(t / L[m]); d[m] = t; r2 += t * t; }
      if (r2 < rc2) nb.push(d);
    }
    if (nb.length < 8) { out[i] = 1e3; continue; }
    const pairs = []; const used = new Set();
    for (let p = 0; p < nb.length; p++) { let best = 1e9, bq = -1; for (let q = 0; q < nb.length; q++) if (q !== p) { const s = [0, 1, 2].reduce((u, m) => u + (nb[p][m] + nb[q][m]) ** 2, 0); if (s < best) { best = s; bq = q; } } pairs.push(best); }
    pairs.sort((u, v) => u - v); out[i] = pairs.slice(0, 6).reduce((u, v) => u + v, 0) * 0.5;   // sum over ~6 pairs (each counted twice)
  }
  return out;
}
// Boundary x position near x = W (circular mean of x over high-csp atoms within the grain-1/grain-2 interface window)
const CSP_MIN_DECL = 0;
function boundaryX() {
  const c = csp(); let sx = 0, w = 0; const xc = md.Lx / 2;
  for (let i = 0; i < n; i++) if (c[i] > CSP_MIN && c[i] < 200 && Math.abs(md.x[3 * i] - xc) < 0.35 * md.Lx / 2) { sx += md.x[3 * i]; w++; }   // threshold: perfect 0, thermal ~0.1-0.4 A^2 at 800 K
  return w > 0 ? { x: sx / w, w } : { x: NaN, w: 0 };
}
const CSP_MIN = +(process.env.CSP_MIN || 4);
const dt = 0.2, psPerStep = (dt * INTERNAL_TIME_FS) / 1000, steps = Math.round(runPs / psPerStep), every = Math.round(2 / psPerStep);
if (process.env.HIST) { const c = csp(); const h = [0.5,1,2,4,8,16].map((t) => [t, c.filter((v) => v > t).length]); console.error('csp counts above', JSON.stringify(h), 'n', n); }
const series = [];
const t0 = Date.now();
for (let s = 0; s <= steps; s++) {
  md.step(dt, { Ttarget: T, tauT: 25 });
  if (s % every === 0) { const b = boundaryX(); series.push([s * psPerStep, b.x, b.w]); }
}
// linear fit of the boundary position and of the shear displacement of grain 1 relative to grain 2 is not needed: only the x position
const ok = series.filter((p) => Number.isFinite(p[1]) && p[2] > 5), N = ok.length;
const mt = ok.reduce((s, p) => s + p[0], 0) / N, mx = ok.reduce((s, p) => s + p[1], 0) / N;
const slope = ok.reduce((s, p) => s + (p[0] - mt) * (p[1] - mx), 0) / ok.reduce((s, p) => s + (p[0] - mt) ** 2, 0);   // A/ps = 100 m/s
const theta = 2 * Math.atan(1 / 3), beta = 2 * Math.tan(theta / 2);   // Sigma5(310): misorientation 36.87 deg; coupling factor 2 tan(theta/2)
console.log(JSON.stringify({ el: E.symbol, T, sigma_GPa: sigma, n, ps: runPs, wall_s: (Date.now() - t0) / 1000, points: N, v_m_per_s: slope * 100, beta, M_m4_per_Js_assuming_coupling: (slope * 100) / (beta * sigma * 1e9), series: series.map((p) => [+p[0].toFixed(1), +p[1].toFixed(2), p[2]]) }));
