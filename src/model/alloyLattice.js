// Equilibrium lattice constant of a random substitutional fcc alloy for an EAM table: random species on the lattice sites, atoms relaxed (damped dynamics) at each trial
// lattice constant, golden-section search on E(a). Reports the value for one random configuration (seeded); alloy statistics need several seeds.
import { EamMD } from './eamMD.js';
import { quench } from './vacancy.js';
import { mulberry } from './morseMD.js';

export function randomTypes(n, host, solute, fraction, seed) {
  const rnd = mulberry(seed), types = new Uint8Array(n).fill(host);
  const idx = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  for (let k = 0; k < Math.round(fraction * n); k++) types[idx[k]] = solute;
  return types;
}
export function alloyEnergy(table, host, solute, fraction, a, seed = 1, cells = 4) {
  const md = new EamMD({ table, element: host, cells, a, T: 0.001, seed });
  md.setTypes(randomTypes(md.n, host, solute, fraction, seed)); md.computeForces();
  quench(md, { maxSteps: 600, ftol: 2e-3 });
  return { E: md.pe / md.n, md };
}
export function alloyLattice(table, host, solute, fraction, seed = 1, cells = 4) {
  const a0 = table.elements[host].a0;
  let lo = 0.96 * a0, hi = 1.06 * a0; const gr = (Math.sqrt(5) - 1) / 2;
  const f = (a) => alloyEnergy(table, host, solute, fraction, a, seed, cells).E;
  let c = hi - gr * (hi - lo), d = lo + gr * (hi - lo), fc = f(c), fd = f(d);
  for (let k = 0; k < 16; k++) { if (fc < fd) { hi = d; d = c; fd = fc; c = hi - gr * (hi - lo); fc = f(c); } else { lo = c; c = d; fc = fd; d = lo + gr * (hi - lo); fd = f(d); } }
  const a = (lo + hi) / 2; return { a, E: f(a) };
}
