// Pearlite start time with a classical-nucleation delay on austenite grain boundaries (extends the growth-limited bound in ttt.js).
//   Boundary nucleation rate per unit area:   I_s(T) = N_s (D'(T) / lambda^2) exp( -dG*(T) / kT ),
//       dG*(T) = C / dT_eff^2,   dT_eff = (Te - T) * 2T / (T + Te)      (driving force ~ latent heat * undercooling, Turnbull factor 2T/(T+Te))
//   C = A gamma^3 Te^2 / dh_v^2 lumps the nucleus shape factor, the effective interfacial energy and the latent heat per volume into ONE parameter (J K^2).
//   Growth: spherical nodules at the measured-growth-law rate v(T) (ttt.js growthAt). Extended volume fraction per unit volume for boundary area per volume S_v:
//       X_ext = S_v (pi/3) I_s v^3 t^4,   X = 1 - exp(-X_ext),   start time at X = Xstart.
// STATUS: C is CALIBRATED on one measured point; the other measured points are held out (tests/nucleation.test.mjs). Not derived from the atoms.
import { growthAt, T_E_C, DEFAULTS } from './ttt.js';
import { dPrimeM2s } from './carbonDiffusion.js';

const KB = 1.380649e-23;
export const NUCLEATION = { Ns_m2: 1e19, lambda_m: 2.5e-10 };   // boundary sites per m2 (about one atomic layer), atomic jump distance

export function nucleationRate(TC, C, { Ns_m2 = NUCLEATION.Ns_m2, lambda_m = NUCLEATION.lambda_m } = {}) {
  const T = TC + 273.15, Te = T_E_C + 273.15, dT = (Te - T) * (2 * T) / (T + Te);
  if (!(dT > 0)) return 0;
  const dG = C / (dT * dT);                       // J
  return Ns_m2 * (dPrimeM2s(T) / (lambda_m * lambda_m)) * Math.exp(-dG / (KB * T));
}
export function startTimeCNT(TC, C, { grainSize_m = DEFAULTS.grainSize_m, Xstart = DEFAULTS.Xstart } = {}) {
  const v = growthAt(TC), I = nucleationRate(TC, C);
  if (!(v > 0) || !(I > 0)) return Infinity;
  const Sv = 2 / grainSize_m;
  return Math.pow((-Math.log(1 - Xstart) * 3) / (Math.PI * Sv * I * v ** 3), 0.25);
}
// Find C (J K^2) so that the start time at TC equals tTarget (seconds); start time rises monotonically with C. Bisection on log C.
export function calibrateC(TC, tTarget, opts) {
  let lo = 1e-22, hi = 1e-13;                     // J K^2; barriers of 0 to about 1000 kT at the calibration point
  for (let i = 0; i < 200; i++) { const mid = Math.sqrt(lo * hi); (startTimeCNT(TC, mid, opts) < tTarget ? (lo = mid) : (hi = mid)); }
  return Math.sqrt(lo * hi);
}
