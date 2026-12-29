// Tempering of a quenched steel through the real charge (src/lab/charge.js, src/lab/temper.js, src/lab/hardness.js).
// Real equilibrium paths from src/thermo and src/data/calphad/thermo.json, as in labQuench.test.mjs.
// The stage constants (activation energies, peaks) are RECALLED, not verified. The hardness is a Hollomon-Jaffe master curve
// ANCHORED to recalled handbook values for 1045 and 4140 (not a prediction). The held-out table (4340, 1080) is printed,
// and its misses are reported, not asserted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSolver } from '../src/thermo/equilibrium.js';
import { computePath } from '../src/thermo/path.js';
import { createCharge, COUPLING, EMISSIVITY, T_WALL_K, TEMPER_SPEED_NOTE } from '../src/lab/charge.js';
import { createTemper, STAGES, R_GAS, PHI_K_PER_S } from '../src/lab/temper.js';
import { vickers, hvMartensite, temperingRatio, hrcFromHv, tensileFromHv, coolingRateAt700 } from '../src/lab/hardness.js';
import { ELEMENTS } from '../src/data/elements.js';

const massOf = (EL) => ELEMENTS[EL[0] + EL.slice(1).toLowerCase()].mass_u;
const SIGMA = 5.670374419e-8;
const ALLOYS = {
  '1080': { FE: 98.45, C: 0.8, MN: 0.75 },
  '4140': { FE: 97.0, C: 0.4, MN: 0.875, CR: 0.95, SI: 0.225, MO: 0.2 },
};
// Anchors (recalled handbook values, HB taken as HV). Nominal compositions as used in this lab.
const ANCHOR_1045 = { w: { C: 0.45, MN: 0.75, SI: 0, CR: 0, NI: 0, MO: 0, V: 0 }, hb: { 205: 514, 315: 514, 425: 415, 540: 293, 650: 217 } };
const ANCHOR_4140 = { w: { C: 0.4, MN: 0.875, SI: 0.225, CR: 0.95, NI: 0, MO: 0.2, V: 0 }, hb: { 205: 578, 315: 495, 425: 429, 540: 341, 650: 277 } };
const HELD_4340 = { w: { C: 0.40, MN: 0.70, SI: 0.25, CR: 0.80, NI: 1.80, MO: 0.25, V: 0 }, hb: { 205: 520, 315: 486, 425: 430, 540: 360, 650: 280 } };
const HELD_1080 = { w: { C: 0.80, MN: 0.75, SI: 0, CR: 0, NI: 0, MO: 0, V: 0 }, hb: { 205: 600, 425: 390, 650: 250 } };
const VR_WATER = 3e5;   // K/h at 700 C for the as-quenched formula (the value that gives 653 HV for 4140-type martensite)

// ---- real paths and the real charge ---------------------------------------------------------------------------------
let solver = null;
const paths = new Map();
function getSolver() {
  if (!solver) solver = createSolver(JSON.parse(readFileSync(new URL('../src/data/calphad/thermo.json', import.meta.url), 'utf8')));
  return solver;
}
async function pathFor(name) {
  if (!paths.has(name)) {
    const n = {};
    for (const [el, w] of Object.entries(ALLOYS[name])) n[el] = (w * 10) / massOf(el);     // 1 kg charge as 10 g per wt%
    paths.set(name, await computePath(getSolver(), n, { dT: 25, T1: 1850, suspend: ['GRAPHITE'] }));
  }
  return paths.get(name);
}

