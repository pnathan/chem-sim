// Cementite cell: stoichiometry and bond-length sanity (not a validation against measured data).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expandCell, CEMENTITE } from '../src/model/cementite.js';
import { latticeAt } from '../src/model/materialState.js';

test('cell stoichiometry: 12 Fe and 4 C per Pnma cell', () => {
  const c = expandCell();
  assert.equal(c.Fe.length, 12);
  assert.equal(c.C.length, 4);
});

test('nearest-neighbour distances are chemically sensible (periodic)', () => {
  const c = expandCell();
  const cell = [CEMENTITE.a_pm, CEMENTITE.b_pm, CEMENTITE.c_pm];
  const dist = (p, q) => Math.sqrt([0, 1, 2].reduce((s, i) => { let d = p[i] - q[i]; d -= Math.round(d); return s + (d * cell[i]) ** 2; }, 0));
  const all = [...c.Fe.map((a) => ({ el: 'Fe', p: a.p })), ...c.C.map((a) => ({ el: 'C', p: a.p }))];
  let minFeFe = Infinity, minFeC = Infinity, minCC = Infinity;
  for (let i = 0; i < all.length; i++) for (let j = 0; j < all.length; j++) {
    if (i === j) continue;
    const d = dist(all[i].p, all[j].p);
    const key = all[i].el + all[j].el;
    if (key === 'FeFe') minFeFe = Math.min(minFeFe, d);
    else if (key === 'CC') minCC = Math.min(minCC, d);
    else minFeC = Math.min(minFeC, d);
  }
  assert.ok(minFeFe > 220 && minFeFe < 280, `Fe-Fe ${minFeFe}`);
  // Band from the Wood et al. (2004) CIF: nearest C-Fe 189.7 pm (1.90 A). The earlier band (190-215) was a guess that excluded it.
  assert.ok(minFeC > 185 && minFeC < 215, `Fe-C ${minFeC}`);
  assert.ok(minCC > 280, `C-C ${minCC}`);
});

test('cast-iron composition below the eutectoid gives a cementite-dominant lattice', () => {
  assert.equal(latticeAt(5, 25), 'cementite');
});
