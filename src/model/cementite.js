// Cementite (Fe3C), orthorhombic Pnma (No. 62), 12 Fe + 4 C per cell.
// Lattice and fractional coordinates: CMU Structure Type 055 (S055 Fe3C,
// https://som.web.cmu.edu/structures/S055-Fe3C.html), read via search excerpt; one refinement.
// Other refinements (COD entries, Herbstein & Smuts 1964 via AFLOW) differ by a few 0.001 in x,y,z.
// Status: 'read (search excerpt)'. Not yet checked against the CIF.
export const CEMENTITE = {
  a_pm: 507.87,
  b_pm: 672.97,
  c_pm: 451.44,
  // Asymmetric unit (fractional), with Wyckoff sites.
  sites: [
    { el: 'C',  wyck: '4c', x: 0.8810, y: 0.2500, z: 0.4310 },
    { el: 'Fe', wyck: '4c', x: 0.0440, y: 0.2500, z: 0.8370 },   // Fe I
    { el: 'Fe', wyck: '8d', x: 0.1810, y: 0.0630, z: 0.3370 },   // Fe II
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
