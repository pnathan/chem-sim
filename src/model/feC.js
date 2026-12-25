// Simplified Fe-C equilibrium model (metastable Fe-Fe3C system).
//
// This is a LINEARIZED, educational approximation of the diagram in
// ASM Handbook Vol. 3 [R5] and Callister [R6]. Invariant points used:
//   melting 1538 C (pure Fe); delta/gamma 1394 C; gamma/alpha 912 C (0 wt%)
//   eutectic   1147 C at 4.30 wt% C  (liquid -> gamma + Fe3C)
//   eutectoid   727 C at 0.76 wt% C  (gamma -> alpha + Fe3C)
//   gamma max solubility 2.14 wt% C at 1147 C
//   alpha max solubility 0.022 wt% C at 727 C
//   Fe3C (cementite) 6.67 wt% C, stoichiometric
//
// Known omissions (stated so they are not mistaken for physics):
//   * The true liquidus/solidus are curved and the peritectic (~1495 C, with
//     liquid at ~0.53 wt% C and gamma at ~0.17 wt% C) is not resolved. Below
//     ~1495 C and under ~0.53 wt% C the 'Liquid + gamma' label is wrong: the
//     solid there is delta. The region is labelled, not resolved.
//   * Straight-line errors (Opus review, memory-based, medium confidence):
//     liquidus up to ~25-30 C low near 2-3 wt%; A3 up to ~29 C high near 0.3 wt%
//     (the largest effect on steel); Acm ~20-25 C low mid-range.
//   * A3 uses Andrews' empirical sqrt(C) curve (below). Acm (gamma/Fe3C) remains a straight line, an approximation.
//   * delta-iron is shown only for x <= 0.09 wt% C, which is wrong above the
//     peritectic (see above). Single-phase alpha is returned when x <= the alpha solvus.
//   * No kinetics: this is equilibrium only. Real cooling rates change the
//     microstructure (bainite, martensite, etc.), which is not modeled.
//   * Cast-iron regions use the same lever rule; the eutectic reaction is not
//     resolved into ledeburite morphology. Metastable Fe-Fe3C only: grey and
//     ductile iron follow the stable Fe-graphite system, which is not modelled.
//   * Below 727 C the returned fractions are total alpha and Fe3C, not pearlite.

export const T_MELT_FE = 1538;   // C
export const T_EUTECTIC = 1147;  // C
export const T_EUTECTOID = 727;  // C
export const T_DELTA_GAMMA = 1394; // C
export const T_A3_PURE = 912;    // C, alpha -> gamma at 0 wt% C
export const X_EUTECTIC_LIQ = 4.30;   // wt% C, liquid at eutectic
export const X_GAMMA_MAX = 2.14;      // wt% C, gamma at eutectic
export const X_EUTECTOID = 0.76;      // wt% C, gamma at eutectoid
export const X_ALPHA_MAX = 0.022;     // wt% C, alpha at eutectoid
export const X_CEMENTITE = 6.67;      // wt% C, Fe3C
export const X_DELTA_MAX = 0.09;      // wt% C, delta-Fe approximate limit

// Liquidus temperature (C) for composition x (wt% C).
export function liquidusT(x) {
  if (x <= X_EUTECTIC_LIQ) return T_MELT_FE - (T_MELT_FE - T_EUTECTIC) * (x / X_EUTECTIC_LIQ);
  return T_EUTECTIC + 80 * (x - X_EUTECTIC_LIQ) / (X_CEMENTITE - X_EUTECTIC_LIQ);
}

// Solidus temperature (C) for composition x (wt% C).
export function solidusT(x) {
  if (x <= X_GAMMA_MAX) return T_MELT_FE - (T_MELT_FE - T_EUTECTIC) * (x / X_GAMMA_MAX);
  return T_EUTECTIC;
}

// Liquid composition in equilibrium with gamma, at temperature T (C), above eutectic.
function xLiquidGamma(T) { return X_EUTECTIC_LIQ * (T_MELT_FE - T) / (T_MELT_FE - T_EUTECTIC); }
// Gamma solidus composition at temperature T (C), above eutectic.
function xSolidusGamma(T) { return X_GAMMA_MAX * (T_MELT_FE - T) / (T_MELT_FE - T_EUTECTIC); }
// Liquid composition on the cementite branch at temperature T (C), above eutectic.
function xLiquidCem(T) { return X_EUTECTIC_LIQ + (X_CEMENTITE - X_EUTECTIC_LIQ) * (T - T_EUTECTIC) / 80; }

// A3 line (gamma/alpha boundary on the hypoeutectoid side). Empirical Andrews (1965) square-root form for
// plain carbon steel, Ae3 = 910 - 203 sqrt(C) (valid C < 0.6 wt%; coefficients confirmed in the Gorni handbook
// listing), shifted by +2 C so pure iron keeps the standard 912 C (Desai 1986: 1185 K). Above 0.6 wt% C a
// straight segment joins the curve to the eutectoid point (0.76 wt%, 727 C), so the invariant stays exact.
// This replaces a straight line that was 13-44 C too high (see tests/steelAlloy.test.mjs).
export const A3_SQRT_COEFF = 203;
const A3_C_LIMIT = 0.6;
const A3_T_AT_LIMIT = T_A3_PURE - A3_SQRT_COEFF * Math.sqrt(A3_C_LIMIT);

// A3 temperature (C) for composition x (wt% C).
export function a3Temperature(x) {
  if (x <= 0) return T_A3_PURE;
  if (x <= A3_C_LIMIT) return T_A3_PURE - A3_SQRT_COEFF * Math.sqrt(x);
  if (x >= X_EUTECTOID) return T_EUTECTOID;
  return A3_T_AT_LIMIT + (T_EUTECTOID - A3_T_AT_LIMIT) * (x - A3_C_LIMIT) / (X_EUTECTOID - A3_C_LIMIT);
}

