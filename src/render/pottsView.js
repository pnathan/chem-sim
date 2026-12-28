// Microscope view driven by the Potts grain-growth model (src/model/potts.js).
// On solidification the lattice is reset to the fine as-solidified state (every site its own orientation). While solid, grains coarsen at a rate
// set by a thermally activated boundary mobility, so the final grain size depends on how long the metal spent hot, i.e. on the thermal history.
//   MC steps per simulated second = K0 * exp(-Q / k * (1/T - 1/Tref)),  Tref = solidus (K).
// Time scale (2026-12-28): the mobility of an ideal pure Cu Sigma5 boundary at 1000 K was computed atomistically (M = 2e-7 m4/(J s), LAMMPS fix orient/eco, MILESTONES.md) and the boundary energy is 0.905 J/m2 (src/model/grainBoundary.js);
// one MCS lasts tau = kP a^2 / (2 pi M gamma) with kP = 0.73 sites^2/MCS (measured on this lattice) and a = 10 um per site. Real metal is slowed by solute/impurity drag: the factor DRAG (default 3e-6, ASSUMED, chosen so that a 10 um grain
// doubles its area in about 10 minutes at 1000 K, a typical annealing time) multiplies M. Other metals reuse the copper boundary mobility: not derived for them. Q is passed in by the page: for metals with an atomic model it is 0.5 x the EAM vacancy self-diffusion energy (src/data/selfDiffusion.js), otherwise an assumed 0.8 eV. The grain-size SCALE is one lattice spacing = one starting grain; it is not tied to micrometres.
import { PottsGrains } from '../model/potts.js';

const K_B = 8.617333262e-5, MAX_SWEEPS_PER_FRAME = 12;
export const M_ATOMISTIC = 2e-7, GAMMA_GB = 0.905, K_P = 0.73, SITE_M = 10e-6, T_REF_K = 1000;
export const DRAG_DEFAULT = 3e-6;
export const mcsPerSecondAtRef = (drag) => drag * 2 * Math.PI * M_ATOMISTIC * GAMMA_GB / (K_P * SITE_M * SITE_M);   // at 1000 K
const N = 96;

export function createPottsView(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = N; canvas.height = N;
  const img = ctx.createImageData(N, N);
  let g = new PottsGrains({ nx: N, ny: N, Q: 48, seed: 7 });
  let acc = 0, wasLiquid = true, drag = DRAG_DEFAULT;
  const palette = Array.from({ length: 49 }, (_, i) => { const h = (i * 137.5) % 360; return hsl(h, 0.35, 0.42 + 0.12 * ((i * 7) % 3)); });

  function hsl(h, s, l) {
    const a = s * Math.min(l, 1 - l), f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
    return [f(0), f(8), f(4)];
  }
  function mobility(TK, TrefK, Q_EV) { return TK <= 0 ? 0 : mcsPerSecondAtRef(drag) * Math.exp(-(Q_EV / K_B) * (1 / TK - 1 / T_REF_K)); }

  // simSeconds: elapsed simulated time this frame; TK bench temperature; TrefK solidus; liquid: whether the charge is liquid.
  function update({ simSeconds, TK, TrefK, liquid, QgbEV = 0.8 }) {
    if (liquid) { if (!wasLiquid || acc !== 0) { g.randomise(); acc = 0; } wasLiquid = true; return; }
    wasLiquid = false;
    acc += simSeconds * mobility(TK, TrefK, QgbEV);
    let n = Math.min(MAX_SWEEPS_PER_FRAME, Math.floor(acc));
    acc = Math.min(acc - n, 1e3);
    if (acc > MAX_SWEEPS_PER_FRAME) acc = MAX_SWEEPS_PER_FRAME;
    g.run(n);
  }
  function draw(label) {
    const s = g.s, d = img.data;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, q = s[i];
      const edge = s[y * N + (x + 1) % N] !== q || s[((y + 1) % N) * N + x] !== q;
      const c = palette[q], k = (i << 2);
      d[k] = edge ? 20 : c[0]; d[k + 1] = edge ? 22 : c[1]; d[k + 2] = edge ? 30 : c[2]; d[k + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }
  function setDrag(v) { drag = v; }
  function getDrag() { return drag; }
  function stats() { return { mcs: g.mcs, grains: g.grainCount(), meanArea: g.meanArea() }; }
  return { update, draw, stats, setDrag, getDrag };
}
