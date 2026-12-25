// Atomic inset: draws a small block of the crystal structure that matches the
// phase currently dominant in the charge. Iron atoms are spheres; carbon
// interstitials sit on octahedral sites of gamma-Fe at their at% occupancy.
// Liquid is shown as the same atoms with random displacements (no long-range order).
import * as THREE from 'three';
import { latticeBlock, unitCell, wtPctToAtPctC, nearestNeighbourDistance } from '../model/lattice.js';
import { mulberry32 } from './bench.js';
import { hardSphereLiquid } from '../model/liquidStructure.js';
import { expandCell, CEMENTITE } from '../model/cementite.js';

// Lattice constants (pm). alpha-Fe 286.65 at 298 K [R2]; gamma-Fe ~364 near 900 C, approximate [R10].
const A = { bcc: 286.65, fcc: 364.7, liquid: 372 }; // liquid: disordered, spacing set larger than gamma (approximate)
const NCELLS = 4;
// Drawn sphere radii are a fraction of the nearest-neighbour distance (visual scale, not hard-sphere radii).
const DRAW_FRACTION = 0.42;

export function createAtomsView(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0f16);
  const camera = new THREE.PerspectiveCamera(30, 1, 1, 10000);
  scene.add(new THREE.AmbientLight(0x8890a0, 1.0));
  const key = new THREE.DirectionalLight(0xffffff, 0.9);
  key.position.set(1, 2, 2);
  scene.add(key);
  const group = new THREE.Group();
  scene.add(group);

  const sphereGeo = new THREE.SphereGeometry(1, 14, 10);
  const feMat = new THREE.MeshStandardMaterial({ color: 0x8aa4c8, roughness: 0.45, metalness: 0.2 });
  const cMat = new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.6 });
  let current = null;

  function build(kind, wtC) {
    const cacheKey = `${kind}:${wtC.toFixed(3)}`;
    if (current === cacheKey) return;
    current = cacheKey;
    while (group.children.length) group.remove(group.children[group.children.length - 1]);
    // Structures without a drawn model (e.g. cementite) leave the inset empty.
    if (kind === 'cementite') { buildCementite(); return; }
    if (!['bcc', 'fcc', 'liquid'].includes(kind)) return;
    const structure = kind === 'liquid' ? 'fcc' : kind;
    const a = A[kind];
    const rFe = DRAW_FRACTION * nearestNeighbourDistance(structure, a);
    let positions, count;
    if (kind === 'liquid') {
      // Hard-sphere liquid (src/model/liquidStructure.js): no lattice, packing about 0.45.
      // Sphere diameter = fcc nearest-neighbour distance at 364.7 pm. In this finite box the random
      // sequential addition reaches packing about 0.41, within the liquid-metal range (about 0.45).
      const L = NCELLS * a, d = nearestNeighbourDistance('fcc', 364.7);
      const liq = hardSphereLiquid({ n: 150, d, L, seed: 11 });
      positions = new Float32Array(liq.count * 3);
      for (let i = 0; i < liq.count; i++) {
        positions[3 * i] = liq.positions[3 * i] - L / 2;
        positions[3 * i + 1] = liq.positions[3 * i + 1] - L / 2;
        positions[3 * i + 2] = liq.positions[3 * i + 2] - L / 2;
      }
      count = liq.count;
    } else {
      ({ positions, count } = latticeBlock(structure, a, NCELLS));
    }
    const feMesh = new THREE.InstancedMesh(sphereGeo, feMat, count);
    const rnd = mulberry32(7);
    const jitter = 0;
    const m = new THREE.Matrix4();
    for (let i = 0; i < count; i++) {
      const jx = jitter ? (rnd() - 0.5) * jitter : 0;
      const jy = jitter ? (rnd() - 0.5) * jitter : 0;
      const jz = jitter ? (rnd() - 0.5) * jitter : 0;
      m.makeScale(rFe, rFe, rFe).setPosition(positions[i * 3] + jx, positions[i * 3 + 1] + jy, positions[i * 3 + 2] + jz);
      feMesh.setMatrixAt(i, m);
    }
    feMesh.instanceMatrix.needsUpdate = true;
    group.add(feMesh);

    // Carbon on octahedral sites of FCC (gamma). Occupancy ~ at% C per Fe site.
    if (kind === 'fcc' && wtC > 0) {
      const occ = wtPctToAtPctC(wtC) / 100 / (1 - wtPctToAtPctC(wtC) / 100); // per octahedral site
      const sites = [];
      const cell = unitCell('fcc');
      const off = NCELLS / 2;
      for (let i = 0; i < NCELLS; i++) for (let j = 0; j < NCELLS; j++) for (let k = 0; k < NCELLS; k++) {
        for (const [fx, fy, fz] of cell.octahedralSites) {
          if (rnd() < occ) sites.push([(i + fx - off) * a, (j + fy - off) * a, (k + fz - off) * a]);
        }
      }
      const cMesh = new THREE.InstancedMesh(sphereGeo, cMat, Math.max(1, sites.length));
      const rc = 0.2 * rFe;
      sites.forEach((p, i) => {
        m.makeScale(rc, rc, rc).setPosition(p[0], p[1], p[2]);
        cMesh.setMatrixAt(i, m);
      });
      cMesh.count = sites.length;
      cMesh.instanceMatrix.needsUpdate = true;
      group.add(cMesh);
    }

    const span = NCELLS * a;
    camera.position.set(span * 1.7, span * 1.3, span * 1.7);
    camera.lookAt(0, 0, 0);
    camera.far = span * 10;
    camera.near = span * 0.01;
    camera.updateProjectionMatrix();
  }

  // Cementite: orthorhombic Pnma cell (src/model/cementite.js), 3x2x3 cells shown, Fe as spheres, C as dark spheres.
  function buildCementite() {
    const cell = expandCell();
    const [a, bb, c] = [CEMENTITE.a_pm, CEMENTITE.b_pm, CEMENTITE.c_pm];
    const nx = 2, ny = 2, nz = 2;
    const fe = [], cc = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) {
      for (const { p } of cell.Fe) fe.push([(i + p[0] - nx / 2) * a, (j + p[1] - ny / 2) * bb, (k + p[2] - nz / 2) * c]);
      for (const { p } of cell.C) cc.push([(i + p[0] - nx / 2) * a, (j + p[1] - ny / 2) * bb, (k + p[2] - nz / 2) * c]);
    }
    const m = new THREE.Matrix4();
    const feM = new THREE.InstancedMesh(sphereGeo, feMat, fe.length);
    fe.forEach((q, i) => { m.makeScale(105, 105, 105).setPosition(q[0], q[1], q[2]); feM.setMatrixAt(i, m); });
    feM.instanceMatrix.needsUpdate = true;
    group.add(feM);
    const cM = new THREE.InstancedMesh(sphereGeo, cMat, cc.length);
    cc.forEach((q, i) => { m.makeScale(60, 60, 60).setPosition(q[0], q[1], q[2]); cM.setMatrixAt(i, m); });
    cM.instanceMatrix.needsUpdate = true;
    group.add(cM);
    const span = Math.max(nx * a, ny * bb, nz * c) * 1.8;
    camera.position.set(span * 1.7, span * 1.3, span * 1.7);
    camera.lookAt(0, 0, 0);
    camera.near = span * 0.01; camera.far = span * 10;
    camera.updateProjectionMatrix();
  }

  // Generic builder for any cubic element. structure: 'bcc' | 'fcc' | 'diamond' | null (not drawn).
  // liquid=true draws the hard-sphere liquid at spacing equal to the solid's nearest-neighbour distance.
  function buildGeneric({ structure, a, liquid }) {
    const cacheKey = `g:${structure}:${a}:${liquid}`;
    if (current === cacheKey) return;
    current = cacheKey;
    while (group.children.length) group.remove(group.children[group.children.length - 1]);
    if (!structure) return;
    const nn = nearestNeighbourDistance(structure, a);
    const rFe = DRAW_FRACTION * nn;
    let positions, count;
    if (liquid) {
      const L = NCELLS * a;
      const liq = hardSphereLiquid({ n: 150, d: nn, L, seed: 11 });
      positions = new Float32Array(liq.count * 3);
      for (let i = 0; i < liq.count; i++) for (let k = 0; k < 3; k++) positions[3 * i + k] = liq.positions[3 * i + k] - L / 2;
      count = liq.count;
    } else {
      ({ positions, count } = latticeBlock(structure, a, NCELLS));
    }
    const mesh = new THREE.InstancedMesh(sphereGeo, feMat, count);
    const m = new THREE.Matrix4();
    for (let i = 0; i < count; i++) {
      m.makeScale(rFe, rFe, rFe).setPosition(positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]);
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
    group.add(mesh);
    const span = NCELLS * a;
    camera.position.set(span * 1.7, span * 1.3, span * 1.7);
    camera.lookAt(0, 0, 0);
    camera.near = span * 0.01; camera.far = span * 10;
    camera.updateProjectionMatrix();
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  let t = 0;
  function render(dt = 0) {
    t += dt;
    group.rotation.y = t * 0.2;
    renderer.render(scene, camera);
  }

  return { build, buildGeneric, render, resize };
}
