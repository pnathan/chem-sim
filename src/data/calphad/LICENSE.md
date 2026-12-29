# Licence and provenance of `thermo.json`

`thermo.json` is a derivative database. It is not an original work and it is not an official MatCalc release.

## Sources

1. **MatCalc open databases** by Erwin Povoden-Karadeniz, TU Wien (with Aurelie Jacob for the mc_fe update):
   - `mc_fe_v2.062` (steel), created 8.11.2024;
   - `mc_al_v2.037` (aluminium), created 3.10.2023;
   - `mc_ni_v2.036` (nickel), updated 20.08.2024.
   Available from https://www.matcalc.at/index.php/databases/open-databases.
   Each file is licensed under the Open Database License (ODbL) 1.0; the contents are licensed under the
   Database Contents License (DbCL) 1.0.

2. **NIST solder database** `solder.tdb`, compiled by Ursula R. Kattner, NIST, Gaithersburg (last update 04-Aug-2017).
   Available from http://www.metallurgy.nist.gov/phase/solder/solder.tdb.
   The file itself carries no licence text. Its terms of use are those of its distributor, and the maintainer should
   confirm them before redistribution.

3. **Estimated pairs**: regular-solution interaction parameters L0 from the Miedema model, computed by
   `scripts/calphad/miedema.py`. They are not assessed data. They appear in `thermo.json` with `"s": "estimated"`,
   and the pairs themselves are listed as `"estimated"` in `pairs`.

## Licence of this file

Because `thermo.json` is derived from the three MatCalc databases, it is itself licensed under the **Open Database
License (ODbL) 1.0**. The contents of the derivative database are licensed under the **Database Contents License
(DbCL) 1.0**. Anyone who redistributes `thermo.json`, or a database made from it, must keep this attribution and offer
it under the same terms.

The estimated parameters and the NIST data are included under the terms stated above. They do not change the licence
of the MatCalc-derived content.

## What was changed

Produced by `scripts/calphad/export_thermo.py` from the four TDB files. The changes are:

- Only the 22 elements FE C MN CR NI SI MO V W CU AL ZN SN PB AG BI SB TI CO MG ZR NB and VA are kept. Every parameter
  that mentions another species is dropped.
- Each parameter is kept from one database only: the home database of its element pair (or of every pair in its
  element set). Unary parameters come from the element's preferred database.
- Phases with the same name in more than one database are merged where the site ratios agree. Otherwise the non-first
  versions are renamed with a suffix (`_AL`, `_NI`, `_SOLDER`). The aluminium names `SI_DIAMOND_A4`, `CBCC_A12` and
  `CUB_A13` are renamed to the steel names `DIAMOND_A4`, `ALPHA_MN` and `BETA_MN`.
- Order-disorder partitioned phases, precipitate precursors, and phases that need dropped elements are excluded, as are
  phases with no assessed G endmember. They are listed under `excluded`, each with its reason.
- Endmembers the source does not list are added explicitly with `"s": "unassessed"`: G = sum_s a_s G_SER(element_s)
  + 15000 J per mole of atoms in the formula, plus 40000 J per mole of C atoms for (X):(C) endmembers of FCC_A1, BCC_A2
  and HCP_A3. An endmember the source sets to zero keeps that value.
- Where a solid substitutional phase (FCC_A1, BCC_A2, HCP_A3, HCP_ZN, ALPHA_MN, BETA_MN, DIAMOND_A4, BCT_A5, RHOMBO_A7)
  has no interaction for a metal pair, the binary parameters of that pair are copied from the first source phase that
  has them from a database (marked `"s": "copied"`, listed under `copiedPairs`). If none has them, the Miedema L0 for
  FCC_A1 is used.
- Nested function expressions are expanded into piecewise polynomials in T on the basis 1, T, T*LN(T), T**n. Values are
  rounded to 9 significant digits.
- Solution phases LIQUID, FCC_A1, BCC_A2 and HCP_A3 list every kept metal on their substitutional sublattice (LIQUID
  also carries C; the solids carry C on the interstitial sublattice with VA). Where no database gives a unary for an
  element, a fallback G = G(SER) + 5000 J/mol is added and listed under `fallbackUnary`.
- Removed after a driving-force screen against LIQUID at 3500 K (over assessed endmember compositions and 30 random
  compositions per phase), confirmed at 4000 K: C15_LAVES (stable at 5.9 % in steel up to 4000 K; unphysical in the
  source), LAVES_C15, LAVES_C36 and AL3NI2 (stable against liquid at both temperatures, although these phases melt well
  below 3500 K). GRAPHITE was flagged too and is kept: graphite is genuinely stable against liquid carbon at these
  temperatures, and the solver suspends it by default. The removal reasons are in the `excluded` key of thermo.json.
- Malformed TDB statements in the sources (a comma written as a semicolon, a missing `!`, corrupted temperature limits)
  are dropped or repaired and listed in the export log. They are not guessed at.
- Reference-state (SER) functions and the magnetic model data are taken from the source files as written.

The MatCalc and NIST files themselves are not included in this repository.
