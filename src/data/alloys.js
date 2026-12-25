// Alloy catalogue. Composition is nominal wt% unless a range is given.
//
// status:
//   'lit'    : the composition or invariant was checked against a source in REFERENCES.md
//   'memory' : from general knowledge of the standard, NOT yet checked. Verify against
//              the named standard before using the numbers for anything real.
//
// system: key in src/data/systems.js, or null when there is no diagram model here.
// x: nominal wt% of system component B (for diagram marker), or null.
// bench: carbon wt% to load into the furnace bench (Fe-C only), or null.
// cook: practical melt guidance for a small lab melt. Safety notes are not optional.

export const FAMILIES = {
  pure: 'Pure metals',
  solder: 'Solders',
  aluminium: 'Aluminium alloys',
  steel: 'Carbon and alloy steels',
  stainless: 'Stainless steels',
  castiron: 'Cast irons',
  brass: 'Brasses (Cu-Zn)',
  bronze: 'Bronzes (Cu-Sn and others)',
};

export const ALLOYS = [
  // ---- Pure metals ----
  { id: 'cu', name: 'Copper (ETP, C11000)', family: 'pure', designation: 'UNS C11000', comp: 'Cu >= 99.90 %', system: null, x: null, bench: null,
    status: 'memory', melt: 'about 1085 C (pure metal, CRC [S-CRC])',
    cook: 'Melt under charcoal or flux cover; pour at about 1150-1200 C. Oxygen pick-up is the usual failure; use deoxidised stock for castings.',
    uses: 'Electrical conductor, plumbing, the base of every bronze and brass here.', src: ['S-CRC', 'S-CDA'] },
  { id: 'sn', name: 'Tin', family: 'pure', designation: 'Sn 99.9 %', comp: 'Sn >= 99.9 %', system: null, x: null, bench: null,
    status: 'memory', melt: '231.9 C (CRC [S-CRC])',
    cook: 'Melts easily; a few hundred degrees of superheat is plenty. Drosses (oxidises) quickly; skim the surface.',
    uses: 'Pewter and solder base; tinplate; tin is the B component of bronze.', src: ['S-CRC'] },
  { id: 'pb', name: 'Lead', family: 'pure', designation: 'Pb 99.9 %', comp: 'Pb >= 99.9 %', system: null, x: null, bench: null,
    status: 'memory', melt: '327.5 C (CRC [S-CRC])',
    cook: 'Melt at 350-400 C. Fume is toxic; melt only in good ventilation, and never use for food-contact vessels.',
    uses: 'Lead-acid batteries, shielding, the Pb side of Sn-Pb solder.', src: ['S-CRC'] },
  { id: 'zn', name: 'Zinc', family: 'pure', designation: 'Zn 99.9 %', comp: 'Zn >= 99.9 %', system: null, x: null, bench: null,
    status: 'memory', melt: '419.5 C (CRC [S-CRC])',
    cook: 'Melt at 450-500 C. Zinc fume is toxic; ventilate. Zinc is the B component of brass.',
    uses: 'Galvanising, die-casting, brass.', src: ['S-CRC'] },

  // ---- Solders ----
  { id: 'solder6337', name: 'Solder 63/37 (eutectic Sn-Pb)', family: 'solder', designation: 'Sn63Pb37', comp: 'Sn 63, Pb 37', system: 'SnPb', x: 63, bench: null,
    status: 'lit', melt: 'eutectic 183 C; the 63/37 composition is close to the 61.9 wt% Sn eutectic',
    cook: 'Melt at about 220-240 C for soldering. It goes straight from liquid to solid at 183 C, so it has no pasty range. Lead fume is toxic; use fume extraction and wash hands.',
    uses: 'Electronics soldering (now restricted by RoHS for consumer electronics).', src: ['S-PRINCETON-MAE324', 'S-PRINCETON-MATER37', 'S-BYU-CHE378'] },
  { id: 'solder6040', name: 'Solder 60/40 (Sn-Pb)', family: 'solder', designation: 'Sn60Pb40', comp: 'Sn 60, Pb 40', system: 'SnPb', x: 60, bench: null,
    status: 'memory', melt: 'solidus about 183 C, liquidus about 190 C (verify against the ASM phase diagram)',
    cook: 'As 63/37, but it has a short pasty range just above 183 C. Same safety notes.',
    uses: 'General plumbing and electronics solder.', src: ['S-PRINCETON-MAE324'] },

  // ---- Aluminium ----
  { id: 'alsi_eut', name: 'Al-12.6 Si eutectic', family: 'aluminium', designation: 'eutectic casting alloy', comp: 'Si 12.6', system: 'AlSi', x: 12.6, bench: null,
    status: 'lit', melt: 'eutectic 577 C',
    cook: 'Melt at 700-750 C; the eutectic melts at a single temperature, so it fills moulds well. Degas with dry inert gas or flux before pouring.',
    uses: 'Castings with good fluidity (engine blocks, pistons, eutectic and hypoeutectic castings).', src: ['S-CAM-ALSI'] },
  { id: 'a413', name: 'A413 (Al-Si casting)', family: 'aluminium', designation: 'A413.0', comp: 'Si 11.0-13.0, Cu <= 1.0, Mg <= 0.1 (memory)', system: 'AlSi', x: 12, bench: null,
    status: 'memory', melt: 'close to the eutectic, so solidus near 577 C',
    cook: 'As the eutectic. Use a grain refiner (Al-Ti-B) for finer grain.',
    uses: 'Die castings with good pressure tightness.', src: ['S-CAM-ALSI'] },

  // ---- Carbon and alloy steels ----
  { id: 'st1018', name: 'AISI/SAE 1018 (low-carbon steel)', family: 'steel', designation: 'UNS G10180', comp: 'C 0.15-0.20 (memory; one search table gave 0.14-0.20), Mn 0.60-0.90', system: 'FeC', x: 0.18, bench: 0.18,
    status: 'memory', melt: 'solidus 1505 C, liquidus about 1520 C (Fe-C model, 0.18 wt% C; not a measured value)',
    cook: 'Forges and welds easily. Any heat-treatment of a low-carbon steel gives little hardening; normalise to refine grain.',
    uses: 'Shafts, general machine parts.', src: ['S-SAE-J403', 'S-FRACTORY'] },
  { id: 'st1045', name: 'AISI/SAE 1045 (medium-carbon steel)', family: 'steel', designation: 'UNS G10450', comp: 'C 0.43-0.50 (memory), Mn 0.60-0.90 (memory)', system: 'FeC', x: 0.45, bench: 0.45,
    status: 'memory', melt: 'solidus 1456 C (Fe-C model, 0.45 wt% C)',
    cook: 'Quench from about 840 C (austenitise) in oil or water; temper to the hardness you want.',
    uses: 'Gears, axles, crankshafts.', src: ['S-SAE-J403'] },
  { id: 'st1080', name: 'AISI/SAE 1080 (eutectoid-ish steel)', family: 'steel', designation: 'UNS G10800', comp: 'C 0.75-0.88 (memory), Mn 0.60-0.90 (memory)', system: 'FeC', x: 0.80, bench: 0.80,
    status: 'memory', melt: 'solidus 1392 C (Fe-C model, 0.80 wt% C)',
    cook: 'Near the eutectoid (0.76 wt% C in the metastable system). Austenitise near 800-840 C, quench, then temper.',
    uses: 'Springs, cutting blades, wire.', src: ['S-SAE-J403', 'S-CALLISTER'] },
  { id: 'st4140', name: 'AISI/SAE 4140 (chromium-molybdenum steel)', family: 'steel', designation: 'UNS G41400', comp: 'C 0.38-0.43, Mn 0.75-1.00, Cr 0.80-1.10, Si 0.15-0.30 (search table), Mo 0.15-0.25 (memory)', system: 'FeC', x: 0.40, bench: 0.40,
    status: 'lit', melt: 'solidus 1465 C (Fe-C model, 0.40 wt% C; alloy elements not modelled)',
    cook: 'Austenitise near 845 C, oil quench, temper 540-650 C. Alloy elements shift the transformation temperatures; the bench models carbon only.',
    uses: 'Axles, gears, high-strength bolts.', src: ['S-SAE-J403', 'S-ASTM-A29'] },
  { id: 'cast_grey', name: 'Grey cast iron (class 30, approx.)', family: 'castiron', designation: 'ASTM A48 class 30', comp: 'C about 3.0-3.5, Si about 1.8-2.5 (memory)', system: 'FeC', x: 3.3, bench: 3.3,
    status: 'memory', melt: 'liquidus 1238 C (Fe-C model, 3.3 wt% C, metastable)',
    cook: 'Pour at about 1350-1420 C. Graphite flakes form on slow cooling; the bench shows only the metastable (white) path, not graphite.',
    uses: 'Engine blocks, machine bases.', src: ['S-SAE-J403', 'S-ASM-VOL3'] },
  { id: 'cast_white', name: 'White cast iron (approx.)', family: 'castiron', designation: 'white iron, no graphite', comp: 'C about 2.5-3.6, low Si (memory)', system: 'FeC', x: 3.0, bench: 3.0,
    status: 'memory', melt: 'as grey, but the metastable Fe-Fe3C path is the one that applies',
    cook: 'Fast cooling (chill) keeps the carbon as cementite. Hard and brittle.',
    uses: 'Wear parts such as mill liners and slurry pumps.', src: ['S-ASM-VOL3'] },

  // ---- Stainless ----
  { id: 'ss304', name: 'AISI 304 (austenitic stainless)', family: 'stainless', designation: 'UNS S30400', comp: 'Cr 18-20, Ni 8-10.5, C <= 0.08 (memory, ASTM A240)', system: null, x: null, bench: null,
    status: 'memory', melt: 'not modelled (Fe-Cr-Ni ternary)',
    cook: 'Melt under inert gas (argon) to protect chromium. Not something this bench can cook.',
    uses: 'Kitchenware, chemical plant.', src: ['S-ASTM-A240'] },
  { id: 'ss316', name: 'AISI 316 (Mo-bearing stainless)', family: 'stainless', designation: 'UNS S31600', comp: 'Cr 16-18, Ni 10-14, Mo 2-3 (memory, ASTM A240)', system: null, x: null, bench: null,
    status: 'memory', melt: 'not modelled (Fe-Cr-Ni-Mo)',
    cook: 'As 304. Molybdenum improves pitting resistance.',
    uses: 'Marine and chemical service.', src: ['S-ASTM-A240'] },

  // ---- Brass (Cu-Zn) ----
  { id: 'brass7030', name: 'Brass 70/30 (cartridge brass, C26000)', family: 'brass', designation: 'UNS C26000', comp: 'Cu 68.5-71.5, Zn balance (memory)', system: null, x: null, bench: null,
    status: 'memory', melt: 'liquidus about 950-960 C (memory; verify against the Cu-Zn diagram)',
    cook: 'Melt under charcoal; zinc fume is toxic. Zinc is lost to fume above about 950 C, so keep the melt cool.',
    uses: 'Cartridge cases, radiator core.', src: ['S-DOITPOMS-CUZN', 'S-CDA'] },
  { id: 'brass6337', name: 'Brass 63/37 (yellow brass, C27000)', family: 'brass', designation: 'UNS C27000', comp: 'Cu 60-63, Zn balance (memory)', system: null, x: null, bench: null,
    status: 'memory', melt: 'liquidus about 920-930 C (memory)',
    cook: 'As 70/30. Cheaper, harder, and less ductile.',
    uses: 'Hardware, locks, musical instruments.', src: ['S-DOITPOMS-CUZN', 'S-CDA'] },

  // ---- Bronze ----
  { id: 'bz88', name: 'Tin bronze 88/12 (bell or gun-type)', family: 'bronze', designation: 'Cu-12 Sn', comp: 'Cu 88, Sn 12', system: 'CuSn', x: 12, bench: null,
    status: 'lit', melt: 'liquidus about 976 C, solidus about 819 C (digitised from the NIST calculated Cu-Sn diagram)',
    cook: 'Melt under charcoal at 1050-1100 C; pour promptly to limit segregation. Cast structure shows coring unless homogenised.',
    uses: 'Bells, bearings, statuary.', src: ['S-NIST-CUSN', 'S-GETTY-BRONZE'] },
  { id: 'phbz', name: 'Phosphor bronze C51000', family: 'bronze', designation: 'UNS C51000', comp: 'Cu balance, Sn 4.2-5.8, P 0.03-0.35 (memory)', system: 'CuSn', x: 5, bench: null,
    status: 'memory', melt: 'liquidus about 1048 C, solidus about 912 C at 5 wt% Sn (digitised from the NIST calculated diagram)',
    cook: 'Add phosphorus last as a Cu-P master alloy to deoxidise. Melt under charcoal.',
    uses: 'Springs and electrical contacts.', src: ['S-CDA', 'S-NIST-CUSN'] },
  { id: 'gunmetal', name: 'Gunmetal (red bronze, 88-10-2)', family: 'bronze', designation: 'Cu 88, Sn 10, Zn 2 (memory)', comp: 'Cu 88, Sn 10, Zn 2', system: 'CuSn', x: 10, bench: null,
    status: 'memory', melt: 'about 1000-1050 C (memory)',
    cook: 'As tin bronze. The zinc acts as a deoxidiser and helps castability.',
    uses: 'Valves, pump parts, marine castings.', src: ['S-NIST-CUSN'] },
  { id: 'albz', name: 'Aluminium bronze C95400', family: 'bronze', designation: 'UNS C95400', comp: 'Cu 82-86, Al 10-11, Fe 3-5 (memory)', system: null, x: null, bench: null,
    status: 'memory', melt: 'not modelled (Cu-Al-Fe)',
    cook: 'Melt under cover; aluminium oxidises easily, so keep the surface protected.',
    uses: 'Bearings, marine parts, wear surfaces.', src: ['S-CDA'] },
];

export function alloysInFamily(family) {
  return ALLOYS.filter((a) => a.family === family);
}
