// Live molecular dynamics view: a copper slab (periodic in x and y, free surfaces in z) simulated with the Morse potential
// in src/model/morseMD.js, drawn as spheres coloured by displacement from the starting lattice site (blue = near its site,
// orange = far). The thermostat target comes from the bench temperature through a corresponding-states ratio (see below).
import * as THREE from 'three';
import { MorseMD } from '../model/morseMD.js';
import { morsePotential } from '../data/morsePotentials.js';
import { EamMD, parseSetfl } from '../model/eamMD.js';

// Cu uses the EAM table (Mishin et al. 2001, NIST); the other metals still use Morse potentials. Top-level await: the table is 780 kB of text.
const CU_EAM = parseSetfl(await (await fetch(new URL('../data/eam/Cu01.eam.alloy', import.meta.url))).text());

export function createMdView(canvas, { symbol = 'Cu', ratio = 1, stepsPerFrame = 30 } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0b0f16);
  const camera = new THREE.PerspectiveCamera(30, 1, 1, 400);
  scene.add(new THREE.AmbientLight(0x8890a0, 1.0));
  const key = new THREE.DirectionalLight(0xffffff, 0.9); key.position.set(1, 2, 2); scene.add(key);
  const group = new THREE.Group(); scene.add(group);

  // Slab: 4x4x4 cells (256 atoms), vacuum added along z by enlarging the box. Barostat is off for a slab.
  let md = null, pot = null, slabH = 0, curSymbol = null, curRatio = ratio;
  function load(sym, newRatio) {
    curSymbol = sym; curRatio = newRatio;
    if (sym === 'Cu') { pot = { a0: CU_EAM.a0 }; md = new EamMD({ table: CU_EAM, nx: 4, ny: 4, nz: 4, a: CU_EAM.a0 * 1.003, T: 300, seed: 21 }); }
    else { pot = morsePotential(sym); md = new MorseMD({ pot, nx: 4, ny: 4, nz: 4, a: pot.a0 * 1.003, T: 300, seed: 21 }); }
    md.Lz += 16;                                 // 16 A of vacuum: two free surfaces
    md.computeForces();
    slabH = 4 * pot.a0;
    camera.position.set(md.Lx * 1.5, slabH * 1.3, md.Lx * 1.5);
    camera.far = md.Lx * 12; camera.updateProjectionMatrix();
    camera.lookAt(md.Lx / 2, slabH / 2, md.Ly / 2);
    Ttarget = 300;
  }
  let Ttarget = 300, lastT = 300;
  load(symbol, ratio);
  const geo = new THREE.SphereGeometry(1, 12, 9);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.2 });
  const mesh = new THREE.InstancedMesh(geo, mat, 256);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(mesh);
  const radius = () => 0.45 * pot.a0 / Math.SQRT2;   // drawn radius, about 0.45 of the nearest-neighbour distance
  const col = new THREE.Color(), m4 = new THREE.Matrix4();
  group.position.set(0, 0, 0);
  function setBenchTemperatureK(TbenchK) { Ttarget = Math.max(10, TbenchK * curRatio); }
  function resize() { const w = canvas.clientWidth, h = canvas.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix(); }
  window.addEventListener('resize', resize); resize();

  function update() {
    for (let k = 0; k < stepsPerFrame; k++) md.step(0.2, { Ttarget, tauT: 10 });
    lastT = md.temperature();
    for (let i = 0; i < md.n; i++) {
      // x, z axes swapped in the scene so the slab normal is vertical (y)
      const R = radius();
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
  return { setBenchTemperatureK, update, render, state, load, get symbol() { return curSymbol; }, get md() { return md; } };
}
