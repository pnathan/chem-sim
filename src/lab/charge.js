// One crucible, one charge (docs/ONE_LAB.md, section 5). Pure state: no DOM, no thermodynamics of its own.
//
// The charge keeps grams per element (upper-case symbols) and its total enthalpy H (J, on the same reference as the path).
// The thermodynamics come from the equilibrium path for the CURRENT composition (setPath). T follows from H on that path.
// A pour adds its own enthalpy at its own temperature, so cold metal chills a melt. Until the path for the new composition
// arrives, the charge is `pending`: stepping is paused and T() returns the last temperature.
//
// Energy sign: step() takes electrical power powerW; COUPLING of it reaches the charge (as in src/model/eutecticBench.js),
// and radiation to the walls leaves it.

import { massOf, elementInfo, PathCurve, liquidOf, runQuench, LIQUID, isLiquidName, richestOf, phaseKeys } from './quenchCharge.js';
import { QUENCHANTS } from '../model/quench.js';

// Area of each zone of a round bar (annuli r in [3R/4, R], [R/4, 3R/4], [0, R/4]), as fractions of the section.
const ZONE_AREA = { surface: 0.4375, mid: 0.5, center: 0.0625 };
const STEEL_RESTORE_MAX_K = 773;

// Product name for the colour and the atoms view. Only iron-rich fcc is austenite (x.FE > 0.5, or Fe > 50 wt%);
// other fcc or bcc keep their lattice name (FCC_A1, BCC_A2) so the atoms view draws the right lattice, and their own label.
const PATH_PHASE_NAME = { CEMENTITE: 'FE3C', GRAPHITE: 'GRAPHITE', HCP_A3: 'HCP_A3' };
// Same composition (mole amounts) for two paths: the later one refines the earlier, it does not move the temperature.
function sameComposition(a, b) {
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[k] ?? 0, y = b[k] ?? 0;
    if (Math.abs(x - y) > 1e-9 * Math.max(Math.abs(x), Math.abs(y))) return false;
  }
  return true;
}

function productName(q) {
  const label = String(q.label ?? q.name ?? '');
  const l = label.toLowerCase();
  if (/martens/.test(l)) return 'MARTENSITE';
  if (/pearl/.test(l)) return 'PEARLITE';
  if (/bainit/.test(l)) return 'BAINITE';
  if (q.name === 'FCC_A1' || q.name === 'BCC_A2') {
    const ironRich = (q.x?.FE ?? 0) > 0.5 || (q.w?.FE ?? 0) > 50;
    if (q.name === 'FCC_A1') return ironRich ? 'FCC_RETAINED' : 'FCC_A1';
    return ironRich ? 'BCC_FERRITE' : 'BCC_A2';
  }
  if (q.name && PATH_PHASE_NAME[q.name]) return PATH_PHASE_NAME[q.name];
  if (/retained austenite|austenit/.test(l)) return 'FCC_RETAINED';
  if (/ferrit/.test(l)) return 'BCC_FERRITE';
  if (/cementit/.test(l)) return 'FE3C';
  if (/graphite/.test(l)) return 'GRAPHITE';
  return label.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
}

// Products of one radial zone of a quench result, as phases of the parent composition (fractions sum to 1 in the zone).
function zoneProducts(pos, parent) {
  const list = pos?.products ?? [];
  const sum = list.reduce((a, q) => a + (q.frac ?? 0), 0);
  const out = new Map();
  for (const q of list) {
    const f = sum > 0 ? (q.frac ?? 0) / sum : 0;
    if (f <= 0) continue;
    const name = productName(q);
    const key = `${name}|${q.label ?? q.name}`;
    const cur = out.get(key) ?? { name, label: q.label ?? q.name, frac: 0, x: q.x ?? parent.x, w: q.w ?? parent.w };
    cur.frac += f;
    out.set(key, cur);
  }
  return [...out.values()];
}

export const COUPLING = 0.6;
export const EMISSIVITY = 0.3;
export const T_WALL_K = 298.15;
export const T_AMBIENT_K = 298.15;
const SIGMA = 5.670374419e-8;
const MAX_SUBSTEP_DT_K = 5;
const MAX_HISTORY = 2000;

const C_OF = (K) => Math.round(K - 273.15);
const symLabel = (EL) => EL[0] + EL.slice(1).toLowerCase();