// A charge of 1 kg of the alloy at 25 C with a real path. Cold pours carry zero element enthalpy, consistent with the path.
async function coldCharge(name) {
  const c = createCharge({ elementEnthalpy: () => 0 });
  for (const [el, w] of Object.entries(ALLOYS[name])) c.pour(el, w * 10, { TK: 298.15 });
  c.setPath(await pathFor(name));
  return c;
}
// Power that balances radiation at TK (the charge then holds that temperature).
function holdPower(c, TK) {
  const mKg = Object.values(c.grams).reduce((a, b) => a + b, 0) / 1000;
  const area = 0.01 * (mKg / 0.5) ** (2 / 3);
  return (EMISSIVITY * SIGMA * area * (TK ** 4 - T_WALL_K ** 4)) / COUPLING;
}
// Drive the charge toward TK with a proportional controller; the step dt is in simulated seconds.
function drive(c, TK, dt) {
  const P = Math.min(8000, Math.max(0, holdPower(c, TK) + 400 * (TK - c.T())));
  c.step(dt, { powerW: P });
}
// Austenitise at 900 C, quench the bar in water (10 mm), then hold at holdC for hours (simulated) in steps of dtS.
async function quenchAndHold(name, holdC, hours = 1, dtS = 10, sample = null) {
  const c = await coldCharge(name);
  for (let s = 0; s < 900; s += 5) drive(c, 1173.15, 5);
  const res = c.quench({ bath: 'water', diameter_mm: 10 });
  const target = holdC + 273.15;
  for (let s = 0; s < 36000 && Math.abs(c.T() - target) > 0.5; s++) drive(c, target, 1);
  const samples = [];
  for (let s = 0; s < hours * 3600; s += dtS) {
    drive(c, target, dtS);
    if (sample && s % 60 === 0) samples.push(c.state().hardness?.HV);
  }
  return { c, res, st: c.state(), samples };
}
// Hardness of a 1 h single-temperature treatment of an as-quenched martensite of composition w (direct, no charge).
function directHV(w, TC, hours = 1) {
  const tp = createTemper({ products: [{ name: 'MARTENSITE', label: 'martensite', frac: 1 }], w });
  tp.step(hours * 3600, TC + 273.15);
  return vickers({ products: tp.phases(), w, P: tp.P, vrKph: VR_WATER }).HV;
}

// ---- kinetics ---------------------------------------------------------------------------------------------------------
test('Kissinger constants: each stage rate at its peak temperature is E Phi / (R Tp^2)', () => {
  for (const s of STAGES) {
    const k = s.k0 * Math.exp(-s.E / (R_GAS * s.Tp));
    const kissinger = (s.E * PHI_K_PER_S) / (R_GAS * s.Tp * s.Tp);
    assert.ok(Math.abs(k - kissinger) / kissinger < 1e-12, `stage ${s.id}: ${k} vs ${kissinger}`);
  }
});

test('stage order and peaks on heating at 10 K/min: peaks at 135, 285, 340 C, in that order', () => {
  const tp = createTemper({ products: [{ name: 'MARTENSITE', label: 'martensite', frac: 0.8 }, { name: 'FCC_RETAINED', label: 'retained austenite', frac: 0.2 }],
    w: { C: 0.8 } });
  const T = [], f = [[], [], []];
  const dT = 1, dt = dT / PHI_K_PER_S;     // 1 K per 6 s at 10 K/min
  for (let TK = 298.15; TK <= 873.15; TK += dT) {
    tp.step(dt, TK + dT / 2);
    T.push(TK + dT / 2);
    tp.fractions().forEach((x, i) => f[i].push(x));
  }
  const peak = (arr) => {
    let best = -1, at = 0;
    for (let i = 1; i < arr.length; i++) { const d = arr[i] - arr[i - 1]; if (d > best) { best = d; at = i; } }
    return T[at] - 273.15;
  };
  const peaks = f.map(peak);
  assert.ok(Math.abs(peaks[0] - 135) <= 3, `stage 1 peak ${peaks[0]} C`);
  assert.ok(Math.abs(peaks[1] - 285) <= 3, `stage 2 peak ${peaks[1]} C`);
  assert.ok(Math.abs(peaks[2] - 340) <= 3, `stage 3 peak ${peaks[2]} C`);
  assert.ok(peaks[0] < peaks[1] && peaks[1] < peaks[2], `order ${peaks}`);
});

test('fractions grow with time at a fixed temperature; the Hollomon-Jaffe parameter is exact for a constant T', () => {
  const tp = createTemper({ products: [{ name: 'MARTENSITE', label: 'martensite', frac: 1 }], w: { C: 0.4 } });
  let last = [0, 0, 0];
  for (let k = 0; k < 50; k++) {
    tp.step(60, 573.15);
    const now = tp.fractions();
    now.forEach((x, i) => assert.ok(x >= last[i] - 1e-12, `fraction ${i} decreased`));
    last = now;
  }
  // 1 h at 300 C: P = 573.15 * 20 / 1000 (log10 of 1 h is zero); 50 min more in one step matches a single 1 h step
  const a = createTemper({ products: [], w: {} }), b = createTemper({ products: [], w: {} });
  a.step(3600, 573.15);
  for (let k = 0; k < 60; k++) b.step(60, 573.15);
  assert.ok(Math.abs(a.P - 573.15 * 20 / 1000) < 1e-9, `P ${a.P}`);
  assert.ok(Math.abs(a.P - b.P) < 1e-9, 'stepwise accumulation equals one step at a constant T');
});

