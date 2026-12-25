// Crystal structure generators. Positions are fractional coordinates in a
// unit cell; multiply by the cubic lattice constant a to get real positions.
// Reference: Callister [R6] ch. 3 and 4; Kittel [R7] ch. 1 and 2.

// Atom basis of the conventional cubic cell (fractional coordinates).
const BASIS = {
  // Body-centred cubic (alpha-Fe, delta-Fe, Cr, Mo, V): 2 atoms per cell.
  bcc: [[0, 0, 0], [0.5, 0.5, 0.5]],
  // Face-centred cubic (gamma-Fe, Ni, Cu, Al, Pb): 4 atoms per cell.
  fcc: [[0, 0, 0], [0.5, 0.5, 0], [0.5, 0, 0.5], [0, 0.5, 0.5]],
  // Diamond cubic (Si): fcc plus a second fcc shifted by (1/4,1/4,1/4): 8 atoms per cell.
  diamond: [
    [0, 0, 0], [0.5, 0.5, 0], [0.5, 0, 0.5], [0, 0.5, 0.5],
    [0.25, 0.25, 0.25], [0.75, 0.75, 0.25], [0.75, 0.25, 0.75], [0.25, 0.75, 0.75],
  ],
};

// Octahedral interstitial sites of FCC: body centre and edge centres (4 per cell).
// Carbon in gamma-iron occupies these sites [R6], [R8].
const FCC_OCTAHEDRAL = [[0.5, 0.5, 0.5], [0.5, 0, 0], [0, 0.5, 0], [0, 0, 0.5]];

export function unitCell(kind) {
  const atoms = BASIS[kind];
  if (!atoms) throw new Error(`unknown structure: ${kind}`);
  return {
    kind,
    atomsPerCell: atoms.length,
    coordinationNumber: kind === 'bcc' ? 8 : kind === 'fcc' ? 12 : 4,
    // Packing fraction for hard spheres, closed form for these three structures.
    packingFraction: kind === 'bcc' ? Math.PI * Math.sqrt(3) / 8
      : kind === 'fcc' ? Math.PI / (3 * Math.sqrt(2))
      : Math.PI * Math.sqrt(3) / 16,
    atoms,
    octahedralSites: kind === 'fcc' ? FCC_OCTAHEDRAL : [],
  };
}

// Build an n x n x n block of unit cells as absolute positions (pm), centred on the block's midpoint (n/2 cells from the corner).
// Returns { positions: Float32Array (xyz), count }.
export function latticeBlock(kind, a_pm, n) {
  const cell = unitCell(kind);
  const pts = [];
  const off = n / 2;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
    for (const [fx, fy, fz] of cell.atoms) {
      pts.push(((i + fx) - off) * a_pm, ((j + fy) - off) * a_pm, ((k + fz) - off) * a_pm);
    }
  }
  return { positions: Float32Array.from(pts), count: pts.length / 3 };
}

// Hard-sphere nearest-neighbour distance in pm for a structure with lattice constant a.
export function nearestNeighbourDistance(kind, a_pm) {
  if (kind === 'bcc') return a_pm * Math.sqrt(3) / 2;
  if (kind === 'fcc') return a_pm / Math.sqrt(2);
  if (kind === 'diamond') return a_pm * Math.sqrt(3) / 4;
  throw new Error(`unknown structure: ${kind}`);
}

// Convert wt% C to at% C for an Fe-C alloy. Atomic masses from elements.js values.
// Used to set carbon occupancy of interstitial sites: in gamma-Fe there is one
// octahedral site per Fe atom, so at% C / (1 - at% C) ~ occupancy per site.
export function wtPctToAtPctC(wtC) {
  const mC = 12.011, mFe = 55.845;
  const nC = wtC / mC, nFe = (100 - wtC) / mFe;
  return 100 * nC / (nC + nFe);
}
