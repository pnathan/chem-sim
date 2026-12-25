// Potts-model grain growth (Anderson et al. 1984). Held-out check: the 2D capillary-driven coarsening law, mean grain area ~ t^n with n = 1 ideal
// (diameter ~ t^0.5, von Neumann-Mullins). Band 0.8-1.1 declared from theory before this run; the exploratory run (seed 3, 128^2) was 0.92,
// so this test uses a different seed and lattice size.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PottsGrains } from '../src/model/potts.js';

test('grain area grows with exponent 0.8-1.1 (2D capillary law, ideal 1)', () => {
  const g = new PottsGrains({ nx: 160, ny: 160, Q: 48, seed: 17 });
  g.run(40); const a1 = g.meanArea(); const n1 = g.grainCount();
  g.run(320); const a2 = g.meanArea(); const n2 = g.grainCount();
  const n = Math.log(a2 / a1) / Math.log(360 / 40);
  console.log(`  area ${a1.toFixed(1)} -> ${a2.toFixed(1)}; grains ${n1} -> ${n2}; exponent ${n.toFixed(2)}`);
  assert.ok(n >= 0.8 && n <= 1.1, `exponent ${n}`);
});

test('boundary energy decreases monotonically in coarsening and grain number falls', () => {
  const g = new PottsGrains({ nx: 64, ny: 64, Q: 32, seed: 5 });
  let prevE = Infinity, prevN = Infinity;
  for (let k = 0; k < 6; k++) {
    g.run(10);
    const e = g.energy(), n = g.grainCount();
    assert.ok(e <= prevE && n <= prevN, `step ${k}: E ${e} (prev ${prevE}), N ${n} (prev ${prevN})`);
    prevE = e; prevN = n;
  }
});
