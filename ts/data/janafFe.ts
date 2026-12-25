// NIST-JANAF Thermochemical Tables, Fe-003 (iron, solid to liquid), read from
// https://janaf.nist.gov/tables/Fe-003.html on 2026-12-25. Page footer: "March 1978".
// Independent of Desai (1986): not used to choose any model constant.
import type { Dataset } from '../typed/validation.js';

// Cp in J/(mol K), as printed. H-H(298.15 K) in kJ/mol, as printed.
export const JANAF_FE_CP: Dataset = {
  id: 'janaf-fe003-cp',
  description: 'Cp of solid Fe (NIST-JANAF Fe-003, read from the web page)',
  yUnit: 'J/mol/K',
  xLabel: 'T (K)',
  sources: ['S-JANAF-FE003'],
  status: 'read',
  points: [
    { x: 298.15, y: 25.094 }, { x: 300, y: 25.140 }, { x: 400, y: 27.386 }, { x: 500, y: 29.702 },
    { x: 600, y: 32.049 }, { x: 700, y: 34.602 }, { x: 800, y: 37.949 }, { x: 900, y: 43.095 },
    { x: 1000, y: 54.434 }, { x: 1100, y: 46.401 }, { x: 1200, y: 34.016 },
  ],
};

export const JANAF_FE_H: Dataset = {
  id: 'janaf-fe003-H',
  description: 'H - H(298.15 K) of Fe (NIST-JANAF Fe-003); enthalpy in kJ/mol',
  yUnit: 'kJ/mol',
  xLabel: 'T (K)',
  sources: ['S-JANAF-FE003'],
  status: 'read',
  points: [
    { x: 300, y: 0.046 }, { x: 400, y: 2.674 }, { x: 500, y: 5.527 }, { x: 600, y: 8.613 },
    { x: 700, y: 11.939 }, { x: 800, y: 15.553 }, { x: 900, y: 19.582 },
  ],
};
