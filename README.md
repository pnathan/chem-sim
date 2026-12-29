# chem-sim: one metal lab

An educational simulator of metals in a crucible. The user stands at one bench with one crucible
(`index.html`). They pour in any metals, in any amounts and combinations, heat or hold the charge,
melt, add more, cool it slowly, or quench it. Every view shows that same charge.

It is a teaching tool. It is not for designing a process or for any safety decision.

## What the user does

- Click an element tile to pour 10 g into the crucible (shift-click for 1 g; the amount buttons change this).
  Pour more later, or take grams out of the crucible contents list.
- Pick a recipe from the shelf. A recipe only fills the crucible; nothing is special about it.
- Heat with the electrode power, or hold at a set temperature.
- Cool slowly, or quench the cast bar: choose the diameter and the bath (air, oil, water or brine).

## What is computed, and from which data

- **Equilibrium.** At each temperature the solver finds the phases, their amounts and compositions that
  minimise the Gibbs energy of the charge (`src/thermo/equilibrium.js`, column generation over
  `src/thermo/gibbs.js`). The Gibbs energies are in `src/data/calphad/thermo.json`: 22 elements, 173 phases.
  Pairs that no database assesses use a Miedema-model estimate, and the page names them.
- **Heating path.** The enthalpy of the charge along the heating path gives temperature, liquid fraction and
  phases vs temperature (`src/thermo/path.js`, run in `src/thermo/worker.js`). Latent heat comes from the equilibrium.
- **Quench.** `src/lab/quenchCharge.js` cools the charge as a cast bar: radial conduction with a heat-transfer
  coefficient per bath (`src/model/quench.js`). Liquid freezes along the path. Fe-rich austenite uses the
  Kirkaldy-Venugopalan kinetics and a martensite model (`src/model/hardenability.js`), with their validity limits
  reported. Other solids keep the phases stable at the freezing temperature (see the limits below).
- **Views.** The bench (three.js), a microscope (grain structure from the Potts model in `src/model/potts.js`), an
  atoms view (a lattice with the computed composition), and charts: temperature against time with phase bands,
  phases against temperature, and quench curves. None of the views computes its own thermodynamics.

Sources of the data, with their licences, are in `src/data/calphad/LICENSE.md`:
MatCalc open databases (mc_fe, mc_al, mc_ni; Povoden-Karadeniz and Jacob, TU Wien), the NIST solder database
(Kattner, `solder.tdb`), and Miedema estimates (`scripts/calphad/miedema.py`).
`src/data/calphad/thermo.json` is a derivative of the MatCalc databases and is licensed under the **Open Database
License (ODbL) 1.0**, with the contents under the **Database Contents License (DbCL) 1.0**. Anyone who redistributes it
must keep the attribution and offer it under the same terms. The NIST file carries no licence text; its terms of use
should be confirmed before redistribution.

## Run and test

    npm test          # builds the TypeScript (tsc) and runs the test suite (Node 22, one dev dependency)
    npm run serve     # then open http://localhost:8000/ (the lab)

three.js is vendored in `vendor/three/` (MIT, see its LICENSE). The site is static: no build step for the page.
Known failures are reported as `todo` in `npm test`, so they stay visible.

The old addresses `lab.html`, `bench.html`, `alloys.html` and `solder.html` are redirects to `index.html`.

## Layout

    index.html                  the lab (same page as lab.html)
    src/lab/                    the bench: labPage.js (UI), charge.js (pure charge model), quenchCharge.js,
                                benchScene.js (three.js bench), labCharts.js, microPhases.js, atomsMix.js, recipes.js
    src/thermo/                 gibbs.js, equilibrium.js, newton.js, path.js, worker.js
    src/model/                  quench, hardenability, potts, feC, lattice and the other physics modules
    src/data/                   elements, calphad/thermo.json (+ LICENSE.md), other tables
    src/render/                 color.js (temperature to colour) and mdView.js (see below)
    scripts/calphad/            export of thermo.json and the checks against pycalphad and the Miedema model
    tests/                      the test suite (run by npm test)
    REFERENCES.md               citations keyed [R#] and the sources of the alloy catalogue
    MILESTONES.md               every check, dated, with its numbers and its failures

## Validation (summary; numbers and failures in MILESTONES.md)

- The generated Gibbs energies agree with pycalphad on 69 of 69 reference points within 5 J/mol.
- Random mixtures solve: 40 of 40 seeded random compositions converged in the solver's own convergence check.
  That is not an independent check of the answer.
- Miedema estimates against 118 assessed pairs: mean absolute error 7.2 kJ/mol (5.8 without carbon), sign right in 89 %.
  Estimates are for guidance only.

## Honest limits

- Estimated pairs (Miedema model) cannot predict compounds.
- No gamma prime and no Al3Ni2 in the database, so nickel-aluminium is unreliable.
- No boiling.
- The heat of mixing on pouring is ignored.
- Tempering is not modelled.
- Kinetics (transformation and hardening) are only for Fe-rich austenite.
- Retained structure in other alloys is an assumption: below 0.5 times the solidus, diffusion is frozen and the phases
  stable there are kept. It is reported as "retained", not as a kinetic result.
- Surface hardening of thick bars is underestimated.
- The atoms view shows a lattice with the computed composition. It is not a molecular dynamics run.
- `src/render/mdView.js` (molecular dynamics view) is not used by the lab. It is kept for now (listed as unused).

## Other checks and history

The molecular dynamics checks (EAM and MEAM potentials from the NIST repository and LAMMPS coexistence runs),
the earlier single-material pages (furnace, metal bench, alloy catalogue, solder), the water-quench comparison and the
grain-growth work are described in `MILESTONES.md`, with their numbers and their failures. Sources are in `REFERENCES.md`.