test('master curve: monotone in P, 1.00 at P 7.5, anchored values at the 1 h points, alloy term returns 4140', () => {
  let last = Infinity;
  for (let P = 7.5; P <= 22; P += 0.05) {
    const { R } = temperingRatio(P, {});
    assert.ok(R <= last + 1e-12, `not monotone at P ${P}`);
    last = R;
  }
  assert.equal(temperingRatio(5, {}).R, 1);
  assert.ok(Math.abs(temperingRatio(9.56, {}).r - 0.80) < 1e-9);   // r is the carbon-steel ratio; R adds the alloy term
  assert.ok(Math.abs(temperingRatio(16.26, {}).r - 0.425) < 1e-9);
  // 4140 alloy term: X = 1.4825, dr at P 9.56 = 0.085 * min(1.5, X/1.45)
  const d = temperingRatio(9.56, ANCHOR_4140.w).dr;
  assert.ok(Math.abs(d - 0.085 * (1.4825 / 1.45)) < 1e-6, `dr ${d}`);
});

test('sum of product fractions is 1 before and after tempering, and the non-martensite products are unchanged', async () => {
  const { st, res } = await quenchAndHold('1080', 300, 1, 10);
  const sum = (list) => list.reduce((a, p) => a + p.frac, 0);
  assert.ok(Math.abs(sum(st.phases) - 1) < 1e-9, `sum ${sum(st.phases)}`);
  const before = res.phases;                       // the area-averaged quench products, before tempering
  assert.ok(Math.abs(sum(before) - 1) < 1e-6, 'quench products sum to 1');
  const pearlite0 = before.filter((p) => /pearl|^ferrite$/.test(p.label)).reduce((a, p) => a + p.frac, 0);
  const pearlite1 = st.frozen.phases.filter((p) => /pearl|^ferrite$/.test(p.label)).reduce((a, p) => a + p.frac, 0);
  assert.ok(Math.abs(pearlite0 - pearlite1) < 1e-9, 'pearlite and ferrite from the quench are unchanged');
  assert.ok(st.temper.f1 < 0.1 || st.phases.some((p) => p.name === 'TRANSITION_CARBIDE' && p.label === 'fine carbide'),
    'first-stage carbide is called fine carbide');
});

// ---- the real charge ---------------------------------------------------------------------------------------------------
test('1 h holds at 150, 300, 425, 550 and 650 C: hardness falls monotonically for 1080 and 4140; stages logged in order', async () => {
  const temps = [150, 300, 425, 550, 650];
  const hv = {};
  for (const name of Object.keys(ALLOYS)) {
    for (const holdC of temps) {
      const { st, c } = await quenchAndHold(name, holdC, 1, 10);
      assert.ok(st.temper, `${name} ${holdC} C: tempering state present`);
      assert.ok(st.hardness && st.hardness.HV > 0, `${name} ${holdC} C: hardness ${JSON.stringify(st.hardness)}`);
      assert.equal(st.temper.fraction, st.temper.f1);
      assert.ok(Math.abs(st.T - (holdC + 273.15)) < 5, `held near ${holdC} C: ${st.T}`);
      hv[`${name}|${holdC}`] = { HV: st.hardness.HV, f: st.temper, log: c.log.map((e) => e.text) };
    }
    for (let i = 1; i < temps.length; i++) {
      const a = hv[`${name}|${temps[i - 1]}`].HV, b = hv[`${name}|${temps[i]}`].HV;
      assert.ok(b < a, `${name}: HV ${a.toFixed(0)} at ${temps[i - 1]} C, ${b.toFixed(0)} at ${temps[i]} C`);
    }
  }
  assert.ok(hv['1080|550'].f.f3 > 0.99, 'cementite complete at 550 C');
  assert.ok(hv['1080|300'].f.f2 > 0.9, 'retained austenite decomposed at 300 C');
  const log = hv['4140|550'].log;
  const idx = ['carbon starts to leave the martensite', 'retained austenite is decomposing', 'cementite forms, the martensite softens']
    .map((s) => log.findIndex((x) => x.includes(s)));
  assert.ok(idx.every((i) => i >= 0), `stage messages ${JSON.stringify(idx)}`);
  assert.ok(idx[0] < idx[1] && idx[1] < idx[2], 'messages in order');
  assert.equal(log.filter((x) => x.includes('carbon starts to leave')).length, 1);
});

test('hardness never rises during a hold (sampled every minute for 1 h at 300 C)', async () => {
  const { samples } = await quenchAndHold('4140', 300, 1, 10, true);
  assert.ok(samples.length > 50);
  for (let i = 1; i < samples.length; i++) assert.ok(samples[i] <= samples[i - 1] + 1e-9, `rose at minute ${i}`);
});

