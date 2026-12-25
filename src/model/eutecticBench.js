// Bench model for a simple eutectic binary (Sn-Pb first). Same energy balance as furnace.js:
//   dH/dt = [ eta * P - eps*sigma*A*(T^4 - Tw^4) ] / m
// Enthalpy zero at 25 C. Solid sensible heat is linear in T (literature cp, recalled).
// Melting window = solidus..liquidus from the eutectic model in src/data/systems.js (approximate
// straight lines). Latent heat is composition-weighted from the pure-metal latent heats (approximate).
//
// Inputs are literature values, recalled, status 'literature'. They are NOT validated against measured
// cooling curves (milestone M1).
import { SYSTEMS } from '../data/systems.js';
import { ELEMENTS } from '../data/elements.js';
import { CUZN } from '../data/cuZnLiquidus.js';
import { CUSN } from '../data/cuSnLiquidus.js';
import { enthalpyFromT as feEnthalpy, temperatureFromEnthalpy as feTemperature } from './furnace.js';
import { solidusT, liquidusT } from './feC.js';
import { IRON } from '../data/elements.js';

const SIGMA = 5.670374419e-8;

// Inputs, per metal, with checked sources (kJ/kg = J/mol / molar mass):
//   Pb: JANAF Pb-001/Pb-002 excerpts (janaf.nist.gov): Cp(298.15 K) = 26.836 J/(mol K) -> 0.1295 kJ/(kg K);
//       liquid Cp at 600.6 K = 30.627 J/(mol K) -> 0.1478; fusion H(liquid)-H(crystal) = 13.273-8.499 = 4.774 kJ/mol
//       -> 23.0 kJ/kg. Melting point 600.6 K. Status: checked against JANAF (excerpts, not the full table).
//   Sn: WebElements (secondary, citing NBS): Cp(298.15 K, white) = 27.0 J/(mol K) -> 0.2274 kJ/(kg K);
//       fusion 7.0 kJ/mol -> 59.0 kJ/kg (secondary; JANAF Sn table not retrieved). Sn liquid Cp: NOT checked.
// Status: 'partly-checked'. Not validated against measured cooling curves (milestone M1).
export const SNPB_MATERIAL = {
  name: 'Sn-Pb',
  kind: 'eutectic',
  system: 'SnPb',
  cpSolid_kJkgK: { Sn: 0.227, Pb: 0.1295 },
  cpLiquid_kJkgK: { Sn: 0.255, Pb: 0.1478 },   // Sn liquid: unchecked
  latent_kJkg: { Sn: 59.0, Pb: 23.0 },
  status: 'partly-checked',
};

// Al-Si material. Al: cp 24.20 J/(mol K) -> 0.897 kJ/(kg K); fusion 10.71 kJ/mol -> 397 kJ/kg. Si: cp 19.79 J/(mol K)
// -> 0.705; fusion 50.21 kJ/mol -> 1788 kJ/kg. CRC-type values recalled, status 'recalled' (not checked here).
// Liquid cp: Al 31.8 J/(mol K) recalled; Si liquid assumed 3.8 R (generic, flagged).
export const ALSI_MATERIAL = {
  name: 'Al-Si',
  kind: 'eutectic',
  system: 'AlSi',
  cpSolid_kJkgK: { Al: 0.897, Si: 0.705 },
  cpLiquid_kJkgK: { Al: 1.18, Si: 1.125 },
  latent_kJkg: { Al: 397, Si: 1788 },
  status: 'recalled',
};

