// Micrograph of the charge: a vector-style drawing of an etched section, from the phase list it is given (no thermodynamics).
//
// Two parts. The PLAN (pure, no DOM) turns the phases into ordered polygons: each polygon paints one phase id, later ones
// on top. Area is accounted exactly on a raster of ownership (G x G cells, 2 px each, inside the eyepiece circle): every
// phase is added shape by shape until its area reaches its fraction, so the drawn fractions match the list (within a few
// per cent). Geometry is seeded and does not depend on the fractions: a change in a fraction only changes how many shapes
// of a fixed sequence are taken, so the picture grows smoothly and does not flicker.
// The DRAW (canvas) paints the same polygons with anti-aliased paths at device resolution, cached in an offscreen canvas.
//
// Scenes (chosen from the phases): single solid (grains, annealing twins); solid and liquid (dendrites in a smooth liquid);
// ferrite with pearlite colonies or a cementite network; martensite (prior austenite grains split into packets of laths,
// retained austenite slivers); bainite sheaves; tempered martensite (laths, carbide dots); boundary films and islands;
// eutectic lamellae; rods and particles; graphite flakes; liquid only; two liquids with a curved interface.
// The magnification and scale bar are a picture label (about 200x); grain size is not computed.
import { mulberry32 } from '../util/rng.js';
import { stylesOfList, carbonWtOf } from './phaseStyle.js';

export const S = 480;                       // view side, CSS px (the drawing is in these units)
const CX = 240, CY = 240, RAD = 232;        // eyepiece circle
const G = 240, CS = S / G;                  // ownership raster: G x G cells of CS px
const SQUARE = [0, 0, S, 0, S, S, 0, S];    // counter-clockwise (y up): the interior of each edge is on its left
const VORONOI_N = 6;                        // 36 grains across the view (20 to 40)
const PRIOR_N = 4;                          // prior austenite grains for martensite (16 grains)
const LATH_P = 5.0, LATH_W = 3.6;           // px: lath period and lath width (the gap between laths is retained austenite)
const PEARL_P = 4.6, EUT_P = 5.6;           // lamellar periods
const SEED = 11;

