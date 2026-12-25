// Interlamellar spacing of pearlite from the measured inverse relation with undercooling,
//   S * dT = 8.02e4 Angstrom K  =>  S (micrometres) = 8.02 / dT (K).
// Source: a Springer abstract (https://link.springer.com/doi/10.1007/BF03161825 appeared in the search) stating the
// product is 8.02e4 A K independent of the transformation mode; the authors were not confirmed from that excerpt.
// The same inverse form follows from Zener's theory (S proportional to 1/dT). This is a MEASURED RELATION for eutectoid
// steels, not a first-principles prediction. Plausible range of the data: roughly dT 20-200 K (not confirmed here),
// outside which the value is flagged extrapolated.
export const SPACING_CONSTANT_UM_K = 8.02;
export const DT_RANGE = [20, 200];
export const T_EUTECTOID_C = 727;

// Spacing in micrometres for undercooling dT (K) below the eutectoid; null if there is no undercooling.
export function pearliteSpacingUm(dT) {
  if (!(dT > 0)) return null;
  return SPACING_CONSTANT_UM_K / dT;
}
export function spacingFromTemperature(TC) {
  const dT = T_EUTECTOID_C - TC;
  const S = pearliteSpacingUm(dT);
  return { S_um: S, dT, extrapolated: S !== null && (dT < DT_RANGE[0] || dT > DT_RANGE[1]) };
}

// Cementite share of a pearlite colony from the lever rule (mass fraction, used as an approximation of the
// thickness fraction; the volume fraction differs by the density ratio, which is not applied here).
export function cementiteFractionInPearlite() {
  return (0.76 - 0.022) / (6.67 - 0.022);
}
