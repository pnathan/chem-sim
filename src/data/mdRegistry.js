// Which interatomic potential drives the molecule view for each metal, and how good its melting point is.
// Model Tm brackets are from solid-liquid coexistence runs (scripts/coexistence.mjs, 40 ps per temperature; see MILESTONES.md): the solid grows at the lower end and melts at
// the upper end. `ratio` = bracket midpoint / measured melting point, used ONLY to map the bench temperature to the thermostat so the slab melts where the bench melts
// (a display mapping, not a prediction); it is 1 where the error is under 2 %. `errPct` is the midpoint error; |errPct| > 10 is flagged on the page.
// Metals with no usable bracket (Pt, Mo, W) or no potential in this registry are not offered.
export const MD_REGISTRY = {
  Cu: { source: 'eam-cu', label: 'Mishin et al. 2001 EAM (NIST)', TmModel: [1275, 1400], TmReal: 1358 },
  Al: { source: 'eam-al', label: 'Mendelev et al. 2008 EAM (NIST)', TmModel: [900, 970], TmReal: 933.5 },
  Fe: { source: 'eam-fe', label: 'Mendelev et al. 2003 #5 EAM (NIST), bcc only', TmModel: [1900, 2000], TmReal: 1811 },
  'Fe-gamma': { source: 'meyer-entel-fcc', label: 'Meyer-Entel 1998 EAM started as fcc (austenite)', TmModel: [0, 0], TmReal: 1811, qualitative: true },
  Ni: { source: 'zhou', label: 'Zhou et al. 2004 EAM (NIST)', TmModel: [1469, 1520], TmReal: 1728 },
  Pb: { source: 'zhou', label: 'Zhou et al. 2004 EAM (NIST)', TmModel: [631, 691], TmReal: 600.6 },
  Ag: { source: 'zhou', label: 'Zhou et al. 2004 EAM (NIST)', TmModel: [1050, 1173], TmReal: 1235 },
  Au: { source: 'zhou', label: 'Zhou et al. 2004 EAM (NIST)', TmModel: [1080, 1136], TmReal: 1337 },
  Pd: { source: 'zhou', label: 'Zhou et al. 2004 EAM (NIST)', TmModel: [1554, 1737], TmReal: 1828 },
  Ta: { source: 'zhou', label: 'Zhou et al. 2004 EAM (NIST)', TmModel: [3125, 3455], TmReal: 3290 },
};
export const MD_NOT_OFFERED = {
  Pt: 'Zhou potential melts about 25 % low (LAMMPS coexistence: solid at 0.70 x, liquid at 0.82 x the measured 2041 K)',
  Mo: 'melting not determined: in LAMMPS the Zhou crystal survived to 1.30 x the measured 2896 K and was liquid at 1.50 x, but the hot half of the slab did not melt in the preparation stage, so those runs only bound Tm from above',
  W: 'melting not determined (same problem as Mo; Zhou bound from above 1.5 x of 3695 K; the Han 2003 W EAM also survived to 1.45 x with the same preparation problem)',
  Mg: 'hcp: the engine builds fcc and bcc only; the Zhou potential melts about 27 % low (LAMMPS: solid to 640 K, liquid at 700 K vs 923 K)',
  Ti: 'hcp: engine builds fcc and bcc only; Zhou potential melts about 16 % low (LAMMPS: solid at 0.78 x, liquid at 0.90 x of 1941 K; the hcp-only structure count cannot tell melting from the alpha-beta transformation, so treat as uncertain)',
  Co: 'hcp: engine builds fcc and bcc only; Zhou potential melts about 4 % low (LAMMPS: solid at 0.90 x, liquid at 1.02 x of 1768 K): the only hcp model inside +/-10 %',
  Zr: 'hcp: engine builds fcc and bcc only; Zhou potential melts about 16 % low (LAMMPS: solid at 0.78 x, liquid at 0.90 x of 2128 K)',
  Zn: 'no tested potential (Zn is hcp; the engine builds fcc and bcc only)',
  Sn: 'MEAM potentials only (LAMMPS tests in MILESTONES.md); the JS engine has no MEAM',
};
for (const [sym, e] of Object.entries(MD_REGISTRY)) {
  if (e.qualitative) { e.TmMid = 0; e.errPct = 0; e.ratio = 1; e.flag = false; continue; }   // no melting bracket: shown at the bench temperature, lattice only
  const mid = (e.TmModel[0] + e.TmModel[1]) / 2;
  e.TmMid = mid; e.errPct = 100 * (mid / e.TmReal - 1);
  e.ratio = Math.abs(e.errPct) < 2 ? 1 : mid / e.TmReal;
  e.flag = Math.abs(e.errPct) > 10;
}
export const MD_SYMBOLS = Object.keys(MD_REGISTRY);