// ---------- polygons (flat arrays [x0, y0, x1, y1, ...]) ----------------------------------------------------------------
function clipHalf(poly, a, b, c) {                 // keep a*x + b*y <= c
  const out = [];
  const n = poly.length >> 1;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const xi = poly[2 * i], yi = poly[2 * i + 1], xj = poly[2 * j], yj = poly[2 * j + 1];
    const di = a * xi + b * yi - c, dj = a * xj + b * yj - c;
    if (di <= 0) out.push(xi, yi);
    if ((di < 0 && dj > 0) || (di > 0 && dj < 0)) {
      const t = di / (di - dj);
      out.push(xi + t * (xj - xi), yi + t * (yj - yi));
    }
  }
  return out;
}
// Intersection with a convex, counter-clockwise polygon.
function clipConvex(poly, clip) {
  let out = poly;
  const n = clip.length >> 1;
  for (let i = 0; i < n && out.length >= 6; i++) {
    const j = (i + 1) % n;
    const px = clip[2 * i], py = clip[2 * i + 1], qx = clip[2 * j], qy = clip[2 * j + 1];
    const a = qy - py, b = -(qx - px);
    out = clipHalf(out, a, b, a * px + b * py);
  }
  return out;
}
function area(poly) {
  let s = 0;
  const n = poly.length >> 1;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    s += poly[2 * i] * poly[2 * j + 1] - poly[2 * j] * poly[2 * i + 1];
  }
  return Math.abs(s) / 2;
}
function centroid(poly) {
  const n = poly.length >> 1;
  let x = 0, y = 0;
  for (let i = 0; i < n; i++) { x += poly[2 * i]; y += poly[2 * i + 1]; }
  return [x / n, y / n];
}
function radiusOf(poly, c) {
  let r = 0;
  for (let i = 0; i < poly.length; i += 2) r = Math.max(r, Math.hypot(poly[i] - c[0], poly[i + 1] - c[1]));
  return r;
}
function pointIn(poly, x, y) {
  let inside = false;
  const n = poly.length >> 1;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[2 * i], yi = poly[2 * i + 1], xj = poly[2 * j], yj = poly[2 * j + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const ellipse = (cx, cy, a, b, ang, n = 16) => {
  const out = [], c = Math.cos(ang), s = Math.sin(ang);
  for (let i = 0; i < n; i++) {
    const t = (2 * Math.PI * i) / n, x = a * Math.cos(t), y = b * Math.sin(t);
    out.push(cx + x * c - y * s, cy + x * s + y * c);
  }
  return out;
};

// Voronoi cells of jittered seeds on an n x n grid, clipped to the square. Returns convex counter-clockwise polygons.
function voronoiGrains(rnd, n) {
  const cell = S / n;
  const seeds = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    seeds.push([(i + 0.5 + 0.62 * (rnd() - 0.5)) * cell, (j + 0.5 + 0.62 * (rnd() - 0.5)) * cell]);
  }
  return seeds.map(([px, py], idx) => {
    const ix = idx % n, iy = (idx - ix) / n;
    let poly = SQUARE;
    for (let jy = Math.max(0, iy - 2); jy <= Math.min(n - 1, iy + 2); jy++) {
      for (let jx = Math.max(0, ix - 2); jx <= Math.min(n - 1, ix + 2); jx++) {
        const j = jy * n + jx;
        if (j === idx) continue;
        const [qx, qy] = seeds[j];
        poly = clipHalf(poly, 2 * (qx - px), 2 * (qy - py), qx * qx + qy * qy - px * px - py * py);
      }
    }
    return poly;
  });
}

// Split a convex polygon by a line through (about) its centre.
function splitPoly(poly, rnd) {
  const c = centroid(poly), th = rnd() * Math.PI, nx = Math.cos(th), ny = Math.sin(th);
  const size = radiusOf(poly, c);
  const c0 = nx * c[0] + ny * c[1] + (rnd() - 0.5) * 0.3 * size;
  return [clipHalf(poly, nx, ny, c0), clipHalf(poly, -nx, -ny, -c0)].filter((p) => p.length >= 6);
}

// Strips at angle th across a convex polygon: the stripe [s, s+w] in normal coordinates, each clipped to the polygon.
function stripesAcross(poly, th, period, width, offset = 0) {
  const nx = -Math.sin(th), ny = Math.cos(th);
  let s0 = Infinity, s1 = -Infinity;
  for (let i = 0; i < poly.length; i += 2) {
    const s = nx * poly[i] + ny * poly[i + 1];
    if (s < s0) s0 = s;
    if (s > s1) s1 = s;
  }
  const out = [];
  for (let s = s0 - period + offset; s < s1 + period; s += period) {
    const p = clipHalf(clipHalf(poly, nx, ny, s + width), -nx, -ny, -s);
    if (p.length >= 6 && area(p) > 0.5) out.push({ on: p, s, nx, ny });
  }
  return out;
}

// ---------- groups: the candidate sequence of each morphology (fixed for a seed) ------------------------------------
// A group is a list of ops { poly, shade }: the first op is the counted one, the rest are textures of the same phase.

function martensiteGrain(grain, rnd, tempered) {
  // 3 to 5 packets of parallel laths at different angles; retained austenite slivers in the gaps between the laths
  const packets = [grain];
  const want = 3 + Math.floor(rnd() * 3);
  while (packets.length < want) {
    packets.sort((a, b) => area(b) - area(a));
    const big = packets.shift();
    packets.push(...splitPoly(big, rnd));
    if (packets.length > 6) break;
  }
  const out = [];
  for (const packet of packets) {
    const th = rnd() * Math.PI;
    const laths = stripesAcross(packet, th, LATH_P, LATH_W);
    const gaps = stripesAcross(packet, th, LATH_P, LATH_P - LATH_W, LATH_W);
    out.push({
      edge: packet,
      laths: laths.map((l) => ({ poly: l.on, shade: tempered ? 0.9 + 0.2 * rnd() : 0.8 + 0.34 * rnd() })),
      slivers: gaps.map((g) => g.on),
    });
  }
  return out;
}

// Lamellar colony across a convex region: alternating dark and light lamellae of period p.
function colonyOps(region, rnd, period, both) {
  const th = rnd() * Math.PI;
  const dark = stripesAcross(region, th, period, period * 0.5);
  const ops = dark.map((d) => ({ poly: d.on, shade: 0.8 + 0.1 * rnd() }));
  if (both) {
    const light = stripesAcross(region, th, period, period * 0.5, period * 0.5);
    for (const l of light) ops.push({ poly: l.on, shade: 1.12 + 0.06 * rnd(), texture: true });
  }
  return ops;
}

// Boundary films (wide, along each grain edge) and islands (small, along each edge), in rounds of growing size.
function boundaryGroups(grains, rnd, rounds) {
  const edges = new Map();
  for (const poly of grains) {
    const n = poly.length >> 1;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const p = [poly[2 * i], poly[2 * i + 1]], q = [poly[2 * j], poly[2 * j + 1]];
      const key = [p[0], p[1], q[0], q[1]].map((v) => Math.round(v)).join(',');
      const rkey = [q[0], q[1], p[0], p[1]].map((v) => Math.round(v)).join(',');
      if (!edges.has(key) && !edges.has(rkey)) edges.set(key, { p, q });
    }
  }
  const list = [...edges.values()];
  const groups = [];
  for (let r = 1; r <= rounds; r++) {
    const order = list.map((e, i) => ({ e, k: rnd() + i * 0 })).sort((a, b) => a.k - b.k);
    for (const { e } of order) {
      const len = Math.hypot(e.q[0] - e.p[0], e.q[1] - e.p[1]);
      if (len < 3) continue;
      const ang = Math.atan2(e.q[1] - e.p[1], e.q[0] - e.p[0]);
      // short islands and long films along the same edge, from one fixed sequence (the fraction only sets how far it goes)
      const span = 0.35 + 0.65 * rnd();
      const t = span / 2 + (1 - span) * rnd();
      const cx = e.p[0] + t * (e.q[0] - e.p[0]), cy = e.p[1] + t * (e.q[1] - e.p[1]);
      const a = len * span * 0.5 * 1.04, b = (0.9 * r) * (0.6 + 0.8 * rnd());
      groups.push([{ poly: ellipse(cx, cy, Math.max(2.5, a), Math.max(1.2, b), ang, 18), shade: 0.95 + 0.1 * rnd() }]);
    }
  }
  return groups;
}

