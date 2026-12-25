// Martensite cell view: a bcc iron cell (4x4x4 conventional cells, 128 Fe) with carbon on one octahedral sublattice (Zener order), relaxed with the Hepburn & Ackland (2008)
// Fe-C EAM/FS potential (NIST). The relaxed box lengths give the tetragonality c/a, which arises from the atoms; the page compares it with the Kurdjumov-Kaminsky law
// c/a = 1 + 0.045 wt% C (held-out check in tests/feCatomic.test.mjs: slope 0.046-0.048). Carbon content is limited to what 4x4x4 cells can represent (up to about 1.5 wt%).
import * as THREE from 'three';
import { parseSetfl } from '../model/eamMD.js';
import { EamMD } from '../model/eamMD.js';
import { zenerOrderedFeC } from '../model/interstitial.js';

async function loadTable() {
  const r = await fetch(new URL('../data/eam/FeC_HepburnAckland2008.eam.fs.gz', import.meta.url));
  const text = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text();
  return parseSetfl(text, { fs: true });
}
const TABLE = await loadTable();

export const MARTENSITE_MAX_WT = 1.5;
const WT_PER_C = (100 * 12.0107) / (12.0107 + 128 * 55.845);   // wt% carbon per C atom in the 128-Fe cell, about 0.168 (rounded in use)

export function createMartensiteView(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0b0f16);
  const camera = new THREE.PerspectiveCamera(30, 1, 1, 200);
  scene.add(new THREE.AmbientLight(0x8890a0, 1.0)); const key = new THREE.DirectionalLight(0xffffff, 0.9); key.position.set(1, 2, 2); scene.add(key);
  const group = new THREE.Group(); scene.add(group);
  const cache = new Map(); let shown = -1, info = null;

  function resize() { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  window.addEventListener('resize', resize); resize();

  function setComposition(wtPct) {
    const nC = Math.max(0, Math.min(Math.round(Math.min(wtPct, MARTENSITE_MAX_WT) / WT_PER_C), 9));
    if (nC === shown) return info;
    shown = nC;
    let res = cache.get(nC);
    if (!res) {
      const fe = TABLE.elements.findIndex((e) => e.symbol === 'Fe'), c = TABLE.elements.findIndex((e) => e.symbol === 'C'), a = TABLE.elements[fe].a0;
      // zenerOrderedFeC returns summary only; rebuild the relaxed positions through the same routine on an EamMD we keep
      const r = zenerOrderedFeC(TABLE, nC, 4, 1, 3.5, true);
      res = { r, md: r.md };
      cache.set(nC, res);
    }
    const { r, md } = res;
    while (group.children.length) group.remove(group.children[0]);
    const geoFe = new THREE.SphereGeometry(1, 14, 10);
    const fe = TABLE.elements.findIndex((e) => e.symbol === 'Fe');
    for (let i = 0; i < md.n; i++) {
      const isC = md.types[i] !== fe;
      const m = new THREE.Mesh(geoFe, new THREE.MeshStandardMaterial({ color: isC ? 0xf0a020 : 0x9aa3b2, roughness: 0.4, metalness: isC ? 0 : 0.3 }));
      const rad = isC ? 0.85 : 0.8; m.scale.set(rad, rad, rad); m.position.set(md.x[3 * i], md.x[3 * i + 2], md.x[3 * i + 1]); group.add(m);
    }
    // cell outline
    const box = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(md.Lx, md.Lz, md.Ly)), new THREE.LineBasicMaterial({ color: 0x4a6fa5 }));
    box.position.set(md.Lx / 2, md.Lz / 2, md.Ly / 2); group.add(box);
    camera.position.set(md.Lx * 2.2, md.Lz * 1.6, md.Lx * 2.2); camera.lookAt(md.Lx / 2, md.Lz / 2, md.Ly / 2);
    info = { nC, wtPct: r.wtPct, atPct: 100 * r.atFrac, ca: r.ca, kurdjumov: 1 + 0.045 * r.wtPct, converged: !!r.relax.converged };
    return info;
  }
  function render(t) { group.rotation.y = 0.0003 * (t || 0); renderer.render(scene, camera); }
  return { setComposition, render, resize };
}
