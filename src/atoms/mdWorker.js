// Web Worker: runs the live atoms simulation and streams positions about 30 times per second.
import { Sim } from './sim.js';
import { fetchReader } from './potentials.js';

const sim = new Sim({ read: fetchReader });
let paused = false, hidden = false, slow = false, timer = null, last = performance.now(), error = null;

function loop() {
  timer = null;
  const start = performance.now();
  const dtView = Math.min(0.25, (start - last) / 1000);
  last = start;
  if (!paused && !hidden && sim.cell) {
    try {
      let cap = sim.busy() ? 48 : 12;
      if (slow) cap = Math.max(1, Math.round(cap / 4));
      // run in small chunks so that one frame never takes much more than 30 ms
      let done = 0;
      const t0 = performance.now();
      const chunk = Math.min(4, cap);
      while (done < cap && performance.now() - t0 < 26) { const k = Math.min(chunk, cap - done); sim.tick(k, done === 0 ? (slow ? 0.25 : 1) * dtView : 0); done += k; }   // animations follow the clock on the wall, not the step count
    } catch (e) { error = String(e?.stack ?? e); sim.cell = null; }
  }
  post();
  timer = setTimeout(loop, Math.max(0, 33 - (performance.now() - start)));
}

function post() {
  const snap = sim.snapshot();
  const msg = { type: 'frame', info: sim.info(), timePs: sim.timePs, fade: sim.fade, error };
  if (snap) Object.assign(msg, snap);
  self.postMessage(msg, snap ? [snap.pos.buffer, snap.order.buffer, snap.el.buffer] : []);
}

self.onmessage = async (ev) => {
  const m = ev.data;
  if (m.type === 'state') {
    try { error = null; await sim.apply(m.state); } catch (e) { error = String(e?.stack ?? e); }
  } else if (m.type === 'pause') paused = m.value;
  else if (m.type === 'hidden') hidden = m.value;
  else if (m.type === 'slow') slow = m.value;
  if (timer === null) { last = performance.now(); loop(); }
};
