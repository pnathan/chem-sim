// Shared molecule-level state (used by both the atomic and microscope views).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { materialState, latticeAt, octahedralOccupancy, proeutectoidFerrite, randomRotation, lamellaAngle } from '../src/model/materialState.js';

test('lattice follows the dominant phase: bcc at room T, fcc in gamma, liquid above liquidus', () => {
  assert.equal(latticeAt(0.4, 25), 'bcc');
  assert.equal(latticeAt(0.4, 800), 'fcc');
  assert.equal(latticeAt(0.4, 1600), 'liquid');
});

test('carbon occupancy of octahedral sites matches the at% conversion (0.40 wt% C -> ~1.9 %)', () => {
  assert.ok(Math.abs(octahedralOccupancy(0.4) - 0.0187) < 5e-4);
  assert.equal(octahedralOccupancy(0), 0);
});

test('proeutectoid ferrite is the lever-rule fraction below 727 C and zero above', () => {
  assert.ok(Math.abs(proeutectoidFerrite(0.4, 700) - (0.76 - 0.4) / (0.76 - 0.022)) < 1e-12);
  assert.equal(proeutectoidFerrite(0.4, 800), 0);
});

test('random rotation is orthonormal with determinant +1', () => {
  for (const u of [[0.1, 0.2, 0.3], [0.9, 0.5, 0.7], [0.4, 0.99, 0.01]]) {
    const R = randomRotation(...u);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const dot = R[i][0] * R[j][0] + R[i][1] * R[j][1] + R[i][2] * R[j][2];
      assert.ok(Math.abs(dot - (i === j ? 1 : 0)) < 1e-9, `R R^T[${i}][${j}] = ${dot}`);
    }
    const det = R[0][0] * (R[1][1] * R[2][2] - R[1][2] * R[2][1]) - R[0][1] * (R[1][0] * R[2][2] - R[1][2] * R[2][0]) + R[0][2] * (R[1][0] * R[2][1] - R[1][1] * R[2][0]);
    assert.ok(Math.abs(det - 1) < 1e-9);
  }
});

test('lamellae angle is finite and depends on the grain orientation', () => {
  const a = lamellaAngle(randomRotation(0.1, 0.2, 0.3));
  const b = lamellaAngle(randomRotation(0.8, 0.6, 0.4));
  assert.ok(Number.isFinite(a) && Number.isFinite(b));
  assert.notEqual(a.toFixed(6), b.toFixed(6));
});

test('materialState bundles one consistent state for both views', () => {
  const s = materialState(0.4, 700);
  assert.equal(s.lattice, 'bcc');
  assert.ok(Math.abs(s.proeutectoidFerrite - (0.76 - 0.4) / (0.76 - 0.022)) < 1e-12);
});
