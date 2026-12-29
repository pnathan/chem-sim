// Writes src/data/calphad/elementH298.json: the enthalpy of each pure element at 298.15 K, in J per gram, on the same
// reference as the equilibrium paths. Metal is poured at 298.15 K, so this is all the lab needs for a pour; no path is
// computed for a pure element. Run: node scripts/calphad/element_h298.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createSolver } from '../../src/thermo/equilibrium.js';
import { ELEMENTS } from '../../src/data/elements.js';

const root = new URL('../../', import.meta.url);
const db = JSON.parse(readFileSync(new URL('src/data/calphad/thermo.json', root), 'utf8'));
const solver = createSolver(db);
const SYMS = ['FE', 'CU', 'AL', 'NI', 'ZN', 'SN', 'PB', 'MG', 'TI', 'CO', 'C', 'MN', 'CR', 'SI', 'MO', 'V', 'W', 'NB', 'ZR', 'AG', 'BI', 'SB'];
const massOf = (EL) => (EL === 'NB' ? 92.906 : ELEMENTS[EL[0] + EL.slice(1).toLowerCase()].mass_u);
const out = { T: 298.15, unit: 'J/g', source: 'thermo.json via createSolver, pure element, 1 mol, 298.15 K', values: {} };
for (const EL of SYMS) {
  const suspend = EL === 'C' ? [] : ['GRAPHITE'];
  const r = solver.equilibrate({ T: 298.15, n: { [EL]: 1 }, suspend });
  out.values[EL] = r.H / massOf(EL);
}
writeFileSync(fileURLToPath(new URL('src/data/calphad/elementH298.json', root)), JSON.stringify(out, null, 1) + '\n');
console.log(Object.entries(out.values).map(([k, v]) => `${k} ${v.toFixed(2)}`).join('  '));
