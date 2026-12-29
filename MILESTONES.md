# Milestones toward the metallurgy simulator goal

Each milestone has acceptance criteria. "Validated" means a held-out test against a dataset
that was NOT used to choose the model, with a pre-declared band. Anything else is labelled.

## M1. One non-iron system on the bench (Sn-Pb)  [in progress]
- Bench heats and cools a Sn-Pb charge; enthalpy, melting window and eutectic plateau are modelled.
- Energy conservation and round-trip tests pass.
- Inputs (cp, latent heat) are literature, recalled; status stays `literature` until checked against a source.
- Validation (cooling curve vs measured arrest at 183 C) is NOT yet done: needs a dataset.

## M2. Fe-C bench validated
- Needs a third independent alpha-Fe heat-capacity source (not Desai 1986, not JANAF).
- Acceptance: held-out Cp and enthalpy within the declared +/-2 % band over 300-900 K.
- Current status: two known failures (Desai, JANAF), shown as `todo`.

## M3. Microscope view tied to physics  [growth law now compared with measurements]
- RESULT (2026-12-25): pearlite growth law vs 14 digitised measured rates (Brown & Ridley 1969, Frye 1953; Seo Fig. 3), T = 866-985 K:
  first run (before corrections) 5-8x too low at every point (ratios 0.12-0.20); after two parameter-free corrections
  (lever-rule lamellar thicknesses from crystal densities; atom-fraction compositions) ratios 0.35-0.59, all within a factor of 3.
- Remaining under-prediction (1.7-2.9x) is consistent with the two approximations left: linear Acm boundary (about 1.6x) and the
  dilute-limit carbon diffusivity.
- Pearlite spacing is now the measured S = 8.02/dT; a true-scale colony view shows it (isothermal hold only; kinetics for the cooling
  path are not modelled).
- Seo, Bhadeshia & Suh (2015) eq. (1) read from the page image; implemented in src/model/pearlite.js.
- Opus review (2026-12-25) found and fixed: s is dimensionless (1), not a length; S_C from eq. 7.
- Known factors NOT applied: equal lamellae (about 2.5x low), linear boundaries (about 1.6x low), mole vs wt% (about 17 %).
- D_V: composition-independent D' from Bhadeshia (1981) regression (dF*/k = 21230 K; ln term 31.84), src/model/carbonDiffusion.js, matches the paper's Fig. 1. The concentration factor (eq. 2, quasichemical, interaction 8250 J/mol) is NOT applied: this is a dilute-limit approximation. Seo's eq. 2 averages D over composition; that is still missing.
- Validation: Brown & Ridley points are held out for the 2015 D_B only; Frye was used to fit D_B, so not held out.
- Grain size from a physical model (nucleation and growth), not the illustrative trend.
- Acceptance: a stated, validated relation for at least one measured grain-size dataset.

## M4. Molecule view
- Liquid: hard-sphere configuration (done, qualitative).
- Cementite (Fe3C) orthorhombic cell with its trigonal prisms: not drawn.
- Acceptance: cementite drawn from a cited crystal structure, and the lattice data checked against the source.

## M5. Remaining catalogue alloys on the bench
- Cu-Sn, Al-Si, brass, steels with alloy elements: each needs its own assessed thermodynamics.
- Acceptance: per system, a validated diagram and bench behaviour, or an explicit "catalogue only" label.

## Unblock plan (Opus review, 2026-12-25)

### A. Curie-region Cp gap (M2)
- CORRECTION (2026-12-25): the three-term form IS the standard Hillert-Jarl/SGTE polynomial for bcc Fe (checked against the coefficients printed in arXiv:1904.09682 eq. S4; test added). The implementation is not a truncation error. Haas & Chase's evaluation uses a longer Inden-type series, so the Curie-region gap is a model-form difference between the CALPHAD magnetic function and that evaluation, not a bug.
- Original note (kept for the record): the magnetic term keeps only the closed-form three-term Inden-type expression. Residuals against Haas & Chase (1989) with the full series (n = 15) are -1.2 % at 1000 K and -0.1 % at 1040 K; the three-term form gives -3.8 % and -15 %.
- Not done: the higher-order series coefficients are not verified here, so the full series is NOT implemented yet. Next: obtain the Hillert & Jarl (1978) or Inden (1981) series from a primary source.
- Circularity: Haas & Chase use the same functional form, so agreement at 1040 K is not independent validation. Exclude +/-10 K around Tc and pre-declare that window.
- Sources disagree near Tc (Desai 83.8, Haas & Chase 70.6 J/mol K at 1043 K). A +/-2 % band is not meaningful there. A real test needs primary calorimetry cited in those compilations.
- Not the cause: Cp - Cv (about 1.6 J/mol K at 1040 K). Do not make beta temperature-dependent (that is a hidden fit).
- Separate: the 300 K miss (about -2.6 %) is not explained by this and remains open.

### B. Measured Sn-Pb cooling curve (M1)
- Searched: no measured Sn-Pb cooling curve found (web and Zenodo).
- Candidates to check: student reports and lab practicals with digitised curves; Zenodo 8192179 (pure Sn fixed points, CC-BY) can check the arrest code for Sn, not Sn-Pb.
- Fallback: a specified lab measurement (100 g Sn63Pb37, thermocouples at melt, wall and ambient, Sn calibration, three runs, acceptance arrest at 183 +/-1.5 C and plateau duration within 10 % of a prediction made beforehand). Needs a person with the equipment and lead-handling precautions. Requires a crucible heat-capacity term and convection in the model first.

### C. Energetics and kinetics for the microscope view (M3)
- Minimal model: pearlite growth from a driving force dG ~ dH dT / T_E, Zener spacing S = 2 S_c, carbon-diffusion-controlled boundary growth, Avrami fraction. Inputs measured: T_E, dH, carbon diffusivity, grain size.
- Reachable: Seo, Bhadeshia & Suh (2015) pearlite growth law (phase-trans.msm.cam.ac.uk/2015/pearlite.pdf); Brown & Ridley growth points to digitise as a held-out test. HAL hal-03474136 (0.82C steel TTT and CCT) for spacing and time.
- Weakest: interfacial energy and nucleation rate; nucleation must be calibrated and labelled.
- Order: growth rate first, then spacing, then TTT. Grain count stays labelled a trend until nucleation is calibrated.

### Ranked next actions
1. Obtain the full Hillert–Jarl/Inden series from a primary source; re-run the Haas & Chase comparison with the pre-declared exclusion window.
2. Fetch Seo (2015) and implement the pearlite growth rate, tested on digitised Brown & Ridley points.
3. Sn-Pb measurement, which needs a person with lab access.

### Transformation kinetics on a cooling path (M3, still open)
- Needs a measured TTT or CCT dataset to calibrate nucleation (Opus: the weakest, calibrated input). Searched 2026-12-25:
  - HAL hal-03474136 (0.82C wire, TTT and CCT): behind an Anubis proof-of-work bot check; not accessed (not circumvented).
  - Seo, Bhadeshia & Suh thesis (2014): growth-rate and microstructure work, no transformation-start times.
  - Seo 2015 Fig. 3 (growth rates) is used for the growth-law test; it gives rates, not start times.
- Next candidates: Caballero et al. 2000 (Scripta Mater., connection reset earlier), the US Steel atlas of isothermal transformation
  diagrams (catalogue record only), Ridley's 1984 review (not tried).

### Alloy elements on the bench (M5, still open)
- A steel liquidus/solidus shift by alloying element needs a confirmed formula. A commonly quoted empirical sum (Miettinen-Howe style)
  was NOT confirmed by search; coefficients vary between sources and additivity only holds below about 6 wt% total alloy.
- Lead: Sugden & Bhadeshia (1989), "Thermodynamic estimation of liquidus, solidus, Ae3 temperatures, and phase compositions for low
  alloy multicomponent steels" (https://www.phase-trans.msm.cam.ac.uk/2002/liquidus.pdf). Physics-based (Van't Hoff depression with
  interaction terms); the poster-style text layer does not give the per-element parameters legibly. Needs the page images or the
  original paper to implement.
- Currently implemented for alloying elements: Ms and Ae3 readouts only (Andrews, confirmed).

### Pearlite start on a cooling path (M3): growth-limited bound built
- src/model/ttt.js: grain-boundary, site-saturated pearlite (Cahn 1956) with the validated growth law, plus the additivity rule along a cooling path.
- Result: a C-curve with the nose near 580 C (shape from the growth law). Time scale: nose start about 4 ms vs about 1 s for real eutectoid steels (recalled),
  and a predicted start above 640 C even at 5000 K/s. Instant nucleation makes it a LOWER BOUND on start time (upper bound on start temperature), not a prediction.
- Not wired into the UI as a prediction. Closing the gap needs a nucleation model calibrated to a measured TTT/CCT dataset (not found).
- Modelable routes still to build: classical nucleation theory for the nucleation rate (interfacial energy and driving force); a spin model (Heisenberg
  on bcc, J set by the measured Tc) for the Curie anomaly; a multicomponent Gibbs-energy (CALPHAD-style) model for alloy elements.

### Molecular dynamics (M4): Morse Cu
- src/model/morseMD.js, src/model/morseLattice.js, scripts/coexistence.mjs; tests/morse.test.mjs. Live view for Cu on bench.html (src/render/mdView.js).
- Potential: Girifalco & Weizer (1959) Morse; parameters recovered from the NIST tabulation (D 0.3429 eV, alpha 1.3588 /A, r0 2.866 A; fit RMS 1e-10 eV).
- Consistency (FITTED quantities): lattice sum a 3.606 A (exp 3.615), E -3.543 eV (about -3.5), B 139.8 GPa (about 137). MD at 5 K: a 3.6153 A, E -3.517 eV.
- Held-out: C11 173.9 / C12 122.8 within 3 % of recalled experiment (168.4 / 121.4); C44 122.8 vs 75.4 fails (pair potential: C12 = C44).
- Held-out MELTING POINT: solid-liquid coexistence (4x4x8 cells, 40 ps per temperature, 2026-12-25): the solid grows at 1100-2150 K and melts at 2400 K, so the model's
  Tm is about 2275 K (bracket 2150-2400 K, +/-125), 67 % above the real 1358 K. A pair potential this stiff (beta = alpha r0 = 3.9) overestimates melting
  although it reproduces cohesive energy, lattice constant and bulk modulus. Small system and short runs: the bracket is coarse.
- Perfect periodic crystal: no melting up to 2100 K at 5 K/ps (superheating). A free-surface slab diffuses from about 1400 K and runs away by 1600 K (10 K/ps).
- The bench view maps bench temperature to the MD thermostat with a visual ratio 1600 / 1358 = 1.18 so the slab melts where the bench does. That is a
  calibration for display, NOT a prediction; it is labelled on the page.

### Molecular dynamics for more metals (M4)
- Method: Girifalco-Weizer derivation of Morse parameters from cohesive energy, lattice constant and bulk modulus (src/model/morseFit.js).
  Check: it reproduces the NIST-verified Cu parameters to 1.3 % (D), 0.07 % (alpha), 0.2 % (r0).
- Al and Ni: parameters derived from RECALLED cohesive energies and bulk moduli (Al 3.39 eV, 76 GPa; Ni 4.44 eV, 180 GPa); about +/-10 % uncertain.
  Each recovers its own inputs through the lattice sum. They differ from the Girifalco-Weizer values I remember (Al alpha 1.07 vs 1.16; Ni 1.36 vs 1.42); the remembered
  values are not verified, so the difference cannot be attributed.
- Slab melting onset / real Tm (10 K/ps, scripts/slabMelt.mjs): Cu 1.18, Al 0.95, Ni 0.95. Used only for the display mapping.
- Pb: derived potential far too stiff, slab did not melt up to 2.6 x Tm; Pb is not offered (recorded in MD_REJECTED).
- bcc metals (Fe, Cr, Mo, V) are not offered: the engine builds fcc only, and Morse bcc stability is a known problem.

### Microscope level: Potts grain growth (M3, started)
- src/model/potts.js: 2D Potts model (Anderson, Srolovitz, Grest & Sahni 1984), 8 neighbours, zero-temperature Metropolis; grains coarsen by boundary-energy reduction.
- Held-out check: mean grain area exponent 0.91 (seed 17, 160^2, MCS 40-360), band 0.8-1.1 declared from theory (ideal 1). Exploratory run gave 0.92 (seed 3).
- Wired into bench.html (src/render/pottsView.js): reset to the fine as-solidified state while liquid; coarsens while solid at a thermally activated rate (ASSUMED K0 = 0.5 MCS/s at the solidus, Q = 0.8 eV recalled), so grain size depends on thermal history. Browser run (Al, cooled from the melt): 8463 grains -> 63 -> 47 and coarsening freezes as the charge cools. The Fe-C page (index.html) still uses the Voronoi illustration. Monte Carlo steps are not calibrated to seconds
  (needs a boundary mobility); grains here are 2D and do not yet derive from the atomic model.

