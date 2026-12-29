// Tempering of a quenched iron-base charge (docs/ONE_LAB.md). Pure: no DOM, no thermodynamics of its own.
//
// Three overlapping isokinetic JMAK reactions, each with an Arrhenius rate (path-independent: the state is beta_i alone):
//   beta_i += k0_i exp(-E_i / (R T)) dt ,   f_i = 1 - exp(-beta_i)        (JMAK exponent n = 1)
//   1. carbon leaves martensite as fine (transition) carbide     (peak ~135 C at 10 K/min, E 111 kJ/mol)
//   2. retained austenite -> bainitic ferrite + carbide           (peak ~285 C, E 132 kJ/mol)
//   3. transition carbide -> cementite; the ferrite recovers       (peak ~340 C, E 203 kJ/mol)
// Activation energies are RECALLED from Cheng, Brakman, Korevaar, Mittemeijer, Metall. Trans. A 19 (1988) 2415 (1.1 wt% C
// steel); the source was not checked. The peak temperatures are mid-points of the recalled ranges. k0 comes from the
// Kissinger relation E*Phi/(R Tp^2) = k0 exp(-E/(R Tp)); with n = 1 the relation is exact for these kinetics.
// Stage 4 (cementite coarsening above ~500 C) is not a reaction here: it enters only through the hardness law.
//
// Hardness needs a single measure of the tempering history: the Hollomon-Jaffe parameter P = T(K) (20 + log10 t_h) / 1000,
// accumulated stepwise: at each step the time t_eq at the current T that gives the P reached so far is found, dt is added,
// and P is recomputed at the current T. This is exact for a constant temperature and the usual stepwise rule otherwise.
//
// Products are mass fractions of the charge (the quench fractions are normalised to 1 and read as mass fractions).
// Carbon balance: carbon leaving the martensite (c0 f1 fM) and the retained austenite (c0 f2 fA) precipitates as carbide
// with the carbon content of cementite (6.67 wt%). The martensite-derived matrix is reduced by its carbide, the
// retained austenite that has not transformed stays, the transformed part becomes bainitic ferrite net of its carbide.
// The bulk of the list (pearlite, ferrite, bainite, other phases) is unchanged, and the total stays exactly the same.

export const R_GAS = 8.314462618;     // J/(mol K)
export const PHI_K_PER_S = 10 / 60;   // heating rate that defines the peak temperatures
const CEM_C = 0.0667;                 // carbon mass fraction of cementite
export const TEMPER_STAGE_LIMIT = 0.1; // a stage counts as begun above this fraction

export const STAGES = [
  { id: 1, E: 111000, TpC: 135 },
  { id: 2, E: 132000, TpC: 285 },
  { id: 3, E: 203000, TpC: 340 },
].map((s) => {
  const Tp = s.TpC + 273.15;
  return { ...s, Tp, k0: (s.E * PHI_K_PER_S * Math.exp(s.E / (R_GAS * Tp))) / (R_GAS * Tp * Tp) };
});

const isMartensite = (p) => /martens/i.test(p.label ?? '') || p.name === 'MARTENSITE';
const isRetained = (p) => /retained/i.test(p.label ?? '') || p.name === 'FCC_RETAINED';

// Stage text for the state (the log lines carry the temperatures).
export function stageLabel(f1, f2, f3) {
  if (f3 > TEMPER_STAGE_LIMIT) return 'cementite forming: the martensite softens';
  if (f2 > TEMPER_STAGE_LIMIT) return 'retained austenite decomposing';
  if (f1 > TEMPER_STAGE_LIMIT) return 'carbon leaving the martensite';
  return 'as quenched';
}

// One Hollomon-Jaffe step: P reached so far (P0) at TK, then dtS more seconds at TK. P in K, log in hours.
export function hollomonAdvance(P0, TK, dtS) {
  const logTeq = (1000 * P0) / TK - 20;          // log10 of the equivalent time at TK that gives P0
  const tHours = 10 ** logTeq + dtS / 3600;
  return (TK * (20 + Math.log10(tHours))) / 1000;
}

// products: the quenched product list ({name, label, frac, x, w}); w: austenite composition, wt% (C, Mn, Si, Cr, Ni, Mo, V).
export function createTemper({ products = [], w = {} } = {}) {
  const src = products.map((p) => ({ ...p }));
  const mart = src.filter(isMartensite), ret = src.filter(isRetained);
  const others = src.filter((p) => !isMartensite(p) && !isRetained(p));
  const fM = mart.reduce((a, p) => a + (p.frac ?? 0), 0);
  const fA = ret.reduce((a, p) => a + (p.frac ?? 0), 0);
  const c0 = (w.C ?? 0) / 100;
  const beta = STAGES.map(() => 0);
  let P = 0;               // Hollomon-Jaffe parameter reached (K, hours with log10)
  let TK = null;           // last temperature seen
  let elapsed = 0;

  function step(dt, TKnow) {
    if (!(dt > 0)) return;
    if (!(TKnow > 0)) throw new Error('temper step needs a temperature in K');
    STAGES.forEach((s, i) => { beta[i] += s.k0 * Math.exp(-s.E / (R_GAS * TKnow)) * dt; });
    P = hollomonAdvance(P, TKnow, dt);
    TK = TKnow;
    elapsed += dt;
  }

  // f1, f2, f3: JMAK fractions of the three reactions
  function fractions() { return beta.map((b) => -Math.expm1(-b)); }

  function phases() {
    const [f1, f2, f3] = fractions();
    const cM = (c0 * fM * f1) / CEM_C;        // carbide from the martensite (mass fraction of the charge)
    const cA = (c0 * fA * f2) / CEM_C;        // carbide from the retained austenite
    const carbide = cM + cA;
    const TM = fM - cM;
    const RA = fA * (1 - f2);
    const bainiticFerrite = fA * f2 - cA;
    const label = f3 > TEMPER_STAGE_LIMIT ? 'tempered martensite (ferrite + fine carbide)'
      : f1 > TEMPER_STAGE_LIMIT ? 'lightly tempered martensite' : 'martensite';
    const mRef = mart[0] ?? {}, aRef = ret[0] ?? {};
    const out = others.map((p) => ({ ...p }));
    const add = (name, lab, frac, ref) => { if (frac > 1e-12) out.push({ name, label: lab, frac, x: ref.x, w: ref.w }); };
    add('MARTENSITE', label, TM, mRef);
    add('FCC_RETAINED', 'retained austenite', RA, aRef);
    add('BCC_FERRITE', 'bainitic ferrite', Math.max(0, bainiticFerrite), aRef);
    add('TRANSITION_CARBIDE', 'fine carbide', carbide * (1 - f3), mRef);
    add('FE3C', 'cementite', carbide * f3, mRef);
    return out;
  }

  function state() {
    const [f1, f2, f3] = fractions();
    return {
      f1, f2, f3, fraction: f1, stage: stageLabel(f1, f2, f3),
      TK, elapsed, P, hasMartensite: fM > 0, hasAustenite: fA > 0,
      phases: phases(),
    };
  }

  return { step, state, fractions, phases, get P() { return P; } };
}