test('the speed note is the stated one, and the Hollomon-Jaffe parameter is reported', async () => {
  assert.equal(TEMPER_SPEED_NOTE, 'One hour at 200 C takes 12 s at 300x');
  const { st } = await quenchAndHold('4140', 300, 1, 10);
  assert.ok(st.temper.HJP > 11 && st.temper.HJP < 12.5, `HJP ${st.temper.HJP}`);
});

test('step size does not matter: 1 h at 300 C with 10 s and with 0.1 s steps differ by under 1 %', async () => {
  const a = (await quenchAndHold('1080', 300, 1, 10)).st;
  const b = (await quenchAndHold('1080', 300, 1, 0.1)).st;
  for (const k of ['f1', 'f2', 'f3']) {
    const rel = Math.abs(a.temper[k] - b.temper[k]) / Math.max(Math.abs(b.temper[k]), 1e-9);
    assert.ok(rel < 0.01, `${k}: ${a.temper[k]} vs ${b.temper[k]}`);
  }
  const relHV = Math.abs(a.hardness.HV - b.hardness.HV) / b.hardness.HV;
  assert.ok(relHV < 0.01, `HV ${a.hardness.HV} vs ${b.hardness.HV}`);
});

test('reheating above the austenite start clears the tempered structure, with the stated log line', async () => {
  const { c } = await quenchAndHold('4140', 300, 0.1, 10);
  assert.ok(c.state().frozen, 'structure present before reheating');
  for (let s = 0; s < 4000 && c.state().frozen; s++) drive(c, 1123.15, 5);
  assert.equal(c.state().frozen, null, 'structure gone above Ae1');
  assert.equal(c.state().temper, null);
  assert.ok(c.log.some((e) => /^austenite forms again above \d+ C: the quenched and tempered structure is gone$/.test(e.text)), 'logged');
});

test('non-iron solid keeps the old rule: no tempering, no hardness, structure kept below 0.5 x solidus', () => {
  // copper stub path as in labQuench.test.mjs (rule-of-mixtures, retained solid)
  const cp = 0.385, Tsol = 1357, Tliq = 1360;
  const grid = new Set([298.15, Tsol, Tliq]);
  for (let T = 298.15; T <= Tliq + 500; T += 10) grid.add(T);
  const Ts = [...grid].sort((a, b) => a - b), Hs = [], phases = [];
  for (const TK of Ts) {
    const f = TK <= Tsol ? 0 : TK >= Tliq ? 1 : (TK - Tsol) / (Tliq - Tsol);
    Hs.push((cp * (TK - 298.15) + 200 * f) * 100);
    const list = [];
    if (1 - f > 1e-12) list.push({ name: 'FCC_A1', label: 'fcc copper', frac: 1 - f, x: { CU: 1 }, w: { CU: 1 } });
    if (f > 1e-12) list.push({ name: 'LIQUID', label: 'liquid', frac: f, x: { CU: 1 }, w: { CU: 1 } });
    phases.push(list);
  }
  const c = createCharge({ elementEnthalpy: () => 0 });
  c.pour('CU', 100, { TK: 298.15 });
  c.setPath({ T: Ts, H: Hs, phases, n: { CU: 100 / massOf('CU') } });
  c.step(0, {});
  c.step(3000, { powerW: 3000 });
  c.quench({ bath: 'water', diameter_mm: 10 });
  const st = c.state();
  assert.equal(st.temper, null);
  assert.equal(st.hardness, null);
  assert.ok(c.log.some((e) => /the structure is kept below \d+ C/.test(e.text)), 'old rule named in the log');
});

