// Vacancy self-diffusion activation energy Q = E_f + E_m (eV) computed from the EAM potentials by static relaxation (scripts/vacancyAll.mjs, 2026-12-28), with recalled measured values for comparison.
// Q_model: Cu Mishin 2001; Al Mendelev 2008; Ni, Ag, Au, Pd, Pb Zhou 2004. Relative differences from the recalled measured Q: Al -1 %, Cu -4 %, Au -10 %, Ni -11 %, Ag -11 %, Pd -14 %, Pb -19 %.
export const SELF_DIFFUSION_EV = {
  Cu: { model: 1.96, measured: 2.04 }, Al: { model: 1.30, measured: 1.31 }, Ni: { model: 2.58, measured: 2.9 },
  Ag: { model: 1.69, measured: 1.91 }, Au: { model: 1.59, measured: 1.76 }, Pd: { model: 2.37, measured: 2.76 }, Pb: { model: 0.89, measured: 1.1 },
};
// Grain-boundary migration activation energies are commonly about 0.4-0.6 of the lattice self-diffusion value (rule of thumb, recalled; one search summary: nanocrystalline Cu grain growth about 0.89 eV vs 0.5 x 1.96 = 0.98).
export const GB_FRACTION = 0.5;
export const ASSUMED_QGB_EV = 0.8;
export function gbActivation(symbol) {
  const e = SELF_DIFFUSION_EV[symbol];
  return e ? { Q_eV: GB_FRACTION * e.model, source: `${GB_FRACTION} x ${e.model.toFixed(2)} eV (EAM vacancy self-diffusion, rule of thumb)` } : { Q_eV: ASSUMED_QGB_EV, source: `${ASSUMED_QGB_EV} eV assumed (no atomic model for this metal)` };
}
