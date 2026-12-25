// Binary systems for the diagram viewer. Compositions are wt% of component B.
//
// Status of each number:
//   'calc'  : taken from a calculated (CALPHAD) invariant table, NIST [S-NIST-CUSN]
//   'lit'   : checked against a university or handbook source in a web search
//   'approx': a straight-line or schematic boundary; the source gives the endpoints only
// Anything not listed here is not drawn. See REFERENCES.md for source keys.

export const SYSTEMS = {
  SnPb: {
    title: 'Sn-Pb (solder system)',
    A: 'Pb', B: 'Sn', unit: 'wt% Sn', xRange: [0, 100], Trange: [150, 350],
    Tm: { A: 327.5, B: 231.9 },
    // Eutectic model used by the lever-rule readout in src/model/eutectic.js.
    eutectic: { TE: 183, xE: 61.9, xAlphaMax: 19.2, xBetaMin: 97.5, xAlphaTm: 0, xBetaTm: 100,
                TmA: 327.5, TmB: 231.9, status: 'lit' },
    liquidus: { pts: [[0, 327.5], [61.9, 183], [100, 231.9]], status: 'approx' },
    solidus: { pts: [[0, 327.5], [19.2, 183]], status: 'approx' },
    solidusB: { pts: [[97.5, 183], [100, 231.9]], status: 'approx' },
    invariants: [
      { name: 'eutectic', T: 183, reaction: 'L -> alpha + beta', x: [19.2, 61.9, 97.5], status: 'lit', src: ['S-PRINCETON-MAE324', 'S-PRINCETON-MATER37', 'S-BYU-CHE378'] },
    ],
    notes: 'Eutectic composition is 61.9 wt% Sn (38.1 wt% Pb). The BYU notes give the tin-rich solvus as 97.8 wt% Sn; Princeton gives 97.5. Solvus lines are not drawn.',
  },
  AlSi: {
    title: 'Al-Si (casting alloys)',
    A: 'Al', B: 'Si', unit: 'wt% Si', xRange: [0, 30], Trange: [540, 700],
    Tm: { A: 660.3, B: 1414 },
    eutectic: { TE: 577, xE: 12.6, xAlphaMax: 1.65, xBetaMin: 100, xAlphaTm: 0, xBetaTm: 100,
                TmA: 660.3, TmB: 1414, nameA: 'alpha (Al)', nameB: 'Si', status: 'lit' },
    liquidus: { pts: [[0, 660.3], [12.6, 577]], status: 'approx' },
    solidus: { pts: [[0, 660.3], [1.65, 577]], status: 'approx' },
    solidusB: null,
    invariants: [
      { name: 'eutectic', T: 577, reaction: 'L -> alpha + Si', x: [1.65, 12.6, 100], status: 'lit', src: ['S-CAM-ALSI'] },
    ],
    notes: 'Eutectic at 12.6 wt% Si, 577 C, after Murray and McAlister (1984) as reported in the Cambridge abstract. Maximum Si solubility in Al is about 1.65 wt% at 577 C. Liquidus shown as a straight line (approximation). Thermo-Calc recalculation in the same source gives 12.49 wt% Si, 577.07 C.',
  },
  CuSn: {
    title: 'Cu-Sn (bronzes), calculated invariants',
    A: 'Cu', B: 'Sn', unit: 'wt% Sn', xRange: [0, 100], Trange: [150, 850],
    Tm: { A: 1084.6, B: 231.9 },
    eutectic: null,
    liquidus: null, solidus: null, solidusB: null,
    // NIST calculated invariant equilibria, phase compositions in wt% Sn (NIST, 'calc').
    invariants: [
      { name: 'L + (Cu) -> beta', T: 796.0, reaction: 'L + (Cu) -> beta', x: [14.30, 21.09, 26.75], status: 'calc', src: ['S-NIST-CUSN'] },
      { name: 'L + beta -> gamma', T: 756.5, reaction: 'L + beta -> gamma', x: [25.01, 27.22, 33.13], status: 'calc', src: ['S-NIST-CUSN'] },
      { name: 'gamma -> L + Cu3Sn', T: 638.4, reaction: 'gamma -> L + Cu3Sn', x: [38.37, 43.26, 57.95], status: 'calc', src: ['S-NIST-CUSN'] },
      { name: 'L + Cu3Sn -> Cu6Sn5', T: 415.0, reaction: 'L + Cu3Sn -> Cu6Sn5', x: [38.37, 60.93, 86.93], status: 'calc', src: ['S-NIST-CUSN'] },
      { name: 'L -> Cu6Sn5 + (Sn)', T: 226.8, reaction: 'L -> Cu6Sn5 + (Sn)', x: [60.93, 99.11, 99.99], status: 'calc', src: ['S-NIST-CUSN'] },
      { name: 'beta -> (Cu) + gamma', T: 585.9, reaction: 'beta -> (Cu) + gamma', x: [15.44, 23.88, 26.06], status: 'calc', src: ['S-NIST-CUSN'] },
      { name: 'gamma -> (Cu) + Cu41Sn11', T: 518.7, reaction: 'gamma -> (Cu) + Cu41Sn11', x: [14.85, 27.29, 33.44], status: 'calc', src: ['S-NIST-CUSN'] },
      { name: 'gamma + Cu3Sn -> Cu10Sn3', T: 640.1, reaction: 'gamma + Cu3Sn -> Cu10Sn3', x: [34.05, 35.94, 38.37], status: 'calc', src: ['S-NIST-CUSN'] },
      { name: 'gamma + Cu10Sn3 -> Cu41Sn11', T: 590.0, reaction: 'gamma + Cu10Sn3 -> Cu41Sn11', x: [31.44, 33.44, 35.94], status: 'calc', src: ['S-NIST-CUSN'] },
      { name: 'Cu10Sn3 -> Cu41Sn11 + Cu3Sn', T: 582.5, reaction: 'Cu10Sn3 -> Cu41Sn11 + Cu3Sn', x: [33.44, 35.94, 38.37], status: 'calc', src: ['S-NIST-CUSN'] },
      { name: 'Cu41Sn11 -> (Cu) + Cu3Sn', T: 348.1, reaction: 'Cu41Sn11 -> (Cu) + Cu3Sn', x: [9.64, 33.44, 38.37], status: 'calc', src: ['S-NIST-CUSN'] },
      { name: 'gamma -> Cu3Sn (congruent)', T: 677.0, reaction: 'gamma -> Cu3Sn', x: [38.37], status: 'calc', src: ['S-NIST-CUSN'] },
      { name: 'Cu6Sn5 allotropic', T: 187.5, reaction: 'Cu6Sn5 -> Cu6Sn5\'', x: [60.93], status: 'calc', src: ['S-NIST-CUSN'] },
    ],
    notes: 'Calculated invariants only, from the NIST table. Liquidus and solid-solubility curves are not drawn because the NIST page gives invariant points, not curves. The NIST table gives the alpha (Cu) limit as 14.30 wt% Sn at 796 C; some other sources quote 15.8 wt% and 798 C. Treat the figures as the NIST calculated values, not as a single universal diagram.',
  },
  FeC: {
    title: 'Fe-C (metastable, Fe-Fe3C)',
    A: 'Fe', B: 'C', unit: 'wt% C', xRange: [0, 6.67], Trange: [500, 1600],
    Tm: { A: 1538, B: null },
    eutectic: null, liquidus: null, solidus: null, solidusB: null,
    invariants: [
      { name: 'eutectic', T: 1147, reaction: 'L -> gamma + Fe3C', x: [2.14, 4.30, 6.67], status: 'lit', src: ['S-ASM-VOL3'] },
      { name: 'eutectoid', T: 727, reaction: 'gamma -> alpha + Fe3C', x: [0.022, 0.76, 6.67], status: 'lit', src: ['S-ASM-VOL3', 'S-CALLISTER'] },
    ],
    notes: 'Use the furnace bench for the full Fe-C model with lever rule. The Fe-graphite (stable) system is not included. Values are the metastable invariants; the search found 723-727 C and 0.76-0.80 wt% C in different sources.',
  },
};