// Pure metals. Per-mole data converted with the molar mass from elements.js (kJ/kg = (J/mol)/M[g/mol]).
// cp solid at 298 K and heat of fusion are CRC-type values, RECALLED (not checked here), except Pb (JANAF)
// and Sn (WebElements, secondary). Liquid cp: recalled where given, otherwise ASSUMED at 3.8 R
// (a generic liquid-metal value), and flagged 'assumed'.
const R_J = 8.314462618;
const PURE_DATA = {
  // Cu and Al: NIST-JANAF Cu-001, Al-001 (read 2026-12-25). Heat of fusion = H(liquid) - H(crystal) at the melting row.
  Cu: { cpS: 24.442, cpL: 32.844, dH: 13.138, status: 'checked (JANAF Cu-001)' },
  Al: { cpS: 24.209, cpL: 31.751, dH: 10.711, status: 'checked (JANAF Al-001)' },
  // Zn, Ni, Cr, Mn, Mo, V, Si: NIST-JANAF -001 tables (read 2026-12-25). Heat of fusion = H(liquid) - H(crystal) at the melting row;
  // liquid cp is the value at the melting row. Mn also has solid-state transitions (alpha-beta 980 K, beta-gamma 1361 K,
  // gamma-delta 1412 K) whose enthalpies are NOT modelled. JANAF melting points differ from the CRC values used for Tm in
  // elements.js for Cr (2130 vs 2180 K) and V (2190 vs 2183 K); the CRC values are kept.
  Zn: { cpS: 25.387, cpL: 31.380, dH: 18.147 - 10.825, status: 'checked (JANAF Zn-001)' },
  // Sn: JANAF has no Sn-001..010 table (404). NIST WebBook confirms the melting point only (505.11 K) and S(298) = 51.18 J/(mol K);
  // cp and heat of fusion are from WebElements (secondary, citing NBS). Liquid cp 30.3 is recalled, unchecked.
  Sn: { cpS: 27.0, cpL: 30.3, dH: 7.03, status: 'partly-checked (cp, fusion: WebElements secondary; Tm: NIST WebBook)' },
  Pb: { cpS: 26.836, cpL: 30.627, dH: 4.774, status: 'checked (JANAF excerpts)' },
  Ni: { cpS: 25.987, cpL: 38.911, dH: 64.516 - 47.361, status: 'checked (JANAF Ni-001)' },
  Cr: { cpS: 23.434, cpL: 39.330, dH: 88.558 - 68.056, status: 'checked (JANAF Cr-001); Tm differs from JANAF' },
  Mn: { cpS: 26.299, cpL: 46.024, dH: 62.106 - 50.048, status: 'checked (JANAF Mn-001); solid-state transitions not modelled' },
  Mo: { cpS: 23.933, cpL: 37.656, dH: 125.867 - 89.885, status: 'checked (JANAF Mo-001)' },
  V: { cpS: 24.896, cpL: 46.204, dH: 85.392 - 62.547, status: 'checked (JANAF V-001); Tm differs from JANAF' },
  Si: { cpS: 20.000, cpL: 27.196, dH: 86.187 - 35.979, status: 'checked (JANAF Si-001)' },
};

export function pureMaterial(symbol) {
  const d = PURE_DATA[symbol], el = ELEMENTS[symbol];
  if (!d || !el) throw new Error(`no pure-metal data for ${symbol}`);
  const M = el.mass_u; // g/mol
  const cpL = d.cpL ?? 3.8 * R_J;
  return {
    name: el.name,
    kind: 'pure',
    element: symbol,
    TmC: el.Tm_K - 273.15,
    cpSolid_kJkgK: { [symbol]: d.cpS / M },
    cpLiquid_kJkgK: { [symbol]: cpL / M },
    latent_kJkg: { [symbol]: d.dH * 1000 / M },
    status: d.cpL === null ? `${d.status}; liquid cp assumed 3.8 R` : d.status,
  };
}

// Fe-C: delegates to the furnace model (physics solid heat capacity, Fe-C liquidus/solidus). Composition x is wt% C.
export function feCMaterial() {
  return {
    name: 'Fe-C (steel and cast iron, 0-6.67 wt% C)',
    kind: 'feC',
    status: 'solid cp from the Debye+electronic+magnetic model (2-5 % low vs JANAF/Desai, known); Fe-C boundaries linearized except A3 (Andrews form)',
  };
}

