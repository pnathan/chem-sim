# chem-sim: vacuum-furnace metallurgy bench

An educational simulator for how iron and carbon behave when heated in a
vacuum furnace. It has three layers:

1. **Atoms and lattices.** BCC, FCC and diamond unit cells are generated from
   fractional coordinates; carbon interstitials occupy octahedral sites in
   gamma-iron at their at% occupancy. The inset shows the structure of the
   phase that dominates the charge.
2. **Equilibrium.** A simplified Fe-C (metastable Fe-Fe3C) model returns the
   phases and lever-rule fractions at any temperature and composition.
3. **Bench.** A lumped heat balance (electrode power, radiation to the chamber
   walls, enthalpy with latent heat) drives a three.js view of the chamber,
   crucible and charge. The charge flattens into a pool as it melts and glows
   with temperature. A 2D Fe-C diagram traces the state.

It is a teaching tool. It is not for designing a process or for any safety decision.

## Pages

| Page | What it does |
|---|---|
| `index.html` | Fe-C furnace: 3D bench, atoms (ferrite, austenite, liquid, cementite), grains, true-scale pearlite colony, Fe-C diagram, alloying-element readouts (Ms, Ae3) |
| `bench.html` | Metal bench for 16 materials (11 pure metals, Sn-Pb, Al-Si, Cu-Zn, Cu-Sn, Fe-C): 3D bench, cooling curve, atoms, grains, properties |
| `alloys.html` | Alloy catalogue with sources, phase diagrams, and lever-rule readouts |
| `solder.html` | The earlier Sn-Pb-only bench |

Each material shows what is checked and what is recalled; see the coverage table below and `MILESTONES.md`.

## Run

    npm test          # model tests (Node 18+, no dependencies)
    npm run serve     # then open http://localhost:8000/

three.js r160 is vendored in `vendor/three/` (MIT, see its LICENSE). No build step.

## Layout

    index.html                 page and controls
    src/data/elements.js       element and iron constants (cited)
    src/model/feC.js           Fe-C equilibrium (linearized diagram, lever rule)
    src/model/furnace.js       enthalpy model and lumped heat balance
    src/model/lattice.js       unit cells, octahedral sites, at% conversion
    src/render/bench.js        three.js furnace bench
    src/render/atomsView.js    atomic inset
    src/render/phaseDiagram.js 2D Fe-C diagram canvas
    src/render/color.js        temperature to colour
    tests/model.test.mjs       17 tests: lever-rule values, conservation, round-trips, lattices
    REFERENCES.md              citations keyed [R1]-[R11]

## What the model does, and what it does not

**Done and checked by tests**
- Lever-rule fractions for the cases in the tests, for example 0.40 wt% C at 25 C
  gives 94.3 % alpha / 5.7 % Fe3C, and eutectoid steel just below 727 C gives 88.9 % / 11.1 %.
- Energy conservation with no radiation (dH = eta P t / m).
- Enthalpy round-trip across composition and temperature. Pure iron holds at 1538 C while melting.
- Lattice atoms per cell, coordination, packing fractions (BCC 0.680, FCC 0.741, diamond 0.340), nearest-neighbour distances.

**Known errors and approximations** (review in `REFERENCES.md`; estimates are from memory and not yet checked against handbooks)

| Item | Effect | Status |
|---|---|---|
| Liquidus and solidus are straight lines | About 25-30 C off near 2-3 wt% C (liquidus); about 25 C near 0.09 wt% (solidus) | Disclosed |
| A3 shape | Was a straight line, 13-44 C above Andrews' empirical Ae3. Now Andrews' sqrt(C) form (held to 912 C at pure iron, blended to 727 C at 0.76 wt%); within 2 C of Andrews up to 0.6 wt% C. Acm remains a straight line. Largest effect on steel: at 0.4 wt% C and 780 C the model gives about 73 % gamma where the curved line gives about 92 % | Disclosed, not fixed |
| Peritectic (about 1495 C, liquid 0.53 wt%, gamma 0.17 wt%) not resolved | Below about 1495 C and under 0.53 wt% C the solid is delta, and the liquid is present; labelled but not resolved | Disclosed |
| Solid heat capacity is a physics model (Debye + electronic + Hillert-Jarl) with no fitting to the table it is tested against. Held-out test: model is 4-5 % low over 300-800 K, against a stated +/-2 % band. Missing: Cp-Cv (anharmonicity) and temperature-dependent Debye theta | Known failure, reported as a todo in `npm test` |
| No eutectic arrest at 1147 C for hypoeutectic iron | The furnace melts linearly across the window; the lever rule would show a plateau at 1147 C for 2.14-4.30 wt% C | Known gap |
| Evaporation not modelled | Estimated about 10 % of radiative loss for iron near its melting point, medium confidence. Mn would be much larger | Known gap |
| Crucible heat capacity not modelled | Heating time underestimated | Known gap |
| Emissivity 0.30 fixed; area 0.01 m2 fixed | Oxidised iron or ore is about 0.7-0.9. Changes the power balance a lot | Known; should become a control |
| Metastable Fe-Fe3C only | Grey and ductile iron follow the stable Fe-graphite system (eutectic about 1154 C, about 4.26 wt% C). Not modelled | Known gap |
| Pearlite fraction not reported | Below 727 C the readout is total alpha and Fe3C. For 0.40 wt% C, pearlite is about 51 % | Known gap |
| Time constant | About 90-100 s near 1538 C with the defaults; explicit Euler step 0.05 s is safe | Checked |
| gamma-Fe lattice constant | 0.365 nm near 900 C (ref R10, to confirm) | Approximate |
| Mn density | 7210 kg/m3 (CRC) vs about 7470 implied by the lattice constant | Noted in code |

