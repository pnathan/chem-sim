// Element data used by the model. Every value is traceable to a source in
// REFERENCES.md (ref keys in brackets). Units are SI-adjacent and stated in
// each field name. `null` means "not applicable or not used here".
//
// Fields:
//   Z            atomic number                         [R1]
//   name         English name                          [R1]
//   mass_u       standard atomic weight, u             [R1]
//   pauling      Pauling electronegativity             [R1]
//   Tm_K         melting point at 1 atm, K             [R1]
//   density_kgm3 density near 298 K, kg/m^3            [R1]
//   rtStructure  stable structure near 298 K           [R2]
//   a_pm         cubic lattice constant at 298 K, pm   [R2] (null if not cubic/used)

export const ELEMENTS = {
  C:  { Z: 6,  name: 'Carbon',    mass_u: 12.011,  pauling: 2.55, Tm_K: null,   density_kgm3: 2267, rtStructure: 'graphite', a_pm: null,
        note: 'Sublimes at about 3915 K at 1 atm; no liquid at 1 atm.' },
  O:  { Z: 8,  name: 'Oxygen',    mass_u: 15.999,  pauling: 3.44, Tm_K: 54.36,  density_kgm3: 1.308, rtStructure: 'gas', a_pm: null,
        note: 'Density is for O2 gas at 298 K, 1 atm (1.429 is at 273 K).' },
  Al: { Z: 13, name: 'Aluminium', mass_u: 26.982,  pauling: 1.61, Tm_K: 933.47, density_kgm3: 2700, rtStructure: 'fcc', a_pm: 404.95 },
  Si: { Z: 14, name: 'Silicon',   mass_u: 28.085,  pauling: 1.90, Tm_K: 1687,   density_kgm3: 2329, rtStructure: 'diamond', a_pm: 543.1 },
  V:  { Z: 23, name: 'Vanadium',  mass_u: 50.942,  pauling: 1.63, Tm_K: 2183,   density_kgm3: 6110, rtStructure: 'bcc', a_pm: 302.4 },
  Cr: { Z: 24, name: 'Chromium',  mass_u: 51.996,  pauling: 1.66, Tm_K: 2180,   density_kgm3: 7190, rtStructure: 'bcc', a_pm: 288.5 },
  // Mn density: CRC value 7210; the a_pm below implies ~7470. Literature varies; the CRC value is kept.
  Mn: { Z: 25, name: 'Manganese', mass_u: 54.938,  pauling: 1.55, Tm_K: 1519,   density_kgm3: 7210, rtStructure: 'alpha-Mn (complex cubic)', a_pm: 891.2 },
  Fe: { Z: 26, name: 'Iron',      mass_u: 55.845,  pauling: 1.83, Tm_K: 1811,   density_kgm3: 7874, rtStructure: 'bcc', a_pm: 286.65 },
  Ni: { Z: 28, name: 'Nickel',    mass_u: 58.693,  pauling: 1.91, Tm_K: 1728,   density_kgm3: 8908, rtStructure: 'fcc', a_pm: 352.4 },
  Cu: { Z: 29, name: 'Copper',    mass_u: 63.546,  pauling: 1.90, Tm_K: 1357.77, density_kgm3: 8960, rtStructure: 'fcc', a_pm: 361.5 },
  Zn: { Z: 30, name: 'Zinc',      mass_u: 65.38,   pauling: 1.65, Tm_K: 692.68, density_kgm3: 7140, rtStructure: 'hcp', a_pm: null },
  Mo: { Z: 42, name: 'Molybdenum', mass_u: 95.95,  pauling: 2.16, Tm_K: 2896,   density_kgm3: 10280, rtStructure: 'bcc', a_pm: 314.7 },
  Sn: { Z: 50, name: 'Tin',       mass_u: 118.71,  pauling: 1.96, Tm_K: 505.08, density_kgm3: 7310, rtStructure: 'beta-Sn (tetragonal)', a_pm: null },
  Pb: { Z: 82, name: 'Lead',      mass_u: 207.2,   pauling: 2.33, Tm_K: 600.61, density_kgm3: 11340, rtStructure: 'fcc', a_pm: 495.0 },
  // Added 2026-12-28 with their JANAF thermochemistry (src/data/janafSolid.js). Masses (IUPAC), Pauling values, melting points (CRC) and densities are RECALLED standard values, not re-verified here.
  // Ag, Bi, Sb added 2026-12-28 (thermochemistry from SGTE data via the NIST solder database, src/data/sgteSolid.js). Masses (IUPAC), Pauling values, densities and structures are recalled standard values.
  Ag: { Z: 47, name: 'Silver',     mass_u: 107.868, pauling: 1.93, Tm_K: 1234.93, density_kgm3: 10490, rtStructure: 'fcc', a_pm: 408.5 },
  Bi: { Z: 83, name: 'Bismuth',    mass_u: 208.980, pauling: 2.02, Tm_K: 544.55,  density_kgm3: 9780,  rtStructure: 'rhombohedral', a_pm: null },
  Sb: { Z: 51, name: 'Antimony',   mass_u: 121.760, pauling: 2.05, Tm_K: 903.78,  density_kgm3: 6697,  rtStructure: 'rhombohedral', a_pm: null },
  Mg: { Z: 12, name: 'Magnesium', mass_u: 24.305,  pauling: 1.31, Tm_K: 923.0,   density_kgm3: 1738,  rtStructure: 'hcp', a_pm: null },
  Ti: { Z: 22, name: 'Titanium',  mass_u: 47.867,  pauling: 1.54, Tm_K: 1941,    density_kgm3: 4506,  rtStructure: 'hcp', a_pm: null },
  Co: { Z: 27, name: 'Cobalt',    mass_u: 58.933,  pauling: 1.88, Tm_K: 1768,    density_kgm3: 8900,  rtStructure: 'hcp', a_pm: null },
  Zr: { Z: 40, name: 'Zirconium', mass_u: 91.224,  pauling: 1.33, Tm_K: 2128,    density_kgm3: 6520,  rtStructure: 'hcp', a_pm: null },
  Ta: { Z: 73, name: 'Tantalum',  mass_u: 180.948, pauling: 1.50, Tm_K: 3290,    density_kgm3: 16690, rtStructure: 'bcc', a_pm: 330.3 },
  W:  { Z: 74, name: 'Tungsten',  mass_u: 183.84,  pauling: 2.36, Tm_K: 3695,    density_kgm3: 19250, rtStructure: 'bcc', a_pm: 316.5 },
};

// Iron-specific thermal constants used by the furnace (see REFERENCES.md [R3], [R4]).
export const IRON = {
  // Latent heat of fusion of Fe, kJ/kg. 13.81 kJ/mol / 55.845 g/mol.
  latentFusion_kJkg: 247.3,
  // Solid heat capacity is no longer a linear slope: it comes from the physics model in
  // ts/typed/feCp.ts (Debye + electronic + Hillert-Jarl magnetic), see REFERENCES.md [R12].
  // Liquid heat capacity, kJ/(kg K), approximate (about 46 J/(mol K)).
  cpLiquid_kJkgK: 0.824,
};
