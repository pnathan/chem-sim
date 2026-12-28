// Solid-liquid coexistence for the Morse Cu model. Usage: node scripts/coexistence.mjs <T_K> [production_ps]
// 4x4x8 fcc cells. Stage 1: the top half is melted (3000 K) while the bottom half stays crystalline (300 K), volume fixed.
// Stage 2: the whole box is run at the target temperature (NPT, Berendsen). The crystalline density wave along z,
//   A(t) = | (1/N) sum_j exp(i k z_j) |,  k = 4 pi / a  (the (200) layer spacing),
// is recorded; it grows if the solid advances (T < Tm) and decays if it melts (T > Tm).
import fs from 'node:fs';
import zlib from 'node:zlib';
import { MorseMD, INTERNAL_TIME_FS } from '../src/model/morseMD.js';
import { EamMD, parseSetfl, parseFuncfl } from '../src/model/eamMD.js';
const T = Number(process.argv[2]), prodPs = Number(process.argv[3] || 40), model = process.argv[4] || 'morse';   // model: morse | eam
const dt = 0.2, psPerStep = (dt * INTERNAL_TIME_FS) / 1000, kB = 8.617333262e-5;
// model: morse | eam (Mishin Cu) | zhou:<Symbol> (Zhou 2004 16-metal table). Melt-preparation temperature scales with the real melting point.
let md, aLat, Tprep = 4500, nxy = 4;
if (model.startsWith('alloy:')) {   // alloy:<path to (gz) setfl>:<host>:<solute>:<solute atom fraction>  - random substitutional fcc alloy, SAME composition in both halves
  const [, path, host, solute, frac] = model.split(':');
  const raw = fs.readFileSync(path); const tb = parseSetfl((path.endsWith('.gz') ? zlib.gunzipSync(raw) : raw).toString('utf8'));
  const hi = tb.elements.findIndex((e) => e.symbol === host), si = tb.elements.findIndex((e) => e.symbol === solute);
  aLat = tb.elements[hi].a0 * (1.02 + 0.0026 * 100 * Number(frac) / 3.615);
  nxy = Math.ceil((2.05 * tb.cutoff) / aLat);
  md = new EamMD({ table: tb, element: hi, nx: nxy, ny: nxy, nz: 2 * nxy, a: aLat, T: 300, seed: 11 });
  const { randomTypes } = await import('../src/model/alloyLattice.js');
  md.setTypes(randomTypes(md.n, hi, si, Number(frac), 5)); md.computeForces();
  Tprep = Number(process.argv[5] || 3.3 * T);
} else if (model.startsWith('file:')) {   // file:<path to single-element setfl / eam.fs / funcfl (.eam)>:<Symbol>[:<structure>:<equilibrium a>]
  const [, path, sym, structure, aEq] = model.split(':');
  const raw = fs.readFileSync(path); const txt = (path.endsWith('.gz') ? zlib.gunzipSync(raw) : raw).toString('utf8');
  const tb = /\.eam(\.gz)?$/.test(path) ? parseFuncfl(txt) : parseSetfl(txt);
  const E = tb.elements.find((e) => e.symbol === sym) || tb.elements[0]; aLat = (aEq ? Number(aEq) : E.a0) * 1.02;
  nxy = Math.ceil((2.05 * tb.cutoff) / aLat);
  md = new EamMD({ table: tb, element: E.symbol, nx: nxy, ny: nxy, nz: 2 * nxy, a: aLat, T: 300, seed: 11, structure });
  Tprep = Number(process.argv[5] || 3.3 * T);
} else if (model.startsWith('zhou:')) {
  const sym = model.slice(5);
  const tb = parseSetfl(zlib.gunzipSync(fs.readFileSync(new URL('../src/data/eam/Zhou04_16metals.eam.alloy.gz', import.meta.url))).toString('utf8'));
  const E = tb.elements.find((e) => e.symbol === sym); aLat = E.a0 * 1.02;
  nxy = Math.ceil((2.05 * tb.cutoff) / aLat);
  md = new EamMD({ table: tb, element: sym, nx: nxy, ny: nxy, nz: 2 * nxy, a: aLat, T: 300, seed: 11 });
  Tprep = Number(process.argv[5] || 3.3 * T);
} else {
  const table = model === 'eam' ? parseSetfl(fs.readFileSync(new URL('../src/data/eam/Cu01.eam.alloy', import.meta.url), 'utf8')) : null;
  aLat = table ? 3.63 : 3.6265;
  md = table ? new EamMD({ table, nx: 4, ny: 4, nz: 8, a: aLat, T: 300, seed: 11 }) : new MorseMD({ nx: 4, ny: 4, nz: 8, a: aLat, T: 300, seed: 11 });
}
const regionRescale = (zlo, zhi, Tt) => {
  let ke = 0, cnt = 0;
  for (let i = 0; i < md.n; i++) { const z = md.x[3 * i + 2]; if (z >= zlo && z < zhi) { ke += md.v[3 * i] ** 2 + md.v[3 * i + 1] ** 2 + md.v[3 * i + 2] ** 2; cnt++; } }
  const t = (md.pot.mass * ke) / (3 * cnt * kB); if (t <= 0) return;
  const s = Math.sqrt(Tt / t);
  for (let i = 0; i < md.n; i++) { const z = md.x[3 * i + 2]; if (z >= zlo && z < zhi) { md.v[3 * i] *= s; md.v[3 * i + 1] *= s; md.v[3 * i + 2] *= s; } }
};
// Stage 1a: melt the top half briefly at 4500 K while the bottom half is held at the target temperature.
// The crystalline half is held at its lattice sites (velocities zero) during this stage so heat from the melt cannot disorder it; it is released in stage 1b.
const x00 = md.x.slice(), Lz0 = md.Lz, bottom = [];
for (let i = 0; i < md.n; i++) if (x00[3 * i + 2] < Lz0 / 2) bottom.push(i);
const stage1 = Math.round(3 / psPerStep);
for (let i = 0; i < stage1; i++) {
  md.step(dt, {});
  for (const b of bottom) { md.x[3 * b] = x00[3 * b]; md.x[3 * b + 1] = x00[3 * b + 1]; md.x[3 * b + 2] = x00[3 * b + 2]; md.v[3 * b] = md.v[3 * b + 1] = md.v[3 * b + 2] = 0; }
  if (i % 10 === 0) regionRescale(Lz0 / 2, Lz0, Tprep);
}
// Stage 1b: both halves to the target temperature (fixed volume), so the melt is at T before the production run.
const stage1b = Math.round(1.5 / psPerStep);
for (let i = 0; i < stage1b; i++) {
  md.step(dt, {});
  if (i % 10 === 0) { regionRescale(0, md.Lz / 2, T); regionRescale(md.Lz / 2, md.Lz, T); }
}
const amp = () => {
  const k = (4 * Math.PI) / (md.Lx / nxy); let re = 0, im = 0;   // k follows the (thermally expanded) lattice constant
  for (let i = 0; i < md.n; i++) { const p = k * md.x[3 * i + 2]; re += Math.cos(p); im += Math.sin(p); }
  return Math.hypot(re, im) / md.n;
};
const hist = [];
const stage2 = Math.round(prodPs / psPerStep), every = Math.round(1 / psPerStep);
for (let i = 0; i < stage2; i++) {
  md.step(dt, { Ttarget: T, tauT: 10, Ptarget: 0, tauP: 50 });
  if (i % every === 0) hist.push(amp());
}
// A(t) is the density-wave amplitude along z; averaged by third to see the trend.
const third = Math.floor(hist.length / 3);
const mean = (arr) => arr.reduce((p, c) => p + c, 0) / arr.length;
const m1 = mean(hist.slice(0, third)), m3 = mean(hist.slice(-third));
console.log(`T=${T} K  amplitude first third ${m1.toFixed(3)}  last third ${m3.toFixed(3)}  change ${(m3 - m1).toFixed(3)}  -> ${m3 - m1 > 0.02 ? 'SOLID GROWS' : m3 - m1 < -0.02 ? 'MELTS' : 'stable'}  (a=${(md.Lx / nxy).toFixed(3)}, n=${md.n})`);
