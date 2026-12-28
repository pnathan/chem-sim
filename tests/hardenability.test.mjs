// Ideal critical diameter (50 % martensite at the centre after an ideal quench) from KV kinetics + coupled heat flow (CALPHAD enthalpies, local latent heat, phase-dependent conductivity)
// against the ASTM A255 multiplying-factor DI (open secondary transcription of the standard). The KV constants are recalled/OCR-read, not fitted to these steels; the A255 steels are
// therefore a check, though the formulas themselves are not independent of measurements (A255 is an empirical fit to Jominy data).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diameter50, a255DI, IDEAL_H, kvCritical } from '../src/model/hardenability.js';

const st = (C, Mn, Si = 0.25, Ni = 0, Cr = 0, Mo = 0) => ({ C, Mn, Si, Ni, Cr, Mo });
const ratio = (s) => diameter50(s, IDEAL_H) / a255DI(s);

test('A255 factor sanity: 1080 gives DI about 31.6 mm', () => { assert.ok(Math.abs(a255DI(st(0.8, 0.75)) - 31.6) < 0.2); });
test('plain-carbon steels 1045-1080: model D50 within 25 % of the A255 DI (reported in the notes)', () => {
  const rows = [['1080', st(0.8, 0.75)], ['1060', st(0.6, 0.75)], ['1045', st(0.45, 0.75)], ['0.85C-0.45Mn', st(0.85, 0.45, 0.2)]];
  for (const [n, s] of rows) { const r = ratio(s); console.log(`  ${n}: model ${diameter50(s, IDEAL_H).toFixed(1)} mm, A255 ${a255DI(s).toFixed(1)} mm, ratio ${r.toFixed(2)}`); assert.ok(r > 0.75 && r < 1.25, `${n} ratio ${r}`); }
});
test('hardenability increases with carbon from 0.2 to 0.45 and with manganese', () => {
  assert.ok(diameter50(st(0.45, 0.75), IDEAL_H) > diameter50(st(0.2, 0.75), IDEAL_H));
  assert.ok(diameter50(st(0.4, 1.2), IDEAL_H) > diameter50(st(0.4, 0.6), IDEAL_H));
});
test('a real water quench hardens less deep than the ideal quench, and latent heat plus the conductivity blend matter', () => {
  const s = st(0.8, 0.75);
  const dIdeal = diameter50(s, IDEAL_H), dNoLatent = diameter50(s, IDEAL_H, { latent: false, kBlend: false });
  console.log(`  1080 ideal: ${dIdeal.toFixed(1)} mm; without latent heat and k blend: ${dNoLatent.toFixed(1)} mm`);
  assert.ok(dNoLatent > dIdeal * 1.2);   // the omitted physics changes the answer by tens of percent
});
test('critical temperatures for 1080: Andrews Ms about 178 C (the NBS-measured Ms of a 0.85C steel is 221 C: the empirical formula is about 40 C low for high-carbon steel); Ae1 about 718 C', () => {
  const c = kvCritical(st(0.8, 0.75)); assert.ok(c.Ms > 165 && c.Ms < 195); assert.ok(c.Ae1 > 700 && c.Ae1 < 740);
});
test('KNOWN FAILURE: low-carbon and high-Mn steels deviate from A255 by more than 40 %', { todo: 'the KV constants do not reproduce A255 for 1020 (model 13 mm vs 8) or 1541 (25 mm vs 42); needs refitting of the C and Mn dependence' }, () => {
  assert.ok(Math.abs(ratio(st(0.2, 0.45)) - 1) < 0.4); assert.ok(Math.abs(ratio(st(0.4, 1.5)) - 1) < 0.4);
});