export function createCharge({ elementEnthalpy } = {}) {
  let grams = {};
  let H = 0;                 // J, total charge
  let path = null, curve = null;
  let pending = false;
  let wantT = null;          // K: temperature to keep after a removal, until the new path arrives
  let addH = 0;              // J: enthalpy poured while wantT is set, added on top when the path arrives
  let Tlast = T_AMBIENT_K;
  let t = 0;
  let log = [];
  let history = [];
  let frozen = null;
  let seen = null;           // Map name -> label of the phases at the last observation (null: no observation yet)
  let prevLf = 0;
  let firstLiquidDone = false, fullLiquidDone = false;
  let refOffset = 0;         // J: the path's mixing term at 298.15 K, already included in H
  let pendingPours = [];     // pour descriptions waiting for the path; they become one log line with the new state

  const totalG = () => Object.values(grams).reduce((a, b) => a + b, 0);
  const molsOf = (g) => Object.fromEntries(Object.entries(g).filter(([, v]) => v > 0).map(([el, v]) => [el, v / massOf(el)]));
  const massKg = () => totalG() / 1000;

  function matches(p) {
    const want = molsOf(grams), have = p.n ?? {};
    for (const k of new Set([...Object.keys(want), ...Object.keys(have)])) {
      const a = want[k] ?? 0, b = have[k] ?? 0;
      if (Math.abs(a - b) > 1e-9 * Math.max(Math.abs(a), Math.abs(b))) return false;
    }
    return true;
  }

  function T() {
    if (pending || !curve) return Tlast;
    return curve.tAtH(H / curve.massKg);
  }

  // liquid fraction at the current T (on the last known path while pending)
  function liquidNow() { return curve ? curve.liquidFracAt(T()) : 0; }

  function record() {
    const lf = liquidNow();
    history.push({ t, T: T(), liquid: lf });
    if (history.length > MAX_HISTORY) history = history.filter((_, i) => i % 2 === 0 || i === history.length - 1);
  }

  function say(text) { log.push({ t, text }); }

  // Phase events are logged only for an equilibrium state: none while a quenched structure is in force.
  function quietNow() { return !!frozen; }

  // Phase changes and liquid milestones, judged at the current temperature.
  // silent: the path was refined for the same composition (no temperature change): record the baseline, log nothing.
  function observe(silent = false) {
    const TK = T();
    const TC = C_OF(TK);
    const ph = curve ? curve.phasesAt(TK) : [];
    const lf = liquidOf(ph);
    const present = new Map();
    const keys = phaseKeys(ph), named = displayPhases(ph);
    ph.forEach((p, i) => { if (p.frac > 1e-6 && !isLiquidName(p.name)) present.set(keys[i], named[i].display); });
    if (silent) { seen = present; prevLf = lf; return; }
    const quiet = quietNow() || !!pendingPours.length;
    if (seen && !quiet) {
      for (const [name, label] of present) if (!seen.has(name)) say(`${label} appears at ${TC} C`);
      for (const [name, label] of seen) if (!present.has(name)) say(`${label} disappears at ${TC} C`);
    }
    seen = present;
    if (quiet) { prevLf = lf; return; }
    if (prevLf <= 1e-6 && lf > 1e-6) say(firstLiquidDone ? `liquid appears at ${TC} C` : `first liquid at ${TC} C`), firstLiquidDone = true;
    if (prevLf < 1 - 1e-6 && lf >= 1 - 1e-6) say(fullLiquidDone ? `fully liquid again at ${TC} C` : `fully liquid at ${TC} C`), fullLiquidDone = true;
    if (prevLf > 1e-6 && lf <= 1e-6) say(`fully solid at ${TC} C`);
    prevLf = lf;
  }

  function setPath(p) {
    if (!p || !matches(p)) throw new Error('path composition does not match the charge');
    path = p;
    const refinement = !!curve && sameComposition(curve.n, p.n);
    curve = new PathCurve(p);
    // The path's enthalpy at 298.15 K is the mixing term of the composition (the element references are zero there).
    // Pours add element enthalpies; the mixing term changes with the composition, so H moves by its change.
    const ref = curve.hAt(T_AMBIENT_K) * curve.massKg;
    if (wantT === null) H += ref - refOffset;
    refOffset = ref;
    if (wantT !== null) {
      H = curve.hAt(wantT) * curve.massKg + addH;   // keep the temperature through a removal
      wantT = null;
      addH = 0;
    }
    pending = false;
    Tlast = curve.tAtH(H / curve.massKg);
    observe(refinement);
    if (pendingPours.length) {
      const TC = C_OF(curve.tAtH(H / curve.massKg));
      const now = displayPhases(curve.phasesAt(curve.tAtH(H / curve.massKg))).filter((q) => q.frac >= 0.005 && !isLiquidName(q.name))
        .map((q) => q.display);
      const liq = liquidOf(curve.phasesAt(curve.tAtH(H / curve.massKg)));
      const state = liq > 0.995 ? 'liquid' : liq < 0.005 ? (now.join(', ') || 'solid') : `${Math.round(liq * 100)} % liquid`;
      say(`${pendingPours.join('; ')}: now ${TC} C, ${state}`);
      pendingPours = [];
    }
    record();
    return true;
  }

  // The quenched structure belongs to one composition and one thermal history: any change of composition ends it.
  function dropFrozen(reason) {
    if (!frozen) return;
    frozen = null;
    seen = null;           // the next equilibrium state starts a fresh comparison: no burst of phase events
    say(`the quenched structure has gone: ${reason}`);
  }

  function pour(el, g, { TK = T_AMBIENT_K, liquid = false } = {}) {
    if (!(g > 0)) throw new Error('pour needs a positive mass in grams');
    dropFrozen('new metal went into the crucible');
    pendingPours.push(`poured ${g} g ${symLabel(el)}`);
    massOf(el);
    if (typeof elementEnthalpy !== 'function') throw new Error('pour needs elementEnthalpy (createCharge({ elementEnthalpy }))');
    const h = elementEnthalpy(el, TK, { liquid });      // J/g, same reference as the path
    const dE = g * h;
    Tlast = T();
    grams = { ...grams, [el]: (grams[el] ?? 0) + g };
    if (wantT !== null) addH += dE; else H += dE;
    pending = true;
    return true;
  }

  function setGrams(el, g) {
    if (!(g >= 0)) throw new Error('grams must be zero or positive');
    const cur = grams[el] ?? 0;
    if (g !== cur) dropFrozen('the charge was changed');
    if (g < cur) pendingPours.push(`removed ${(cur - g).toFixed(1)} g ${symLabel(el)}`);
    if (g > cur) return pour(el, g - cur, { TK: T() });
    if (g === cur) return true;
    const lf = liquidNow();
    if (lf > 1e-9 && lf < 1 - 1e-9) throw new Error('cannot remove metal from a partly liquid charge');
    Tlast = T();
    if (wantT === null) wantT = Tlast;
    grams = { ...grams };
    if (g === 0) delete grams[el]; else grams[el] = g;
    pending = true;
    return true;
  }

  function remove(el) { return setGrams(el, 0); }

  function step(dt, { powerW = 0 } = {}) {
    if (pending || !curve || !(dt > 0)) return;
    const mKg = massKg();
    if (!(mKg > 0)) return;
    const area = 0.01 * (mKg / 0.5) ** (2 / 3);
    let remaining = dt, guard = 0;
    while (remaining > 1e-12 && guard++ < 1e6) {
      const TK = curve.tAtH(H / curve.massKg);
      const rate = COUPLING * powerW - EMISSIVITY * SIGMA * area * (TK ** 4 - T_WALL_K ** 4);   // W
      const dTdHtot = curve.dTdH(H / curve.massKg) / curve.massKg;                          // K per J
      let sub = remaining;
      const dTdt = Math.abs(rate) * dTdHtot;
      if (dTdt > 0) sub = Math.min(sub, MAX_SUBSTEP_DT_K / dTdt);
      H += rate * sub;
      const Hmin = curve.hAt(T_WALL_K) * curve.massKg;   // never below 25 C
      if (H < Hmin) H = Hmin;
      t += sub;
      remaining -= sub;
      if (frozen && curve.tAtH(H / curve.massKg) >= frozen.threshold) {
        dropFrozen(`reheated above ${C_OF(frozen.threshold)} C`);
      }
      observe();
      record();
    }
  }

  // Quench: the charge goes to the bath temperature and keeps the products of the quench as its structure (state().phases).
  // The structure is kept while T stays below the threshold: 0.5 x solidus, and 773 K for steel if that is lower.
  // Tempering or any other kinetics on reheating is not modelled: above the threshold the equilibrium path takes over.
  function quench({ diameter_mm = 10, bath = 'water' } = {}) {
    if (pending || !curve) throw new Error('nothing to quench yet: wait for the equilibrium path');
    const T0 = T();
    const res = runQuench({ path, grams: { ...grams }, T0K: T0, diameter_mm, bath });
    const solid = curve.phasesAt(T0).filter((p) => !isLiquidName(p.name) && p.frac > 1e-9).sort((a, b) => b.frac - a.frac)[0];
    const parent = solid ?? curve.phasesAt(T0)[0] ?? { x: {}, w: {} };
    const zones = {};
    for (const pos of res.positions ?? []) zones[pos.name] = zoneProducts(pos, parent);
    const areaPhases = new Map();
    for (const [zone, list] of Object.entries(zones)) {
      const a = ZONE_AREA[zone] ?? 0;
      for (const q of list) {
        const key = `${q.name}|${q.label}|${richestOf(q)}`;
        const cur = areaPhases.get(key) ?? { name: q.name, label: q.label, frac: 0, x: q.x, w: q.w };
        cur.frac += a * q.frac;
        areaPhases.set(key, cur);
      }
    }
    const phases = [...areaPhases.values()].filter((q) => q.frac > 1e-9);
    const tot = phases.reduce((a, q) => a + q.frac, 0) || 1;
    for (const q of phases) q.frac /= tot;
    const TmedC = QUENCHANTS[bath]?.TmediumC ?? 20;
    const bathK = Math.max(curve.Tmin, TmedC + 273.15);
    const steel = res.regime === 'austenite';
    const threshold = steel ? Math.min(0.5 * curve.solidusK, STEEL_RESTORE_MAX_K) : 0.5 * curve.solidusK;
    H = curve.hAt(bathK) * curve.massKg;
    Tlast = bathK; wantT = null; addH = 0; pending = false;
    frozen = { ...res, bathK, threshold, zones, phases };
    say(`quenched in ${res.bathLabel}: ${diameter_mm} mm bar from ${C_OF(T0)} C, now ${C_OF(bathK)} C; the structure is kept below ${C_OF(threshold)} C (tempering not modelled)`);
    record();
    return frozen;
  }

  function composition() {
    const total = totalG();
    const wt = {}, at = {};
    let nTot = 0;
    for (const [el, g] of Object.entries(grams)) nTot += g / massOf(el);
    for (const [el, g] of Object.entries(grams)) {
      wt[el] = total > 0 ? (100 * g) / total : 0;
      at[el] = nTot > 0 ? (100 * g / massOf(el)) / nTot : 0;
    }
    return { wt, at };
  }

  function state() {
    const TK = T();
    const lf = liquidNow();
    const phases = displayPhases(frozen ? frozen.phases.map((q) => ({ ...q }))
      : curve ? curve.phasesAt(TK).filter((p) => p.frac > 1e-9).map((p) => ({ name: p.name, label: p.label, frac: p.frac, x: p.x, w: p.w }))
      : []);
    return { T: TK, liquidFrac: lf, phases, composition: composition(), frozen, pending, t, grams: { ...grams } };
  }

  function reset() {
    grams = {}; H = 0; refOffset = 0; path = null; curve = null; pending = false; wantT = null; addH = 0; Tlast = T_AMBIENT_K;
    t = 0; log = []; history = []; frozen = null; seen = null; prevLf = 0; firstLiquidDone = false; fullLiquidDone = false;
  }

  return {
    pour, setPath, step, T, state, quench, reset, setGrams, remove, composition,
    get grams() { return { ...grams }; },
    get H() { return H; },
    get t() { return t; },
    get pending() { return pending; },
    get log() { return log.slice(); },
    get history() { return history.slice(); },
  };
}

