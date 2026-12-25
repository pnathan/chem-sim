// Potts-model grain growth (Anderson, Srolovitz, Grest & Sahni 1984): a 2D square lattice where each site holds a grain orientation
// label (1..Q). The energy counts unlike neighbour pairs (grain-boundary energy per unit length). At zero temperature a randomly chosen
// site adopts a neighbour's orientation if that does not raise the energy (Metropolis, deltaE <= 0). Boundaries then move to shorten
// themselves, grains shrink and vanish, and the mean grain size grows. Eight neighbours (first and second shell) are used for a more
// isotropic boundary energy than four.
//
// Physical status: this reproduces the CAPILLARY-DRIVEN coarsening law (mean grain area growing about linearly with time, i.e. diameter
// ~ t^0.5, in the ideal case), which is tested. TIME is in Monte Carlo steps; relating a Monte Carlo step to seconds needs a boundary
// mobility, which is not modelled here. It is scaled by an assumed Arrhenius factor when used on the bench.
import { mulberry32 } from '../util/rng.js';

export class PottsGrains {
  constructor({ nx = 128, ny = 128, Q = 48, seed = 1 } = {}) {
    this.nx = nx; this.ny = ny; this.Q = Q;
    this.rnd = mulberry32(seed);
    this.s = new Uint8Array(nx * ny);
    this.mcs = 0;
    this.randomise();
  }
  randomise() { for (let i = 0; i < this.s.length; i++) this.s[i] = 1 + Math.floor(this.rnd() * this.Q); this.mcs = 0; }
  idx(x, y) { return ((y + this.ny) % this.ny) * this.nx + ((x + this.nx) % this.nx); }
  // Number of unlike neighbours of site (x, y) if it had orientation q (8 neighbours).
  unlike(x, y, q) {
    const s = this.s, nx = this.nx; let n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      if (s[this.idx(x + dx, y + dy)] !== q) n++;
    }
    return n;
  }
  // One Monte Carlo step = nx*ny attempted flips.
  sweep() {
    const { nx, ny, s } = this, N = nx * ny;
    for (let k = 0; k < N; k++) {
      const x = Math.floor(this.rnd() * nx), y = Math.floor(this.rnd() * ny);
      const here = s[y * nx + x];
      // propose the orientation of a random neighbour
      const dx = Math.floor(this.rnd() * 3) - 1, dy = Math.floor(this.rnd() * 3) - 1;
      if (dx === 0 && dy === 0) continue;
      const q = s[this.idx(x + dx, y + dy)];
      if (q === here) continue;
      if (this.unlike(x, y, q) <= this.unlike(x, y, here)) s[y * nx + x] = q;
    }
    this.mcs++;
  }
  run(steps) { for (let i = 0; i < steps; i++) this.sweep(); }
  // Total boundary energy: unlike neighbour pairs (each pair counted once).
  energy() { let e = 0; const { nx, ny } = this; for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) e += this.unlike(x, y, this.s[y * nx + x]); return e / 2; }
  // Number of grains: connected components of equal orientation (8-connectivity), flood fill.
  grainCount() {
    const { nx, ny, s } = this, seen = new Uint8Array(nx * ny); let count = 0; const stack = [];
    for (let i0 = 0; i0 < nx * ny; i0++) {
      if (seen[i0]) continue;
      count++; seen[i0] = 1; stack.push(i0); const q = s[i0];
      while (stack.length) {
        const i = stack.pop(), x = i % nx, y = (i - x) / nx;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const j = this.idx(x + dx, y + dy);
          if (!seen[j] && s[j] === q) { seen[j] = 1; stack.push(j); }
        }
      }
    }
    return count;
  }
  meanArea() { return (this.nx * this.ny) / this.grainCount(); }
}
