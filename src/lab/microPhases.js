// Micrograph of the charge, drawn from the phase list it is given (no thermodynamics here).
// Prior grains: a Voronoi tessellation of jittered seeds, about GRAIN_ACROSS across the view (a picture, not a measurement).
// Area fractions are exact pixel counts. Order of placement: liquid (smooth pools), then secondary solids in three
// morphologies, then the matrix takes what is left:
//   films and islands: rounded islands and films along the prior grain boundaries (copper-rich, ferrite, cementite, ...);
//   lamellar: fine parallel lamellae in the grain interiors, direction changing from grain to grain (pearlite, bainite);
//   graphite: short dark flakes at random;
//   retained austenite: thin films between the martensite laths, when the matrix is martensite.
// Martensite matrix: laths in packets of parallel laths inside each prior grain. Other matrices: flat grains with dark boundaries.
import { mulberry32 } from '../util/rng.js';
import { phaseColour, hexToRgb, richOfKey } from './labCharts.js';

const N = 200;             // grid of the picture; drawn at device resolution with no smoothing
const MAX_SIDE = 480;      // CSS px
const GRAIN_ACROSS = 22;   // prior grains across the view
const LATH_PERIOD = 5.0;   // px between laths
const BOUNDARY = [14, 16, 22];
let cache = null;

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

