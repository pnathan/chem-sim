# One lab, one bench

The user stands at ONE bench with ONE crucible. They pour in any metals, in any combination and amount, heat, melt, add more,
cool slowly or quench. Every view (human scale, microscope, atoms, charts) shows that same charge. There are no per-material pages.

`index.html` becomes this lab. `bench.html`, `alloys.html`, `solder.html` become redirects to it. The old catalogue becomes a
"recipes" shelf: a recipe only fills the crucible.

## Data flow (single source of truth)

    pour / heat / cool / quench  ->  Charge (grams per element, enthalpy, history)
                                         |
                             thermo worker: phases vs T for this composition
                                         |
            macro view . microscope . atoms . charts . plain-language log   (read-only consumers)

No view may compute its own thermodynamics, and nothing may branch on "material name". Steel is not a mode: steel kinetics apply
when the solver says the solid is austenite (FCC_A1, mostly Fe).

## Modules and contracts

Elements use upper-case symbols (`FE`, `CU`). Temperatures in K inside models, C only in the UI. Energies J, amounts mol of atoms.

### 1. `src/data/calphad/thermo.json` (written by `scripts/calphad/export_thermo.py`)

    { "sources": [{ "id", "title", "url", "license" }],
      "elements": { "FE": { "mass": 55.845 }, ... },
      "basis": ["1","T","TLNT","T^2","T^3","T^-1","T^7","T^-9", ...],
      "values": [ [ [Tmax, [[basisIndex, coef], ...]], ... ], ... ],       // piecewise in T, ascending Tmax
      "phases": { "FCC_A1": { "label": "fcc solid solution", "sites": [1,1], "cons": [["CR","FE",...],["C","VA"]],
                    "mag": { "p": 0.28, "afm": -3 } | null,
                    "params": [ { "k": "G"|"TC"|"BM", "c": [["FE"],["VA"]], "o": 0, "v": valueIndex, "s": "mc_fe" } ] } },
      "pairs": { "CU-ZN": "mc_al", "FE-PB": "estimated", ... } }

`c` lists the constituents of each sublattice; two names on one sublattice = a Redlich-Kister interaction of order `o`,
three = a ternary interaction. Order of names is as in the TDB (it fixes the sign of odd orders).

### 2. `src/thermo/gibbs.js`

    makePhase(db, name, elements) -> { name, nEl, ny, N(y) -> atoms of each element per formula unit, natoms(y),
                                       at(T) -> { G(y), dG(y, out) } }           // J per formula unit
Compound energy formalism: surface of reference + RT sum a_s sum y ln y + excess + Inden magnetic term.
Ternary L of orders 0,1,2 use v_i = y_i + (1 - y_i - y_j - y_k)/3.

### 3. `src/thermo/equilibrium.js`

    createSolver(db) -> { equilibrate({ T, n: {FE: mol,...}, suspend: ['GRAPHITE'], warm }) }
    -> { T, G, H, mu: {FE: J/mol}, phases: [{ name, label, moles, frac, x: {FE: 0.9,...}, w: {...}, y }], warm, ok, gap }
`moles` is moles of atoms, `frac` the mole fraction of the charge. The same phase may appear more than once with different x
(two immiscible liquids; fcc iron plus fcc TiC).
Method: column generation. Keep a pool of candidate columns (phase, y). Master LP: min sum(l_k G_k) s.t. sum(l_k N_ik) = n_i, l >= 0.
Its duals are the chemical potentials. Pricing: for each phase minimise (G(y) - sum mu_i N_i(y)) / natoms(y) from several starts.
Add improving columns, repeat until the best driving force > -0.05 J/mol. Then merge columns of one phase that are the same composition.

### 4. `src/thermo/path.js` + `src/thermo/worker.js`

    computePath(solver, n, { T0: 298.15, T1, dT: 10 }) -> { T: [...], H: [...], phases: [[{name,label,frac,x,w}]...], liquidus, solidus }
H strictly increasing in T (J for the whole charge). Phase changes are bracketed to 1 K by bisection.
Worker messages: `{id, n, T1}` -> `{id, path}`. The UI keeps running on the previous path until the new one arrives.

### 5. `src/lab/charge.js` (pure, no DOM)

    createCharge() -> { grams, H, t, log, pour(el, grams, {TK, liquid}), setPath(path), step(dt, {powerW}), T(), state(), quench(spec), reset() }
Enthalpy is conserved: a pour adds its own enthalpy at its own temperature, so cold metal chills a melt.
`state()` -> `{ T, liquidFrac, phases, composition: {wt, at}, frozen: null | quenchResult }`.

### 6. `src/lab/quenchCharge.js`

Quenches THIS charge as a cast bar of chosen diameter in the chosen bath. Radial conduction; h(T) from `src/model/quench.js`.
Starting phases come from the path at the start temperature. Then, per radius:
- liquid freezes along the path (segregation ignored, stated);
- if the solid is Fe-rich fcc (austenite): Kirkaldy-Venugopalan kinetics + martensite (`src/model/hardenability.js`), with its validity
  limits (C <= 1.0 wt%, alloy total <= 5 wt%) reported, not hidden;
- any other solid: diffusion is frozen below 0.5 x solidus, so the phases stable there are retained (supersaturated solution).
  Reported as "retained", an assumption, not a kinetic result.

### 7. UI: `index.html` + `src/lab/labPage.js`

Left: element shelf (periodic-table tiles; click pours 10 g, shift-click 1 g), recipes, crucible contents with editable grams.
Centre: the bench, with heat, cool, quench controls beside it. Right: what it is now (phases with fractions and compositions, T, log).
Below: microscope, atoms, T-time curve with phase bands, phases-vs-T chart for this charge, quench result.
Always visible: which element pairs in the crucible are assessed and which are estimated.

## Honesty rules
- Estimated pairs (Miedema model) are named on the page whenever both elements are in the crucible.
- Never print a number without the model that produced it being one click away.
- Do not tune anything to make a test pass; report the miss.
