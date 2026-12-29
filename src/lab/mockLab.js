// Stand-ins for the thermo worker, the charge and the recipe list. Used only when the lab is opened with ?mock=1,
// so the page can be run before src/thermo and src/lab/charge.js exist.
// This is a crude mixing rule written to exercise the page. It is NOT CALPHAD, not a quench model, and not data.
import { elementRecord } from './labCharts.js';

const CP = 27;            // J/(mol K), flat heat capacity
const LATENT = 12000;     // J/mol, melting heat spread over the melting range
const T_ROOM = 298.15;
const T1_DEFAULT = 3300;
const ramp = (T, a, b) => (T <= a ? 0 : T >= b ? 1 : (T - a) / (b - a));

function structureOf(sym) {
  const s = elementRecord(sym).rtStructure || '';
  if (/bcc/.test(s)) return 'BCC_A2';
  if (/hcp/.test(s)) return 'HCP_A3';
  return 'FCC_A1';
}

// Mole-fraction mixture description used by mockPath.
function mixOf(n) {
  const syms = Object.keys(n).filter((s) => n[s] > 0);
  const tot = syms.reduce((a, s) => a + n[s], 0);
  const x = {};
  for (const s of syms) x[s] = n[s] / tot;
  const maxX = Math.max(...Object.values(x));
  const meanTm = syms.reduce((a, s) => a + x[s] * elementRecord(s).Tm_K, 0);
  const Tl = Math.max(380, meanTm - (syms.length > 1 ? 200 * (1 - maxX) : 0));
  const Ts = Math.max(300, Tl - 60 - 150 * (1 - maxX));
  const twoLiquid = (x.FE ?? 0) > 0.05 && (x.PB ?? 0) > 0.05;
  const weights = {};
  for (const s of syms) if (s !== 'C') weights[structureOf(s)] = (weights[structureOf(s)] ?? 0) + x[s];
  const dominant = Object.entries(weights).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'FCC_A1';
  const solidName = (TK) => (dominant === 'BCC_A2' ? (TK >= 1185 && (x.FE ?? 0) > 0.5 ? 'FCC_A1' : 'BCC_A2') : dominant);
  return { x, Tl, Ts, twoLiquid, solidName };
}

const wtOf = (x) => {
  const m = {};
  let sum = 0;
  for (const s of Object.keys(x)) { m[s] = x[s] * elementRecord(s).mass_u; sum += m[s]; }
  for (const s of Object.keys(m)) m[s] /= sum;
  return m;
};

// Phase list at one temperature (K) for a mixture.
function phasesAt(m, TK, lf) {
  const out = [];
  if (lf < 1) out.push({ name: m.solidName(TK), label: 'solid solution (mock)', frac: 1 - lf, x: m.x, w: wtOf(m.x) });
  if (lf > 0 && m.twoLiquid) {
    const x1 = { ...m.x, PB: Math.min(1, (m.x.PB ?? 0) * 2.2) };
    const sum1 = Object.values(x1).reduce((a, b) => a + b, 0);
    for (const s of Object.keys(x1)) x1[s] /= sum1;
    out.push({ name: 'LIQUID', label: 'liquid, lead-rich (denser)', frac: lf * 0.4, x: x1, w: wtOf(x1) });
    out.push({ name: 'LIQUID', label: 'liquid, iron-rich', frac: lf * 0.6, x: m.x, w: wtOf(m.x) });
  } else if (lf > 0) {
    out.push({ name: 'LIQUID', label: 'liquid', frac: lf, x: m.x, w: wtOf(m.x) });
  }
  return out;
}

// Path in the contract's shape: T (K), H (J for the charge), phases per T, liquidus and solidus (K).
export function mockPath(n, T1 = T1_DEFAULT) {
  const m = mixOf(n);
  const ntot = Object.values(n).reduce((a, b) => a + b, 0);
  const T = [], H = [], phases = [];
  for (let TK = T_ROOM; TK <= T1 + 1e-6; TK += 20) {
    const lf = ramp(TK, m.Ts, m.Tl);
    T.push(TK);
    H.push(ntot * (CP * (TK - T_ROOM) + LATENT * lf));
    phases.push(phasesAt(m, TK, lf));
  }
  return { T, H, phases, liquidus: m.Tl, solidus: m.Ts };
}

