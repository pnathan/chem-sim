// Atoms of the phase in view: a crystal lattice (fcc, bcc or hcp) or a disordered liquid, with sites occupied at random
// by the phase's own composition. Carbon sits on octahedral sites as a small dark atom. Thermal jitter grows with T.
// The lattice is a picture of structure and composition; it is not a relaxed or simulated cell.
import * as THREE from 'three';
import { latticeBlock } from '../model/lattice.js';
import { hardSphereLiquid } from '../model/liquidStructure.js';
import { mulberry32 } from '../util/rng.js';
import { ELEMENT_COLOUR } from './labCharts.js';

const NC = 6;                 // unit cells per side (fcc, bcc)
const RADIUS = 0.42;          // drawn radius, in units of the nearest-neighbour distance
const RADIUS_C = 0.2;
const OCT_FCC = [[0.5, 0.5, 0.5], [0.5, 0, 0], [0, 0.5, 0], [0, 0, 0.5]];
const OCT_BCC = [[0.5, 0, 0], [0, 0.5, 0], [0, 0, 0.5], [0.5, 0.5, 0], [0.5, 0, 0.5], [0, 0.5, 0.5]];

export function structureOf(name = '') {
  const n = String(name).toUpperCase();
  if (n.startsWith('LIQUID')) return 'liquid';
  if (n.startsWith('FCC')) return 'fcc';
  if (n.startsWith('BCC')) return 'bcc';
  if (n.startsWith('HCP')) return 'hcp';
  if (n.startsWith('MARTENSITE')) return 'bcc';   // drawn as bcc with carbon; the tetragonal distortion is not drawn
  return null;
}

// Site positions in units where the nearest-neighbour distance is 1. Cached per structure.
const siteCache = {};
function sites(kind) {
  if (siteCache[kind]) return siteCache[kind];
  let out;
  if (kind === 'fcc' || kind === 'bcc') {
    const a = kind === 'fcc' ? Math.SQRT2 : 2 / Math.sqrt(3);
    const { positions, count } = latticeBlock(kind, a, NC);
    const oct = [];
    const basis = kind === 'fcc' ? OCT_FCC : OCT_BCC;
    const off = NC / 2;
    for (let i = 0; i < NC; i++) for (let j = 0; j < NC; j++) for (let k = 0; k < NC; k++) {
      for (const [fx, fy, fz] of basis) oct.push([(i + fx - off) * a, (j + fy - off) * a, (k + fz - off) * a]);
    }
    out = { positions, count, oct: Float32Array.from(oct.flat()), nOct: oct.length, cell: kind === 'fcc' ? 4 : 2 };
  } else if (kind === 'hcp') {
    // close-packed layers, ABAB stacking; nearest-neighbour distance 1
    const a1 = [1, 0], a2 = [0.5, Math.sqrt(3) / 2], dz = Math.sqrt(2 / 3);
    const pts = [];
    const layers = NC * 2;
    for (let k = 0; k < layers; k++) {
      const sx = (k % 2) * 0.5, sy = (k % 2) * 0.5 / Math.sqrt(3);
      for (let i = 0; i < NC; i++) for (let j = 0; j < NC; j++) {
        pts.push(i * a1[0] + j * a2[0] + sx, i * a1[1] + j * a2[1] + sy, k * dz);
      }
    }
    const n = pts.length / 3;
    const c = [0, 1, 2].map((ax) => { let s = 0; for (let i = 0; i < n; i++) s += pts[3 * i + ax]; return s / n; });
    for (let i = 0; i < n; i++) for (let ax = 0; ax < 3; ax++) pts[3 * i + ax] -= c[ax];
    out = { positions: Float32Array.from(pts), count: n, oct: new Float32Array(0), nOct: 0, cell: 2 };
  } else if (kind === 'liquid') {
    const L = 7;
    const liq = hardSphereLiquid({ n: 220, d: 1, L, seed: 11 });
    const pos = new Float32Array(liq.count * 3);
    for (let i = 0; i < liq.count * 3; i++) pos[i] = liq.positions[i] - L / 2;
    out = { positions: pos, count: liq.count, oct: new Float32Array(0), nOct: 0, cell: 1 };
  } else throw new Error(`no lattice for ${kind}`);
  siteCache[kind] = out;
  return out;
}

