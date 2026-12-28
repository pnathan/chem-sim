// Lumped furnace model: one charge of Fe-C metal in a crucible, heated by an
// electrode in a vacuum chamber. Energy is tracked as specific enthalpy H
// (kJ/kg, zero at 25 C) because latent heat makes T(H) piecewise.
//
//   dH/dt = [ eta * P_el  -  eps * sigma * A * (T_K^4 - T_wall^4) ] / m
//
// Heat paths: electrode -> charge (efficiency eta), radiation to chamber
// walls (vacuum: no conduction or convection). NOT modelled: the crucible's
// heat capacity, evaporation (iron's vapour pressure near its melting point
// is a few Pa; estimated evaporative loss ~10% of radiation, medium confidence;
// Mn would be far larger), and the eutectic arrest at 1147 C for hypoeutectic
// cast iron (the melt fraction here is linear across the window, so it does not
// match the lever rule in feC.js for x between 0 and 4.30 wt%).
//
// Enthalpy model: solid sensible heat is quadratic in T; across the
// solidus-liquidus window the melt fraction is taken as linear in T (the
// lever rule in feC.js gives the equilibrium fraction for display). Latent
// heat of fusion is taken from pure Fe and is not composition-corrected.
// Solid-state transformations (alpha->gamma at 912 C, gamma->delta at 1394 C)
// are not given latent heat; the alpha->gamma value (~0.9 kJ/mol, about 1-2%
// of the heat to melt) is neglected. See REFERENCES.md [R3], [R4].

import { IRON } from '../data/elements.js';
// Solid enthalpy from the physics Cp model (ts/typed/feCp.ts, built to dist/).
import { solidEnthalpyKJkg, solidTemperatureC } from '../../dist/typed/enthalpy.js';
import { solidusT, liquidusT } from './feC.js';
import { tableEnthalpy, tableTemperature, tableLiquidFraction } from './feCTable.js';

const SIGMA = 5.670374419e-8; // W m^-2 K^-4

export const DEFAULTS = {
  chargeMass_kg: 0.5,     // charge mass
  area_m2: 0.01,          // radiating surface of charge+crucible (small lab crucible, assumed)
  emissivity: 0.3,        // hot metal in vacuum, assumed (real value varies with oxidation/finish)
  coupling: 0.6,          // fraction of electrode power reaching the charge
  wallT_K: 298.15,        // chamber wall temperature
};

const KELVIN = 273.15;

// Solid sensible enthalpy above 25 C, kJ/kg, from the physics Cp model.
// Its validity is tested only to 900 K; above that the value is extrapolated.
function hSolid(TC) { return solidEnthalpyKJkg(TC); }

// Inverse of hSolid.
function tSolidFromH(H) { return solidTemperatureC(H); }

// Breakpoints for a composition x (wt% C).
function breakpoints(x, shift = null) {
  const Ts = solidusT(x) + (shift ? shift.dTs : 0), TL = liquidusT(x) + (shift ? shift.dTL : 0);   // shift: alloy-element effect on the melting window (CALPHAD), kelvin
  const H1 = hSolid(Ts);
  return { Ts, TL, H1, H2: H1 + IRON.latentFusion_kJkg };
}

// PHYSICS-MODEL version (Debye + electronic + magnetic heat capacity, constant heat of fusion, linearised Fe-C boundaries): kept for comparison; it is 3-4 % below JANAF for iron and is no longer the default.
export function enthalpyFromTPhysics(TC, x, shift = null) {
  const w = breakpoints(x, shift);
  if (TC <= w.Ts) return hSolid(TC);
  if (TC < w.TL) return w.H1 + IRON.latentFusion_kJkg * (TC - w.Ts) / (w.TL - w.Ts);
  return w.H2 + IRON.cpLiquid_kJkgK * (TC - w.TL);
}

export function temperatureFromEnthalpyPhysics(H, x, shift = null) {
  const w = breakpoints(x, shift);
  if (H <= w.H1) return tSolidFromH(H);
  if (H < w.H2) {
    if (w.TL === w.Ts) return w.Ts; // pure metal: plateau at the melting point
    return w.Ts + (H - w.H1) * (w.TL - w.Ts) / IRON.latentFusion_kJkg;
  }
  return w.TL + (H - w.H2) / IRON.cpLiquid_kJkgK;
}

// DEFAULT: equilibrium enthalpy from the CALPHAD table (src/model/feCTable.js; open steel database, validated against JANAF for iron: within 1 % from 300 to 900 K, heat of fusion 247 kJ/kg).
// `shift` (alloy elements, src/model/alloyDiagram.js) may carry toTable / fromTable maps from the real temperature to the table's (unalloyed) temperature axis.
export function enthalpyFromT(TC, x, shift = null) { return tableEnthalpy(shift && shift.toTable ? shift.toTable(TC) : TC, x); }
// Temperature (C) for specific enthalpy H (kJ/kg) and composition x.
export function temperatureFromEnthalpy(H, x, shift = null) { const Td = tableTemperature(H, x); return shift && shift.fromTable ? shift.fromTable(Td) : Td; }
// Liquid mass fraction from enthalpy (CALPHAD phase fraction at the same equilibrium state).
export function liquidFractionFromEnthalpyFe(H, x, shift = null) { return tableLiquidFraction(tableTemperature(H, x), x); }

// Net power into the charge, W, given electrode power in kW.
export function netPowerW(state, P_kW, p = DEFAULTS) {
  const TK = temperatureFromEnthalpy(state.H, state.x, state.shift) + KELVIN;
  // NOTE: p.wallT_K and TK are both in kelvin; TC is only converted here.
  const Pin = p.coupling * P_kW * 1000;
  const Prad = p.emissivity * SIGMA * p.area_m2 * (TK ** 4 - p.wallT_K ** 4);
  return Pin - Prad;
}

// Advance state { t (s), H (kJ/kg), x (wt% C) } by dt seconds at electrode power P_kW.
// Explicit Euler; dt must stay well below the thermal time constant, which is
// m*cp / (4*eps*sigma*A*T^3): about 90-100 s near 1538 C with the defaults, and
// longer at lower T (Opus review, verified by hand).
export function step(state, P_kW, dt, p = DEFAULTS) {
  const Pnet = netPowerW(state, P_kW, p);
  // W / kg = J/(kg s) = 1e-3 kJ/(kg s)
  const dH = (Pnet / p.chargeMass_kg) * 1e-3 * dt;
  return { t: state.t + dt, H: state.H + dH, x: state.x, shift: state.shift };
}

// Initial state for a charge at temperature TC (default ambient 25 C).
export function initialState(x, TC = 25, shift = null) {
  return { t: 0, H: enthalpyFromT(TC, x, shift), x, shift };
}
