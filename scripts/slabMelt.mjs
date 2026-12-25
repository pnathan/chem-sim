// Free-surface slab heating ramp for a registered Morse metal. Usage: node scripts/slabMelt.mjs <Symbol> [rateKperPs]
// Reports the temperature at which the mean-squared displacement from the lattice first exceeds 6 A^2 (slab melting onset).
import fs from 'node:fs';
import { MorseMD, INTERNAL_TIME_FS } from '../src/model/morseMD.js';
import { EamMD, parseSetfl } from '../src/model/eamMD.js';
import { morsePotential } from '../src/data/morsePotentials.js';
import { ELEMENTS } from '../src/data/elements.js';
const sym = process.argv[2], rate = Number(process.argv[3] || 10), model = process.argv[4] || 'morse';
const pot = morsePotential(sym), Tm = ELEMENTS[sym].Tm_K;
const dt = 0.2, ps = (dt * INTERNAL_TIME_FS) / 1000;
const table = model === 'eam' ? parseSetfl(fs.readFileSync(new URL('../src/data/eam/Cu01.eam.alloy', import.meta.url), 'utf8')) : null;
const md = table ? new EamMD({ table, nx: 4, ny: 4, nz: 4, a: table.a0 * 1.003, T: 0.2 * Tm, seed: 21 }) : new MorseMD({ pot, nx: 4, ny: 4, nz: 4, a: pot.a0 * 1.003, T: 0.2 * Tm, seed: 21 });
md.Lz += 16; md.computeForces();
const stepsPerK = Math.max(1, Math.round(1 / (rate * ps)));
for (let i = 0; i < Math.round(4 / ps); i++) md.step(dt, { Ttarget: 0.2 * Tm, tauT: 10 });
md.disp.fill(0);
let first = null, last = [];
const dT = Math.max(5, Math.round(0.02 * Tm / 5) * 5);
for (let T = 0.2 * Tm; T <= 2.6 * Tm; T += dT) {
  for (let i = 0; i < stepsPerK * dT; i++) md.step(dt, { Ttarget: T, tauT: 10 });
  const msd = md.msd();
  last.push([Math.round(T), msd]);
  if (!first && msd > 6) first = Math.round(T);
}
console.log(`${sym}: real Tm ${Tm} K; slab MSD > 6 A^2 first at ${first} K (ratio ${(first / Tm).toFixed(2)}); rate ${rate} K/ps; a0 ${pot.a0}`);
