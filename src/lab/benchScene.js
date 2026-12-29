// Human-scale bench for the metal lab. The crucible is the centre of the scene: its wall is translucent so the metal shows.
// The metal is lumps (coloured by element) when solid and cold; the fill level follows the volume of metal; melt glows with
// temperature (src/render/color.js). Two LIQUID phases are two layers, the denser at the bottom, each labelled.
// After a quench the cast bar drops into the bucket and lies beside it ("parked"); heating or pouring brings it back.
import * as THREE from 'three';
import { OrbitControls } from '../../vendor/three/OrbitControls.js';
import { chargeColor, smoothstep } from '../render/color.js';
import { mulberry32 } from '../util/rng.js';
import { ELEMENT_COLOUR, hexToRgb } from './labCharts.js';

const CRUCIBLE_R = 0.085;
const METAL_R = 0.077;
const N_LUMPS = 320;
const N_BEADS = 220;
const STEAM_MAX = 160;
const BUCKET_X = 0.24;
const BUCKET_Z = 0.1;
const V_FULL_CM3 = 120;      // metal volume that fills the crucible to the drawn full height
const DROP_S = 1.2;
const RETURN_S = 0.9;
const ORE = [0.3, 0.29, 0.28];
// Base colour of a liquid layer: the metal colour of its richest element (by wt%, from L.w when the caller passes it).
// Without a composition each layer gets its own fixed hue, so the two layers never look alike.
const LAYER_FALLBACK = ['#8aa4c8', '#d9a066'];
function layerMetal(L, i) {
  let hex = null;
  if (L.w) {
    const top = Object.entries(L.w).sort((a, b) => b[1] - a[1])[0];
    if (top && top[1] > 0) hex = ELEMENT_COLOUR[top[0]] ?? null;
  }
  return hexToRgb(hex ?? LAYER_FALLBACK[i % LAYER_FALLBACK.length]).map((v) => v / 255);
}