// Cu-Zn (brass), copper-rich side 0-37 wt% Zn. Liquidus/solidus digitised from the DoITPOMS diagram; cp and latent
// heat are composition-weighted from the Cu and Zn JANAF values above (an approximation: mixing enthalpy ignored).
export function cuZnMaterial() {
  const cu = pureMaterial('Cu'), zn = pureMaterial('Zn');
  return {
    name: 'Cu-Zn (brass, 0-37 wt% Zn)',
    kind: 'tabulated',
    A: 'Cu', B: 'Zn',
    table: CUZN.table,
    xMax: CUZN.xMax,
    cpSolid_kJkgK: { Cu: cu.cpSolid_kJkgK.Cu, Zn: zn.cpSolid_kJkgK.Zn },
    cpLiquid_kJkgK: { Cu: cu.cpLiquid_kJkgK.Cu, Zn: zn.cpLiquid_kJkgK.Zn },
    latent_kJkg: { Cu: cu.latent_kJkg.Cu, Zn: zn.latent_kJkg.Zn },
    status: `liquidus/solidus ${CUZN.status}; Cu and Zn heat values from JANAF; mixing enthalpy ignored`,
  };
}

// Cu-Sn (bronze), copper-rich side 0-14.3 wt% Sn. Liquidus/solidus digitised from the NIST calculated diagram. Cu from JANAF;
// Sn partly checked. Composition-weighted heat values; mixing enthalpy ignored.
export function cuSnMaterial() {
  const cu = pureMaterial('Cu'), sn = pureMaterial('Sn');
  return {
    name: 'Cu-Sn (bronze, 0-14.3 wt% Sn)',
    kind: 'tabulated',
    A: 'Cu', B: 'Sn',
    table: CUSN.table,
    xMax: CUSN.xMax,
    cpSolid_kJkgK: { Cu: cu.cpSolid_kJkgK.Cu, Sn: sn.cpSolid_kJkgK.Sn },
    cpLiquid_kJkgK: { Cu: cu.cpLiquid_kJkgK.Cu, Sn: sn.cpLiquid_kJkgK.Sn },
    latent_kJkg: { Cu: cu.latent_kJkg.Cu, Sn: sn.latent_kJkg.Sn },
    status: `liquidus/solidus ${CUSN.status}; Cu from JANAF, Sn partly checked; mixing enthalpy ignored`,
  };
}

export const PURE_SYMBOLS = Object.keys(PURE_DATA);

// Composition helpers. For a eutectic binary, x is wt% of component B (the system's right-hand element);
// for a pure metal, x is ignored.
function mix(mat, table, x) {
  if (mat.kind === 'pure') return table[mat.element];
  if (mat.kind === 'tabulated') { const f = x / 100; return f * table[mat.B] + (1 - f) * table[mat.A]; }
  const sys = SYSTEMS[mat.system];
  const f = x / 100;
  return f * table[sys.B] + (1 - f) * table[sys.A];
}
function cpSolid(mat, x) { return mix(mat, mat.cpSolid_kJkgK, x); }
function cpLiquid(mat, x) { return mix(mat, mat.cpLiquid_kJkgK, x); }
function latent(mat, x) { return mix(mat, mat.latent_kJkg, x); }