// Dendrites. A fixed set of crystals (seeds with a random orientation, one per Voronoi cell). Each crystal is a fir tree:
// a long tapered trunk with four-fold side arms at 90 degrees, shorter towards the tip, and tertiary arms when coarse.
// The growth x in [0, 1] (set from the solid fraction) lengthens the arms, then thickens them; past x = 0.8 the cells shrink
// (films of liquid between neighbours). The seeds never move, so freezing is continuous.
function dendriteSeeds(rnd, n = 12) {
  const pts = [];
  let guard = 0;
  while (pts.length < n && guard++ < 20000) {
    const a = rnd() * 2 * Math.PI, d = Math.sqrt(rnd()) * (RAD - 18);
    const x = CX + d * Math.cos(a), y = CY + d * Math.sin(a);
    if (pts.every((q) => Math.hypot(q.x - x, q.y - y) > 62)) pts.push({ x, y, theta: rnd() * 2 * Math.PI });
  }
  return pts;
}
// Cell of each seed, pushed inward by d (d < 0 enlarges the cell): a liquid film of width 2d between neighbours.
function cellsOf(seeds, d) {
  return seeds.map((p, i) => {
    let poly = SQUARE;
    for (let j = 0; j < seeds.length; j++) {
      if (j === i) continue;
      const q = seeds[j];
      const a = 2 * (q.x - p.x), b = 2 * (q.y - p.y), c = q.x * q.x + q.y * q.y - p.x * p.x - p.y * p.y;
      poly = clipHalf(poly, a, b, c - d * Math.hypot(a, b));
    }
    return poly;
  });
}
// A tapered arm (convex): from a along dir for len, half-width w0 at the base, w1 at the tip, rounded tip.
function taperArm(a, dir, len, w0, w1) {
  const [dx, dy] = dir, nx = -dy, ny = dx;
  const tx = a[0] + dx * len, ty = a[1] + dy * len;
  const pts = [a[0] + nx * w0, a[1] + ny * w0, tx + nx * w1, ty + ny * w1];
  for (const phi of [0.785, 0, -0.785]) {
    const c = Math.cos(phi), s2 = Math.sin(phi);
    pts.push(tx + w1 * (c * dx + s2 * nx), ty + w1 * (c * dy + s2 * ny));
  }
  pts.push(tx - nx * w1, ty - ny * w1, a[0] - nx * w0, a[1] - ny * w0);
  return pts;
}
// Arms of one crystal at growth x: trunk, back stub, side arms at 90 degrees, tertiary arms when coarse.
function crystalArms(seed, size, t) {
  const { x, y, theta } = seed;
  const L = size.L * Math.min(1, t / 0.6);
  const thick = Math.max(0, (t - 0.5) / 0.5) ** 1.2;
  const wb = 1.6 + (size.W - 1.6) * thick, wt = 0.4 * wb;
  const u = [Math.cos(theta), Math.sin(theta)], nrm = [-u[1], u[0]];
  const o = [x, y];
  const arms = [];
  if (L < 1.5) return arms;
  arms.push(taperArm(o, u, L, wb, wt));
  arms.push(taperArm(o, [-u[0], -u[1]], 0.35 * L, 0.8 * wb, 0.4 * wb));
  [[0.3, 0.38], [0.55, 0.28], [0.8, 0.18]].forEach(([p, f], idx) => {
    const b = [x + u[0] * p * L, y + u[1] * p * L];
    const ls = f * L;
    for (const sg of [1, -1]) {
      const dir = [nrm[0] * sg, nrm[1] * sg];
      arms.push(taperArm(b, dir, ls, 0.7 * wb, 0.35 * wb));
      if (t > 0.7 && idx < 2) {
        const m = [b[0] + dir[0] * ls * 0.5, b[1] + dir[1] * ls * 0.5];
        arms.push(taperArm(m, u, 0.4 * ls, 0.4 * wb, 0.2 * wb));
      }
    }
  });
  return arms;
}
// The ops of all crystals at growth x in [0, 1]. Arms grow on [0, X_FULL]; from 0.45 the crystal body (a disk) fills in
// its cell, so that the cells are full at X_FULL. On [X_FULL, 1] the cells shrink: liquid films between neighbours.
const X_FULL = 0.75, FILM_MAX = 4.5;   // films: cell offset in px at x = 1
const filmOffset = (x) => (x <= X_FULL ? 0 : FILM_MAX * Math.min(1, (x - X_FULL) / (1 - X_FULL)));
function dendriteOps(seeds, sizes, cells, x) {
  const t = Math.min(1, x / X_FULL);
  const ops = [];
  seeds.forEach((seed, i) => {
    const shade = 0.96 + 0.08 * (((i * 37) % 7) / 7);
    // the body: a four-lobed star in the crystal's orientation (pockets of liquid between the lobes), which fills its cell
    const body = Math.min(1, Math.max(0, (x - 0.5) / 0.25));
    if (body > 0) {
      const R = 3.2 * sizes[i].rad * body;
      const star = [];
      for (let k = 0; k < 48; k++) {
        const ph = (2 * Math.PI * k) / 48;
        const r = R * (0.45 + 0.55 * Math.abs(Math.cos(2 * (ph - seed.theta))) ** 2);
        star.push(seed.x + r * Math.cos(ph), seed.y + r * Math.sin(ph));
      }
      const poly = clipConvex(star, cells[i]);
      if (poly.length >= 6) ops.push({ poly, shade });
    }
    for (const arm of crystalArms(seed, sizes[i], t)) {
      const poly = clipConvex(arm, cells[i]);
      if (poly.length >= 6) ops.push({ poly, shade });
    }
  });
  return ops;
}

