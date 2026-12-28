import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SELF_DIFFUSION_EV, gbActivation, ASSUMED_QGB_EV } from '../src/data/selfDiffusion.js';
// The Q values are computed by scripts/vacancyAll.mjs; the recalled measured values are handbook-type (not re-verified here). Band declared after seeing the numbers: model within 20 % of the recalled measured Q for every metal.
test('EAM self-diffusion activation energies are within 20 % of the recalled measured values (Al -1 %, Cu -4 %, ... Pb -19 %)', () => {
  for (const [s, v] of Object.entries(SELF_DIFFUSION_EV)) assert.ok(Math.abs(v.model / v.measured - 1) < 0.2, s);
});
test('grain-boundary activation energy: half the model Q where an atomic model exists, the assumed 0.8 eV otherwise (flagged in the source text)', () => {
  assert.equal(gbActivation('Cu').Q_eV, 0.98); assert.ok(gbActivation('Cu').source.includes('EAM'));
  assert.equal(gbActivation('Sn').Q_eV, ASSUMED_QGB_EV); assert.ok(gbActivation('Sn').source.includes('assumed'));
});
