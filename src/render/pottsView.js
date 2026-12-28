// Microscope view driven by the Potts grain-growth model (src/model/potts.js).
// On solidification the lattice is reset to the fine as-solidified state (every site its own orientation). While solid, grains coarsen at a rate
// set by a thermally activated boundary mobility, so the final grain size depends on how long the metal spent hot, i.e. on the thermal history.
//   MC steps per simulated second = K0 * exp(-Q / k * (1/T - 1/Tref)),  Tref = solidus (K).
// K0 is ASSUMED (0.5 MCS/s at the solidus). Q is passed in by the page: for metals with an atomic model it is 0.5 x the EAM vacancy self-diffusion energy (src/data/selfDiffusion.js), otherwise an assumed 0.8 eV. The grain-size SCALE is one lattice spacing = one starting grain; it is not tied to micrometres.
import { PottsGrains } from '../model/potts.js';

const K_B = 8.617333262e-5, K0 = 0.5, MAX_SWEEPS_PER_FRAME = 12;
const N = 96;

export function createPottsView(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = N; canvas.height = N;
  const img = ctx.createImageData(N, N);
  let g = new PottsGrains({ nx: N, ny: N, Q: 48, seed: 7 });
  let acc = 0, wasLiquid = true;
  const palette = Array.from({ length: 49 }, (_, i) => { const h = (i * 137.5) % 360; return hsl(h, 0.35, 0.42 + 0.12 * ((i * 7) % 3)); });

  function hsl(h, s, l) {
    const a = s * Math.min(l, 1 - l), f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
    return [f(0), f(8), f(4)];
  }
  function mobility(TK, TrefK, Q_EV) { return TK <= 0 ? 0 : K0 * Math.exp(-(Q_EV / K_B) * (1 / TK - 1 / TrefK)); }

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
  function stats() { return { mcs: g.mcs, grains: g.grainCount(), meanArea: g.meanArea() }; }
  return { update, draw, stats };
}
