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
- **[R10]** Gamma-Fe lattice constant, about 0.365 nm near 900 C. **Source to be confirmed.** Value is from memory and is the working value in `atomsView.js`; it is approximate.
- **[R11]** Cementite (Fe3C) crystal data: orthorhombic, space group Pnma, a = 5.09, b = 6.74, c = 4.52 A, 12 Fe + 4 C per cell. Pearson's Handbook [R2] is the source to check against. Not drawn in the bench.

## Review notes

- A review of the constants and approximations was done by a separate model instance (Opus). Its quantitative error estimates (for example the A3 line being about 29 C high near 0.3 wt% C, and the solid cp being about 12-21% low) are **from memory of SGTE-type data and have not been checked against the handbooks above**. They are reported in README.md as estimates.