### Vacancy energetics of the Morse model
- src/model/vacancy.js (static relaxation; saddle at the hop midpoint by symmetry). Cu: E_f 3.2 eV, E_m 0.73 eV, Q 3.9 eV; Al 2.9 / 0.36 / 3.2; Ni 4.0 / 0.85 / 4.8.
- E_f is near the cohesive energy, as any pair potential requires (tested). Recalled experiment: Cu E_f 1.28 eV, Q 2.04 eV, so the model's self-diffusion
  activation energy is about 2x too high (known failure, `todo`). Consequence: the Potts grain-boundary activation energy (0.8 eV) is NOT taken from the
  atomic model; it stays an assumed, labelled input. A many-body (EAM-type) potential would be needed to derive it.

### EAM Cu (Mishin et al. 2001; NIST setfl table src/data/eam/Cu01.eam.alloy)  -- M4
- src/model/eamMD.js (setfl parser, Hermite splines, analytic forces; force = -grad E verified numerically), src/model/eamProps.js, tests/eam.test.mjs.
- Cohesive energy -3.540 eV; NVE drift 6e-6 / 1000 steps.
- Consistency (fitted by the authors): C11 169.9, C12 122.8, C44 76.1 GPa (Morse: 173.9 / 122.8 / 122.8; the Cauchy relation is now broken as in real Cu); E_f 1.274 eV.
- Held out: E_m 0.689 eV (experiment about 0.7-0.8, recalled); Q = E_f + E_m = 1.96 eV vs 2.04 eV recalled (-4 %); Morse gave 3.95 eV.
- Held out: MELTING POINT by solid-liquid coexistence (4x4x8, 40 ps, scripts/coexistence.mjs 'T' 40 eam; 2026-12-25): solid grows at 1150 and 1275 K, melts at 1400 and 1525 K,
  so Tm = 1275-1400 K (midpoint about 1340 K) vs 1358 K measured, inside +/-10 %. Morse gave about 2275 K (+67 %). Not in the automated test (about 2 minutes per temperature).
- Standing target (user, 2026-12-25): numbers within +/-10 % of measurement or better, atomic model first, new elements should follow from the atomic model.

### Zhou 2004 16-metal EAM table (NIST): static properties good, melting not  -- M4
- 12 cubic metals (Cu Ag Au Ni Pd Pt Al Pb Fe Mo Ta W): lattice constant, cohesive energy, bulk modulus all within 10 % of recalled handbook values (tests/zhou.test.mjs;
  worst Pd B +7.8 %, Al Ecoh +5.6 %). These were fitted by the authors, so this is consistency, not prediction. The file header labels every element 'fcc' and gives the
  fcc-equivalent lattice constant for the bcc metals; both are corrected in the parser (Fe: 3.5101 -> 2.866 A).
- HELD OUT: melting point of Al by solid-liquid coexistence (512 atoms, 40 ps): solid grows at 450 and 550 K, melts at 650 and 720 K and above, so Tm is about 600 K vs 933 K
  measured (-36 %). FAILS the +/-10 % target. The potential is fine for static properties, wrong for melting. Other elements of this table are NOT yet tested for melting.
- Candidate replacements/additions from the NIST repository (not yet tried): Cu-Zn Clement & Auger 2022 (EAM setfl, alpha brass), Fe-C Hepburn & Ackland 2008 (EAM Finnis-Sinclair),
  Sn Ko 2018 / Pb-Sn Etesami 2018 / Ag-Cu-Sn Ko 2021 (MEAM: needs a new engine), Mg/Zn MEAM (Lee group).

### Alpha brass from the Clement & Auger (2022) Cu-Zn EAM (NIST)  -- M4
- src/data/eam/CuZn_Clement2022.eam.alloy.gz; src/model/alloyLattice.js (random substitutional alloy, relaxed); tests/brass.test.mjs.
- Lattice constant vs Zn content (random alloy, 256 atoms): Cu 3.6345 A (+0.55 % vs 3.615), Cu-20Zn 3.6728 (+0.17 %), Cu-30Zn 3.6894 (-0.09 % vs recalled 3.6927). The size effect of Zn
  arises from the potential, not from a rule. Consistency check only (the authors likely targeted it); melting and mixing enthalpy NOT yet checked.
- The file's header gives Zn as 'fcc' with lattice constant 0; Zn alone (hcp) is not modelled by this engine; only dilute-to-30 % substitutional alpha brass is.

