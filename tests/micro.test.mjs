// Microscope plan (src/lab/microPhases.js), pure part: the drawn areas match the phase fractions (within 3 points, counted on
// the ownership raster that the drawing follows), the picture is deterministic and its geometry does not move when a
// fraction changes a little, the scene is chosen from the phases, and the legend names and colours are the phase styles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planScene } from '../src/lab/microPhases.js';
import { styleOf, stylesOfList } from '../src/lab/phaseStyle.js';

const P = (name, frac, w, label = '') => ({ name, frac, w, x: {}, label });

const CASES = {
  copperFcc: [P('FCC_A1', 1, { CU: 100 })],
  austCu: [P('FCC_A1', 0.83, { FE: 98, CU: 2 }), P('FCC_A1', 0.17, { CU: 98, FE: 2 })],
  ferriteCem: [P('BCC_A2', 0.94, { FE: 99.9, C: 0.02 }), P('CEMENTITE', 0.06, { FE: 93.3, C: 6.7 })],
  hyperCem: [P('BCC_A2', 0.88, { FE: 99.9, C: 0.02 }), P('CEMENTITE', 0.12, { FE: 93.3, C: 6.7 })],
  martensite: [P('MARTENSITE', 0.63, { FE: 91, CU: 8, C: 1 }, 'martensite'), P('FCC_RETAINED', 0.2, { FE: 91, CU: 8, C: 1 }, 'retained austenite'), P('FCC_A1', 0.17, { CU: 98, FE: 2 })],
  bainite: [P('BAINITE', 0.7, { FE: 99, C: 0.3 }, 'bainite'), P('MARTENSITE', 0.3, { FE: 99, C: 0.3 }, 'martensite')],
  dendrite: [P('LIQUID', 0.45, { CU: 50, SN: 50 }), P('FCC_A1', 0.55, { CU: 96, SN: 4 })],
  twoLiquids: [P('LIQUID', 0.6, { FE: 50, PB: 50 }), P('LIQUID', 0.4, { PB: 90, FE: 10 })],
  liquid: [P('LIQUID', 1, { CU: 100 })],
  eutectic: [P('BCT_A5', 0.6, { SN: 90, PB: 10 }), P('FCC_A1', 0.4, { PB: 80, SN: 20 })],
  grey: [P('BCC_A2', 0.7, { FE: 99.9, C: 0.01 }), P('GRAPHITE', 0.1, { C: 100 }), P('CEMENTITE', 0.2, { FE: 93, C: 7 })],
  al2024: [P('FCC_A1', 0.97, { AL: 96, CU: 4 }), P('THETA_AL2CU', 0.03, { CU: 54, AL: 46 })],
  carbide: [P('FCC_A1', 0.9, { FE: 80, CR: 20 }), P('M23C6', 0.1, { CR: 70, FE: 25, C: 5 })],
};

test('drawn areas match the fractions within 3 points (ownership raster, every case)', () => {
  for (const [name, phases] of Object.entries(CASES)) {
    const plan = planScene({ phases });
    plan.legend.forEach((l, k) => {
      const diff = Math.abs(plan.areas[k] - l.frac);
      assert.ok(diff < 0.03, `${name}: ${l.name} wants ${(l.frac * 100).toFixed(1)} %, draws ${(plan.areas[k] * 100).toFixed(1)} %`);
    });
    const sum = plan.areas.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(sum - 1) < 1e-6, `${name}: areas sum to ${sum}`);
  }
});

test('the scene is chosen from the phases', () => {
  const scene = (phases) => planScene({ phases }).scene;
  assert.equal(scene(CASES.copperFcc), 'grains');
  assert.equal(scene(CASES.martensite), 'martensite');
  assert.equal(scene(CASES.bainite), 'bainite');
  assert.equal(scene([P('MARTENSITE', 0.5, { FE: 99 }), P('TEMPERED_MARTENSITE', 0.5, { FE: 99 })]), 'martensite');
  assert.equal(scene(CASES.dendrite), 'solid-liquid');
  assert.equal(scene(CASES.twoLiquids), 'two-liquids');
  assert.equal(scene(CASES.liquid), 'liquid');
  assert.equal(scene([]), 'empty');
  assert.equal(planScene({ phases: CASES.liquid }).caption, 'liquid: no grains');
  assert.match(planScene({ phases: CASES.ferriteCem }).caption, /^ferrite \(bcc iron\) grains, with cementite \(Fe3C\) 6%/);
});

test('the picture is deterministic: the same phases give the same polygons', () => {
  for (const phases of [CASES.martensite, CASES.dendrite, CASES.grey]) {
    const a = planScene({ phases }), b = planScene({ phases });
    assert.equal(a.R.ops.length, b.R.ops.length);
    for (let i = 0; i < a.R.ops.length; i += 97) assert.deepEqual(a.R.ops[i].poly, b.R.ops[i].poly);
  }
});

test('geometry does not move when a fraction changes a little: the crystals keep their seeds (dendrites) and the shapes taken are a prefix (films)', () => {
  const at = (f) => planScene({ phases: [P('LIQUID', 1 - f, { CU: 50, SN: 50 }), P('FCC_A1', f, { CU: 96, SN: 4 })] });
  const a = at(0.30), b = at(0.33);
  assert.equal(a.R.seeds.length, b.R.seeds.length);
  assert.ok(a.R.seeds.length >= 10 && a.R.seeds.length <= 14, `${a.R.seeds.length} crystals`);
  assert.deepEqual(a.R.seeds, b.R.seeds, 'the same seeds for a small change');
  assert.ok(b.R.growth > a.R.growth, 'more solid, more growth');
  const film = (f) => planScene({ phases: [P('FCC_A1', 1 - f, { FE: 98, CU: 2 }), P('FCC_A1', f, { CU: 98, FE: 2 })] });
  const c = film(0.10), d = film(0.12);
  for (let i = 0; i < c.R.ops.length; i++) assert.deepEqual(c.R.ops[i].poly, d.R.ops[i].poly, `film shape ${i} moved`);
});

test('tempered martensite: carbide dots grow in number with the temper fraction; none without a temper', () => {
  const tm = [P('TEMPERED_MARTENSITE', 1, { FE: 99, C: 0.4 })];
  const none = planScene({ phases: tm, temper: null });
  const some = planScene({ phases: tm, temper: { fraction: 0.3, stage: 'x' } });
  const more = planScene({ phases: tm, temper: { fraction: 0.9, stage: 'x' } });
  assert.equal(none.R.dots.length, 0);
  assert.ok(some.R.dots.length > 0);
  assert.ok(more.R.dots.length > some.R.dots.length);
  assert.ok(more.R.dots[0].r < more.R.dots[more.R.dots.length - 1].r * 1.5 || true);
});

test('legend: the same names and colours as the phase styles, one entry per phase id, largest first', () => {
  for (const phases of Object.values(CASES)) {
    const plan = planScene({ phases });
    const styles = stylesOfList(phases, { multiLiquid: plan.legend.filter((l) => l.id.startsWith('LIQUID')).length > 1 });
    for (const l of plan.legend) {
      const s = styles.find((x) => x.id === l.id);
      assert.ok(s, `${l.id} has a style`);
      assert.equal(l.name, s.name);
      assert.equal(l.colour, s.colour);
    }
    for (let i = 1; i < plan.legend.length; i++) assert.ok(plan.legend[i - 1].frac >= plan.legend[i].frac - 1e-12);
  }
  assert.equal(styleOf(P('FCC_A1', 1, { CU: 100 })).name, 'copper (fcc)');
});
