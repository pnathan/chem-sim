// The state machine of the live atoms view: builds a thin periodic cell for what the bench says, and makes the molecular dynamics
// follow it (heat in and out for melting and freezing, a Bain distortion for the steel quench, accelerated carbon hops for tempering).
// No DOM, no worker globals: used by mdWorker.js and by tests/atomsLive.test.mjs.
import { FastEam, KB } from './fastEam.js';
import { loadTable, tableIndex, modelTm, MODELS } from './potentials.js';
import { createOrder, updateOrder } from './order.js';
import { plan as makePlan, NAMES, sym } from './plan.js';
import { mulberry32 } from '../util/rng.js';

// atom radius (A): half the nearest-neighbour distance of the element's own metal
export const RADIUS = { FE: 1.25, C: 0.75, CU: 1.28, ZN: 1.37, AL: 1.43, MG: 1.6, PB: 1.75, AG: 1.44, AU: 1.44, NI: 1.25, PD: 1.375, PT: 1.39, MO: 1.36, TA: 1.43, W: 1.37, CO: 1.25, TI: 1.46, ZR: 1.6 };
const DT = 2.5;                 // fs
const DT_FEC = 0.6;             // fs: the Hepburn-Ackland carbon tables are stiff and need a short step
const SKIN = 0.9;
const DISSOLVE_S = 5;           // viewing seconds for carbide carbon to spread through the iron
const MORPH_S = 3;              // viewing seconds over which a shape change already made in the simulation is drawn
const GATHER_S = 4;             // and for tempering carbon to reach the carbide regions
const AUST_A = 3.63, FERR_A = 2.87;                    // lattice constants of iron, A
// Carbon sites are kept in half-units of the body-centred tetragonal cell of iron (axes at 45 degrees to the box in x-z); this gives the
// fraction of the box. n = cell counts of the box.
const boxFrac = (h, n) => [((h[0] - h[2]) / 4 + 0.02) / n[0], (h[1] / 2 + 0.02) / n[1], ((h[0] + h[2]) / 4 + 0.02) / n[2]];
const isOct = (h) => { const s = (h[0] & 1) + (h[1] & 1) + (h[2] & 1); return s === 1 || s === 2; };
// In austenite (fcc) only the c-axis kind of these is a gap between iron atoms; the others are squeezed between two of them.
const isFccOct = (h) => ((h[0] ^ h[2]) & 1) === 0 && ((h[0] ^ h[1]) & 1) === 1;
// hops to the neighbouring gaps: fcc has twelve, bcc the six unit steps
const FCC_HOPS = [[2, 0, 0], [-2, 0, 0], [0, 0, 2], [0, 0, -2], ...[-1, 1].flatMap((a) => [-1, 1].flatMap((b) => [[a, b, a], [a, b, -a]]))];
const BCC_HOPS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const OCT = [[0, 0.5, 0], [0.5, 0, 0.5], [0.5, 0, 0], [0, 0.5, 0.5], [0, 0, 0.5], [0.5, 0.5, 0]];   // the first two are the c-axis (y) sites

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// Lattice in a box that is about 3:2 in the picture plane and a few atomic layers deep. Fractional coordinates + cell counts.
export function latticeFor(structure, nn, iron, rc) {
  const minEdge = rc + SKIN + 0.25;
  let basis, cell, nx, ny, nz;
  if (iron) {   // both irons as one face-centred tetragonal cell (c along y): c = a is fcc (austenite), c = a / sqrt2 is bcc. Seen along a
    basis = [[0, 0, 0], [0.5, 0.5, 0], [0.5, 0, 0.5], [0, 0.5, 0.5]];   // cube axis of austenite, so that columns of atoms line up.
    const a = structure === 'fcc' ? AUST_A : FERR_A * Math.SQRT2, c = structure === 'fcc' ? AUST_A : FERR_A;
    cell = [a, c, a]; nx = 12; ny = 10; nz = 2;
    while (nz * AUST_A < minEdge) nz++;
  } else {
    if (structure === 'fcc') { const a = nn * Math.SQRT2; basis = [[0, 0, 0], [0.5, 0.5, 0], [0.5, 0, 0.5], [0, 0.5, 0.5]]; cell = [a, a, a]; }
    else if (structure === 'bcc') { const a = (2 * nn) / Math.sqrt(3); basis = [[0, 0, 0], [0.5, 0.5, 0.5]]; cell = [a, a, a]; }
    else { basis = [[0, 0, 0], [0.5, 0.5, 0], [0.5, 5 / 6, 0.5], [0, 1 / 3, 0.5]]; cell = [nn, nn * Math.sqrt(3), nn * 1.63]; }
    nz = Math.max(1, Math.ceil(minEdge / cell[2]));
    const perColumn = basis.length * nz, columns = 1050 / perColumn;
    const w = Math.sqrt(columns * cell[0] * cell[1] * 1.5);
    nx = Math.max(Math.ceil(minEdge / cell[0]), Math.round(w / cell[0]));
    ny = Math.max(Math.ceil(minEdge / cell[1]), Math.round(w / 1.5 / cell[1]));
  }
  const frac = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) for (const b of basis) {
    frac.push((i + b[0] + 0.02) / nx, (j + b[1] + 0.02) / ny, (k + b[2] + 0.02) / nz);
  }
  return { frac, box: [nx * cell[0], ny * cell[1], nz * cell[2]], cells: [nx, ny, nz], n: frac.length / 3 };
}

export class Sim {
  constructor({ read, seed = 5 }) {
    this.read = read; this.rnd = mulberry32(seed);
    this.eng = null; this.spec = null; this.plan = { kind: 'empty' };
    this.generation = 0; this.timePs = 0; this.viewT = 0; this.steps = 0;
    this.shift = 0; this.fade = 0;
  }

  // Latest bench state. Loads the potential when it is needed; a later call supersedes an earlier one.
  async apply(state) {
    const p = makePlan(state);
    const gen = ++this.generation;
    if (p.kind !== 'cell') { this.plan = p; this.eng = null; this.cell = null; return p; }
    const table = await loadTable(p.model, this.read);
    if (gen !== this.generation) return p;
    const c = this.cell;
    // a liquid has no lattice of its own: keep whatever cell is there
    if (c && (p.state === 'liquid' || p.state === 'demix') && !p.ironCell && !c.p.ironCell) p.structure = c.p.structure;
    if (c && this.sameCell(c, p, table)) {   // only temperature, fractions or proportions changed: no rebuild
      this.plan = p; c.p = p; c.targetComp = p.comp; c.Tm = modelTm(p.model, p.comp);
      this.planShape(c, false);
    } else this.configure(p, table);
    return p;
  }