// Phase names as the page shows them. A phase is identified by its name and richest element (phaseKeys). Iron-based
// fcc and bcc are "austenite (fcc iron)" and "ferrite (bcc iron)" when alone, "iron-rich fcc (austenite)" when a second
// phase of the same structure is present; any other repeated structure is named by its richest element ("copper-rich fcc").
// A single phase of another kind keeps its label.
const PHASE_BASE = { FCC_A1: 'fcc', BCC_A2: 'bcc', HCP_A3: 'hcp', LIQUID: 'liquid' };
export function displayPhases(list) {
  const counts = {};
  for (const p of list) counts[p.name] = (counts[p.name] ?? 0) + 1;
  const keys = phaseKeys(list);
  return list.map((p, i) => {
    const rich = richestOf(p);
    const ironRich = rich === 'FE' && (p.name === 'FCC_A1' || p.name === 'BCC_A2');
    if (counts[p.name] < 2) {
      if (ironRich) return { ...p, key: keys[i], display: p.name === 'FCC_A1' ? 'austenite (fcc iron)' : 'ferrite (bcc iron)' };
      return { ...p, key: keys[i], display: p.label || p.name };
    }
    if (ironRich) return { ...p, key: keys[i], display: p.name === 'FCC_A1' ? 'iron-rich fcc (austenite)' : 'iron-rich bcc (ferrite)' };
    const richName = rich ? elementInfo(rich).name.toLowerCase() : 'mixed';
    const base = PHASE_BASE[p.name] ?? String(p.label || p.name).replace(/ solid solution$/, '');
    return { ...p, key: keys[i], display: `${richName}-rich ${base}` };
  });
}

