// Hard-sphere model of a simple liquid metal, for the atomic view.
// Random sequential addition: place spheres at random, rejecting any that overlap a previous
// sphere (centre distance < d). The jamming limit of random sequential addition is about 0.38
// packing fraction; liquid metals pack at about 0.45-0.49 [Hansen & McDonald, "Theory of Simple
// Liquids"], so this model is a qualitative stand-in, not a fitted liquid structure.
// Output: positions in pm inside a cube of side L, with no two centres closer than d.
import { mulberry32 } from '../util/rng.js';

export function hardSphereLiquid({ n, d, L, seed = 1, maxTries = 200000 }) {
  const rnd = mulberry32(seed);
  const pts = [];
  const cell = Math.max(d, 1e-9);
  const grid = new Map();
  const key = (i, j, k) => `${i},${j},${k}`;
  let tries = 0;
  while (pts.length < n && tries < maxTries) {
    tries++;
    const p = [rnd() * L, rnd() * L, rnd() * L];
    const ci = Math.floor(p[0] / cell), cj = Math.floor(p[1] / cell), ck = Math.floor(p[2] / cell);
    let ok = true;
    for (let a = -1; a <= 1 && ok; a++) for (let b = -1; b <= 1 && ok; b++) for (let c = -1; c <= 1 && ok; c++) {
      const bucket = grid.get(key(ci + a, cj + b, ck + c));
      if (!bucket) continue;
      for (const q of bucket) {
        const dx = p[0] - q[0], dy = p[1] - q[1], dz = p[2] - q[2];
        if (dx * dx + dy * dy + dz * dz < d * d) { ok = false; break; }
      }
    }
    if (!ok) continue;
    pts.push(p);
    const k = key(ci, cj, ck);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(p);
  }
  return { positions: Float32Array.from(pts.flat()), count: pts.length, achievedPacking: pts.length * (4 / 3) * Math.PI * (d / 2) ** 3 / (L ** 3), tries };
}
