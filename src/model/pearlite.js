// Pearlite growth rate, binary Fe-C, from Seo, Bhadeshia & Suh (2015), Mater. Sci. Technol. 31, 487,
// equation (1) (read from the page image of https://www.phase-trans.msm.cam.ac.uk/2015/pearlite.pdf):
//
//   v = (2 D_V + B / S) * (S / (S_alpha S_theta)) * ((c_gA - c_gT) / (c_TG - c_AG)) * (1 - S_C / S)
//   B = 12 s D_B delta,   D_B = 1.84e-3 exp(-124995 / (R T)) m^2/s  (eq. 8),  delta = 2.5 Angstrom
//
// s is DIMENSIONLESS: the boundary segregation coefficient, taken as 1 (Seo, Thesis 2014, eq. 25).
// Seo's equation 7 (dv/dS = 0) fixes S_C in terms of S: S_C = S (2 D_V S + 2 B) / (4 D_V S + 3 B),
// under the equal-lamellae assumption below. Use it with a measured S; no sigma is needed.
//
// KNOWN ERRORS, not corrected (documented, not hidden):
//   1. (FIXED) Equal lamellae. Thicknesses now follow the lever rule as volume fractions from crystal densities.
//   2. Linear A3 / Acm extrapolations below 727 C. Seo used Thermo-Calc TCFE6 (not linear), and their
//      table gives supersaturations about 1.6x larger in 866-981 K. v is about 1.6x too low there.
//   3. (FIXED) Compositions are now atom fractions, as in Seo et al.
// Item 2 (linear boundaries vs Thermo-Calc) and the dilute carbon diffusivity remain approximations.
//
// Inputs: D_V (carbon volume diffusion in austenite, m^2/s) is REQUIRED; no source is assumed here.

import { a3Composition } from './feC.js';
import { CEMENTITE } from './cementite.js';
import { ELEMENTS } from '../data/elements.js';
const R = 8.314462618; // J/(mol K), exact
export const DELTA_M = 2.5e-10;   // boundary thickness, m (Seo 2015)
export const S_SEGREGATION = 1;   // dimensionless boundary segregation coefficient (Seo thesis 2014, eq. 25)
export const T_E = 727;           // eutectoid temperature, C

// Boundary diffusion of C in austenite, m^2/s (Seo 2015 eq. 8).
export function DB(TC) {
  return 1.84e-3 * Math.exp(-124995 / (R * (TC + 273.15)));
}

// Linear A3 / Acm extrapolations, wt% C (the approximation in src/model/feC.js extended below 727 C).
export function cGA(TC) { return a3Composition(TC); }                // gamma at alpha/gamma (A3 line, Andrews form; linear extrapolation below 727 C)
export function cGT(TC) { return 0.76 + 1.38 * (TC - 727) / 420; }   // gamma at theta/gamma (Acm line)
export const cTG = 6.67;                                             // cementite
export function cAG(TC) { return 0.022 * (912 - TC) / 185; }         // ferrite at alpha/(alpha+gamma) boundary

const B_of = (TC) => 12 * S_SEGREGATION * DB(TC) * DELTA_M;          // B = 12 s D_B delta (m^3/s)

// Compositions as atom fractions (Seo and Pandit & Bhadeshia use mole fractions; wt% differs by about 17 %).
const M_C = 12.011, M_FE = ELEMENTS.Fe.mass_u;
export const atFrac = (wt) => (wt / M_C) / ((wt / M_C) + ((100 - wt) / M_FE));

// Lamellar thickness split from the lever rule, as VOLUME fractions computed from crystal densities (no fitted parameter):
//   cementite density from the Pnma cell (12 Fe + 4 C per cell), ferrite from the bcc cell (2 Fe per cell).
const AMU_G = 1.66053906660e-24;
// 1 pm = 1e-10 cm, so a pm^3 volume is 1e-30 cm^3.
export const RHO_CEMENTITE = (4 * (3 * M_FE + M_C) * AMU_G) / (CEMENTITE.a_pm * CEMENTITE.b_pm * CEMENTITE.c_pm * 1e-30); // g/cm^3
export const RHO_FERRITE = (2 * M_FE * AMU_G) / ((ELEMENTS.Fe.a_pm * 1e-10) ** 3);                                      // g/cm^3
export function cementiteVolumeFraction() {
  const fm = (0.76 - 0.022) / (6.67 - 0.022);                 // mass fraction of cementite in pearlite (lever rule)
  const vC = fm / RHO_CEMENTITE, vF = (1 - fm) / RHO_FERRITE;
  return vC / (vC + vF);
}

// Growth rate v (m/s) for interlamellar spacing S (m) at temperature TC (C).
export function growthRate({ TC, S, DV }) {
  if (!(TC < T_E) || !(S > 0)) return 0;
  const B = B_of(TC);
  const SC = (S * (2 * DV * S + 2 * B)) / (4 * DV * S + 3 * B); // eq. 7 (equal-lamellae form)
  const sup = (atFrac(cGA(TC)) - atFrac(cGT(TC))) / (atFrac(cTG) - atFrac(cAG(TC)));   // atom fractions
  if (!(sup > 0)) return 0;
  const fth = cementiteVolumeFraction();
  const Salpha = (1 - fth) * S, Stheta = fth * S;   // lamellar thicknesses from the lever rule (volume fractions)
  const v = (2 * DV + B / S) * (S / (Salpha * Stheta)) * sup * (1 - SC / S);
  return v > 0 ? v : 0;
}

// Critical spacing from eq. 7 for a given spacing (returns S_C/S, which is 2/3 for boundary-dominated
// and 1/2 for volume-dominated growth in this form).
export function scRatio({ S, DV, TC }) {
  const B = B_of(TC);
  return (2 * DV * S + 2 * B) / (4 * DV * S + 3 * B);
}
