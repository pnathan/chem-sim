// Live molecular dynamics view: a copper slab (periodic in x and y, free surfaces in z) simulated with the Morse potential
// in src/model/morseMD.js, drawn as spheres coloured by displacement from the starting lattice site (blue = near its site,
// orange = far). The thermostat target comes from the bench temperature through a corresponding-states ratio (see below).
import * as THREE from 'three';
import { MD_REGISTRY } from '../data/mdRegistry.js';
import { EamMD, parseSetfl, parseFuncfl } from '../model/eamMD.js';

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
// The 16-metal Zhou et al. (2004) table is 3.2 MB gzipped: loaded on first use.
let zhouPromise = null, zhouTable = null;
function loadZhou() {
  if (!zhouPromise) zhouPromise = fetchText('../data/eam/Zhou04_16metals.eam.alloy.gz', true).then((t) => { zhouTable = parseSetfl(t); return zhouTable; });
  return zhouPromise;
}

// Meyer-Entel (1998) iron, the one available EAM with a stable fcc phase at high temperature; started as fcc (a = 3.65 A) to show austenite. Free-energy check: fcc is the lower-free-energy phase at 900-1300 K in this potential (MILESTONES.md); loaded on first use.
let mgPromise = null, mgTable = null;
function loadMg() {   // Sun, Mendelev et al. 2006 hcp Mg (Finnis-Sinclair format), loaded on first use
  if (!mgPromise) mgPromise = fetchText('../data/eam/Mg_Sun2006.eam.fs.gz', true).then((t) => { mgTable = parseSetfl(t, { fs: true }); return mgTable; });
  return mgPromise;
}
let mePromise = null, meTable = null;
function loadME() {
  if (!mePromise) mePromise = fetchText('../data/eam/Fe_MeyerEntel1998.eam.gz', true).then((t) => { meTable = parseFuncfl(t); return meTable; });
  return mePromise;
}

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
  let loading = false;
  function build(tab, elementIndex, over = null) {
    const E = tab.elements[elementIndex], lat = over ? over.structure : E.lattice, a0 = over ? over.a : E.a0, ca = over?.ca ?? E.ca ?? 1.633, nxy = Math.ceil((2.05 * tab.cutoff) / (lat === 'hcp' ? a0 : a0));   // lateral size must exceed twice the cutoff
    pot = { a0, nn: lat === 'bcc' ? (a0 * Math.sqrt(3)) / 2 : lat === 'hcp' ? a0 : a0 / Math.SQRT2, slab: lat === 'hcp' ? 4 * a0 * ca : 4 * a0 };
    md = new EamMD({ table: tab, element: elementIndex, nx: nxy, ny: nxy, nz: 4, a: a0 * 1.003, structure: lat, ca, T: 300, seed: 21, skipBoxCheck: true });   // checked below, after the vacuum is added
  }
  function load(sym, newRatio) {
    curSymbol = sym; curRatio = newRatio; md = null;
    const entry = MD_REGISTRY[sym];
    if (!entry) throw new Error(`no molecule-view potential for ${sym}`);
    if (entry.source === 'eam-mg') {
      loading = !mgTable;
      const finish = (tab) => { if (curSymbol !== sym) return; build(tab, 0, { structure: 'hcp', a: 3.209, ca: 1.623 }); finishLoad(); loading = false; };
      if (mgTable) finish(mgTable); else loadMg().then(finish);
      return;
    }
    if (entry.source === 'meyer-entel-fcc') {
      loading = !meTable;
      const finish = (tab) => { if (curSymbol !== sym) return; build(tab, 0, { structure: 'fcc', a: 3.65 }); finishLoad(); loading = false; };
      if (meTable) finish(meTable); else loadME().then(finish);
      return;
    }
    if (entry.source === 'zhou') {
      loading = !zhouTable;
      const finish = (tab) => { if (curSymbol !== sym) return; build(tab, tab.elements.findIndex((e) => e.symbol === sym)); finishLoad(); loading = false; };
      if (zhouTable) finish(zhouTable); else loadZhou().then(finish);
      return;
    }
    build(EAM_TABLES[sym], 0); finishLoad();
  }
  function finishLoad() {
    md.Lz += 16; md.assertBox();   // slab thickness may be below twice the cutoff; with the vacuum the periodic images in z are separated by more than the cutoff                                 // 16 A of vacuum: two free surfaces
    md.computeForces();
    slabH = pot.slab;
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
    if (!md) return;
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
  function render() { if (md) renderer.render(scene, camera); }
  // 'liquid' when the mean squared displacement from the lattice has run away (diffusion), else 'solid'.
  function state() { if (!md) return { loading: true, msd: 0, liquid: false, T: 0, Ttarget }; const msd = md.msd(); return { msd, liquid: msd > 4, T: lastT, Ttarget, loading: false }; }
  return { setBenchTemperatureK, update, render, state, load, get symbol() { return curSymbol; }, get md() { return md; } };
}
