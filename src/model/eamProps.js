// Static properties of an EAM crystal: elastic constants from strain energies in an orthorhombic cell with axes [110], [-110], [001]
// (2 atoms per cell; fcc is a Bravais lattice, so homogeneous strain needs no internal relaxation), and vacancy energetics.
import { EamMD } from './eamMD.js';

const EV_A3_TO_GPA = 160.2176634;

function orthoCell(table, a, nx, ny, nz) {
  const md = new EamMD({ table, cells: 1, a, T: 0.001, seed: 1, skipBoxCheck: true });
  const bx = a / Math.SQRT2, by = a / Math.SQRT2, bz = a, n = 2 * nx * ny * nz;
  const x = new Float64Array(3 * n); let k = 0;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let l = 0; l < nz; l++) for (const b of [[0, 0, 0], [0.5, 0.5, 0.5]]) {
    x[3 * k] = (i + b[0]) * bx; x[3 * k + 1] = (j + b[1]) * by; x[3 * k + 2] = (l + b[2]) * bz; k++;
  }
  md.mass = new Float64Array(n).fill(table.mass); md.n = n; md.x = x; md.v = new Float64Array(3 * n); md.f = new Float64Array(3 * n); md.x0 = x.slice(); md.disp = new Float64Array(3 * n);
  md.Lx = nx * bx; md.Ly = ny * by; md.Lz = nz * bz; md.assertBox();
  return md;
}
function strainedEnergy(table, a, [ex, ey, ez], dims = [5, 5, 4]) {
  const md = orthoCell(table, a, ...dims);
  for (let i = 0; i < md.n; i++) { md.x[3 * i] *= 1 + ex; md.x[3 * i + 1] *= 1 + ey; md.x[3 * i + 2] *= 1 + ez; }
  md.Lx *= 1 + ex; md.Ly *= 1 + ey; md.Lz *= 1 + ez;
  md.computeForces();
  return { E: md.pe, V: md.Lx * md.Ly * md.Lz };
}
// C11, C12, C44 (GPa) at lattice constant a. Second derivatives of the energy density by central differences (h = 2e-3).
export function elasticConstantsEam(table, a = table.a0) {
  const h = 2e-3, e0 = strainedEnergy(table, a, [0, 0, 0]);
  const d2 = (mk) => { const p = strainedEnergy(table, a, mk(h)), m = strainedEnergy(table, a, mk(-h)); return (p.E - 2 * e0.E + m.E) / (h * h) / e0.V * EV_A3_TO_GPA; };
  const C11 = d2((e) => [0, 0, e]);                         // uniaxial along [001]
  const C11pC12 = d2((e) => [e, e, 0]) / 2;                  // biaxial in the (001) plane: 2 (C11 + C12)
  // Uniaxial strain along [110] (the rotated cell's x axis): d2 = (C11 + C12 + 2 C44) / 2.
  const u110 = d2((e) => [e, 0, 0]);
  const C12 = C11pC12 - C11, C44 = u110 - C11pC12 / 2;
  return { C11, C12, C44, B: (C11 + 2 * C12) / 3 };
}

// Vacancy energetics and the self-diffusion activation energy Q = E_f + E_m for the EAM crystal, by the same relaxation code as the Morse model.
import { vacancyEnergies } from './vacancy.js';
export function vacancyEnergiesEam(table, a = table.a0, cells = 4) {
  return vacancyEnergies(null, a, cells, () => new EamMD({ table, cells, a, T: 0.001, seed: 1 }));
}
