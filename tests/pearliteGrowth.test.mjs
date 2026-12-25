// Pearlite growth law vs measured growth rates, eutectoid Fe-C steel.
// Data: DIGITISED from Seo, Bhadeshia & Suh (2015), Fig. 3 (Brown & Ridley 1969; Frye et al. 1953), pixel accuracy
// roughly +/-0.03 decade in rate and +/-1 K. Axes calibrated from tick marks (159 px per decade; 1.675 px per K).
// Band declared BEFORE running: model/measured within a factor of 3 in either direction.
// Independence: Seo's D_B was fitted to Frye's rates, so the Frye points are NOT held out for D_B; Brown & Ridley are.
// The two corrections applied before the final run (lever-rule lamellar thicknesses, atom-fraction compositions) were identified as
// known errors by an Opus review BEFORE the data were compared, and have no free parameters; the first run (before them) was
// 5-8x low at every point and is recorded in the commit message.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { growthRate, RHO_CEMENTITE, RHO_FERRITE, cementiteVolumeFraction } from '../src/model/pearlite.js';
import { dPrimeM2s } from '../src/model/carbonDiffusion.js';
import { pearliteSpacingUm } from '../src/model/pearliteSpacing.js';
import { ELEMENTS } from '../src/data/elements.js';

const BROWN_RIDLEY = [[984.5, 0.111], [974.3, 0.426], [957.0, 1.59], [946.9, 2.19], [939.1, 2.49], [927.8, 2.72], [920.0, 3.33]];
const FRYE = [[980.3, 0.203], [977.3, 0.253], [962.4, 1.14], [931.9, 3.28], [912.2, 3.95], [891.3, 5.29], [865.6, 5.37]];
const T_E_K = 727 + 273.15;

function ratio(TK, v) {
  const dT = T_E_K - TK, S = pearliteSpacingUm(dT) * 1e-6;
  return growthRate({ TC: TK - 273.15, S, DV: dPrimeM2s(TK) }) / (v * 1e-5);
}

for (const [name, set, note] of [['Brown & Ridley', BROWN_RIDLEY, 'not used to fit D_B'], ['Frye', FRYE, 'used to fit D_B (consistency)']]) {
  test(`growth rate vs ${name} (${note}): within a factor of 3`, () => {
    for (const [TK, v] of set) {
      const r = ratio(TK, v);
      console.log(`  ${name} T=${TK} K  measured ${(v * 1e-5).toExponential(2)} m/s  model/measured = ${r.toFixed(2)}`);
      assert.ok(r >= 1 / 3 && r <= 3, `${name} ${TK} K: ratio ${r.toFixed(2)}`);
    }
  });
}

test('the model tracks the measured trend: growth rises with undercooling over the Brown & Ridley range', () => {
  const m = BROWN_RIDLEY.map(([TK]) => ratio(TK, 1) * 1);    // proportional to the model rate
  for (let i = 1; i < m.length; i++) assert.ok(m[i] > m[i - 1], 'model growth rate should increase as T falls over this range');
});

// Crystal-data checks: the cementite cell and the bcc cell reproduce the known densities (independent of the growth data).
test('crystal data reproduce known densities: ferrite = table value, cementite about 7.69 g/cm3', () => {
  assert.ok(Math.abs(RHO_FERRITE - ELEMENTS.Fe.density_kgm3 / 1000) / (ELEMENTS.Fe.density_kgm3 / 1000) < 0.002);
  assert.ok(Math.abs(RHO_CEMENTITE - 7.69) < 0.05, `cementite ${RHO_CEMENTITE}`);
  assert.ok(Math.abs(cementiteVolumeFraction() - 0.113) < 0.003);
});
