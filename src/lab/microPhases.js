// Micrograph of the charge, drawn from the phase list it is given (no thermodynamics here).
// Matrix grains come from the Potts grain-growth model (src/model/potts.js), computed once. Grain boundaries are thin dark lines.
// Secondary solid phases take the boundaries first (films), then lamellae for large fractions, then interior particles for small
// ones; each covers an area equal to its fraction. Liquid is a calm uniform region, with no grains. A quenched matrix (MARTENSITE)
// is drawn as laths. The picture is illustrative: sizes are not calibrated and the lamellae are not a kinetic result.
import { PottsGrains } from '../model/potts.js';
import { mulberry32 } from '../util/rng.js';
import { phaseColour, hexToRgb } from './labCharts.js';

const N = 200;           // grid of the picture; drawn at device resolution with no smoothing
const MAX_SIDE = 480;    // CSS px
let grainCache = null, distCache = null;

function grainLabels() {
  if (!grainCache) {
    const g = new PottsGrains({ nx: N, ny: N, Q: 48, seed: 5 });
    g.run(36);
    grainCache = Uint8Array.from(g.s);
  }
  return grainCache;
}

// Distance (pixels) from each pixel to the nearest grain boundary, breadth-first from the boundary pixels.
function boundaryDistance(labels) {
  const dist = new Int16Array(N * N).fill(-1);
  const queue = new Int32Array(N * N);
  let head = 0, tail = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, q = labels[i];
    const edge = labels[y * N + ((x + 1) % N)] !== q || labels[((y + 1) % N) * N + x] !== q
      || labels[y * N + ((x + N - 1) % N)] !== q || labels[((y + N - 1) % N) * N + x] !== q;
    if (edge) { dist[i] = 0; queue[tail++] = i; }
  }
  while (head < tail) {
    const i = queue[head++], x = i % N, y = (i - x) / N;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const j = ((y + dy + N) % N) * N + ((x + dx + N) % N);
      if (dist[j] < 0) { dist[j] = dist[i] + 1; queue[tail++] = j; }
    }
  }
  return dist;
}

// Smooth random field in [0, 1]: the liquid regions and the calm liquid texture.
function smoothField(seed) {
  const rnd = mulberry32(seed);
  const waves = Array.from({ length: 4 }, () => ({
    kx: (1 + rnd() * 3) * 2 * Math.PI / N, ky: (1 + rnd() * 3) * 2 * Math.PI / N,
    px: rnd() * 6.28, py: rnd() * 6.28, a: 0.5 + rnd(),
  }));
  const f = new Float32Array(N * N);
  let lo = Infinity, hi = -Infinity;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let v = 0;
    for (const w of waves) v += w.a * Math.sin(w.kx * x + w.px) * Math.sin(w.ky * y + w.py);
    f[y * N + x] = v;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  for (let i = 0; i < f.length; i++) f[i] = (f[i] - lo) / (hi - lo);
  return f;
}

const shade = ([r, g, b], k) => [Math.min(255, r * k), Math.min(255, g * k), Math.min(255, b * k)];
const isLiquid = (p) => /^LIQUID/i.test(p.name);

// Caption for what is seen; the page shows it under the eyepiece.
function captionFor(phases, quenched) {
  const liquids = phases.filter(isLiquid), solids = phases.filter((p) => !isLiquid(p)).sort((a, b) => b.frac - a.frac);
  if (!solids.length) return 'liquid: no grains';
  const lab = (p) => p.label || p.name;
  if (quenched) return `quenched structure: ${solids.map((p) => `${lab(p)} ${Math.round(p.frac * 100)}%`).join(', ')}`;
  const second = solids.slice(1).map((p) => `${lab(p)} ${Math.round(p.frac * 100)}%`);
  return `${lab(solids[0])} grains${second.length ? `, with ${second.join(', ')} at the boundaries` : ''}${liquids.length ? '; liquid between the grains' : ''}`;
}

