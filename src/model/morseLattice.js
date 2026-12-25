// Static (0 K, infinite-range) properties of an fcc crystal with a Morse pair potential, by direct lattice sums.
// Used to check the parameters against the quantities they were fitted to (lattice constant, cohesive energy, bulk modulus),
// and to compute the elastic constants, which were NOT fitted individually (only the bulk modulus B = (C11 + 2 C12)/3 was).
import { MORSE_CU } from './morseMD.js';

const EV_A3_TO_GPA = 160.2176634;
const BASIS = [[0, 0, 0], [0.5, 0.5, 0], [0.5, 0, 0.5], [0, 0.5, 0.5]];

export function morseE(pot, r) { const e = Math.exp(-pot.alpha * (r - pot.r0)); return pot.D * (e * e - 2 * e); }

// All lattice vectors within R of the origin atom for lattice constant a.
export function neighbours(a, R) {
  const out = [], m = Math.ceil(R / a) + 1;
  for (let i = -m; i <= m; i++) for (let j = -m; j <= m; j++) for (let k = -m; k <= m; k++) for (const b of BASIS) {
    const v = [(i + b[0]) * a, (j + b[1]) * a, (k + b[2]) * a];
    const r = Math.hypot(v[0], v[1], v[2]);
    if (r > 1e-9 && r < R) out.push(v);
  }
  return out;
}
export function energyPerAtom(pot, a, R = 22) { let s = 0; for (const v of neighbours(a, R)) s += morseE(pot, Math.hypot(...v)); return 0.5 * s; }

// Lattice constant that minimises the energy, and the energy there.
export function equilibrium(pot = MORSE_CU, lo = 3.3, hi = 3.9, step = 0.001, R = 22) {
  let best = null;
  for (let a = lo; a <= hi; a += step) { const e = energyPerAtom(pot, a, R); if (!best || e < best.e) best = { a, e }; }
  return best;
}

// Elastic constants (GPa) at lattice constant a0 from strain energies of the lattice sum.
export function elasticConstants(pot = MORSE_CU, a0 = equilibrium(pot).a, R = 20) {
  const pts = neighbours(a0, R);
  const E = (eps) => { let s = 0; for (const v of pts) { const w = [0, 1, 2].map((i) => v[i] + eps[i][0] * v[0] + eps[i][1] * v[1] + eps[i][2] * v[2]); s += morseE(pot, Math.hypot(...w)); } return 0.5 * s; };
  const V = a0 ** 3 / 4, h = 2e-3, Z = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const d2 = (mk) => (E(mk(h)) - 2 * E(Z) + E(mk(-h))) / (h * h);
  const C11 = (d2((e) => [[e, 0, 0], [0, 0, 0], [0, 0, 0]]) / V) * EV_A3_TO_GPA;
  const C11pC12 = (d2((e) => [[e, 0, 0], [0, e, 0], [0, 0, 0]]) / (2 * V)) * EV_A3_TO_GPA;
  const C44 = (d2((e) => [[0, e / 2, 0], [e / 2, 0, 0], [0, 0, 0]]) / V) * EV_A3_TO_GPA;
  return { C11, C12: C11pC12 - C11, C44, B: (C11 + 2 * (C11pC12 - C11)) / 3 };
}

// Bulk modulus (GPa) from the curvature of E(V) at lattice constant a (volume per atom V = a^3/4), an independent route to the
// bulk modulus that the strain-energy elastic constants must reproduce: B = V d2E/dV2.
export function bulkModulusFromVolume(pot = MORSE_CU, a = equilibrium(pot).a, R = 22) {
  const h = 0.002, V = (x) => x ** 3 / 4;
  const e1 = energyPerAtom(pot, a - h, R), e0 = energyPerAtom(pot, a, R), e2 = energyPerAtom(pot, a + h, R);
  const d2Eda2 = (e2 - 2 * e0 + e1) / (h * h);
  const dVda = (3 * a * a) / 4;
  return (V(a) * d2Eda2 / (dVda * dVda)) * EV_A3_TO_GPA;
}
