// Three.js view of the vacuum-furnace bench: chamber, crucible, electrodes,
// and the charge as particles. The charge is drawn as a pile of particles
// that flattens into a pool as the melt fraction rises. Particle colour is
// driven by temperature (see color.js).
import * as THREE from 'three';
import { OrbitControls } from '../../vendor/three/OrbitControls.js';
import { chargeColor, smoothstep } from './color.js';

// Small deterministic PRNG (mulberry32) so the charge layout is reproducible.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const N_PARTICLES = 900;
const CRUCIBLE_R = 0.085;   // m, inner radius of crucible
const CRUCIBLE_Y0 = 0.0;    // crucible floor
const POOL_DEPTH = 0.018;   // m, pool thickness at full melt

export function createBench(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x06080c);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 50);
  camera.position.set(0.0, 0.42, 0.95);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.12, 0);
  controls.enableDamping = true;
  controls.maxDistance = 3;
  controls.minDistance = 0.3;

  scene.add(new THREE.AmbientLight(0x6a7388, 0.9));
  const key = new THREE.DirectionalLight(0xdfe8ff, 0.8);
  key.position.set(0.8, 1.6, 1.0);
  scene.add(key);

  // Chamber wall: a transparent cylinder, and a base plate.
  const chamber = new THREE.Mesh(
    new THREE.CylinderGeometry(0.34, 0.34, 0.62, 72, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0x7fa6c9, transparent: true, opacity: 0.07,
      depthWrite: false, side: THREE.DoubleSide, roughness: 0.15,
    }),
  );
  chamber.position.y = 0.31;
  scene.add(chamber);
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.36, 0.36, 0.03, 72),
    new THREE.MeshStandardMaterial({ color: 0x2a2f38, roughness: 0.8 }),
  );
  base.position.y = -0.015;
  scene.add(base);

  // Crucible (graphite-grey), open top.
  const crucible = new THREE.Mesh(
    new THREE.CylinderGeometry(CRUCIBLE_R + 0.012, CRUCIBLE_R, 0.09, 64, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x3b3b3f, roughness: 0.9, side: THREE.DoubleSide }),
  );
  crucible.position.y = CRUCIBLE_Y0 + 0.045;
  scene.add(crucible);
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(CRUCIBLE_R, 64),
    new THREE.MeshStandardMaterial({ color: 0x2b2b2f, roughness: 0.9 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = CRUCIBLE_Y0 + 0.002;
  scene.add(floor);

  // Electrodes: two rods from the chamber lid, glowing with electrode power.
  const electrodeMat = new THREE.MeshStandardMaterial({ color: 0x555a66, emissive: 0xff5a1a, emissiveIntensity: 0, roughness: 0.4 });
  const electrodes = [-0.12, 0.12].map((x) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.55, 24), electrodeMat);
    m.position.set(x, 0.42, 0);
    scene.add(m);
    return m;
  });

  // Charge: particles. Solid layout is a random pile; liquid is a flat pool.
  const rnd = mulberry32(20261225);
  const solidPos = new Float32Array(N_PARTICLES * 3);
  const poolPos = new Float32Array(N_PARTICLES * 3);
  for (let i = 0; i < N_PARTICLES; i++) {
    const r = CRUCIBLE_R * 0.9 * Math.sqrt(rnd());
    const th = rnd() * Math.PI * 2;
    solidPos.set([r * Math.cos(th), 0.012 + rnd() * 0.06, r * Math.sin(th)], i * 3);
    const rp = CRUCIBLE_R * 0.92 * Math.sqrt(rnd());
    const thp = rnd() * Math.PI * 2;
    poolPos.set([rp * Math.cos(thp), 0.008 + rnd() * POOL_DEPTH, rp * Math.sin(thp)], i * 3);
  }
  const particleGeo = new THREE.SphereGeometry(0.0095, 10, 8);
  const particleMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const charge = new THREE.InstancedMesh(particleGeo, particleMat, N_PARTICLES);
  charge.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(charge);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const rgb = [0, 0, 0];

  // Initialise instance matrices at the solid layout.
  for (let i = 0; i < N_PARTICLES; i++) {
    dummy.position.set(solidPos[i * 3], solidPos[i * 3 + 1], solidPos[i * 3 + 2]);
    dummy.updateMatrix();
    charge.setMatrixAt(i, dummy.matrix);
  }
  charge.instanceMatrix.needsUpdate = true;

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = w + 'px';
    renderer.domElement.style.height = h + 'px';
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  // state: { TC: temperature C, meltFrac: lever-rule liquid fraction 0..1, power_kW }
  function update(state) {
    const f = Math.min(1, Math.max(0, state.meltFrac));
    // Sag: pool particles flatten; solid pile stays until it melts.
    const s = smoothstep(0, 1, f);
    for (let i = 0; i < N_PARTICLES; i++) {
      const k = i * 3;
      dummy.position.set(
        solidPos[k] + (poolPos[k] - solidPos[k]) * s,
        solidPos[k + 1] + (poolPos[k + 1] - solidPos[k + 1]) * s,
        solidPos[k + 2] + (poolPos[k + 2] - solidPos[k + 2]) * s,
      );
      dummy.updateMatrix();
      charge.setMatrixAt(i, dummy.matrix);
      chargeColor(state.TC, rgb);
      col.setRGB(rgb[0], rgb[1], rgb[2]);
      charge.setColorAt(i, col);
    }
    charge.instanceMatrix.needsUpdate = true;
    if (charge.instanceColor) charge.instanceColor.needsUpdate = true;
    electrodeMat.emissiveIntensity = Math.min(1, state.power_kW / 8) * 0.8;
  }

  function render() {
    controls.update();
    renderer.render(scene, camera);
  }

  return { renderer, scene, camera, controls, update, render, resize };
}
