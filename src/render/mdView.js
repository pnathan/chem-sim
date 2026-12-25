// Live molecular dynamics view: a copper slab (periodic in x and y, free surfaces in z) simulated with the Morse potential
// in src/model/morseMD.js, drawn as spheres coloured by displacement from the starting lattice site (blue = near its site,
// orange = far). The thermostat target comes from the bench temperature through a corresponding-states ratio (see below).
import * as THREE from 'three';
import { MorseMD, MORSE_CU } from '../model/morseMD.js';

export function createMdView(canvas, { ratio = 1, stepsPerFrame = 30 } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0b0f16);
  const camera = new THREE.PerspectiveCamera(30, 1, 1, 400);
  scene.add(new THREE.AmbientLight(0x8890a0, 1.0));
  const key = new THREE.DirectionalLight(0xffffff, 0.9); key.position.set(1, 2, 2); scene.add(key);
  const group = new THREE.Group(); scene.add(group);

  // Slab: 4x4x4 cells (256 atoms), vacuum added along z by enlarging the box. Barostat is off for a slab.
  const md = new MorseMD({ nx: 4, ny: 4, nz: 4, a: MORSE_CU.a0 * 1.003, T: 300, seed: 21 });
  md.Lz += 16;                                   // 16 A of vacuum: two free surfaces
  md.computeForces();
  const geo = new THREE.SphereGeometry(1, 12, 9);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.2 });
  const mesh = new THREE.InstancedMesh(geo, mat, md.n);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(mesh);
  const R = 1.15;                                // drawn radius, angstrom (about 0.45 of the nearest-neighbour distance)
  const col = new THREE.Color(), m4 = new THREE.Matrix4();
  const slabH = 4 * MORSE_CU.a0;                  // slab thickness (the rest of the box is vacuum)
  camera.position.set(md.Lx * 1.5, slabH * 1.3, md.Lx * 1.5);
  camera.lookAt(md.Lx / 2, slabH / 2, md.Ly / 2);
  group.position.set(0, 0, 0);

  let Ttarget = 300, lastT = 300;
  function setBenchTemperatureK(TbenchK) { Ttarget = Math.max(10, TbenchK * ratio); }
  function resize() { const w = canvas.clientWidth, h = canvas.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix(); }
  window.addEventListener('resize', resize); resize();

  function update() {
    for (let k = 0; k < stepsPerFrame; k++) md.step(0.2, { Ttarget, tauT: 10 });
    lastT = md.temperature();
    for (let i = 0; i < md.n; i++) {
      // x, z axes swapped in the scene so the slab normal is vertical (y)
      m4.makeScale(R, R, R).setPosition(md.x[3 * i], md.x[3 * i + 2], md.x[3 * i + 1]);
      mesh.setMatrixAt(i, m4);
      const d = Math.hypot(md.disp[3 * i], md.disp[3 * i + 1], md.disp[3 * i + 2]);
      const f = Math.min(1, d / 3);              // 0 near the site, 1 after moving 3 A
      col.setRGB(0.35 + 0.65 * f, 0.55 - 0.1 * f, 0.85 - 0.75 * f);
      mesh.setColorAt(i, col);
    }
    mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
  function render() { renderer.render(scene, camera); }
  // 'liquid' when the mean squared displacement from the lattice has run away (diffusion), else 'solid'.
  function state() { const msd = md.msd(); return { msd, liquid: msd > 4, T: lastT, Ttarget }; }
  return { setBenchTemperatureK, update, render, state, md };
}
