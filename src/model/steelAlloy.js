// Effect of alloying elements on the martensite start temperature of steel.
// Andrews (1965), J. Iron Steel Inst. 203, 721-727, linear form, as listed by the Materials Algorithms Project
// (https://www.msm.cam.ac.uk/map/steel/programs/ms-empirical.html) and the Jena overview of Ms equations:
//   Ms (C) = 539 - 423 C - 30.4 Mn - 17.7 Ni - 12.1 Cr - 7.5 Mo     (wt%)
// EMPIRICAL correlation, not a physics model. Reported scatter about 13 C (Kung & Rayment, LBNL), derived from
// 184 steels with C up to about 0.6, Mn 4.9, Cr 5, Ni 5, Mo 5.4 wt%. Outside that range it is flagged extrapolated.
// A1 and A3 correlations are NOT included: their coefficients were not confirmed.
export const MS_LIMITS = { C: 0.6, Mn: 4.9, Cr: 5, Ni: 5, Mo: 5.4 };
export const MS_SIGMA_C = 13.4;

// MEASURED benchmark (2026-12-28): this formula against the public Wentzien et al. (2024) martensite-start database (1,543 experimental records, Ms in K, converted to C here;
// repository EAH-Materials/MartensiteStart_DeepLearning, data/MsDatabase_2022_complete.csv; not redistributed here). Residual = measured - formula, rows inside MS_LIMITS only.
// The database overlaps in source literature with Andrews' own data, so it is not an independent test of the fit, but it is a measured-data check of the composition dependence.
//   C 0.3-0.6 wt%: n = 605, bias -0.5 C, MAE 13.1 C, RMSE 18.7 C; C 0.1-0.3: n = 444, bias -6.5, MAE 21.4, RMSE 31.9; C < 0.1: n = 77, bias -48.4, MAE 67.4, RMSE 145.4 (formula unreliable);
//   all rows inside the limits: n = 1143, bias -5.8, MAE 20.1, RMSE 45.0 C. (Rows outside the limits, n = 400: RMSE much larger; flagged as extrapolated.)
export const MS_BENCHMARK = [
  { Cmin: 0.3, Cmax: Infinity, n: 605, bias: -0.5, mae: 13.1, rmse: 18.7 },
  { Cmin: 0.1, Cmax: 0.3, n: 444, bias: -6.5, mae: 21.4, rmse: 31.9 },
  { Cmin: 0, Cmax: 0.1, n: 77, bias: -48.4, mae: 67.4, rmse: 145.4 },
];
export function msSigmaForCarbon(C) { return (MS_BENCHMARK.find((b) => C >= b.Cmin && C < b.Cmax) || MS_BENCHMARK[0]).rmse; }

export function msAndrews({ C = 0, Mn = 0, Ni = 0, Cr = 0, Mo = 0 }) {
  const value = 539 - 423 * C - 30.4 * Mn - 17.7 * Ni - 12.1 * Cr - 7.5 * Mo;
  const comp = { C, Mn, Cr, Ni, Mo };
  const outside = Object.keys(MS_LIMITS).filter((k) => comp[k] > MS_LIMITS[k]);
  return { value, sigma: msSigmaForCarbon(C), extrapolated: outside.length > 0, outside, unreliable: C < 0.1 };
}

// Ae3 (upper critical temperature) from Andrews (1965), as listed in the Gorni steel heat-treatment handbook:
//   Ae3 (C) = 910 - 203 sqrt(C) - 15.2 Ni + 44.7 Si + 104 V + 31.5 Mo + 13.1 W - 30 Mn - 11 Cr - 20 Cu
//             + 700 P + 400 Al + 120 As + 400 Ti                     (wt%)
// EMPIRICAL correlation fitted to steel data, valid for C below about 0.6 wt%. The sign and decimal of
// individual coefficients should be checked against the 1965 paper. Ae1 is NOT included (not confirmed).
export const AE3_C_LIMIT = 0.6;
export function ae3Andrews({ C = 0, Ni = 0, Si = 0, V = 0, Mo = 0, W = 0, Mn = 0, Cr = 0, Cu = 0, P = 0, Al = 0, As = 0, Ti = 0 }) {
  const value = 910 - 203 * Math.sqrt(C) - 15.2 * Ni + 44.7 * Si + 104 * V + 31.5 * Mo + 13.1 * W
    - 30 * Mn - 11 * Cr - 20 * Cu + 700 * P + 400 * Al + 120 * As + 400 * Ti;
  return { value, extrapolated: C > AE3_C_LIMIT };
}