// Bainite: bundles of short parallel needles growing inward from the grain boundaries, each bundle clipped to its grain.
function bainiteGroups(grains, rnd, rounds) {
  const groups = [];
  for (let r = 0; r < rounds; r++) {
    for (const g of grains) {
      const c = centroid(g), n = g.length >> 1;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const p = [g[2 * i], g[2 * i + 1]], q = [g[2 * j], g[2 * j + 1]];
        const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (len < 4) continue;
        const cnt = Math.max(1, Math.floor(len / 9));
        for (let m = 0; m < cnt; m++) {
          const t = (m + 0.5 + 0.3 * (rnd() - 0.5)) / cnt;
          const base = [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])];
          const ix = c[0] - base[0], iy = c[1] - base[1], il = Math.hypot(ix, iy) || 1;
          const a0 = Math.atan2(iy / il, ix / il) + (rnd() - 0.5) * 0.5;
          const L = (12 + 9 * r) * (0.8 + 0.4 * rnd());
          const dir = [Math.cos(a0), Math.sin(a0)], nrm = [-dir[1], dir[0]];
          const needles = 6 + Math.floor(rnd() * 3);
          const bundle = [];
          for (let k = 0; k < needles; k++) {
            const off = (k / (needles - 1) - 0.5) * 7;
            const st = [base[0] + nrm[0] * off, base[1] + nrm[1] * off];
            const ja = a0 + (rnd() - 0.5) * 0.16;
            const poly = taperArm(st, [Math.cos(ja), Math.sin(ja)], L * (0.7 + 0.3 * rnd()), 0.9, 0.2);
            const clipped = clipConvex(poly, g);
            if (clipped.length >= 6) bundle.push({ poly: clipped, shade: 0.55 + 0.3 * rnd() });
          }
          if (bundle.length) groups.push(bundle);
        }
      }
    }
  }
  return groups;
}

// Graphite flakes: short curved dark bands at random places and angles.
function flakeGroups(rnd, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const cx = rnd() * S, cy = rnd() * S, th = rnd() * Math.PI * 2;
    const L = 14 + 18 * rnd(), bend = (rnd() - 0.5) * 0.09, W = 1.6 + 1.6 * rnd();
    const left = [], right = [];
    for (let k = 0; k <= 10; k++) {
      const t = k / 10, a = th + bend * (t - 0.5) * 2;
      const x = cx + L * (t - 0.5) * Math.cos(th) - (L * bend * (t - 0.5) * (t - 0.5)) * Math.sin(th);
      const y = cy + L * (t - 0.5) * Math.sin(th) + (L * bend * (t - 0.5) * (t - 0.5)) * Math.cos(th);
      const w = W * (0.25 + 0.75 * Math.sin(Math.PI * t));
      left.push(x - Math.sin(a) * w, y + Math.cos(a) * w);
      right.unshift(x + Math.sin(a) * w, y - Math.cos(a) * w);
    }
    out.push([{ poly: [...left, ...right], shade: 0.9 + 0.2 * rnd() }]);
  }
  return out;
}

// Particles (fine precipitates, carbides) and rods (eutectic silicon, long precipitates).
function particleGroups(rnd, n, rMin, rMax) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = rnd() * 2 * Math.PI, d = Math.sqrt(rnd()) * RAD * 0.97;
    const r = rMin + (rMax - rMin) * rnd();
    out.push([{ poly: ellipse(CX + d * Math.cos(a), CY + d * Math.sin(a), r, r * (0.7 + 0.3 * rnd()), rnd() * Math.PI, 10), shade: 0.9 + 0.2 * rnd() }]);
  }
  return out;
}
function rodGroups(rnd, n, angle) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = rnd() * 2 * Math.PI, d = Math.sqrt(rnd()) * RAD * 0.97;
    const L = 7 + 8 * rnd(), W = 1.6 + 1.0 * rnd();
    out.push([{ poly: ellipse(CX + d * Math.cos(a), CY + d * Math.sin(a), L, W, angle + (rnd() - 0.5) * 0.4, 12), shade: 0.9 + 0.2 * rnd() }]);
  }
  return out;
}

// Carbide dots for tempered martensite: a fixed sequence, the first n are shown.
function temperDots(rnd, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = rnd() * 2 * Math.PI, d = Math.sqrt(rnd()) * RAD * 0.95;
    out.push({ x: CX + d * Math.cos(a), y: CY + d * Math.sin(a), u: rnd() });
  }
  return out;
}

// ---------- the plan --------------------------------------------------------------------------------------------------
// Ownership raster and the stage runner.
function newRaster(nIds) {
  const inside = new Uint8Array(G * G);
  let total = 0;
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const x = (i + 0.5) * CS, y = (j + 0.5) * CS;
    if ((x - CX) ** 2 + (y - CY) ** 2 <= RAD * RAD) { inside[j * G + i] = 1; total++; }
  }
  return { own: new Int16Array(G * G).fill(-1), cnt: new Float64Array(nIds), inside, total, ops: [], lines: [], dots: [], z: 0 };
}
function paintPoly(R, k, poly, shade, outline = false, onlyOwn = false) {
  if (poly.length < 6) return;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < poly.length; i += 2) {
    x0 = Math.min(x0, poly[i]); x1 = Math.max(x1, poly[i]); y0 = Math.min(y0, poly[i + 1]); y1 = Math.max(y1, poly[i + 1]);
  }
  const i0 = Math.max(0, Math.floor(x0 / CS)), i1 = Math.min(G - 1, Math.floor(x1 / CS));
  const j0 = Math.max(0, Math.floor(y0 / CS)), j1 = Math.min(G - 1, Math.floor(y1 / CS));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const c = j * G + i;
    if (!R.inside[c]) continue;
    if (!pointIn(poly, (i + 0.5) * CS, (j + 0.5) * CS)) continue;
    const prev = R.own[c];
    if (onlyOwn && prev !== onlyOwn.k) continue;
    if (prev !== k) { if (prev >= 0) R.cnt[prev]--; R.cnt[k]++; R.own[c] = k; }
  }
  if (outline) R.lines.push({ poly, alpha: 0.3, width: 0.9 });
  else R.ops.push({ k, poly, shade, z: R.z });
}
// Paints groups in order until the phase reaches its target area (checked op by op, so the last group is cut short).
// op.texture: painted, not counted towards the target. op.edge: also gets a thin dark outline.
function runGroups(R, k, groups, target, onlyOwn = false) {
  for (const g of groups) {
    for (const op of g) {
      if (target != null && R.cnt[k] >= target && !op.texture) return;
      paintPoly(R, k, op.poly, op.shade, false, onlyOwn);
      if (op.edge) R.lines.push({ poly: op.poly, alpha: 0.3, width: 0.9 });
    }
  }
}