export function createBenchScene(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x06080c);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.01, 50);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0.1, 0.07, 0.03);
  camera.position.set(0.1, 0.3, 0.62);
  controls.enableDamping = true;
  controls.maxDistance = 1.6;
  controls.minDistance = 0.25;

  scene.add(new THREE.HemisphereLight(0xbfd0ea, 0x1a1c22, 0.9));
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(0.5, 1.2, 0.8);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x9db4d8, 0.5);
  fill.position.set(-0.8, 0.6, 0.4);
  scene.add(fill);
  const glow = new THREE.PointLight(0xff8c50, 0, 1.2, 2);
  glow.position.set(0, 0.16, 0.05);
  scene.add(glow);

  const disposables = [];
  const track = (o) => { disposables.push(o); return o; };

  // base, chamber (faint), crucible (translucent wall so the metal shows), floor
  const base = track(new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.03, 72), new THREE.MeshStandardMaterial({ color: 0x2a2f38, roughness: 0.8 })));
  base.position.y = -0.015;
  scene.add(base);
  const chamber = track(new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.42, 0.62, 72, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x7fa6c9, transparent: true, opacity: 0.04, depthWrite: false, side: THREE.DoubleSide, roughness: 0.15 }),
  ));
  chamber.position.y = 0.31;
  scene.add(chamber);
  const wallMat = track(new THREE.MeshStandardMaterial({
    color: 0x6b6f78, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.1,
  }));
  const crucible = track(new THREE.Mesh(new THREE.CylinderGeometry(CRUCIBLE_R + 0.01, CRUCIBLE_R, 0.1, 72, 1, true), wallMat));
  crucible.position.y = 0.05;
  scene.add(crucible);
  const rim = track(new THREE.Mesh(new THREE.TorusGeometry(CRUCIBLE_R + 0.006, 0.0035, 10, 72), new THREE.MeshStandardMaterial({ color: 0x4a4e57, roughness: 0.7 })));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.1;
  scene.add(rim);
  const floor = track(new THREE.Mesh(new THREE.CircleGeometry(CRUCIBLE_R, 64), new THREE.MeshStandardMaterial({ color: 0x2b2b2f, roughness: 0.9 })));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.002;
  scene.add(floor);

  // electrodes
  const electrodeMat = track(new THREE.MeshStandardMaterial({ color: 0x555a66, emissive: 0xff5a1a, emissiveIntensity: 0, roughness: 0.4 }));
  for (const x of [-0.12, 0.12]) {
    const mm = track(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.55, 20), electrodeMat));
    mm.position.set(x, 0.42, 0);
    scene.add(mm);
  }

  // quench bucket beside the crucible, with its bath
  const bucket = track(new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.06, 0.11, 40, 1, true), new THREE.MeshStandardMaterial({ color: 0x5b626e, roughness: 0.7, side: THREE.DoubleSide })));
  bucket.position.set(BUCKET_X, 0.055, BUCKET_Z);
  scene.add(bucket);
  const bucketFloor = track(new THREE.Mesh(new THREE.CircleGeometry(0.06, 40), new THREE.MeshStandardMaterial({ color: 0x3a3f49 })));
  bucketFloor.rotation.x = -Math.PI / 2;
  bucketFloor.position.set(BUCKET_X, 0.001, BUCKET_Z);
  scene.add(bucketFloor);
  const bathMat = track(new THREE.MeshStandardMaterial({ color: 0x3f7fb8, transparent: true, opacity: 0.6, roughness: 0.2 }));
  const bath = track(new THREE.Mesh(new THREE.CircleGeometry(0.068, 40), bathMat));
  bath.rotation.x = -Math.PI / 2;
  bath.position.set(BUCKET_X, 0.075, BUCKET_Z);
  bath.visible = false;
  scene.add(bath);

  // solid lumps: pile layout and pool layout
  const rnd = mulberry32(20261225);
  const pile = new Float32Array(N_LUMPS * 3), slump = new Float32Array(N_LUMPS * 3);
  for (let i = 0; i < N_LUMPS; i++) {
    const r = METAL_R * 0.92 * Math.sqrt(rnd()), th = rnd() * Math.PI * 2;
    pile.set([r * Math.cos(th), 0.012 + rnd() * 0.02, r * Math.sin(th)], i * 3);
    const rp = METAL_R * Math.sqrt(rnd()), thp = rnd() * Math.PI * 2;
    slump.set([rp * Math.cos(thp), 0.006 + rnd() * 0.004, rp * Math.sin(thp)], i * 3);
  }
  const lumpMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.2, emissive: 0x000000 }));
  const lumps = track(new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.0125, 0), lumpMat, N_LUMPS));
  lumps.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  lumps.frustumCulled = false;
  lumps.count = 0;
  scene.add(lumps);
  const lumpColours = Array.from({ length: N_LUMPS }, () => new THREE.Color());
  let lumpKey = '';

  // two liquid layers: each a cylinder whose height follows its share of the melt
  const poolGeo = track(new THREE.CylinderGeometry(METAL_R, METAL_R, 1, 56, 1, false));
  const poolMats = [0, 1].map(() => track(new THREE.MeshStandardMaterial({ color: 0xff8c50, emissive: 0xff5a1a, emissiveIntensity: 0.4, roughness: 0.8, metalness: 0 })));
  const pools = poolMats.map((mat) => { const pm = track(new THREE.Mesh(poolGeo, mat)); pm.visible = false; scene.add(pm); return pm; });
  // the interface between the two layers: a thin bright disc, so the boundary reads at any angle
  const seatMat = track(new THREE.MeshStandardMaterial({ color: 0xfff3dc, emissive: 0xffe0a0, emissiveIntensity: 1.0, roughness: 0.3 }));
  const seam = track(new THREE.Mesh(new THREE.CylinderGeometry(METAL_R + 0.0018, METAL_R + 0.0018, 0.0035, 56, 1, false), seatMat));
  seam.visible = false;
  scene.add(seam);

  // pour beads
  const beadGeo = track(new THREE.SphereGeometry(0.0065, 8, 6));
  const beadMat = track(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const beads = track(new THREE.InstancedMesh(beadGeo, beadMat, N_BEADS));
  beads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  beads.frustumCulled = false;
  scene.add(beads);
  const beadState = Array.from({ length: N_BEADS }, () => ({ alive: false, p: new THREE.Vector3(), v: new THREE.Vector3() }));
  let beadCursor = 0, pourLeft = 0, pourColour = null, pourTimer = 0;

  // quench bar: hidden, dropping, parked beside the bucket, or returning to the crucible
  const bar = track(new THREE.Mesh(track(new THREE.CylinderGeometry(1, 1, 0.14, 32)), track(new THREE.MeshStandardMaterial({ color: 0x9aa0aa, emissive: 0xff5a1a, emissiveIntensity: 0, roughness: 0.5 }))));
  bar.visible = false;
  scene.add(bar);
  const barMat = bar.material;
  const barGeo = bar.geometry;
  const steamGeo = track(new THREE.BufferGeometry());
  const steamPos = new Float32Array(STEAM_MAX * 3);
  const steamVel = new Float32Array(STEAM_MAX * 3);
  const steamLife = new Float32Array(STEAM_MAX);
  steamGeo.setAttribute('position', new THREE.BufferAttribute(steamPos, 3));
  // round soft puffs: a radial gradient sprite, not a square point
  const puff = document.createElement('canvas');
  puff.width = puff.height = 64;
  const pctx = puff.getContext('2d');
  const grad = pctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  pctx.fillStyle = grad;
  pctx.fillRect(0, 0, 64, 64);
  const steamMat = track(new THREE.PointsMaterial({ color: 0xdfe8f2, map: track(new THREE.CanvasTexture(puff)), size: 0.05, transparent: true, opacity: 0.6, depthWrite: false, alphaTest: 0.01 }));
  const steam = track(new THREE.Points(steamGeo, steamMat));
  steam.frustumCulled = false;
  scene.add(steam);
  let steamOn = 0, steamCursor = 0;
  let barState = 'hidden', barT = 0, barQ = null, barHot = [1, 0.5, 0.2];

  const dummy = new THREE.Object3D();
  const colour = new THREE.Color();
  const PARK = { x: BUCKET_X - 0.02, y: 0.012, z: BUCKET_Z + 0.13 };
  const CENTRE = { x: 0, y: 0.04, z: 0 };
  let lastElements = [];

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

  // Per-lump base colours follow the element fractions (by mass): lumps are striped in element order.
  function setLumpColours(elements, count) {
    const key = elements.map((e) => `${e.el}${e.frac.toFixed(2)}`).join(',') + `|${count}`;
    if (key === lumpKey) return;
    lumpKey = key;
    const list = elements.length ? elements : [{ el: 'FE', colour: '#8aa4c8', frac: 1 }];
    for (let i = 0; i < count; i++) {
      const u = (i + 0.5) / count;
      let acc = 0, pick = list[list.length - 1];
      for (const e of list) { acc += e.frac; if (u <= acc) { pick = e; break; } }
      const hex = pick.colour ?? ELEMENT_COLOUR[pick.el] ?? '#8aa4c8';
      lumpColours[i].set(hex).lerp(new THREE.Color().setRGB(ORE[0], ORE[1], ORE[2]), 0.25);
    }
  }

  // update({ TC, liquidFrac, liquids: [{key, label, density, frac, w?}], elements: [{el, colour, frac}], amount (g),
  //          w = wt% per element of that liquid layer (sets its base colour);
  //          power_kW, dt, barParked, frozen })
  function update({ TC = 25, liquidFrac = 0, liquids = [], elements = [], amount = 0, power_kW = 0, dt = 0, barParked = false, frozen = null }) {
    lastElements = elements;
    const hot = chargeColor(TC);
    const hotness = smoothstep(500, 950, TC);
    electrodeMat.emissiveIntensity = Math.min(1, power_kW / 8) * 0.35;
    glow.intensity = 0.02 + 0.22 * smoothstep(600, 1200, TC);
    glow.color.setRGB(hot[0], hot[1], hot[2]);

    // bar state machine
    if (barState === 'dropping') {
      barT += dt;
      if (barT >= DROP_S) { barState = 'parked'; barT = 0; }
    } else if (barState === 'parked' && !barParked) { barState = 'returning'; barT = 0; }
    else if (barState === 'returning') { barT += dt; if (barT >= RETURN_S) { barState = 'hidden'; barT = 0; } }
    const metalOut = barState === 'dropping' || barState === 'parked' || (barState === 'hidden' && barParked && frozen);

    // volume and fill level (metal volume from the elements' densities; passed in as amount and the liquids)
    const volFrac = Math.min(1, amount / 240);
    const fillTop = amount > 0 ? 0.012 + 0.05 * Math.min(1, volFrac * 2.2) : 0;

    // lumps: solid part, which slumps into the pool as it melts
    const count = amount > 0 && !metalOut ? Math.min(N_LUMPS, Math.round(30 + 4 * Math.sqrt(amount))) : 0;
    setLumpColours(elements, Math.max(1, Math.min(N_LUMPS, Math.round(30 + 4 * Math.sqrt(Math.max(1, amount))))));
    const f = smoothstep(0.05, 0.95, liquidFrac);
    const glowAmt = smoothstep(600, 1000, TC);
    lumpMat.emissive.setRGB(hot[0] * glowAmt, hot[1] * glowAmt, hot[2] * glowAmt);
    lumpMat.emissiveIntensity = 0.35 + 0.9 * glowAmt;
    lumps.count = count;
    for (let i = 0; i < count; i++) {
      const k = i * 3;
      const s = 1 - smoothstep(0.7, 0.97, liquidFrac);
      dummy.position.set(
        pile[k] + (slump[k] - pile[k]) * f,
        pile[k + 1] * (0.5 + 0.5 * fillTop / 0.05) + (slump[k + 1] - pile[k + 1] * (0.5 + 0.5 * fillTop / 0.05)) * f,
        pile[k + 2] + (slump[k + 2] - pile[k + 2]) * f,
      );
      dummy.scale.setScalar(Math.max(0.05, s));
      dummy.updateMatrix();
      lumps.setMatrixAt(i, dummy.matrix);
      colour.copy(lumpColours[i]).lerp(new THREE.Color().setRGB(hot[0], hot[1], hot[2]), hotness);
      lumps.setColorAt(i, colour);
    }
    lumps.instanceMatrix.needsUpdate = true;
    if (lumps.instanceColor) lumps.instanceColor.needsUpdate = true;

    // liquid layers: heights share the liquid fraction; the denser layer is at the bottom
    const liq = liquids.filter((l) => l.frac > 0.001).sort((a, b) => b.density - a.density);
    const liqSum = liq.reduce((a, l) => a + l.frac, 0) || 1;
    const meltH = frozen ? 0 : Math.min(1, liquidFrac) * (0.012 + 0.05 * Math.min(1, volFrac * 2.2));
    let yBase = 0.002, seamY = null;
    pools.forEach((pm, i) => {
      const L = liq[i];
      if (!L || meltH <= 0) { pm.visible = false; return; }
      const h = Math.max(0.002, meltH * (L.frac / liqSum));
      pm.visible = true;
      pm.scale.set(1, h, 1);
      pm.position.set(0, yBase + h / 2, 0);
      // each layer: the metal colour of its richest element, pulled towards the temperature glow
      const metal = layerMetal(L, i);
      const glowMix = 0.22 + 0.2 * smoothstep(800, 1400, TC);
      const c = metal.map((v, k) => v + (hot[k] - v) * glowMix);
      pm.material.color.setRGB(c[0], c[1], c[2]);
      // the denser (bottom) layer is duller and glows less; the lighter top layer is glossier and brighter
      const g = smoothstep(900, 1500, TC);
      pm.material.emissive.setRGB(hot[0] * 0.8, hot[1] * 0.5, hot[2] * 0.3);
      pm.material.emissiveIntensity = (i === 0 ? 0.1 : 0.32) * g + 0.12;
      pm.material.roughness = i === 0 ? 0.8 : 0.35;
      if (i === 0) seamY = yBase + h;
      yBase += h;
    });
    seam.visible = seamY !== null && pools[1].visible;
    if (seam.visible) seam.position.set(0, seamY, 0);
    layerLabels = pools.map((pm, i) => ({ i, visible: pm.visible, label: liq[i] ? `${liq[i].label} (${(liq[i].frac * 100).toFixed(0)}%)` : '', y: pm.position.y + (pm.scale.y || 0) / 2 }));

    // pour stream
    if (pourLeft > 0) {
      pourTimer -= dt;
      if (pourTimer <= 0) {
        pourTimer = 0.03;
        pourLeft -= 1;
        const b = beadState[beadCursor];
        beadCursor = (beadCursor + 1) % N_BEADS;
        b.alive = true;
        b.p.set((rnd() - 0.5) * 0.012, 0.55, (rnd() - 0.5) * 0.012);
        b.v.set(0, -0.2, 0);
        beadMat.color.set(pourColour ?? 0xffffff);
      }
    }
    for (let i = 0; i < N_BEADS; i++) {
      const b = beadState[i];
      if (!b.alive) { dummy.position.set(0, -10, 0); dummy.scale.setScalar(0); }
      else {
        b.v.y -= 9.8 * dt;
        b.p.addScaledVector(b.v, dt);
        if (b.p.y < 0.1) { b.alive = false; dummy.position.set(0, -10, 0); dummy.scale.setScalar(0); }
        else { dummy.position.copy(b.p); dummy.scale.setScalar(1); }
      }
      dummy.updateMatrix();
      beads.setMatrixAt(i, dummy.matrix);
    }
    beads.instanceMatrix.needsUpdate = true;

    // bar: drop along an arc, park beside the bucket, return to the crucible
    bar.visible = barState !== 'hidden';
    if (barQ) {
      const cool = Math.min(1, Math.max(0, (barQ.elapsed - DROP_S) / 4));
      barMat.color.setRGB(barHot[0] * (1 - cool) + 0.32 * cool, barHot[1] * (1 - cool) + 0.32 * cool, barHot[2] * (1 - cool) + 0.34 * cool);
      barMat.emissiveIntensity = 0.7 * (1 - cool);
      barQ.elapsed += dt;
    }
    if (barState === 'dropping') {
      const u = Math.min(1, barT / DROP_S);
      const a = CENTRE, b = PARK;
      bar.position.set(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u + 0.16 * Math.sin(Math.PI * u), a.z + (b.z - a.z) * u);
      bar.rotation.set(0, 0, (Math.PI / 2) * u);
    } else if (barState === 'parked') {
      bar.position.set(PARK.x, PARK.y, PARK.z);
      bar.rotation.set(0, 0, Math.PI / 2);
    } else if (barState === 'returning') {
      const u = Math.min(1, barT / RETURN_S), e = u * u * (3 - 2 * u);
      bar.position.set(PARK.x + (CENTRE.x - PARK.x) * e, PARK.y + (CENTRE.y - PARK.y) * e + 0.12 * Math.sin(Math.PI * e), PARK.z + (CENTRE.z - PARK.z) * e);
      bar.rotation.set(0, 0, (Math.PI / 2) * (1 - e));
    }
    if (barQ) {
      const rBar = Math.min(0.03, Math.max(0.008, (barQ.dia / 2) * 0.0015));
      bar.scale.set(rBar, 1, rBar);
    }

    // steam while the bar hisses in the bath
    const wet = barQ && barQ.wet && barState === 'dropping' ? false : barQ && barQ.wet && barState !== 'hidden';
    if (barState === 'dropping' && barT > DROP_S * 0.8 && barQ?.wet) steamOn = 1;
    if (wet && barState === 'parked' && barQ.elapsed < DROP_S + 3) steamOn = Math.max(steamOn, 0.6);
    bath.visible = !!(barQ && barQ.wet && barState === 'parked');
    if (bath.visible) bathMat.color.set(barQ.oil ? 0x8a5a24 : 0x3f7fb8);
    if (steamOn > 0) {
      steamOn = Math.max(0, steamOn - dt * 0.15);
      for (let k = 0; k < 2; k++) {
        const i = steamCursor; steamCursor = (steamCursor + 1) % STEAM_MAX;
        steamPos[3 * i] = BUCKET_X + (rnd() - 0.5) * 0.08; steamPos[3 * i + 1] = 0.11; steamPos[3 * i + 2] = BUCKET_Z + (rnd() - 0.5) * 0.08;
        steamVel[3 * i] = (rnd() - 0.5) * 0.02; steamVel[3 * i + 1] = 0.12 + rnd() * 0.08; steamVel[3 * i + 2] = (rnd() - 0.5) * 0.02;
        steamLife[i] = 1;
      }
    }
    for (let i = 0; i < STEAM_MAX; i++) {
      if (steamLife[i] <= 0) { steamPos[3 * i + 1] = -10; continue; }
      steamLife[i] = Math.max(0, steamLife[i] - dt * 0.35);
      steamPos[3 * i] += steamVel[3 * i] * dt;
      steamPos[3 * i + 1] += steamVel[3 * i + 1] * dt;
      steamPos[3 * i + 2] += steamVel[3 * i + 2] * dt;
    }
    steamGeo.attributes.position.needsUpdate = true;
  }

  let layerLabels = [];

  // pour a stream of beads of an element
  function pour(el, grams) {
    pourColour = ELEMENT_COLOUR[el] ?? '#ffffff';
    pourLeft += Math.max(6, Math.min(60, Math.round(Math.sqrt(grams) * 3)));
    pourTimer = 0;
  }

  // quench: the bar starts in the crucible at its temperature and drops beside the bucket
  function quench({ TC0 = 800, diameterMm = 25, bathKey = 'water' }) {
    barQ = { elapsed: 0, dia: diameterMm, wet: bathKey !== 'air', oil: bathKey.startsWith('oil') };
    const hot = chargeColor(TC0);
    barHot = hot;
    barState = 'dropping'; barT = 0;
    steamOn = 0;
  }

  // back to a fresh crucible
  function reset() {
    barState = 'hidden'; barT = 0; barQ = null;
    bar.visible = false; bath.visible = false;
    steamOn = 0; steamLife.fill(0);
    pourLeft = 0;
    for (const b of beadState) b.alive = false;
    lumpKey = '';
  }

  // screen positions of the liquid layer labels (px inside the bench container)
  function layerLabelPositions() {
    const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight;
    const v = new THREE.Vector3();
    return layerLabels.filter((l) => l.visible).map((l) => {
      v.set(0.1, l.y, 0.0).project(camera);
      return { i: l.i, text: l.label, x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h };
    });
  }

  function render() {
    controls.update();
    renderer.render(scene, camera);
  }

  function dispose() {
    if (ro) ro.disconnect(); else window.removeEventListener('resize', resize);
    for (const o of disposables) {
      o.geometry?.dispose?.();
      o.material?.dispose?.();
      o.dispose?.();
    }
    controls.dispose();
    renderer.dispose();
    renderer.forceContextLoss?.();
    renderer.domElement.remove();
  }

  return { update, pour, quench, reset, render, resize, dispose, layerLabelPositions, get barState() { return barState; }, get _lastElements() { return lastElements; } };
}
