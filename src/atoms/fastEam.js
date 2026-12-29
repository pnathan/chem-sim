// Fast EAM force loop for the live view. Same physics as src/model/eamMD.js (tests/atomsLive.test.mjs compares the two):
// the density and pair tables are sampled from the same cubic Hermite splines onto a fine grid in r^2 (linear interpolation, no sqrt),
// the embedding function is a flat Hermite spline, and a Verlet list with periodic image shifts allows a box only a few layers thick
// (each box edge only has to exceed cutoff + skin, not twice the cutoff). Half list, two passes, no allocation per step.
// The two hot loops are WebAssembly (fastEam.c, embedded in fastEamWasm.js); this file holds the tables, integrator and bookkeeping.
import { WASM_BASE64 } from './fastEamWasm.js';

const wasmModule = new WebAssembly.Module(Uint8Array.from(atob(WASM_BASE64), (c) => c.charCodeAt(0)));
export const KB = 8.617333262e-5;      // eV/K
export const FS_PER_UNIT = 10.1805055; // fs per internal time unit (eV, A, amu)
const nodes = (K) => (K <= 3 ? 24576 : 8192);   // nodes of the r^2 grid
const R2MIN = 0.8;                     // A^2; closer pairs never occur

function hermite(y, h) {               // returns (x) -> [value, derivative], identical to eamMD.js Spline
  const n = y.length, m = new Float64Array(n);
  for (let i = 1; i < n - 1; i++) m[i] = (y[i + 1] - y[i - 1]) / (2 * h);
  m[0] = (y[1] - y[0]) / h; m[n - 1] = (y[n - 1] - y[n - 2]) / h;
  return { y, m, h, eval(x) {
    let s = x / h; if (s < 0) s = 0;
    if (s >= n - 1) return [y[n - 1] + m[n - 1] * (x - (n - 1) * h), m[n - 1]];
    const i = Math.floor(s), t = s - i, t2 = t * t, t3 = t2 * t, y0 = y[i], y1 = y[i + 1], m0 = m[i] * h, m1 = m[i + 1] * h;
    return [(2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * m1,
      ((6 * t2 - 6 * t) * y0 + (3 * t2 - 4 * t + 1) * m0 + (-6 * t2 + 6 * t) * y1 + (3 * t2 - 2 * t) * m1) / h];
  } };
}

const cache = new WeakMap();           // parsed table -> Map(speciesKey -> sampled tables)
function sampled(table, species) {
  let by = cache.get(table); if (!by) cache.set(table, (by = new Map()));
  const key = species.join(',');
  if (by.has(key)) return by.get(key);
  const K = species.length, M = nodes(K), rc = table.cutoff, rc2 = rc * rc, step = (rc2 - R2MIN) / (M - 1);
  // node (a, b, n): [f, f'/r, phi, phi'/r] together, so one pair touches one cache line per direction
  const tb = new Float64Array(K * K * (M + 1) * 4);
  for (let a = 0; a < K; a++) for (let b = 0; b < K; b++) {
    const A = species[a], B = species[b];
    // density at an atom of type a from a neighbour of type b (Finnis-Sinclair: table of the neighbour, indexed by a)
    const f = hermite(table.fs ? table.elements[B].fij[A] : table.elements[B].f, table.dr), g = hermite(table.phi[A][B], table.dr);
    for (let n = 0; n <= M; n++) {
      const r = Math.sqrt(R2MIN + Math.min(n, M - 1) * step), o = ((a * K + b) * (M + 1) + n) * 4;
      const [fv, fd] = f.eval(r), [gv, gd] = g.eval(r);
      tb[o] = fv; tb[o + 1] = fd / r;
      tb[o + 2] = gv / r; tb[o + 3] = (gd / r - gv / (r * r)) / r;
    }
  }
  const embed = species.map((e) => hermite(table.elements[e].F, table.drho));
  const out = { tb, W: M + 1, embed, invStep: 1 / step };
  by.set(key, out);
  return out;
}

export class FastEam {
  // table: parsed setfl; species: element indices of the table used here; types: local species index per atom;
  // pos: 3N positions (A); box: [Lx, Ly, Lz].
  constructor({ table, species, types, pos, box, skin = 0.8 }) {
    this.table = table; this.species = species; this.K = species.length;
    const n = (this.n = types.length);
    this.rc = table.cutoff; this.skin = skin;
    if (Math.min(...box) < this.rc + 0.05) throw new Error(`box edge ${Math.min(...box).toFixed(2)} A below the cutoff ${this.rc}`);
    const tab = (this.tab = sampled(table, species));
    const ne = tab.embed.map((e) => e.y.length), nemb = ne.reduce((a, b) => a + b, 0);
    const cap = (this.cap = n * 260 + 4096);
    // one linear memory per engine, laid out once
    let top = 1 << 17;   // below this: the wasm stack
    const at = (bytes) => { const o = top; top = (top + bytes + 15) & ~15; return o; };
    const o = {
      x: at(24 * n), f: at(24 * n), rho: at(8 * n), Fp: at(8 * n), L: at(24), vir: at(24), np: at(4), T: at(n),
      head: at(4 * (n + 1)), nj: at(4 * cap), ns: at(cap), cell: at(4 * 4096), next: at(12 * n),
      tb: at(tab.tb.byteLength), emb: at(16 * nemb), ne: at(4 * this.K), eh: at(8 * this.K), pd: at(32 * cap),
    };
    this.o = o;
    const memory = new WebAssembly.Memory({ initial: Math.ceil(top / 65536) + 1 });
    const buf = memory.buffer;
    this.wasm = new WebAssembly.Instance(wasmModule, { env: { memory } }).exports;
    this.x = new Float64Array(buf, o.x, 3 * n); this.f = new Float64Array(buf, o.f, 3 * n); this.rho = new Float64Array(buf, o.rho, n);
    this.L = new Float64Array(buf, o.L, 3); this.vir = new Float64Array(buf, o.vir, 3); this.npv = new Int32Array(buf, o.np, 1);
    this.types = new Uint8Array(buf, o.T, n); this.head = new Int32Array(buf, o.head, n + 1);
    this.x.set(pos); this.L.set(box); this.types.set(types);
    new Float64Array(buf, o.tb, tab.tb.length).set(tab.tb);
    const emb = new Float64Array(buf, o.emb, 2 * nemb);
    let k = 0;
    for (const e of tab.embed) for (let i = 0; i < e.y.length; i++) { emb[k++] = e.y[i]; emb[k++] = e.m[i] * e.h; }
    new Int32Array(buf, o.ne, this.K).set(ne);
    new Float64Array(buf, o.eh, this.K).set(tab.embed.map((e) => e.h));
    this.v = new Float64Array(3 * n); this.disp = new Float64Array(3 * n); this.mass = new Float64Array(n);
    this.setTypes(types);
    this.ref = new Float64Array(3 * n); this.refL = new Float64Array(3); this.stale = true;
    this.pe = 0; this.np = 0; this.builds = 0;
    this.compute();
  }
  setTypes(types) {
    this.types.set(types);
    for (let i = 0; i < this.n; i++) this.mass[i] = this.table.elements[this.species[this.types[i]]].mass;
  }
  wrap() {
    const { x, L, n } = this;
    for (let i = 0; i < 3 * n; i++) { const l = L[i % 3]; let v = x[i]; v -= l * Math.floor(v / l); if (!(v >= 0 && v < l)) v = 0; x[i] = v; }
  }
  build() {
    this.wrap();
    const o = this.o;
    const nnz = this.wasm.build(this.n, this.rc + this.skin, o.x, o.L, o.head, o.nj, o.ns, this.cap, o.cell, o.next);
    if (nnz < 0) throw new Error('neighbour list overflow');
    this.ref.set(this.x); this.refL.set(this.L); this.stale = false; this.builds++;
  }
  needsBuild() {
    if (this.stale) return true;
    const { x, ref, L, refL, n, skin, rc } = this;
    let strain = 0; for (let k = 0; k < 3; k++) strain = Math.max(strain, Math.abs(L[k] / refL[k] - 1));
    const lim = (skin - strain * (rc + skin)) / 2; if (lim <= 0) return true;
    const lim2 = lim * lim, sx = L[0] / refL[0], sy = L[1] / refL[1], sz = L[2] / refL[2];
    for (let i = 0; i < n; i++) {
      const dx = x[3 * i] - ref[3 * i] * sx, dy = x[3 * i + 1] - ref[3 * i + 1] * sy, dz = x[3 * i + 2] - ref[3 * i + 2] * sz;
      if (dx * dx + dy * dy + dz * dz > lim2) return true;
    }
    return false;
  }
  // Scale the box (and the positions with it) by mu per axis.
  scale(mu) {
    for (let k = 0; k < 3; k++) this.L[k] *= mu[k];
    for (let i = 0; i < 3 * this.n; i++) this.x[i] *= mu[i % 3];
  }
  compute() {
    if (this.needsBuild()) this.build();
    const o = this.o, rc2 = this.rc * this.rc;
    this.pe = this.wasm.compute(this.n, this.K, this.tab.W, rc2, R2MIN, this.tab.invStep, o.x, o.T, o.L, o.head, o.nj, o.ns, o.tb, o.emb, o.ne, o.eh, o.rho, o.Fp, o.f, o.pd, o.vir, o.np);
    this.np = this.npv[0];
  }
  // The pairs inside the cutoff from the last compute(): { i, j, d } with d = x_i - x_j (minimum image). Views on the wasm memory.
  pairs() {
    const b = this.x.buffer;
    return { np: this.np, idx: new Int32Array(b, this.o.pd, 8 * this.np), d: new Float32Array(b, this.o.pd, 8 * this.np) };
  }
  // One velocity-Verlet step, dt in fs. External forces (seed springs, pinned carbon) are added by ext(this) after the forces.
  step(dtFs, ext = null) {
    const dt = dtFs / FS_PER_UNIT, { x, v, f, mass, disp, n } = this, vmax = 0.3 / dt;
    for (let i = 0; i < n; i++) {
      const h = (0.5 * dt) / mass[i];
      for (let k = 3 * i; k < 3 * i + 3; k++) {
        let u = v[k] + h * f[k]; if (u > vmax) u = vmax; else if (u < -vmax) u = -vmax;
        v[k] = u; x[k] += dt * u; disp[k] += dt * u;
      }
    }
    this.compute();
    if (ext) ext(this);
    for (let i = 0; i < n; i++) { const h = (0.5 * dt) / mass[i]; for (let k = 3 * i; k < 3 * i + 3; k++) v[k] += h * f[k]; }
  }
  kinetic() { let s = 0; const { v, mass, n } = this; for (let i = 0; i < n; i++) s += mass[i] * (v[3 * i] ** 2 + v[3 * i + 1] ** 2 + v[3 * i + 2] ** 2); return 0.5 * s; }
  temperature() { return (2 * this.kinetic()) / (3 * (this.n - 1) * KB); }
  energyPerAtom() { return (this.pe + this.kinetic()) / this.n; }
  // Diagonal pressure, eV/A^3 (positive = wants to expand).
  pressure() {
    const V = this.L[0] * this.L[1] * this.L[2], p = [0, 0, 0];
    for (let k = 0; k < 3; k++) { let s = 0; for (let i = 0; i < this.n; i++) s += this.mass[i] * this.v[3 * i + k] ** 2; p[k] = (s + this.vir[k]) / V; }
    return p;
  }
  setTemperature(T, rnd) {
    const { v, mass, n } = this;
    for (let i = 0; i < n; i++) { const s = Math.sqrt((KB * T) / mass[i]); for (let k = 0; k < 3; k++) v[3 * i + k] = s * Math.sqrt(-2 * Math.log(Math.max(1e-12, rnd()))) * Math.cos(2 * Math.PI * rnd()); }
    this.removeDrift();
    const t = this.temperature(); if (t > 0) { const s = Math.sqrt(T / t); for (let i = 0; i < 3 * n; i++) v[i] *= s; }
  }
  removeDrift() {
    const { v, mass, n } = this; let M0 = 0; const p = [0, 0, 0];
    for (let i = 0; i < n; i++) { M0 += mass[i]; for (let k = 0; k < 3; k++) p[k] += mass[i] * v[3 * i + k]; }
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) v[3 * i + k] -= p[k] / M0;
  }
}
