// Alloy catalogue and eutectic-model tests. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALLOYS } from '../src/data/alloys.js';
import { SYSTEMS } from '../src/data/systems.js';
import { SOURCES } from '../src/data/sources.js';
import { eutecticState } from '../src/model/eutectic.js';

const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `expected ${a} ~ ${b}`);

test('every alloy points at a known system and only known sources', () => {
  for (const a of ALLOYS) {
    if (a.system) assert.ok(SYSTEMS[a.system], `${a.id}: unknown system ${a.system}`);
    for (const k of a.src) assert.ok(SOURCES[k], `${a.id}: unknown source ${k}`);
    assert.ok(['lit', 'memory', 'calc'].includes(a.status) || a.status === 'lit', `${a.id}: bad status`);
  }
});

test('alloy ids are unique and Fe-C bench loads are inside the diagram range', () => {
  const ids = ALLOYS.map((a) => a.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const a of ALLOYS) if (a.bench != null) assert.ok(a.bench >= 0 && a.bench <= 6.67, a.id);
});

test('invariant temperatures and compositions lie within each system range', () => {
  for (const [key, sys] of Object.entries(SYSTEMS)) {
    for (const inv of sys.invariants) {
      assert.ok(inv.T >= sys.Trange[0] && inv.T <= sys.Trange[1], `${key} ${inv.name}: T`);
      // x = 100 is a pure-component endpoint (e.g. pure Si in Al-Si), drawn off-axis by design.
      for (const x of inv.x) assert.ok((x >= sys.xRange[0] && x <= sys.xRange[1]) || x === 100, `${key} ${inv.name}: x=${x}`);
    }
  }
});

test('eutectic systems: eutectic lies below both melting points', () => {
  for (const [key, sys] of Object.entries(SYSTEMS)) {
    if (!sys.eutectic) continue;
    assert.ok(sys.eutectic.TE < sys.eutectic.TmA && sys.eutectic.TE < sys.eutectic.TmB, key);
  }
});

test('NIST Cu-Sn invariants match the table read on 2026-12-25', () => {
  const find = (name) => SYSTEMS.CuSn.invariants.find((i) => i.name === name);
  assert.equal(find('L + (Cu) -> beta').T, 796.0);
  assert.deepEqual(find('L + (Cu) -> beta').x, [14.30, 21.09, 26.75]);
  assert.equal(find('beta -> (Cu) + gamma').T, 585.9);
  assert.equal(find('Cu41Sn11 -> (Cu) + Cu3Sn').T, 348.1);
  assert.equal(find('L -> Cu6Sn5 + (Sn)').T, 226.8);
});

test('Sn-Pb lever rule at the eutectic: alpha fraction (97.5-x)/(97.5-19.2) below 183 C', () => {
  const sys = SYSTEMS.SnPb;
  const st = eutecticState(sys, 61.9, 182);
  const alpha = st.phases.find((p) => p.name === 'alpha').fraction;
  close(alpha, (97.5 - 61.9) / (97.5 - 19.2), 1e-9);
});

test('Sn-Pb: eutectic composition is liquid just above 183 C; 63/37 is liquid at 200 C', () => {
  assert.equal(eutecticState(SYSTEMS.SnPb, 61.9, 184).phases[0].fraction, 1);
  assert.equal(eutecticState(SYSTEMS.SnPb, 63, 200).region, 'liquid');
});

test('Al-Si eutectic solid is about 11.1 wt% pure Si below 577 C', () => {
  const st = eutecticState(SYSTEMS.AlSi, 12.6, 576);
  const si = st.phases.find((p) => p.name === 'Si').fraction;
  close(si, (12.6 - 1.65) / (100 - 1.65), 1e-9);
});

test('lever readouts sum to 1 across a grid, for eutectic systems', () => {
  for (const key of ['SnPb', 'AlSi']) {
    const sys = SYSTEMS[key];
    for (let x = sys.xRange[0]; x <= sys.xRange[1]; x += sys.xRange[1] / 40) {
      for (let T = sys.Trange[0]; T <= sys.Trange[1]; T += 5) {
        const st = eutecticState(sys, x, T);
        const s = st.phases.reduce((acc, p) => acc + p.fraction, 0);
        close(s, 1, 1e-9);
        for (const p of st.phases) assert.ok(p.fraction >= -1e-12 && p.fraction <= 1 + 1e-12, `${key} x=${x} T=${T}`);
      }
    }
  }
});
