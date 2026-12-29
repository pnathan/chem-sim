// One name and one colour per phase, everywhere (src/lab/phaseStyle.js): the phase list, the phases-against-T chart and its
// legend, and the microscope legend agree for every recipe at several temperatures; fractions sum to 100 %; the
// readable names cover every phase that can appear in the recipes; phases shown together are not too close in colour.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createSolver } from '../src/thermo/equilibrium.js';
import { pathAt, richestOf, phaseKeys } from '../src/thermo/path.js';
import { RECIPES } from '../src/lab/recipes.js';
import { ELEMENTS } from '../src/data/elements.js';
import { styleOf, stylesOfList, contextOf, colourOfId } from '../src/lab/phaseStyle.js';
import { bandsVsT } from '../src/lab/labCharts.js';
import { planScene } from '../src/lab/microPhases.js';

const db = JSON.parse(fs.readFileSync(new URL('../src/data/calphad/thermo.json', import.meta.url), 'utf8'));
const solver = createSolver(db);
const massOf = (EL) => ELEMENTS[EL[0] + EL.slice(1).toLowerCase()].mass_u;
const TEMPS_C = [25, 500, 900];

// Phase lists of every recipe at the test temperatures (solver output, graphite suspended as in the page by default).
const CASES = [];
for (const r of RECIPES) {
  const n = {};
  for (const [el, w] of Object.entries(r.wt)) n[el] = w / massOf(el);
  for (const TC of TEMPS_C) {
    const res = solver.equilibrate({ T: TC + 273.15, n, suspend: ['GRAPHITE'] });
    CASES.push({ id: `${r.id}@${TC}`, TC, phases: res.phases.map((p) => ({ name: p.name, label: p.label, frac: p.frac, x: p.x, w: p.w })) });
  }
}

