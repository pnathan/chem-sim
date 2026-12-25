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

## M3. Microscope view tied to physics
- Grain size from a physical model (nucleation and growth), not the illustrative trend.
- Acceptance: a stated, validated relation for at least one measured grain-size dataset.

## M4. Molecule view
- Liquid: hard-sphere configuration (done, qualitative).
- Cementite (Fe3C) orthorhombic cell with its trigonal prisms: not drawn.
- Acceptance: cementite drawn from a cited crystal structure, and the lattice data checked against the source.

## M5. Remaining catalogue alloys on the bench
- Cu-Sn, Al-Si, brass, steels with alloy elements: each needs its own assessed thermodynamics.
- Acceptance: per system, a validated diagram and bench behaviour, or an explicit "catalogue only" label.
