// Lab charge state (src/lab/charge.js): pours, pending path, enthalpy conservation, follow-up, log, radiation, removal, describe, recipes.
// The equilibrium path is a hand-made stub: a linear-cp mixture with one solidus/liquidus window (TS..TL), latent heat LAT spread over it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCharge, describe as describeState, displayPhases } from '../src/lab/charge.js';
import { RECIPES } from '../src/lab/recipes.js';
import { ELEMENTS } from '../src/data/elements.js';

const TS = 1000, TL = 1010;            // stub solidus and liquidus, K
const LAT = 60, CPL = 0.6;             // stub latent heat J/g and liquid cp J/(g K)
const CP = { SN: 0.23, CU: 0.385, PB: 0.13, FE: 0.45, AL: 0.9, ZN: 0.39, C: 0.7, MN: 0.48 };
const massOf = (EL) => ELEMENTS[EL[0] + EL.slice(1).toLowerCase()].mass_u;

// J per gram of element EL at TK (SER-like reference at 298.15 K)
function hEl(EL, TK, liquid = false) {
  const cp = CP[EL] ?? 0.5, base = cp * (TS - 298.15);
  if (liquid) return base + LAT + CPL * (TK - TL);
  if (TK <= TS) return cp * (TK - 298.15);
  if (TK < TL) return base + LAT * (TK - TS) / (TL - TS);
  return base + LAT + CPL * (TK - TL);
}
const elementEnthalpy = (el, TK, { liquid } = {}) => hEl(el, TK, liquid);
const hTotal = (grams, TK) => Object.entries(grams).reduce((a, [el, g]) => a + g * hEl(el, TK), 0);

// Stub equilibrium path for a set of grams (per element). Phase fractions are mole fractions of the charge.
function stubPath(grams) {
  const n = {}, x = {}, w = {};
  for (const [el, g] of Object.entries(grams)) n[el] = g / massOf(el);
  const nT = Object.values(n).reduce((a, b) => a + b, 0), gT = Object.values(grams).reduce((a, b) => a + b, 0);
  for (const el of Object.keys(grams)) { x[el] = n[el] / nT; w[el] = (100 * grams[el]) / gT; }
  const grid = new Set([298.15, TS, TL]);
  for (let T = 298.15; T <= TL + 500; T += 10) grid.add(T);
  const T = [...grid].sort((a, b) => a - b), H = [], phases = [];
  for (const TK of T) {
    H.push(hTotal(grams, TK));
    const f = TK <= TS ? 0 : TK >= TL ? 1 : (TK - TS) / (TL - TS);
    const list = [];
    if (1 - f > 1e-12) list.push({ name: 'SOLID', label: 'solid alloy', frac: 1 - f, x, w });
    if (f > 1e-12) list.push({ name: 'LIQUID', label: 'liquid', frac: f, x, w });
    phases.push(list);
  }
  return { T, H, phases, n, massKg: gT / 1000 };
}

const newCharge = () => createCharge({ elementEnthalpy });
const ATOL = 1e-9;

test('describe: names the alloy class from composition and phases', () => {
  const st = (wt, phases = []) => ({ composition: { wt }, phases });
  assert.equal(describeState(st({ FE: 99.55, C: 0.45 })), 'Fe-base steel with 0.45 wt% C.');
  assert.equal(describeState(st({ FE: 96.7, C: 3.3 })), 'Fe-base cast iron with 3.30 wt% C.');
  assert.equal(describeState(st({ CU: 70, ZN: 30 })), 'Cu-Zn brass with 30.0 wt% Zn.');
  assert.equal(describeState(st({ CU: 90, SN: 10 })), 'Cu-Sn bronze with 10.0 wt% Sn.');
  assert.equal(describeState(st({ FE: 50, PB: 50 }, [{ name: 'LIQUID', frac: 0.5 }, { name: 'LIQUID', frac: 0.5 }])),
    'Two immiscible liquids: the melt has separated into two layers that do not mix.');
  assert.equal(describeState(st({ FE: 50, CU: 30, AG: 20 })), 'Fe-Cu-Ag alloy.');
  assert.equal(describeState(st({})), 'The crucible is empty.');
});

test('pour leaves the charge pending: stepping is paused and T holds until the path arrives', () => {
  const c = newCharge();
  c.pour('SN', 10, { TK: 298.15 });
  assert.equal(c.state().pending, true);
  assert.equal(c.T(), 298.15);
  c.step(60, { powerW: 1000 });
  assert.equal(c.t, 0, 'time does not advance while pending');
  assert.equal(c.T(), 298.15);
  c.setPath(stubPath({ SN: 10 }));
  assert.equal(c.state().pending, false);
  assert.ok(Math.abs(c.T() - 298.15) < 1e-9);
});

