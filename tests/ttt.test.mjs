// Growth-limited pearlite start model: structural and bound checks only. It is a LOWER BOUND on start time (instant nucleation),
// not a prediction; see src/model/ttt.js. The nose-time order of magnitude (about 1 s) is a RECALLED value for eutectoid steels.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTime, growthAt, additivityStart, linearCooling } from '../src/model/ttt.js';

test('no growth, so no start, at or above the eutectoid', () => {
  assert.equal(growthAt(727), 0);
  assert.equal(startTime(730), Infinity);
});

test('C-curve: start time has a minimum (the nose) between 500 and 650 C', () => {
  let best = { t: Infinity, T: 0 };
  for (let T = 720; T >= 400; T -= 5) { const t = startTime(T); if (t < best.t) best = { t, T }; }
  assert.ok(best.T >= 500 && best.T <= 650, `nose at ${best.T} C`);
  assert.ok(startTime(700) > best.t && startTime(430) > best.t, 'both sides of the nose are slower');
});

test('lower bound: the model nose start time is below the recalled real value of about 1 s', () => {
  let tmin = Infinity;
  for (let T = 720; T >= 400; T -= 5) tmin = Math.min(tmin, startTime(T));
  assert.ok(tmin < 1, `nose start ${tmin} s should be a lower bound (< ~1 s)`);
});

test('additivity: faster cooling starts at a lower temperature; an isothermal path reproduces the isothermal start time', () => {
  const starts = [0.5, 5, 50, 500].map((r) => additivityStart(linearCooling(800, r, 300, Math.max(0.001, 0.5 / r))));
  for (const s of starts) assert.ok(s.started);
  for (let i = 1; i < starts.length; i++) assert.ok(starts[i].TC < starts[i - 1].TC, 'start T should fall as cooling speeds up');
  const T = 600, ts = startTime(T), path = [];
  for (let t = 0; t <= 2 * ts; t += ts / 200) path.push({ t, TC: T });
  const r = additivityStart(path);
  assert.ok(Math.abs(r.t - ts) / ts < 0.01, `isothermal additivity ${r.t} vs ${ts}`);
});