  sameCell(c, p, table) {
    if (c.p.model !== p.model || c.p.ironCell !== p.ironCell || (!p.ironCell && c.p.structure !== p.structure)) return false;
    const els = Object.keys(p.comp).filter((e) => e !== 'C' && tableIndex(table, e) >= 0);
    if (els.length !== c.els.length || els.some((e) => !c.els.includes(e))) return false;
    const want = (p.comp.C ?? 0) > 0 ? Math.round((p.comp.C / (1 - p.comp.C)) * c.nMetal) : 0;
    return Math.abs(want - c.carbons.length) <= Math.max(1, 0.05 * want);
  }

  configure(p, table) {
    this.plan = p;
    const comp = p.comp;
    const els = Object.keys(comp).filter((e) => e !== 'C' && tableIndex(table, e) >= 0);
    const hasC = (comp.C ?? 0) > 0 && tableIndex(table, 'C') >= 0;
    const rc = table.cutoff;
    let nn = 0, s = 0; for (const e of els) { nn += comp[e] * 2 * RADIUS[e]; s += comp[e]; } nn /= s || 1;
    const old = this.cell;
    const need = (rc0) => rc0 + SKIN + 0.25;
    const fresh = !old || old.p.ironCell !== p.ironCell || (!p.ironCell && old.p.structure !== p.structure)
      || Math.min(...this.eng.L) < need(rc) - 0.3;
    let elem, pos, box, cells, disp = null, vel = null;
    if (fresh) {
      const lat = latticeFor(p.structure, nn, p.ironCell, rc);
      box = lat.box.slice(); cells = lat.cells;
      pos = new Float64Array(lat.n * 3);
      for (let i = 0; i < lat.n; i++) for (let k = 0; k < 3; k++) pos[3 * i + k] = lat.frac[3 * i + k] * box[k];
      elem = this.assign(lat.n, comp, els);
      if (old) this.fade = 1;
    } else {
      // keep every metal atom where it is; change potential, box and carbon around it
      cells = old.cells;
      const eng = this.eng, nMetal = old.nMetal;
      box = Array.from(eng.L);
      const scale = p.ironCell ? 1 : nn / old.nn;
      box = box.map((v) => Math.max(v * scale, rc + SKIN + 0.25));
      pos = new Float64Array(nMetal * 3); vel = new Float64Array(nMetal * 3);
      for (let i = 0; i < nMetal; i++) for (let k = 0; k < 3; k++) { pos[3 * i + k] = (eng.x[3 * i + k] / eng.L[k]) * box[k]; vel[3 * i + k] = eng.v[3 * i + k]; }
      elem = old.elem.slice(0, nMetal).map((e) => (els.includes(e) ? e : els[0]));
    }
    const nMetal = elem.length;

    // carbon on octahedral sites (iron only)
    const carbons = [];
    if (hasC) {
      const want = Math.round((comp.C / (1 - comp.C)) * nMetal);
      const keep = !fresh && old.carbons.length ? old.carbons.slice(0, want) : [];
      for (const c of keep) carbons.push(c);
      const [nx, ny, nz] = cells;
      const austenite = box[1] / ny > 0.85 * (box[0] / nx);
      let guard = 0;
      while (carbons.length < want && guard++ < 100000) {
        const b = OCT[austenite ? Math.floor(this.rnd() * 2) : Math.floor(this.rnd() * 6)];
        const h = [2 * Math.floor(this.rnd() * (nx + nz)) + Math.round(2 * b[0]), 2 * Math.floor(this.rnd() * ny) + Math.round(2 * b[1]), 2 * Math.floor(this.rnd() * (nx + nz)) + Math.round(2 * b[2])];
        if (carbons.some((c) => this.hDist(c.h, h, cells, box) < 3)) continue;
        carbons.push({ h, carbide: false, target: null, path: null });
      }
    }
    const n = nMetal + carbons.length;
    const x = new Float64Array(3 * n); x.set(pos);
    carbons.forEach((c, k) => {
      const i = nMetal + k, have = !fresh && k < old.carbons.length && this.eng.n > old.nMetal + k;
      const site = boxFrac(c.h, cells);
      for (let a = 0; a < 3; a++) x[3 * i + a] = have ? (this.eng.x[3 * (old.nMetal + k) + a] / this.eng.L[a]) * box[a] : site[a] * box[a];
    });
    const all = [...els, ...(hasC ? ['C'] : [])];
    const species = all.map((e) => tableIndex(table, e));
    const types = new Uint8Array(n);
    for (let i = 0; i < nMetal; i++) types[i] = all.indexOf(elem[i]);
    for (let k = 0; k < carbons.length; k++) types[nMetal + k] = all.indexOf('C');
    const eng = new FastEam({ table, species, types, pos: x, box, skin: SKIN });
    const Tm = modelTm(p.model, comp);
    const thermal = this.targetK(p, Tm);
    eng.setTemperature(fresh ? Math.min(thermal, 0.9 * Tm) : Math.min(thermal, 1.5 * Tm), this.rnd);
    if (vel) eng.v.set(vel);
    if (!fresh && this.eng) disp = this.eng.disp;
    if (disp) eng.disp.set(disp.subarray(0, Math.min(disp.length, eng.disp.length)));

    const cell = {
      p, table, els, all, nn, cells, N: nMetal, nMetal, elem: [...elem, ...carbons.map(() => 'C')], carbons, Tm,
      isMetal: Array.from({ length: n }, (_, i) => (i < nMetal ? 1 : 0)),
      order: createOrder(n), sFrac: 1, bias: 0, seed: null, heater: null, grow: 0, drive: null, targetComp: comp,
    };
    if (old && !fresh) { cell.sFrac = old.sFrac; cell.bias = old.p.state === p.state ? old.bias : 0; cell.seed = old.seed; cell.drive = old.drive; }
    cell.fresh = !old;   // the first cell of a cold charge is built with its carbide already in place
    this.eng = eng; this.cell = cell;
    this.measure(true);
    this.planShape(old, fresh);
  }

