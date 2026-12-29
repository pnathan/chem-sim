// Recipes shelf: a recipe only fills the crucible (docs/ONE_LAB.md). Compositions in wt%, iron (or the first
// element) is the balance. Where src/data/alloys.js gives a composition range, the midpoint is used there; the rest are
// nominal values from the named standard, recalled and NOT checked against a source in this repository (flagged in `about`).

const balance = (balanceEl, rest) => {
  const sum = Object.values(rest).reduce((a, b) => a + b, 0);
  return { [balanceEl]: Math.round((100 - sum) * 1e9) / 1e9, ...rest };
};
const fe = (rest) => balance('FE', rest);

export const RECIPES = [
  // ---- carbon and alloy steels ----
  { id: 'st1018', name: 'AISI/SAE 1018', family: 'steel', wt: fe({ C: 0.18, MN: 0.75 }),
    about: 'Low-carbon steel. Composition midpoint from src/data/alloys.js (C 0.15-0.20, Mn 0.60-0.90).' },
  { id: 'st1020', name: 'AISI/SAE 1020', family: 'steel', wt: fe({ C: 0.20, MN: 0.45 }),
    about: 'Low-carbon steel. Nominal from the standard (memory, not in src/data/alloys.js).' },
  { id: 'st1045', name: 'AISI/SAE 1045', family: 'steel', wt: fe({ C: 0.45, MN: 0.75 }),
    about: 'Medium-carbon steel. Composition midpoint from src/data/alloys.js (C 0.43-0.50, Mn 0.60-0.90).' },
  { id: 'st1080', name: 'AISI/SAE 1080', family: 'steel', wt: fe({ C: 0.80, MN: 0.75 }),
    about: 'Eutectoid-ish steel, hardens fully in water. Nominal C 0.80, Mn 0.75 (src/data/alloys.js gives C 0.75-0.88).' },
  { id: 'st4140', name: 'AISI/SAE 4140', family: 'steel', wt: fe({ C: 0.40, MN: 0.875, CR: 0.95, SI: 0.225, MO: 0.20 }),
    about: 'Chromium-molybdenum steel. Midpoints from src/data/alloys.js (C 0.38-0.43, Mn 0.75-1.00, Cr 0.80-1.10, Si 0.15-0.30) and Mo 0.20 (memory).' },
  { id: 'st4340', name: 'AISI/SAE 4340', family: 'steel', wt: fe({ C: 0.40, MN: 0.70, CR: 0.80, NI: 1.80, MO: 0.25, SI: 0.25 }),
    about: 'Nickel-chromium-molybdenum steel. Nominal from the standard (memory, not in src/data/alloys.js).' },
  { id: 'tool01', name: 'Tool steel, oil-hardening (O1-type)', family: 'tool steel', wt: fe({ C: 0.90, MN: 1.20, CR: 0.50, W: 0.50, V: 0.10, SI: 0.30 }),
    about: 'Oil-hardening tool steel. Nominal from the usual O1 range (memory).' },
  // ---- stainless ----
  { id: 'ss304', name: 'AISI 304 (austenitic stainless)', family: 'stainless', wt: fe({ CR: 19.0, NI: 9.25, C: 0.04, MN: 1.0, SI: 0.5 }),
    about: 'Cr 18-20, Ni 8-10.5, C <= 0.08 from src/data/alloys.js (memory); midpoints, Mn and Si at typical maxima (memory).' },
  { id: 'ss316', name: 'AISI 316 (Mo stainless)', family: 'stainless', wt: fe({ CR: 17.0, NI: 12.0, MO: 2.5, C: 0.04, MN: 1.0, SI: 0.5 }),
    about: 'Cr 16-18, Ni 10-14, Mo 2-3 from src/data/alloys.js (memory); midpoints.' },
  { id: 'ss410', name: 'AISI 410 (martensitic stainless)', family: 'stainless', wt: fe({ CR: 12.5, C: 0.10, MN: 0.5, SI: 0.4 }),
    about: 'Martensitic stainless. Nominal from the standard (memory).' },
  // ---- cast iron ----
  { id: 'greyiron', name: 'Grey cast iron (class 30, approx.)', family: 'cast iron', graphite: true, wt: fe({ C: 3.3, SI: 2.1, MN: 0.6 }),
    about: 'Grey iron composition from src/data/alloys.js (C about 3.0-3.5, Si about 1.8-2.5), Mn 0.6 (memory).' },
  // ---- copper alloys ----
  { id: 'brass7030', name: 'Brass 70/30', family: 'brass', wt: { CU: 70, ZN: 30 },
    about: 'Cartridge brass. Nominal from src/data/alloys.js (Cu 68.5-71.5, Zn balance).' },
  { id: 'brass6040', name: 'Brass 60/40', family: 'brass', wt: { CU: 60, ZN: 40 },
    about: 'Muntz-type brass. Nominal (memory).' },
  { id: 'bronze9010', name: 'Bronze 90/10', family: 'bronze', wt: { CU: 90, SN: 10 },
    about: 'Gun-metal-type tin bronze. Nominal (memory); src/data/alloys.js has 88/12 as a related entry.' },
  // ---- aluminium ----
  { id: 'al2024', name: 'Aluminium 2024', family: 'aluminium', wt: { AL: 93.5, CU: 4.4, MG: 1.5, MN: 0.6 },
    about: 'Al-Cu-Mg wrought alloy. Nominal midpoints (memory).' },
  { id: 'al6061', name: 'Aluminium 6061', family: 'aluminium', wt: { AL: 97.92, MG: 1.0, SI: 0.6, CU: 0.28, CR: 0.2 },
    about: 'Al-Mg-Si wrought alloy. Nominal midpoints (memory).' },
  { id: 'al7075', name: 'Aluminium 7075', family: 'aluminium', wt: { AL: 90.07, ZN: 5.6, MG: 2.5, CU: 1.6, CR: 0.23 },
    about: 'Al-Zn-Mg-Cu wrought alloy. Nominal midpoints (memory).' },
  { id: 'a356', name: 'A356 (Al-Si casting)', family: 'aluminium', wt: { AL: 92.65, SI: 7.0, MG: 0.35 },
    about: 'Al-Si casting alloy. Nominal midpoints (memory).' },
  // ---- nickel ----
  { id: 'ni20cr', name: 'Ni-20Cr (nichrome-type)', family: 'nickel', wt: { NI: 80, CR: 20 },
    about: 'Heating-element type alloy. Nominal (memory).' },
  // ---- solders and tin ----
  { id: 'solder6337', name: 'Solder 63/37 (eutectic Sn-Pb)', family: 'solder', wt: { SN: 63, PB: 37 },
    about: 'Eutectic Sn-Pb. Composition from src/data/alloys.js (status lit); melts at 183 C.' },
  { id: 'sac305', name: 'SAC305 (lead-free solder)', family: 'solder', wt: { SN: 96.5, AG: 3.0, CU: 0.5 },
    about: 'Sn-Ag-Cu lead-free solder. Nominal (memory).' },
  { id: 'sn58bi', name: 'Sn-58Bi (low-temperature solder)', family: 'solder', wt: { SN: 42, BI: 58 },
    about: 'Sn-Bi eutectic. Nominal (memory).' },
  { id: 'pewter', name: 'Pewter (Sn-Sb-Cu)', family: 'pewter', wt: { SN: 91, SB: 7.5, CU: 1.5 },
    about: 'Modern tin-based pewter. Nominal (memory).' },
  // ---- precious ----
  { id: 'sterling', name: 'Sterling silver (925)', family: 'silver', wt: { AG: 92.5, CU: 7.5 },
    about: 'Standard sterling. Nominal from the standard (memory).' },
  // ---- deliberately odd: the pairs do not mix in the way the names suggest ----
  { id: 'odd_fepb', name: 'Iron + lead, 50/50', family: 'pairs that do not mix', wt: { FE: 50, PB: 50 },
    about: 'Iron and lead are immiscible in the liquid: expect two liquid layers, not an alloy.' },
  { id: 'odd_feag', name: 'Iron + silver, 50/50', family: 'pairs that do not mix', wt: { FE: 50, AG: 50 },
    about: 'Iron and silver are nearly immiscible in both liquid and solid.' },
  { id: 'odd_cufe', name: 'Copper + iron, 50/50', family: 'pairs that do not mix', wt: { CU: 50, FE: 50 },
    about: 'Copper and iron have a miscibility gap: the melt can separate.' },
  { id: 'odd_alfe', name: 'Aluminium + iron, 50/50', family: 'pairs that do not mix', wt: { AL: 50, FE: 50 },
    about: 'Aluminium and iron form intermetallic compounds: a brittle mixture, not a solution.' },
];
