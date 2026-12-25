// Heat capacity of alpha-iron from physics, not from a fitted slope.
//   Cp(T) = Cv_lattice(T; theta_D) + gamma*T + Cp_mag(T; Tc, beta, p)
//
// Lattice: Debye model, Cv = 3R D3(theta/T). Harmonic; the Cp-Cv difference is
//   neglected (small at these temperatures, but it is a stated approximation).
// Electronic: gamma*T, from the low-temperature specific-heat coefficient.
// Magnetic: Hillert-Jarl form for G_mag = R T ln(beta+1) g(tau), tau = T/Tc,
//   Cp_mag = -T d2G_mag/dT2, evaluated numerically.
//
// Parameter provenance (see ts/data/paramSources.ts for the references):
//   theta_D = 465 K, gamma = 4.942 mJ/mol/K^2 : measured low-temperature fit, Desai 1986 [R12]
//   Tc = 1043 K                             : Desai 1986 text
//   beta = 2.22 Bohr magnetons, p = 0.40     : literature values, recalled, NOT yet checked against the primary source

import { quantity, type Quantity } from './quantity.js';

export const R = 8.314462618; // J/(mol K), exact

export interface FeCpParams {
  readonly thetaD: number;     // K
  readonly gammaMJ: number;    // mJ/(mol K^2)
  readonly Tc: number;         // K
  readonly beta: number;       // mean magnetic moment, Bohr magnetons (bcc Fe)
  readonly p: number;          // Hillert-Jarl structure factor (bcc)
}

export const DEFAULT_PARAMS: FeCpParams = {
  thetaD: 465,
  gammaMJ: 4.942,
  Tc: 1043,
  beta: 2.22,
  p: 0.40,
};

// Debye function D3(y) = (3/y^3) * integral_0^y x^4 e^x / (e^x - 1)^2 dx, by Simpson's rule.
export function debyeD3(y: number, n = 400): number {
  if (y <= 0) return 1;
  const h = y / n;
  const f = (x: number) => {
    if (x === 0) return 0;
    const e = Math.exp(x);
    return (x ** 4) * e / ((e - 1) ** 2);
  };
  let s = f(0) + f(y);
  for (let i = 1; i < n; i++) s += f(i * h) * (i % 2 === 1 ? 4 : 2);
  const I = (s * h) / 3;
  return (3 / (y ** 3)) * I;
}

export function cvLattice(T: number, thetaD: number): number {
  return 3 * R * debyeD3(thetaD / T);
}

// Hillert-Jarl magnetic reduced function g(tau), with A(p) as in the standard form.
export function hillertJarlG(tau: number, p: number): number {
  const A = 518 / 1125 + (11692 / 15975) * (1 / p - 1);
  if (tau <= 1) {
    const t3 = tau ** 3, t9 = tau ** 9, t15 = tau ** 15;
    return 1 - (1 / A) * ((79 / (140 * p)) / tau + (474 / 497) * (1 / p - 1) * (t3 / 6 + t9 / 135 + t15 / 600));
  }
  return -(1 / A) * (tau ** -5 / 10 + tau ** -15 / 315 + tau ** -25 / 1500);
}

export function gMag(T: number, P: FeCpParams): number {
  const tau = T / P.Tc;
  return R * T * Math.log(P.beta + 1) * hillertJarlG(tau, P.p);
}

// Cp_mag = -T d2G/dT2, central difference.
export function cpMag(T: number, P: FeCpParams, h = 0.25): number {
  const d2 = (gMag(T + h, P) - 2 * gMag(T, P) + gMag(T - h, P)) / (h * h);
  return -T * d2;
}

// Anharmonic correction Cp - Cv = alpha_V^2 * K_T * V_m * T (thermodynamic identity).
// alpha_V: volume expansivity (1/K); K_T: isothermal bulk modulus (Pa); V_m: molar volume (m^3/mol).
// Inputs are LITERATURE values (recalled; see the USGS-report attempt in the README), so this term
// is included as literature-provenance and judged only by the held-out test.
export interface AnharmonicParams { readonly alphaV: number; readonly KT: number; readonly Vm: number }
export const FE_ANHARMONIC_LITERATURE: AnharmonicParams = {
  alphaV: 3 * 11.8e-6,      // linear 11.8e-6 /K (chemeurope/CRC list), cubic = 3x
  KT: 168e9,                // Pa, recalled; NOT verified
  Vm: 55.845e-3 / 7874,     // m^3/mol from density 7874 kg/m^3
};

export function cpMinusCv(T: number, A: AnharmonicParams = FE_ANHARMONIC_LITERATURE): number {
  return A.alphaV * A.alphaV * A.KT * A.Vm * T;
}

export function cpAlphaFe(T: number, P: FeCpParams = DEFAULT_PARAMS, anharmonic = false): number {
  const base = cvLattice(T, P.thetaD) + (P.gammaMJ / 1000) * T + cpMag(T, P);
  return anharmonic ? base + cpMinusCv(T) : base;
}

// Typed output. Provenance is the weakest of the parameters' provenance (literature),
// and validity is the range this model is claimed for (not yet validated beyond the held-out test).
export function cpAlphaFeQuantity(T: number, P: FeCpParams = DEFAULT_PARAMS, anharmonic = false): Quantity<'J/mol/K'> {
  return quantity(cpAlphaFe(T, P, anharmonic), 'J/mol/K', {
    provenance: 'literature',
    sources: anharmonic ? ['S-DESAI-1986', 'S-CRC'] : ['S-DESAI-1986'],
    validity: { T: [5, 1040] },
  });
}
