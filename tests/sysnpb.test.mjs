// Consistency of the Sn-Pb diagram used by the app against the NIST calculated invariant (calc, not measured).
// Band declared before running: +/-1.5 C and +/-1 wt%.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SYSTEMS } from '../src/data/systems.js';

const NIST = { T: 182.2, xL: 62.13, xA: 18.91, xB: 96.59 };

test('Sn-Pb eutectic invariants agree with the NIST calculated values within the declared band', () => {
  const e = SYSTEMS.SnPb.eutectic;
  const rows = [
    ['TE (C)', e.TE, NIST.T, 1.5],
    ['xE (wt% Sn)', e.xE, NIST.xL, 1],
    ['alpha max (wt% Sn)', e.xAlphaMax, NIST.xA, 1],
    ['beta min (wt% Sn)', e.xBetaMin, NIST.xB, 1],
  ];
  for (const [name, ours, ref, band] of rows) {
    console.log(`  ${name}: app ${ours}  NIST calc ${ref}  diff ${(ours - ref).toFixed(2)}`);
    assert.ok(Math.abs(ours - ref) <= band, `${name}: diff ${(ours - ref).toFixed(2)} outside +/-${band}`);
  }
});
