// Pearlite transformation start on isothermal and cooling paths, from the growth law (src/model/pearlite.js).
//
// Model: nucleation on austenite grain boundaries, SITE-SATURATED (all boundary sites nucleate early), and growth of pearlite
// nodules at the isothermal growth rate v(T) normal to the boundary (Cahn, 1956). The transformed fraction of planar-boundary
// nucleated pearlite, ignoring impingement (valid for small X), is
//     X(t) = 1 - exp( -2 S_v v t )          (two-sided growth from boundaries of area S_v per unit volume)
// so the isothermal start time at fraction X_s is  t_s(T) = -ln(1 - X_s) / (2 S_v v(T)).
// Grain-boundary area per volume for equiaxed grains of mean diameter d: S_v ~ 2 / d (stereological estimate; a
// polyhedral grain shape would give a somewhat different constant, not applied).
//
// STATUS (2026-12-25): because nucleation is taken as instantaneous, t_s is a LOWER BOUND on the real start time and the cooling-path start
// temperature is an UPPER BOUND on where pearlite can begin. It is NOT a prediction: the nose start time comes out near 4 ms where eutectoid
// steels start in about a second, and pearlite is predicted to start above 640 C even at 5000 K/s. A nucleation model (calibrated to a
// measured TTT/CCT dataset, not yet found) is needed for a prediction. The C-curve SHAPE and the nose temperature (near 580 C) come from the
// growth law and are the meaningful output.
// ASSUMPTIONS, stated: (1) site saturation, i.e. no nucleation delay (an incubation time near the eutectoid is NOT modelled, so
// starts close to 727 C are under-estimated in time only in the sense that v->0 there makes t_s large; the nucleation barrier itself
// is not modelled); (2) the growth law, which is only checked against measured rates at 866-985 K (593-712 C); below that range it
// is extrapolated (Seo et al. report measured rates falling below the prediction at low temperature); (3) the additivity rule
// (Scheil) along a cooling path: the transformation starts when the integral of dt / t_s(T(t)) reaches 1.
import { growthRate } from './pearlite.js';
import { dPrimeM2s } from './carbonDiffusion.js';
import { pearliteSpacingUm } from './pearliteSpacing.js';

export const T_E_C = 727;
export const DEFAULTS = { grainSize_m: 50e-6, Xstart: 0.01 };

// Growth rate (m/s) at temperature TC with the measured spacing S = 8.02 / dT and the dilute-limit carbon diffusivity.
export function growthAt(TC) {
  const dT = T_E_C - TC;
  if (!(dT > 0)) return 0;
  const S = pearliteSpacingUm(dT) * 1e-6;
  return growthRate({ TC, S, DV: dPrimeM2s(TC + 273.15) });
}

// Isothermal start time (s) at TC; Infinity when there is no growth.
export function startTime(TC, { grainSize_m = DEFAULTS.grainSize_m, Xstart = DEFAULTS.Xstart } = {}) {
  const v = growthAt(TC);
  if (!(v > 0)) return Infinity;
  const Sv = 2 / grainSize_m;
  return -Math.log(1 - Xstart) / (2 * Sv * v);
}

// Cooling-path start: given a function T(t) in C sampled on a time grid, find the time and temperature where the additivity
// integral reaches 1. samples = [{t, TC}, ...] in increasing t. Returns { started, t, TC } or { started: false, progress }.
export function additivityStart(samples, opts) {
  let I = 0;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i];
    const dt = b.t - a.t;
    const ts = startTime((a.TC + b.TC) / 2, opts);
    if (ts < Infinity) I += dt / ts;
    if (I >= 1) {
      const f = 1 - (I - 1) / (dt / ts);     // fraction of this step at which I reached 1
      return { started: true, t: a.t + f * dt, TC: a.TC + f * (b.TC - a.TC), progress: 1 };
    }
  }
  return { started: false, progress: I };
}

// Linear cooling from T0 (above eutectoid) at rate (K/s) down to Tmin, sampled every dtS seconds.
export function linearCooling(T0, rate, Tmin = 300, dtS = 0.05) {
  const out = [];
  for (let t = 0; T0 - rate * t >= Tmin; t += dtS) out.push({ t, TC: T0 - rate * t });
  return out;
}
