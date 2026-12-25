// Live molecular dynamics view: a copper slab (periodic in x and y, free surfaces in z) simulated with the Morse potential
// in src/model/morseMD.js, drawn as spheres coloured by displacement from the starting lattice site (blue = near its site,
// orange = far). The thermostat target comes from the bench temperature through a corresponding-states ratio (see below).
import * as THREE from 'three';
import { MorseMD } from '../model/morseMD.js';
import { morsePotential } from '../data/morsePotentials.js';
import { EamMD, parseSetfl } from '../model/eamMD.js';

// EAM tables (NIST Interatomic Potentials Repository): Cu Mishin et al. 2001, Al Mendelev et al. 2008, Fe Mendelev et al. 2003 (#5). Ni still uses a Morse potential.
// Loaded once with top-level await; gzipped files are decompressed in the browser.
async function fetchText(path, gz) {
  const r = await fetch(new URL(path, import.meta.url));
  if (!gz) return r.text();
  return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text();
}
const EAM_TABLES = {
  Cu: parseSetfl(await fetchText('../data/eam/Cu01.eam.alloy', false)),
  Al: parseSetfl(await fetchText('../data/eam/Al_Mendelev2008.eam.fs.gz', true)),
  Fe: parseSetfl(await fetchText('../data/eam/Fe_Mendelev2003_5.eam.fs.gz', true)),
};
export const MD_EAM_SYMBOLS = Object.keys(EAM_TABLES);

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
    if (EAM_TABLES[sym]) {
      const tab = EAM_TABLES[sym], E = tab.elements[0], nxy = Math.ceil((2.05 * tab.cutoff) / E.a0);   // lateral size must exceed twice the cutoff
      pot = { a0: E.a0, nn: E.lattice === 'bcc' ? (E.a0 * Math.sqrt(3)) / 2 : E.a0 / Math.SQRT2 };
      md = new EamMD({ table: tab, nx: nxy, ny: nxy, nz: 4, a: E.a0 * 1.003, T: 300, seed: 21 });
    } else { pot = morsePotential(sym); pot.nn = pot.a0 / Math.SQRT2; md = new MorseMD({ pot, nx: 4, ny: 4, nz: 4, a: pot.a0 * 1.003, T: 300, seed: 21 }); }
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
  const mesh = new THREE.InstancedMesh(geo, mat, 512);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(mesh);
  const radius = () => 0.45 * pot.nn;   // drawn radius, about 0.45 of the nearest-neighbour distance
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
