// Vacancy formation, migration and self-diffusion activation energies of the fcc EAM metals (relaxed, fixed volume), for comparison with recalled measured self-diffusion activation energies.
import fs from 'node:fs'; import zlib from 'node:zlib';
import { parseSetfl } from '../src/model/eamMD.js';
import { vacancyEnergies } from '../src/model/vacancy.js';
import { EamMD } from '../src/model/eamMD.js';
const load = (p) => parseSetfl((p.endsWith('.gz') ? zlib.gunzipSync(fs.readFileSync(p)) : fs.readFileSync(p)).toString('utf8'));
const zhou = load('src/data/eam/Zhou04_16metals.eam.alloy.gz'), al = load('src/data/eam/Al_Mendelev2008.eam.fs.gz'), cu = load('src/data/eam/Cu01.eam.alloy');
// recalled measured self-diffusion activation energies Q (eV) and vacancy formation energies (eV); handbook-type values, not re-verified here
const REF = { Cu: [2.04, 1.28], Al: [1.31, 0.67], Ni: [2.9, 1.7], Ag: [1.91, 1.11], Au: [1.76, 0.93], Pd: [2.76, 1.7], Pb: [1.1, 0.5] };
const jobs = [['Cu', cu, 0], ['Al', al, 0], ...['Ni', 'Ag', 'Au', 'Pd', 'Pb'].map((s) => [s, zhou, zhou.elements.findIndex((e) => e.symbol === s)])];
for (const [sym, tab, idx] of jobs) {
  const E = tab.elements[idx], cells = Math.ceil((2.05 * tab.cutoff) / E.a0), t0 = Date.now();
  const r = vacancyEnergies(null, E.a0, cells, () => new EamMD({ table: tab, element: idx, cells, a: E.a0, T: 0.001, seed: 1 }));
  const [Q, Ef] = REF[sym];
  console.log(`${sym}: cells ${cells} (${r.N} atoms)  E_f ${r.Ef.toFixed(2)} (ref ${Ef})  E_m ${r.Em.toFixed(2)}  Q ${r.Q.toFixed(2)} eV (ref ${Q}, ${(100 * (r.Q / Q - 1)).toFixed(0)} %)  converged ${r.converged}  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