**Not yet built.** The ore stage (Fe2O3 with gangue reduced by carbon, Ellingham
reasoning, and slag), alloys beyond Fe-C in the thermal and phase models,
kinetics (cooling rate, quench, bainite and martensite), and grey and ductile iron.
The element table already includes Cr, Mn, Ni, Mo, V, Si, Cu, Al, Pb, Sn and Zn for these.

## Validation loop (typed)

Model code lives in `ts/` and compiles to `dist/`. Units are types: `C`, `K`, `wt%`, `at%` and rates cannot be mixed without an explicit conversion. Every quantity records its provenance (`measured`, `assessed`, `literature`, `calibrated`), its sources, and its validity range. A derived value takes the weakest provenance of its inputs.

A held-out test binds a model to a dataset and declares the pass band before the run. Residuals are signed (model minus observed) in natural units. A test that uses fitted points is rejected as a consistency check, not held-out. Failing tests are reported as `todo` with their residual tables, so the failures stay visible rather than hidden.

Current status (`npm test`): 34 passing, 2 known failures (the Fe Cp consistency and held-out tests above).

## Atomic layer (interatomic potentials from the NIST repository)

The molecule level runs molecular dynamics on tabulated embedded-atom (EAM) potentials, read from files published by the
[NIST Interatomic Potentials Repository](https://www.ctcms.nist.gov/potentials/). Numbers are held to a standing target of +/-10 % of measurement.
Experimental reference values are recalled handbook values unless stated; static properties were mostly fitted by the potentials' authors (consistency
checks); melting points, vacancy migration, carbon-in-iron tetragonality and similar are held out. Full tables and failures: `MILESTONES.md`.

| System | Potential | Held-out result |
|---|---|---|
| Cu | Mishin et al. 2001 | melting 1275-1400 K vs 1358 K; self-diffusion Q 1.96 vs 2.04 eV |
| Al | Mendelev et al. 2008 | melting 900-970 K vs 933 K |
| Fe (bcc) | Mendelev et al. 2003 #5 | melting 1900-2000 K vs 1811 K (+7.7 %) |
| Fe-C | Hepburn & Ackland 2008 | martensite c/a slope 0.046-0.048 per wt% C vs 0.045; carbon migration barrier 0.68 vs 0.85 eV (fails) |
| Cu-Zn | Clement & Auger 2022 | alpha-brass lattice constant within 1 % (consistency only) |
| Ni, Ag, Au, Pd, Pb, Ta, Pt, Mo, W | Zhou et al. 2004 | static properties within 10 % (consistency); melting: Ta 0 %, Pd/Ag -10 %, Pb +10 %, Ni -13.5 %, Au -17 %, Pt below -15 %, Mo and W above +15 % |
| Ni | Mishin et al. 1999 | static properties excellent; melting +24 % (fails) |

Known failures are kept visible: the Zhou aluminium melts at about 600 K (measured 933 K); the Morse pair potentials (no longer used by the bench) fail vacancy and melting checks;
the Fe potentials contain no austenite or magnetism; tin, lead-tin and bronze need a different (MEAM) engine that is not built.

## Metal bench coverage (`bench.html`)

| Material | Source of its melting behaviour | Status |
|---|---|---|
| Pure Cu, Al, Zn, Ni, Cr, Mn, Mo, V, Si, Mg, Ti, Co, Zr, Ta, W | NIST-JANAF tables: solid enthalpy H(T) (including solid-state transition jumps), liquid cp, heat of fusion | Checked against the tables; the old constant-cp model underestimated the heating energy by 4-56 % and was replaced |
| Pure Pb | JANAF excerpts | Checked |
| Pure Sn | WebElements (secondary); JANAF Sn page not found | Partly checked |
| Sn-Pb, Al-Si | Straight-line eutectic model; invariants match NIST calc (Sn-Pb) and a Cambridge-cited assessment (Al-Si) | Cooling shape not validated |
| Cu-Zn (0-37 wt% Zn) | Liquidus/solidus digitised from the DoITPOMS diagram | +/-3 C pixel accuracy; figure accuracy unstated |
| Cu-Sn (0-14.3 wt% Sn) | Liquidus/solidus digitised from the NIST calculated diagram | Calculated diagram, +/-3 C pixel accuracy |
| Fe-C | `index.html` furnace (physics heat capacity, known 2-5 % low); liquidus checked against 11 measured cast irons (mean 26.5 C); CALPHAD critical temperatures for Mn, Cr, Ni, Si, Mo from an open steel database | See known failures above |

