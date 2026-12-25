// Effect of alloying elements on the martensite start temperature of steel.
// Andrews (1965), J. Iron Steel Inst. 203, 721-727, linear form, as listed by the Materials Algorithms Project
// (https://www.msm.cam.ac.uk/map/steel/programs/ms-empirical.html) and the Jena overview of Ms equations:
//   Ms (C) = 539 - 423 C - 30.4 Mn - 17.7 Ni - 12.1 Cr - 7.5 Mo     (wt%)
// EMPIRICAL correlation, not a physics model. Reported scatter about 13 C (Kung & Rayment, LBNL), derived from
// 184 steels with C up to about 0.6, Mn 4.9, Cr 5, Ni 5, Mo 5.4 wt%. Outside that range it is flagged extrapolated.
// A1 and A3 correlations are NOT included: their coefficients were not confirmed.
export const MS_LIMITS = { C: 0.6, Mn: 4.9, Cr: 5, Ni: 5, Mo: 5.4 };
export const MS_SIGMA_C = 13.4;

export function msAndrews({ C = 0, Mn = 0, Ni = 0, Cr = 0, Mo = 0 }) {
  const value = 539 - 423 * C - 30.4 * Mn - 17.7 * Ni - 12.1 * Cr - 7.5 * Mo;
  const comp = { C, Mn, Cr, Ni, Mo };
  const outside = Object.keys(MS_LIMITS).filter((k) => comp[k] > MS_LIMITS[k]);
  return { value, sigma: MS_SIGMA_C, extrapolated: outside.length > 0, outside };
}
