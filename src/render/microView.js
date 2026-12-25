// Microscope view: an illustrative 2D section of a polycrystal.
// Grains are a Voronoi tessellation of random seeds (nearest-seed raster).
// Inputs come from the bench: the phase state (austenite, or the transformed
// ferrite/pearlite mix from the lever rule) and a grain count from a cooling-rate
// trend. The grain-size law is qualitative and NOT calibrated to measured
// microstructures; see README.md.
import { mulberry32 } from '../util/rng.js';
import { randomRotation, lamellaAngle } from '../model/materialState.js';

const N_PX = 260;

// Grain count from cooling rate (K/s). Illustrative trend: faster cooling gives
// more nuclei and finer grains. Not a calibrated relation.
export function grainCountFromRate(rateKs) {
  const r = Math.max(0.05, rateKs);
  return Math.round(18 + 22 * Math.log10(1 + 10 * r));
}

export function createMicroView(canvas) {
  const ctx = canvas.getContext('2d');
  let seedKey = null, owner = null, seeds = null, orient = null;

  function ensureGrains(n, seed) {
    const key = `${n}:${seed}`;
    if (key === seedKey) return;
    seedKey = key;
    const rnd = mulberry32(seed);
    seeds = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { seeds[2 * i] = rnd() * N_PX; seeds[2 * i + 1] = rnd() * N_PX; }
    // Each grain gets a crystal orientation; its pearlite lamellae follow a {110} normal of that lattice.
    orient = new Float32Array(n);
    for (let i = 0; i < n; i++) orient[i] = lamellaAngle(randomRotation(rnd(), rnd(), rnd()));
    owner = new Uint16Array(N_PX * N_PX);
    for (let y = 0; y < N_PX; y++) for (let x = 0; x < N_PX; x++) {
      let best = Infinity, bi = 0;
      for (let i = 0; i < n; i++) {
        const dx = seeds[2 * i] - x, dy = seeds[2 * i + 1] - y, d = dx * dx + dy * dy;
        if (d < best) { best = d; bi = i; }
      }
      owner[y * N_PX + x] = bi;
    }
  }

  // opts: { mode: 'liquid'|'austenite'|'transformed', grains, ferriteFrac, spacingPx, seed, label }
  function draw(opts) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0b0f16'; ctx.fillRect(0, 0, w, h);

    if (opts.mode === 'liquid') {
      ctx.fillStyle = '#e8a060';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#2a1408'; ctx.font = '13px system-ui, sans-serif';
      ctx.fillText('Liquid: no grains', 12, 20);
      return;
    }

    ensureGrains(opts.grains, opts.seed ?? 1);
    const n = opts.grains;
    // Grain colour: austenite is one uniform tone with per-grain shading; transformed grains
    // are assigned ferrite (proeutectoid, light) or pearlite (dark, lamellar) by the lever-rule fraction.
    const isFerrite = new Uint8Array(n);
    if (opts.mode === 'transformed') {
      const rnd = mulberry32((opts.seed ?? 1) + 17);
      const order = [...Array(n).keys()].sort(() => rnd() - 0.5);
      const nF = Math.round(opts.ferriteFrac * n);
      for (let k = 0; k < nF; k++) isFerrite[order[k]] = 1;
    }

    const img = ctx.createImageData(N_PX, N_PX);
    const d = img.data;
    const spacing = Math.max(1.5, opts.spacingPx ?? 4);
    for (let y = 0; y < N_PX; y++) for (let x = 0; x < N_PX; x++) {
      const g = owner[y * N_PX + x];
      let r, gg, b;
      if (opts.mode === 'polycrystal') {
        const shade = 0.7 + 0.25 * ((g * 37) % 7) / 7;
        r = 170 * shade; gg = 175 * shade; b = 182 * shade;
      } else if (opts.mode === 'austenite') {
        const shade = 0.82 + 0.12 * ((g * 37) % 7) / 7;
        r = 150 * shade; gg = 170 * shade; b = 200 * shade;
      } else if (isFerrite[g]) {
        const shade = 0.85 + 0.1 * ((g * 53) % 5) / 5;
        r = 205 * shade; gg = 205 * shade; b = 190 * shade;
      } else {
        // pearlite: lamellae at the grain's orientation, spacing set by undercooling
        const th = orient[g];
        const s = (x * Math.cos(th) + y * Math.sin(th)) / spacing;
        const dark = (Math.floor(s) & 1) === 0;
        r = dark ? 60 : 130; gg = dark ? 60 : 130; b = dark ? 70 : 140;
      }
      // grain boundaries: darken a pixel whose right or lower neighbour has a different owner
      const right = x + 1 < N_PX ? owner[y * N_PX + x + 1] : g;
      const down = y + 1 < N_PX ? owner[(y + 1) * N_PX + x] : g;
      if (right !== g || down !== g) { r *= 0.35; gg *= 0.35; b *= 0.35; }
      const k = (y * N_PX + x) * 4;
      d[k] = r; d[k + 1] = gg; d[k + 2] = b; d[k + 3] = 255;
    }
    const off = document.createElement('canvas');
    off.width = N_PX; off.height = N_PX;
    off.getContext('2d').putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    const side = Math.min(w, h) - 8;
    ctx.drawImage(off, 4, 4, side, side);

    // Scale bar and caption: the bar length is in micrometres of an assumed field of view.
    const fovUm = 200;
    const barPx = side * (50 / fovUm);
    ctx.fillStyle = '#e6ebf5'; ctx.fillRect(12, side - 4, barPx, 3);
    ctx.font = '11px system-ui, sans-serif'; ctx.fillText('50 µm (illustrative)', 12, side - 8);
    if (opts.label) {
      const tw = ctx.measureText(opts.label).width;
      ctx.fillStyle = 'rgba(6,8,12,0.75)'; ctx.fillRect(6, 4, tw + 12, 18);
      ctx.fillStyle = '#e6ebf5'; ctx.fillText(opts.label, 12, 17);
    }
  }

  return { draw };
}