Cu has a live molecular dynamics view (256-atom slab) running the Mishin et al. (2001) EAM potential from the NIST table; its melting point by coexistence is 1275-1400 K vs 1358 K measured, so no temperature mapping is applied. Al (Mendelev 2008) and Fe (Mendelev 2003 #5, shown for the Fe-C bench as pure iron) also run EAM tables; their coexistence melting points are +0.2 % and +7.7 % from measured (MILESTONES.md). Ni and Pb use the Zhou table (Ni -13.5 %, Pb +10 % on melting). Each metal's potential and measured melting error is listed in `src/data/mdRegistry.js` and shown on the bench page, with a labelled display mapping of bench temperature to the model's own melting point.

Alloy heat values are composition-weighted from the pure metals; the enthalpy of mixing is ignored. No bench heating or cooling curve has been validated against a measured curve.

**Fe-C extras on the bench page:** a martensite panel (carbon on one octahedral sublattice, relaxed with the Hepburn-Ackland potential: tetragonality slope 0.046-0.048 per wt% C vs the measured 0.045); a kinetics panel that applies measured transformation data for 0.85 wt% C steel (NBS Circular 495) to the simulated cooling curve; and a **quench panel**: a steel bar cooled by air, oil, water or brine through heat conduction with a surface heat-transfer coefficient per quenchant. The conduction solver is verified against the analytic cylinder solution; the oil curves are checked against a measured standard cooling-curve test (the fast oil is calibrated to it); the water and brine curves are typical shapes scaled to textbook Grossmann severities and are not checked against measurements. Borderline outcomes near the critical cooling rate are flagged as uncertain.

## Next steps, in order

1. A measured heating or cooling curve for at least one bench (none is available offline here).
2. Water and brine quench curves against measured probe data.
3. A paraequilibrium option for the CALPHAD critical temperatures (measured Ac1/Ac3 of a Mn steel sit well above the full-equilibrium values).
4. An austenite-capable iron potential, and atomistic models for tin, solder and bronze (MEAM engine).
5. Grain-boundary mobility from molecular dynamics, so the grain view stops using assumed constants.
6. Alloy elements beyond Mn, Cr, Ni, Si, Mo (and their effect on kinetics, heat capacity and the bench page) as simulated inputs; the furnace page now applies the five CALPHAD-covered elements to the melting window.

See `MILESTONES.md` for every measured check, its source and its failures.

## Update 2026-12-28: thermodynamics from CALPHAD, heating and cooling curves
- Fe-C heating curves (furnace and bench) now use the equilibrium enthalpy from the open MatCalc steel database (pycalphad), checked against NIST-JANAF iron: within 1 % from 300 to 900 K, Curie peak -0.4 %, heat of fusion 247 kJ/kg. The earlier physics-model functions remain as `enthalpyFromTPhysics` for comparison.
- Quench: austenite is undercooled, so the solver uses the enthalpy of retained austenite (no pearlite arrest). Open issue: the model hardens eutectoid steel in water up to about 25 mm (textbook about 13 mm); the three measured TTT anchors under-resolve the nose.
- Bench: Mn/Cr/Ni/Si/Mo sliders on the Fe-C material; lead-free solders (Sn-Ag, Sn-Cu, Sn-Bi, Sn-Sb) and pure Sn, Ag, Bi, Sb from the NIST solder database.

## Update 2026-12-28 (second part): atomistic checks with LAMMPS, hardenability, grain growth
- **Tin, lead, copper (bronze matrix) in MEAM** (LAMMPS, `scripts/lammps/`; the repo's own JS engine has no MEAM): Ko 2018 Sn melts 21 % low; Etesami 2018 Pb-Sn: Pb 0 %, Sn +7 to +11 %; Ko 2021 Ag-Cu-Sn: Cu -5 %. Latent heats are off by -40 % to +35 % depending on the potential. No measured data was used to choose among them.
- **Austenite:** Frenkel-Ladd free energies of bcc and fcc iron in the Meyer-Entel potential put the alpha-gamma crossing near 550 K (measured 1185 K; no magnetism in the model). Not a quantitative atomistic austenite.
- **Quench / hardenability:** `src/model/hardenability.js` (Kirkaldy-Venugopalan kinetics, CALPHAD enthalpies with local latent heat, phase-dependent conductivity). Ideal-quench half-martensite diameter within -21 to +17 % of the ASTM A255 factor DI for 1045-1080 and 0.85 C steels; 1020 (+58 %) and 1541 (-40 %) are recorded failures. The bench quench panel reports phase fractions from it.
- **Grain growth:** the Potts view's time scale comes from an atomistically computed Cu sigma-5 boundary mobility (2e-7 m4/(J s) at 1000 K) times a labelled, assumed impurity-drag factor.
- Everything above is recorded with its numbers, failures and caveats in MILESTONES.md. The goal (a validated simulator at molecule, microscope and macro levels for all common metals and alloy elements) is not met.
