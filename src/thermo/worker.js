// Module worker: computes equilibrium paths for the lab (see docs/ONE_LAB.md, section 4 and src/thermo/path.js).
// Request:  { id, n: {EL: mol, ...}, suspend?, T0?, dT?, T1?, budgetMs? }   (id is a number; larger = newer)
// Reply:    { id, progress }                        while running
//           { id, path, partial: true }             a usable path before the final one (refined: false, then true)
//           { id, path, partial: false }            the finished path (cached: true when it came from the cache)
//           { id, error }
// A request superseded by a newer id stops at its next yield and posts nothing more.
// The last 30 finished paths are cached by normalised composition: a repeat, or the same mixture in other amounts, is instant.

import { createSolver } from './equilibrium.js';
import { computePath, pathKey } from './path.js';

const CACHE_MAX = 30;

const solverReady = (async () => {
  const url = new URL('../data/calphad/thermo.json', import.meta.url);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`thermo.json: HTTP ${res.status}`);
  return createSolver(await res.json());
})();

let latestId = -Infinity;
const cache = new Map();   // key -> finished path (insertion order = recency)

// The same mixture in other amounts: an extensive path, so H scales with the total moles and T and the phases do not change.
// The composition is taken exactly from the request (the cache key only rounds it).
function fitToRequest(path, n) {
  const have = Object.values(path.n).reduce((a, b) => a + b, 0);
  const want = Object.values(n).reduce((a, b) => a + b, 0);
  const k = have > 0 ? want / have : 1;
  return { ...path, n: { ...n }, H: path.H.map((h) => h * k), cached: true };
}

function remember(key, path) {
  cache.delete(key);
  cache.set(key, path);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
}

self.onmessage = async (ev) => {
  const req = ev.data || {};
  const id = req.id;
  if (typeof id !== 'number') return;
  if (id > latestId) latestId = id;
  const isStale = () => id < latestId;
  let lastProgress = -1;
  try {
    const solver = await solverReady;
    if (isStale()) return;
    const suspend = req.suspend ?? [];
    const key = pathKey(req.n, suspend);
    const hit = cache.get(key);
    if (hit) {
      cache.delete(key);
      cache.set(key, hit);                       // recency
      self.postMessage({ id, path: fitToRequest(hit, req.n), partial: false });
      return;
    }
    const path = await computePath(solver, req.n, {
      T0: req.T0,
      dT: req.dT,
      T1: req.T1,
      suspend,
      isStale,
      budgetMs: req.budgetMs,
      onPartial: (p) => {
        if (!isStale()) self.postMessage({ id, path: p, partial: true });
      },
      onProgress: (p) => {
        if (p - lastProgress >= 0.05) {
          lastProgress = p;
          self.postMessage({ id, progress: p });
        }
      },
    });
    if (path === null) return;
    if (path.complete) remember(key, path);
    self.postMessage({ id, path, partial: false });
  } catch (e) {
    self.postMessage({ id, error: String((e && e.message) || e) });
  }
};