  // element of each metal site: random (stirred), with exactly the right counts
  assign(n, comp, els) {
    const sum = els.reduce((a, e) => a + comp[e], 0);
    const elem = [];
    let acc = 0;
    els.forEach((e, k) => { acc += comp[e] / sum; const upto = k === els.length - 1 ? n : Math.round(acc * n); while (elem.length < upto) elem.push(e); });
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)); [elem[i], elem[j]] = [elem[j], elem[i]]; }
    return elem;
  }

  // c/a of the iron cell (fcc is sqrt 2)
  ca() { const c = this.cell, [nx, ny, nz] = c.cells, L = this.eng.L; return (L[1] / ny) / Math.sqrt((L[0] / nx) * (L[2] / nz) / 2); }

  // Start a driven shape change when the iron lattice the bench asks for differs from the one in the box.
  planShape(old, fresh) {
    const c = this.cell, p = c.p;
    if (!p.ironCell) return;
    const want = p.state === 'solid' && p.structure === 'fcc' && p.steel?.family !== 'martensite' ? Math.SQRT2 : 1;
    const now = this.ca(), isFcc = now > 1.25;
    if (fresh && p.steel?.family === 'martensite') {   // show the quench itself: start as austenite
      const [nx, ny, nz] = c.cells, eng = this.eng;
      const mu = [nx * AUST_A / eng.L[0], ny * AUST_A / eng.L[1], nz * AUST_A / eng.L[2]];
      eng.scale(mu);
      c.drive = { from: Math.SQRT2, to: 1, t: -1.5, T: 5, kind: 'quench' };
      return;
    }
    if (c.drive) { if ((c.drive.to > 1.2) === (want > 1.2)) return; }
    if ((want > 1.2) === isFcc && !c.drive) return;
    const slow = p.steel?.family === 'ferrite' || want > 1.2;
    c.grow = 0; c.seed = null;
    c.drive = { from: c.drive ? now : now, to: want > 1.2 ? Math.SQRT2 : 1, t: 0, T: slow ? 8 : 5, kind: want > 1.2 ? 'heat' : p.steel?.family === 'martensite' ? 'quench' : 'slow' };
  }

  targetK(p, Tm) {
    const ratio = p.liquidusK ? Tm / p.liquidusK : 1;
    const t = p.TK * ratio;
    if (p.state === 'liquid' || p.state === 'demix') return clamp(t, 1.15 * Tm, 2.0 * Tm);
    if (p.state === 'mix') return Tm;
    return clamp(t, 30, 0.9 * Tm);
  }

  // metal atom indices whose fractional x (after the display shift) lies in [a, b)
  strip(a, b) {
    const eng = this.eng, out = [];
    for (let i = 0; i < this.cell.nMetal; i++) { let f = eng.x[3 * i] / eng.L[0] + this.shift; f -= Math.floor(f); if (f >= a && f < b) out.push(i); }
    return out;
  }

  // Nucleate a crystal: atoms in a strip are drawn onto lattice sites by springs that are released again.
  startSeed(width) {
    const c = this.cell, eng = this.eng, p = c.p;
    const lat = latticeFor(p.structure, c.nn, p.ironCell, c.table.cutoff);
    const L = eng.L, free = new Set(Array.from({ length: c.nMetal }, (_, i) => i)), pairs = [];
    for (let s = 0; s < lat.n; s++) {
      const f = lat.frac[3 * s];
      let shown = f + this.shift; shown -= Math.floor(shown);
      if (shown >= width) continue;
      const site = [f * L[0], lat.frac[3 * s + 1] * L[1], lat.frac[3 * s + 2] * L[2]];
      let best = -1, bd = Infinity;
      for (const i of free) { let d2 = 0; for (let k = 0; k < 3; k++) { let d = eng.x[3 * i + k] - site[k]; d -= L[k] * Math.round(d / L[k]); d2 += d * d; } if (d2 < bd) { bd = d2; best = i; } }
      if (best < 0) break;
      free.delete(best);
      pairs.push({ i: best, fx: f, fy: lat.frac[3 * s + 1], fz: lat.frac[3 * s + 2] });
    }
    c.seed = { pairs, age: 0 };
  }

  applySprings(eng) {
    const c = this.cell, L = eng.L;
    const spring = (i, tx, ty, tz, k) => {
      const t = [tx, ty, tz];
      for (let a = 0; a < 3; a++) { let d = t[a] - eng.x[3 * i + a]; d -= L[a] * Math.round(d / L[a]); eng.f[3 * i + a] += clamp(k * d, -3, 3) - 0.02 * eng.v[3 * i + a] * eng.mass[i] * (k > 0 ? 1 : 0); }
    };
    if (c.seed) {
      const k = 1.5 * Math.min(1, c.seed.age / 1.0);
      for (const s of c.seed.pairs) spring(s.i, s.fx * L[0], s.fy * L[1], s.fz * L[2], k);
    }
    for (let q = 0; q < c.carbons.length; q++) {
      const cb = c.carbons[q];
      if (!cb.carbide || cb.path) continue;
      const to = this.sitePosition(cb.h, this.holdOffset);
      spring(c.nMetal + q, to[0], to[1], to[2], 4);
    }
  }

  hDist(a, b, cells, box) {
    let d2 = 0;
    const fa = boxFrac(a, cells), fb = boxFrac(b, cells);
    for (let k = 0; k < 3; k++) { let d = fa[k] - fb[k]; d -= Math.round(d); d2 += (d * box[k]) ** 2; }
    return Math.sqrt(d2);
  }

  // Shift of the iron lattice from its ideal place, in box cells (the crystal may have drifted, or regrown after melting).
  latticeOffset() {
    const c = this.cell, eng = this.eng, L = eng.L, n = c.cells;
    const phase = [[1, 1, 1], [1, 1, -1], [1, -1, 1]].map((G) => {
      let re = 0, im = 0;
      for (let i = 0; i < c.nMetal; i++) {
        let a = 0; for (let k = 0; k < 3; k++) a += G[k] * ((eng.x[3 * i + k] / L[k]) * n[k] - 0.02);
        re += Math.cos(2 * Math.PI * a); im += Math.sin(2 * Math.PI * a);
      }
      return Math.atan2(im, re) / (2 * Math.PI);
    });
    return [(phase[1] + phase[2]) / 2, (phase[0] - phase[2]) / 2, (phase[0] - phase[1]) / 2];
  }

  // box position (A) of an octahedral site
  sitePosition(h, off) {
    const c = this.cell, f = boxFrac(h, c.cells);
    return f.map((v, k) => { const u = v + off[k] / c.cells[k]; return (u - Math.floor(u)) * this.eng.L[k]; });
  }

  // octahedral site nearest to where carbon atom q actually is
  nearestSite(q, off, fccOnly = false) {
    const c = this.cell, eng = this.eng, i = c.nMetal + c.carbons.indexOf(q), [nx, ny, nz] = c.cells;
    const X = (eng.x[3 * i] / eng.L[0] - off[0] / nx) * nx - 0.02, Y = (eng.x[3 * i + 1] / eng.L[1] - off[1] / ny) * ny - 0.02, Z = (eng.x[3 * i + 2] / eng.L[2] - off[2] / nz) * nz - 0.02;
    const u = [2 * (X + Z), 2 * Y, 2 * (Z - X)], box = Array.from(eng.L), here = boxFrac(u, c.cells);
    let best = null, bd = Infinity;
    const allowed = fccOnly || this.ca() > 1.2 ? isFccOct : isOct;
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let d = -2; d <= 2; d++) {
      const h = [Math.round(u[0]) + a, Math.round(u[1]) + b, Math.round(u[2]) + d];
      if (!allowed(h)) continue;
      const f = boxFrac(h, c.cells);
      let r = 0; for (let k = 0; k < 3; k++) { let dd = f[k] - here[k]; dd -= Math.round(dd); r += (dd * box[k]) ** 2; }
      if (r < bd) { bd = r; best = h; }
    }
    return best;
  }

  // Put carbon q in the gap at its site. The iron around it need not be where the ideal lattice has it (the carbide regions are
  // badly strained), so the position is pushed out of any atom it would land on.
  place(q, off) {
    const c = this.cell, eng = this.eng, L = eng.L, i = c.nMetal + c.carbons.indexOf(q), at = this.sitePosition(q.h, off);
    for (let it = 0; it < 12; it++) {
      const push = [0, 0, 0];
      let worst = 0;
      for (let j = 0; j < eng.n; j++) {
        if (j === i) continue;
        const d = [0, 1, 2].map((k) => { const x = at[k] - eng.x[3 * j + k]; return x - L[k] * Math.round(x / L[k]); });
        const r = Math.hypot(d[0], d[1], d[2]), min = j < c.nMetal ? 1.75 : 2.3;
        if (r >= min) continue;
        worst = Math.max(worst, min - r);
        for (let k = 0; k < 3; k++) push[k] += (d[k] / (r || 1)) * (min - r) * 0.6;
      }
      if (worst < 0.05) break;
      for (let k = 0; k < 3; k++) at[k] += push[k];
    }
    for (let k = 0; k < 3; k++) { eng.x[3 * i + k] = at[k]; eng.v[3 * i + k] *= 0.3; }
  }

  // Plan a walk of carbon q to a site as a chain of hops between neighbouring octahedral sites, spread over dur viewing seconds.
  walk(q, goal, dur, kind, off) {
    const c = this.cell, box = Array.from(this.eng.L);
    let h = this.nearestSite(q, off, kind === 'dissolve') ?? q.h;
    const path = [];
    const fcc = kind === 'dissolve' || this.ca() > 1.2, allowed = fcc ? isFccOct : isOct;
    for (let n = 0; n < 60 && this.hDist(h, goal, c.cells, box) > 0.6; n++) {
      let bd = this.hDist(h, goal, c.cells, box), next = null;
      for (const m of fcc ? FCC_HOPS : BCC_HOPS) {
        const o = [h[0] + m[0], h[1] + m[1], h[2] + m[2]];
        if (!allowed(o)) continue;
        const d = this.hDist(o, goal, c.cells, box);
        if (d < bd - 0.05) { bd = d; next = o; }
      }
      if (!next) break;
      h = next; path.push(h);
    }
    path.push(goal);
    q.start = this.nearestSite(q, off, kind === 'dissolve') ?? q.h; q.path = path; q.k = 0; q.t = 0; q.dur = dur; q.kind = kind;
  }

  // Carbon movement: gathering into carbide regions, dissolving back into the iron, and the odd random hop. Every move is a hop from
  // one octahedral site to the next, far faster than real diffusion (disclosed in the view).
  hopCarbon(dtView) {
    const c = this.cell, p = c.p, st = p.steel;
    if (!st || !c.carbons.length || p.state !== 'solid') return;
    const quenched = st.family === 'martensite' && st.temper <= 0.03;   // as quenched: the bench says every carbon is dissolved
    const tempering = st.family === 'martensite' && st.temper > 0.03;
    const want = Math.round((quenched ? 0 : st.carbide) * c.carbons.length);
    const held = c.carbons.filter((q) => q.carbide).length;
    let off = null;
    const offset = () => off ?? (off = this.latticeOffset());
    const box = Array.from(this.eng.L);
    if (want > held && !c.drive) {
      for (const q of c.carbons) if (!q.path) q.h = this.nearestSite(q, offset()) ?? q.h;
      for (let i = 0; i < want - held; i++) {
        // the free carbon nearest to a carbide region goes next
        let best = null, bd = Infinity, at = null;
        for (const q of c.carbons) if (!q.carbide) for (const r of this.carbideRegions()) { const d = this.hDist(q.h, r, c.cells, box); if (d < bd) { bd = d; best = q; at = r; } }
        if (!best) break;
        best.carbide = true; best.target = this.carbideSite(c.carbons, at);
        this.walk(best, best.target, c.fresh ? 0 : GATHER_S * (0.5 + 0.5 * (i + 1) / (want - held)), 'gather', offset());
      }
    } else if (held > want) this.dissolve(held - want, quenched ? 0 : DISSOLVE_S);
    for (const q of c.carbons) {
      if (!q.path) continue;
      if (quenched && q.kind === 'dissolve') q.dur = 0;
      q.t += dtView;
      q.k = q.dur > 0 ? Math.min(q.path.length, Math.floor((q.t / q.dur) * q.path.length)) : q.path.length;
      if (q.k < q.path.length) continue;
      if (q.kind === 'gather') { q.h = q.target; this.place(q, offset()); }
      q.path = null;
    }
  }

  // Carbide carbon goes back into the iron. The simulated cell is reset at once to a whole iron lattice with every carbon in its own
  // gap, well apart; what is drawn is each carbon hopping there from where it was (dragging the simulated atoms through a hot
  // lattice wrecks it, and the real hops are far too rare for this clock in any case).
  dissolve(count, dur) {
    const c = this.cell, eng = this.eng, L = eng.L, box = [c.cells[0], c.cells[1], c.cells[2]].map((n) => n * AUST_A), off = this.latticeOffset(), zero = [0, 0, 0];
    for (const q of c.carbons) if (!q.path) q.h = this.nearestSite(q, off, true) ?? q.h;
    const leaving = new Set(c.carbons.filter((q) => q.carbide).slice(0, count));
    for (const q of c.carbons) if (!q.carbide && c.carbons.some((r) => r !== q && this.hDist(r.h, q.h, c.cells, box) < 3)) leaving.add(q);
    // carbide that stays must sit in gaps that exist in fcc iron
    for (const q of c.carbons) if (q.carbide && !leaving.has(q)) q.target = q.h;
    const walks = [];
    for (const q of leaving) {
      const from = q.h;
      q.carbide = false; q.target = null;
      q.h = this.freeSite(c.carbons, q);
      walks.push([q, from, q.h]);
    }
    // the iron back on its lattice as austenite, every carbon in its gap; a change of shape is only drawn gradually
    if (this.ca() < 1.4) {
      c.morph = { from: Array.from(L), t: 0 };
      const [nx, ny, nz] = c.cells, a = AUST_A * 1.014;
      eng.L[0] = nx * a; eng.L[1] = ny * a; eng.L[2] = nz * a;
      c.drive = null; c.grow = 0; c.seed = null;
    }
    const lat = latticeFor('fcc', 0, true, c.table.cutoff);
    for (let i = 0; i < c.nMetal; i++) for (let k = 0; k < 3; k++) eng.x[3 * i + k] = lat.frac[3 * i + k] * L[k];
    for (const q of c.carbons) { const at = this.sitePosition(q.h, zero), i = c.nMetal + c.carbons.indexOf(q); for (let k = 0; k < 3; k++) eng.x[3 * i + k] = at[k]; }
    eng.stale = true;
    eng.setTemperature(c.thermo?.T ?? 600, this.rnd);
    eng.compute();
    for (const [q, from, to] of walks) {
      q.h = from; this.walk(q, to, dur, 'dissolve', zero);
      q.start = from; q.h = to;
    }
  }

  // Mean number of other carbon atoms within 4 A of a carbon atom, relative to what a random spread would give.
  carbonClustering() {
    const c = this.cell, eng = this.eng, L = eng.L, n = c.carbons.length;
    if (n < 2) return 0;
    let pairs = 0;
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
      let d2 = 0;
      for (let k = 0; k < 3; k++) { let d = eng.x[3 * (c.nMetal + a) + k] - eng.x[3 * (c.nMetal + b) + k]; d -= L[k] * Math.round(d / L[k]); d2 += d * d; }
      if (d2 < 16) pairs++;
    }
    return (2 * pairs) / n / ((n - 1) * (4 / 3) * Math.PI * 64 / (L[0] * L[1] * L[2]));
  }

  // a random site of the c-axis kind (the octahedral sites of fcc iron) with no other carbon near: where dissolving carbon goes
  freeSite(carbons, self) {
    const c = this.cell, [nx, ny, nz] = c.cells, box = Array.from(this.eng.L);
    let best = null, bd = -1;
    for (let t = 0; t < 120; t++) {
      const b = OCT[Math.floor(this.rnd() * 2)];
      const h = [2 * Math.floor(this.rnd() * (nx + nz)) + Math.round(2 * b[0]), 2 * Math.floor(this.rnd() * ny) + Math.round(2 * b[1]), 2 * Math.floor(this.rnd() * (nx + nz)) + Math.round(2 * b[2])];
      let near = Infinity;
      for (const q of carbons) if (q !== self) near = Math.min(near, this.hDist(q.h, h, c.cells, box));
      if (near > bd) { bd = near; best = h; }
      if (near > 4.5) break;
    }
    return best;
  }

  // centres of the two carbide regions (fixed in the box; their place in the picture follows the display shift)
  carbideRegions() {
    const [nx, ny, nz] = this.cell.cells;
    return [[0.27, 0.68], [0.73, 0.32]].map(([px, py]) => {
      const X = (px - this.shift) * nx, Z = 0.5 * nz;
      return [Math.round(2 * (X + Z)), Math.round(2 * py * ny), Math.round(2 * (Z - X))];
    });
  }

  // nearest free octahedral site to a region centre, keeping carbons apart
  carbideSite(carbons, centre) {
    const c = this.cell, box = Array.from(this.eng.L);
    const taken = carbons.filter((q) => q.target).map((q) => q.target);
    let best = null, bd = Infinity;
    for (let dx = -8; dx <= 8; dx++) for (let dy = -8; dy <= 8; dy++) for (let dz = -8; dz <= 8; dz++) {
      const h = [centre[0] + dx, centre[1] + dy, centre[2] + dz];
      if (!(this.ca() > 1.2 ? isFccOct : isOct)(h)) continue;
      const d = this.hDist(h, centre, c.cells, box);
      if (d >= bd || taken.some((t) => this.hDist(t, h, c.cells, box) < 2.8)) continue;
      bd = d; best = h;
    }
    return best ?? centre;
  }

  // fraction of all carbon that has arrived in a carbide region
  gathered() {
    const c = this.cell, box = Array.from(this.eng.L);
    if (!c.carbons.length) return 0;
    return c.carbons.filter((q) => q.carbide && !q.path && q.target && this.hDist(q.h, q.target, c.cells, box) < 0.6).length / c.carbons.length;
  }

  measure(reset = false) {
    const c = this.cell, eng = this.eng;
    if (reset) c.order.first = true;
    const bcc = c.p.ironCell ? this.ca() < 1.2 : c.p.structure === 'bcc';
    const nn = c.p.ironCell ? (bcc ? 2.49 : 2.58) : c.nn;
    updateOrder(c.order, eng, (bcc ? 1.38 : 1.35) * nn, c.isMetal, reset ? 1 : 0.5);
    let a = 0; for (let i = 0; i < c.nMetal; i++) if (c.order.order[i] > 0.5) a++;
    c.ordered = a / c.nMetal;
    c.sFrac = clamp((c.ordered - 0.03) / 0.93, 0, 1);
  }

  // Fraction of like neighbours above what random mixing would give (0 mixed, 1 fully separated). Metals only.
  segregation() {
    const c = this.cell, { np, idx, d } = this.eng.pairs();
    if (c.els.length < 2) return 0;
    let like = 0, tot = 0; const r2 = (1.35 * c.nn) ** 2;
    for (let k = 0; k < np; k++) {
      const b = 8 * k, i = idx[b], j = idx[b + 1];
      if (i >= c.nMetal || j >= c.nMetal || d[b + 2] ** 2 + d[b + 3] ** 2 + d[b + 4] ** 2 > r2) continue;
      tot++; if (c.elem[i] === c.elem[j]) like++;
    }
    const count = {}; for (let i = 0; i < c.nMetal; i++) count[c.elem[i]] = (count[c.elem[i]] ?? 0) + 1;
    const rand = Object.values(count).reduce((a, v) => a + (v / c.nMetal) ** 2, 0);
    return tot ? (like / tot - rand) / (1 - rand) : 0;
  }

  // How fast the worker should run: faster while something is changing.
  busy() {
    const c = this.cell; if (!c) return false;
    const p = c.p;
    if (c.drive || c.seed || c.heater) return true;
    if (p.state === 'mix') return Math.abs(c.sFrac - p.solidTarget) > 0.12;
    if (p.state === 'solid') return c.sFrac < 0.8 && !p.ironCell;
    if (p.state === 'liquid') return c.sFrac > 0.15;
    return true;
  }

  // Advance by nSteps of 2.5 fs; dtView is the viewing time (s) that has passed, for the animations that are paced for the eye.
  tick(nSteps, dtView = 0.033) {   // nSteps counts 2.5 fs of simulated time each
    const c = this.cell, eng = this.eng;
    if (!c || !eng) return;
    const p = c.p, Tm = c.Tm;
    this.viewT += dtView;
    this.fade = Math.max(0, this.fade - dtView);
    const dt = p.model === 'fec-hepburn' ? DT_FEC : DT, sub = Math.max(1, Math.round((nSteps * DT) / dt));
    const dtPs = (sub * dt) / 1000;
    this.swapTypes(dtView);
    this.control(dtPs);
    if (c.morph && (c.morph.t += dtView) >= MORPH_S) c.morph = null;
    this.hopCarbon(Math.min(dtView, dtPs / 0.3));   // a slow machine gets slower hops, so the iron can absorb each one
    c.fresh = false;
    const d = c.drive;
    let caNow = null;
    if (d) { d.t += dtView; const u = clamp(d.t / d.T, 0, 1), s = u * u * (3 - 2 * u); caNow = d.from + (d.to - d.from) * s; if (u >= 1) c.drive = null; }
    const tmp = c.thermo;
    if (c.carbons.some((q) => q.carbide)) this.holdOffset = this.latticeOffset();
    const ext = c.seed || c.carbons.length ? (e) => this.applySprings(e) : null;
    const every = Math.max(1, Math.round(25 / dt));
    for (let s = 0; s < sub; s++) {
      eng.step(dt, ext);
      this.steps++;
      this.thermostat(tmp, dt);
      if (this.steps % every === 0) this.barostat(caNow);
      if (this.steps % (5 * every) === 0) eng.removeDrift();
    }
    this.timePs += dtPs;
    if (c.seed) { c.seed.age += dtPs; if (c.seed.age > 2.5) c.seed = null; }
    if (c.heater) { c.heater.age += dtPs; if (c.heater.age > c.heater.life) c.heater = null; }
    this.measure();
    void Tm; void p;
  }

  // Decide the thermostat target of each atom, and start seeds or melt starters.
  control(dtPs) {
    const c = this.cell, p = c.p, Tm = c.Tm, eng = this.eng;
    const base = this.targetK(p, Tm);
    let low = base, high = null, T = base;
    if (p.state === 'liquid' || p.state === 'demix') {
      if (c.sFrac > 0.12) T = 1.7 * Tm;                 // still crystalline: heat until the last of it is gone
    } else if (p.state === 'solid') {
      const lost = c.sFrac < (p.ironCell ? 0.25 : 0.55) && !c.drive;   // a strained or carbide-laden iron lattice is not a liquid
      if (lost && c.grow <= 0 && c.sFrac < 0.25) { this.startSeed(0.2); c.grow = 1; }
      if (c.grow > 0) { c.grow += dtPs; if (c.sFrac > 0.95 || c.grow > 80) c.grow = 0; }
      if (lost || c.grow > 0) T = clamp(base, 0.55 * Tm, 0.72 * Tm);
    } else if (p.state === 'mix') {
      const want = p.solidTarget, e = c.sFrac - want;
      if (c.sFrac < 0.06 && want > 0.04 && !c.seed) this.startSeed(clamp(want * 0.6, 0.16, 0.45));
      if (c.sFrac > 0.93 && want < 0.85 && !c.heater && !c.seed) c.heater = { set: new Set(this.strip(1 - clamp((1 - want) * 0.7, 0.15, 0.7), 1)), age: 0, life: 2, T: 2.4 * Tm };
      c.bias = clamp(c.bias + 0.12 * e * dtPs, -0.15, 0.15);
      T = Tm * (1 + clamp(0.9 * e, -0.2, 0.22) + c.bias);
      low = Math.min(T, Tm * 0.97); high = T;
    }
    c.thermo = { T, low, high, split: p.state === 'mix' };
  }

  thermostat(th, dt) {
    const c = this.cell, eng = this.eng, n = eng.n, v = eng.v, m = eng.mass, order = c.order.order;
    const heat = c.heater?.set;
    const ke = [0, 0, 0], num = [0, 0, 0], grp = c.grp && c.grp.length === n ? c.grp : (c.grp = new Uint8Array(n));
    for (let i = 0; i < n; i++) {
      const g = heat?.has(i) ? 2 : th.split && order[i] > 0.75 ? 1 : 0;
      grp[i] = g; num[g]++; ke[g] += m[i] * (v[3 * i] ** 2 + v[3 * i + 1] ** 2 + v[3 * i + 2] ** 2);
    }
    const target = [th.split ? th.high : th.T, th.low, c.heater?.T ?? 0], lam = [1, 1, 1];
    for (let g = 0; g < 3; g++) {
      if (!num[g]) continue;
      const t = ke[g] / (3 * num[g] * KB);
      if (t > 1) lam[g] = Math.sqrt(Math.max(0.8, 1 + (dt / 80) * (target[g] / t - 1)));
    }
    for (let i = 0; i < n; i++) { const l = lam[grp[i]]; v[3 * i] *= l; v[3 * i + 1] *= l; v[3 * i + 2] *= l; }
  }

  barostat(caNow) {
    const c = this.cell, eng = this.eng, p = eng.pressure(), rc = c.table.cutoff, min = rc + SKIN + 0.2;
    const gain = c.p.ironCell && !c.drive && c.p.steel?.family === 'martensite' ? 0.06 : 0.02;
    const step = (v) => clamp(gain * v, -0.003, 0.003);
    let mu;
    const iso = (p[0] + p[1] + p[2]) / 3;
    if (c.p.ironCell) {
      const free = !c.drive && c.p.steel?.family === 'martensite' && c.p.state === 'solid';
      mu = free ? p.map((v) => 1 + step(v)) : [0, 1, 2].map(() => 1 + step(iso));
      if (!free) {   // hold the shape of the iron cell: fcc, bcc, or a point on the Bain path
        const want = caNow ?? (this.ca() > 1.2 ? Math.SQRT2 : 1);
        const f = want / this.ca(), k = Math.cbrt(f);
        mu = [mu[0] / k, mu[1] * k * k, mu[2] / k];
      }
    } else mu = p.map((v) => 1 + step(v));
    for (let a = 0; a < 3; a++) if (eng.L[a] * mu[a] < min) mu[a] = min / eng.L[a];
    eng.scale(mu);
  }

  // After a pour, atoms change element a few at a time until the composition matches.
  swapTypes(dtView) {
    const c = this.cell, eng = this.eng;
    const comp = c.targetComp, sum = c.els.reduce((a, e) => a + comp[e], 0);
    const have = {}; for (let i = 0; i < c.nMetal; i++) have[c.elem[i]] = (have[c.elem[i]] ?? 0) + 1;
    let budget = Math.ceil(c.nMetal * dtView * 0.4), changed = false;
    while (budget-- > 0) {
      let over = null, under = null, o = 1, u = -1;
      for (const e of c.els) {
        const diff = (have[e] ?? 0) - (comp[e] / sum) * c.nMetal;
        if (diff > o) { o = diff; over = e; }
        if (diff < u) { u = diff; under = e; }
      }
      if (!over || !under) break;
      for (let t = 0; t < 200; t++) {
        const i = Math.floor(this.rnd() * c.nMetal);
        if (c.elem[i] !== over) continue;
        c.elem[i] = under; eng.types[i] = c.all.indexOf(under); eng.mass[i] = c.table.elements[eng.species[eng.types[i]]].mass;
        have[over]--; have[under] = (have[under] ?? 0) + 1; changed = true; break;
      }
    }
    if (changed) eng.compute();
  }

  // Positions for drawing: wrapped into the box, centred on the origin, with a solid region kept on the left.
  snapshot() {
    const c = this.cell, eng = this.eng;
    if (!c) return null;
    const n = eng.n, L = eng.L;
    if (c.p.state === 'mix' || c.grow > 0) {
      let sx = 0, sy = 0, w = 0;
      for (let i = 0; i < c.nMetal; i++) if (c.order.order[i] > 0.6) { const a = 2 * Math.PI * (eng.x[3 * i] / L[0]); sx += Math.cos(a); sy += Math.sin(a); w++; }
      if (w > 30 && Math.hypot(sx, sy) / w > 0.15) {
        const mean = Math.atan2(sy, sx) / (2 * Math.PI), want = clamp(c.p.state === 'mix' ? c.p.solidTarget / 2 : 0.3, 0.08, 0.5);
        let d = want - mean - this.shift; d -= Math.round(d);
        this.shift += clamp(d * 0.08, -0.01, 0.01);
      }
    }
    const pos = new Float32Array(3 * n), order = new Float32Array(n), el = new Uint8Array(n);
    const elements = c.all;
    const near = new Uint8Array(n), held = [];   // iron of a carbide region: tinted
    for (let k = 0; k < c.carbons.length; k++) {
      const q = c.carbons[k];
      if (q.carbide && q.target && this.hDist(q.h, q.target, c.cells, Array.from(L)) < 0.6) held.push(c.nMetal + k);
    }
    if (held.length >= 3) for (let i = 0; i < c.nMetal; i++) for (const j of held) {
      let d2 = 0; for (let a = 0; a < 2; a++) { let d = eng.x[3 * i + a] - eng.x[3 * j + a]; d -= L[a] * Math.round(d / L[a]); d2 += d * d; }
      if (d2 < 6.5) { near[i] = 1; break; }
    }
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) {
        let f = eng.x[3 * i + k] / L[k] + (k === 0 ? this.shift : 0);
        f -= Math.floor(f);
        pos[3 * i + k] = (f - 0.5) * L[k];
      }
      // -1: carbon gathering into carbide; 2 + order: iron inside a carbide region
      order[i] = i >= c.nMetal && c.carbons[i - c.nMetal].carbide ? -1 : near[i] ? 2 + c.order.order[i] : c.order.order[i];
      el[i] = elements.indexOf(c.elem[i]);
    }
    let off = null;
    for (let k = 0; k < c.carbons.length; k++) {
      const q = c.carbons[k];
      if (!q.path) continue;
      const at = this.sitePosition(q.k > 0 ? q.path[q.k - 1] : q.start, off ?? (off = q.kind === 'dissolve' ? [0, 0, 0] : this.latticeOffset()));
      for (let a = 0; a < 3; a++) { let f = at[a] / L[a] + (a === 0 ? this.shift : 0); f -= Math.floor(f); pos[3 * (c.nMetal + k) + a] = (f - 0.5) * L[a]; }
      if (q.kind === 'dissolve') order[c.nMetal + k] = 1;
    }
    const shape = Array.from(L);
    if (c.morph) {   // the iron is already austenite in the simulation; its change of shape is drawn over a few seconds
      const u = clamp(c.morph.t / MORPH_S, 0, 1);
      const f = shape.map((v, k) => (c.morph.from[k] + (v - c.morph.from[k]) * u) / v);
      for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) pos[3 * i + k] *= f[k];
      for (let k = 0; k < 3; k++) shape[k] *= f[k];
    }
    return { pos, order, el, elements: elements.slice(), radii: elements.map((e) => RADIUS[e] * (c.p.ironCell && e !== 'C' ? 0.82 : 1)), box: shape, shiftX: this.shift * L[0] };
  }

  info() {
    const p = this.plan;
    if (p.kind === 'empty') return { headline: 'The crucible is empty', detail: 'Pour a metal in to see its atoms.', order: 0, model: '', omitted: [], supported: true, kind: 'empty' };
    if (p.kind === 'unsupported') return { headline: p.headline, detail: p.detail, order: 0, model: '', omitted: p.omitted, supported: false, kind: 'unsupported' };
    const c = this.cell;
    if (!c) return { headline: 'Loading the atom model', detail: '', order: 0, model: MODELS[p.model].label, omitted: p.omitted.map((o) => o.el), supported: true, kind: 'loading' };
    let headline, detail;
    const st = p.steel;
    if (c.carbons.some((q) => q.path && q.kind === 'dissolve')) { headline = 'Carbide dissolves: carbon spreads through the hot iron.'; detail = 'Each carbon atom hops from gap to gap until none sit side by side. The hops are greatly accelerated: real diffusion takes far longer than this clock.'; }
    else if (c.drive?.kind === 'quench') { headline = 'The iron switches structure in one shear. Carbon has no time to leave.'; detail = 'The fcc block is squeezed along one axis and widened across it until it is bcc. This shape change is driven (the Bain path); the atoms follow it.'; }
    else if (c.drive?.kind === 'slow') { headline = 'Cooling slowly: the iron rearranges to bcc and the carbon has left into carbide.'; detail = 'Ferrite holds almost no carbon. It gathers in a carbide region (cementite; its crystal structure is not modelled).'; }
    else if (c.drive?.kind === 'heat') { headline = 'Heating: the iron rearranges to fcc (austenite), with room for carbon between its atoms.'; detail = 'The shape change is driven along the Bain path.'; }
    else if (st?.family === 'martensite' && st.temper > 0.03) { const got = this.gathered();
      headline = got < st.temper - 0.08 ? `Tempering: carbon is hopping towards carbide regions (${Math.round(100 * got)} % has arrived).` : `Tempering: carbon has left the strained iron and gathered into carbide (${Math.round(100 * got)} % gathered).`; detail = `${st.stage ? `${st.stage[0].toUpperCase()}${st.stage.slice(1)}. ` : ''}As carbon leaves, the stretched lattice relaxes towards plain bcc (height/width now ${this.ca().toFixed(3)}). The hops drawn are greatly accelerated; the real rate is nowhere near this clock.`; }
    else if (st?.family === 'martensite') { headline = st.carbon > 0 ? 'Martensite: carbon is trapped, stretching the iron lattice. That makes it hard.' : 'Martensite without carbon: plain bcc iron.'; detail = `Height/width of the iron cell: ${this.ca().toFixed(3)} (1 would be plain bcc).`; }
    else if (p.state === 'mix') {
      const want = p.solidTarget, e = c.sFrac - want;
      headline = e > 0.12 ? 'Melting: heat goes in at the boundary and the crystal loses its rows one by one.' : e < -0.12 ? 'Freezing: atoms from the liquid lock onto the crystal, row by row.' : 'Solid and liquid side by side, with a real boundary between them.';
      detail = `Bench: ${Math.round(100 * want)} % solid. Atoms in crystal order: ${Math.round(100 * c.sFrac)} %.`;
    } else if (p.state === 'liquid' || p.state === 'demix') {
      if (p.state === 'demix') {
        headline = this.segregation() > 0.12 ? 'Two liquids that do not mix: each kind of atom is gathering with its own.' : 'Two liquids that do not mix, stirred together: watch each kind find its own.';
        detail = 'They start mixed atom by atom and separate by diffusion; only small clusters form in the picoseconds shown.';
      }
      else if (c.sFrac > 0.2) { headline = 'Melting: the rows are breaking up.'; detail = 'The atoms have enough energy to leave their places.'; }
      else { headline = 'Liquid: no rows, atoms slide past each other and wander.'; detail = 'Press "follow an atom" and watch its path.'; }
    } else if (c.grow > 0 || c.sFrac < 0.55) {
      headline = c.sFrac < 0.6 ? 'Solidifying: a crystal grows from a nucleus into the liquid.' : 'Solid and liquid side by side: the last liquid is freezing.';
      detail = 'Atoms from the liquid lock onto the crystal row by row. The nucleus is started for you at one side.';
    }
    else {
      headline = 'Solid: every atom shakes about its own place and stays there.';
      if (c.sFrac < 0.92) headline = 'Solid, with faults (orange in the order colours) left where crystal fronts met.';
      detail = c.els.length > 1 ? 'A solid solution: the elements share the same lattice sites at random; bigger atoms crowd their neighbours.' : 'Heat it: the shaking grows.';
      if (st?.family === 'austenite') { headline = st.carbon > 0 ? 'Austenite: fcc iron with carbon hidden in the gaps between atoms.' : 'Austenite: fcc iron.'; detail = st.carbon > 0 ? 'The small bright atoms are carbon. The fcc shape is held by the box.' : 'The fcc shape is held by the box.'; }
      if (st?.family === 'ferrite') { headline = st.carbon > 0 ? 'Ferrite and carbide: the carbon has left the iron lattice.' : 'Ferrite: bcc iron.'; detail = st.carbon > 0 ? 'bcc iron holds almost no carbon; the rest sits in a carbide region (cementite structure not modelled).' : detail; }
    }
    if (st?.share != null && !p.selected) detail += ` Shown: the martensite, ${Math.round(100 * st.share)} % of this part of the bar (see the microscope for the rest).`;
    const omitted = p.omitted.filter((o) => o.frac > 0.0005);
    if (omitted.length) detail += ` Not in the atom model: ${omitted.map((o) => `${(100 * o.frac).toFixed(1)} % ${sym(o.el)}`).join(', ')}.`;
    if (p.notes.length) detail += ` Note: ${p.notes.join('; ')}.`;
    void NAMES;
    const showOrder = p.state === 'mix' || (p.state === 'solid' && !c.drive && (c.grow > 0 || c.sFrac < 0.55));
    return { headline, detail, order: c.sFrac, model: MODELS[p.model].label, omitted: omitted.map((o) => o.el), supported: true, kind: 'cell', showOrder };
  }
}
