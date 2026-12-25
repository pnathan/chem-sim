// Survey every cubic element in the Zhou 2004 table against recalled handbook values (Kittel-type): lattice constant (A), cohesive energy (eV), bulk modulus (GPa).
import fs from 'node:fs';
import { parseSetfl } from '../src/model/eamMD.js';
import { staticSurvey } from '../src/model/eamSurvey.js';
const text = fs.readFileSync(process.argv[2], 'utf8');
const table = parseSetfl(text);
const REF = { Cu: [3.615, 3.49, 137.8], Ag: [4.086, 2.95, 100.7], Au: [4.078, 3.81, 173.2], Ni: [3.524, 4.44, 186], Pd: [3.891, 3.89, 180.8], Pt: [3.924, 5.84, 278.3], Al: [4.05, 3.39, 76], Pb: [4.95, 2.03, 43], Fe: [2.866, 4.28, 168.3], Mo: [3.147, 6.82, 272.5], Ta: [3.306, 8.10, 200], W: [3.165, 8.90, 323] };
for (const e of table.elements) {
  if (!REF[e.symbol]) continue;
  const r = staticSurvey(table, e.symbol), [a, E, B] = REF[e.symbol];
  const pc = (m, x) => `${(100 * (m / x - 1)).toFixed(1).padStart(6)}%`;
  console.log(`${e.symbol.padEnd(2)} ${e.lattice}  a ${r.a.toFixed(3)} (${pc(r.a, a)})  Ecoh ${r.Ecoh.toFixed(2)} (${pc(r.Ecoh, E)})  B ${r.B.toFixed(0)} (${pc(r.B, B)})  C' ${r.Cprime.toFixed(0)}`);
}