// One plain sentence naming the class of alloy, from the composition (wt%) and the phases present.
export function describe(state) {
  const wt = state?.composition?.wt ?? {};
  const present = (state?.phases ?? []).filter((p) => p.frac > 1e-6);
  const els = Object.entries(wt).filter(([, v]) => v > 0.005).sort((a, b) => b[1] - a[1]);
  if (els.length === 0) return 'The crucible is empty.';
  const w = (el) => wt[el] ?? 0;
  const liquids = present.filter((p) => isLiquidName(p.name)).length;
  if (liquids >= 2) return 'Two immiscible liquids: the melt has separated into two layers that do not mix.';
  const sym = (el) => symLabel(el);
  if (els.length === 1) return `Pure ${sym(els[0][0])} (one element).`;
  const fallback = () => `${els.map(([el]) => sym(el)).join('-')} alloy.`;
  const others = (keep) => Object.keys(wt).filter((el) => !keep.includes(el) && w(el) > 5).length === 0;
  const fe = w('FE'), cu = w('CU'), al = w('AL'), ni = w('NI'), sn = w('SN'), pb = w('PB'), zn = w('ZN'), c = w('C');
  const extras = els.filter(([el, v]) => el !== 'FE' && el !== 'C' && v >= 1);
  if (fe >= 50 && c >= 0.02 && c <= 2.1 && extras.length) {
    const name = (el) => elementInfo(el).name.toLowerCase();
    return `steel, ${c.toFixed(2)} wt% C, with ${extras.map(([el, v]) => `${v.toFixed(1)} wt% ${name(el)}`).join(' and ')}.`;
  }
  if (fe >= 50 && others(['FE', 'C', 'MN', 'SI', 'CR', 'NI', 'MO', 'V', 'W'])) {
    if (c > 2.1) return `Fe-base cast iron with ${c.toFixed(2)} wt% C.`;
    if (c >= 0.02) return w('CR') >= 10.5 ? `Fe-base stainless steel with ${c.toFixed(2)} wt% C and ${w('CR').toFixed(1)} wt% Cr.` : `Fe-base steel with ${c.toFixed(2)} wt% C.`;
    return 'Fe-base, low-carbon iron.';
  }
  if (cu >= 50 && zn > 0.5 && sn < 0.5 && others(['CU', 'ZN'])) return `Cu-Zn brass with ${zn.toFixed(1)} wt% Zn.`;
  if (cu >= 50 && sn > 0.5 && others(['CU', 'SN', 'ZN', 'PB'])) return `Cu-Sn bronze with ${sn.toFixed(1)} wt% Sn.`;
  if (al >= 50) return 'Al-base alloy.';
  if (ni >= 50) return 'Ni-base alloy.';
  if (sn >= 50) {
    const partners = els.filter(([el]) => el !== 'SN' && w(el) > 0.5).map(([el]) => sym(el));
    if (partners.length) return `Tin-base solder (Sn-${partners.join('-')}).`;
    return 'Tin-base alloy.';
  }
  if (pb >= 50) return 'Lead-base alloy.';
  return fallback();
}