// Scene kind and the ordered stages. styles: [{ id, name, colour, kind, frac, phase }] sorted: liquids, then solids by frac.
function buildPlan(styles, { quenched, temper, seed }) {
  const rng = (tag) => mulberry32(seed * 977 + tag);
  const n = styles.length;
  const R = newRaster(n);
  if (!n) return { R, styles, scene: 'empty', quenched, notes: [], carbon: 0, matrix: null, liquids: [], solids: [], temper: null };
  const liquids = styles.filter((s) => s.kind === 'liquid');
  const solids = styles.filter((s) => s.kind !== 'liquid');
  const frac = styles.map((s) => s.frac);
  const target = (k) => frac[k] * R.total;
  const idx = (s) => styles.indexOf(s);
  const carbon = carbonWtOf(styles.map((s) => s.phase ?? { frac: s.frac, w: s.phase?.w }));
  let scene = 'solid';
  let matrix = null;
  const notes = [];

  // base: liquid, or the matrix grains
  if (liquids.length) {
    const k0 = idx(liquids[0]);
    paintPoly(R, k0, SQUARE, 1);
    if (liquids.length > 1) {
      // second liquid above a curved interface; its area by bisection on the height of the interface
      const k1 = idx(liquids[1]);
      const amp = 14 + 10 * rng(3)(), lam = 120 + 180 * rng(4)(), ph = rng(5)() * 6.28;
      const curveAt = (yc, x) => Math.max(0, Math.min(S, yc + amp * Math.sin((2 * Math.PI * x) / lam + ph)));
      const polyAt = (yc) => {
        const pts = [];
        for (let x = 0; x <= S; x += 4) pts.push(x, curveAt(yc, x));
        return [...pts, S, 0, 0, 0];
      };
      // cells above the interface (second liquid), inside the eyepiece
      const countAt = (yc) => {
        let c = 0;
        for (let i = 0; i < G; i++) {
          const x = (i + 0.5) * CS, top = curveAt(yc, x);
          for (let j = 0; j < G; j++) {
            const cc = j * G + i;
            if (R.inside[cc] && (j + 0.5) * CS < top) c++;
          }
        }
        return c;
      };
      const want = frac[k1] * R.total;
      let lo = 0, hi = S;
      for (let it = 0; it < 24; it++) {
        const mid = (lo + hi) / 2;
        if (countAt(mid) < want) lo = mid; else hi = mid;
      }
      paintPoly(R, k1, polyAt((lo + hi) / 2), 1);
      scene = 'two-liquids';
    }
    if (!solids.length) {
      scene = liquids.length > 1 ? 'two-liquids' : 'liquid';
      return { R, styles, scene, quenched, notes, carbon, matrix: null, liquids, solids, temper: null };
    }
    scene = 'solid-liquid';
  }

  // the matrix is the largest solid; with liquid present it is the first dendrite population
  // the untransformed martensite is the background when bainite is present (the bainite sheaves are drawn on it)
  if (solids.some((x) => x.id === 'BAINITE')) {
    const m = solids.find((x) => x.id === 'MARTENSITE');
    if (m) { solids.splice(solids.indexOf(m), 1); solids.unshift(m); }
  }
  matrix = solids[0];
  const mk = matrix ? idx(matrix) : -1;
  const sec = solids.slice(1);
  const mart = matrix && (matrix.id === 'MARTENSITE' || matrix.id === 'TEMPERED_MARTENSITE');
  const tempered = matrix && matrix.id === 'TEMPERED_MARTENSITE';
  const martensiteLaths = [];

  if (!liquids.length) {
    if (mart) {
      // prior austenite grains, each split into packets of laths
      const prior = voronoiGrains(rng(21), PRIOR_N);
      const packetsAll = prior.map((g) => martensiteGrain(g, rng(31 + Math.floor(g[0] * 7)), tempered));
      for (const grainPackets of packetsAll) for (const p of grainPackets) martensiteLaths.push(p);
      runGroups(R, mk, prior.map((g) => [{ poly: g, shade: 1 }]));
      for (const g of prior) R.lines.push({ poly: g, alpha: 0.6, width: 1.2 });
      R.z = 1;
      for (const p of martensiteLaths) {
        for (const l of p.laths) paintPoly(R, mk, l.poly, l.shade);
        R.lines.push({ poly: p.edge, alpha: 0.22, width: 0.8 });
        if (tempered) for (const l of p.laths) R.lines.push({ poly: l.poly, alpha: 0.14, width: 0.6 });
      }
      scene = tempered ? 'tempered' : 'martensite';
      if (temper && temper.fraction > 0) {
        const dots = temperDots(rng(41), 700);
        const nDots = Math.round(Math.min(1, temper.fraction) * dots.length);
        const rad = 0.7 + 1.9 * Math.min(1, temper.fraction);
        for (let i = 0; i < nDots; i++) R.dots.push({ x: dots[i].x, y: dots[i].y, r: rad * (0.7 + 0.6 * dots[i].u) });
      }
    } else if (matrix && matrix.id === 'BAINITE') {
      const grains = voronoiGrains(rng(51), VORONOI_N);
      runGroups(R, mk, grains.map((g) => [{ poly: g, shade: 1 }]));
      for (const g of grains) R.lines.push({ poly: g, alpha: 0.55, width: 1.0 });
      R.z = 1;
      runGroups(R, mk, bainiteGroups(grains, rng(53), 2), null);
      scene = 'bainite';
    } else {
      // grains of the matrix; annealing twins in some fcc grains
      const grains = voronoiGrains(rng(61), VORONOI_N);
      const fcc = !!matrix && matrix.id.startsWith('FCC');
      const pearlMatrix = matrix && matrix.id === 'PEARLITE';
      const gs = grains.map((g) => (pearlMatrix ? [{ poly: g, shade: 1 }, ...colonyOps(g, rng(71 + g[0]), PEARL_P, true)] : [{ poly: g, shade: 0.93 + 0.14 * rng(81 + g[0])() }]));
      runGroups(R, mk, gs);
      for (const g of grains) R.lines.push({ poly: g, alpha: 0.6, width: 1.0 });
      if (fcc) {
        const r2 = rng(91);
        for (const g of grains) if (r2() < 0.35) {
          const c = centroid(g), th = r2() * Math.PI, rr = radiusOf(g, c);
          const band = clipConvex(ellipse(c[0], c[1], rr * 1.4, rr * 0.22, th, 24), g);
          if (band.length >= 6) { R.ops.push({ k: mk, poly: band, shade: 1.13 }); R.lines.push({ poly: band, alpha: 0.35, width: 0.8 }); }
        }
      }
      scene = pearlMatrix ? 'pearlite' : 'grains';
    }
    // secondary phases by morphology, each within its own stage
    if (sec.length) {
      // boundary films follow the prior austenite grains for martensite, the matrix grains otherwise
      const grainsForFilm = mart ? voronoiGrains(rng(21), PRIOR_N) : voronoiGrains(rng(61), VORONOI_N);
      const plan = sec.map((s) => ({ s, k: idx(s), morph: morphOf(s, matrix, carbon, frac[mk]) }));
      R.z = 2;
      for (const { s, k } of plan.filter((p) => p.morph === 'film')) {
        runGroups(R, k, boundaryGroups(grainsForFilm, rng(101 + tagOf(s.id)), 14), target(k));
        notes.push(`${s.name} on the grain boundaries`);
      }
      // retained austenite: slivers in the gaps between the laths, counted on matrix cells only, drawn in a layer below the films
      for (const { k } of plan.filter((p) => p.morph === 'retained')) {
        const slivers = [];
        const maxLen = Math.max(0, ...martensiteLaths.map((p) => p.slivers.length));
        for (let i = 0; i < maxLen; i++) for (const p of martensiteLaths) if (p.slivers[i]) slivers.push([{ poly: p.slivers[i], shade: 1 }]);
        R.z = 1.5;
        runGroups(R, k, slivers, target(k), { k: mk });
        R.z = 2;
        notes.push('retained austenite between the laths');
      }
      // hypereutectoid cementite: a network on the boundaries (half of it), then lamellar colonies take the rest
      for (const { s, k } of plan.filter((p) => p.morph === 'network')) {
        runGroups(R, k, boundaryGroups(grainsForFilm, rng(111 + tagOf(s.id)), 14), 0.5 * target(k));
        notes.push(`${s.name} network on the boundaries`);
      }
      for (const { s, k, morph } of plan.filter((p) => ['colony', 'pearlite', 'cementite', 'network'].includes(p.morph))) {
        // colonies are the grains of a fresh Voronoi set; their lamellae count towards the phase until its area is reached
        const groups = voronoiGrains(rng(121 + tagOf(s.id)), VORONOI_N).map((g) => colonyOps(g, rng(131 + tagOf(s.id) + g[0]), morph === 'colony' ? EUT_P : PEARL_P, morph === 'pearlite'));
        runGroups(R, k, groups, target(k));
        notes.push(`${s.name} colonies`);
      }
      for (const { s, k, morph } of plan.filter((p) => p.morph === 'rod')) {
        runGroups(R, k, rodGroups(rng(141 + tagOf(s.id)), 1600, rng(143)() * Math.PI), target(k));
        notes.push(`${s.name} rods`);
      }
      for (const { s, k, morph } of plan.filter((p) => p.morph === 'particle')) {
        const small = /CARBIDE|M23|M7|M3|M6|WC|V3|CR2/.test(s.id) ? [2.1, 3.4] : [1.5, 2.6];
        runGroups(R, k, particleGroups(rng(151 + tagOf(s.id)), 2600, small[0], small[1]), target(k));
        notes.push(`${s.name} particles`);
      }
      for (const { s, k, morph } of plan.filter((p) => p.morph === 'graphite')) {
        runGroups(R, k, flakeGroups(rng(161 + tagOf(s.id)), 2000), target(k));
        notes.push('graphite flakes');
      }
      // bainite: dark sheaves from the grain boundaries inward, on the untransformed matrix (martensite)
      for (const { s, k } of plan.filter((p) => p.morph === 'sheaf')) {
        R.z = 2;
        runGroups(R, k, bainiteGroups(grainsForFilm, rng(171 + tagOf(s.id)), 6), target(k));
        scene = 'bainite';
        notes.push(`${s.name} sheaves`);
      }
    }
  } else {
    // solid and liquid: the primary solid as dendrites in the liquid, the others by morphology on top
    const dk = mk;
    const seeds = dendriteSeeds(rng(201), 12);
    const base = cellsOf(seeds, 0);
    const sizes = base.map((cell) => {
      const ar = area(cell), rad = Math.sqrt(ar / Math.PI);
      return { L: 1.15 * rad, W: 0.5 * rad, rad };
    });
    const at = (x) => dendriteOps(seeds, sizes, cellsOf(seeds, filmOffset(x)), x);
    // growth x for the solid fraction: bisection on the area the crystals cover (overlaps counted once). Up to 85 % the
    // growth branch [0, X_FULL] (no films); above it the film branch [X_FULL, 1] (liquid films between the grains).
    const want = target(dk);
    const films = frac[dk] > 0.85;     // on the film branch the solid area falls as x grows
    let lo = films ? X_FULL : 0, hi = films ? 1 : X_FULL;
    for (let it = 0; it < 12; it++) {
      const mid = (lo + hi) / 2;
      const T = newRaster(n);
      for (const op of at(mid)) paintPoly(T, dk, op.poly, op.shade);
      const have = T.cnt[dk];
      if (films ? have > want : have < want) lo = mid; else hi = mid;
    }
    for (const op of at(hi)) paintPoly(R, dk, op.poly, op.shade);
    R.seeds = seeds.map((q) => [q.x, q.y]);
    R.growth = hi;
    for (const s of solids.slice(1)) {
      const k = idx(s);
      runGroups(R, k, particleGroups(rng(211 + tagOf(s.id)), 900, 2.5, 4.5), target(k));
      notes.push(`${s.name} particles`);
    }
    scene = 'solid-liquid';
  }
  return { R, styles, scene, quenched, notes, carbon, matrix, liquids, solids, temper: mart ? temper : null, mart, tempered };
}

