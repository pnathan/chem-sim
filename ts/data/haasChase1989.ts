// Haas & Chase (1989), USGS Open-File Report 89-138: preliminary evaluation of iron thermodynamics,
// bcc Cp table. Values read from the report text (pdftotext), 2026-12-25. Only values confirmed in the
// text are used here. Status: compilation, PARTLY DEPENDENT on JANAF (Chase edited JANAF) and on the
// primary data behind it, so it is a comparison reference, not an independent validation.
import type { Dataset } from '../typed/validation.js';

export const HAAS_CHASE_CP_BCC: Dataset = {
  id: 'haas-chase-1989-cp-bcc',
  description: 'Cp of bcc iron, Haas & Chase (1989) USGS OFR 89-138 (partly dependent on JANAF)',
  yUnit: 'J/mol/K',
  xLabel: 'T (K)',
  sources: ['S-USGS-OFR-89-138'],
  status: 'read',
  points: [
    { x: 300, y: 25.2013 },
    { x: 1000, y: 54.8804 },
    { x: 1040, y: 68.6228 },
  ],
};
