// Module worker: computes equilibrium paths for the lab (see docs/ONE_LAB.md, section 4).
// Request:  { id, n: {EL: mol, ...}, T1?, T0?, dT?, suspend? }     (id is a number; larger = newer)
// Reply:    { id, progress }  while running, then { id, path } or { id, error }.
// A request superseded by a newer id stops between temperatures and posts nothing.

import { createSolver } from './equilibrium.js';
import { computePath } from './path.js';

const solverReady = (async () => {
  const url = new URL('../data/calphad/thermo.json', import.meta.url);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`thermo.json: HTTP ${res.status}`);
  return createSolver(await res.json());
})();

let latestId = -Infinity;

self.onmessage = async (ev) => {
  const req = ev.data;
  const id = req.id;
  if (id > latestId) latestId = id;
  let lastProgress = -1;
  try {
    const solver = await solverReady;
    const path = await computePath(solver, req.n, {
      T0: req.T0,
      T1: req.T1,
      dT: req.dT,
      suspend: req.suspend,
      isStale: () => id < latestId,
      onProgress: (p) => {
        if (p - lastProgress >= 0.05) {
          lastProgress = p;
          self.postMessage({ id, progress: p });
        }
      },
    });
    if (path === null) return;
    self.postMessage({ id, path });
  } catch (e) {
    self.postMessage({ id, error: String((e && e.message) || e) });
  }
};
