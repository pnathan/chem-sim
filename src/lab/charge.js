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
import { createTemper, TEMPER_STAGE_LIMIT } from './temper.js';
import { styleOf, contextOf } from './phaseStyle.js';
import { vickers, coolingRateAt700, hrcFromHv } from './hardness.js';

// Area of each zone of a round bar (annuli r in [3R/4, R], [R/4, 3R/4], [0, R/4]), as fractions of the section.
const ZONE_AREA = { surface: 0.4375, mid: 0.5, center: 0.0625 };
const ZONES = ['surface', 'mid', 'center'];
// The tempering kinetics are integrated with the charge temperature changing by at most this much per sub-step.
const MAX_TEMPER_DT_K = 1;
const ALLOY_LIMIT_WT = 5;   // tempering kinetics and the hardness law are applied only up to this alloy total (wt%)
// Shown on the page: the furnace clock runs at 300x, so one hour of tempering at 200 C is 12 s of real time.
export const TEMPER_SPEED_NOTE = 'One hour at 200 C takes 12 s at 300x';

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

// The quench takes the austenite's composition where its kinetics start, which can be below the start temperature: any carbide
// that equilibrium formed on the way is then in no product. A quench is too fast for that, so the carbon stays in the iron:
// the products of the austenite share all the charge's carbon that the carried carbides and graphite do not hold.
const FROM_AUSTENITE = /^(PEARLITE|BAINITE|MARTENSITE|FCC_RETAINED|BCC_FERRITE)$/;
function balanceCarbon(list, cCharge) {
  const iron = list.filter((q) => FROM_AUSTENITE.test(q.name) && q.w);
  const mass = iron.reduce((a, q) => a + q.frac, 0);
  if (!(mass > 0) || !(cCharge > 0)) return list;
  const total = list.reduce((a, q) => a + q.frac, 0);
  const held = list.filter((q) => !iron.includes(q)).reduce((a, q) => a + q.frac * (q.w?.C ?? 0), 0);
  const c = Math.max(0, (cCharge * total - held) / mass);
  return list.map((q) => {
    if (!iron.includes(q)) return q;
    const w = { ...q.w, C: c, FE: Math.max(0, (q.w.FE ?? 0) + (q.w.C ?? 0) - c) };
    const mol = Object.fromEntries(Object.entries(w).map(([el, v]) => [el, v / massOf(el)]));
    const sum = Object.values(mol).reduce((a, b) => a + b, 0) || 1;
    return { ...q, w, x: Object.fromEntries(Object.entries(mol).map(([el, v]) => [el, v / sum])) };
  });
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

// K: the lowest path temperature at which iron-rich fcc (austenite) is present: austenite starts to form on heating (Ae1).
function austeniteStartK(curve) {
  for (let i = 0; i < curve.T.length; i++) {
    const ph = curve.phases[i] ?? [];
    if (ph.some((p) => p.name === 'FCC_A1' && p.frac > 1e-6 && ((p.x?.FE ?? 0) > 0.5 || (p.w?.FE ?? 0) > 50))) return curve.T[i];
  }
  return null;
}

// Austenite composition (wt%) carried by the martensite, retained-austenite or bainite products of a quench; null if none.
// The path gives mass FRACTIONS (w of the solver phases), so they are scaled to wt%.
function austeniteWt(list) {
  const p = (list ?? []).find((q) => q.w && Object.keys(q.w).length && /martens|retained|bainit/i.test(q.label ?? ''));
  return p ? Object.fromEntries(Object.entries(p.w).map(([el, v]) => [el, 100 * v])) : null;
}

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
  let aeKPath = null;        // K: temperature where austenite first appears on the path (austenite start on heating)
  let temperers = null;      // { phases, zones: {surface, mid, center} } tempering of the quenched structure (null: none)
  let tempLogged = { 1: false, 2: false, 3: false };
  let hvFloor = null;        // HV: the lowest hardness of the quenched structure so far (hardness never rises on tempering)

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
  // the path-wide naming context (two liquids anywhere on the path), the same one the page uses
  function pathCtx() { return contextOf(curve ? curve.phases : []); }

  // Phase changes and liquid milestones, judged at the current temperature.
  // silent: the path was refined for the same composition (no temperature change): record the baseline, log nothing.
  function observe(silent = false) {
    const TK = T();
    const TC = C_OF(TK);
    const ph = curve ? curve.phasesAt(TK) : [];
    const lf = liquidOf(ph);
    const present = new Map();
    const keys = phaseKeys(ph), named = displayPhases(ph, { ...pathCtx(), TC });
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
    aeKPath = austeniteStartK(curve);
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
      const now = displayPhases(curve.phasesAt(curve.tAtH(H / curve.massKg)), { ...pathCtx(), TC }).filter((q) => q.frac >= 0.005 && !isLiquidName(q.name))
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
  function dropFrozen(reason, { full = null } = {}) {
    if (!frozen) return;
    frozen = null;
    temperers = null;
    tempLogged = { 1: false, 2: false, 3: false };
    hvFloor = null;
    seen = null;           // the next equilibrium state starts a fresh comparison: no burst of phase events
    say(full ?? `the quenched structure has gone: ${reason}`);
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
      // tempering is integrated with the temperature at the middle of each sub-step, which needs small steps in T
      if (dTdt > 0) sub = Math.min(sub, (temperers ? MAX_TEMPER_DT_K : MAX_SUBSTEP_DT_K) / dTdt);
      const Hold = H;
      H += rate * sub;
      const Hmin = curve.hAt(T_WALL_K) * curve.massKg;   // never below 25 C
      if (H < Hmin) H = Hmin;
      t += sub;
      remaining -= sub;
      if (temperers) advanceTemper(sub, curve.tAtH((Hold + H) / 2 / curve.massKg));
      if (frozen && curve.tAtH(H / curve.massKg) >= frozen.threshold) {
        const TC = C_OF(frozen.threshold);
        if (frozen.steel) dropFrozen('', { full: `austenite forms again above ${TC} C: the quenched and tempered structure is gone` });
        else dropFrozen(`reheated above ${TC} C`);
      }
      observe();
      record();
    }
  }

  // Quench: the charge goes to the bath temperature and keeps the products of the quench as its structure (state().phases).
  // Iron-base: the structure is kept until austenite forms again (Ae1 on the path); tempering of the martensite, bainite and
  // retained austenite follows the charge temperature history (src/lab/temper.js). Other solids: kept below 0.5 x solidus.
  // The former 773 K rule is removed (tests/labTemper.test.mjs).
  function quench({ diameter_mm = 10, bath = 'water' } = {}) {
    if (pending || !curve) throw new Error('nothing to quench yet: wait for the equilibrium path');
    const T0 = T();
    const res = runQuench({ path, grams: { ...grams }, T0K: T0, diameter_mm, bath });
    const solid = curve.phasesAt(T0).filter((p) => !isLiquidName(p.name) && p.frac > 1e-9).sort((a, b) => b.frac - a.frac)[0];
    const parent = solid ?? curve.phasesAt(T0)[0] ?? { x: {}, w: {} };
    const zones = {};
    const now = composition(), carbon = (now.wt.FE ?? 0) >= 50 ? (now.wt.C ?? 0) / 100 : 0;
    for (const pos of res.positions ?? []) zones[pos.name] = balanceCarbon(zoneProducts(pos, parent), carbon);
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
    // Iron-base charges keep the quenched structure until austenite forms again (Ae1 on the path). Other solids keep it
    // below 0.5 x solidus, as before.
    const comp = composition();
    const ironBase = (comp.wt.FE ?? 0) >= 50;
    const steel = ironBase && aeKPath != null;
    const threshold = steel ? aeKPath : 0.5 * curve.solidusK;
    const hasMA = phases.some((p) => /martens|retained/i.test(p.label ?? ''));
    const w = austeniteWt(phases) ?? comp.wt;
    const alloyTot = Object.entries(w).filter(([el]) => el !== 'C' && el !== 'FE').reduce((a, [, v]) => a + (v ?? 0), 0);
    const tempers = ironBase && hasMA && alloyTot <= ALLOY_LIMIT_WT;
    H = curve.hAt(bathK) * curve.massKg;
    Tlast = bathK; wantT = null; addH = 0; pending = false;
    temperers = null;
    tempLogged = { 1: false, 2: false, 3: false };
    hvFloor = null;
    frozen = { ...res, bathK, threshold, zones, phases, steel, aeK: aeKPath, vrKph: coolingRateAt700(res.t, res.mid), wq: w };
    let tail;
    if (tempers) {
      temperers = {
        phases: createTemper({ products: phases, w }),
        zones: Object.fromEntries(ZONES.map((z) => [z, createTemper({ products: zones[z] ?? [], w })])),
      };
      tail = 'tempering follows the charge temperature history; the structure is lost when austenite forms again above ' + `${C_OF(threshold)} C`;
    } else if (steel) {
      tail = hasMA && alloyTot > ALLOY_LIMIT_WT
        ? `tempering is modelled only for low-alloy steel (alloy up to ${ALLOY_LIMIT_WT} wt%); the structure is kept until austenite forms again above ${C_OF(threshold)} C`
        : `the structure is kept until austenite forms again above ${C_OF(threshold)} C`;
    } else tail = `the structure is kept below ${C_OF(threshold)} C`;
    say(`quenched in ${res.bathLabel}: ${diameter_mm} mm bar from ${C_OF(T0)} C, now ${C_OF(bathK)} C; ${tail}`);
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

  // Advance the tempering of the quenched structure by dt at the temperature TKm, then keep the frozen products and the
  // zone products in step with it and log the stage starts.
  function advanceTemper(dt, TKm) {
    temperers.phases.step(dt, TKm);
    for (const z of ZONES) temperers.zones[z].step(dt, TKm);
    frozen.phases = temperers.phases.state().phases;
    for (const z of ZONES) frozen.zones[z] = temperers.zones[z].phases();
    const [f1, f2, f3] = temperers.phases.fractions();
    const TC = C_OF(TKm);
    const starts = [
      [1, f1, `tempering: carbon starts to leave the martensite at ${TC} C`],
      [2, f2, `tempering: retained austenite is decomposing at ${TC} C`],
      [3, f3, `tempering: cementite forms, the martensite softens at ${TC} C`],
    ];
    for (const [k, f, msg] of starts) {
      if (!tempLogged[k] && f > TEMPER_STAGE_LIMIT) { tempLogged[k] = true; say(msg); }
    }
  }

  // Tempering state for the page: null when the quenched structure is not tempered.
  // Tempering state for the page: null when the quenched structure is not tempered. P is the Hollomon-Jaffe parameter
  // T(K)(20 + log10 t_h)/1000 reached by the charge's temperature history (t_h: equivalent hours).
  function temperState() {
    if (!temperers) return null;
    const st = temperers.phases.state();
    return { fraction: st.f1, stage: st.stage, f1: st.f1, f2: st.f2, f3: st.f3, HJP: st.P > 0 ? st.P : null };
  }

  // Hardness: iron-base charges only, solid only. Quenched: the frozen products with their tempering (HV never rises while
  // tempering). Slowly cooled: the equilibrium ferrite and cementite below the austenite start, with the cooling rate
  // through 700 C from the history.
  function hardnessNow() {
    const comp = composition();
    if ((comp.wt.FE ?? 0) < 50) return null;
    if (liquidNow() > 1e-6) return null;
    const TK = T();
    if (frozen) {
      const P = temperers ? temperers.phases.P : 0;
      const r0 = vickers({ products: frozen.phases, w: frozen.wq ?? comp.wt, P, vrKph: frozen.vrKph });
      if (r0.HV == null) return { HV: null, HRC: null, valid: r0.valid, note: r0.note };
      if (hvFloor == null || r0.HV < hvFloor) hvFloor = r0.HV;
      const HV = hvFloor;
      return { HV, HRC: hrcFromHv(HV), valid: r0.valid, note: r0.note };
    }
    if (!curve || (aeKPath != null && TK >= aeKPath)) return null;
    const vr = coolingRateAt700(history.map((h) => h.t), history.map((h) => h.T));
    if (vr == null) return { HV: null, HRC: null, valid: false, note: 'no cooling history through 700 C yet: no hardness value' };
    const products = curve.phasesAt(TK).filter((p) => p.frac > 1e-9 && !isLiquidName(p.name)).map((p) => ({ name: p.name, label: p.label, frac: p.frac }));
    const r = vickers({ products, w: comp.wt, vrKph: vr });
    return { HV: r.HV, HRC: r.HRC, valid: r.valid, note: `slowly cooled: ${r.note}` };
  }

  function state() {
    const TK = T();
    const lf = liquidNow();
    const phases = displayPhases(frozen ? frozen.phases.map((q) => ({ ...q }))
      : curve ? curve.phasesAt(TK).filter((p) => p.frac > 1e-9).map((p) => ({ name: p.name, label: p.label, frac: p.frac, x: p.x, w: p.w }))
      : [], { ...pathCtx(), TC: TK - 273.15 });
    return { T: TK, liquidFrac: lf, phases, composition: composition(), frozen, pending, t, grams: { ...grams },
      temper: temperState(), hardness: hardnessNow() };
  }

  function reset() {
    grams = {}; H = 0; refOffset = 0; path = null; curve = null; pending = false; wantT = null; addH = 0; Tlast = T_AMBIENT_K;
    t = 0; log = []; history = []; frozen = null; seen = null; prevLf = 0; firstLiquidDone = false; fullLiquidDone = false;
    aeKPath = null; temperers = null; tempLogged = { 1: false, 2: false, 3: false }; hvFloor = null;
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

// Phase names as the page shows them: the same names and colours as the phase list, the charts and the microscope
// (src/lab/phaseStyle.js). context: { multiLiquid, TC } (contextOf of the path; the temperature of the phases, C).
export function displayPhases(list, context = {}) {
  const keys = phaseKeys(list);
  return list.map((p, i) => {
    const style = styleOf(p, context);
    return { ...p, key: keys[i], display: style.name, id: style.id, colour: style.colour };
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