// Gamma composition on the A3 line at temperature T (C); extrapolated linearly below 727 C (flagged).
export function a3Composition(T) {
  if (T >= T_A3_PURE) return 0;
  if (T >= A3_T_AT_LIMIT) return ((T_A3_PURE - T) / A3_SQRT_COEFF) ** 2;
  return A3_C_LIMIT + (A3_T_AT_LIMIT - T) / (A3_T_AT_LIMIT - T_EUTECTOID) * (X_EUTECTOID - A3_C_LIMIT);
}
function xA3(T) { return a3Composition(Math.max(T, T_EUTECTOID)); }
// alpha solvus composition at temperature T (C), 727..912.
function xAlphaSolvus(T) {
  if (T >= T_A3_PURE) return 0;
  if (T <= T_EUTECTOID) return X_ALPHA_MAX;
  return X_ALPHA_MAX * (T_A3_PURE - T) / (T_A3_PURE - T_EUTECTOID);
}
// gamma solvus on the hypereutectoid side (Acm) composition at T (C), 727..1147.
function xAcm(T) {
  if (T <= T_EUTECTOID) return X_EUTECTOID;
  if (T >= T_EUTECTIC) return X_GAMMA_MAX;
  return X_EUTECTOID + (X_GAMMA_MAX - X_EUTECTOID) * (T - T_EUTECTOID) / (T_EUTECTIC - T_EUTECTOID);
}

const clamp01 = (v) => Math.min(1, Math.max(0, v));

// Equilibrium state for overall composition x (wt% C) at temperature T (C).
// Returns { region, phases: [{ name, fraction }] } with fractions summing to 1.
// Fractions are mass fractions from the lever rule.
export function equilibrium(x, T) {
  if (x < 0 || x > X_CEMENTITE) throw new RangeError(`x out of range: ${x}`);

  // Liquid region
  if (T >= liquidusT(x)) return single('Liquid', 'liquid');

  // Above eutectic: liquid + solid
  if (T >= T_EUTECTIC) {
    if (x <= X_EUTECTIC_LIQ) {
      const xl = xLiquidGamma(T), xs = xSolidusGamma(T);
      if (x <= xs) {
        // Peritectic range: liquid + delta coexist here, but the lens is not resolved.
        // Reported as delta with the liquid not shown, and labelled as such.
        if (x < 0.53 && T >= 1495) return single('delta-Fe (peritectic range: liquid present, not resolved)', 'delta');
        if (x <= X_DELTA_MAX && T >= T_DELTA_GAMMA) return single('delta-Fe', 'delta');
        return single('gamma (austenite)', 'gamma');
      }
      const fg = clamp01((xl - x) / (xl - xs));
      return two('Liquid + gamma', 'liquid', 1 - fg, 'gamma', fg);
    }
    // x > 4.30 wt%: liquid + Fe3C
    const xl = xLiquidCem(T);
    const fc = clamp01((x - xl) / (X_CEMENTITE - xl));
    return two('Liquid + Fe3C', 'liquid', 1 - fc, 'Fe3C', fc);
  }

  // Below eutectic (solid, metastable Fe-Fe3C)
  if (T >= T_EUTECTOID) {
    if (x <= xAcm(T)) {
      if (x >= xA3(T)) return single('gamma (austenite)', 'gamma');
      if (x <= xAlphaSolvus(T)) return single('alpha (ferrite)', 'alpha');
      // alpha + gamma (hypoeutectoid)
      const xa = xAlphaSolvus(T), xg = xA3(T);
      const fg = clamp01((x - xa) / (xg - xa));
      return two('alpha + gamma', 'alpha', 1 - fg, 'gamma', fg);
    }
    // gamma + Fe3C (hypereutectoid)
    const xg = xAcm(T);
    const fc = clamp01((x - xg) / (X_CEMENTITE - xg));
    return two('gamma + Fe3C', 'gamma', 1 - fc, 'Fe3C', fc);
  }

  // Below eutectoid: alpha + Fe3C (pearlite and proeutectoid phases)
  if (x <= X_ALPHA_MAX) return single('alpha (ferrite)', 'alpha');
  const fc = clamp01((x - X_ALPHA_MAX) / (X_CEMENTITE - X_ALPHA_MAX));
  if (x < X_EUTECTOID) return two('alpha + Fe3C (hypoeutectoid, pearlite + ferrite)', 'alpha', 1 - fc, 'Fe3C', fc);
  if (x === X_EUTECTOID) return two('pearlite (alpha + Fe3C)', 'alpha', 1 - fc, 'Fe3C', fc);
  return two('alpha + Fe3C (hypereutectoid, pearlite + cementite)', 'alpha', 1 - fc, 'Fe3C', fc);
}

// Common-name classification of an overall composition, for the UI.
export function classifyComposition(x) {
  if (x <= 0.022) return 'commercially pure iron';
  if (x < X_EUTECTOID) return 'carbon steel (hypoeutectoid)';
  if (x === X_EUTECTOID) return 'eutectoid steel';
  if (x <= X_GAMMA_MAX) return 'carbon steel (hypereutectoid)';
  if (x < X_EUTECTIC_LIQ) return 'cast iron (hypoeutectic)';
  if (x < X_CEMENTITE) return 'cast iron (hypereutectic)';
  return 'cementite (Fe3C)';
}

function single(region, name) { return { region, phases: [{ name, fraction: 1 }] }; }
function two(region, n1, f1, n2, f2) {
  return { region, phases: [{ name: n1, fraction: f1 }, { name: n2, fraction: f2 }] };
}
