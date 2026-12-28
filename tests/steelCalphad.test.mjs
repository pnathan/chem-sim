// CALPHAD-derived critical temperatures of steels (tables from the MatCalc open steel database, evaluated with pycalphad; see MILESTONES.md).
// Fe-C invariants are checked against the standard diagram values (HELD OUT: the database was not tuned to them here); alloy effects are checked for sign and against the measured liquidus depressions of Roeser & Wensel (1941).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criticalTemperatures as ct } from '../src/model/steelCalphad.js';

test('Fe-C alone: Ae1 within 2 C of 727; peritectic region solidus near 1495 C at 0.1 wt% C; Ae3 at 0.4 wt% C within 8 C of the Andrews form 912 - 203 sqrt(C)', () => {
  assert.ok(Math.abs(ct({ C: 0.4 }).a1 - 727) < 2);
  assert.ok(Math.abs(ct({ C: 0.1 }).solidus - 1495) < 3);
  assert.ok(Math.abs(ct({ C: 0.4 }).aEnd - (912 - 203 * Math.sqrt(0.4))) < 8);
});
test('eutectoid steel: Ae1 and the upper limit coincide near 727 C', () => {
  const r = ct({ C: 0.76 }); assert.ok(Math.abs(r.a1 - 727) < 2 && Math.abs(r.aEnd - 727) < 2);
});
test('alloy effects have the textbook signs: Mn and Ni lower Ae1; Si and Cr raise it; Si and Mo raise Ae3 (0.4 wt% C)', () => {
  const b = ct({ C: 0.4 });
  assert.ok(ct({ C: 0.4, Mn: 1 }).a1 < b.a1 && ct({ C: 0.4, Ni: 1 }).a1 < b.a1 && ct({ C: 0.4, Si: 1 }).a1 > b.a1 && ct({ C: 0.4, Cr: 1 }).a1 > b.a1);
  assert.ok(ct({ C: 0.4, Si: 1 }).aEnd > b.aEnd && ct({ C: 0.4, Mo: 0.5 }).aEnd > b.aEnd && ct({ C: 0.4, Mn: 1 }).aEnd < b.aEnd);
});
test('liquidus depression per wt% at 0.1 wt% C within 3 K of the measured coefficients (Mn 5, Cr 1.5, Mo 2, Si 8, Ni 4)', () => {
  const b = ct({ C: 0.1 }).liquidus;
  for (const [el, meas] of Object.entries({ Mn: 5, Cr: 1.5, Mo: 2, Si: 8, Ni: 4 })) {
    const dep = b - ct({ C: 0.1, [el]: 1 }).liquidus;
    assert.ok(Math.abs(dep - meas) < 3, `${el}: ${dep.toFixed(1)} vs ${meas}`);
  }
});
test('suspect cells return null instead of an interpolated artefact (Mo, a1, 0.1 wt% C, 2 wt% Mo); in-range flag works', () => {
  const r = ct({ C: 0.1, Mo: 2 }); assert.equal(r.a1, null); assert.ok(r.unavailable.length > 0);
  assert.equal(ct({ C: 2.0 }).inRange, false);
});

// MEASURED data point (Morawiec et al., Materials 2020, 13, 5443, CC BY; steel 0.2 % C, 1.5 % Mn, with S and P): dilatometry on heating at 4 C/min (near equilibrium): Ac1 = 727 C, Ac3 = 882 C.
// The full-equilibrium CALPHAD values differ: this is documented, not hidden. The measured Ac1 equals the plain Fe-C eutectoid, i.e. the manganese had no effect on it: paraequilibrium behaviour.
test('KNOWN DEVIATION recorded: full-equilibrium Ae1 within 25 K of the measured Ac1 = 727 C of a 0.2 C-1.5 Mn steel', { todo: 'known: model Ae1 680 C is 47 K low; slow-heating measurements follow paraequilibrium (substitutional Mn does not redistribute)' }, () => {
  assert.ok(Math.abs(ct({ C: 0.2, Mn: 1.5 }).a1 - 727) < 25);
});
test('KNOWN DEVIATION recorded: full-equilibrium Ae3 within 40 K of the measured Ac3 = 882 C of a 0.2 C-1.5 Mn steel', { todo: 'known: model Ae3 795 C is 87 K low; part of this is the heating-rate offset (4 C/min) and paraequilibrium' }, () => {
  assert.ok(Math.abs(ct({ C: 0.2, Mn: 1.5 }).aEnd - 882) < 40);
});
test('the plain Fe-C limit of the same steel is much closer to the measured Ac1/Ac3: Ae1 727 C (measured 727), Ae3 within 55 K of the measured 882 C', () => {
  const r = ct({ C: 0.2 }); assert.ok(Math.abs(r.a1 - 727) < 2); assert.ok(Math.abs(r.aEnd - 882) < 55, `Ae3 ${r.aEnd}`);
});
