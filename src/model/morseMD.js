// Molecular dynamics of an fcc metal with a Morse pair potential, periodic boundary conditions.
//   E(r) = D [ exp(-2 a (r - r0)) - 2 exp(-a (r - r0)) ]   (shifted so E(rc) = 0)
// Parameters for Cu are Girifalco & Weizer (1959): D = 0.3429 eV, a = 1.3588 1/A, r0 = 2.866 A, verified by fitting the
// NIST Interatomic Potentials Repository tabulation of that potential (RMS 1e-10 eV). Those parameters were derived from the
// energy of vaporization, the lattice constant and the compressibility, so those three quantities are FITTED, not predicted.
// This is a PAIR potential: it cannot reproduce the Cauchy-violating elastic constants of real metals (C12 = C44 for any pair
// potential in an fcc crystal with atoms on inversion sites), and it has no electron-density (many-body) term.
//
// Units: eV, angstrom, amu. Time unit = sqrt(amu A^2 / eV) = 10.1805 fs.
const KB = 8.617333262e-5;          // eV/K
const TIME_FS = 10.1805055;         // fs per internal time unit

export const MORSE_CU = { D: 0.3429, alpha: 1.3588, r0: 2.866, mass: 63.546, a0: 3.615, rc: 6.5, symbol: 'Cu' };

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function gauss(rnd) { const u = Math.max(1e-12, rnd()), v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

export class MorseMD {
  constructor({ pot = MORSE_CU, cells = 4, nx = cells, ny = cells, nz = cells, a = pot.a0, T = 300, seed = 1, structure = 'fcc', ca = 1.633 } = {}) {
    this.pot = pot;
    this.rnd = mulberry(seed);
    // hcp: orthorhombic 4-atom cell a x a sqrt3 x c (c = ca a), the same cell used for the LAMMPS runs
    const basis = structure === 'bcc' ? [[0, 0, 0], [0.5, 0.5, 0.5]] : structure === 'hcp' ? [[0, 0, 0], [0.5, 0.5, 0], [0.5, 5 / 6, 0.5], [0, 1 / 3, 0.5]] : [[0, 0, 0], [0.5, 0.5, 0], [0.5, 0, 0.5], [0, 0.5, 0.5]];
    const sy = structure === 'hcp' ? Math.sqrt(3) : 1, sz = structure === 'hcp' ? ca : 1;
    const n = basis.length * nx * ny * nz;
    this.n = n;
    this.Lx = nx * a; this.Ly = ny * a * sy; this.Lz = nz * a * sz;
    this.x = new Float64Array(n * 3); this.v = new Float64Array(n * 3); this.f = new Float64Array(n * 3);
    this.x0 = new Float64Array(n * 3);   // unwrapped reference for the MSD
    this.disp = new Float64Array(n * 3); // unwrapped displacement from the start
    this.mass = new Float64Array(n).fill(pot.mass);   // per-atom mass (amu); alloys overwrite entries
    let i = 0;
    for (let ix = 0; ix < nx; ix++) for (let iy = 0; iy < ny; iy++) for (let iz = 0; iz < nz; iz++) for (const b of basis) {
      this.x[3 * i] = (ix + b[0]) * a; this.x[3 * i + 1] = (iy + b[1]) * a * sy; this.x[3 * i + 2] = (iz + b[2]) * a * sz; i++;
    }
    this.x0.set(this.x);
    this.eShift = this.pairE(pot.rc, true);
    this.initVelocities(T);
    this.time = 0;
    this.computeForces();
  }
  get L() { return this.Lx; }   // cubic-box convenience (equal to Lx)
  pairE(r, raw = false) {
    const { D, alpha, r0 } = this.pot;
    const e = Math.exp(-alpha * (r - r0));
    const u = D * (e * e - 2 * e);
    return raw ? u : u - this.eShift;
  }
  initVelocities(T) {
    let px = 0, py = 0, pz = 0;
    for (let i = 0; i < this.n; i++) { const s = Math.sqrt(KB * T / this.mass[i]); for (let k = 0; k < 3; k++) this.v[3 * i + k] = s * gauss(this.rnd); px += this.v[3 * i]; py += this.v[3 * i + 1]; pz += this.v[3 * i + 2]; }
    for (let i = 0; i < this.n; i++) { this.v[3 * i] -= px / this.n; this.v[3 * i + 1] -= py / this.n; this.v[3 * i + 2] -= pz / this.n; }
    this.rescaleTo(T);
  }
  kineticEnergy() { let k = 0; for (let i = 0; i < this.n * 3; i++) k += this.mass[(i / 3) | 0] * this.v[i] * this.v[i]; return 0.5 * k; }
  temperature() { return (2 * this.kineticEnergy()) / (3 * (this.n - 1) * KB); }
  rescaleTo(T) { const t = this.temperature(); if (t > 0) { const s = Math.sqrt(T / t); for (let i = 0; i < this.n * 3; i++) this.v[i] *= s; } }

  computeForces() {
    const { D, alpha, r0, rc } = this.pot, Lx = this.Lx, Ly = this.Ly, Lz = this.Lz, n = this.n, x = this.x, f = this.f;
    f.fill(0); let pe = 0, peRaw = 0, virial = 0;
    const rc2 = rc * rc, hx = Lx / 2, hy = Ly / 2, hz = Lz / 2;
    for (let i = 0; i < n - 1; i++) {
      const xi = x[3 * i], yi = x[3 * i + 1], zi = x[3 * i + 2];
      for (let j = i + 1; j < n; j++) {
        let dx = xi - x[3 * j], dy = yi - x[3 * j + 1], dz = zi - x[3 * j + 2];
        if (dx > hx) dx -= Lx; else if (dx < -hx) dx += Lx;
        if (dy > hy) dy -= Ly; else if (dy < -hy) dy += Ly;
        if (dz > hz) dz -= Lz; else if (dz < -hz) dz += Lz;
        const r2 = dx * dx + dy * dy + dz * dz;
        if (r2 >= rc2) continue;
        const r = Math.sqrt(r2), e = Math.exp(-alpha * (r - r0));
        const raw = D * (e * e - 2 * e);
        pe += raw - this.eShift; peRaw += raw;
        const fr = 2 * alpha * D * (e * e - e) / r;     // -dE/dr / r
        f[3 * i] += fr * dx; f[3 * i + 1] += fr * dy; f[3 * i + 2] += fr * dz;
        f[3 * j] -= fr * dx; f[3 * j + 1] -= fr * dy; f[3 * j + 2] -= fr * dz;
        virial += fr * r2;
      }
    }
    this.pe = pe; this.peRaw = peRaw; this.virial = virial;
  }
  // Long-range (tail) corrections beyond the cutoff, uniform-density approximation (standard for truncated pair potentials):
  //   energy per atom  u_tail = 2 pi rho  integral_rc^inf E(r) r^2 dr
  //   pressure         P_tail = -(2 pi / 3) rho^2 integral_rc^inf r^3 dE/dr dr
  // Integrals by Simpson's rule out to 40 A (the Morse tail is negligible beyond).
  tailIntegrals() {
    const { D, alpha, r0, rc } = this.pot, rmax = 40, N = 4000, h = (rmax - rc) / N;
    let i1 = 0, i2 = 0;
    for (let k = 0; k <= N; k++) {
      const r = rc + k * h, e = Math.exp(-alpha * (r - r0)), w = k === 0 || k === N ? 1 : k % 2 ? 4 : 2;
      i1 += w * D * (e * e - 2 * e) * r * r;
      i2 += w * (2 * alpha * D * (e - e * e)) * r * r * r;      // dE/dr = 2 alpha D (e - e^2)
    }
    return { I1: (i1 * h) / 3, I2: (i2 * h) / 3 };
  }
  pressure() {
    const V = this.Lx * this.Ly * this.Lz, rho = this.n / V;
    const { I2 } = this._tail || (this._tail = this.tailIntegrals());
    return (this.n * KB * this.temperature() + this.virial / 3) / V - (2 * Math.PI / 3) * rho * rho * I2;   // eV/A^3
  }
  tailEnergyPerAtom() { const rho = this.n / (this.Lx * this.Ly * this.Lz); const { I1 } = this._tail || (this._tail = this.tailIntegrals()); return 2 * Math.PI * rho * I1; }
  // One velocity-Verlet step. opts: { dt (internal units), Ttarget, tauT, Ptarget, tauP }
  step(dt = 0.2, { Ttarget = null, tauT = 10, Ptarget = null, tauP = 50, compress = 1.17 } = {}) {
    const ms = this.mass, n3 = this.n * 3;
    for (let i = 0; i < n3; i++) { this.v[i] += 0.5 * dt * this.f[i] / ms[(i / 3) | 0]; const dx = dt * this.v[i]; this.x[i] += dx; this.disp[i] += dx; }
    const box = [this.Lx, this.Ly, this.Lz];
    for (let i = 0; i < n3; i++) { const Li = box[i % 3]; let xi = this.x[i]; if (xi >= Li) xi -= Li; else if (xi < 0) xi += Li; this.x[i] = xi; }
    this.computeForces();
    for (let i = 0; i < n3; i++) this.v[i] += 0.5 * dt * this.f[i] / ms[(i / 3) | 0];
    if (Ttarget !== null) { const t = this.temperature(); if (t > 0) { const lam = Math.sqrt(1 + (dt / tauT) * (Ttarget / t - 1)); for (let i = 0; i < n3; i++) this.v[i] *= lam; } }
    if (Ptarget !== null) {
      const mu = Math.cbrt(1 - compress * (dt / tauP) * (Ptarget - this.pressure()));
      for (let i = 0; i < n3; i++) this.x[i] *= mu;
      this.Lx *= mu; this.Ly *= mu; this.Lz *= mu;
    }
    this.time += dt;
  }
  // Mean squared displacement from the starting lattice (A^2): ~0.01-0.5 in a solid, grows without bound in a liquid.
  msd() { let s = 0; for (let i = 0; i < this.n; i++) s += this.disp[3 * i] ** 2 + this.disp[3 * i + 1] ** 2 + this.disp[3 * i + 2] ** 2; return s / this.n; }
  // Thermodynamic potential energy per atom: unshifted pair energies inside the cutoff plus the tail beyond it.
  potentialPerAtom() { return this.peRaw / this.n + this.tailEnergyPerAtom(); }
  totalEnergy() { return this.pe + this.kineticEnergy(); }
}
export const INTERNAL_TIME_FS = TIME_FS;
export const BOLTZMANN_EV = KB;
