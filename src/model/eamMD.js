// Embedded-atom-method (EAM) molecular dynamics from a LAMMPS "setfl" table (single element).
//   E = sum_i F(rho_i) + 1/2 sum_i sum_j!=i phi(r_ij),   rho_i = sum_j f(r_ij)
// The many-body embedding term F(rho) is what a pair potential lacks: it removes the Cauchy relation C12 = C44 and the E_f = E_coh constraint.
// Tables are interpolated with cubic Hermite splines (node slopes by central differences), and forces use the analytic derivative of the same
// interpolant, so energy is conserved to integrator accuracy.
// Table source: Mishin, Mehl, Papaconstantopoulos, Voter & Kress, Phys. Rev. B 63, 224106 (2001), Cu, as converted to setfl by C. A. Becker and
// served by the NIST Interatomic Potentials Repository (file Cu01.eam.alloy).
import { MorseMD } from './morseMD.js';

export function parseSetfl(text) {
  const lines = text.split(/\r?\n/);
  const nElem = Number(lines[3].trim().split(/\s+/)[0]);
  if (nElem !== 1) throw new Error('only single-element setfl files are supported');
  const g = lines[4].trim().split(/\s+/).map(Number);
  const [Nrho, drho, Nr, dr, cutoff] = [g[0], g[1], g[2], g[3], g[4]];
  const head = lines[5].trim().split(/\s+/);
  const nums = lines.slice(6).join(' ').trim().split(/\s+/).map(Number);
  const F = Float64Array.from(nums.slice(0, Nrho));
  const f = Float64Array.from(nums.slice(Nrho, Nrho + Nr));
  const rphi = Float64Array.from(nums.slice(Nrho + Nr, Nrho + 2 * Nr));
  if (nums.length < Nrho + 2 * Nr) throw new Error('setfl table too short');
  return { Z: Number(head[0]), mass: Number(head[1]), a0: Number(head[2]), lattice: head[3], Nrho, drho, Nr, dr, cutoff, F, f, rphi };
}

// Cubic Hermite spline on a uniform grid: returns value and derivative via out[0], out[1].
class Spline {
  constructor(y, h) {
    this.y = y; this.h = h; this.n = y.length; this.m = new Float64Array(this.n);
    for (let i = 1; i < this.n - 1; i++) this.m[i] = (y[i + 1] - y[i - 1]) / (2 * h);
    this.m[0] = (y[1] - y[0]) / h; this.m[this.n - 1] = (y[this.n - 1] - y[this.n - 2]) / h;
  }
  eval(x, out) {
    const h = this.h; let s = x / h;
    if (s < 0) s = 0;
    if (s >= this.n - 1) { out[0] = this.y[this.n - 1] + this.m[this.n - 1] * (x - (this.n - 1) * h); out[1] = this.m[this.n - 1]; return; }
    const i = Math.floor(s), t = s - i, t2 = t * t, t3 = t2 * t;
    const y0 = this.y[i], y1 = this.y[i + 1], m0 = this.m[i] * h, m1 = this.m[i + 1] * h;
    out[0] = (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * m1;
    out[1] = ((6 * t2 - 6 * t) * y0 + (3 * t2 - 4 * t + 1) * m0 + (-6 * t2 + 6 * t) * y1 + (3 * t2 - 2 * t) * m1) / h;
  }
}

export class EamMD extends MorseMD {
  constructor(opts) {
    const tab = opts.table;
    super({ ...opts, pot: { D: 0, alpha: 1, r0: 1, mass: tab.mass, a0: tab.a0, rc: tab.cutoff, symbol: opts.symbol || 'X' } });
    this.tab = tab;
    this.Fs = new Spline(tab.F, tab.drho); this.fs = new Spline(tab.f, tab.dr); this.gs = new Spline(tab.rphi, tab.dr);
    this.rho = new Float64Array(this.n); this.Fp = new Float64Array(this.n);
    this.computeForces();
    if (opts.T) this.initVelocities(opts.T);
  }
  computeForces() {
    if (!this.tab) { this.pe = this.peRaw = this.virial = 0; return; }   // called by the base constructor before the tables are set
    const { cutoff } = this.tab, Lx = this.Lx, Ly = this.Ly, Lz = this.Lz, n = this.n, x = this.x, f = this.f;
    if (this.rho.length !== n) { this.rho = new Float64Array(n); this.Fp = new Float64Array(n); }
    const rho = this.rho, Fp = this.Fp, o = [0, 0], rc2 = cutoff * cutoff, hx = Lx / 2, hy = Ly / 2, hz = Lz / 2;
    rho.fill(0); f.fill(0);
    const pairs = this._pairs || (this._pairs = []);
    let np = 0;
    for (let i = 0; i < n - 1; i++) {
      for (let j = i + 1; j < n; j++) {
        let dx = x[3 * i] - x[3 * j], dy = x[3 * i + 1] - x[3 * j + 1], dz = x[3 * i + 2] - x[3 * j + 2];
        if (dx > hx) dx -= Lx; else if (dx < -hx) dx += Lx;
        if (dy > hy) dy -= Ly; else if (dy < -hy) dy += Ly;
        if (dz > hz) dz -= Lz; else if (dz < -hz) dz += Lz;
        const r2 = dx * dx + dy * dy + dz * dz;
        if (r2 >= rc2) continue;
        const r = Math.sqrt(r2);
        this.fs.eval(r, o); rho[i] += o[0]; rho[j] += o[0];
        if (np * 7 >= pairs.length) pairs.length = (np + 1024) * 7;
        const b = np * 7; pairs[b] = i; pairs[b + 1] = j; pairs[b + 2] = dx; pairs[b + 3] = dy; pairs[b + 4] = dz; pairs[b + 5] = r; pairs[b + 6] = o[1]; np++;
      }
    }
    let pe = 0;
    for (let i = 0; i < n; i++) { this.Fs.eval(rho[i], o); pe += o[0]; Fp[i] = o[1]; }
    let virial = 0;
    for (let k = 0; k < np; k++) {
      const b = k * 7, i = pairs[b], j = pairs[b + 1], dx = pairs[b + 2], dy = pairs[b + 3], dz = pairs[b + 4], r = pairs[b + 5], fpr = pairs[b + 6];
      this.gs.eval(r, o); const phi = o[0] / r, dphi = o[1] / r - o[0] / (r * r);
      pe += phi;
      const dEdr = dphi + (Fp[i] + Fp[j]) * fpr;     // dE/dr for this pair
      const fr = -dEdr / r;
      f[3 * i] += fr * dx; f[3 * i + 1] += fr * dy; f[3 * i + 2] += fr * dz;
      f[3 * j] -= fr * dx; f[3 * j + 1] -= fr * dy; f[3 * j + 2] -= fr * dz;
      virial += fr * r * r;
    }
    this.pe = pe; this.peRaw = pe; this.virial = virial;
  }
  tailEnergyPerAtom() { return 0; }
  pressure() { const V = this.Lx * this.Ly * this.Lz; return (this.n * 8.617333262e-5 * this.temperature() + this.virial / 3) / V; }
  potentialPerAtom() { return this.pe / this.n; }
}
