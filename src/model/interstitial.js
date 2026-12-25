// Carbon interstitials in bcc iron with an Fe-C EAM/FS table. Iron host cells are bcc with lattice constant a (conventional cell: Fe at (0,0,0) and (1/2,1/2,1/2)).
//   octahedral sites: face centres and edge midpoints, e.g. (0,0,1/2) (short axis z) and (1/2,1/2,0) (also z); equivalent x and y types by permutation
//   tetrahedral sites: e.g. (1/4,0,1/2), on the path between a z-type and a y-type octahedral site
import { EamMD } from './eamMD.js';
import { quench } from './vacancy.js';
import { mulberry } from './morseMD.js';

export const OCT_Z = [0, 0, 0.5], TET = [0.25, 0, 0.5];

export function ironWithCarbon(table, { cells = 5, a = table.elements[0].a0, sites = [OCT_Z], fixLast = false, relax = true } = {}) {
  const fe = table.elements.findIndex((e) => e.symbol === 'Fe'), c = table.elements.findIndex((e) => e.symbol === 'C');
  const md = new EamMD({ table, element: fe, cells, a, T: 0.001, seed: 1 });
  const off = (cells >> 1) * a;                     // put the interstitial near the middle of the box
  md.addAtoms(sites.map((s) => [off + s[0] * a, off + s[1] * a, off + s[2] * a]), c);
  if (relax) quench(md, { maxSteps: 3000, ftol: 1e-3, fixed: fixLast ? { i: md.n - 1, p: [md.x[3 * (md.n - 1)], md.x[3 * (md.n - 1) + 1], md.x[3 * (md.n - 1) + 2]] } : null });
  return md;
}
export function carbonMigrationBarrier(table, cells = 5) {
  const oct = ironWithCarbon(table, { cells, sites: [OCT_Z] });
  const tet = ironWithCarbon(table, { cells, sites: [TET], fixLast: true });
  return { Eoct: oct.pe, Etet: tet.pe, barrier: tet.pe - oct.pe };
}

// FIRE minimiser (Bitzek et al. 2006) for the atom positions at fixed box. Unit-mass dynamics; returns the largest residual force.
export function fireRelax(md, { fmax = 2e-3, maxIter = 6000, dt0 = 0.05, dtMax = 0.3 } = {}) {
  const n3 = md.n * 3; let dt = dt0, alpha = 0.1, nPos = 0; md.v.fill(0);
  md.computeForces();
  for (let it = 0; it < maxIter; it++) {
    let P = 0, vv = 0, ff = 0, fm = 0;
    for (let i = 0; i < n3; i++) { P += md.f[i] * md.v[i]; vv += md.v[i] * md.v[i]; ff += md.f[i] * md.f[i]; }
    for (let i = 0; i < md.n; i++) fm = Math.max(fm, Math.hypot(md.f[3 * i], md.f[3 * i + 1], md.f[3 * i + 2]));
    if (fm < fmax) return { iter: it, fmax: fm, converged: true };
    if (P > 0) { const k = Math.sqrt(vv / (ff || 1)); for (let i = 0; i < n3; i++) md.v[i] = (1 - alpha) * md.v[i] + alpha * md.f[i] * k; if (++nPos > 5) { dt = Math.min(dt * 1.1, dtMax); alpha *= 0.99; } }
    else { md.v.fill(0); dt *= 0.5; alpha = 0.1; nPos = 0; }
    for (let i = 0; i < n3; i++) { md.v[i] += dt * md.f[i]; md.x[i] += dt * md.v[i]; }
    md.computeForces();
  }
  let fm = 0; for (let i = 0; i < md.n; i++) fm = Math.max(fm, Math.hypot(md.f[3 * i], md.f[3 * i + 1], md.f[3 * i + 2]));
  return { iter: maxIter, fmax: fm, converged: false };
}
// Relax atoms and the three box lengths at zero temperature: FIRE for the atoms, then a stress-driven box step with an assumed cubic stiffness (only the step size depends on it), repeated.
export function relaxCell(md, { outer = 60, tol = 1e-4, C11 = 1.44, C12 = 0.84, fmax = 2e-3 } = {}) {
  let last = null;
  for (let k = 0; k < outer; k++) {
    last = fireRelax(md, { fmax });
    const s = md.stressXYZ();
    if (Math.max(...s.map(Math.abs)) < tol) return { outer: k, stress: s, force: last.fmax, converged: last.converged };
    // strain step = C^-1 * stress for a cubic stiffness matrix [C11 C12 C12; C12 C11 C12; C12 C12 C11] (iron: C11 about 1.44, C12 about 0.84 eV/A^3), damped
    const d = (C11 - C12) * (C11 + 2 * C12), inv0 = (C11 + C12) / d, inv1 = -C12 / d;
    const eps = [0, 1, 2].map((i) => 0.8 * [0, 1, 2].reduce((p, j) => p + (i === j ? inv0 : inv1) * s[j], 0));
    const mu = eps.map((e) => 1 + Math.max(-0.01, Math.min(0.01, e)));
    for (let i = 0; i < md.n; i++) { md.x[3 * i] *= mu[0]; md.x[3 * i + 1] *= mu[1]; md.x[3 * i + 2] *= mu[2]; }
    md.Lx *= mu[0]; md.Ly *= mu[1]; md.Lz *= mu[2]; md.computeForces();
  }
  return { outer, stress: md.stressXYZ(), force: last.fmax, converged: false };
}
// Iron with nC carbon atoms on z-type octahedral sites (Zener order), randomly chosen with a minimum carbon-carbon separation, relaxed; returns c/a and composition.
export function zenerOrderedFeC(table, nC, cells = 4, seed = 1, minSep = 3.5, keepCell = false) {
  const fe = table.elements.findIndex((e) => e.symbol === 'Fe'), c = table.elements.findIndex((e) => e.symbol === 'C');
  const a = table.elements[fe].a0, md = new EamMD({ table, element: fe, cells, a, T: 0.001, seed });
  const nFe = md.n, L = cells * a, sites = [];
  for (let i = 0; i < cells; i++) for (let j = 0; j < cells; j++) for (let k = 0; k < cells; k++) { sites.push([i * a, j * a, (k + 0.5) * a]); sites.push([(i + 0.5) * a, (j + 0.5) * a, k * a]); }
  const rnd = mulberry(seed * 7919 + nC), idx = sites.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  const dist = (p, q) => { let d2 = 0; for (let m = 0; m < 3; m++) { let d = Math.abs(p[m] - q[m]); d = Math.min(d, L - d); d2 += d * d; } return Math.sqrt(d2); };
  const pick = [];
  for (const i of idx) { if (pick.length >= nC) break; if (pick.every((p) => dist(p, sites[i]) >= minSep)) pick.push(sites[i]); }
  if (pick.length < nC) throw new Error('could not place carbon with the requested separation');
  md.addAtoms(pick, c);
  const r = relaxCell(md);
  const mC = table.elements[c].mass, mFe = table.elements[fe].mass;
  return { ca: md.Lz / md.Lx, ratioXY: md.Lx / md.Ly, atFrac: nC / (nFe + nC), wtPct: (100 * nC * mC) / (nC * mC + nFe * mFe), relax: r, a: md.Lx / cells, c: md.Lz / cells, md: keepCell ? md : undefined };
}
