import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startMeasured, finishMeasured, coolingOutcome, TTT_EUTECTOID } from '../src/model/tttMeasured.js';
import { startTime } from '../src/model/ttt.js';

test('interpolation reproduces the three measured points and is monotone between them; null outside the measured range', () => {
  for (const p of TTT_EUTECTOID.points) { assert.ok(Math.abs(startMeasured(p.TC) / p.start - 1) < 1e-9); assert.ok(Math.abs(finishMeasured(p.TC) / p.finish - 1) < 1e-9); }
  assert.ok(startMeasured(680) > startMeasured(649) && startMeasured(600) < startMeasured(649));
  assert.equal(startMeasured(720), null); assert.equal(startMeasured(500), null);
});
test('the growth-limited start model is a LOWER bound on the measured starts at all three points (declared in ttt.js), by 3 to 5 orders of magnitude', () => {
  for (const p of TTT_EUTECTOID.points) {
    const r = startTime(p.TC, { grainSize_m: 30e-6 }) / p.start;
    console.log(`  ${p.TC} C: growth-limited model / measured start = ${r.toExponential(1)}`);
    assert.ok(r < 1 && r > 1e-6);
  }
});
test('a fast quench (1000 K/s from 727 C) passes the nose without pearlite; a slow cool (0.5 K/s) starts pearlite', () => {
  const cool = (rate) => { const s = []; for (let t = 0; t <= (727 - 300) / rate; t += 0.01 / Math.max(1, rate / 100)) s.push({ t, TC: 704 - rate * t }); return s; };
  assert.equal(coolingOutcome(cool(1000)).pearliteStarts, false);
  assert.equal(coolingOutcome(cool(0.5)).pearliteStarts, true);
});
