// Derive Morse parameters (D, alpha, r0) for an fcc metal from three measured quantities, the Girifalco & Weizer (1959) method:
//   cohesive (vaporization) energy, equilibrium lattice constant, and bulk modulus (inverse compressibility).
// Conditions on the infinite fcc lattice sum E(a) per atom: E(a0) = -Ecoh, dE/da = 0 at a0, V d2E/dV2 = B.
// Solved by Newton iteration with a numerical Jacobian. The METHOD is checked in tests by reproducing the verified Cu parameters.
import { energyPerAtom } from './morseLattice.js';

const EV_A3_TO_GPA = 160.2176634;

function residuals(p, { Ecoh, a, B }, R) {
  const pot = { D: p[0], alpha: p[1], r0: p[2] };
  const h = 0.002, V = (x) => x ** 3 / 4;
  const e0 = energyPerAtom(pot, a, R), e1 = energyPerAtom(pot, a - h, R), e2 = energyPerAtom(pot, a + h, R);
  const dE = (e2 - e1) / (2 * h);
  const d2E = (e2 - 2 * e0 + e1) / (h * h);
  const dVda = (3 * a * a) / 4;
  const Bcalc = (V(a) * d2E) / (dVda * dVda) * EV_A3_TO_GPA;
  return [e0 + Ecoh, dE * 10, (Bcalc - B) / 100];      // scaled so the three are comparable
}

export function deriveMorse({ Ecoh_eV, a, B_GPa, guess = [0.35, 1.35, 2.85], R = 14, tol = 1e-9, maxIter = 60 }) {
  const target = { Ecoh: Ecoh_eV, a, B: B_GPa };
  let p = guess.slice();
  for (let it = 0; it < maxIter; it++) {
    const r = residuals(p, target, R);
    const norm = Math.hypot(...r);
    if (norm < tol) return { D: p[0], alpha: p[1], r0: p[2], iterations: it, residual: norm };
    // numerical Jacobian
    const J = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let j = 0; j < 3; j++) {
      const q = p.slice(); const dq = 1e-5 * Math.max(1e-3, Math.abs(p[j])); q[j] += dq;
      const rj = residuals(q, target, R);
      for (let i = 0; i < 3; i++) J[i][j] = (rj[i] - r[i]) / dq;
    }
    // solve J dp = -r (3x3 Cramer's rule)
    const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const d = det(J);
    if (Math.abs(d) < 1e-30) throw new Error('singular Jacobian');
    const dp = [0, 1, 2].map((k) => {
      const m = J.map((row, i) => row.map((v, j) => (j === k ? -r[i] : v)));
      return det(m) / d;
    });
    // damped step to stay in a sensible range
    const lam = Math.min(1, 0.3 / Math.max(...dp.map((v, i) => Math.abs(v) / Math.max(1e-3, Math.abs(p[i])))));
    p = p.map((v, i) => v + lam * dp[i]);
    if (p[0] <= 0 || p[1] <= 0 || p[2] <= 0) throw new Error('non-physical parameters during iteration');
  }
  throw new Error('deriveMorse did not converge');
}
