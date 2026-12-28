// Static survey of one element of an EAM table: equilibrium lattice constant, cohesive energy, bulk modulus B and the tetragonal shear modulus C' = (C11 - C12)/2,
// for cubic (fcc, bcc) crystals. Cubic supercell, homogeneous strains (no internal relaxation needed in a Bravais lattice).
import { EamMD } from './eamMD.js';

const EV_A3_TO_GPA = 160.2176634;

function cellFor(table, element, a, strain = [0, 0, 0], structure) {
  const E = table.elements[typeof element === 'string' ? table.elements.findIndex((e) => e.symbol === element) : element];
  const cells = Math.ceil((2.05 * table.cutoff) / a);
  const md = new EamMD({ table, element, cells, a, T: 0.001, seed: 1, structure });
  for (let i = 0; i < md.n; i++) { md.x[3 * i] *= 1 + strain[0]; md.x[3 * i + 1] *= 1 + strain[1]; md.x[3 * i + 2] *= 1 + strain[2]; }
  md.Lx *= 1 + strain[0]; md.Ly *= 1 + strain[1]; md.Lz *= 1 + strain[2];
  md.computeForces();
  return { md, E };
}
const energyPerAtom = (table, element, a, strain, structure) => { const { md } = cellFor(table, element, a, strain, structure); return md.pe / md.n; };

export function staticSurvey(table, element) {
  const E = table.elements[typeof element === 'string' ? table.elements.findIndex((e) => e.symbol === element) : element];
  const a0 = E.a0;
  // golden-section minimisation of E(a) near the tabulated lattice constant
  let lo = 0.93 * a0, hi = 1.07 * a0; const gr = (Math.sqrt(5) - 1) / 2;
  let c = hi - gr * (hi - lo), d = lo + gr * (hi - lo), fc = energyPerAtom(table, element, c), fd = energyPerAtom(table, element, d);
  for (let k = 0; k < 28; k++) { if (fc < fd) { hi = d; d = c; fd = fc; c = hi - gr * (hi - lo); fc = energyPerAtom(table, element, c); } else { lo = c; c = d; fc = fd; d = lo + gr * (hi - lo); fd = energyPerAtom(table, element, d); } }
  const a = (lo + hi) / 2, e0 = energyPerAtom(table, element, a);
  const nAtom = E.lattice === 'bcc' ? 2 : 4, Vat = (x) => (x ** 3) / nAtom;
  // bulk modulus from E(V)
  const h = 0.004 * a, e1 = energyPerAtom(table, element, a - h), e2 = energyPerAtom(table, element, a + h);
  const d2Eda2 = (e2 - 2 * e0 + e1) / (h * h), dVda = (3 * a * a) / nAtom;
  const B = ((Vat(a) * d2Eda2) / (dVda * dVda)) * EV_A3_TO_GPA;
  // C' from the volume-conserving tetragonal strain (e, e, 1/(1+e)^2 - 1): d2(E/V)/de2 = 12 C'
  const eps = 0.004, ez = (e) => 1 / (1 + e) ** 2 - 1;
  const ep = energyPerAtom(table, element, a, [eps, eps, ez(eps)]), em = energyPerAtom(table, element, a, [-eps, -eps, ez(-eps)]);
  const Cprime = (((ep - 2 * e0 + em) / (eps * eps)) / Vat(a) / 12) * EV_A3_TO_GPA;
  return { symbol: E.symbol, lattice: E.lattice, a, Ecoh: -e0, B, Cprime };
}