// A number for a phase id: seeds come from the id, so that a change in the order of the phases does not move the picture.
function tagOf(id) { let h = 7; for (const ch of String(id)) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0; return (h >>> 0) % 100000; }

// Morphology of a secondary solid, from its id and the matrix.
function morphOf(s, matrix, carbon, matrixFrac) {
  if (s.id === 'GRAPHITE') return 'graphite';
  if (s.id === 'CEMENTITE') return carbon > 0.77 ? 'network' : 'cementite';
  if (s.id === 'PEARLITE') return 'pearlite';
  if (s.id === 'BAINITE') return 'sheaf';
  if (s.id === 'RETAINED_AUSTENITE') return matrix && (matrix.id === 'MARTENSITE' || matrix.id === 'TEMPERED_MARTENSITE') ? 'retained' : 'film';
  if (s.kind === 'solution') return s.frac >= 0.2 && matrix && matrix.kind === 'solution' ? 'colony' : 'film';
  if (s.kind === 'compound') return s.frac >= 0.2 ? 'rod' : 'particle';
  return 'film';
}

// ---------- the public plan --------------------------------------------------------------------------------------------
// phases: [{ name, label, frac, x, w, key? }] (the list, or the quench zone). Returns the plan and the legend.
export function planScene({ phases = [], quenched = false, temper = null, context = {}, seed = SEED } = {}) {
  // two liquids in this list are two phases even when the caller did not pass the path-wide context
  const ctxUse = { ...context, multiLiquid: !!context.multiLiquid || phases.filter((p) => String(p.name).startsWith('LIQUID')).length > 1 };
  const raw = stylesOfList(phases, ctxUse).filter((s) => s.frac > 0.0005);
  // one entry per id (copies were given #2 by the phase keys already)
  const byId = new Map();
  for (const s of raw) {
    const cur = byId.get(s.id);
    if (cur) cur.frac += s.frac; else byId.set(s.id, { ...s });
  }
  const styles = [...byId.values()].sort((a, b) => {
    if ((a.kind === 'liquid') !== (b.kind === 'liquid')) return a.kind === 'liquid' ? -1 : 1;
    return b.frac - a.frac;
  });
  const total = styles.reduce((a, s) => a + s.frac, 0) || 1;
  for (const s of styles) s.frac /= total;
  const built = buildPlan(styles, { quenched, temper, seed });
  const legend = styles.map((s) => ({ id: s.id, name: s.name, short: s.short, colour: s.colour, frac: s.frac }))
    .sort((a, b) => b.frac - a.frac);
  // areas by id, in the same order as the legend
  const areas = legend.map((l) => built.R.cnt[styles.findIndex((s) => s.id === l.id)] / built.R.total);
  return { ...built, legend, areas, caption: captionOf(built, quenched) };
}

