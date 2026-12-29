# References

Keys [R#] match the comments in the source. Values are as cited; where a
value is from memory and not yet checked against the handbook, it is marked.

- **[R1]** Haynes, W.M. (ed.), *CRC Handbook of Chemistry and Physics*, 97th ed. CRC Press (2016). Element data: atomic masses, electronegativity (Pauling), melting points, densities.
- **[R2]** Villars, P. & Calvert, L.D., *Pearson's Handbook of Crystallographic Data for Intermetallic Phases*, 2nd ed. ASM (1991). Room-temperature lattice constants and structure types.
- **[R3]** Chase, M.W., *NIST-JANAF Thermochemical Tables*, 4th ed., J. Phys. Chem. Ref. Data Monograph 9 (1998). Heat capacity of iron, latent heat of fusion (13.81 kJ/mol). The solid cp used here is a linear approximation of these data, and is known to be low (see README).
- **[R4]** Gustafson, P., "A thermodynamic evaluation of the Fe-C system", *Scand. J. Metall.* 14 (1985) 259-267. Basis of SGTE-style Fe-C descriptions; cited for context, not transcribed.
- **[R5]** *ASM Handbook, Vol. 3: Alloy Phase Diagrams* (1992). Fe-C invariant points: melting 1538 C; eutectic 1147 C at 4.30 wt% C; eutectoid 727 C at 0.76 wt% C; gamma max 2.14 wt% C; alpha max 0.022 wt% C; peritectic about 1495 C.
- **[R6]** Callister, W.D. & Rethwisch, D.G., *Materials Science and Engineering: An Introduction*, 10th ed. Wiley. Crystal structures (ch. 3-4), lever rule and Fe-Fe3C (ch. 9), cementite 6.67 wt% C.
- **[R7]** Kittel, C., *Introduction to Solid State Physics*, 8th ed. Wiley. Cubic lattices, packing fractions and nearest-neighbour distances.
- **[R8]** Bhadeshia, H.K.D.H. & Honeycombe, R., *Steels: Microstructure and Properties*, 4th ed. Butterworth-Heinemann (2017). Carbon in octahedral interstices of gamma-Fe; interstitial solubility.
- **[R9]** Helland, T., "Approximating RGB of blackbody temperatures" (tannerhelland.com, 2012). Curve fit used for the glow colour. An approximation of Planck emission, not a colorimetric standard.
- **[R10]** Gamma-Fe lattice constant, about 0.365 nm near 900 C. **Source to be confirmed.** Value is from memory and was the working value in `src/render/atomsView.js`, deleted on 2026-12-29 with the old pages; it is approximate.
- **[R11]** Cementite (Fe3C) crystal data: orthorhombic, space group Pnma, a = 5.09, b = 6.74, c = 4.52 A, 12 Fe + 4 C per cell. Pearson's Handbook [R2] is the source to check against. Not drawn in the bench.

## Review notes

- A review of the constants and approximations was done by a separate model instance (Opus). Its quantitative error estimates (for example the A3 line being about 29 C high near 0.3 wt% C, and the solid cp being about 12-21% low) are **from memory of SGTE-type data and have not been checked against the handbooks above**. They are reported in README.md as estimates.

## Sources for the alloy catalogue and diagrams

Keys [S-#] match `src/data/systems.js` and `src/data/alloys.js`. "Read" means the page was opened and its content used; "search" means the URL appeared in search results and its excerpt was used; "pointer" means a general landing page, not checked for the specific value.

- **[S-NIST-CUSN]** NIST, Cu-Sn calculated phase diagram: invariant table. https://www.metallurgy.nist.gov/phase/solder/cusn.html — *Read.* Calculated invariants; the page cites Shim et al., Z. Metallkde. 87 (1996) 205-212 and Boettinger et al. (1993). Cu-rich intermetallics per the page note.
- **[S-NIST-CUPBSN]** NIST, Cu-Pb-Sn related diagrams. https://www.metallurgy.nist.gov/phase/solder/cupbsn.html — *search.*
- **[S-PRINCETON-MAE324]** Princeton MAE 324 lecture notes (Askeland-based). https://www.princeton.edu/~maelabs/mae324/09/09mae_25.htm — *search.* Sn-Pb eutectic and solubility limits.
- **[S-PRINCETON-MATER37]** Princeton, materials handbook table. https://www.princeton.edu/~maelabs/hpt/materials/mater_37.htm — *search.* Sn-Pb: alpha 19.2 wt% Sn, beta 97.5 wt% Sn at 183 C.
- **[S-BYU-CHE378]** BYU ChE 378 lecture notes, Fall 2023. https://www.et.byu.edu/~mjm82/che378/Fall2023/LectureNotes/Lecture_19_notes.pdf — *search.* Lists 97.8 wt% Sn for the beta boundary.
- **[S-CAM-ALSI]** Cambridge, Phase Transformations group, Al-Si casting alloys. https://www.phase-trans.msm.cam.ac.uk/abstracts/M7-8.html — *search.* Eutectic 12.6 wt% Si, 577 C, after Murray and McAlister (1984).
- **[S-DOITPOMS-CUZN]** University of Cambridge DoITPOMS, Cu-Zn phase diagram. https://doitpoms.ac.uk/miclib/phase_diagrams.php?id=12 — *search.* Cu-Zn invariants are NOT encoded here; the search could not confirm the values I tried.
- **[S-DOITPOMS-CUALLOYS]** DoITPOMS, copper alloys microstructure. https://www.doitpoms.ac.uk/tlplib/microstructural_exam/cualloys.php — *search.*
- **[S-GETTY-BRONZE]** Getty Conservation Institute, bronze guidelines atlas, figure 132. https://www.getty.edu/publications/bronze-guidelines/visual-atlas/132/ — *search.* Notes delta phase forms above about 20 wt% Sn.
- **[S-FRACTORY]** Fractory, Iron-Carbon phase diagram explained. https://fractory.com/iron-carbon-phase-diagram/ — *search.*
- **[S-SAE-J403]** SAE J403, chemical compositions of SAE carbon steels. https://saemobilus.sae.org/content/J403_201406 — *search (listing only).* The full table was NOT read; the carbon and manganese ranges marked "memory" must be checked here.
- **[S-ASTM-A240]** ASTM A240, stainless plate, sheet and strip. https://www.astm.org/ — *pointer.* Not read; 304 and 316 ranges are memory.
- **[S-ASTM-A29]** ASTM A29, carbon and alloy steel bars. https://www.astm.org/ — *pointer.* Not read.
- **[S-CDA]** Copper Development Association, copper alloy designations and properties. https://www.copper.org/ — *pointer.* Not read; all copper-alloy compositions marked "memory" must be checked here.
- **[S-ASM-VOL3]** ASM International, Alloy Phase Diagrams (ASM Handbook Vol. 3) and the ASM Alloy Phase Diagram Database. https://www.asminternational.org/ — *pointer.* Not read; the Fe-C invariants used are the standard metastable values.
- **[S-CALLISTER]** = [R6].
- **[S-CRC]** = [R1].
- **Cu-Zn 2024 revision (Lee et al., J. Phase Equilib. Diffus. 45, 2024):** DOI 10.1007/s11669-023-01061-z. *search; not read.* Found in the search, which said it re-determined Cu-Zn between 200 and 800 C. Not used for numbers here.

## Model-validation reference (not yet used by the code)

- **[R12]** Desai, P.D., "Thermodynamic Properties of Iron and Silicon", *J. Phys. Chem. Ref. Data* 15, 967 (1986). DOI 10.1063/1.555761. PDF: https://srd.nist.gov/jpcrdreprint/1.555761.pdf — *read via text extraction of the PDF.* Values stated in the paper's text: alpha-Fe electronic coefficient gamma = 4.942 +/- 0.11 mJ/(mol K^2), Debye temperature 465 +/- 3 K (5-298 K fit); Cp(298.15 K) = 25.084 J/(mol K); S(298.15 K) = 27.085 J/(mol K); alpha to gamma at 1185 K with dH = 923 +/- 10 J/mol (Sale and Normanton); gamma to delta at 1667 K. Uncertainty of Cp is +/- 2 % from 298 to 1000 K, +/- 5 % from 1060 to 1185 K, and up to +/- 10 % near the Curie point. The tabulated Cp(T) rows for alpha-Fe (Table 2) were extracted from a noisy OCR text layer: 300 K 25.131, 400 K 27.427, 500 K 29.639, 600 K 32.008, 800 K 37.924, 900 K 43.157, 1000 K 54.458 (strong Curie peak region). These digits are not yet verified against the printed page, so treat them as provisional. Paper gives Tc = 1043 K (ferromagnetic below), which the model must reproduce through a magnetic term.

## Databases and methods of the one lab (added 2026-12-29)

Status: **read** = the file or page was used in this repository and its values were checked here; **recalled** = the reference is cited from memory, its bibliographic details and values are not checked against the original.

- **[R13]** MatCalc open databases `mc_fe_v2.062` (steel, 8 Nov 2024), `mc_al_v2.037` (aluminium, 3 Oct 2023) and `mc_ni_v2.036` (nickel, 20 Aug 2024), Erwin Povoden-Karadeniz and Aurelie Jacob, TU Wien. Available at https://www.matcalc.at/index.php/databases/open-databases. Licence: ODbL 1.0 (database), DbCL 1.0 (contents). Used to build `src/data/calphad/thermo.json` (`scripts/calphad/export_thermo.py`). **Read** (the TDB files were parsed). Licence and provenance: `src/data/calphad/LICENSE.md`.
- **[R14]** NIST solder thermodynamic database `solder.tdb`, Ursula R. Kattner, NIST, last update 4 Aug 2017. http://www.metallurgy.nist.gov/phase/solder/solder.tdb. The file carries no licence text; terms to be confirmed before redistribution. **Read** (parsed into `thermo.json`, 12 pairs). Also the source of the solder tables in `src/data/solderTables.js`.
- **[R15]** Miedema, A.R., Philips Technical Review 33 (1973) 149; de Boer, F.R., Boom, R., Mattens, W.C.M., Miedema, A.R., Niessen, A.K., *Cohesion in Metals: Transition Metal Alloys* (North-Holland, 1988). The regular-solution estimate of pair interaction parameters used for pairs with no assessed data (`scripts/calphad/miedema.py`, labelled "estimated" in the lab). Estimates only: compared with 118 assessed pairs, mean absolute error 7.2 kJ/mol (MILESTONES.md, 2026-12-29). **Recalled** (the model's equations were written from memory; the check against the 118 pairs was run here).
- **[R16]** Hillert-type equilibrium method (Gibbs energy minimisation with compound energy formalism for the phases). Hillert, M., *Phase Equilibria, Phase Diagrams and Phase Transformations*, 2nd ed., Cambridge University Press (2008); compound energy formalism: Hillert, M., J. Alloys Compd. 320 (2001) 161. The solver in `src/thermo/equilibrium.js` uses column generation over the phases (master problem and pricing as described in `docs/ONE_LAB.md`); the nonlinear solve is in `src/thermo/newton.js`. **Recalled** (book and paper cited from memory); the implementation is checked against pycalphad on 69 reference points (MILESTONES.md).
- **[R17]** Eichelman, G.H. and Hull, F.C., "The effect of composition on the temperature of the beginning of martensite transformation", Trans. ASM 45 (1953) 77-104. Martensite-start formula, used for the martensite start of alloys above the Kirkaldy-Venugopalan validity limit (`src/model/hardenability.js`). **Recalled**.
- **[R18]** Kirkaldy, J.S. and Venugopalan, D., "Prediction of microstructure and hardenability in low alloy steels", in *Phase Transformations in Ferrous Alloys*, eds. Marder and Goldstein, TMS-AIME (1984) 125-148. Transformation kinetics of Fe-rich austenite (ferrite, pearlite, bainite) and the martensite model in `src/model/hardenability.js`, valid for C at most 1.0 wt% and alloy total at most 5 wt%. **Recalled** (the constants in the code are from the paper as remembered; their agreement with the A255 hardenability factors is recorded in MILESTONES.md with its failures for 1020 and 1541).
- **[R19]** Hasan et al., 2011, Cambridge (Phase Transformations group), J. Mater. Sci., open PDF: http://www.phase-trans.msm.cam.ac.uk/2011/transfer_Hasan_2011.pdf. Water quench heat-transfer coefficient h(T) from Fig. 3b of a steel probe (alloy D, 850 C start), read by eye to about +/-15 %, and the large-disc check (Figs 7c, 7d). Used for the water bath in `src/model/quench.js`. The full author list and title are not recorded in this repository. **Read** (figure read by eye, not digitised; the 20 C end and values above 800 C are assumed in the code).