test('hardness unit checks: as-quenched martensite, the HRC table, the strength rule and the validity flags', () => {
  const W = ANCHOR_4140.w;
  const hv = hvMartensite(W, VR_WATER);
  console.log(`\nas-quenched 4140-type martensite: HV ${hv.toFixed(0)} at ${VR_WATER} K/h (HRC ${hrcFromHv(hv)?.toFixed(1) ?? 'n/a'})`);
  assert.ok(Math.abs(hv - 653) < 5, `HV ${hv}`);
  assert.equal(hrcFromHv(653), 58);
  assert.equal(hrcFromHv(100), null);
  assert.ok(Math.abs(tensileFromHv(300) - 960) < 1e-9);
  const mart = [{ label: 'martensite', frac: 1 }];
  const ok = vickers({ products: mart, w: { C: 0.4, MN: 0.8, CR: 0.9, MO: 0.2 }, vrKph: VR_WATER });
  assert.equal(ok.valid, true);
  assert.equal(vickers({ products: mart, w: { C: 1.2 }, vrKph: VR_WATER }).HV, null, 'no value above C 1.0');
  assert.equal(vickers({ products: mart, w: { C: 0.05 }, vrKph: VR_WATER }).HV, null, 'no value below C 0.1');
  const lowC = vickers({ products: mart, w: { C: 0.2 }, vrKph: VR_WATER });
  assert.equal(lowC.valid, false, 'C 0.2 is outside 0.3 to 0.6: a value with valid:false');
  assert.ok(lowC.HV > 0 && /carbon 0\.20 wt%/.test(lowC.note));
  const bigAlloy = vickers({ products: mart, w: { C: 0.4, CU: 90 }, vrKph: VR_WATER });
  assert.equal(bigAlloy.valid, false, 'alloy above 5 wt%: valid:false');
  assert.ok(bigAlloy.HV > 0);
  assert.equal(vickers({ products: mart, w: { C: 0.4 }, vrKph: null }).HV, null);
  const cooled = coolingRateAt700([0, 10, 20], [1000, 960, 900]);
  assert.ok(Math.abs(cooled - (3600 * (1000 - 960) / 10)) < 1e-6, 'cooling rate through 700 C');
});

test('anchors: 1045 and 4140 tempered hardness at 1 h within 12 % of the recalled handbook values', () => {
  for (const [name, A] of [['1045', ANCHOR_1045], ['4140', ANCHOR_4140]]) {
    for (const [TC, ref] of Object.entries(A.hb)) {
      const model = directHV(A.w, Number(TC));
      const rel = Math.abs(model - ref) / ref;
      assert.ok(rel < 0.12, `${name} ${TC} C: model ${model.toFixed(0)} vs ${ref} (${(100 * rel).toFixed(1)} %)`);
    }
  }
});

test('held-out check (4340 oil, 1080; recalled HB; printed, misses reported, not tuned)', () => {
  const lines = ['steel | T C | handbook HB (recalled) | model HV, 1 h (anchored curve) | ratio'];
  for (const [name, A] of [['4340 (oil, 1 h)', HELD_4340], ['1080 (1 h)', HELD_1080]]) {
    for (const [TC, ref] of Object.entries(A.hb)) {
      const model = directHV(A.w, Number(TC));
      lines.push(`${name} | ${TC} | ${ref} | ${model.toFixed(0)} | ${(model / ref).toFixed(2)}`);
    }
  }
  console.log(`\n${lines.join('\n')}\n`);
  assert.equal(lines.length, 1 + 5 + 3);
});

test('products carry their own carbon: it adds up to the charge before and after tempering, and bainite is listed once', async () => {
  const c = await coldCharge('1080');
  while (c.state().T < 900 + 273.15) c.step(5, { powerW: 4000 });
  c.quench({ bath: 'water', diameter_mm: 25 });
  const carbon = (list) => list.reduce((a, p) => a + p.frac * (p.w?.C ?? 0), 0);
  const total = (list) => list.reduce((a, p) => a + p.frac, 0);
  const check = (when) => {
    const st = c.state();
    for (const [where, list] of [['all', st.frozen.phases], ...Object.entries(st.frozen.zones)]) {
      assert.ok(Math.abs(total(list) - 1) < 1e-9, `${when} ${where}: fractions sum to ${total(list)}`);
      assert.ok(Math.abs(carbon(list) - 0.008) < 1e-6, `${when} ${where}: carbon ${carbon(list)}`);
    }
    return st;
  };
  check('as quenched');
  while (c.state().T < 400 + 273.15) c.step(1, { powerW: 1500 });
  c.step(3600, { powerW: 0 });
  while (c.state().T < 400 + 273.15) c.step(1, { powerW: 1500 });
  for (let i = 0; i < 600; i++) c.step(1, { powerW: c.state().T < 673 ? 1500 : 0 });
  const st = check('tempered');
  for (const list of [st.phases, ...Object.values(st.frozen.zones)]) {
    assert.ok(list.filter((p) => /^bainite/i.test(p.label ?? '')).length <= 1, `bainite once: ${list.map((p) => p.label)}`);
    for (const p of list.filter((q) => /^(cementite|fine carbide)$/.test(q.label ?? ''))) {
      assert.ok(Math.abs(p.w.C - 0.0667) < 1e-9 && p.x.C === 0.25, `carbide composition ${JSON.stringify(p.w)}`);
    }
  }
  assert.ok(st.temper.f1 > 0.9, `tempered (${st.temper.f1})`);
});