export function createMockPathProvider({ delayMs = 150 } = {}) {
  return {
    request(n, T1) {
      return new Promise((resolve) => setTimeout(() => resolve(mockPath(n, T1)), delayMs));
    },
    async ensureElement() { /* nothing to fetch */ },
  };
}

// Charge with the contract's shape. Enthalpy is conserved: a pour adds its own enthalpy at its own temperature.
export function createMockCharge() {
  let grams = {};
  let H = 0, t = 0, path = null, frozen = null;
  const log = [];
  const massOf = (s) => elementRecord(s).mass_u;
  const tm = (s) => elementRecord(s).Tm_K;
  const Hmol = (s, TK) => CP * (TK - T_ROOM) + LATENT * ramp(TK, tm(s) - 20, tm(s) + 20);
  const molTotal = () => Object.entries(grams).reduce((a, [s, g]) => a + (g > 0 ? g / massOf(s) : 0), 0);

  function T() {
    if (!path) return T_ROOM + Math.max(0, H) / Math.max(1e-9, molTotal() * CP);
    const { T: Ts, H: Hs } = path;
    if (H <= Hs[0]) return Ts[0];
    if (H >= Hs[Hs.length - 1]) return Ts[Ts.length - 1];
    let lo = 0, hi = Hs.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (Hs[mid] <= H) lo = mid; else hi = mid; }
    return Ts[lo] + ((H - Hs[lo]) / (Hs[hi] - Hs[lo])) * (Ts[hi] - Ts[lo]);
  }

  function state() {
    const TK = T();
    const list = path ? (path.phases[Math.min(path.phases.length - 1, Math.round((TK - T_ROOM) / 20))] ?? []) : [];
    const liquidFrac = list.filter((p) => p.name === 'LIQUID').reduce((a, p) => a + p.frac, 0);
    const total = Object.values(grams).reduce((a, g) => a + g, 0) || 1;
    const wt = Object.fromEntries(Object.entries(grams).filter(([, g]) => g > 0).map(([s, g]) => [s, (100 * g) / total]));
    return { T: TK, liquidFrac, phases: list, composition: { wt, at: {} }, frozen, pending: false, t, grams: { ...grams } };
  }

  return {
    get grams() { return { ...grams }; },
    get H() { return H; },
    get t() { return t; },
    get log() { return log; },
    pour(el, g, { TK = T_ROOM } = {}) {
      const TKuse = g < 0 ? T() : TK;
      H += (g / massOf(el)) * Hmol(el, TKuse);
      grams = { ...grams, [el]: Math.max(0, (grams[el] ?? 0) + g) };
      if (!molTotal()) { path = null; H = 0; }
      log.push({ t, text: `${g < 0 ? 'removed' : 'poured'} ${Math.abs(g)} g ${el[0] + el.slice(1).toLowerCase()}` });
      return this;
    },
    setPath(p) { path = p; },
    setGrams(el, g) {
      const TKnow = T();
      this.pour(el, g - (grams[el] ?? 0), { TK: TKnow });
      if (g <= 0) grams = Object.fromEntries(Object.entries(grams).filter(([s]) => s !== el));
      return true;
    },
    step(dt, { powerW = 0 } = {}) {
      if (frozen || molTotal() <= 0) return;
      const loss = 0.5 * (T() - T_ROOM);   // W, mock loss: small enough that the electrode can melt the charge
      H += (0.35 * powerW - loss) * dt;
      t += dt;
    },
    T,
    state,
    describe() {
      const parts = Object.entries(grams).filter(([, g]) => g > 0).map(([s, g]) => `${Math.round(g)} g ${s[0] + s.slice(1).toLowerCase()}`);
      return parts.length ? `In the crucible: ${parts.join(', ')}.` : 'The crucible is empty.';
    },
    quench({ bath = 'water', diameter_mm: diameterMm = 25 } = {}) {
      const TC0 = T() - 273.15;
      const Tbath = bath.startsWith('air') ? 20 : 25;
      const tau = { airStill: 150, airFan: 60, oil: 12, oilFast: 6, water: 4, brine: 2 }[bath] ?? 4;
      const dScale = diameterMm / 25;
      const at = (tauS, tt) => Tbath + (TC0 - Tbath) * Math.exp(-tt / tauS);
      const ts = [], surface = [], mid = [], center = [];
      for (let tt = 0; tt <= 120 + 1e-9; tt += 0.5) {
        ts.push(tt);
        surface.push(at(tau * dScale * 0.5, tt));
        mid.push(at(tau * dScale * 1.4, tt));
        center.push(at(tau * dScale * 2, tt));
      }
      const mart = (f) => (bath === 'water' || bath === 'brine' ? f : f * 0.3);
      frozen = {
        bathKey: bath, bathLabel: bath, diameter_mm: diameterMm, T0K: TC0 + 273.15, t: ts, surface, mid, center,
        positions: [
          { name: 'surface', r: diameterMm / 2, products: [{ label: 'martensite', frac: mart(0.9) }], martensite: mart(0.9) },
          { name: 'mid', r: diameterMm / 4, products: [{ label: 'martensite', frac: mart(0.6) }], martensite: mart(0.6) },
          { name: 'center', r: 0, products: [{ label: 'martensite', frac: mart(0.4) }, { label: 'ferrite and pearlite (mock)', frac: 0.6 }], martensite: mart(0.4) },
        ],
        warnings: ['Mock quench: the curves and products are placeholders, not a model result.'],
        hardnessNote: 'Mock: hardness is not computed.',
      };
      log.push({ t, text: `quenched in ${bath}, ${diameterMm} mm bar from ${Math.round(TC0)} C (mock)` });
      return frozen;
    },
    reset() {
      grams = {}; H = 0; t = 0; path = null; frozen = null; log.length = 0;
    },
  };
}

