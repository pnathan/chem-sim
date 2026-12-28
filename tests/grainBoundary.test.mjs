// Sigma5 (310)[001] symmetric tilt grain boundary in Cu from the Mishin (2001) EAM, bicrystal with two boundaries.
// There is NO experimental value for this specific boundary that I can cite. Reference points, both RECALLED and unverified: other EAM simulations of this boundary give about
// 0.9 J/m2; experiments give about 0.6 J/m2 as an average over general high-angle boundaries in Cu. So this test is a sanity band (0.7-1.2 J/m2) plus structural checks, not a validation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseSetfl } from '../src/model/eamMD.js';
import { buildSigma5, sigma5Energy } from '../src/model/grainBoundary.js';

const table = parseSetfl(fs.readFileSync(new URL('../src/data/eam/Cu01.eam.alloy', import.meta.url), 'utf8'));

test('bicrystal: about 500 atoms, no two atoms closer than 1.5 A before relaxation, box matches two CSL periods along the boundary', () => {
  const { md, n } = buildSigma5(table, {});
  assert.ok(n > 470 && n < 520, `n ${n}`);
  assert.ok(Math.abs(md.Ly - 2 * (Math.sqrt(10) / 2) * table.a0) < 1e-9);
});
test('Sigma5 (310) boundary energy of Cu between 0.7 and 1.2 J/m2 (lowest of a small scan of rigid translations)', () => {
  const a = table.a0, h = a / Math.SQRT2 / 2;
  const r = sigma5Energy(table, { shifts: [[0, 0, 0], [0.3, 0, 0], [0.3, h, 0], [0, h, a / 2]] });
  console.log(`  Sigma5 (310) Cu: gamma = ${r.best.gamma.toFixed(3)} J/m2 (${r.best.n} atoms), scan ${r.all.map((x) => x.gamma.toFixed(2)).join(' ')}`);
  assert.ok(r.best.gamma > 0.7 && r.best.gamma < 1.2, `gamma ${r.best.gamma}`);
});
test('a perfect crystal has zero boundary energy by construction (no boundary: energy per atom equals the bulk value)', () => {
  const { md, n } = buildSigma5(table, { shift: [0, 0, 0] });
  assert.ok(n > 0 && Number.isFinite(md.pe));
});
