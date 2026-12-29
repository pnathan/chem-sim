// Embedded-atom-method (EAM) molecular dynamics from a LAMMPS "setfl" table (single element).
//   E = sum_i F(rho_i) + 1/2 sum_i sum_j!=i phi(r_ij),   rho_i = sum_j f(r_ij)
// The many-body embedding term F(rho) is what a pair potential lacks: it removes the Cauchy relation C12 = C44 and the E_f = E_coh constraint.
// Tables are interpolated with cubic Hermite splines (node slopes by central differences), and forces use the analytic derivative of the same
// interpolant, so energy is conserved to integrator accuracy.
// Table source: Mishin, Mehl, Papaconstantopoulos, Voter & Kress, Phys. Rev. B 63, 224106 (2001), Cu, as converted to setfl by C. A. Becker and
// served by the NIST Interatomic Potentials Repository (file Cu01.eam.alloy).
import { MorseMD } from './morseMD.js';

// Parse a LAMMPS setfl file with any number of elements. Returns { elements: [{symbol, Z, mass, a0, lattice, F, f}], phi, Nrho, drho, Nr, dr, cutoff }
// where phi[i][j] (j <= i, also mirrored) is r*phi_ij(r) on the r grid. For a single-element file the legacy fields mass, a0, F, f, rphi are also set.
const FALLBACK_A0 = { Cu: 3.615 };
const HCP_CA = { Mg: 1.624, Co: 1.623, Ti: 1.587, Zr: 1.593 };   // measured room-temperature c/a
const ROOM_TEMP_STRUCTURE = { Cu: 'fcc', Ag: 'fcc', Au: 'fcc', Ni: 'fcc', Pd: 'fcc', Pt: 'fcc', Al: 'fcc', Pb: 'fcc', Fe: 'bcc', Mo: 'bcc', Ta: 'bcc', W: 'bcc', Mg: 'hcp', Co: 'hcp', Ti: 'hcp', Zr: 'hcp' };
// Parse a LAMMPS single-element "funcfl" file (pair_style eam): F(rho), the effective charge Z(r) and the density rho(r) on uniform grids. The pair potential is
// phi(r) = 27.2 * 0.529 * Z(r)^2 / r (eV, Hartree and Bohr conversions of the format), so r*phi = 27.2 * 0.529 * Z^2. Returns the same structure as parseSetfl.
const SYMBOL_BY_Z = { 13: 'Al', 22: 'Ti', 24: 'Cr', 26: 'Fe', 27: 'Co', 28: 'Ni', 29: 'Cu', 42: 'Mo', 47: 'Ag', 74: 'W', 78: 'Pt', 79: 'Au', 82: 'Pb' };
export function parseFuncfl(text) {
  const lines = text.split(/\r?\n/), h = lines[1].trim().split(/\s+/), g = lines[2].trim().split(/\s+/).map(Number);
  const [Nrho, drho, Nr, dr, cutoff] = g;
  const nums = lines.slice(3).join(' ').trim().split(/\s+/).map(Number);
  if (nums.length < Nrho + 2 * Nr) throw new Error('funcfl table too short');
  const F = Float64Array.from(nums.slice(0, Nrho)), Z = nums.slice(Nrho, Nrho + Nr), f = Float64Array.from(nums.slice(Nrho + Nr, Nrho + 2 * Nr));
  const rphi = Float64Array.from(Z, (z) => 27.2 * 0.529 * z * z);
  const Zn = Number(h[0]), symbol = SYMBOL_BY_Z[Zn] || `Z${Zn}`;
  const el = { symbol, Z: Zn, mass: Number(h[1]), a0: Number(h[2]), lattice: (h[3] || 'fcc').toLowerCase(), F, f, fij: null };
  return { elements: [el], phi: [[rphi]], Nrho, drho, Nr, dr, cutoff, fs: false, Z: Zn, mass: el.mass, a0: el.a0, lattice: el.lattice, F, f, rphi };
}

