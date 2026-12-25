// One molecule-level state, read by both the atomic view and the microscope view.
// Everything here comes from the same inputs (x, T): the lattice type at T, the carbon
// occupancy of octahedral sites, and the equilibrium phase fractions. The atomic model has no
// energetics or dynamics, so transformation kinetics are NOT derived here; grain count is
// NOT derived here (it stays a cooling-rate trend in the microscope view).
import { equilibrium } from './feC.js';
import { wtPctToAtPctC } from './lattice.js';

// Lattice of the dominant solid phase at T (lever rule), with liquid as its own case.
export function latticeAt(x, T) {
  const eq = equilibrium(x, T);
  if (eq.phases.some((p) => p.name === 'liquid' && p.fraction > 0.5)) return 'liquid';
  const dominant = eq.phases.reduce((a, b) => (b.fraction > a.fraction ? b : a));
  if (dominant.name === 'gamma') return 'fcc';
  if (dominant.name === 'alpha' || dominant.name === 'delta') return 'bcc';
  return 'cementite';
}

// Atomic fraction of carbon per octahedral site of FCC (gamma), i.e. C/Fe ratio.
export function octahedralOccupancy(x) {
  const c = wtPctToAtPctC(x) / 100;
  return c / (1 - c);
}

// Proeutectoid ferrite fraction (lever rule, hypoeutectoid), used by the microscope view.
export function proeutectoidFerrite(x, T) {
  if (T >= 727 || x >= 0.76) return 0;
  return Math.min(1, Math.max(0, (0.76 - x) / (0.76 - 0.022)));
}

export function materialState(x, T) {
  return {
    x, T,
    lattice: latticeAt(x, T),
    octaOccupancy: octahedralOccupancy(x),
    phases: equilibrium(x, T).phases,
    proeutectoidFerrite: proeutectoidFerrite(x, T),
  };
}

// Crystal orientation as a rotation matrix from three angles (uniform random rotations via quaternion).
export function randomRotation(u1, u2, u3) {
  const q = [Math.sqrt(1 - u1) * Math.sin(2 * Math.PI * u2), Math.sqrt(1 - u1) * Math.cos(2 * Math.PI * u2),
             Math.sqrt(u1) * Math.sin(2 * Math.PI * u3), Math.sqrt(u1) * Math.cos(2 * Math.PI * u3)];
  const [w, i, j, k] = [q[3], q[0], q[1], q[2]];
  return [
    [1 - 2 * (j * j + k * k), 2 * (i * j - k * w), 2 * (i * k + j * w)],
    [2 * (i * j + k * w), 1 - 2 * (i * i + k * k), 2 * (j * k - i * w)],
    [2 * (i * k - j * w), 2 * (j * k + i * w), 1 - 2 * (i * i + j * j)],
  ];
}

// Pearlite lamellae normal in the section plane: a {110} plane normal of the grain's lattice,
// rotated into the sample frame and projected onto the section (x, y). Returns an angle in radians.
export function lamellaAngle(R) {
  const n = [1 / Math.SQRT2, 1 / Math.SQRT2, 0];
  const v = [0, 1, 2].map((r) => R[r][0] * n[0] + R[r][1] * n[1] + R[r][2] * n[2]);
  return Math.atan2(v[1], v[0]);
}