function interp(rows, x, col) {
  if (x <= rows[0][0]) return rows[0][col];
  for (let i = 1; i < rows.length; i++) {
    if (x <= rows[i][0]) { const [x0, , ] = rows[i - 1]; const f = (x - x0) / (rows[i][0] - x0); return rows[i - 1][col] + f * (rows[i][col] - rows[i - 1][col]); }
  }
  return rows[rows.length - 1][col];
}
function breakpoints(mat, x) {
  if (mat.kind === 'pure') return { Ts: mat.TmC, TL: mat.TmC };
  if (mat.kind === 'tabulated') return { Ts: interp(mat.table, x, 2), TL: interp(mat.table, x, 1) };
  const e = SYSTEMS[mat.system].eutectic;
  const xMax = SYSTEMS[mat.system].xRange[1];
  let Ts, TL;
  if (x <= e.xAlphaMax) {
    // alpha solidus from (0, TmA) to (xAlphaMax, TE); liquidus from (0, TmA) to (xE, TE)
    Ts = e.TmA - (e.TmA - e.TE) * (x / e.xAlphaMax);
    TL = e.TmA - (e.TmA - e.TE) * (x / e.xE);
  } else if (x <= e.xE) {
    Ts = e.TE;                                          // inside the alpha-liquid lens: eutectic arrest
    TL = e.TmA - (e.TmA - e.TE) * (x / e.xE);
  } else {
    // beta solidus from (xBetaMin, TE) to (100, TmB); liquidus from (xE, TE) to (100, TmB)
    Ts = x <= e.xBetaMin ? e.TE : e.TE + (e.TmB - e.TE) * (x - e.xBetaMin) / (xMax - e.xBetaMin);
    TL = e.TE + (e.TmB - e.TE) * (x - e.xE) / (xMax - e.xE);
  }
  return { Ts, TL };
}

// Solid sensible enthalpy above 25 C (kJ/kg), linear cp.
function hSolid(mat, TC, x) { return cpSolid(mat, x) * (TC - 25); }

export function enthalpyFromT(mat, TC, x) {
  if (mat.kind === 'feC') return feEnthalpy(TC, x);
  const { Ts, TL } = breakpoints(mat, x);
  const H1 = hSolid(mat, Ts, x), L = latent(mat, x);
  if (TC <= Ts) return hSolid(mat, TC, x);
  if (TC < TL) return H1 + L * (TC - Ts) / (TL - Ts);
  return H1 + L + cpLiquid(mat, x) * (TC - TL);
}

export function temperatureFromEnthalpy(mat, H, x) {
  if (mat.kind === 'feC') return feTemperature(H, x);
  const { Ts, TL } = breakpoints(mat, x);
  const H1 = hSolid(mat, Ts, x), L = latent(mat, x);
  if (H <= H1) return 25 + H / cpSolid(mat, x);
  if (H < H1 + L) return TL === Ts ? Ts : Ts + (H - H1) * (TL - Ts) / L;
  return TL + (H - H1 - L) / cpLiquid(mat, x);
}

export function netPowerW(mat, state, P_kW, p) {
  const TK = temperatureFromEnthalpy(mat, state.H, state.x) + 273.15;
  return p.coupling * P_kW * 1000 - p.emissivity * SIGMA * p.area_m2 * (TK ** 4 - p.wallT_K ** 4);
}

export function step(mat, state, P_kW, dt, p) {
  const Pnet = netPowerW(mat, state, P_kW, p);
  return { t: state.t + dt, H: state.H + (Pnet / p.chargeMass_kg) * 1e-3 * dt, x: state.x };
}

export const DEFAULTS_SNPB = { chargeMass_kg: 0.5, area_m2: 0.01, emissivity: 0.3, coupling: 0.6, wallT_K: 298.15 };

// Liquid fraction from enthalpy. On the latent plateau, temperature alone does not fix the liquid
// fraction; the enthalpy does (linear in H across the latent heat, as in enthalpyFromT).
export function liquidFractionFromEnthalpy(mat, H, x) {
  if (mat.kind === 'feC') {
    // Same window logic as furnace.js: linear in enthalpy across the latent heat, starting at the solidus.
    const H1 = feEnthalpy(solidusT(x), x), L = IRON.latentFusion_kJkg;
    return H <= H1 ? 0 : H >= H1 + L ? 1 : (H - H1) / L;
  }
  const { Ts, TL } = breakpoints(mat, x);
  const H1 = hSolid(mat, Ts, x), L = latent(mat, x);
  // At the eutectic composition Ts === TL: the melt is isothermal, and the enthalpy still gives a
  // linear liquid fraction across the latent heat (heat balance), so no special case is needed.
  if (H <= H1) return 0;
  if (H >= H1 + L) return 1;
  return (H - H1) / L;
}
