// Composition-independent carbon diffusivity in austenite, D' (Siller-McLellan form), from
// Bhadeshia, Metal Science 15 (1981) 477-479, read from the page image of its Figs 1-2.
//
//   D' = (kT/h) * exp(-dF*/kT) * exp(-ln(3 gamma_m / lambda^2))     [cm^2/s, lambda in cm]
//   dF*/k = 21230 K,  ln(3 gamma_m / lambda^2) = 31.84  (regression, Fig. 2)
//
// APPROXIMATION: the full D(x,T) includes a concentration factor from the quasichemical model with
// interaction energy 8250 J/mol (eq. 2 of the paper; not legible in the text layer). Here D' is used
// alone, i.e. the concentration factor is taken as 1. That is a dilute-limit approximation, not verified
// against the composition dependence. Compare with Fig. 1 of the paper (about 1e-10 cm^2/s near 1000 K).
const K_B = 1.380649e-23;   // J/K, exact
const H_P = 6.62607015e-34; // J s, exact
const DF_OVER_K = 21230;    // K (regression slope, Fig. 2)
const LN_TERM = 31.84;      // ln(3 gamma_m / lambda^2) (regression intercept, Fig. 2)

// D' in cm^2/s at absolute temperature T (K).
export function dPrimeCm2s(TK) {
  const kT_h = (K_B * TK) / H_P;                 // s^-1
  return kT_h * Math.exp(-DF_OVER_K / TK) * Math.exp(-LN_TERM);
}

// D' in m^2/s.
export function dPrimeM2s(TK) {
  return dPrimeCm2s(TK) * 1e-4;
}
