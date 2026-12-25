// Cementite (Fe3C), orthorhombic Pnma (No. 62), 12 Fe + 4 C per cell.
// Source: COD 2300076 = Wood et al. (2004), J. Appl. Cryst. 37, 82, at 300 K
// (https://www.crystallography.net/cod/2300076.cif). Lattice 5.08395, 6.7558, 4.51728 A.
// Chosen over the CMU excerpt (one refinement, rounded) and COD 1008725 (Fruchart 1984, wider C-Fe spread).
// Check: 6 nearest C-Fe distances 1.90-2.11 A (see tests/cementite.test.mjs).
// Status: CIF read; not validated against a measured diffraction pattern here.
export const CEMENTITE = {
  a_pm: 508.395,
  b_pm: 675.58,
  c_pm: 451.728,
  // Asymmetric unit (fractional), Wyckoff sites from the CIF.
  sites: [
    { el: 'C',  wyck: '4c', x: 0.89836, y: 0.2500, z: 0.44669 },
    { el: 'Fe', wyck: '4c', x: 0.0346,  y: 0.2500, z: 0.83775 },  // Fe2
    { el: 'Fe', wyck: '8d', x: 0.18459, y: 0.05938, z: 0.33402 }, // Fe1
  ],
};

// Pnma symmetry operations (fractional), standard setting.
const OPS = [
  ([x, y, z]) => [x, y, z],
  ([x, y, z]) => [-x + 0.5, -y, z + 0.5],
  ([x, y, z]) => [-x, y + 0.5, -z],
  ([x, y, z]) => [x + 0.5, -y + 0.5, -z + 0.5],
  ([x, y, z]) => [-x, -y, -z],
  ([x, y, z]) => [x + 0.5, y, -z + 0.5],
  ([x, y, z]) => [x, -y + 0.5, z],
  ([x, y, z]) => [-x + 0.5, y + 0.5, z + 0.5],
];

const wrap = (v) => ((v % 1) + 1) % 1;
const same = (p, q) => {
  for (let i = 0; i < 3; i++) {
    let d = Math.abs(p[i] - q[i]);
    d = Math.min(d, 1 - d);
    if (d > 1e-4) return false;
  }
  return true;
};

// Expand each site with the 8 operations and remove duplicates. Returns { Fe: [...], C: [...] } in fractional coords.
export function expandCell() {
  const out = { Fe: [], C: [] };
  for (const s of CEMENTITE.sites) {
    const orbit = [];
    for (const op of OPS) {
      const p = op([s.x, s.y, s.z]).map(wrap);
      if (!orbit.some((q) => same(p, q))) orbit.push(p);
    }
    out[s.el].push(...orbit.map((p) => ({ wyck: s.wyck, p })));
  }
  return out;
}