const hexRgb = (hex) => { const v = parseInt(hex.slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
const dist = (a, b) => Math.hypot(...hexRgb(a).map((c, i) => c - hexRgb(b)[i]));

test('every recipe phase at 25, 500 and 900 C has a readable name (no raw thermo.json name)', () => {
  const raw = new Set();
  for (const c of CASES) for (const p of c.phases) {
    if (p.frac < 1e-6) continue;
    const s = styleOf(p, { multiLiquid: false, TC: c.TC });
    if (/^[A-Z0-9_]+$/.test(s.name) || /_/.test(s.name)) raw.add(`${p.name} -> ${s.name}`);
  }
  assert.deepEqual([...raw], []);
});

test('phase list, phases-against-T chart and microscope legend give the same names and colours; fractions sum to 100 %', () => {
  let checked = 0;
  for (const c of CASES) {
    const sum = c.phases.reduce((a, p) => a + p.frac, 0);
    assert.ok(Math.abs(sum - 1) < 1e-3, `${c.id}: fractions sum to ${sum}`);
    // one path with this list at both ends (a flat stretch), so the chart has a band for every phase
    const path = { T: [c.TC + 273.15, c.TC + 274.15], phases: [c.phases, c.phases] };
    const ctx = contextOf(path.phases);
    const list = stylesOfList(c.phases, { ...ctx, TC: c.TC }).filter((s) => s.frac > 0.005);
    const { bands } = bandsVsT(path, ctx);
    const chart = new Map(bands.filter((b) => b.frac[0] > 0.005).map((b) => [b.id, { name: b.name, colour: b.colour }]));
    const plan = planScene({ phases: c.phases, context: ctx });
    const micro = new Map(plan.legend.filter((l) => l.frac > 0.005).map((l) => [l.id, { name: l.name, colour: l.colour }]));
    for (const s of list) {
      assert.ok(chart.has(s.id), `${c.id}: ${s.id} missing from the chart`);
      assert.equal(chart.get(s.id).name, s.name, `${c.id}: chart name of ${s.id}`);
      assert.equal(chart.get(s.id).colour, s.colour, `${c.id}: chart colour of ${s.id}`);
      assert.ok(micro.has(s.id), `${c.id}: ${s.id} missing from the microscope legend`);
      assert.equal(micro.get(s.id).name, s.name, `${c.id}: microscope name of ${s.id}`);
      assert.equal(micro.get(s.id).colour, s.colour, `${c.id}: microscope colour of ${s.id}`);
      checked++;
    }
    assert.equal(chart.size, list.length, `${c.id}: chart shows the same phases as the list`);
    assert.equal(micro.size, list.length, `${c.id}: microscope shows the same phases as the list`);
  }
  assert.ok(checked > 100, `checked ${checked} phase entries`);
});

test('phases shown together are distinguishable: colour distance at least 30 (RGB) for every pair in one recipe at one temperature', () => {
  const worst = [];
  for (const c of CASES) {
    const cols = stylesOfList(c.phases, { multiLiquid: contextOf([c.phases]).multiLiquid, TC: c.TC })
      .filter((s) => s.frac > 0.005);
    for (let i = 0; i < cols.length; i++) for (let j = i + 1; j < cols.length; j++) {
      const d = dist(cols[i].colour, cols[j].colour);
      if (d < 30) worst.push(`${c.id}: ${cols[i].name} / ${cols[j].name} = ${d.toFixed(0)}`);
    }
  }
  assert.deepEqual(worst, []);
});

test('names: the iron, copper and liquid rules', () => {
  const fe = (name, w, extra = {}) => ({ name, frac: 1, w, x: {}, ...extra });
  assert.equal(styleOf(fe('FCC_A1', { FE: 99, C: 1 })).name, 'austenite (fcc iron)');
  assert.equal(styleOf(fe('BCC_A2', { FE: 99.9, C: 0.1 }), { TC: 600 }).name, 'ferrite (bcc iron)');
  assert.equal(styleOf(fe('BCC_A2', { FE: 99.9, C: 0.1 }), { TC: 1450 }).name, 'delta ferrite (bcc iron)');
  assert.equal(styleOf(fe('FCC_A1', { CU: 100 })).name, 'copper (fcc)');
  assert.equal(styleOf(fe('FCC_A1', { CU: 70, ZN: 30 })).name, 'copper-rich fcc');
  assert.equal(styleOf(fe('LIQUID', { CU: 100 })).name, 'liquid');
  assert.equal(styleOf(fe('LIQUID', { CU: 100 }), { multiLiquid: true }).name, 'copper-rich liquid');
  assert.equal(styleOf(fe('CEMENTITE', { FE: 93, C: 7 })).name, 'cementite (Fe3C)');
  assert.equal(styleOf(fe('MARTENSITE', { FE: 99 })).name, 'martensite');
  assert.equal(styleOf(fe('TEMPERED_MARTENSITE', { FE: 99 })).name, 'tempered martensite');
  assert.equal(styleOf(fe('FCC_RETAINED', { FE: 99 }), { }).name, 'retained austenite');
  assert.equal(styleOf(fe('M23C6', { CR: 80 })).name, 'chromium carbide (M23C6)');
  assert.equal(styleOf(fe('THETA_AL2CU', { CU: 50, AL: 50 })).name, 'theta phase (Al2Cu)');
  assert.equal(styleOf(fe('GRAPHITE', { C: 100 })).name, 'graphite');
});

test('identity: two phases of one structure with different richest elements are two phases', () => {
  const list = [
    { name: 'FCC_A1', frac: 0.6, w: { FE: 98, CU: 2 }, x: {} },
    { name: 'FCC_A1', frac: 0.4, w: { CU: 97, FE: 3 }, x: {} },
  ];
  const keys = phaseKeys(list);
  assert.notEqual(keys[0], keys[1]);
  assert.equal(richestOf(list[1]), 'CU');
  const ids = stylesOfList(list).map((s) => s.id);
  assert.notEqual(ids[0], ids[1]);
});

test('pathAt keeps two phases with the same name apart (identity = name and richest element)', () => {
  const a = [{ name: 'FCC_A1', label: 'fcc', frac: 0.6, x: { FE: 0.98, CU: 0.02 }, w: { FE: 98, CU: 2 } },
    { name: 'FCC_A1', label: 'fcc', frac: 0.4, x: { CU: 0.97, FE: 0.03 }, w: { CU: 97, FE: 3 } }];
  const b = [{ name: 'FCC_A1', label: 'fcc', frac: 0.5, x: { FE: 0.98, CU: 0.02 }, w: { FE: 98, CU: 2 } },
    { name: 'FCC_A1', label: 'fcc', frac: 0.5, x: { CU: 0.97, FE: 0.03 }, w: { CU: 97, FE: 3 } }];
  const path = { T: [1000, 1100], H: [0, 100], phases: [a, b], n: { FE: 1, CU: 1 } };
  const mid = pathAt(path, 1050);
  assert.equal(mid.phases.length, 2, 'both phases present');
  const fe = mid.phases.find((p) => richestOf(p) === 'FE');
  const cu = mid.phases.find((p) => richestOf(p) === 'CU');
  assert.ok(Math.abs(fe.frac - 0.55) < 1e-9 && Math.abs(cu.frac - 0.45) < 1e-9, `fractions ${fe.frac} ${cu.frac}`);
});

test('colour ids are stable and fixed for a phase', () => {
  assert.equal(colourOfId('FCC_A1|FE'), colourOfId('FCC_A1|FE'));
  assert.notEqual(colourOfId('FCC_A1|FE'), colourOfId('FCC_A1|CU'));
  assert.notEqual(colourOfId('MARTENSITE'), colourOfId('TEMPERED_MARTENSITE'));
});
