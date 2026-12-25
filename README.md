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
| A3 is a straight line | Estimated about 29 C high near 0.3 wt% C. Largest effect on steel: at 0.4 wt% C and 780 C the model gives about 73 % gamma where the curved line gives about 92 % | Disclosed, not fixed |
| Peritectic (about 1495 C, liquid 0.53 wt%, gamma 0.17 wt%) not resolved | Below about 1495 C and under 0.53 wt% C the solid is delta, and the liquid is present; labelled but not resolved | Disclosed |
| Solid heat capacity is a linear fit | Solid enthalpy estimated 12-21 % low over 727-1538 C (Curie peak at 770 C and transformation heats omitted). Estimate from memory | Disclosed, not tuned around |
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

## Next steps, in order

1. Resolve the eutectic arrest and the peritectic in `feC.js` and `furnace.js` so the melt fraction matches the lever rule.
2. Replace the linear solid cp with a tabulated H(T) (JANAF [R3]) including the Curie peak.
3. Expose emissivity and crucible area as controls.
4. Add the ore reduction stage.
