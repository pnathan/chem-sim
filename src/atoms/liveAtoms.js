// Live molecular dynamics view: a thin slab of atoms that moves, melts, freezes, mixes and transforms as the bench does.
// createLiveAtoms(container) -> { update(labState), render(), resize(), dispose(), info() }. The physics runs in mdWorker.js.
import * as THREE from 'three';
import { ELEMENT_COLOUR } from '../lab/labCharts.js';

const ORDERED = new THREE.Color('#4f8fd0'), DISORDERED = new THREE.Color('#f08a30');
const CARBON = '#fff27a';
const CARBIDE = '#ff5fa2';
const CARBIDE_TINT = new THREE.Color('#a8567f');
const TRAIL = 420;
const CLOCK = 'This view runs in picoseconds: a million million times slower than the furnace clock.';
const name = (el) => el[0] + el.slice(1).toLowerCase();

const CSS = `
.la{display:flex;flex-direction:column;height:100%;min-height:420px;background:#0b0f16;color:#dbe4f0;font:13px/1.35 system-ui,sans-serif;overflow:hidden}
.la-head{padding:6px 10px 4px;font-weight:600;font-size:14px}
.la-stage{position:relative;flex:1 1 auto;min-height:200px;touch-action:pan-y;cursor:grab}
.la-stage canvas{position:absolute;inset:0;display:block;transition:opacity .2s}
.la-none{position:absolute;inset:0;display:none;align-items:center;justify-content:center;text-align:center;padding:20px;color:#aab8cc}
.la-foot{padding:4px 10px 8px}
.la-detail{min-height:2.7em;color:#aab8cc}
.la-row{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;margin-top:4px}
.la-row button{background:#1c2536;color:#dbe4f0;border:1px solid #34425c;border-radius:5px;padding:4px 9px;font:inherit;cursor:pointer}
.la-row button[aria-pressed=true]{background:#35558a;border-color:#6d94d6}
.la-meter{display:flex;align-items:center;gap:6px}
.la-bar{width:90px;height:8px;border-radius:4px;background:#f08a30;overflow:hidden}
.la-bar i{display:block;height:100%;background:#4f8fd0;width:0}
.la-sw{display:inline-block;width:10px;height:10px;border-radius:5px;margin-right:4px}
.la-clock{margin-top:4px;font-size:11px;color:#7f8da3}
`;

