// Solid enthalpy of alpha-Fe from the physics heat-capacity model (feCp.ts).
// H(T) = integral from 298.15 K to T of Cp dT, in kJ/kg (zero at 298.15 K).
// Tabulated once on a 1 K grid with the trapezoidal rule; inverted by bisection.
// Validity: the Cp model is held out-tested only from 300 to 900 K (see tests);
// use above 900 K is extrapolated and is flagged by the caller.
import { cpAlphaFe } from './feCp.js';

const T0 = 298.15;
const T_MAX = 1820;          // covers pure Fe melting (1811 K)
const M_FE = 55.845;         // g/mol

let table: { T: Float64Array; H: Float64Array } | null = null;

function build(): { T: Float64Array; H: Float64Array } {
  const n = Math.ceil(T_MAX - T0) + 1;
  const T = new Float64Array(n), H = new Float64Array(n);
  T[0] = T0; H[0] = 0;
  for (let i = 1; i < n; i++) {
    T[i] = T0 + i;
    const cpA = cpAlphaFe(T[i - 1]!), cpB = cpAlphaFe(T[i]!);
    // J/mol accumulated; convert to kJ/kg below
    H[i] = H[i - 1]! + 0.5 * (cpA + cpB) * 1.0;
  }
  for (let i = 0; i < n; i++) H[i] = H[i]! / M_FE; // J/mol -> kJ/kg (1 J/mol = 1e-3 kJ/mol; /0.055845 kg/mol -> 1/M_FE kJ/kg)
  return { T, H };
}

function getTable() { return table ??= build(); }

// Solid enthalpy (kJ/kg) at temperature TC (Celsius), relative to 25 C.
export function solidEnthalpyKJkg(TC: number): number {
  const TK = TC + 273.15;
  const { T, H } = getTable();
  if (TK <= T0) return 0;
  const i = Math.min(T.length - 2, Math.floor(TK - T0));
  const f = (TK - T[i]!) / (T[i + 1]! - T[i]!);
  return H[i]! + f * (H[i + 1]! - H[i]!);
}

// Inverse: temperature (Celsius) for solid enthalpy H (kJ/kg).
export function solidTemperatureC(H: number): number {
  const { T, H: HT } = getTable();
  if (H <= 0) return T0 - 273.15;
  let lo = 0, hi = T.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (HT[mid]! <= H) lo = mid; else hi = mid;
  }
  const f = (H - HT[lo]!) / (HT[hi]! - HT[lo]!);
  return T[lo]! + f * (T[hi]! - T[lo]!) - 273.15;
}