// Smooth random field in [0, 1]. mul sets the feature size (1: the view-scale pools, 3: islands of tens of px).
function smoothField(seed, mul = 1) {
  const rnd = mulberry32(seed);
  const waves = Array.from({ length: 4 }, () => ({
    kx: (1 + rnd() * 3) * mul * 2 * Math.PI / N, ky: (1 + rnd() * 3) * mul * 2 * Math.PI / N,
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

// Prior grains (Voronoi of jittered seeds, nearest seed searched in the 3x3 cells around each pixel).
function buildGrains() {
  if (cache) return cache;
  const rnd = mulberry32(5);
  const S = N / GRAIN_ACROSS, cw = GRAIN_ACROSS + 2;
  const sx = new Float64Array(cw * cw), sy = new Float64Array(cw * cw);
  for (let j = -1; j <= GRAIN_ACROSS; j++) for (let i = -1; i <= GRAIN_ACROSS; i++) {
    const k = (j + 1) * cw + (i + 1);
    sx[k] = (i + 0.15 + 0.7 * rnd()) * S;
    sy[k] = (j + 0.15 + 0.7 * rnd()) * S;
  }
  const label = new Uint16Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const ci = Math.floor(x / S), cj = Math.floor(y / S);
    let best = Infinity, arg = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const a = cj + 1 + dy, b = ci + 1 + dx;
      if (a < 0 || b < 0 || a >= cw || b >= cw) continue;
      const k = a * cw + b, d = (sx[k] - x) ** 2 + (sy[k] - y) ** 2;
      if (d < best) { best = d; arg = k; }
    }
    label[y * N + x] = arg;
  }
  const grainAngle = Float64Array.from({ length: cw * cw }, () => rnd() * Math.PI);
  cache = { label, dist: boundaryDistance(label), grainAngle, S };
  return cache;
}

const hash01 = (a, b) => { let h = (a * 73856093) ^ (b * 19349663); h = Math.imul(h ^ (h >>> 13), 0x5bd1e995); return ((h >>> 0) % 10000) / 10000; };

// Lath direction and phase for a martensite pixel: packets of parallel laths, one orientation per packet inside a grain.
function lathOf(x, y, g, grainAngle, S) {
  const a = grainAngle[g];
  const proj = x * Math.cos(a) + y * Math.sin(a);
  const packet = ((Math.floor(proj / (S * 0.55)) % 3) + 3) % 3;
  const th = hash01(g + 1, packet + 7) * Math.PI;
  const u = x * Math.cos(th) + y * Math.sin(th);
  const ph = ((u / LATH_PERIOD) % 1 + 1) % 1;
  return { ph, packet: g * 3 + packet };
}

const isLiquid = (p) => /^LIQUID/i.test(p.name);
const lab = (p) => p.label || p.name;

// Caption for what is seen; the page shows it under the eyepiece.
function captionFor(phases, quenched) {
  const liquids = phases.filter(isLiquid), solids = phases.filter((p) => !isLiquid(p)).sort((a, b) => b.frac - a.frac);
  if (!solids.length) return 'liquid: no grains';
  if (quenched) return `quenched structure: ${solids.map((p) => `${lab(p)} ${Math.round(p.frac * 100)}%`).join(', ')}`;
  const second = solids.slice(1).map((p) => `${lab(p)} ${Math.round(p.frac * 100)}%`);
  return `${lab(solids[0])} grains${second.length ? `, with ${second.join(', ')} on the grain boundaries and in the grains` : ''}${liquids.length ? '; liquid between the grains' : ''}`;
}

// Morphology of a secondary phase from its name and label.
function morphOf(p, matrixIsMart) {
  const s = `${p.name} ${p.label || ''}`.toUpperCase();
  if (/GRAPH/.test(s)) return 'graphite';
  if (/PEARL|BAINIT/.test(s)) return 'lamellar';
  if (/RETAINED/.test(s) && matrixIsMart) return 'retained';
  return 'film';
}

export function createMicroscope(canvas) {
  const ctx = canvas.getContext('2d');
  const off = document.createElement('canvas');
  off.width = N; off.height = N;
  const octx = off.getContext('2d');
  const img = octx.createImageData(N, N);
  const noise = smoothField(9);
  const islandNoise = smoothField(21, 3);

  // phases: [{ name, label, frac, key, k }] for the current state (or the quench zone). Returns { legend, caption }.
  function draw({ phases = [], quenched = false }) {
    const G = buildGrains();
    const liquids = phases.filter(isLiquid);
    const solids = phases.filter((p) => !isLiquid(p)).sort((a, b) => b.frac - a.frac);
    const matrix = solids[0] ?? null;
    const secondaries = solids.slice(1);
    const N2 = N * N;
    const liqTotal = Math.min(1, liquids.reduce((a, p) => a + p.frac, 0));
    const cls = new Int16Array(N2).fill(-1);      // -1 matrix, k>=0 solid phase index in solids, -2/-3 liquids
    const liqCount = Math.round(liqTotal * N2);
    const sorted = Float32Array.from(noise).sort();
    const liqThr = liqCount > 0 ? sorted[N2 - liqCount] : 2;
    const liqIdx = [];
    for (let i = 0; i < N2 && liqCount > 0; i++) if (noise[i] >= liqThr) { cls[i] = -2; liqIdx.push(i); }
    if (liquids.length > 1 && liqIdx.length) {
      // the denser liquid (listed first) takes the lower part of the melt
      const share = liquids[0].frac / Math.max(1e-9, liqTotal);
      const vals = liqIdx.map((i) => noise[i]).sort((a, b) => a - b);
      const cut = vals[Math.min(vals.length - 1, Math.floor(share * vals.length))];
      for (const i of liqIdx) cls[i] = noise[i] <= cut ? -2 : -3;
    }
    if (!matrix) return finish(phases, quenched, liquids, solids, cls, null);

    const matrixIsMart = matrix.name === 'MARTENSITE';
    const count = (p) => Math.round(p.frac * N2);
    const indexOf = (p) => solids.indexOf(p);
    const ordered = secondaries.map((p) => ({ p, k: indexOf(p), morph: morphOf(p, matrixIsMart) }));
    const free = () => { const out = []; for (let i = 0; i < N2; i++) if (cls[i] === -1) out.push(i); return out; };

    // 1. films and islands on the prior grain boundaries (smooth score: boundary distance plus a smooth field)
    for (const { p, k, morph } of ordered.filter((o) => o.morph === 'film')) {
      const f = free();
      const useNoise = p.frac < 0.5 ? islandNoise : noise;
      f.sort((a, b) => (G.dist[a] + 7 * useNoise[a]) - (G.dist[b] + 7 * useNoise[b]));
      for (const i of f.slice(0, count(p))) cls[i] = k;
    }
    // 2. lamellar colonies in the grain interiors (score: interior first, so the films stay on the boundaries)
    for (const { p, k, morph } of ordered.filter((o) => o.morph === 'lamellar')) {
      const f = free();
      f.sort((a, b) => (-G.dist[a] + 6 * noise[a]) - (-G.dist[b] + 6 * noise[b]));
      for (const i of f.slice(0, count(p))) cls[i] = k;
    }
    // 3. graphite flakes: short segments at random angles, until the area is reached
    for (const { p, k, morph } of ordered.filter((o) => o.morph === 'graphite')) {
      const rnd = mulberry32(77 + k);
      let want = count(p), guard = 0;
      while (want > 0 && guard++ < 20000) {
        const x0 = Math.floor(rnd() * N), y0 = Math.floor(rnd() * N);
        const a = rnd() * Math.PI, len = 6 + Math.floor(rnd() * 8);
        for (let s = 0; s < len && want > 0; s++) {
          const x = Math.round(x0 + s * Math.cos(a)), y = Math.round(y0 + s * Math.sin(a));
          if (x < 0 || y < 0 || x >= N || y >= N) break;
          const i = y * N + x;
          if (cls[i] === -1) { cls[i] = k; want--; }
        }
      }
    }
    // 4. retained austenite films: between the martensite laths (the lath bands with the highest phase), when martensite
    for (const { p, k, morph } of ordered.filter((o) => o.morph === 'retained')) {
      const f = free();
      const band = (i) => {
        const x = i % N, y = (i - x) / N;
        const { ph } = lathOf(x, y, G.label[i], G.grainAngle, G.S);
        return Math.cos(2 * Math.PI * ph);
      };
      f.sort((a, b) => band(b) - band(a));
      for (const i of f.slice(0, count(p))) cls[i] = k;
    }
    return finish(phases, quenched, liquids, solids, cls, { matrix, matrixIsMart, G });

    function finish(list, q, liq, sol, cl, mt) {
      const d = img.data;
      const mat = mt ? mt.matrix : null;
      const colourOf = (p, k) => hexToRgb(phaseColour(p.name, p.k ?? 0, richOfKey(p)));
      const solRGB = sol.map((p) => colourOf(p));
      const liqRGB = [hexToRgb(phaseColour('LIQUID', 0)), hexToRgb(phaseColour('LIQUID', 1))];
      const ferriteRGB = hexToRgb('#e2d6b5');
      const G = buildGrains();
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x, c = cl[i], k = 4 * i;
        let rgb;
        if (c === -2 || c === -3) rgb = liqRGB[c === -2 ? 0 : 1].map((v) => v * (0.94 + 0.06 * noise[i]));
        else if (c >= 0) {
          const p = sol[c];
          const morph = morphOf(p, !!mt?.matrixIsMart);
          if (morph === 'graphite') rgb = [46, 50, 56];
          else if (morph === 'lamellar') {
            const a = G.grainAngle[G.label[i]];
            const stripe = Math.sin(2 * Math.PI * (x * Math.cos(a) + y * Math.sin(a)) / 4.5);
            rgb = stripe > 0 ? solRGB[c] : ferriteRGB;
          } else rgb = solRGB[c].map((v) => v * (0.96 + 0.08 * islandNoise[i]));
        } else if (!mat) {
          rgb = [60, 64, 70];
        } else if (mt && mt.matrixIsMart) {
          const { ph, packet } = lathOf(x, y, G.label[i], G.grainAngle, G.S);
          const shade = 0.9 + 0.2 * hash01(packet, 3);
          rgb = solRGB[sol.indexOf(mat)].map((v) => v * shade * (ph < 0.5 ? 1.0 : 0.92));
        } else {
          const g = G.label[i];
          rgb = solRGB[sol.indexOf(mat)].map((v) => v * (0.92 + 0.14 * hash01(g, 11)));
        }
        const b = G.label[i] !== G.label[y * N + ((x + 1) % N)] || G.label[i] !== G.label[((y + 1) % N) * N + x];
        if (b && c === -1) rgb = BOUNDARY;
        d[k] = rgb[0]; d[k + 1] = rgb[1]; d[k + 2] = rgb[2]; d[k + 3] = 255;
      }
      octx.putImageData(img, 0, 0);
      paint();
      const legend = list.map((p) => ({
        name: p.name, label: p.label || p.name,
        colour: isLiquid(p) ? phaseColour('LIQUID', liq.indexOf(p)) : phaseColour(p.name, p.k ?? 0, richOfKey(p)),
        frac: p.frac,
      }));
      return { legend, caption: captionFor(list, q) };
    }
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