export function createMicroscope(canvas) {
  const ctx = canvas.getContext('2d');
  const off = document.createElement('canvas');
  off.width = N; off.height = N;
  const octx = off.getContext('2d');
  const img = octx.createImageData(N, N);
  const noise = smoothField(9);
  const rnd = mulberry32(31);
  const jitter = Float32Array.from({ length: N * N }, () => rnd());

  // phases: [{ name, label, frac }] for the current state (or the quench zone). Returns { legend, caption }.
  function draw({ phases = [], quenched = false }) {
    const liquids = phases.filter(isLiquid);
    const solids = phases.filter((p) => !isLiquid(p)).sort((a, b) => b.frac - a.frac);
    const matrix = solids[0] ?? null;
    const secondaries = solids.slice(1);
    const liqTotal = Math.min(1, liquids.reduce((a, p) => a + p.frac, 0));
    const cls = new Int8Array(N * N).fill(-1);      // -1 matrix, k>=0 secondary k, -2 / -3 liquids, -4 martensite laths
    const liqCount = Math.round(liqTotal * N * N);
    const sortedNoise = Float32Array.from(noise).sort();
    const liqThr = liqCount > 0 ? sortedNoise[N * N - liqCount] : 2;
    const liqIdx = [];
    for (let i = 0; i < N * N && liqCount > 0; i++) if (noise[i] >= liqThr) { cls[i] = -2; liqIdx.push(i); }
    if (liquids.length > 1 && liqIdx.length) {
      // the denser liquid (listed first) takes the lower part of the melt
      const share = liquids[0].frac / Math.max(1e-9, liqTotal);
      const vals = liqIdx.map((i) => noise[i]).sort((a, b) => a - b);
      const cut = vals[Math.min(vals.length - 1, Math.floor(share * vals.length))];
      for (const i of liqIdx) cls[i] = noise[i] <= cut ? -2 : -3;
    }
    if (!matrix) {
      // liquid only: a calm, uniform texture; no grains are drawn
      const rgb = hexToRgb(phaseColour('LIQUID', 0));
      const d = img.data;
      for (let i = 0; i < N * N; i++) {
        const k = 0.94 + 0.06 * noise[i];
        d[4 * i] = Math.min(255, rgb[0] * k); d[4 * i + 1] = Math.min(255, rgb[1] * k); d[4 * i + 2] = Math.min(255, rgb[2] * k); d[4 * i + 3] = 255;
      }
      return finish(phases, quenched, liquids, [], null);
    }
    const dist = distCacheOnce();
    const solidIdx = [];
    for (let i = 0; i < N * N; i++) if (cls[i] === -1) solidIdx.push(i);
    const taken = new Uint8Array(N * N);
    secondaries.forEach((p, k) => {
      const want = Math.round(p.frac * N * N);
      const lamellar = p.frac >= 0.2;
      const scored = [];
      for (const i of solidIdx) {
        if (taken[i]) continue;
        const x = i % N, y = (i - x) / N, d = dist[i];
        let s;
        if (lamellar) s = d * 0.3 + Math.sin((x * 0.6 + y * 0.8) * 0.9 + jitter[i] * 0.8);
        else if (p.frac < 0.05) s = d < 3 ? 1e6 : jitter[i] * 40;
        else s = d + jitter[i] * 0.8;
        scored.push([s, i]);
      }
      scored.sort((a, b) => a[0] - b[0]);
      for (const [, i] of scored.slice(0, want)) { taken[i] = 1; cls[i] = k; }
    });
    if (matrix.name === 'MARTENSITE') {
      // martensite matrix: laths, stripes whose angle changes from grain to grain
      for (let i = 0; i < N * N; i++) if (cls[i] === -1) cls[i] = -4;
    }
    return finish(phases, quenched, liquids, secondaries, { matrix, cls });

    function finish(list, q, liq, sec, mt) {
      const d = img.data;
      const lab = grainLabels();
      const matRGB = hexToRgb(matrix && matrix.name !== 'MARTENSITE' ? phaseColour(matrix.name) : phaseColour('MARTENSITE'));
      const secRGB = sec.map((p, k) => hexToRgb(phaseColour(p.name, k + 1)));
      const liqRGB = [hexToRgb(phaseColour('LIQUID', 0)), hexToRgb(phaseColour('LIQUID', 1))];
      const martRGB = hexToRgb(phaseColour('MARTENSITE'));
      const cls = mt ? mt.cls : new Int8Array(N * N).fill(-2);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x, c = cls[i], k = 4 * i;
        let rgb;
        if (c === -2 || c === -3) rgb = shade(liqRGB[c === -2 ? 0 : 1], 0.92 + 0.08 * noise[i]);
        else if (c === -4) {
          const a = ((lab[i] * 47) % 180) * Math.PI / 180;
          const s = Math.sin((x * Math.cos(a) + y * Math.sin(a)) * 1.3);
          rgb = shade(martRGB, s > 0 ? 1.0 : 0.72);
        } else if (c >= 0) rgb = shade(secRGB[c], 0.92 + 0.12 * jitter[i]);
        else {
          const edge = lab[y * N + ((x + 1) % N)] !== lab[i] || lab[((y + 1) % N) * N + x] !== lab[i];
          rgb = edge ? [14, 16, 22] : shade(matRGB, 0.86 + 0.24 * (((lab[i] * 37) % 17) / 17));
        }
        d[k] = rgb[0]; d[k + 1] = rgb[1]; d[k + 2] = rgb[2]; d[k + 3] = 255;
      }
      octx.putImageData(img, 0, 0);
      paint();
      const legend = list.map((p, k) => ({
        name: p.name, label: p.label || p.name,
        colour: isLiquid(p) ? phaseColour('LIQUID', liq.indexOf(p)) : (p === matrix ? phaseColour(p.name) : phaseColour(p.name, k + 1)),
        frac: p.frac,
      }));
      return { legend, caption: captionFor(list, q) };
    }
  }

  // Boundary distances are computed once from the grains.
  function distCacheOnce() {
    if (!distCache) distCache = boundaryDistance(grainLabels());
    return distCache;
  }

  // Sharp at device resolution: a square of up to MAX_SIDE CSS px, with the eyepiece mask.
  function paint() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const css = Math.min(MAX_SIDE, canvas.clientWidth || MAX_SIDE, canvas.clientHeight || MAX_SIDE);
    const side = Math.round(css * dpr);
    if (canvas.width !== side || canvas.height !== side) { canvas.width = side; canvas.height = side; }
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#05070b';
    ctx.fillRect(0, 0, side, side);
    ctx.save();
    ctx.beginPath();
    ctx.arc(side / 2, side / 2, side / 2 - 3 * dpr, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(off, 0, 0, side, side);
    ctx.restore();
    ctx.strokeStyle = '#2a3344';
    ctx.lineWidth = 3 * dpr;
    ctx.beginPath();
    ctx.arc(side / 2, side / 2, side / 2 - 1.5 * dpr, 0, Math.PI * 2);
    ctx.stroke();
  }

  return { draw, paint };
}