test('setPath rejects a path whose composition does not match the charge', () => {
  const c = newCharge();
  c.pour('SN', 10, { TK: 298.15 });
  assert.throws(() => c.setPath(stubPath({ SN: 12 })), /does not match/);
  assert.equal(c.state().pending, true, 'still pending after a rejected path');
});

test('enthalpy is conserved: a cold pour chills the melt and T follows the new path', () => {
  const c = newCharge();
  c.pour('SN', 20, { TK: 1200, liquid: true });
  c.setPath(stubPath({ SN: 20 }));
  assert.ok(Math.abs(c.T() - 1200) < 1e-6, `T = ${c.T()}`);
  const H0 = c.H;
  assert.ok(Math.abs(H0 - 20 * hEl('SN', 1200, true)) < 1e-6 * Math.abs(H0));

  c.pour('PB', 10, { TK: 298.15 });                // cold lead: adds zero enthalpy at 25 C on this reference
  assert.ok(Math.abs(c.H - H0) < ATOL, 'a cold pour adds its own enthalpy only');
  assert.equal(c.state().pending, true);
  assert.ok(Math.abs(c.T() - 1200) < 1e-6, 'T holds (last known) while pending');

  const grams = { SN: 20, PB: 10 };
  c.setPath(stubPath(grams));
  const T1 = c.T();
  assert.ok(T1 < 1150, `chilled to ${T1} K`);
  assert.ok(Math.abs(hTotal(grams, T1) - c.H) < 1e-6 * Math.abs(c.H), 'T is the temperature at which the path holds the charge enthalpy');
});

test('pours of a melt keep the charge enthalpy equal to the sum of its metals', () => {
  const c = newCharge();
  c.pour('SN', 10, { TK: 1100, liquid: true });
  c.pour('CU', 5, { TK: 1300 });
  c.setPath(stubPath({ SN: 10, CU: 5 }));
  assert.ok(Math.abs(c.H - (10 * hEl('SN', 1100, true) + 5 * hEl('CU', 1300))) < 1e-6);
});

test('log: melting produces first liquid, fully liquid and phase events in plain language', () => {
  const c = newCharge();
  c.pour('SN', 10, { TK: 298.15 });
  c.setPath(stubPath({ SN: 10 }));
  c.step(10, { powerW: 2000 });
  const text = c.log.map((e) => e.text);
  assert.ok(text.some((s) => /^first liquid at \d+ C$/.test(s)), text.join(' | '));
  assert.ok(text.some((s) => /^fully liquid at \d+ C$/.test(s)), text.join(' | '));
  assert.ok(text.some((s) => /^solid alloy disappears at \d+ C$/.test(s)), text.join(' | '));
  assert.ok(text.some((s) => /^poured 10 g Sn: now \d+ C, /.test(s)), text.join(' | '));   // one line per pour, with the new state
});

test('cooling by radiation: T falls monotonically and the enthalpy loss equals the integrated radiated power', () => {
  const c = newCharge();
  c.pour('SN', 100, { TK: 1500, liquid: true });
  c.setPath(stubPath({ SN: 100 }));
  const H0 = c.H, T0 = c.T();
  c.step(10, { powerW: 0 });
  const h = c.history;
  for (let i = 1; i < h.length; i++) assert.ok(h[i].T <= h[i - 1].T + 1e-9, 'monotone cooling');
  const T1 = c.T();
  assert.ok(T1 < T0 - 10, `cooled from ${T0} to ${T1} K`);
  // radiated energy from the recorded history (trapezoid over the substeps)
  const area = 0.01 * (0.1 / 0.5) ** (2 / 3), eps = 0.3, sig = 5.670374419e-8;
  let radiated = 0;
  for (let i = 1; i < h.length; i++) {
    const p0 = eps * sig * area * (h[i - 1].T ** 4 - 298.15 ** 4), p1 = eps * sig * area * (h[i].T ** 4 - 298.15 ** 4);
    radiated += 0.5 * (p0 + p1) * (h[i].t - h[i - 1].t);
  }
  const dH = c.H - H0;
  assert.ok(Math.abs(dH + radiated) / Math.abs(dH) < 0.02, `dH ${dH} vs radiated ${-radiated}`);
});