export function parseSetfl(text, { fs = false } = {}) {
  const lines = text.split(/\r?\n/);
  const head3 = lines[3].trim().split(/\s+/);
  const nElem = Number(head3[0]), symbols = head3.slice(1, 1 + nElem);
  const g = lines[4].trim().split(/\s+/).map(Number);
  const [Nrho, drho, Nr, dr, cutoff] = [g[0], g[1], g[2], g[3], g[4]];
  const rest = lines.slice(5);
  // each element block: one header line (Z mass a lattice) then Nrho + Nr numbers; then the phi blocks (Nr numbers each) for i >= j
  let pos = 0; const elements = [];
  const takeNums = (count) => {
    const out = new Float64Array(count); let got = 0;
    while (got < count) { if (pos >= rest.length) throw new Error('setfl table too short'); const parts = rest[pos++].trim().split(/\s+/); for (const t of parts) if (t !== '' && got < count) out[got++] = Number(t); }
    return out;
  };
  for (let e = 0; e < nElem; e++) {
    const h = rest[pos++].trim().split(/\s+/);
    const F = takeNums(Nrho);
    let f = null, fij = null;
    if (fs) { fij = []; for (let j = 0; j < nElem; j++) fij.push(takeNums(Nr)); f = fij[e]; }   // Finnis-Sinclair: a density table for every (i, j)
    else f = takeNums(Nr);
    elements.push({ symbol: symbols[e], Z: Number(h[0]), mass: Number(h[1]), a0: Number(h[2]), lattice: h[3], F, f, fij });
  }
  const phi = Array.from({ length: nElem }, () => Array(nElem).fill(null));
  for (let i = 0; i < nElem; i++) for (let j = 0; j <= i; j++) { const v = takeNums(Nr); phi[i][j] = v; phi[j][i] = v; }
  // The Zhou 2004 file's header labels every element 'fcc'. Use the room-temperature structure of each element instead (standard crystallography).
  // The header's lattice constant is the fcc-equivalent one (same nearest-neighbour distance a/sqrt2); for a bcc element the conventional constant is
  // a_fcc * sqrt(2/3) (nearest-neighbour distance a sqrt3 / 2). Checked: Fe 3.5101 -> 2.866 A, and E(a) has its minimum there.
  for (const e of elements) if (!e.a0 && FALLBACK_A0[e.symbol]) e.a0 = FALLBACK_A0[e.symbol];   // some files leave the header lattice constant 0
  for (const e of elements) if (ROOM_TEMP_STRUCTURE[e.symbol]) { if (ROOM_TEMP_STRUCTURE[e.symbol] === 'bcc' && e.lattice === 'fcc') e.a0 *= Math.sqrt(2 / 3); e.lattice = ROOM_TEMP_STRUCTURE[e.symbol]; }
  // hcp: the header constant is the fcc-equivalent one (same nearest-neighbour distance a/sqrt2): hcp a = a_fcc / sqrt2 (Co 3.544 -> 2.506, measured 2.507)
  for (const e of elements) if (HCP_CA[e.symbol] && e.lattice === 'hcp') { e.a0 = e.a0 / Math.SQRT2; e.ca = HCP_CA[e.symbol]; }
  const t = { elements, phi, Nrho, drho, Nr, dr, cutoff, fs };
  if (nElem === 1) Object.assign(t, { Z: elements[0].Z, mass: elements[0].mass, a0: elements[0].a0, lattice: elements[0].lattice, F: elements[0].F, f: elements[0].f, rphi: phi[0][0] });
  return t;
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
  // opts.table from parseSetfl. Pure crystal: opts.element (index or symbol, default 0). Alloy: opts.types = Uint8Array of element indices per atom
  // (length must match the lattice site count).
  constructor(opts) {
    const tab = opts.table;
    const el = typeof opts.element === 'string' ? tab.elements.findIndex((e) => e.symbol === opts.element) : (opts.element ?? 0);
    if (el < 0) throw new Error('element not in table');
    const E = tab.elements[el];
    const structure = opts.structure ?? E.lattice;
    if (structure !== 'fcc' && structure !== 'bcc' && structure !== 'hcp') throw new Error(`lattice ${structure} not supported by the engine`);
    super({ ...opts, a: opts.a ?? E.a0, structure, ca: opts.ca ?? E.ca ?? 1.633, pot: { D: 0, alpha: 1, r0: 1, mass: E.mass, a0: E.a0, rc: tab.cutoff, symbol: E.symbol } });
    this.tab = tab; this.element = el;
    this.skin = opts.skin ?? 0.6;                       // Verlet skin (A) added to the cutoff for the neighbour list
    this.useNeighborList = opts.useNeighborList ?? true; // false: original all-pairs loop (reference path)
    const sp = tab._sp || (tab._sp = { F: [], f: [], g: {} });
    const Fsp = (e) => sp.F[e] || (sp.F[e] = new Spline(tab.elements[e].F, tab.drho));
    // density at an atom of type i due to a neighbour of type j: EAM/alloy uses f_j; Finnis-Sinclair uses the table of the NEIGHBOUR's element block indexed by i
    // (LAMMPS pair_eam_fs: rho_i += rhor[type2rhor[jtype][itype]]). Also physically sensible for Fe-C: C then adds little density to Fe (1.8 vs 200 for Fe-Fe).
    const fsp = (i, j) => { const key = i * 64 + j; return sp.f[key] || (sp.f[key] = new Spline(tab.fs ? tab.elements[j].fij[i] : tab.elements[j].f, tab.dr)); };
    const gsp = (i, j) => { const key = i * 64 + j; return sp.g[key] || (sp.g[key] = new Spline(tab.phi[i][j], tab.dr)); };
    this._Fsp = Fsp; this._fsp = fsp; this._gsp = gsp;
    this.types = new Uint8Array(this.n).fill(el);
    if (!opts.skipBoxCheck) this.assertBox();
    if (opts.types) this.setTypes(opts.types);
    this.rho = new Float64Array(this.n); this.Fp = new Float64Array(this.n);
    this.computeForces();
    if (opts.T) this.initVelocities(opts.T);
  }
  // Minimum-image forces are only correct when every box length exceeds twice the cutoff (otherwise periodic images inside the cutoff are silently dropped).
  assertBox() {
    const need = 2 * this.tab.cutoff;
    if (Math.min(this.Lx, this.Ly, this.Lz) < need - 1e-9) throw new Error(`box ${this.Lx.toFixed(2)} x ${this.Ly.toFixed(2)} x ${this.Lz.toFixed(2)} A is smaller than twice the cutoff (${need.toFixed(2)} A)`);
  }
  // Append atoms (interstitials, extra species): positions is an array of [x, y, z]; type an element index.
  addAtoms(positions, type) {
    const n0 = this.n, n1 = n0 + positions.length, grow = (a, k = 3) => { const b = new Float64Array(n1 * k); b.set(a); return b; };
    this.x = grow(this.x); this.v = grow(this.v); this.f = grow(this.f); this.x0 = grow(this.x0); this.disp = grow(this.disp);
    const m = new Float64Array(n1); m.set(this.mass); const t = new Uint8Array(n1); t.set(this.types);
    positions.forEach((p, k) => { const i = n0 + k; this.x[3 * i] = this.x0[3 * i] = p[0]; this.x[3 * i + 1] = this.x0[3 * i + 1] = p[1]; this.x[3 * i + 2] = this.x0[3 * i + 2] = p[2]; m[i] = this.tab.elements[type].mass; t[i] = type; });
    this.mass = m; this.types = t; this.n = n1; this.rho = new Float64Array(n1); this.Fp = new Float64Array(n1);
    this.computeForces();
  }
  setTypes(types) {
    if (types.length !== this.n) throw new Error('types length mismatch');
    this.types = Uint8Array.from(types);
    for (let i = 0; i < this.n; i++) this.mass[i] = this.tab.elements[this.types[i]].mass;
  }
  // Verlet neighbour list. For each atom i it holds the atoms j > i whose minimum-image distance at build time is below cutoff + skin.
  // Stored CSR-style: neighbours of i are _nlIdx[_nlStart[i] .. _nlStart[i+1]), ascending in j, so the pair order equals the all-pairs loop.
  // Cell list with cells of edge >= cutoff + skin; if the box holds fewer than 3 cells along any axis, every j is scanned instead.
  // Positions are recorded as fractional coordinates (x/L), so a barostat that scales box and positions together does not force a rebuild.
  buildNeighborList() {
    const { cutoff } = this.tab, n = this.n, x = this.x, Lx = this.Lx, Ly = this.Ly, Lz = this.Lz;
    const rl = cutoff + this.skin, rl2 = rl * rl, hx = Lx / 2, hy = Ly / 2, hz = Lz / 2;
    const nx = Math.floor(Lx / rl), ny = Math.floor(Ly / rl), nz = Math.floor(Lz / rl);
    const useCells = Math.min(nx, ny, nz) >= 3;
    let head = null, next = null, cxa = null, cya = null, cza = null;
    if (useCells) {
      head = new Int32Array(nx * ny * nz).fill(-1); next = new Int32Array(n);
      cxa = new Int32Array(n); cya = new Int32Array(n); cza = new Int32Array(n);
      for (let i = 0; i < n; i++) {
        let fx = x[3 * i] / Lx, fy = x[3 * i + 1] / Ly, fz = x[3 * i + 2] / Lz;
        fx -= Math.floor(fx); fy -= Math.floor(fy); fz -= Math.floor(fz);   // wrapped fraction in [0, 1)
        const cx = Math.min(nx - 1, Math.floor(fx * nx)), cy = Math.min(ny - 1, Math.floor(fy * ny)), cz = Math.min(nz - 1, Math.floor(fz * nz));
        cxa[i] = cx; cya[i] = cy; cza[i] = cz;
        const c = (cx * ny + cy) * nz + cz; next[i] = head[c]; head[c] = i;
      }
    }
    const start = new Int32Array(n + 1), cand = new Int32Array(n);
    let idx = new Int32Array(Math.max(64, 32 * n)), nnz = 0;
    for (let i = 0; i < n; i++) {
      start[i] = nnz;
      // candidates: every j > i in the 27 neighbouring cells (distinct cells because nx, ny, nz >= 3), or all j > i in the fallback
      let m = 0;
      if (useCells) {
        for (let ax = -1; ax <= 1; ax++) {
          const ccx = (cxa[i] + ax + nx) % nx;
          for (let ay = -1; ay <= 1; ay++) {
            const ccy = (cya[i] + ay + ny) % ny;
            for (let az = -1; az <= 1; az++) {
              const ccz = (cza[i] + az + nz) % nz;
              for (let j = head[(ccx * ny + ccy) * nz + ccz]; j !== -1; j = next[j]) if (j > i) cand[m++] = j;
            }
          }
        }
      } else for (let j = i + 1; j < n; j++) cand[m++] = j;
      if (nnz + m > idx.length) { const b = new Int32Array(Math.max(2 * idx.length, nnz + m)); b.set(idx.subarray(0, nnz)); idx = b; }
      const xi = x[3 * i], yi = x[3 * i + 1], zi = x[3 * i + 2];
      for (let q = 0; q < m; q++) {
        const j = cand[q];
        let dx = xi - x[3 * j], dy = yi - x[3 * j + 1], dz = zi - x[3 * j + 2];
        if (dx > hx) dx -= Lx; else if (dx < -hx) dx += Lx;
        if (dy > hy) dy -= Ly; else if (dy < -hy) dy += Ly;
        if (dz > hz) dz -= Lz; else if (dz < -hz) dz += Lz;
        if (dx * dx + dy * dy + dz * dz < rl2) idx[nnz++] = j;
      }
      if (nnz - start[i] > 1) idx.subarray(start[i], nnz).sort();   // ascending j, as in the all-pairs loop
    }
    start[n] = nnz;
    const ref = this._refX && this._refX.length === 3 * n ? this._refX : (this._refX = new Float64Array(3 * n));
    const L = [Lx, Ly, Lz];
    for (let k = 0; k < 3 * n; k++) ref[k] = x[k] / L[k % 3];
    this._nlStart = start; this._nlIdx = idx; this._nlN = n; this._nlX = x; this._nlTypes = this.types; this._nlMass = this.mass;
    this._nlRc = cutoff; this._nlSkin = this.skin; this._refL = L; this._nlBuilds = (this._nlBuilds || 0) + 1;
    return nnz;
  }
  // True if the list is missing or stale. Stale = atom count, position array, type or mass array, cutoff or skin changed, or an atom
  // (displacement from the reference in fractional coordinates, minimum image, current box) plus the box strain could have closed a skin.
  // Bound: a pair's distance changes by at most 2 * maxDisp + emax * r_build, with r_build < cutoff + skin; the list is exact while that is < skin.
  _needsNeighborRebuild() {
    if (!this._nlStart) return true;
    const { cutoff } = this.tab, n = this.n, x = this.x, ref = this._refX, Lr = this._refL;
    if (this._nlN !== n || this._nlX !== x || this._nlTypes !== this.types || this._nlMass !== this.mass || this._nlRc !== cutoff || this._nlSkin !== this.skin || ref.length !== 3 * n) return true;
    const L = [this.Lx, this.Ly, this.Lz];
    let emax = 0;
    for (let k = 0; k < 3; k++) { if (!(Lr[k] > 0)) return true; emax = Math.max(emax, Math.abs(L[k] / Lr[k] - 1)); }
    let d2max = 0;
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let k = 0; k < 3; k++) { let d = x[3 * i + k] / L[k] - ref[3 * i + k]; d -= Math.round(d); d *= L[k]; s += d * d; }
      if (s > d2max) d2max = s;
    }
    return 2 * Math.sqrt(d2max) + emax * (cutoff + this.skin) >= this.skin;
  }
  // Pair pass over the neighbour list: same pair data as _collectPairsAll (i < j, dx = x_i - x_j minimum image, only r < cutoff kept).
  _collectPairsList(rho) {
    if (this._needsNeighborRebuild()) this.buildNeighborList();
    const { cutoff } = this.tab, Lx = this.Lx, Ly = this.Ly, Lz = this.Lz, n = this.n, x = this.x, T = this.types, o = [0, 0];
    const rc2 = cutoff * cutoff, hx = Lx / 2, hy = Ly / 2, hz = Lz / 2, st = this._nlStart, nl = this._nlIdx;
    const pairs = this._pairs || (this._pairs = []);
    let np = 0;
    for (let i = 0; i < n; i++) {
      for (let p = st[i], pe = st[i + 1]; p < pe; p++) {
        const j = nl[p];
        let dx = x[3 * i] - x[3 * j], dy = x[3 * i + 1] - x[3 * j + 1], dz = x[3 * i + 2] - x[3 * j + 2];
        if (dx > hx) dx -= Lx; else if (dx < -hx) dx += Lx;
        if (dy > hy) dy -= Ly; else if (dy < -hy) dy += Ly;
        if (dz > hz) dz -= Lz; else if (dz < -hz) dz += Lz;
        const r2 = dx * dx + dy * dy + dz * dz;
        if (r2 >= rc2) continue;
        const r = Math.sqrt(r2);
        this._fsp(T[i], T[j]).eval(r, o); rho[i] += o[0]; const dfj = o[1];      // density at i from a neighbour of type j
        this._fsp(T[j], T[i]).eval(r, o); rho[j] += o[0]; const dfi = o[1];      // density at j from a neighbour of type i
        if (np * 8 >= pairs.length) pairs.length = (np + 1024) * 8;
        const b = np * 8; pairs[b] = i; pairs[b + 1] = j; pairs[b + 2] = dx; pairs[b + 3] = dy; pairs[b + 4] = dz; pairs[b + 5] = r; pairs[b + 6] = dfj; pairs[b + 7] = dfi; np++;
      }
    }
    return np;
  }
  // Original O(N^2) pair pass over all i < j (reference path, used when useNeighborList === false).
  _collectPairsAll(rho) {
    const { cutoff } = this.tab, Lx = this.Lx, Ly = this.Ly, Lz = this.Lz, n = this.n, x = this.x, T = this.types, o = [0, 0];
    const rc2 = cutoff * cutoff, hx = Lx / 2, hy = Ly / 2, hz = Lz / 2;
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
        this._fsp(T[i], T[j]).eval(r, o); rho[i] += o[0]; const dfj = o[1];      // density at i from a neighbour of type j
        this._fsp(T[j], T[i]).eval(r, o); rho[j] += o[0]; const dfi = o[1];      // density at j from a neighbour of type i
        if (np * 8 >= pairs.length) pairs.length = (np + 1024) * 8;
        const b = np * 8; pairs[b] = i; pairs[b + 1] = j; pairs[b + 2] = dx; pairs[b + 3] = dy; pairs[b + 4] = dz; pairs[b + 5] = r; pairs[b + 6] = dfj; pairs[b + 7] = dfi; np++;
      }
    }
    return np;
  }
  computeForces() {
    if (!this.tab) { this.pe = this.peRaw = this.virial = 0; return; }   // called by the base constructor before the tables are set
    const n = this.n, f = this.f, types = this.types;
    if (this.rho.length !== n) { this.rho = new Float64Array(n); this.Fp = new Float64Array(n); }
    if (types.length !== n) this.types = new Uint8Array(n).fill(this.element);
    const T = this.types, rho = this.rho, Fp = this.Fp, o = [0, 0];
    rho.fill(0); f.fill(0);
    const np = this.useNeighborList !== false ? this._collectPairsList(rho) : this._collectPairsAll(rho);
    const pairs = this._pairs;
    let pe = 0;
    for (let i = 0; i < n; i++) { this._Fsp(T[i]).eval(rho[i], o); pe += o[0]; Fp[i] = o[1]; }
    let virial = 0, wxx = 0, wyy = 0, wzz = 0;
    for (let k = 0; k < np; k++) {
      const b = k * 8, i = pairs[b], j = pairs[b + 1], dx = pairs[b + 2], dy = pairs[b + 3], dz = pairs[b + 4], r = pairs[b + 5], dfj = pairs[b + 6], dfi = pairs[b + 7];
      this._gsp(T[i], T[j]).eval(r, o); const phi = o[0] / r, dphi = o[1] / r - o[0] / (r * r);
      pe += phi;
      const dEdr = dphi + Fp[i] * dfj + Fp[j] * dfi;
      const fr = -dEdr / r;
      f[3 * i] += fr * dx; f[3 * i + 1] += fr * dy; f[3 * i + 2] += fr * dz;
      f[3 * j] -= fr * dx; f[3 * j + 1] -= fr * dy; f[3 * j + 2] -= fr * dz;
      virial += fr * r * r; wxx += fr * dx * dx; wyy += fr * dy * dy; wzz += fr * dz * dz;
    }
    this.pe = pe; this.peRaw = pe; this.virial = virial; this.virialXYZ = [wxx, wyy, wzz];
  }
  // Diagonal stress components (eV/A^3), positive = compressive (the box wants to expand); kinetic part omitted (used for 0 K cell relaxation).
  stressXYZ() { const V = this.Lx * this.Ly * this.Lz; return this.virialXYZ.map((w) => w / V); }
  tailEnergyPerAtom() { return 0; }
  pressure() { const V = this.Lx * this.Ly * this.Lz; return (this.n * 8.617333262e-5 * this.temperature() + this.virial / 3) / V; }
  potentialPerAtom() { return this.pe / this.n; }
}
