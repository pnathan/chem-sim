// Morse potentials available for the molecular dynamics view.
//   Cu : Girifalco & Weizer (1959), parameters recovered from the NIST Interatomic Potentials Repository tabulation. VERIFIED.
//   Al, Ni, Pb : DERIVED here with the Girifalco-Weizer method (src/model/morseFit.js) from cohesive energy, lattice constant and bulk modulus.
//     The method reproduces the Cu parameters to about 1 % (test), but the Al, Ni and Pb INPUTS (cohesive energy, bulk modulus) are recalled
//     handbook-type values, not checked here, so these parameters are uncertain by roughly +/-10 %.
import { deriveMorse } from '../model/morseFit.js';
import { ELEMENTS } from './elements.js';

const INPUTS = {   // Ecoh eV (Kittel-type, recalled), B GPa (handbook-type, recalled); lattice constants come from elements.js
  Al: { Ecoh_eV: 3.39, B_GPa: 76 },
  Ni: { Ecoh_eV: 4.44, B_GPa: 180 },
  Pb: { Ecoh_eV: 2.03, B_GPa: 46 },
};

const cache = {};
export function morsePotential(symbol) {
  if (cache[symbol]) return cache[symbol];
  const el = ELEMENTS[symbol];
  let pot;
  if (symbol === 'Cu') {
    pot = { D: 0.3429, alpha: 1.3588, r0: 2.866, mass: el.mass_u, a0: 3.615, rc: 6.5, symbol, status: 'verified (NIST tabulation of Girifalco-Weizer)' };
  } else if (INPUTS[symbol]) {
    const a = el.a_pm / 100, inp = INPUTS[symbol];
    const r = deriveMorse({ Ecoh_eV: inp.Ecoh_eV, a, B_GPa: inp.B_GPa, guess: [0.3, 1.2, a / Math.SQRT2] });
    pot = { D: r.D, alpha: r.alpha, r0: r.r0, mass: el.mass_u, a0: a, rc: 1.8 * a, symbol, status: 'derived (Girifalco-Weizer method) from recalled inputs; about +/-10 % uncertain', inputs: inp };
  } else return null;
  cache[symbol] = pot;
  return pot;
}
// Slab melting onset divided by the real melting point, measured with scripts/slabMelt.mjs (256-atom free-surface slab, 10 K/ps ramp, onset when
// the mean-squared displacement first exceeds 6 A^2). Used only to map bench temperature to the MD thermostat for display.
//   Cu 1.18 (the model is too stiff: its bulk coexistence melting point is about 2275 K vs 1358 K real); Al 0.95; Ni 0.95.
// Pb: the derived potential is far too stiff: the slab did not melt up to 2.6 x the real melting point, so Pb is NOT offered.
// Cu now runs the EAM table (src/render/mdView.js): its slab melts at 1397 K (ratio 1.03), so no mapping is applied (1.0). Morse Cu would have needed 1.18.
// Al (Mendelev 2008) and Fe (Mendelev 2003 #5) EAM: bulk coexistence melting points are +0.2 % and +7.7 % from measured (MILESTONES.md); slab ratios are set to 1.0 and checked in the browser.
export const SLAB_MELT_RATIO = { Cu: 1.0, Al: 1.0, Fe: 1.0, Ni: 1641 / 1728 };
export const MD_METALS = ['Cu', 'Al', 'Ni', 'Fe'];
export const MD_REJECTED = { Pb: 'derived Morse potential far too stiff: slab did not melt up to 2.6 x Tm (10 K/ps)' };