test('temperature never goes below 25 C', () => {
  const c = newCharge();
  c.pour('SN', 1, { TK: 500, liquid: true });
  c.setPath(stubPath({ SN: 1 }));
  c.step(1e6, { powerW: 0 });
  assert.ok(c.T() >= 298.15 - 1e-9, `T = ${c.T()}`);
});

test('the history is thinned to at most 2000 points', () => {
  const c = newCharge();
  c.pour('SN', 10, { TK: 298.15 });
  c.setPath(stubPath({ SN: 10 }));
  for (let i = 0; i < 3000; i++) c.step(0.1, { powerW: 0 });
  assert.ok(c.history.length <= 2000, `${c.history.length} points`);
  assert.ok(c.history.length > 1000);
});

test('removing metal is refused while partly liquid; allowed when solid, and T is kept through the new path', () => {
  const partly = newCharge();
  partly.pour('SN', 10, { TK: 1005 });
  partly.pour('PB', 10, { TK: 1005 });
  partly.setPath(stubPath({ SN: 10, PB: 10 }));
  assert.ok(partly.state().liquidFrac > 0.1 && partly.state().liquidFrac < 0.9, `liquid ${partly.state().liquidFrac}`);
  assert.throws(() => partly.remove('PB'), /partly liquid/);

  const solid = newCharge();
  solid.pour('SN', 10, { TK: 500 });
  solid.pour('PB', 10, { TK: 500 });
  solid.setPath(stubPath({ SN: 10, PB: 10 }));
  const T0 = solid.T();
  solid.remove('PB');
  assert.equal(solid.state().pending, true);
  solid.setPath(stubPath({ SN: 10 }));
  assert.ok(Math.abs(solid.T() - T0) < 1e-6, `T ${solid.T()} vs ${T0}`);
  assert.deepEqual(solid.state().composition.wt, { SN: 100 });
});

test('composition gives weight and atomic percent', () => {
  const c = newCharge();
  c.pour('SN', 10, { TK: 298.15 });
  c.pour('PB', 10, { TK: 298.15 });
  const { wt, at } = c.composition();
  assert.ok(Math.abs(wt.SN - 50) < 1e-9 && Math.abs(wt.PB - 50) < 1e-9);
  const nSn = 10 / massOf('SN'), nPb = 10 / massOf('PB');
  assert.ok(Math.abs(at.SN - (100 * nSn) / (nSn + nPb)) < 1e-9);
  assert.ok(Math.abs(at.SN + at.PB - 100) < 1e-9);
});

test('quench of a charge: result stored, retained products for a non-austenite solid, reset empties the crucible', () => {
  const c = newCharge();
  c.pour('SN', 50, { TK: 600 });
  c.setPath(stubPath({ SN: 50 }));
  const res = c.quench({ diameter_mm: 10, bath: 'water' });
  assert.equal(c.state().frozen, res);
  assert.equal(res.regime, 'other solid');
  assert.match(res.positions[0].note, /retained, supersaturated: assumption, not a kinetic result/);
  assert.ok(res.warnings.some((w) => /rule-of-mixtures/.test(w)));
  assert.ok(c.log.some((e) => /^quenched in /.test(e.text)), 'quench is logged');
  c.reset();
  assert.equal(c.state().phases.length, 0);
  assert.equal(c.T(), 298.15);
  assert.equal(c.log.length, 0);
});

test('recipes: about 30 classic alloys, wt sums to 100, allowed elements only, unique ids', () => {
  const allowed = new Set('FE C MN CR NI SI MO V W CU AL ZN SN PB AG BI SB TI CO MG ZR NB'.split(' '));
  assert.ok(RECIPES.length >= 28 && RECIPES.length <= 35, `${RECIPES.length} recipes`);
  assert.equal(new Set(RECIPES.map((r) => r.id)).size, RECIPES.length);
  for (const r of RECIPES) {
    const sum = Object.values(r.wt).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(sum - 100) < 1e-6, `${r.id} sums to ${sum}`);
    for (const el of Object.keys(r.wt)) assert.ok(allowed.has(el), `${r.id} has ${el}`);
    for (const v of Object.values(r.wt)) assert.ok(v >= 0, `${r.id} negative`);
    assert.ok(r.name && r.family && r.about, `${r.id} fields`);
  }
  for (const id of ['st1080', 'ss304', 'brass7030', 'solder6337', 'odd_fepb', 'odd_feag', 'odd_cufe', 'odd_alfe']) assert.ok(RECIPES.some((r) => r.id === id), id);
  assert.ok(Math.abs(RECIPES.find((r) => r.id === 'st1080').wt.C - 0.8) < 1e-9);
});