function captionOf(p, quenched) {
  const names = (list) => list.map((s) => s.name);
  const pre = quenched ? 'quenched structure: ' : '';
  if (p.scene === 'empty') return 'nothing in the crucible yet';
  if (!p.solids.length) {
    if (p.liquids.length > 1) return `${pre}two liquids, ${names(p.liquids).join(' and ')}, with a curved boundary between them`;
    return `${pre}liquid: no grains`;
  }
  const m = p.matrix;
  const second = p.solids.slice(1).filter((s) => !(p.scene === 'bainite' && s.id === 'BAINITE')).map((s) => `${s.name} ${Math.round(s.frac * 100)}%`);
  let head;
  switch (p.scene) {
    case 'martensite': head = `martensite laths in prior austenite grains`; break;
    case 'tempered': head = `tempered martensite, carbide dots growing with temper`; break;
    case 'bainite': head = m && m.id === 'MARTENSITE' ? 'bainite sheaves from the prior grain boundaries, in untransformed martensite' : 'bainite sheaves'; break;
    case 'pearlite': head = `pearlite colonies in ${m.name}`; break;
    case 'solid-liquid': head = `${m.name} dendrites in liquid`; break;
    default: head = `${m.name} grains`;
  }
  const tail = second.length ? `, with ${second.join(', ')}` : '';
  return `${pre}${head}${tail}${p.liquids.length ? '; liquid between them' : ''}`;
}

