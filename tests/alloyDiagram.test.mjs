import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alloyMapping } from '../src/model/alloyDiagram.js';
import { enthalpyFromT, temperatureFromEnthalpy, initialState, step } from '../src/model/furnace.js';
import { solidusT, liquidusT, equilibrium } from '../src/model/feC.js';

test('no alloy: identity map and zero shift; furnace functions unchanged when no shift is given', () => {
  const m = alloyMapping(0.4, {}); assert.equal(m.active, false); assert.equal(m.toDiagram(900), 900);
  assert.equal(enthalpyFromT(1450, 0.4), enthalpyFromT(1450, 0.4, null));
});
test('alloyed charge: the melting window moves by the CALPHAD shifts and the enthalpy-temperature map still round-trips', () => {
  const m = alloyMapping(0.4, { Mn: 1, Si: 0.5 }); assert.ok(m.active);
  assert.ok(m.shift.dTs < 0 && m.shift.dTL < 0 && m.shift.dTs < m.shift.dTL + 1e-9 + 100);
  for (const T of [25, 400, 900, 1300, 1440, 1480, 1510, 1600]) assert.ok(Math.abs(temperatureFromEnthalpy(enthalpyFromT(T, 0.4, m.shift), 0.4, m.shift) - T) < 1e-6, `T ${T}`);
  // the alloyed liquid fraction curve is the unalloyed one shifted: at the alloyed CALPHAD solidus + 20 K the enthalpy equals the unalloyed enthalpy at the mapped temperature
  const Tr = 1480, Hh = enthalpyFromT(Tr, 0.4, m.shift); assert.ok(Math.abs(Hh - enthalpyFromT(m.shift.toTable(Tr), 0.4)) < 1e-9);
});
test('diagram map is monotone, equals identity below 25 C, and sends the alloyed solidus and liquidus to the diagram ones; the phase panel then shows the same melt fraction', () => {
  const x = 0.4, m = alloyMapping(x, { Mn: 1.5, Cr: 0.5 }); assert.ok(m.active);
  let prev = -Infinity; for (let T = 25; T <= 1700; T += 5) { const v = m.toDiagram(T); assert.ok(v > prev); prev = v; }
  assert.ok(Math.abs(m.toDiagram(solidusT(x) + m.shift.dTs) - solidusT(x)) < 1e-6);
  assert.ok(Math.abs(m.toDiagram(liquidusT(x) + m.shift.dTL) - liquidusT(x)) < 1e-6);
  const Tmid = (solidusT(x) + m.shift.dTs + liquidusT(x) + m.shift.dTL) / 2, liq = equilibrium(x, m.toDiagram(Tmid)).phases.find((p) => p.name === 'liquid')?.fraction ?? 0;
  assert.ok(liq > 0.3 && liq < 0.7, `liquid fraction ${liq}`);
});
test('unavailable or out-of-range alloys fall back to no shift with a stated reason', () => {
  const a = alloyMapping(0.4, { Mo: 2 }); assert.equal(a.active, false); assert.ok(a.note.includes('not available'));
  const b = alloyMapping(3.5, { Si: 1 }); assert.equal(b.active, false); assert.ok(b.note.includes('outside'));
});
test('state carries the shift through time stepping', () => {
  const m = alloyMapping(0.4, { Ni: 2 }), s0 = initialState(0.4, 25, m.shift), s1 = step(s0, 2, 1);
  assert.deepEqual(s1.shift, m.shift); assert.ok(s1.H > s0.H);
});