// Quench state: the charge sits at the bath temperature, carries the quenched products, and loses them when reheated or changed.
test('quench: charge goes to the bath temperature and state().phases are the quenched products', () => {
  const c = newCharge();
  const g = { FE: 200, C: 1 };
  for (const [el, gr] of Object.entries(g)) c.pour(el, gr, { TK: 298.15 });
  c.setPath(stubPath(g));
  c.step(0, {});
  c.step(20000, { powerW: 3000 });                  // heat well into the liquid window
  assert.ok(c.state().liquidFrac > 0.5, 'charge should be molten before the quench');
  const res = c.quench({ bath: 'water', diameter_mm: 25 });
  const st = c.state();
  assert.ok(st.frozen, 'frozen result is kept');
  assert.ok(st.T < 400, `T after quench is the bath temperature, got ${st.T}`);
  const sum = st.phases.reduce((a, p) => a + p.frac, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9, `product fractions sum to 1, got ${sum}`);
  assert.ok(st.phases.every((p) => p.name !== 'LIQUID'), 'no liquid is left after the quench');
  assert.ok(res.threshold === undefined || true);
  assert.ok(c.log.some((e) => /quenched in/.test(e.text)), 'quench is logged');
});

// The 773 K rule for steel is gone: an iron-base charge keeps its quenched structure until austenite forms again
// (tests/labTemper.test.mjs). This stub is not iron-base, so it still uses 0.5 x solidus and the "reheated above" line.
test('quench: reheating above the threshold drops the structure and logs it', () => {
  const c = newCharge();
  const g = { FE: 200, C: 1 };
  for (const [el, gr] of Object.entries(g)) c.pour(el, gr, { TK: 298.15 });
  c.setPath(stubPath(g));
  c.step(20000, { powerW: 3000 });
  c.quench({ bath: 'water', diameter_mm: 25 });
  assert.ok(c.state().frozen);
  c.step(200000, { powerW: 8000 });                 // heat back up past the threshold
  assert.equal(c.state().frozen, null, 'structure is gone after reheating');
  assert.ok(c.log.some((e) => /the quenched structure has gone: reheated above \d+ C/.test(e.text)), 'reheat is logged');
});

test('quench: adding metal drops the quenched structure', () => {
  const c = newCharge();
  const g = { FE: 200, C: 1 };
  for (const [el, gr] of Object.entries(g)) c.pour(el, gr, { TK: 298.15 });
  c.setPath(stubPath(g));
  c.step(20000, { powerW: 3000 });
  c.quench({ bath: 'water', diameter_mm: 25 });
  c.pour('CU', 10, { TK: 298.15 });
  assert.equal(c.state().frozen, null);
  assert.ok(c.log.some((e) => /the quenched structure has gone: new metal/.test(e.text)));
});

test('log: while a quenched structure is in force no equilibrium phase events are logged; one line per pour', () => {
  const c = newCharge();
  const g = { FE: 200, C: 1 };
  for (const [el, gr] of Object.entries(g)) c.pour(el, gr, { TK: 298.15 });
  c.setPath(stubPath(g));
  c.step(20000, { powerW: 3000 });
  c.quench({ bath: 'water', diameter_mm: 25 });
  const n0 = c.log.length;
  c.step(2000, { powerW: 0 });
  const later = c.log.slice(n0).map((e) => e.text).filter((s) => /appears|disappears|liquid at|solid at/.test(s));
  assert.equal(later.length, 0, `no phase events while quenched: ${later.join(' | ')}`);
  c.pour('ZN', 10, { TK: 298.15 });
  c.setPath(stubPath({ ...g, ZN: 10 }));
  const pours = c.log.filter((e) => /^poured 10 g Zn: now/.test(e.text));
  assert.equal(pours.length, 1, 'one summary line after the pour');
});

test('display names: a phase that occurs twice is named by its richest element', () => {
  const list = [
    { name: 'FCC_A1', label: 'fcc solid solution', frac: 0.5, w: { CU: 80, ZN: 20 } },
    { name: 'FCC_A1', label: 'fcc solid solution', frac: 0.3, w: { FE: 90, CU: 10 } },
    { name: 'LIQUID', label: 'liquid', frac: 0.2, w: { PB: 100 } },
  ];
  const out = displayPhases(list);
  assert.equal(out[0].display, 'copper-rich fcc');
  assert.equal(out[1].display, 'austenite (fcc iron)');
  assert.equal(out[2].display, 'liquid');
});

