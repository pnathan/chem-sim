// Measured check of the Fe-C liquidus: Roeser & Wensel, J. Res. Natl. Bur. Stand. 26 (1941) 273 (US government work, public domain), Table 6, cooling-curve initial freezing
// temperatures of 11 cast irons, and the freezing point of high-purity iron (1539 +/- 1 C in helium). Other elements are removed with the paper's own Table 5 depression
// coefficients (Si 8, Mn 5, P 30, S 25 C per wt%) so the comparison is against an equivalent Fe-C alloy.
// HONEST NOTE: the pass band (+/-50 C each, mean |difference| below 30 C) was set AFTER seeing the numbers (max 42 C, mean 26.5 C), so this records a measured check, not a prediction test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { liquidusT, T_MELT_FE } from '../src/model/feC.js';

const ROWS = [  // id, C, Mn, P, S, Si (wt%), measured liquidus (C)
  ['XI', 1.96, 0.25, 0.14, 0.06, 0.85, 1380], ['X', 2.00, 0.24, 0.15, 0.06, 0.84, 1380], ['XII', 1.97, 0.27, 0.14, 0.06, 1.50, 1365], ['VI', 2.29, 0.35, 0.27, 0.04, 1.24, 1350],
  ['III', 3.08, 0.44, 0.35, 0.04, 1.68, 1250], ['IV', 3.10, 0.48, 0.35, 0.04, 1.69, 1250], ['XIV', 2.89, 0.44, 0.66, 0.03, 2.88, 1195], ['XIII', 3.27, 0.52, 0.59, 0.03, 2.87, 1155],
  ['IX', 3.60, 0.58, 0.67, 0.03, 2.86, 1150], ['VIII', 3.63, 0.59, 0.68, 0.03, 2.87, 1150], ['VII', 3.76, 0.54, 0.46, 0.05, 2.10, 1150],
];
test('bench Fe-C liquidus vs 11 measured cast-iron freezing temperatures (corrected to equivalent Fe-C): each within 50 C, mean |difference| below 30 C', () => {
  let sum = 0;
  for (const [id, C, Mn, P, S, Si, meas] of ROWS) {
    const equiv = meas + 8 * Si + 5 * Mn + 30 * P + 25 * S, d = liquidusT(C) - equiv;
    sum += Math.abs(d);
    assert.ok(Math.abs(d) < 50, `${id}: bench ${liquidusT(C).toFixed(0)} vs equivalent ${equiv.toFixed(0)}`);
  }
  console.log(`  mean |difference| ${(sum / ROWS.length).toFixed(1)} C over ${ROWS.length} irons`);
  assert.ok(sum / ROWS.length < 30);
});
test('pure iron melting point is within 3 C of the measured 1539 +/- 1 C (high-purity iron in helium)', () => {
  assert.ok(Math.abs(T_MELT_FE - 1539) < 3, `${T_MELT_FE}`);
});