export function createLiveAtoms(container) {
  const style = document.createElement('style'); style.textContent = CSS;
  const root = document.createElement('div'); root.className = 'la';
  root.innerHTML = `<div class="la-head" aria-live="polite"></div>
    <div class="la-stage"><div class="la-none"></div></div>
    <div class="la-foot"><div class="la-detail"></div>
      <div class="la-row"><span class="la-meter">crystal order <span class="la-bar"><i></i></span><b class="la-pct"></b></span><span class="la-legend"></span></div>
      <div class="la-row">
        <button data-a="pause" aria-pressed="false">Pause</button>
        <button data-a="slow" aria-pressed="false">Slow x0.25</button>
        <button data-a="colour">Colour: element</button>
        <button data-a="follow" aria-pressed="false">Follow an atom</button>
      </div>
      <div class="la-clock">${CLOCK}</div>
    </div>`;
  container.append(style, root);
  const $ = (s) => root.querySelector(s);
  const stage = $('.la-stage'), head = $('.la-head'), detail = $('.la-detail'), none = $('.la-none'), colourButton = $('[data-a=colour]');

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  stage.appendChild(renderer.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0b0f16);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000);
  camera.position.set(0, 0, 200);
  scene.add(new THREE.AmbientLight(0xffffff, 1.3));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(-1, 1.4, 1.2); scene.add(sun);
  const group = new THREE.Group(); scene.add(group);

  const geo = new THREE.SphereGeometry(1, 14, 10);
  const mat = new THREE.MeshLambertMaterial();
  const matC = new THREE.MeshLambertMaterial({ depthTest: false, transparent: true });
  let atoms = null, carbons = null, capacity = 0;
  function ensure(n) {
    if (capacity >= n) return;
    for (const m of [atoms, carbons]) if (m) { group.remove(m); m.dispose(); }
    capacity = Math.ceil(Math.max(n, 1600) * 1.2);
    atoms = new THREE.InstancedMesh(geo, mat, capacity);
    carbons = new THREE.InstancedMesh(geo, matC, capacity);
    carbons.renderOrder = 2;
    for (const m of [atoms, carbons]) { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; group.add(m); }
  }
  ensure(1600);

  const frameGeo = new THREE.BufferGeometry().setFromPoints([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => new THREE.Vector3(x / 2, y / 2, 0)));
  const frameLine = new THREE.LineLoop(frameGeo, new THREE.LineBasicMaterial({ color: 0x2b3954 }));
  group.add(frameLine);

  const trailGeo = new THREE.BufferGeometry();
  const trailPos = new Float32Array(TRAIL * 6), trailCol = new Float32Array(TRAIL * 6);
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3).setUsage(THREE.DynamicDrawUsage));
  trailGeo.setAttribute('color', new THREE.BufferAttribute(trailCol, 3).setUsage(THREE.DynamicDrawUsage));
  const trail = new THREE.LineSegments(trailGeo, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true }));
  trail.renderOrder = 3; trail.frustumCulled = false; trail.visible = false; group.add(trail);
  const marker = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true }));
  marker.renderOrder = 4; marker.visible = false; group.add(marker);

  let frame = null, dirty = true, byOrder = false, chosen = null, followed = -1, history = [], lastKey = '', legendKey = '';
  let info = { headline: 'Loading the atom model', detail: '', order: 0, model: '', omitted: [], supported: true };
  const worker = new Worker(new URL('./mdWorker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (ev) => {
    const m = ev.data;
    if (m.type !== 'frame') return;
    frame = m.pos ? m : null;
    info = m.info;
    if (m.error) info = { ...info, headline: 'The atom simulation stopped', detail: m.error.split('\n')[0] };
    // melting and freezing are read by order colours; otherwise element colours, unless the user picked a mode
    byOrder = chosen ?? !!info.showOrder;
    const label = byOrder ? 'Colour: order' : 'Colour: element';
    if (colourButton.textContent !== label) colourButton.textContent = label;
    record();
    dirty = true;
    text();
  };
  worker.onerror = (e) => { head.textContent = 'The atom simulation could not start'; detail.textContent = e.message ?? ''; };

  function record() {
    if (!frame) { history = []; return; }
    if (followed >= frame.order.length) followed = -1;
    if (followed < 0) return;
    // x is stored without the display shift, so that recentring the picture does not smear the path
    const p = [frame.pos[3 * followed] - frame.shiftX, frame.pos[3 * followed + 1], frame.pos[3 * followed + 2]];
    const last = history[history.length - 1];
    if (last && last[0] === p[0] && last[1] === p[1]) return;
    history.push(p);
    if (history.length > TRAIL) history.shift();
  }

  function text() {
    if (head.textContent !== info.headline) head.textContent = info.headline;
    const d = info.kind === 'unsupported' ? '' : info.detail;
    if (detail.textContent !== d) detail.textContent = d;
    none.style.display = frame ? 'none' : 'flex';
    none.textContent = info.kind === 'unsupported' ? info.detail : frame ? '' : info.detail;
    renderer.domElement.style.visibility = frame ? 'visible' : 'hidden';
    $('.la-meter').style.visibility = frame ? 'visible' : 'hidden';
    for (const b of root.querySelectorAll('.la-row button')) b.hidden = !frame;
    $('.la-bar i').style.width = `${Math.round(100 * (info.order ?? 0))}%`;
    $('.la-pct').textContent = `${Math.round(100 * (info.order ?? 0))} %`;
    const gathered = !!frame && frame.order.some((v) => v < 0);
    const key = byOrder ? 'order' : frame ? `${frame.elements.join()}|${gathered}` : '';
    if (key !== legendKey) {
      legendKey = key;
      const item = (c, t) => `<span style="margin-right:8px"><i class="la-sw" style="background:${c}"></i>${t}</span>`;
      $('.la-legend').innerHTML = byOrder ? item('#4f8fd0', 'in a crystal') + item('#f08a30', 'disordered')
        : frame ? frame.elements.map((e) => item(e === 'C' ? CARBON : ELEMENT_COLOUR[e] ?? '#8aa4c8', name(e))).join('') + (gathered ? item(CARBIDE, 'carbon gathering into carbide') : '') : '';
    }
  }

  const m4 = new THREE.Matrix4(), col = new THREE.Color(), base = [];
  function draw() {
    if (!frame) { atoms.count = carbons.count = 0; trail.visible = marker.visible = false; return; }
    const { pos, order, el, elements, radii, box } = frame, n = order.length;
    ensure(n);
    for (let k = 0; k < elements.length; k++) base[k] = new THREE.Color(elements[k] === 'C' ? CARBON : ELEMENT_COLOUR[elements[k]] ?? '#8aa4c8');
    let na = 0, nc = 0;
    const following = followed >= 0;
    for (let i = 0; i < n; i++) {
      const isC = elements[el[i]] === 'C';
      const r = radii[el[i]] * (isC ? 0.85 : 0.74);
      m4.makeScale(r, r, r).setPosition(pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]);
      if (isC) { if (order[i] < 0) col.set(CARBIDE); else col.copy(base[el[i]]); }
      else {
        const inCarbide = order[i] >= 2;
        if (byOrder) col.lerpColors(DISORDERED, ORDERED, inCarbide ? order[i] - 2 : order[i]); else col.copy(base[el[i]]);
        if (inCarbide) col.lerp(CARBIDE_TINT, 0.55);
        col.multiplyScalar((0.72 + 0.28 * (pos[3 * i + 2] / box[2] + 0.5)) * (following ? 0.55 : 1));
      }
      const mesh = isC ? carbons : atoms, k = isC ? nc++ : na++;
      mesh.setMatrixAt(k, m4); mesh.setColorAt(k, col);
    }
    atoms.count = na; carbons.count = nc;
    for (const mesh of [atoms, carbons]) { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }
    frameLine.scale.set(box[0], box[1], 1);
    trail.visible = marker.visible = following;
    if (following) {
      let s = 0;
      const show = (v) => { const u = v + frame.shiftX + box[0] / 2; return u - box[0] * Math.floor(u / box[0]) - box[0] / 2; };
      for (let h = 1; h < history.length; h++) {
        const p = history[h - 1], q = history[h];
        const a = [show(p[0]), p[1], p[2]], b = [show(q[0]), q[1], q[2]];
        if (Math.abs(a[0] - b[0]) > box[0] / 2 || Math.abs(a[1] - b[1]) > box[1] / 2) continue;
        const f = 0.25 + 0.75 * (h / history.length);
        trailPos.set([a[0], a[1], a[2], b[0], b[1], b[2]], 6 * s);
        trailCol.set([f, f, f * 0.35, f, f, f * 0.35], 6 * s);
        s++;
      }
      trailGeo.setDrawRange(0, 2 * s);
      trailGeo.attributes.position.needsUpdate = trailGeo.attributes.color.needsUpdate = true;
      marker.position.set(pos[3 * followed], pos[3 * followed + 1], pos[3 * followed + 2]);
      marker.scale.setScalar(0.75);
    }
    renderer.domElement.style.opacity = String(1 - Math.min(0.85, frame.fade ?? 0));
    fit();
  }

  function fit() {
    const w = stage.clientWidth || 10, h = stage.clientHeight || 10, box = frame?.box ?? [45, 30, 8];
    const half = Math.max(box[1] / 2 + 1.2, (box[0] / 2 + 1.2) * (h / w));
    camera.top = half; camera.bottom = -half; camera.right = (half * w) / h; camera.left = -camera.right;
    camera.updateProjectionMatrix();
  }

  function resize() {
    const w = Math.max(10, stage.clientWidth), h = Math.max(10, stage.clientHeight);
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = `${w}px`; renderer.domElement.style.height = `${h}px`;
    fit(); dirty = true;
  }

  function render() {
    if (!dirty || hidden) return;
    dirty = false;
    draw();
    renderer.render(scene, camera);
  }

  // ---------- controls ----------
  function follow(i) { followed = i; history = []; root.querySelector('[data-a=follow]').setAttribute('aria-pressed', String(i >= 0)); dirty = true; }
  function nearest(x, y) {   // metal atom closest to a point of the picture plane
    let best = -1, bd = Infinity;
    for (let i = 0; frame && i < frame.order.length; i++) {
      if (frame.elements[frame.el[i]] === 'C') continue;
      const d = (frame.pos[3 * i] - x) ** 2 + (frame.pos[3 * i + 1] - y) ** 2 - 0.01 * frame.pos[3 * i + 2];
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  const onClick = (ev) => {
    const a = ev.target.closest('button')?.dataset.a;
    if (!a) return;
    const b = ev.target.closest('button');
    if (a === 'pause' || a === 'slow') {
      const value = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', String(value));
      if (a === 'pause') b.textContent = value ? 'Play' : 'Pause';
      worker.postMessage({ type: a === 'pause' ? 'pause' : 'slow', value });
    } else if (a === 'colour') { byOrder = chosen = !byOrder; b.textContent = byOrder ? 'Colour: order' : 'Colour: element'; dirty = true; text(); }
    else follow(followed >= 0 ? -1 : nearest(0, 0));
  };
  root.addEventListener('click', onClick);

  let drag = null;
  stage.addEventListener('pointerdown', (ev) => { drag = { x: ev.clientX, y: ev.clientY, ry: group.rotation.y, rx: group.rotation.x, moved: false }; stage.setPointerCapture(ev.pointerId); });
  stage.addEventListener('pointermove', (ev) => {
    if (!drag) return;
    const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
    if (Math.hypot(dx, dy) > 4) drag.moved = true;
    group.rotation.y = Math.max(-0.5, Math.min(0.5, drag.ry + dx * 0.004));
    group.rotation.x = Math.max(-0.4, Math.min(0.4, drag.rx + dy * 0.004));
    dirty = true;
  });
  stage.addEventListener('pointerup', (ev) => {
    if (drag && !drag.moved && frame) {
      const r = renderer.domElement.getBoundingClientRect();
      follow(nearest(((ev.clientX - r.left) / r.width - 0.5) * 2 * camera.right, (0.5 - (ev.clientY - r.top) / r.height) * 2 * camera.top));
    }
    drag = null;
  });
  stage.addEventListener('dblclick', () => { group.rotation.set(0, 0, 0); dirty = true; });

  // ---------- sleeping when not seen ----------
  let hidden = false, onScreen = true;
  const sleep = () => { const h = document.hidden || !onScreen; if (h !== hidden) { hidden = h; worker.postMessage({ type: 'hidden', value: h }); dirty = true; } };
  document.addEventListener('visibilitychange', sleep);
  const io = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver((es) => { onScreen = es[es.length - 1].isIntersecting; sleep(); }) : null;
  io?.observe(root);
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  ro?.observe(stage);
  resize();

  // labState as described in the module header of plan.js; cheap to call every frame.
  function update(s) {
    const key = JSON.stringify([Math.round((s?.TK ?? 0) / 4), Math.round((s?.liquidFrac ?? 0) * 100), Math.round(s?.liquidusK ?? 0), s?.selected ?? null, !!s?.frozen,
      s?.temper ? [Math.round(s.temper.fraction * 50), s.temper.stage] : null, s?.eventId ?? 0,
      (s?.phases ?? []).map((p) => [p.name, Math.round(p.frac * 100), Object.entries(p.x ?? {}).map(([k, v]) => [k, Math.round(v * 500)])])]);
    if (key === lastKey) return;
    lastKey = key;
    const zones = s.frozen?.phases?.map((p) => ({ name: p.name, frac: p.frac }));
    worker.postMessage({ type: 'state', state: {
      TK: s.TK, liquidFrac: s.liquidFrac, solidusK: s.solidusK, liquidusK: s.liquidusK, selected: s.selected ?? null, eventId: s.eventId,
      frozen: s.frozen ? { phases: zones ?? [] } : null, temper: s.temper ? { fraction: s.temper.fraction, stage: s.temper.stage } : null,
      phases: (s.phases ?? []).map((p) => ({ name: p.name, label: p.label, frac: p.frac, x: { ...p.x } })),
    } });
  }

  function dispose() {
    worker.terminate();
    ro?.disconnect(); io?.disconnect();
    document.removeEventListener('visibilitychange', sleep);
    for (const m of [atoms, carbons]) m.dispose();
    geo.dispose(); mat.dispose(); matC.dispose(); frameGeo.dispose(); trailGeo.dispose();
    renderer.dispose(); renderer.forceContextLoss?.();
    root.remove(); style.remove();
  }

  return { update, render, resize, dispose, info: () => info };
}
