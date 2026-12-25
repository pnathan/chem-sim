// NIST calculated Sn-Pb invariant equilibrium (https://www.metallurgy.nist.gov/phase/solder/pbsn.html),
// read 2026-12-25. Thermodynamic description: Fecht et al., Metall. Trans. A 20A (1989) 795 (full assessment).
// Calculated, not measured. Use as a consistency reference only.
export const NIST_PBSN_EUTECTIC = {
  T_C: 182.2,
  xLiquidSn: 62.13,   // wt% Sn
  xAlphaPbSn: 18.91,  // alpha = (Pb), wt% Sn
  xBetaSnSn: 96.59,   // beta = (Sn), wt% Sn
  source: 'S-NIST-PBSN',
  status: 'calc',
};