// Recipes in the shape the page reads: name plus weight percent by element.
export const MOCK_RECIPES = [
  { id: 'brass', name: 'Brass 70/30 (Cu-Zn)', wt: { CU: 70, ZN: 30 } },
  { id: 'bronze', name: 'Tin bronze 88/12', wt: { CU: 88, SN: 12 } },
  { id: 'solder', name: 'Solder 60/40 (Sn-Pb)', wt: { SN: 60, PB: 40 } },
  { id: 'steel08', name: 'Plain carbon steel 0.8 C', wt: { FE: 99.2, C: 0.8 } },
  { id: 'ss304', name: 'Stainless 304 (18 Cr, 8 Ni)', wt: { FE: 70.62, CR: 18, NI: 8, MN: 2, SI: 1, C: 0.08 } },
  { id: 'toolsteel', name: 'Tool steel (W, Cr, V, Mo)', wt: { FE: 82, W: 6, CR: 4, V: 2, MO: 5, C: 1 } },
  { id: 'al6061', name: 'Aluminium alloy 6061 (approx.)', wt: { AL: 98.4, MG: 1, SI: 0.6, CU: 0.3, CR: 0.2, MN: 0.5 } },
];

// Pair assessments in the shape of thermo.json's "pairs" and "sources".
export const MOCK_PAIRS = {
  sources: [{ id: 'mc_fe', title: 'Mock assessment (Fe-C)' }, { id: 'mc_al', title: 'Mock assessment (Cu-Zn)' }],
  pairs: { 'FE-C': 'mc_fe', 'CU-ZN': 'mc_al', 'FE-PB': 'estimated', 'CU-SN': 'estimated', 'PB-SN': 'estimated' },
};
