// Vacancy formation and migration energies of a Morse crystal, by static relaxation (damped dynamics quench) at the zero-temperature lattice constant.
//   E_f = E(N-1 atoms, relaxed) - (N-1)/N E(N atoms) - u_tail   (u_tail: uniform-density tail energy per atom beyond the cutoff, negative;
//                                                                 removing an atom also removes its half of the tail interaction)
//   E_m = E(saddle) - E(relaxed vacancy); the saddle for a nearest-neighbour hop in fcc is the midpoint of the hop (by symmetry), held fixed while the rest relaxes.
//   Q = E_f + E_m is the vacancy self-diffusion activation energy of the model. Fixed volume (the perfect-lattice constant); 4x4x4 cells.
import { MorseMD } from './morseMD.js';

function removeAtom(md, k) {
  const n = md.n, keep = (arr) => { const out = new Float64Array((n - 1) * 3); out.set(arr.subarray(0, 3 * k)); out.set(arr.subarray(3 * (k + 1)), 3 * k); return out; };
  md.x = keep(md.x); md.v = new Float64Array((n - 1) * 3); md.f = new Float64Array((n - 1) * 3);
  md.x0 = keep(md.x0); md.disp = keep(md.disp);
  { const m2 = new Float64Array(n - 1); m2.set(md.mass.subarray(0, k)); m2.set(md.mass.subarray(k + 1), k); md.mass = m2; }
  md.n = n - 1;
}
export function quench(md, { fixed = null, maxSteps = 4000, ftol = 1e-4, dt = 0.2 } = {}) {
  md.v.fill(0);
  for (let it = 0; it < maxSteps; it++) {
    md.step(dt);
    if (fixed) { md.x[3 * fixed.i] = fixed.p[0]; md.x[3 * fixed.i + 1] = fixed.p[1]; md.x[3 * fixed.i + 2] = fixed.p[2]; md.v[3 * fixed.i] = md.v[3 * fixed.i + 1] = md.v[3 * fixed.i + 2] = 0; }
    let p = 0, fmax = 0;
    for (let i = 0; i < md.n * 3; i++) { p += md.v[i] * md.f[i]; }
    if (p <= 0) md.v.fill(0);
    for (let i = 0; i < md.n; i++) { if (fixed && i === fixed.i) continue; fmax = Math.max(fmax, Math.hypot(md.f[3 * i], md.f[3 * i + 1], md.f[3 * i + 2])); }
    if (fmax < ftol && it > 20) return { steps: it, fmax };
  }
  return { steps: maxSteps, fmax: NaN };
}
const energy = (md) => md.peRaw;     // unshifted pair energies within the cutoff (eV)

export function vacancyEnergies(pot, a = pot?.a0, cells = 4, make = () => new MorseMD({ pot, cells, a, T: 0.001, seed: 1 })) {
  const perfect = make();
  perfect.v.fill(0); perfect.computeForces();
  const N = perfect.n, Ep = energy(perfect), uTail = perfect.tailEnergyPerAtom();
  // vacancy at atom 0 (origin); migrating neighbour at (a/2, a/2, 0)
  const md = make();
  const find = (p) => { for (let i = 0; i < md.n; i++) if (Math.hypot(md.x[3 * i] - p[0], md.x[3 * i + 1] - p[1], md.x[3 * i + 2] - p[2]) < 0.1 * a) return i; return -1; };
  const nb = find([a / 2, a / 2, 0]); if (nb < 0) throw new Error('neighbour not found');
  const nbPos = [md.x[3 * nb], md.x[3 * nb + 1], md.x[3 * nb + 2]];
  removeAtom(md, 0);
  md.computeForces();
  const q1 = quench(md);
  const Ev = energy(md);
  const Ef = Ev - ((N - 1) / N) * Ep - uTail;
  // saddle: put the neighbour at the midpoint between its site and the vacancy site (origin)
  const j = find(nbPos.map((v) => v)) >= 0 ? find(nbPos) : -1;
  const sad = make();
  const nb2 = (() => { for (let i = 0; i < sad.n; i++) if (Math.hypot(sad.x[3 * i] - a / 2, sad.x[3 * i + 1] - a / 2, sad.x[3 * i + 2]) < 0.1 * a) return i; })();
  removeAtom(sad, 0);
  const nb3 = nb2 - 1;
  const mid = [a / 4, a / 4, 0];
  sad.x[3 * nb3] = mid[0]; sad.x[3 * nb3 + 1] = mid[1]; sad.x[3 * nb3 + 2] = mid[2];
  sad.computeForces();
  const q2 = quench(sad, { fixed: { i: nb3, p: mid } });
  const Es = energy(sad);
  const Em = Es - Ev;
  return { Ef, Em, Q: Ef + Em, converged: q1.steps < 4000 && q2.steps < 4000, steps: [q1.steps, q2.steps], N };
}
