// Grain-boundary energy of a Sigma5 (310)[001] symmetric tilt boundary in an fcc EAM crystal, from a periodic bicrystal (two boundaries, each of area Ly*Lz).
//   Grain 1: x' = [310]/sqrt10 (boundary normal), y' = [-130]/sqrt10, z = [001]; grain 2 is its mirror image about the boundary plane.
//   E_gb = (E_total - N e_coh) / (2 Ly Lz),  e_coh = energy per atom of the perfect crystal.
// The rigid-body translation of grain 2 (parallel to the boundary: y, z; and the normal expansion, relaxed via the box length Lx) is found by scanning a grid of
// translations, relaxing all atoms with FIRE, and taking the lowest energy.
import { EamMD } from './eamMD.js';
import { fireRelax } from './interstitial.js';

const EV_PER_A2_TO_J_PER_M2 = 16.02176634;

export function buildSigma5(table, { element = 0, W = 18, periodsY = 2, cellsZ = 4, shift = [0, 0, 0], dupFactor = 0.3 } = {}) {
  const E = table.elements[element], a = E.a0, s10 = Math.sqrt(10);
  const Ly = periodsY * (s10 / 2) * a, Lz = cellsZ * a, Lx = 2 * W;
  const e1 = [3 / s10, 1 / s10, 0], e2 = [-1 / s10, 3 / s10, 0];
  const basis = [[0, 0, 0], [0.5, 0.5, 0], [0.5, 0, 0.5], [0, 0.5, 0.5]];
  const pts = [], R = Math.ceil((W + Ly + 2 * a) / a) + 2;
  for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) for (let k = 0; k < cellsZ; k++) for (const b of basis) {
    const X = (i + b[0]) * a, Y = (j + b[1]) * a, Z = (k + b[2]) * a;
    const xp = X * e1[0] + Y * e1[1], yp = X * e2[0] + Y * e2[1];
    if (xp > 1e-6 && xp <= W + 1e-6 && yp >= -1e-6 && yp < Ly - 1e-6) pts.push([xp, yp, Z]);
  }
  const atoms = [];
  for (const p of pts) atoms.push([p[0], p[1], p[2]]);                                                   // grain 1: x' in (0, W]
  for (const p of pts) atoms.push([2 * W - p[0] + shift[0], ((p[1] + shift[1]) % Ly + Ly) % Ly, ((p[2] + shift[2]) % Lz + Lz) % Lz]);   // grain 2: mirror about x' = W, then rigid shift
  // wrap into the box and drop atoms that coincide or overlap (duplicates on the mirror plane and at the periodic seam)
  const dnn = a / Math.SQRT2, minD2 = (dupFactor * dnn) ** 2, kept = [];   // only true duplicates (atoms on the mirror plane / periodic seam) are dropped
  const wrap = (v, L) => ((v % L) + L) % L;
  for (const p of atoms) {
    const q = [wrap(p[0], Lx), wrap(p[1], Ly), wrap(p[2], Lz)];
    let ok = true;
    for (const r of kept) { let d2 = 0; for (let m = 0; m < 3; m++) { const L = [Lx, Ly, Lz][m]; let d = Math.abs(q[m] - r[m]); d = Math.min(d, L - d); d2 += d * d; } if (d2 < minD2) { ok = false; break; } }
    if (ok) kept.push(q);
  }
  const md = new EamMD({ table, element, cells: 1, a, T: 0.001, seed: 1, skipBoxCheck: true });
  const n = kept.length;
  md.n = n; md.x = new Float64Array(3 * n); md.v = new Float64Array(3 * n); md.f = new Float64Array(3 * n); md.x0 = new Float64Array(3 * n); md.disp = new Float64Array(3 * n);
  md.mass = new Float64Array(n).fill(E.mass); md.types = new Uint8Array(n).fill(element);
  kept.forEach((p, i) => { md.x[3 * i] = md.x0[3 * i] = p[0]; md.x[3 * i + 1] = md.x0[3 * i + 1] = p[1]; md.x[3 * i + 2] = md.x0[3 * i + 2] = p[2]; });
  md.Lx = Lx; md.Ly = Ly; md.Lz = Lz; md.assertBox(); md.computeForces();
  return { md, area: Ly * Lz, n };
}

// Relax atoms; relax the box length normal to the boundary only (Ly, Lz stay at the bulk lattice).
function relaxNormal(md, { outer = 25, tol = 2e-4, C11 = 1.1 } = {}) {
  for (let k = 0; k < outer; k++) {
    fireRelax(md, { fmax: 3e-3, maxIter: 2500 });
    const sx = md.stressXYZ()[0];
    if (Math.abs(sx) < tol) break;
    const mu = 1 + Math.max(-0.01, Math.min(0.01, 0.8 * sx / C11));
    for (let i = 0; i < md.n; i++) md.x[3 * i] *= mu; md.Lx *= mu; md.computeForces();
  }
  return md.pe;
}

export function sigma5Energy(table, { element = 0, shifts = null, W = 18 } = {}) {
  const E = table.elements[element], a = E.a0;
  const bulk = new EamMD({ table, element, cells: 4, a, T: 0.001, seed: 1 }); const eCoh = bulk.pe / bulk.n;
  const grid = shifts || [[0, 0, 0], [0.25, 0, 0], [0.5, 0, 0], [0, 0.5 * a / Math.SQRT2, 0], [0.25, 0.5 * a / Math.SQRT2, 0], [0, 0, 0.5 * a], [0.25, 0, 0.5 * a], [0, 0.5 * a / Math.SQRT2, 0.5 * a]];
  let best = null; const all = [];
  for (const sh of grid) {
    const { md, area, n } = buildSigma5(table, { element, W, shift: sh });
    const E1 = relaxNormal(md);
    const g = ((E1 - n * eCoh) / (2 * area)) * EV_PER_A2_TO_J_PER_M2;
    all.push({ shift: sh, n, gamma: g, Lx: md.Lx });
    if (!best || g < best.gamma) best = { shift: sh, n, gamma: g, Lx: md.Lx };
  }
  return { best, all, eCoh };
}
