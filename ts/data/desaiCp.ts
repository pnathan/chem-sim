// Recommended Cp of alpha-Fe, Desai (1986), Table 2 (J. Phys. Chem. Ref. Data 15, 967).
// Status 'ocr-provisional': the digits come from a noisy text layer of the PDF and have not
// been checked against the printed table. 298.15 K is from the paper's text (exact, 25.084).
import type { Dataset } from '../typed/validation.js';

export const DESAI_CP_ALPHA: Dataset = {
  id: 'desai1986-cp-alpha',
  description: 'Recommended heat capacity of alpha-Fe (Desai 1986, Table 2)',
  yUnit: 'J/mol/K',
  xLabel: 'T (K)',
  sources: ['S-DESAI-1986'],
  status: 'ocr-provisional',
  points: [
    { x: 298.15, y: 25.084 },
    { x: 300, y: 25.131 },
    { x: 350, y: 26.321 },
    { x: 400, y: 27.427 },
    { x: 450, y: 28.532 },
    { x: 500, y: 29.639 },
    { x: 550, y: 30.810 },
    { x: 600, y: 32.008 },
    { x: 650, y: 33.260 },
    { x: 700, y: 34.618 },
    { x: 750, y: 36.143 },
    { x: 800, y: 37.924 },
    { x: 850, y: 40.170 },
    { x: 900, y: 43.157 },
  ],
};