const structureLabel = {
  fcc: 'fcc (gamma-iron-like, 4 atoms per cell)',
  bcc: 'bcc (alpha-iron-like, 2 atoms per cell)',
  hcp: 'hcp (close-packed, ABAB layers)',
  liquid: 'liquid: no long-range order, shown with random positions',
};

export function createAtoms(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0f16);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 2000);
  scene.add(new THREE.AmbientLight(0x8890a0, 1.0));
  const key = new THREE.DirectionalLight(0xffffff, 0.9);
  key.position.set(1, 2, 2);
  scene.add(key);
  const group = new THREE.Group();
  scene.add(group);

  const geo = new THREE.SphereGeometry(1, 14, 10);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.15 });
  let mesh = null, capacity = 0;
  let base = null;            // Float32Array xyz of the current structure
  let scales = null;          // per instance radius
  let phaseSeed = null;       // per instance random phase for the jitter
  let count = 0;
  let key_ = '';
  let structure = null;
  let TKnow = 298.15;
  let time = 0;
  const m = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();

  function ensureCapacity(n) {
    if (mesh && capacity >= n) return;
    if (mesh) { group.remove(mesh); mesh.dispose(); }
    capacity = Math.max(n, Math.ceil(n * 1.25), 256);
    mesh = new THREE.InstancedMesh(geo, mat, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    group.add(mesh);
  }

  // Structure: positions, per-atom radius, and the carbon interstitials on octahedral sites.
  function buildStructure(kind, comp) {
    const S = sites(kind);
    const yC = (comp.C ?? 0) / Math.max(1e-9, Object.values(comp).reduce((a, b) => a + b, 0));
    const nC = kind === 'liquid' || S.nOct === 0 ? 0 : Math.min(S.nOct, Math.round((yC * S.count) / Math.max(1e-9, 1 - yC)));
    const total = S.count + nC;
    base = new Float32Array(total * 3);
    scales = new Float32Array(total);
    phaseSeed = new Float32Array(total * 3);
    base.set(S.positions.subarray(0, S.count * 3));
    scales.fill(RADIUS, 0, S.count);
    const rnd = mulberry32(17 + S.count);
    // choose octahedral sites for carbon
    const order = Array.from({ length: S.nOct }, (_, i) => i);
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    for (let c = 0; c < nC; c++) {
      const o = order[c];
      base.set([S.oct[3 * o], S.oct[3 * o + 1], S.oct[3 * o + 2]], (S.count + c) * 3);
      scales[S.count + c] = RADIUS_C;
    }
    for (let i = 0; i < total * 3; i++) phaseSeed[i] = rnd() * Math.PI * 2;
    count = total;
    return { nC, metal: S.count };
  }

  // Colours: metal sites by the phase's composition (carbon excluded), carbon as dark atoms.
  function colourise(nC, metal, comp) {
    const metals = Object.entries(comp).filter(([el, x]) => el !== 'C' && x > 0);
    const sum = metals.reduce((a, [, x]) => a + x, 0) || 1;
    const rnd = mulberry32(23 + metal);
    const cum = [];
    let acc = 0;
    for (const [el, x] of metals) { acc += x / sum; cum.push([acc, el]); }
    const colours = [];
    for (let i = 0; i < metal; i++) {
      const u = rnd();
      const el = (cum.find(([c]) => u <= c) ?? cum[cum.length - 1] ?? ['FE'])[1];
      colours.push(ELEMENT_COLOUR[el] ?? '#8aa4c8');
    }
    for (let i = 0; i < nC; i++) colours.push(ELEMENT_COLOUR.C);
    return colours;
  }

  // phase: { name, label, x: {EL: mole fraction}, frac }; TK: temperature in K.
  function setPhase(phase, TK) {
    TKnow = TK;
    if (!phase) { if (mesh) mesh.count = 0; structure = null; key_ = ''; return { note: 'No phase in view.', legend: [] }; }
    const kind = structureOf(phase.name);
    const x = phase.x ?? {};
    const tot = Object.values(x).reduce((a, b) => a + b, 0) || 1;
    const comp = Object.fromEntries(Object.entries(x).map(([el, v]) => [el, v / tot]));
    const legend = Object.entries(comp).filter(([, v]) => v > 0.0005).sort((a, b) => b[1] - a[1])
      .map(([el, v]) => ({ el, colour: ELEMENT_COLOUR[el] ?? '#8aa4c8', frac: v }));
    if (!kind) {
      if (mesh) mesh.count = 0;
      structure = null; key_ = '';
      return { note: `No atomic picture is drawn for ${phase.label || phase.name} yet.`, legend };
    }
    const compKey = legend.map((e) => `${e.el}${e.frac.toFixed(3)}`).join(',');
    const k = `${phase.name}|${kind}|${compKey}`;
    if (k !== key_) {
      // carbon count depends on composition, so positions and colours are rebuilt together
      const { nC, metal } = buildStructure(kind, comp);
      ensureCapacity(count);
      if (kind !== structure) {
        let R = 0;
        for (let i = 0; i < count; i++) R = Math.max(R, Math.hypot(base[3 * i], base[3 * i + 1], base[3 * i + 2]));
        camera.position.set(R * 1.5, R * 1.1, R * 2.4);
        camera.near = R * 0.05; camera.far = R * 12; camera.lookAt(0, 0, 0);
        camera.updateProjectionMatrix();
      }
      structure = kind;
      const colours = colourise(nC, metal, comp);
      const c = new THREE.Color();
      for (let i = 0; i < count; i++) { c.set(colours[i] ?? '#8aa4c8'); mesh.setColorAt(i, c); }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      key_ = k;
    }
    mesh.count = count;
    const note = phase.name === 'MARTENSITE'
      ? 'Martensite: bcc with carbon on octahedral sites. The slight tetragonal distortion is not drawn.'
      : `${structureLabel[kind]}. ${kind === 'liquid' ? '' : 'Dark dots: carbon on octahedral sites.'}`.trim();
    return { note, legend };
  }

  function update(TK, dt = 0) {
    time += dt;
    if (!mesh || !structure || !base) return;
    TKnow = TK;
    const liquid = structure === 'liquid';
    const heat = liquid ? 0.22 : 0.02 + 0.08 * Math.min(1, Math.max(0, (TK - 300) / 1400));
    const sp = 1.2 + 0.6 * Math.min(1, Math.max(0, (TK - 300) / 1400));
    for (let i = 0; i < count; i++) {
      const px = base[3 * i], py = base[3 * i + 1], pz = base[3 * i + 2];
      const ph = phaseSeed[3 * i];
      const dx = heat * Math.sin(time * sp + ph) * 0.8, dy = heat * Math.sin(time * sp * 1.13 + phaseSeed[3 * i + 1]), dz = heat * Math.cos(time * sp * 0.87 + phaseSeed[3 * i + 2]);
      const r = scales[i];
      v.set(px + dx, py + dy * 0.7, pz + dz); s.set(r, r, r); q.identity();
      m.compose(v, q, s);
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
    group.rotation.y = time * 0.15;
  }

  function render() { renderer.render(scene, camera); }

  function resize() {
    const w = Math.max(10, container.clientWidth), h = Math.max(10, container.clientHeight);
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = w + 'px';
    renderer.domElement.style.height = h + 'px';
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  if (ro) ro.observe(container); else window.addEventListener('resize', resize);
  resize();

  function dispose() {
    if (ro) ro.disconnect(); else window.removeEventListener('resize', resize);
    if (mesh) { group.remove(mesh); mesh.dispose(); mesh = null; }
    mat.dispose(); geo.dispose();
    renderer.dispose();
    renderer.forceContextLoss?.();
    renderer.domElement.remove();
  }

  return { setPhase, update, render, resize, dispose, get capacity() { return capacity; }, get count() { return count; } };
}