// ---------- drawing --------------------------------------------------------------------------------------------------
const hexRgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
function shade(hex, s) {
  const c = hexRgb(hex);
  const f = c.map((v) => (s <= 1 ? v * s : v + (255 - v) * (s - 1)));
  return `rgb(${f.map((v) => Math.round(Math.max(0, Math.min(255, v)))).join(',')})`;
}

// Paints a plan into a 2D context whose transform maps S units to the device pixels. flat: one colour per id (for tests).
export function paintPlan(ctx, plan, { flat = false, label = true } = {}) {
  const { R, styles } = plan;
  const colourOfK = styles.map((s) => s.colour);
  // flat colours for tests: well separated, one per phase index (classified by nearest colour)
  const FLAT = ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff', '#ff8000', '#8000ff', '#808080', '#ffffff'];
  const flatOf = (k) => FLAT[k % FLAT.length];
  ctx.save();
  ctx.fillStyle = '#05070b';
  ctx.fillRect(0, 0, S, S);
  ctx.beginPath();
  ctx.arc(CX, CY, RAD, 0, Math.PI * 2);
  ctx.clip();
  const fillPoly = (poly, fill) => {
    ctx.beginPath();
    ctx.moveTo(poly[0], poly[1]);
    for (let i = 2; i < poly.length; i += 2) ctx.lineTo(poly[i], poly[i + 1]);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  const ordered = R.ops.map((op, i) => [op, i]).sort((a, b) => (a[0].z ?? 0) - (b[0].z ?? 0) || a[1] - b[1]).map((e) => e[0]);
  for (const op of ordered) fillPoly(op.poly, flat ? flatOf(op.k) : shade(colourOfK[op.k] ?? '#8a8f99', op.shade));
  if (!flat) {
    for (const l of R.lines) {
      ctx.beginPath();
      ctx.moveTo(l.poly[0], l.poly[1]);
      for (let i = 2; i < l.poly.length; i += 2) ctx.lineTo(l.poly[i], l.poly[i + 1]);
      ctx.closePath();
      ctx.strokeStyle = `rgba(14,16,20,${l.alpha})`;
      ctx.lineWidth = l.width;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
    for (const d of R.dots) {
      ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(20,22,28,0.92)'; ctx.fill();
    }
  }
  ctx.restore();
  // eyepiece edge (not in the flat test colours)
  if (!flat) {
    ctx.beginPath(); ctx.arc(CX, CY, RAD + 1, 0, Math.PI * 2);
    ctx.strokeStyle = '#2a3344'; ctx.lineWidth = 4; ctx.stroke();
  }
  if (plan.scene === 'liquid' && label && !flat) {
    // liquid alone: plain, with its caption inside the eyepiece
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(40,24,12,0.8)';
    ctx.fillText('liquid: no grains', CX, CY + 5);
  }
  if (label && !flat) {
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(8,10,14,0.7)';
    ctx.fillRect(CX + RAD - 96, 46, 84, 20);
    ctx.fillStyle = '#e6edf7';
    ctx.fillText('about 200x', CX + RAD - 18, 60);
    // scale bar: 100 um drawn as 96 px (illustrative)
    ctx.textAlign = 'left';
    const bx = 112, by = S - 92;
    ctx.fillStyle = 'rgba(8,10,14,0.7)';
    ctx.fillRect(bx - 8, by - 26, 118, 38);
    ctx.fillStyle = '#e6edf7';
    ctx.fillRect(bx, by, 96, 4);
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('100 um', bx, by - 8);
  }
}

// The microscope on a canvas: draw({ phases, quenched, temper, context }) -> { legend, caption }; paint() redraws the cache.
// The plan is cached by its state; the offscreen canvas is redrawn only when the state or the size changes.
export function createMicroscope(canvas) {
  const ctx = canvas.getContext('2d');
  const off = document.createElement('canvas');
  let plan = null, key = '', offKey = '';

  function stateKey(phases, quenched, temper, context) {
    const parts = phases.map((p) => `${p.name}|${p.label ?? ''}|${Math.round((p.frac ?? 0) * 200)}|${(p.w && p.w.FE) ? Math.round(p.w.FE) : ''}`);
    return JSON.stringify([parts, !!quenched, temper ? Math.round((temper.fraction ?? 0) * 100) : null, context?.multiLiquid ?? false]);
  }
  // device pixels of the square picture: the CSS size (at most S) times the device pixel ratio (at most 2)
  function sizeOf() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const css = Math.min(S, canvas.clientWidth || S, canvas.clientHeight || S);
    return { px: Math.max(64, Math.round(css * dpr)) };
  }
  function paint() {
    const { px } = sizeOf();
    if (canvas.width !== px || canvas.height !== px) { canvas.width = px; canvas.height = px; }
    if (!plan) return;
    const k = `${key}|${px}`;
    if (k !== offKey) {
      if (off.width !== px || off.height !== px) { off.width = px; off.height = px; }
      const octx = off.getContext('2d');
      octx.setTransform(1, 0, 0, 1, 0, 0);
      octx.clearRect(0, 0, px, px);
      octx.setTransform(px / S, 0, 0, px / S, 0, 0);
      paintPlan(octx, plan);
      offKey = k;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, px, px);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(off, 0, 0, px, px);
  }
  function draw({ phases = [], quenched = false, temper = null, context = {} } = {}) {
    const k = stateKey(phases, quenched, temper, context);
    if (k !== key) {
      key = k;
      plan = planScene({ phases, quenched, temper, context });
    }
    paint();
    return { legend: plan.legend, caption: plan.caption, scene: plan.scene };
  }
  return { draw, paint, plan: () => plan };
}