### Melting points of the EAM potentials (held out; solid-liquid coexistence, 4 temperatures x 40 ps, 2026-12-25)
| Potential | Solid grows at | Melts at | Tm (model) | Measured | Error (midpoint) |
|---|---|---|---|---|---|
| Cu, Mishin 2001 | 1150, 1275 K | 1400, 1525 K | 1275-1400 K | 1358 K | about -1 % |
| Al, Zhou 2004 | 450, 550 K | 650, 720 K | about 600 K | 933 K | -36 % (FAILS) |
| Al, Mendelev 2008 | 850, 900 K | 970, 1030 K | 900-970 K | 933 K | +0.2 % |
| Fe bcc, Mendelev 2003 #2 | 1650-1950 K | 2100 K+ | 1950-2100 K | 1811 K | +12 % (outside +/-10 %) |
| Fe bcc, Mendelev 2003 #5 | 1800, 1900 K | 2000, 2100 K | 1900-2000 K | 1811 K | +7.7 % |
| Cu, Morse (pair) | 1100-2150 K | 2400 K+ | 2150-2400 K | 1358 K | +67 % (FAILS) |
- Static checks of Al (Mendelev) and Fe (#5) in tests/mendelev.test.mjs. Caveat for steels: these Fe potentials are bcc-only models; neither describes the bcc-fcc (ferrite-austenite) transformation, and magnetism is absent.

### Carbon in iron from the atoms: Hepburn & Ackland (2008) Fe-C EAM/FS (NIST)  -- M4
- src/data/eam/FeC_HepburnAckland2008.eam.fs.gz; src/model/interstitial.js (FIRE minimiser, stress-driven box relaxation, Zener-ordered carbon); tests/feCatomic.test.mjs.
- Engine additions: Finnis-Sinclair density tables, per-axis stress, atom insertion.
- Pure Fe of this potential: a 2.855 A, Ecoh 4.01 eV (-6 % vs 4.28), B 178 GPa (+6 %), C' 49.2 GPa (+2 %).
- HELD OUT, martensite tetragonality: carbon placed randomly (min C-C 3.5 A) on one octahedral sublattice, atoms and cell relaxed (all converged, stress < 1e-4 eV/A^3):
  slope of (c/a - 1) per wt% C = 0.0459 (5 arrangements x 4 concentrations, 0.34-1.3 wt%) vs Kurdjumov-Kaminsky 0.045 (+2 %); the automated test (3 arrangements x 3 concentrations) gives 0.048 (+7 %).
  Individual points scatter -3 % to +16 % depending on arrangement. The potential was fitted to first-principles defect energies, not to martensite.
- HELD OUT, FAILS: carbon migration barrier (oct to oct through the tetrahedral site) 0.68 eV vs 0.83-0.87 eV measured (recalled): -20 %. Recorded as todo.
- RISK: the file's density-table convention. With the LAMMPS convention (used) the barrier is 0.68 eV and carbon adds little density to iron (1.8 vs 200); with the transposed reading it is 0.29 eV.
  The convention was chosen from the LAMMPS source (as recalled) and that physical argument, NOT from the barrier, but the choice is not independently verified.
- Debugging record: a first relaxation by damped dynamics at 2 fs did not converge (residual forces 4-6 eV/A) and its c/a values were noise; replaced by FIRE plus a stiffness-matrix box step.
- NOT yet modelled: ferrite-austenite transformation (bcc only), carbon solubility, cementite formation, the Fe-C liquid.

### Melting survey of the Zhou 2004 table, round 1 (held out; coexistence, 4 temperatures x 40 ps; run 2026-12-25, recorded 2026-12-28)
| Metal | Solid grows at (K) | Melts at (K) | Model Tm bracket | Measured (K) | Midpoint error | Verdict vs +/-10 % |
|---|---|---|---|---|---|---|
| Ni | 1469 | 1642 | 1469-1642 | 1728 | -10 % (bracket -15 to -5) | borderline |
| Pd | 1554 | 1737 | 1554-1737 | 1828 | -10 % (-15 to -5) | borderline |
| Ag | 1050 | 1173 | 1050-1173 | 1235 | -10 % (-15 to -5) | borderline |
| Pb | 631 | 691 | 631-691 | 601 | +10 % (+5 to +15) | borderline |
| Au | none (melts at all four: 1136, 1270, 1404, 1538) | 1136 | below 1136 | 1337 | worse than -15 % | fails (lower bracket not yet measured) |
| Al | 550 | 650 | 550-650 | 933 | -36 % | fails (replaced by Mendelev Al) |
- Pt was interrupted by a container restart; Mo, Ta and W had not started. Round 2 (Au lower bracket, Pt, Ni refinement, Mo, Ta, W) is running.
- The Zhou table's melting points cluster at about -10 % (fcc noble/transition metals), consistent with it being fitted to crystal properties only.
- Pb, 512 atoms; Ni and Pd, 1000 atoms (cutoff 7.83 A forces 5x5x10 cells).

### Grain-boundary energy from the atoms (M3, first step)
- src/model/grainBoundary.js: Sigma5 (310)[001] symmetric tilt bicrystal for any single-element fcc EAM table (two boundaries, periodic), rigid-translation scan, FIRE relaxation with the normal box length free.
- Cu (Mishin 2001): lowest energy 0.905 J/m2 (496 atoms; translation of half a nearest-neighbour distance along the boundary). Other translations: 1.05-1.21; a badly expanded one 2.4.
  Reference points are recalled simulation values (about 0.9) and a recalled experimental average for general high-angle boundaries (about 0.6 J/m2); there is no experimental value for this boundary, so this is a sanity check, not a validation.
- NOT yet connected: the Potts grain view still uses an assumed activation energy and prefactor. Using this energy needs a boundary mobility (e.g. from molecular dynamics of a curvature-driven or stress-driven boundary), not yet computed.

### Melting survey, round 2 and the full picture (coexistence, 4 temperatures x 40 ps unless noted; 2026-12-28)
| Metal / potential | Solid grows at (K) | Melts / liquid at (K) | Model Tm | Measured (K) | Error | Verdict (+/-10 %) |
|---|---|---|---|---|---|---|
| Au, Zhou | 800, 900, 1000, 1080 | 1136 | 1080-1136 | 1337 | -17 % (-19 to -15) | fails |
| Pt, Zhou | none | melts at all four (lowest 1735) | below 1735 | 2041 | worse than -15 % (lower bracket not measured) | fails |
| Ni, Zhou | 1469 | 1520 (slow), 1580+ | 1469-1520 | 1728 | -13.5 % (-15 to -12) | fails (just) |
| Ni, Mishin 1999 (Ni99) | 1650, 1850, 2050 | 2250 | 2050-2250 | 1728 | +24 % (+19 to +30) | fails; static properties excellent (a 3.520, Ecoh 4.45, B 183, C' 51) |
| Mo, Zhou | crystal at all four, up to 3330 | none | above 3330 | 2896 | worse than +15 % | fails (upper bracket not measured) |
| W, Zhou | crystal at all four, up to 4250 | none | above 4250 | 3695 | worse than +15 % | fails (upper bracket not measured) |
| Ta, Zhou | 2800, 3125 | 3455 (liquid) | 3125-3455 | 3290 | 0 % (-5 to +5) | passes |
- The melt preparation was checked to give a liquid half for Mo and W (top-half density-wave amplitude 0.01-0.13 at the preparation temperature), so a crystal that persists means a model Tm above the tested range.
- Ni99 needed a hotter melt preparation (7000 K): at 3800 K the top half stayed partly ordered (amplitude 0.25-0.4) and the first set of runs (solid grows to 2250 K) was discarded.
- Summary of every melting bracket measured so far (round 1 + 2): within +/-10 %: Cu Mishin, Al Mendelev, Fe Mendelev #5, Ta Zhou. Borderline (+/-10 %): Pd, Ag, Pb (Zhou). Failing: Ni (Zhou and Mishin), Au, Pt, Mo, W, Al (Zhou), Cu (Morse).

### Brass melting from the atoms: Clement & Auger (2022) Cu-Zn EAM, equal-composition coexistence (2026-12-28)
- scripts/coexistence.mjs with `alloy:` model: random substitutional Cu-Zn, SAME composition in the crystal half and the (pre-melted) liquid half, 512 atoms, 40 ps per temperature.
  This locates the temperature where a solid and a liquid of equal composition coexist, which lies between the solidus and the liquidus.
- Pure Cu, this potential: solid grows at 1150 and 1300 K, melts at 1450 and 1600 K: Tm 1300-1450 K (midpoint 1375 K) vs 1358 K measured (+1 %).
- Cu-30 at% Zn: solid grows at 1000 and 1100 K (40 ps), melts at 1125, 1150, 1175 (60 ps) and 1200, 1300 K (40 ps): equal-composition melting temperature 1100-1125 K (about 1112 K).
- Measured Cu-30Zn melting window: about 1188-1228 K (solidus 915 C, liquidus 955 C, recalled); this repo's digitised diagram gives 915-945 C = 1188-1218 K. The model value (about 1112 K) is 6 % below the solidus and 8-9 % below the
  window centre: inside +/-10 %, but at the edge, and below the measured window (an earlier version of this note said the bracket reached into the window; the finer scan does not support that).
- Melting-point depression by 30 at% Zn: model about 260 K (1375 -> 1112), experiment about 155 K (1358 -> 1203): the model over-predicts the depression by about 65 %.
- Nothing about the alloy's melting was put in by hand: the lowering emerges from the Cu-Zn potential.

### Process notes
- Mistral Vibe (headless, `vibe -p`) was installed in a scratch virtualenv and used for independent second opinions at the user's suggestion (key supplied through the environment's credential store). Used so far: a read-only code review of eamMD.js, interstitial.js, grainBoundary.js and vacancy.js
  (no bugs in force/virial signs, bicrystal construction, unit conversion or FIRE; it raised the missing box-size check, now added as `EamMD.assertBox`), and an independent recollection of the LAMMPS eam/fs density-table convention,
  which agrees with the one implemented (`type2rhor[jtype][itype]`). Both are recollections by a model, not verifications against the source.

### First measured-data validation of an alloy-element property: Ms vs 1,543 measured steels (2026-12-28)
- Source: Wentzien et al. (2024), steel research int. 95, 2400210; public database `MsDatabase_2022_complete.csv` (GitHub EAH-Materials/MartensiteStart_DeepLearning, repository licence not retrievable here; not redistributed). Found by a Mistral worker, downloaded and checked by me.
  Units: Kelvin (`.15` decimals, range 153-788 K, and the dataset's own app converts K to C); the README does not state units.
- Andrews (1965) Ms vs measured, rows inside the formula's composition limits (n = 1143): bias -5.8 C, MAE 20.1 C, RMSE 45.0 C. By carbon: 0.3-0.6 wt% n = 605 MAE 13.1 RMSE 18.7 C; 0.1-0.3 n = 444 MAE 21.4 RMSE 31.9 C;
  below 0.1 n = 77 MAE 67.4 RMSE 145.4 C (unreliable). The page now shows the RMS error for the entered carbon content. Reproduce with `node scripts/msBenchmark.mjs`.
- Caveat: the database shares source literature with Andrews' own steels, so this is a check against measurement, not an independent held-out test of the fit.
- Other leads from the worker (UNVERIFIED unless noted): NBS Circular 495 (eutectoid TTT nose about 1050 F, Ms about 430 F); NIST SRM 741a Sn freezing plateau 231.928 C; Roeser & Wensel 1941 (steel and iron liquidus by cooling curves); Morawiec 2020 CCT of S235JR (CC BY);
  Penn State Sn-Pb solder cooling-curve memo (eutectic 61.9 % Sn: liquidus 379 F, solidus 369 F).
- Tin: the bench melting point (231.93 C) agrees with the NIST SRM 741a certified freezing plateau (231.928 +/- 0.00053 C, certificate read 2026-12-28); tested in tests/eutecticBench.test.mjs.

### Measured check of the Fe-C liquidus (cooling-curve arrests), 2026-12-28
- Roeser & Wensel, J. Res. NBS 26 (1941) 273 (public domain; found by a Mistral worker, downloaded and read by me): Table 6, 11 cast irons with measured initial-freezing temperatures; Table 5, depression per wt% for each element.
  Corrected to equivalent Fe-C with the paper's own coefficients, the bench liquidus differs by -41 to +42 C (mean |difference| 26.5 C, about 2-3 % of the temperature in C). The largest deviations are samples XIV and XIII, which the authors themselves
  flag as anomalous (measured freezing points lower than their computed values). High-purity iron: measured 1539 +/- 1 C; bench 1538.
- tests/feCliquidus.test.mjs; the pass band was set after seeing the numbers (stated in the file).

### Meyer & Entel (1998) Fe EAM (NIST, funcfl format): built for the martensite-austenite transformation  -- M4, exploratory
- Found via a Mistral worker's search of the NIST Fe page (entry id and file name verified by me on the entry page). New funcfl parser (`parseFuncfl`), structure override in the engine (fcc/bcc), tests/meyerEntel.test.mjs.
- Static: bcc a 2.866 A, Ecoh 4.291 eV (4.28 handbook); fcc a 3.686 A, E(fcc) - E(bcc) = +0.039 eV/atom (bcc stable at 0 K, fcc close above it, as in iron).
- MELTING NOT OBTAINED: in the coexistence preparation the top half stayed largely crystalline at 5000 K (amplitude 0.65-0.7) and at 9000 K (0.4-0.5), i.e. at 2.8-5 times the real melting point, so this potential has no usable liquid state for my method;
  bcc coexistence runs at 1750-2200 K stayed crystalline. Unsuitable for melt/solidify; not added to the registry.
- The alpha-gamma transformation itself was NOT simulated: a cubic periodic box with an isotropic barostat cannot follow the Bain strain; a Parrinello-Rahman (cell-shape) barostat and free-energy (or heating/cooling hysteresis) runs are needed. That remains open.
- Candidates reported by the worker (UNVERIFIED unless noted): Mueller-Erhart-Albe 2007 Fe-C bond-order (Tersoff-format; no NIST entry found), Lee 2006 Fe-C MEAM (NIST page lists it, MEAM engine not built), Chiesa-Derlet-Dudarev magnetic Fe (not seen).

### Pearlite kinetics against measured TTT points (NBS Circular 495, eutectoid 0.85 wt% C steel)  -- M2
- Measured (public-domain text, Metals Handbook 1948 S-curve): start/finish 900 s / 5 h at 704 C; 5 s / 50 s at 649 C; nose about 566 C: 1 s / 5 s; Ms about 221 C, practically all martensite by about 79 C. Austenite grain size not stated.
- The growth-limited model of ttt.js is, as declared, a lower bound: model start / measured start = 7e-5 (704 C), 8e-4 (649 C), 2e-3 (566 C) at 30 um grains: 3 to 5 orders of magnitude too early.
- Classical boundary nucleation added (src/model/nucleation.js, one lumped parameter C): calibrating C on the 704 C point gives 4e-5 to 1e-4 times the measured start at 649 C and at the nose (it fails the held-out points by 4 orders of magnitude).
  Inverting the measured starts through the same growth law gives the barrier each point REQUIRES: 4.9 eV (704 C), 3.5 eV (649 C), 2.7 eV (566 C), i.e. 58, 44, 37 kT, falling with undercooling with an apparent exponent of 0.3-0.4 (classical theory: 2).
  CONCLUSION: classical nucleation plus the measured growth law does not explain pearlite start times; a different mechanism (or a growth-rate transient, or a detection-threshold effect) is involved. Not resolved.
- Consequence: for the eutectoid steel the kinetics are now ANCHORED to measurements (src/model/tttMeasured.js: log-linear interpolation of the three starts, valid only 566-704 C, Scheil additivity along a cooling path), clearly labelled empirical and single-composition.
  Implied critical cooling rate (no pearlite, linear cooling from 704 C): about 43 K/s. Values of order 100 K/s are commonly quoted for eutectoid steels (recalled; grain-size dependent); the coarse three-point interpolation is a likely cause of the low value. Not validated.
- Not available in this source: bainite start/finish numbers, other carbon contents, alloy effects.
- Bench integration: on the Fe-C bench near 0.85 wt% C (+/-0.1) the measured anchors are applied to the simulated cooling history (additivity on the measured start times; martensite by a Koistinen-Marburger form whose rate constant 0.0211/K is DERIVED from the circular's statement that nearly all austenite is transformed by 79 C, assuming "nearly all" = 95 %).
  Browser run (0.85 wt% C, melted, cooled by radiation): pearlite starts at 663 C, 200 s after leaving 727 C. At other compositions the page states that no measured data exist. The bench's own radiative cooling is slow, so quench outcomes need a faster cooling model (not built).

### Bench heating energy was wrong by 7-56 %; fixed from the JANAF tables (2026-12-28)
- Found while adding metals: the generic bench used a constant solid heat capacity equal to Cp(298 K), but the energy needed to heat a metal to its melting point is larger. Against the NIST-JANAF H(T) - H(298 K) tables the old energy to
  reach 0.95 Tm was too low by about 4 % (Pb), 7 % (Zn), 12-15 % (Cu, Al), 45 % (Mo), 56 % (Mn): the simulated metals reached their melting point too early.
- Fix: src/data/janafSolid.js (solid-phase H(T) tables read from the JANAF pages, including solid-solid transition jumps) now drives the solid enthalpy of every pure metal that has a table; alloys built from pure components use the mean solid Cp over their own solid range;
  Sn has no JANAF table (404) and still uses a constant. tests/eutecticBench.test.mjs checks the implementation against the tables (they are the data source, so this is not independent) and documents the size of the old error.
- Six metals added to the bench with JANAF fusion and heat-capacity data: Mg, Ti, Co, Zr, Ta, W (JANAF melting points differ slightly from the CRC values kept in elements.js, e.g. Ta 3258 vs 3290 K). Liquid Cp is the value at the melting point.
- Still constant: liquid Cp (JANAF value at Tm); Ag, Au, Pt, Pd have no table on that server (404) and are not on the bench.
- Not independently validated: no measured heating curve exists for any bench; the tables are evaluated thermochemical data, not a heating-time measurement.

### CALPHAD thermodynamics for steels: open databases evaluated with pycalphad (2026-12-28)  -- M5, first results
- Tools: pycalphad 0.13 (open source) in a scratch virtualenv; scripts in scripts/calphad/. Databases are NOT stored in this repository (licences): `cfe_broshe.tdb` ships in the pycalphad package (Fe-C, includes graphite);
  the MatCalc open steel database `mc_fe_v2.060.tdb` (Povoden-Karadeniz, TU Wien; ODbL 1.0 / DbCL 1.0; 25 elements) downloaded from matcalc.at, found by a Mistral worker and verified by me. It needed a cleaned working copy
  (scripts/calphad/clean_mcfe.py: MatCalc-specific commands and 4 malformed statements, all for Pd-Mn/B, removed and logged). NIST's solder database (solder.tdb, Kattner) also downloads (Sn-Pb, Cu-Sn, Ag-Cu-Sn ...) and is not yet used.
- Fe-C, metastable Fe-Fe3C (graphite excluded): peritectic 1494.7 C (known 1495), eutectoid 726.5 C at 0.76 wt% C (727), eutectic 1148.2 C at 4.3 wt% C (1147). With graphite (stable system): eutectic 1153.4, eutectoid 738 (the known graphite-system values).
- Liquidus vs the 11 NBS cast irons (corrected to equivalent Fe-C): on the six irons with Si <= 1.7 wt% CALPHAD is within -11 to +10 C (mean |diff| 7.8 C) against 29.7 C for the bench's linearised liquidus; the five irons with 2.1-2.9 wt% Si deviate by +33 to +69 C,
  which reflects the crude Si correction (8 C per wt%, from the same paper) and two samples the authors flag as anomalous, not a verdict on the model (no Fe-C-Si calculation was made).
- Alloy elements, from the same database (no empirical coefficients): shift of the critical temperatures per wt% X depends strongly on carbon. At 0.1 wt% C the upper critical temperature moves by Mn -34, Ni -31, Cr -12, Si +62, Mo +28 K per wt%
  (Andrews' fixed Ae3 coefficients: Mn -30, Ni -15.2, Cr -11, Si +44.7, Mo +31.5); at 0.4 wt% C: Mn -21, Ni -21, Cr -6, Si +35, Mo +13. One Mo A1 value at 0.1 wt% C (-350 K) is an artefact (phase detection), flagged.
- HELD-OUT check against measurement: liquidus depression per wt% of element, CALPHAD at 0.1 wt% C vs the measured coefficients of Roeser & Wensel (1941, Table 5): Mn 5.0 vs 5; Cr 1.8 vs 1.5; Mo 2.5 vs 2; Si 10.6 vs 8; Ni 1.2 vs 4.
  All within 3 K per wt% (the paper's computed-vs-measured scatter is about 5 K); Ni is 70 % low in relative terms.
- Integrated: src/data/steelCalphad.js (computed tables, 5 elements x 8 carbon levels x 4 contents, 27 of 640 cells excluded as artefacts), src/model/steelCalphad.js (bilinear interpolation, additive element effects, null for excluded cells), tests/steelCalphad.test.mjs,
  and a new readout on the Fe-C furnace page ("Ae1 / Ae3 or Acm, CALPHAD") next to the empirical Andrews Ae3. Plain 0.4 wt% C: CALPHAD 787 C vs Andrews 782 C; with 1 wt% Mn: 767 vs 752 C. The two disagree more with alloying, and the CALPHAD values vary with carbon where the Andrews coefficients are fixed.
- Limitations: alloy-element interactions are not computed (effects added); paraequilibrium and kinetics are not included (these are orthoequilibrium temperatures, higher or lower than measured Ac1/Ac3 on heating at finite rates); the Mo Ae1 values and heavily Si-alloyed low-carbon steels (gamma loop) are excluded;
  no measured Ae1/Ae3 data set was available to validate the alloy shifts directly (the liquidus depressions are the measured check).

### Quenching a steel bar: heat conduction plus quenchant (2026-12-28)  -- M2/M5
- src/model/quench.js: infinite cylinder, radial conduction (enthalpy form, explicit scheme with an automatic stable timestep), temperature-dependent surface coefficient per quenchant: still air (computed: radiation, emissivity 0.8, plus 10 W/m2K natural convection), forced air,
  quench oil, still water (bucket), brine. Liquid quenchants use typical boiling-curve shapes (vapour film, nucleate-boiling peak, convection) SCALED so their Grossmann severity falls in the textbook band (recalled, not re-verified): air 0.02, oil 0.32, water 0.95, brine 2.18 per inch.
  A first, unscaled water table had severity 0.51 and a 25 mm bar took 36 s to reach 480 C; it was recalibrated.
- Checks: solver vs the analytic one-term cylinder solution (Bi = 1, Fo = 0.3): 0.7501 vs 0.7521 (0.3 %, converged in nodes and time step); lumped-capacitance limit to 0.01 C; severity ordering brine > water > oil > fan > still air; centre lags the skin; larger bars lag more.
  A thin-bar instability (explicit scheme, NaN) was found by the tests and fixed with an automatic stable step.
- Bench page (Fe-C): quenchant, bar diameter, start temperature, Quench button; chart of skin / mid-radius / centre; time to 300 C; centre cooling rate 700-400 C; near 0.85 wt% C the measured-kinetics outcome for skin and centre (pearlite start or martensite fraction). UI code written by a Haiku worker, reviewed and tested by me.
- Eutectoid steel outcomes with the measured TTT anchors (this model): water 10 and 16 mm fully martensitic; 20 mm skin pearlite with a martensitic core (an inversion explained by the film-boiling regime and flagged on the page); 25 and 40 mm pearlite; oil 10-25 mm pearlite; brine 25 mm martensitic, 40 mm pearlitic core.
  Compared with the roughly 13 mm full-hardening diameter I recall for water-quenched eutectoid steel (not verified), the model is optimistic by 20-60 %. The additivity integral was made independent of the sampling interval after the first browser test showed a sampling artefact.
- Not modelled: latent heat of the austenite decomposition (about 80 kJ/kg, recalled), bar ends, bath heating, agitation, scale. No measured quench curve was available to validate the coefficients directly.
- FIRST MEASURED CHECK of the quench heat-transfer curves (2026-12-28): the standard cooling-curve test (ASTM D6200 / ISO 9950 type; D. S. MacKenzie, Thermal Processing, Jan 2017, Table 3, a free PDF): 12.5 mm Inconel 600 probe, 850 C into oil at 60 C, no agitation,
  measured max rate 94.6 (86.0-103.2) C/s at 596 (571-622) C, 5.9 (4.4-7.4) C/s at 300 C, 6.8 / 10.5 / 45.7 s to 600 / 400 / 200 C. The generic oil curve (set only from the textbook Grossmann severity) gives a SLOW oil: max 31.9 C/s, consistent with the source's classification of slow oils below 60 C/s
  (qualitative, held out). A second oil, `oilFast`, was CALIBRATED to the measured numbers (a fit, flagged as such; Grossmann H 0.77): max 91.6 C/s at 633 C (10 C above the measured range), 5.7 C/s at 300 C, 6.3 / 10.9 / 45.5 s: all other values inside the measured ranges.
  Inconel 600 properties used are recalled datasheet values (approximate). Water and brine curves remain typical shapes scaled to textbook severities: no measured water probe curve has been checked yet (the same source says water probes reach 200-300 C/s or more, as a search summary, UNVERIFIED).
- Worker notes: Mistral workers could not open pages (headless approval denied) and returned search summaries only; the useful leads (a free cooling-curve PDF, open-access MDPI reviews, DiVA theses) were fetched and read by me. Their numbers were treated as unverified until read from the source.

### Measured Ac1/Ac3 of a manganese steel vs the CALPHAD critical temperatures (2026-12-28)
- Source: Morawiec et al., Materials 2020, 13, 5443 (CC BY), steel 0.2 % C, 1.5 % Mn (S 0.009, P 0.045), dilatometry on heating at 4 C/min (near equilibrium): Ac1 = 727 C, Ac3 = 882 C. Cooling table (0.125-220 C/s) also read: at 0.125 C/s Fs 826, Ps 714, Pf 672 C (undeformed).
- Full-equilibrium CALPHAD (additive tables): Ae1 680 C (-47 K), Ae3 795 C (-87 K); Andrews Ae3 774 C (-108 K). The plain Fe-C values at 0.2 wt% C (Ae1 727, Ae3 836) are much closer (Ae1 exact, Ae3 -46 K, consistent with a 4 C/min superheating offset).
  Reading: the measured Ac1 equals the Fe-C eutectoid, i.e. the Mn did not move it (paraequilibrium: the substitutional element does not redistribute on laboratory heating timescales); full-equilibrium alloy shifts are an upper limit on the effect and are labelled as such on the page.
  The two deviations are recorded as `todo` tests (they fail by design) so the limitation stays visible. A paraequilibrium calculation (constrained to fixed substitutional ratios) was not done.

### Thermophysical properties from molecular dynamics, EAM Cu and Al (scripts/thermoProps.mjs, 256 atoms, NPT, 6 ps equilibration + 6 ps averaging per temperature; 2026-12-28)
Reference values for Cp and the heat of fusion are the NIST-JANAF numbers parsed earlier (Cu: Cp(s) at Tm 33.35 J/mol/K, dHfus 13.14 kJ/mol; Al: 32.96 and 10.71); expansion and volume change on melting are RECALLED handbook values (approximate).
| Quantity | Cu (Mishin) model | Cu reference | Al (Mendelev) model | Al reference |
|---|---|---|---|---|
| Cp at the melting point (J/mol/K) | 29.1 (-13 %) | 33.35 (JANAF) | 30.6 (-7 %) | 32.96 (JANAF) |
| Heat of fusion at the model Tm (kJ/mol) | 11.68 (-11 %) | 13.14 (JANAF) | 10.92 (+2 %) | 10.71 (JANAF) |
| Volume change on melting | +5.0 % | about +4.2 % (recalled) | +5.9 % | about +6 % (recalled) |
| Linear expansion 300 K to 0.9 Tm | 1.79 % (mean 19.7e-6 /K) | about 1.9-2.0 % (recalled) | 1.30 % to 842 K (mean 24.0e-6 /K) | about 1.4 % (recalled) |
- Cp is lower than measured because classical MD has no electronic contribution and the quantum freezing-out at low temperature is absent; the heat of fusion for Cu is 11 % low, just outside the +/-10 % target; the Al values are within it.
- Single short runs (statistical noise about 2-3 % on Cp from finite differences of H).
- Worker note: the Zenodo records suggested for open cooling-curve data are unreachable from this environment (403, host not allowed by the network policy); not circumvented.
- Qualitative cross-check of the oil curves with measured values: a review (Metals 2021, 11, 974, CC BY, Table 1; inverse heat-conduction results for probe tests) lists combined heat-transfer coefficients for STILL oil of 2,700-4,250 W/m2K (mineral oil at 30 C: 2,697 for a 28 mm probe, 3,848 for 44 mm; oil at 66 C: 4,246; oil at 130 C: 3,000).
  The calibrated fast oil peaks at 5,400 W/m2K (25-100 % above these) and the generic slow oil at 1,000 W/m2K (well below): same order of magnitude as the measurements, no better; the fast-oil peak is probably inflated by treating a finite 12.5 x 60 mm probe as an infinite cylinder. The review contains no water values.

### Self-diffusion activation energies of seven fcc metals from the EAM potentials (scripts/vacancyAll.mjs; relaxed vacancy at fixed volume; 2026-12-28)
| Metal | E_f (eV) model / recalled | E_m (eV) | Q model (eV) | Q recalled measured | Difference |
|---|---|---|---|---|---|
| Al (Mendelev) | 0.66 / 0.67 | 0.64 | 1.30 | 1.31 | -1 % |
| Cu (Mishin) | 1.27 / 1.28 | 0.69 | 1.96 | 2.04 | -4 % |
| Au (Zhou) | 1.00 / 0.93 | 0.59 | 1.59 | 1.76 | -10 % |
| Ni (Zhou) | 1.70 / 1.7 | 0.87 | 2.58 | 2.9 | -11 % |
| Ag (Zhou) | 1.10 / 1.11 | 0.59 | 1.69 | 1.91 | -11 % |
| Pd (Zhou) | 1.55 / 1.7 | 0.82 | 2.37 | 2.76 | -14 % |
| Pb (Zhou) | 0.59 / 0.5 | 0.30 | 0.89 | 1.1 | -19 % |
- Q = E_f + E_m is largely held out (the potentials were fitted to E_f at most); all within 20 %, five within 11 %. Measured values are recalled handbook-type numbers.
- Use: the grain (Potts) view now takes its activation energy as 0.5 x the model Q (rule of thumb Q_gb about 0.4-0.6 Q_lattice, recalled; a search summary quotes 0.89 eV for nanocrystalline Cu grain growth vs 0.98 here) for these metals and keeps the assumed 0.8 eV elsewhere; the page says which.
  The prefactor and the time scale remain assumed; grain-boundary mobility itself was NOT computed. Searches for measured grain-growth tables returned only summaries (Mistral worker blocked by its spend limit; own search results contained no readable tables).

### Alloy elements as bench inputs (Fe-C furnace page), 2026-12-28
- src/model/alloyDiagram.js: the CALPHAD shifts of Ae1, Ae3/Acm, solidus and liquidus for the chosen Mn, Cr, Ni, Si, Mo contents (src/model/steelCalphad.js; additive; 0.02-1.4 wt% C, up to 3 wt% each) move the melting window of the furnace enthalpy model (furnace.js now carries an optional `shift` in its state), and a monotone temperature map carries the alloyed temperature into the unalloyed Fe-C diagram so the phase panel and the melt fraction agree.
  Applied when the charge is reset (like the carbon slider). Unavailable cases (Mo Ae1 artefact cells, closed gamma loop) and out-of-range cases (cast irons) fall back to no shift with a stated reason on the page.
- Size of the effect (0.4 wt% C): 1 wt% Mn: Ae1 -24, Ae3 -21, solidus -7, liquidus -5 K; 3 wt% Mn + 3 wt% Ni: Ae1 -180, Ae3 -113, solidus -34, liquidus -20 K. V and Cu still act on the Andrews readouts only; no element changes the kinetics (measured kinetics exist only for plain 0.85 wt% C steel) or the heat capacity.
- Tests: tests/alloyDiagram.test.mjs (identity without alloy, enthalpy round trip with shifts, monotone map, consistent melt fraction, fallbacks, state propagation). Not independently validated: the underlying shifts are checked only against measured liquidus depressions and one measured Ac1/Ac3 pair (see above).

### Solders and tin from the NIST solder database (CALPHAD; Kattner), 2026-12-28
- The database (http://www.metallurgy.nist.gov/phase/solder/solder.tdb, last updated 2017; elements Ag Bi Cu Pb Sb Sn) evaluated with pycalphad (scripts/calphad/solder_check.py). Computed solidus / liquidus (C) against RECALLED measured values (datasheet-type; not re-verified here):
| Alloy | Computed | Measured (recalled) | Difference |
|---|---|---|---|
| Sn-37Pb eutectic | 182.3 / 183.2 | 183 | within 1 C |
| Sn-3.5Ag eutectic | 220.3 / 220.9 | 221 | within 1 C |
| Sn-0.7Cu eutectic | 226.9 / 228.0 | 227 | within 1 C |
| Sn-58Bi eutectic | 138.8 / 141.3 | 139 | solidus -0.2, liquidus +2.3 |
| SAC305 (Sn-3Ag-0.5Cu) | 215.9 / 219.9 | 217 / 220 | solidus -1.1, liquidus -0.1 |
| SAC405 (Sn-4Ag-0.5Cu) | 215.9 / 223.5 | 217 / 220 | solidus -1.1, liquidus +3.5 |
| 60Sn-40Pb | 182.3 / 188.4 | 183 / 191 | -0.7 / -2.6 |
| 37Sn-63Pb | 182.3 / 240.8 | 183 / 247 | -0.7 / -6 |
| Sn-5Sb | 240.3 / 243.8 | 232 / 240 | +8 / +4 (my recalled reference is uncertain; the Sn-Sb peritectic is near 246) |
  (An earlier version of the script mislabelled two Sn-Pb cases; the labels were corrected before these numbers were recorded.)
- Pure-element data for Sn, Ag, Bi, Sb: SGTE functions inside the same database give H(T), heat of fusion, Cp(298) and liquid Cp (scripts/calphad/pure_sgte.py). METHOD CHECK against JANAF: Cu heat of fusion 13.27 vs 13.14 kJ/mol (+1 %), Pb 4.775 vs 4.774; Cp(298) 24.45 vs 24.44 and 26.84 vs 26.84; Tm 1357.77 and 600.61 K exact.
  Tin is now fully checked (Tm 505.07 K vs NIST WebBook 505.11 and the SRM 741a plateau 231.928 C; heat of fusion 7.03 kJ/mol; liquid Cp 29.54 J/mol/K, replacing the earlier unchecked 30.3).
- Bench: pure Sn, Ag, Bi, Sb added (H(T) tables from SGTE), and four lead-free solder systems (Sn-Ag, Sn-Cu, Sn-Bi, Sn-Sb, tin-rich side) with liquidus/solidus tables from the database. These are thermodynamic calculations validated at the eutectics above; mixing enthalpy is ignored in the heat values and no measured cooling curve exists.
- Cu-Sn digitisation check: a fresh CALPHAD evaluation (same NIST solder database, scripts/calphad/cusn_check.py) at 2-14 wt% Sn agrees with the digitised bench table to 0.8 C (liquidus) and 0.7 C (solidus) on average (max 2 C): the figure was read correctly; not independent of the assessment it comes from.
- Searched for measured water-quench numbers: the open-access Energies 2024 paper on subcooled-water rod quenching reports results graphically (no usable numbers in the text); the water and brine curves remain unchecked.

### Thermodynamics from CALPHAD now drives the Fe-C heating and cooling curves (2026-12-28)
- Pure-iron heat capacity from the open steel database vs NIST-JANAF Fe-003 (stored in ts/data/janafFe.ts): -0.7 to +4.3 % over 298-1200 K, and at the Curie peak (1000 K) 54.2 vs 54.4 J/mol/K (-0.4 %); the earlier physics model was 2-5 % low and 15 % low at the peak (still recorded as known failures of THAT model).
  Enthalpy H(T) - H(298 K): within 1.0 % of JANAF at 300-900 K (old physics model 3.3-4.2 % low). Heat of fusion of iron 247 kJ/kg (measured 13.8 kJ/mol). Eutectoid transformation heat of a 0.76 wt% C steel 80 kJ/kg (recalled about 80).
- src/data/feCEnthalpy.js (30 compositions x 168 temperatures, equilibrium enthalpy and liquid fraction), src/model/feCTable.js (bilinear lookup, cached-grid inversion at about 66 ns per call), furnace.js default `enthalpyFromT` / `temperatureFromEnthalpy` now use it
  (old physics-model functions kept as `...Physics`); the bench's Fe-C liquid fraction comes from the same table, so melting is distributed per the lever rule instead of a linear window. Alloy shifts act through table maps (alloyDiagram.js). tests/feCTable.test.mjs.
- QUENCH: the equilibrium enthalpy contains the pearlite transformation heat at A1; in a quench austenite is undercooled, so using it created an artificial arrest at 727 C and an impossible skin/core inversion (skin pearlite, core martensite). The quench solver now uses the enthalpy of RETAINED austenite
  (src/data/feCGammaEnthalpy.js, fcc phase only). The heat released later by the transformation is not added back.
- Quench outcomes of eutectoid steel with the measured TTT anchors (this model, retained-austenite enthalpy): water: 6-25 mm fully martensitic (skin and core), 40 mm pearlitic; oil 25 mm pearlitic. Recalled textbook full-hardening diameter for water-quenched eutectoid steel is about 13 mm: the model is too generous (roughly a factor 2 in diameter).
  Likely cause: three measured TTT points (nose 1 s at 566 C) under-resolve the nose, giving a critical cooling rate of 43 K/s from the additivity rule against the 100+ K/s usually quoted; not yet resolved, flagged on the page text.
- Diagnosis of the hardening-depth gap (2026-12-28): additivity integral at the core in water is 0.47 (12 mm) and 0.91 (25 mm); pearlite starts at 1.0, i.e. the model's critical diameter is about 28 mm against a recalled textbook 13 mm. Core crossing times 704/649/566 C: 12 mm 2.6/3.3/4.1 s, 25 mm 6.8/8.0/9.8 s. The integral is dominated by the 649-566 C window, where the only measured anchors are 5 s and 1 s. Candidate causes, none tested: (a) the water surface heat-transfer curve is too strong at 600-700 C (vapour-film stage); (b) the single recalled nose time (1 s) refers to a different grain size/definition; (c) the recalled 13 mm is for a different steel/quench. Needs a measured water-quench cooling curve to separate (a) from (b).
- First measured water-quench check (2026-12-28): Hasan et al., J. Mater. Sci./Cambridge 2011 (phase-trans.msm.cam.ac.uk/2011/transfer_Hasan_2011.pdf; open PDF), Fig. 3b, steel probe (alloy D, 850 C start, 41 l beaker, quenchant temperature not read) gives h(T) of about 1000 (800 C), 3500 (600 C), 4400 (peak, 350-400 C), 3000 W/m2K (200 C); peak cooling rate about 1050 C/s (values read off a plot by eye, +/-15 %).
  Model water curve: 1333 (800), 2000 (600), 3000 (400), 4500 (300), 4571 (200). So the model is LOW by about 40 % at 600 C and peaks later (250 C instead of 350-400 C); it is not too strong, which REJECTS cause (a) above. A stronger real h would make the hardening-depth gap larger, so the gap must lie in the TTT side (b) or in the recalled 13 mm (c). Not yet changed in the model (agitation of the measured quench unknown).
- Measured large-sample check (same paper, Figs 7c, 7d; read by eye, +/-15 %): 52 mm diameter, 20 mm long disc of Fe-0.55C (alloy D) quenched from 850 C into water; thermocouples at centre, mid-radius and 0.5 mm from the surface. Measured: centre reaches about 500 C at ~15 s, 300 C at ~25 s, 100 C at ~50 s; centre peak rate about 50 C/s near 700 C; surface peak about 300 C/s near 600 C.
  Model (infinite cylinder, 52 mm, x = 0.55, water): centre 500 C at 28 s, 300 C at 39 s, 100 C at 72 s; centre max 24 C/s at 572 C; surface max 109 C/s at 775 C. The model is SLOWER than the measurement by about a factor 1.5-2.5 at the centre and about 3 at the surface peak. Part is geometry (the measured disc is only 20 mm long, so end cooling speeds the centre; the model is an infinite cylinder), part is the low model h at 600-700 C found above.
  Consequence: the model's cooling is too SLOW, yet it overestimates hardening depth against the recalled 13 mm: the hardening gap is therefore in the transformation side (TTT nose / additivity), not in the cooling. The paper's own Fig. 8 shows hardness at the centre of this 52 mm 0.55C bar of about 500-700 HV vs 730 at the surface, i.e. NOT fully martensitic at 26 mm radius, which the model (martensitic through 25 mm at 0.85C, and 0.55C has an earlier-nosed TTT) would not predict.

### Grain-boundary mobility from atoms: first attempt, NOT resolved (2026-12-28)
- scripts/gbShear.mjs: Sigma5 (310)[001] bicrystal in Cu (Mishin EAM), 1648 atoms, opposite body forces on the two grains give a shear stress at the boundaries, boundary position tracked from centrosymmetry (threshold 2 A^2), velocity from a linear fit; mobility would be M = v / (beta sigma), beta = 2 tan(theta/2) = 0.667.
- Result, 700 K, 40 ps, boundary position sampled every 2 ps: sigma = 0 GPa (control) +2.2 m/s; 0.5 GPa -3.7 m/s; 1.0 GPa +7.6 m/s. Position noise about +/-1 A; the control drifts as much as the loaded runs and the sign is inconsistent: NO resolvable motion. No mobility is extracted; the assumed prefactor stays. (About 13 s of CPU per 4 ps.)
- Next: higher temperature and stress, much longer runs (more than 1 ns, about 1 hour per boundary here), a larger box for better position statistics, and a Janssen-type orientational driving force rather than shear. Shear-coupled Sigma5 motion is expected to need several hundred MPa near 0.6-0.7 Tm in the literature, but I have no measured or simulated value on hand to compare.
- Longer run (Cu, 900 K, 300 ps, 150 position samples, threshold 2.5 A^2): sigma 0 GPa: fitted v -0.06 m/s, position wanders 24-30 A (+/-3 A); 0.6 GPa: +2.3 m/s, position steps from about 30 to 35 A within 150-180 ps and then stays; 1.2 GPa: +1.4 m/s, steps from 30 to 36 A within 60 ps and then stays (35-36 A for 240 ps).
  A one-off step of about 5 A followed by a plateau is a structural rearrangement (or a stress-induced shift to another boundary structure), not steady coupled migration, and the velocity does not increase from 0.6 to 1.2 GPa. NO mobility is extracted; the assumed prefactor stays. Still unresolved: the position noise (+/-3 A) is larger than any motion that can be seen in 300 ps.
- Random-walk estimate from the zero-stress control (Cu, 900 K, 300 ps; M = D A / (kB T), A = 22.9 x 14.5 A^2): mean-squared boundary displacement grows linearly for lags up to about 60 ps (0.35 A^2 at 4 ps, 2.4 at 30 ps, 4.1 at 60 ps, D about 0.039 A^2/ps = 4e-10 m^2/s) and then SATURATES (2.8 A^2 at 120 ps), i.e. the tracked position is bounded (box and boundary-structure confinement, plus estimator noise). The resulting M is about 1e-7 m^4/(J s), an order-of-magnitude figure from one 300 ps run and one boundary of 330 A^2; no measured Cu Sigma5 mobility is on hand to compare, the saturation violates the free-diffusion assumption, so it is NOT used and NOT claimed (the Potts view keeps its assumed prefactor).

### Hardenability check with an open ASTM A255 formula set (2026-12-28)
- Source: the open "hardenability calculation" page of mxteen.github.io/metallurgical-engineers-handbook (a SECONDARY transcription of ASTM A255 multiplying factors, grain size No. 7; not the standard itself; transcription not checked against the standard).
  DI = f_C f_Mn f_Si ...; C 0.75-0.90: f_C = 0.062 + 0.409 C - 0.135 C^2; f_Mn = 3.3333 Mn + 1 (Mn <= 1.2); f_Si = 0.7 Si + 1.
- AISI 1080 (0.80 C, 0.75 Mn, 0.25 Si): DI = 0.3028 x 3.5 x 1.175 = 1.245 in = 31.6 mm. (0.85 C, 0.45 Mn, 0.2 Si: 0.89 in = 22.6 mm.) DI is the diameter that is HALF martensite at the centre in an ideal quench.
- CONSEQUENCE for the earlier "13 mm vs model 28 mm" gap: the 13 mm was a recalled number of uncertain criterion and is not supported. A real quench in water (Grossmann H about 1) gives a 50 % martensite diameter somewhat below DI; I recall a ratio D50/DI of roughly 0.6-0.85 at H = 1 (not read from a chart), i.e. 19-27 mm for 1080. The model's 28 mm is for a much stricter criterion (1 % pearlite at the centre), so it still overpredicts hardenability, but by perhaps a factor 1.1-1.5 in diameter, not 2. The remaining check needs the Grossmann D/DI chart for H = 1 and a definition-matched model output (50 % martensite).
- Sensitivity of the hardening depth to the part of the TTT below the nose (not changed in the model; the lower-temperature start times used are ASSUMED, loosely recalled, not measured): as built the additivity sum ignores everything between 566 C and Ms (221 C), where the 25 mm bar core spends about 8 s and a 40 mm core much longer. JMAK exponent from the measured 1 %/99 % times at the nose, n = 3.8 (derived), 0.80 wt% C, water, infinite cylinder, centre of the bar:
  as built: pearlite fraction at the centre 1 % at 25-30 mm; with start time rising 1 s (566 C) -> 10 s (400 C) -> 100 s (300 C): 5 % (16 mm), 11 % (20 mm), 21 % (25 mm), 36 % (30 mm); with the gentler 1 -> 30 s at 300 C: 6 %, 13 %, 26 %, 43 %.
  Even then the 50 %-martensite diameter would be about 33-35 mm, against 19-27 mm from DI = 31.6 mm (A255 factors) and the recalled D50/DI of 0.6-0.85, i.e. the model is still too hardenable by about 1.3-1.7 in diameter. The measured water curves (h about 40 % higher at 600 C, centre cooling about 2x faster) point the other way (they would deepen the hardening), so the remaining error sits in the transformation kinetics themselves (nose time 1 s; the 5 s at 649 C): a measured CCT diagram of a 0.8C steel would settle it.

### Tin atomistics with an established code (LAMMPS) and the Ko et al. 2018 MEAM, 2026-12-28
- NOT the repo's JavaScript engine (it has no MEAM); LAMMPS 20250722 (pip, with the mpich wheel) in a scratch environment; potential files from the NIST potentials repository (2018--Ko-W-S-Kim-D-H-Kwon-Y-J-Lee-M--Sn). Scripts: scripts/lammps/sn_structures.py, sn_coexistence.py.
- Structures (0 K, box relaxed): beta-tin a 5.859 / c 3.206 A vs 5.83 / 3.18 (+0.5 / +0.8 %); cohesive energy -3.102 eV vs -3.14 (-1 %); diamond (alpha) a 6.581 vs 6.49 (+1.4 %); alpha lower than beta by 32 meV/atom at 0 K (measured ordering correct, size about 22 meV from the 2.2 kJ/mol transition enthalpy). fcc -3.082 eV, bcc -3.082 eV.
- MELTING FAILS the +/-10 % target: 2016-atom beta-tin / liquid slab, 100-120 ps NPT, liquid fraction from the potential energy relative to the pure-solid and pure-liquid values at the same T: at 340 K the liquid fraction falls slowly (0.72 -> 0.67), at 380 K it fluctuates (0.77 -> 0.65 -> 0.77), at 420 and 440 K the whole box becomes liquid (1.02, 1.03), and at 460-550 K it is liquid at once. Bracket 380-420 K, so Tm about 400 K +/- 20 against the measured 505 K: about -21 % (-17 to -25 %). Small cell, slow growth of the beta-tin crystal, so the lower end of the bracket is less certain than the upper end (melting at 420 K is unambiguous).
  Pure-liquid vs solid: molar volume +4.5-4.8 % on melting (measured about +2.6 %); energy difference 38-41 meV/atom at 460-550 K (measured heat of fusion 7.03 kJ/mol = 73 meV/atom, so the potential's latent heat is about half: PE difference excludes the kinetic/PV terms but the gap is real).
- First attempt of the coexistence run was invalid (region given in lattice units, melt group empty; all atoms frozen): rerun after the fix; the earlier numbers are discarded.
- No Cu-Sn MEAM file was found, so bronze remains thermodynamics-only.
- Second tin potential, Etesami, Baskes, Laradji, Asadi 2018 (Pb-Sn MEAM, NIST entry 2018--Etesami-S-A-Baskes-M-I-Laradji-M-Asadi-E--Pb-Sn; library file needed integer formatting of two fields), same LAMMPS set-up, 2016 atoms, 100 ps:
  Structures: beta-tin a 5.914 / c 3.237 A (+1.4 / +1.8 %), E -3.091 eV; diamond alpha-Sn -3.209 eV, i.e. alpha 118 meV/atom BELOW beta (the measured gap is about 22 meV: alpha too stable).
  Melting: liquid fraction at 460 K 0.59 -> 0.03 (crystal grows), 500 K 0.57 -> 0.23 (grows), 540 K 0.60 -> 0.51 (stationary), 580 K 0.67 -> 1.02 (melts). Tm about 540-560 K against 505 K: +7 to +11 % (borderline; the Ko 2018 potential gave -21 %).
  Volume change on melting +2.3 to +2.5 % (measured about +2.6 %: good). Potential-energy difference 41-44 meV/atom against the measured heat of fusion 73 meV/atom (7.03 kJ/mol): about -40 %, so the latent heat is too small for both potentials.
  This potential covers Pb as well, so Sn-Pb solder atomistics are possible; not run yet. Scripts: scripts/lammps/sn_coexistence_etesami.py.

### Austenite in the only available potential with stable fcc iron (Meyer-Entel 1998), LAMMPS, 2026-12-28
- NOT a transformation result. bcc and fcc crystals of 1024 atoms (8^3 cells), NPT, 60 ps at each temperature, scripts/lammps/fe_meyer_entel_hold.py. Neither crystal transforms into the other in 60 ps at any temperature from 600 to 1800 K (no hcp or fcc appears in the heated bcc crystal; no bcc appears in the cooled fcc crystal): the transformation barrier is not crossed on this time scale (the CNA fractions fall with temperature because thermal disorder blurs the classification at a 3.5 A cutoff, they are not evidence of a structural change).
- The potential energies of the two crystals at the same temperature (read from the two runs at nearby, not identical, temperatures; about +/-0.005 eV/atom): bcc is lower by about 0.005 eV/atom near 1000 K, the two are equal near 1100 K, fcc is lower by about 0.011 eV/atom near 1190 K. A crossing of the ENERGIES near 1100-1200 K is consistent with the measured alpha-gamma transition at 1185 K, but it is an energy, not a free-energy, crossing: vibrational entropy is not included, so this does not establish the transition temperature. A proper estimate needs a free-energy calculation (Frenkel-Ladd or thermodynamic integration, or a coexistence run with an interface), not done.
- Known from the earlier run in the JS engine: this potential does not melt (no melting below 3000 K). So atomistic austenite exists only in the sense that fcc iron is stable in this model at high temperature; carbon in austenite is not covered (the Fe-C Hepburn-Ackland potential is bcc-based).

### Free energies of bcc and fcc iron in the Meyer-Entel potential (Frenkel-Ladd, LAMMPS), 2026-12-28
- Method: H(lam) = (1-lam) U + lam U_E (pair_style hybrid/scaled plus fix spring/self, 12 Gauss-Legendre values of lam, 8 ps equilibration + 24 ps averaging each, Langevin thermostat, volume = NPT mean at the same T); F(0) = F_E - int <U_E - U> dlam; scripts/lammps/frenkel_ladd.py.
  Self-check on fcc Cu (Mishin EAM, 256 atoms): Delta(F/T) between 600 and 800 K from Frenkel-Ladd 1.394e-3 eV/K vs 1.400e-3 from the energies (Gibbs-Helmholtz), ratio 0.996: the free energy changes with T consistently (this tests the T-dependence and the Einstein reference at both T, not the absolute value).
- Result (bcc 1024 atoms, fcc 864 atoms; no magnetism, so G is that of the model, not of iron): G(fcc) - G(bcc) = -9.7 meV/atom at 900 K, -16.9 at 1100 K, -20.9 at 1300 K. So in this model fcc is the stable phase at ALL three temperatures; extrapolating the roughly linear trend (-0.028 meV/K) back to zero gives a crossing near 550 K (not simulated), against the measured alpha-gamma transition at 1185 K: about -55 %. The earlier energy crossing at 1100-1200 K was therefore a coincidence, not a sign of agreement.
  Uncertainty: a few meV/atom in each F (statistics at 24 ps, finite size, the Gibbs-Helmholtz check was at 0.4 % of Delta(F/T), i.e. about 4 meV); the sign at 1100-1300 K is outside that, the crossing temperature is not (+/-200 K). The bcc crystal does not transform to fcc in 60 ps MD although fcc is lower in free energy at 900-1300 K (a barrier).
- Meaning for the simulator: Meyer-Entel is not a quantitative model of the alpha-gamma transition. It gives a stable fcc iron only qualitatively.

### Copper (and so the bronze matrix) in the Ko-Lee-Kim 2021 Ag-Cu-Sn MEAM, LAMMPS, 2026-12-28
- CORRECTION: earlier statements that no Cu-Sn potential exists were wrong; this potential (NIST entry 2021--Ko-W-S-Lee-J-S-Kim-D-H--Ag-Cu-Sn, unary Ag/Cu/Sn, binaries Ag-Cu, Ag-Sn, Cu-Sn, and ternary cross terms) contains a Cu-Sn binary. Bronze simulations (Cu-Sn solid solutions, Cu3Sn, Cu6Sn5, Sn-Ag-Cu solder) are therefore possible; none run yet.
- Pure Cu: a = 3.6141 A (measured 3.615), E = -3.5346 eV (3.54); Ag a = 4.0724 (4.085, -0.3 %), E = -2.850 eV (2.85).
- Cu melting (coexistence, 1000 atoms, 60 ps, liquid fraction from the potential energy between pure-solid and pure-liquid values): 1250 K solid grows (fraction 0.03), 1330 K melts completely (0.78 -> 1.07): Tm about 1290 +/- 40 K against 1358 K, i.e. -5 % (-8 to -2 %): inside the +/-10 % target. Volume change on melting +5.5 to +6.1 % (measured about +5.1 %); latent-heat proxy (potential-energy difference) 118-125 meV/atom = 11.4-12.1 kJ/mol vs measured 13.1 (-8 %).
- First attempt invalid and discarded: liquid prepared at 1200 K (below the melting point; solid and liquid references came out identical) and melt stage at 1500 K; rerun with 2200 K.
- Bronze lattice parameter, same potential (random Cu-Sn solid solution, 500 atoms, 300 K NPT, 8 ps; scripts/lammps/cusn_lattice.py): 0 at% Sn a = 3.634 A (pure Cu measured 3.615 at room temperature: +0.5 % in this short run), 5 at%: 3.721, 10 at%: 3.791. Slope from the pure-Cu run: 0.0175 A/at% (5 %) and 0.0157 A/at% (10 %).
  NOT checked: I have no measured slope on hand. My recollection (low confidence) for alpha bronze is about 0.0075-0.0125 A per at% Sn, which would make the model's slope 25-130 % too large. The literature (an alpha-bronze lattice-parameter study on archaeological materials, Vegard-type linear in tin equivalent; solubility limit 15.8 wt% = 9.2 at% Sn) exists but its coefficients were not retrieved. Also, 10 at% is beyond the solubility limit, so that point is a supersaturated random solution.

### Lead in the Etesami 2018 Pb-Sn MEAM (LAMMPS), 2026-12-28
- Coexistence, 1000 atoms, 60 ps (liquid prepared at 1100 K): 540 K the crystal grows (liquid fraction 0.41 -> 0.01), 580 K it still grows slowly (0.43 -> 0.24), 620 K stationary to slightly melting (0.64 -> 0.69), 660 K melts (0.73 -> 1.03): Tm about 600 +/- 20 K against the measured 600.6 K (0 %, inside the target).
  Volume change on melting +5.1 to +5.9 % (measured about +3.6 %: too large); potential-energy difference 64-68 meV/atom = 6.2-6.5 kJ/mol against the measured heat of fusion 4.77 kJ/mol (+30 to +35 %: too large; the same potential's tin latent heat is 40 % too small).
- So the Etesami potential gets the melting points of Pb (0 %) and Sn (+7 to +11 %) right, which supports using it for Sn-Pb solder microstructure and eutectic simulations; the latent heats and volume changes are not reliable. No Sn-Pb eutectic simulation has been run.

### Hardenability from kinetics (Opus plan items 1 and 2, 2026-12-28)
- Advice from an Opus subagent (plan saved outside the repo; its findings were re-run by me): the hardening-depth gap came mostly from the quench solver's heat flow (pearlitic conductivity used for austenite; transformation heat dropped), not only from the TTT. src/model/hardenability.js now has: Kirkaldy-Venugopalan rate law for ferrite/pearlite/bainite (constants recalled/OCR-read: NOT independently checked), a coupled 1-D cylinder solver (retained-austenite enthalpy, k blended austenite -> pearlite -> martensite, latent heat L = H_gamma - H_eq from the two CALPHAD tables referenced at 1000 C), and the 50 %-martensite criterion; tests/hardenability.test.mjs.
  (A first version had L = 0 because the two tables are each zeroed at 25 C; the offset was found by printing L(T) and corrected, after which L = 64 kJ/kg at 727 C rising to 112 at 600 C for 0.8 C.)
- Ideal-quench diameter (50 % martensite at the centre, surface at the bath at once) against the ASTM A255 factor DI (open secondary transcription; A255 itself is an empirical fit to Jominy data): 1080 27.7 vs 31.6 mm (0.88), 1060 21.6 vs 27.4 (0.79), 1045 19.3 vs 23.5 (0.82), 0.85C-0.45Mn 26.3 vs 22.6 (1.17); known deviations 1020 12.8 vs 8.1 (1.58) and 1541 25.0 vs 41.7 (0.60) (todo tests). Without latent heat and the k blend the 1080 value is 47.8 mm: those two omitted terms were worth a factor 1.7.
- 1080 D50 with the repo's quench curves: water 15.7 mm, brine 20.9, fast oil 9.4, oil 5.4. The recalled 13 mm full-hardening diameter in water (criterion uncertain) is of the same order; my earlier recalled D50/DI ratio of 0.6-0.85 is withdrawn (the model gives 0.50 for water, the Opus review 0.4).
- Not yet done: replace the three-point TTT in the bench quench panel and quenchReport by the KV path integration; alloy-steel retardation factors (Opus table: KV needs a calibrated divisor [(1+0.363Ni)(1+2.16Cr)(1+3Mo)]^2.2 to match A255, which would be calibration, not prediction); refit C and Mn dependence (1020, 1541).
- Bench quench panel (src/benchPage.js) now reports KV phase fractions along the plotted curves (kvPath: ferrite, pearlite, bainite, Koistinen-Marburger martensite with Andrews Ms, retained austenite) for 0.1-1.0 wt% C and the half-martensite diameter for the selected bath, replacing the measured-anchors-only 0.85 wt% C statement. Assumed plain carbon steel (Mn 0.75, Si 0.25, grain size 7: the quench panel has no alloy sliders). Browser-checked on 0.4 wt% C: 10 mm water 28 % martensite at the centre, 25 mm water none, 25 mm oil none; D50 in water 6 mm for 0.4 C (ideal 18, A255 22).
  The measured-anchor module (tttMeasured.js) is kept for the heating/cooling-curve panel and its tests.

### Grain-boundary mobility from atoms: first resolved value (Opus plan item 3), 2026-12-28
- LAMMPS fix orient/eco (synthetic orientational driving force) on a Cu (Mishin EAM) Sigma5 (310)[001] bicrystal, 5040 atoms, 1000 K, NPT, 40 ps, scripts/lammps/gb_mobility_eco.py. Mean order parameter chi goes from 0 to the saturation value -0.76 (one grain consumed). Boundary velocity v = (|d chi/dt| / 0.76) Ly/4 (Ly = 92.6 A, two boundaries) in the linear stretch before saturation; driving pressure P = u0 / (a^3/4).
  u0 = 0: control drift +2.5 m/s (chi wanders +0.02 to +0.07); u0 = 0.025 eV (P = 0.34 GPa): chi slope -0.0206 /ps between 4 and 30 ps -> v about 63 m/s -> M about 184 m/s/GPa; u0 = 0.05 eV (0.65 GPa): slope -0.048 /ps between 4 and 16 ps -> v about 147 m/s -> M about 225 m/s/GPa. So M(1000 K) is about 2.0e-7 m^4/(J s) (+/-25 %), the velocity rising about linearly with force, 25-60 times the control noise; the earlier random-walk estimate (1e-7, discarded) agrees within a factor 2.
  An independent run by the Opus review gave 198 and 207 m/s/GPa at the same temperature (and 220 at 1200 K, i.e. nearly athermal for this boundary). The effective force may be lower than u0 (M up to 20-30 % higher); not corrected.
- Caveats: one special low-energy boundary of pure Cu in a periodic bicrystal; molecular-dynamics mobilities of pure metal are orders of magnitude above measured ones in commercial material (solute and impurity drag). The Potts view still uses its assumed Q = 0.5 Q_vacancy and assumed prefactor; the next step is to calibrate its time scale from this M (and to add a labelled drag term). Not done.
- Time scale for the grain-growth view derived from this mobility (calculation only, code NOT changed): with the Sigma5 energy computed here (0.905 J/m2) the capillary coarsening rate is M gamma = 1.8e-7 m2/s for ideal pure Cu near 1000 K; in a 2D Potts lattice one MCS lasts tau = kP a^2 / (2 pi M gamma), kP being the measured area growth in sites^2 per MCS and a the physical site size: tau = 0.9 us per MCS (kP = 1) for 1 um sites, 88 us for 10 um sites.
  So ideal pure copper would coarsen to millimetre grains in well under a second at 1000 K, 2-4 orders of magnitude faster than commercial copper (measured mobilities of about 1e-11 to 1e-9 m4/(J s) recalled, not retrieved), which is what solute/impurity drag does. Replacing the assumed K0 = 0.5 MCS/s by this value would make the page look unrealistically instantaneous; a drag factor with a default has to be chosen (an assumption, not derived). Left unchanged until that choice is made.
- APPLIED (2026-12-28): the grain-growth view now takes its time scale from the atomistic mobility: MCS per second at 1000 K = DRAG * 2 pi M gamma / (kP a^2), M = 2e-7 m4/(J s), gamma = 0.905 J/m2, kP = 0.73 sites^2/MCS (measured on the 96 x 96 lattice between 200 and 800 MCS), a = 10 um per site, DRAG a slider (default 3e-6, ASSUMED: chosen so a 10 um grain doubles its area in about 10 min at 1000 K, a typical annealing time; range 1e-7 to 1), then Arrhenius with the page's Q. At the default, about 0.05 MCS/s at 1000 K and 0.25 MCS/s at the Cu solidus (the previous assumed K0 was 0.5 MCS/s there). Other metals reuse the copper mobility (not derived for them). src/render/pottsView.js, bench.html (slider), src/benchPage.js (note).
- Same method for three more fcc metals (u0 = 0.025 eV, 40 ps, 5040-5048 atoms, Sigma5 (310) boundary, scripts/lammps/gb_mobility_eco_general.py; mobility from the linear stretch chi between -0.05 and -0.55, chi_sat taken as -0.76 from the Cu run (the final chi plateaus at -0.67 to -0.76, so M has about +/-10 % extra uncertainty), Al zero-force control v = -0.2 m/s):
  | metal (potential) | T (K) | M (m4/(J s)) |
  | Cu (Mishin) | 1000 | 1.9e-7 |
  | Ni (Zhou) | 1280 | 1.5e-7 |
  | Ag (Zhou) | 915 | 2.5e-7 |
  | Al (Mendelev) | 690 | 2.5e-7 |
  Chosen at about 0.74 of the real melting point (the Zhou Ni and Ag models themselves melt 13.5 % and 10 % low, so their homologous temperature in the model is higher, 0.86 and 0.82). All four lie within a factor 1.7: the synthetic-force mobility of a special boundary at a similar homologous temperature is nearly universal at 1.5-2.5e-7 m4/(J s) (ideal pure metal). Treat Cu's 2e-7 as representative; per-metal differences are not resolved. One boundary type (Sigma5) per metal; no general high-angle boundary yet.
- Austenite in the molecule view (2026-12-28): on the Fe-C bench, above the end of the ferrite+austenite field (CALPHAD aEnd) and below the liquid, the atoms start as fcc iron in the Meyer-Entel potential (new registry entry 'Fe-gamma', flagged QUALITATIVE); below it the bcc Mendelev iron as before. So the structure is chosen by the assessed thermodynamics (CALPHAD), the atoms show the lattice and thermal motion; the potential itself does not predict 912 C (its free-energy crossing is near 550 K) and has no carbon. Browser-checked: 0.4 wt% C heated, the note changes from bcc to the Meyer-Entel fcc description at about 1055 C and back to bcc Mendelev iron once the charge starts to melt (Mendelev is used for the liquid-side display).

### Bench verification without measured curves (2026-12-28)
- tests/benchVerification.test.mjs (32 tests, all 29 bench materials): with losses off the enthalpy gain equals the delivered energy to 1e-6 kJ/kg (closure); the liquid fraction is monotone; temperature after 150 s is independent of the time step (1 s vs 0.05 s, to 1e-6 K); pure metals show an arrest at their melting point lasting latent heat x mass / power to within 3 % (iron excluded: its melting is spread over a few kelvin in the CALPHAD table); eutectic alloys (Sn-Pb, Al-Si, Sn-Ag, Sn-Cu) hold the temperature within 3 K while melting from 5 to 95 %.
  THIS IS VERIFICATION, NOT VALIDATION: it shows the bench integrates energy correctly given its material data; the material data are checked separately (JANAF/SGTE enthalpies, SRM 741a tin plateau, CALPHAD eutectics). A time-dependent measured cooling or heating curve of a real charge, with its losses, has not been found.
  (A first version of the step-independence test failed by 0.2 K because accumulating a float time added an extra 0.05 s step: a bug of the test, not of the model; fixed by a fixed step count.)

### Melting of the metals the molecule view does not offer (LAMMPS, Zhou 2004 EAM; scripts/lammps/zhou_coexistence_crystalfraction.py), 2026-12-28
- 960-1000 atom solid-liquid slabs, 60 ps, solid fraction from common-neighbour analysis (crystalline/detect: the crystalline fraction found in the coexistence run at 40-60 ps divided by that of the pure solid at the same T; about 1 means the solid holds, about 0 means it melted). Coarse brackets (four temperatures each); the bracket midpoints:
  Mg (hcp): solid to 640 K, liquid at 700 K: Tm about 670 K vs 923 (-27 %).
  Ti (hcp): solid at 0.78 x, liquid at 0.90 x of 1941 K: Tm about 0.84 x (-16 %, range -22 to -10).
  Co (hcp): solid at 0.90 x, liquid at 1.02 x of 1768 K: Tm about 0.96 x (-4 %, range -10 to +2): the only one inside +/-10 %.
  Zr (hcp): solid at 0.78 x, liquid at 0.90 x of 2128 K: about 0.84 x (-16 %).
  Pt (fcc): partly molten at 0.70 x, liquid at 0.82 x of 2041 K: about 0.74 x (-26 %, range -30 to -18).
  Mo (bcc): crystal holds to 1.30 x, liquid at 1.50 x of 2896 K: about 1.4 x (+40 %, range +30 to +50).
  W (bcc): solid to 1.30 x (0.86), liquid at 1.50 x of 3695 K: about 1.4 x (+40 %, range +30 to +50).
- Conclusion: the Zhou potentials are not suitable for the melting of any of these except Co. These metals (Mg, Ti, Zr, Pt, Mo, W, Zn) therefore remain without a molecule-level model inside +/-10 %; the registry's not-offered list now records why. Void first attempts (discarded): Mg with an energy-based liquid fraction (references unreliable for hcp), Mo and W with a wrong bcc analysis cutoff.
- This only checks melting; the hcp lattice constants (Mg a 3.20, c/a 1.628 at 10 K vs 3.21 and 1.624) are fine. The JS engine cannot show hcp lattices.

### Other published potentials for the missing metals, LAMMPS (NIST repository files), and a correction, 2026-12-29
- Mg, Sun-Mendelev et al. 2006 EAM (Mg.eam.fs): crystal holds at 0.95 x and melts at 1.05 x of 923 K: Tm_model = 1.00 +/- 0.05 x: INSIDE the +/-10 % target (and it was not tuned to this test). Candidate for the molecule view if the engine gains hcp.
- Pt, Foiles-Baskes-Daw 1986 EAM (Pt_u3.eam): solid at 0.68 x, liquid at 0.75 x of 2041 K: about -28 %: not usable (the Zhou Pt was about -26 %).
- Ti, Ackland 1992 (hcp, eam/fs) and Zr, Ackland-Wooding-Bacon 1995: the hcp-only common-neighbour count gives solid to 0.65 x (Ti) and 0.75 x (Zr), gone at 0.75 x and 0.85 x, i.e. about -30 % and -20 %, BUT both metals have a stable bcc (beta) phase above 1155 K (Ti) and 1136 K (Zr), which an hcp-only count cannot distinguish from a liquid: INCONCLUSIVE (same caveat applies to the Zhou Ti/Zr numbers above).
- W (Han et al. 2003) and Mo (Ackland-Thetford 1987; file needs eam/fs with the 'BCC' column, first attempt failed): the crystal survived at every temperature to 1.45 x of the measured melting point; the raw crystalline fraction at the start of the coexistence run (0.7-0.8) shows that the hot half of the slab did NOT melt during preparation, so these runs only show a superheated crystal. CORRECTION: the earlier Zhou Mo/W brackets (+40 %) used the same preparation and are therefore invalid as brackets; they only bound Tm from above (liquid at 1.5 x). The registry's not-offered text is corrected. A proper bracket needs a longer or hotter preparation (or a pre-melted liquid half), not done.
- Scripts: scripts/lammps/coexistence_crystalfraction_general.py. The pure-metal potentials with usable melting points inside +/-10 % are therefore now: Cu, Al, Fe (Mendelev), Ta, Pd/Ag/Pb borderline, Co (Zhou, hcp), Mg (Sun, hcp). Zn, Sn, Ti, Zr, Pt, Mo, W remain without a validated molecule model.
- CORRECTION OF THE CORRECTION (2026-12-29): a debugging run for W (Zhou, hot half at 1.76 x Tm, 6500 K) shows the hot half DID heat to the set temperature (6100-6600 K) and its crystal count falls to 0.26-0.38 while the cold half stays at 0.94-0.96, so the slab preparation was not the problem. The problem is the common-neighbour count itself: at 1.4-1.8 x Tm a bcc crystal is classified as crystal only 25-45 % of the time and a hot liquid still scores 0.3, so 'crystalline fraction / pure-solid fraction' cannot separate solid from liquid for W and Mo above about 1.3 x the measured melting point. The W and Mo bracket results (Zhou, Han, Ackland-Thetford) are therefore INCONCLUSIVE in both directions, not 'superheated crystals' and not '+40 %'. Needed: a better order parameter (for example q6 bond-orientational order or a density-profile / diffusion measure) before any bcc refractory melting claim.
- W and Mo with the energy-based liquid fraction (Zhou potentials, 6x6x12 bcc slab of 864 atoms, 60 ps, temperatures 0.80, 0.95, 1.10, 1.25 x the measured melting point; the pure-liquid references show the liquid at all of them: potential-energy gaps 306-437 meV/atom for W, 254-327 for Mo, volume change 4.2-6.2 %): in EVERY run the coexistence potential energy equals the pure-solid value within +/-0.1 of the solid-liquid gap, from 10 ps on: the slab is crystalline, the molten half recrystallises, even at 1.25 x. So Tm_model >= 1.25 x the measured value for both (+25 % or more); with the earlier (weak) liquid at 1.5 x the range is +25 to +50 %. The common-neighbour count failure above is thus not decisive after all: the conclusion 'Zhou Mo and W overestimate melting by 25 % or more' stands on the energy criterion. No better potential tested (Han W, Ackland-Thetford Mo not run with this criterion).

### hcp in the engine and the molecule view (2026-12-29)
- The JS engine (MorseMD / EamMD) now builds hcp (orthorhombic 4-atom cell a x a sqrt3 x c, c/a per element: Mg 1.624, Co 1.623, Ti 1.587, Zr 1.593 measured room-temperature values); the Zhou header constants for hcp elements are fcc-equivalent and are divided by sqrt2 (Co 3.544 -> 2.506 vs 2.507 measured). tests/hcp.test.mjs: Co (Zhou) E = -4.41 eV/atom (measured 4.39), Mg (Sun-Mendelev 2006, new file src/data/eam/Mg_Sun2006.eam.fs.gz) -1.528 (1.51), zero force in the perfect lattice, 12 neighbours per atom.
- Molecule view and bench: Mg and Co now have molecule views (melting brackets from the LAMMPS coexistence runs: Mg 876-969 K vs 923, -0 %; Co 1590-1803 K vs 1768, -4 %; thermostat mapping used for the display), browser-checked (no errors). Metals without a validated molecule model: Zn, Sn, Ti, Zr, Pt, Mo, W.

### Pt and Zn in MEAM potentials (LAMMPS, NIST), 2026-12-29
- Pt, Lee-Shim-Baskes 2003 MEAM (rc 4.5 A; 1000-atom slab, 60 ps, energy-based liquid fraction): a = 3.917 A (3.92), E = -5.770 eV (cohesive 5.84, -1 %). Coexistence: crystal at 0.85, 0.95 and 1.05 x the measured 2041 K, stationary mixture (liquid fraction 0.37-0.48 for 50 ps) at 1.15 x = 2347 K: Tm_model about 1.15 x (+15 %, range +8 to +15 %): OUTSIDE the target (the Zhou and Foiles Pt were about -26 % and -28 %). Volume change on melting 5.7-8.8 % (measured about 6.6 %?, recalled), latent-heat proxy 263-342 meV/atom (measured 22 kJ/mol = 228 meV).
- Zn, Jang-Kim-Lee 2018 MEAM: the hcp lattice relaxes to a = 2.778 A (measured 2.665, +4 %) and c/a = 1.619 (measured 1.856, -13 %), E = -1.09 eV (measured cohesive 1.35, -19 %; the file's Ec is 1.09): the hcp Zn is not reproduced in this LAMMPS run (the potential may rely on a different reference or an orientation I did not set up); NOT usable, no melting test run.
- No metal gained a validated molecule model from these two. Pt is now +15 % at best (MEAM), -26 to -28 % (EAM).

### UI discoverability fix (2026-12-29)
- The quench model was on the Fe-C bench only (the panel appears when material Fe-C is chosen, at the bottom of the page) and the furnace page had no link to it: a user looking at the steel furnace saw no quench model. Added a 'Quench a steel bar' link to both pages (bench.html#quench), which selects Fe-C and scrolls to the panel on load; corrected a stale 'Morse pair potential' heading over the molecule view. Browser-checked: deep link opens the panel and a quench runs.

## One lab, one bench (2026-12-29)

Change (see docs/ONE_LAB.md):
- `index.html` is now the lab (the same page as `lab.html`). `lab.html`, `bench.html`, `alloys.html` and `solder.html` are redirects to `./index.html`; `bench.html#quench` forwards its hash, so the quench button is reached. Checked in Chromium: each address lands on `index.html` with no console errors.
- The Pages workflow also publishes `lab.html`.
- Deleted (nothing imports them; checked by grep over src, tests, scripts, ts and the HTML): `src/main.js`, `src/benchPage.js`, `src/alloyPage.js`, `src/solderPage.js`, and the render modules `atomsView.js`, `bench.js`, `colonyView.js`, `microView.js`, `phaseDiagram.js`, `systemDiagram.js`, `quenchChart.js`, `martensiteView.js`, `pottsView.js`.
- Kept: `src/render/color.js` (the lab uses it) and `src/render/mdView.js`, which is now unused by the lab and is listed as unused. `src/model/nucleation.js` is imported by nothing; it is kept as a model module and is also listed as unused.
- `npm test` now also runs `tests/equilibrium.test.mjs`, `newton`, `path`, `labCharge` and `labQuench`. Result (final run): 315 tests, 304 passing, 0 failing, 11 known-failure todos (before: 233 passing, 0 failing, 11 todos); about 38 s wall clock including the TypeScript build. An earlier run in the same session gave 312 tests and 301 passing; the difference is not explained yet, and `tests/path.test.mjs` was being edited by another worker.
- Bench scene: the two liquid layers used the same orange and looked alike. They now differ in base colour (the metal colour of the richest element, mixed with the temperature glow), in gloss (the lower, denser layer is duller), in glow, and by a bright seam line at the interface. Checked with 100 g Fe + 100 g Pb heated to 1700 C: two layers, labelled "lead-rich liquid (21%)" and "iron-rich liquid (79%)", no console errors. Until the lab passes each layer's wt% (`w`) to `benchScene.js`, the layers use fixed fallback hues (`src/lab/labPage.js` line 626 builds the liquids without it).

Validation numbers:
- Generated Gibbs energies against pycalphad: 69 of 69 reference points agree within 5 J/mol (`tests/equilibrium.test.mjs`, reference fixture `tests/fixtures/thermo_reference.json`).
- Random mixtures: 40 seeded random compositions (2 to 5 elements, 800 to 1900 K, seed 20260429) all converged, checked with the solver's own convergence flag. This is not an independent check of the answer.
- Miedema estimate against 118 assessed pairs (`scripts/calphad/miedema_check.json`, at 1800 K): mean absolute error 7.2 kJ/mol (5.8 kJ/mol without the 14 pairs that contain carbon, 104 pairs); sign right in 89 % (103 of 116 pairs with a sign to compare). Worst pairs include C-Ti, Cu-Nb, C-Cu, Al-Ni, Ni-Si.

Quench table (from `tests/labQuench.test.mjs`, water, still bath; start from the melt at the listed temperature or from 850 C solid; surface and centre martensite in %):

| Alloy | Start | T0 C | d mm | Products | Surface mart % | Centre mart % |
|---|---|---|---|---|---|---|
| 1045 | melt | 1548 | 10 | ferrite 3, pearlite 3, bainite 6, martensite 85, retained austenite 3 | 85 | 58 |
| 1045 | melt | 1548 | 30 | ferrite 27, pearlite 28, bainite 45 | 0 | 0 |
| 1045 | solid | 850 | 10 | as melt, 10 mm | 85 | 58 |
| 1045 | solid | 850 | 30 | ferrite 27, pearlite 27, bainite 46 | 0 | 0 |
| 1080 | melt | 1523 | 10 | martensite 85, retained austenite 13, pearlite 1, bainite 1 | 85 | 82 |
| 1080 | melt | 1523 | 30 | ferrite 4, pearlite 27, bainite 43, martensite 22, retained austenite 4 | 22 | 0 |
| 1080 | solid | 850 | 10 | as melt, 10 mm | 85 | 82 |
| 1080 | solid | 850 | 30 | ferrite 4, pearlite 26, bainite 42, martensite 24, retained austenite 4 | 24 | 0 |
| 4140 | melt | 1547 | 10 | martensite 96, retained austenite 4 | 96 | 96 |
| 4140 | melt | 1547 | 30 | martensite 96, retained austenite 4 | 96 | 80 |
| 4140 | solid | 850 | 10 | martensite 96, retained austenite 4 | 96 | 96 |
| 4140 | solid | 850 | 30 | martensite 96, retained austenite 4 | 96 | 80 |
| 304 | melt | 1491 | 10 | retained austenite 100 | 0 | 0 |
| 304 | melt | 1491 | 30 | retained austenite 100 | 0 | 0 |
| 304 | solid | 850 | 10 | retained austenite 99, M23C6 1 | 0 | 0 |
| 304 | solid | 850 | 30 | retained austenite 99, M23C6 1 | 0 | 0 |
| 410 | melt | 1554 | 10 | martensite 97, retained austenite 3 | 97 | 97 |
| 410 | melt | 1554 | 30 | martensite 96, retained austenite 4 | 96 | 96 |
| 410 | solid | 850 | 10 | martensite 95, retained austenite 3, M23C6 2 | 95 | 95 |
| 410 | solid | 850 | 30 | martensite 95, retained austenite 3, M23C6 2 | 95 | 95 |

The 1045 and 1080 kinetics (Kirkaldy-Venugopalan) are for Fe-rich austenite and are inside their validity limits (C at most 1.0 wt%, alloy total at most 5 wt%). 304 and 410 are above the 5 wt% limit in the austenite, so their KV products are suppressed and the Andrews and Eichelman-Hull values are used for the martensite start; the test checks that a warning is shown.

Corrections to earlier statements:
1. Grain growth (2026-12-28, "APPLIED" entry above): the default drag factor 3e-6 was said to double a 10 um grain's area in about 10 minutes at 1000 K. That is wrong: at 3e-6 it takes about 30 s. About 10 minutes needs about 1.5e-7. The drag slider lived in `src/render/pottsView.js`, which is now deleted; the lab's microscope does not use a drag factor.
2. Water curve: the water quench curve was described as "our measured" data. It is not ours. It is read by eye from Hasan et al. 2011 (Cambridge, J. Mater. Sci.), Fig. 3b, to about +/-15 %; the 20 C end and the values above 800 C are assumed (`src/model/quench.js`).
3. Cobalt atom view: a view drew 512 of 784 atoms of the cobalt cell. That was wrong, since a view must show the whole cell it claims to show. The text with that count is not in the repository now (it was in the removed page code or in the earlier text), so this entry records the withdrawal. The lab's atoms view shows a lattice with the computed composition and is not a molecular dynamics run.

### Stopping point, one lab (2026-12-29)
- Suite: 306 passing, 0 failing, 11 known-failure todos. Browser walk-through (100 g Fe + 1 g C, melt at 1600 C, 30 g cold Cu, hold 900 C, water quench, reheat 700 C): phase lists sum to 100 %, no console errors.
- Left open: the quenched micrograph is still coarse and noisy (laths barely visible); phase colours and names differ between the list, the microscope legend and the phase chart ("fcc solid solution (second)" in the chart, "copper-rich fcc" in the list); the 390 px layout was not rechecked after the last changes; the first answer for 304 stainless takes about 1.6 s; the atoms view is a drawing of the computed composition, and the earlier molecular dynamics view (src/render/mdView.js) is not connected to the lab.

### Tempering, new microscope, live atoms (2026-12-29)
Supersedes the open points above on the micrograph, phase names and colours, the 390 px check (copper only) and the atoms view.
- Atoms panel: live EAM molecular dynamics in a worker (src/atoms), WebAssembly force loop, about 255 steps/s at 1372 Cu atoms (3.7x the previous engine). Melting, freezing, diffusion and Cu-Pb separation are simulated, with the ordered fraction steered to the bench's solid fraction.
- Drawn or driven, not simulated: carbon dissolving in austenite, the quench shear (box is driven), tempering hops. The carbide crystal structure is not modelled. After full tempering the cell reads c/a about 0.98 where 1 is expected.
- No atom model: Sn, Zn outside Cu-Zn, Mn, Cr, Si, V, Nb, Bi, Sb; Fe with Pb or Ag (the available potential mixes them). Minor amounts are left out and named; otherwise the panel says so.
- Tempering: three reactions with activation energies recalled, not confirmed against the paper. Hardness curve anchored to recalled handbook values for 1045 and 4140; held-out 4340 within 4 % at four of five temperatures (+13 % at 205 C); 1080 reads 27 to 55 % high (outside the 0.3 to 0.6 wt% C range, marked as an estimate).
- Suite: 345 passing, 0 failing, 11 known-failure todos.