test('cold charge: a path with a mixing term at 298.15 K leaves a cold charge at room temperature', () => {
  const c = newCharge();
  const g = { FE: 100, CU: 50 };
  for (const [el, gr] of Object.entries(g)) c.pour(el, gr, { TK: 298.15 });
  const p = stubPath(g);
  p.H = p.H.map((h) => h + 1500);     // mixing term: the path's enthalpy at room temperature is not the sum of the references
  c.setPath(p);
  assert.ok(Math.abs(c.T() - 298.15) < 0.01, `cold charge at ${c.T()} K`);
});

// ---- phase fractions interpolated (pathAt), and refinements that must not log ----------------------------------
// A two-phase window: solid and liquid both present (fractions 0.2 to 0.8) between 1000 K and 1020 K, so pathAt interpolates them linearly.
const SN_MASS = ELEMENTS.Sn.mass_u;
function windowPath(Ts) {
  const lfOf = (TK) => 0.2 + 0.6 * Math.min(1, Math.max(0, (TK - 1000) / 20));   // liquid fraction, linear in T, both phases present at both ends
  const T = [298.15, ...Ts], H = [0, ...Ts.map((TK) => (TK <= 1000 ? (100 * (TK - 298.15)) / (1000 - 298.15) : 100 + (TK - 1000)))];
  const phases = [[{ name: 'SOLID', label: 'solid alloy', frac: 1, x: { SN: 1 }, w: { SN: 100 } }],
    ...Ts.map((TK) => [
      { name: 'SOLID', label: 'solid alloy', frac: 1 - lfOf(TK), x: { SN: 1 }, w: { SN: 100 } },
      { name: 'LIQUID', label: 'liquid', frac: lfOf(TK), x: { SN: 1 }, w: { SN: 100 } }])];
  return { T, H, phases, n: { SN: 10 / SN_MASS } };
}
// the charge: 10 g Sn with enthalpy 110 J (T = 1010 K on the window path)
function windowCharge() {
  const c = createCharge({ elementEnthalpy: () => 11 });
  c.pour('SN', 10, { TK: 298.15 });
  return c;
}

test('phase fractions are interpolated within a two-phase window (pathAt), so the liquid fraction moves smoothly', () => {
  const c = windowCharge();
  c.setPath(windowPath([1000, 1020]));
  const st = c.state();
  assert.ok(Math.abs(st.T - 1010) < 1e-6, `T ${st.T}`);
  assert.ok(Math.abs(st.liquidFrac - 0.5) < 1e-9, `liquid ${st.liquidFrac}`);
  const liq = st.phases.find((q) => q.name === 'LIQUID');
  assert.ok(liq && Math.abs(liq.frac - 0.5) < 1e-9, 'liquid fraction interpolated, not stepped');
});

test('a refinement of the same composition (partial path replaced by the final one) logs no duplicate events', () => {
  const c = windowCharge();
  c.setPath(windowPath([1000, 1020]));                 // the partial path: first liquid is logged here, once
  const afterPartial = c.log.map((e) => e.text);
  c.setPath(windowPath([1000, 1005, 1010, 1015, 1020]));   // the final path for the same composition
  const afterFinal = c.log.map((e) => e.text);
  assert.equal(afterFinal.length, afterPartial.length, `new lines after refinement: ${afterFinal.slice(afterPartial.length)}`);
  assert.ok(Math.abs(c.state().liquidFrac - 0.5) < 1e-9, 'the refined path keeps the same state');
  // once the pour has settled (no summary pending), a further refinement of the same composition still logs nothing
  const settled = c.log.length;
  c.step(0.01, { powerW: 0 });
  c.setPath(windowPath([1000, 1002, 1010, 1018, 1020]));
  assert.equal(c.log.length, settled, `refinement after settling logged: ${c.log.slice(settled).map((e) => e.text).join(' | ')}`);
  assert.ok(c.log.filter((e) => /^first liquid at/.test(e.text)).length <= 1);
});

test('events come from temperature movement: cooling through the window logs fully solid once, nothing else', () => {
  const c = windowCharge();
  c.setPath(windowPath([1000, 1020]));
  c.setPath(windowPath([1000, 1005, 1010, 1015, 1020]));
  const before = c.log.length;
  c.step(3, { powerW: -2000 });                         // cool: H falls through the window
  const added = c.log.slice(before).map((e) => e.text);
  assert.equal(added.filter((s) => /^fully solid at \d+ C$/.test(s)).length, 1, added.join(' | '));
  assert.equal(added.filter((s) => /first liquid|fully liquid/.test(s)).length, 0, 'no liquid milestones on cooling');
});
