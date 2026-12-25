// Solid-liquid coexistence for the Morse Cu model. Usage: node scripts/coexistence.mjs <T_K> [production_ps]
// 4x4x8 fcc cells. Stage 1: the top half is melted (3000 K) while the bottom half stays crystalline (300 K), volume fixed.
// Stage 2: the whole box is run at the target temperature (NPT, Berendsen). The crystalline density wave along z,
//   A(t) = | (1/N) sum_j exp(i k z_j) |,  k = 4 pi / a  (the (200) layer spacing),
// is recorded; it grows if the solid advances (T < Tm) and decays if it melts (T > Tm).
import fs from 'node:fs';
import { MorseMD, INTERNAL_TIME_FS } from '../src/model/morseMD.js';
import { EamMD, parseSetfl } from '../src/model/eamMD.js';
const T = Number(process.argv[2]), prodPs = Number(process.argv[3] || 40), model = process.argv[4] || 'morse';   // model: morse | eam
const dt = 0.2, psPerStep = (dt * INTERNAL_TIME_FS) / 1000, kB = 8.617333262e-5;
const table = model === 'eam' ? parseSetfl(fs.readFileSync(new URL('../src/data/eam/Cu01.eam.alloy', import.meta.url), 'utf8')) : null;
const md = table ? new EamMD({ table, nx: 4, ny: 4, nz: 8, a: 3.63, T: 300, seed: 11 }) : new MorseMD({ nx: 4, ny: 4, nz: 8, a: 3.6265, T: 300, seed: 11 });
const regionRescale = (zlo, zhi, Tt) => {
  let ke = 0, cnt = 0;
  for (let i = 0; i < md.n; i++) { const z = md.x[3 * i + 2]; if (z >= zlo && z < zhi) { ke += md.v[3 * i] ** 2 + md.v[3 * i + 1] ** 2 + md.v[3 * i + 2] ** 2; cnt++; } }
  const t = (md.pot.mass * ke) / (3 * cnt * kB); if (t <= 0) return;
  const s = Math.sqrt(Tt / t);
  for (let i = 0; i < md.n; i++) { const z = md.x[3 * i + 2]; if (z >= zlo && z < zhi) { md.v[3 * i] *= s; md.v[3 * i + 1] *= s; md.v[3 * i + 2] *= s; } }
};
// Stage 1a: melt the top half briefly at 4500 K while the bottom half is held at the target temperature.
const stage1 = Math.round(2.5 / psPerStep);
for (let i = 0; i < stage1; i++) {
  md.step(dt, {});
  if (i % 10 === 0) { regionRescale(0, md.Lz / 2, T); regionRescale(md.Lz / 2, md.Lz, 4500); }
}
// Stage 1b: both halves to the target temperature (fixed volume), so the melt is at T before the production run.
const stage1b = Math.round(1.5 / psPerStep);
for (let i = 0; i < stage1b; i++) {
  md.step(dt, {});
  if (i % 10 === 0) { regionRescale(0, md.Lz / 2, T); regionRescale(md.Lz / 2, md.Lz, T); }
}
const amp = () => {
  const k = (4 * Math.PI) / (md.Lx / 4); let re = 0, im = 0;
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
console.log(`T=${T} K  amplitude first third ${m1.toFixed(3)}  last third ${m3.toFixed(3)}  change ${(m3 - m1).toFixed(3)}  -> ${m3 - m1 > 0.02 ? 'SOLID GROWS' : m3 - m1 < -0.02 ? 'MELTS' : 'stable'}  (a=${(md.Lx / 4).toFixed(3)})`);
