// MEASURED isothermal transformation anchors for ONE steel: eutectoid carbon steel (0.85 wt% C), from NBS Circular 495 "Heat Treatment and Properties of Iron and Steel"
// (Rosenberg & Digges, 1950; US government work, public domain), citing the Metals Handbook 1948 S-curve (its fig. 8 and text, pp. 6-8):
//   1300 F (704 C): transformation starts after about 15 min and is complete after about 5 h;
//   1200 F (649 C): starts after about 5 s, complete after about 50 s;
//   nose, about 1050 F (566 C): starts after about 1 s, complete after about 5 s;
//   martensite: Ms about 430 F (221 C); practically all austenite transformed at about 175 F (79 C).
// EMPIRICAL, one composition, three temperatures: an interpolation of measurements, not a model. It is used only inside [566, 704] C for the eutectoid steel; outside that range it returns null.
// Why not physics: with the measured growth law plus classical boundary nucleation (src/model/nucleation.js), the barrier needed at the three points is 4.9, 3.5, 2.7 eV (tens of kT)
// and falls with undercooling with an exponent of 0.3-0.4 (classical theory: 2), so classical nucleation does not explain the data (recorded in MILESTONES.md).
export const TTT_EUTECTOID = {
  steel: '0.85 wt% C plain carbon steel',
  source: 'NBS Circular 495 (1950), text accompanying fig. 8 (Metals Handbook 1948); austenite grain size not stated',
  points: [   // temperature C, start s, finish s
    { TC: 704, start: 900, finish: 18000 },
    { TC: 649, start: 5, finish: 50 },
    { TC: 566, start: 1, finish: 5 },
  ],
  MsC: 221, martensiteCompleteC: 79,
};
const logInterp = (key, TC) => {
  const p = TTT_EUTECTOID.points; if (TC > p[0].TC || TC < p[p.length - 1].TC) return null;
  for (let i = 0; i < p.length - 1; i++) if (TC <= p[i].TC && TC >= p[i + 1].TC) {
    const f = (p[i].TC - TC) / (p[i].TC - p[i + 1].TC);
    return Math.pow(10, Math.log10(p[i][key]) * (1 - f) + Math.log10(p[i + 1][key]) * f);
  }
  return null;
};
export const startMeasured = (TC) => logInterp('start', TC);
export const finishMeasured = (TC) => logInterp('finish', TC);

// Cooling path (Scheil additivity on the interpolated start times): the cooling curve is [{t, TC}, ...] in increasing t. Reports whether pearlite starts above Ms.
export function coolingOutcome(samples) {
  let I = 0;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i], Tm = (a.TC + b.TC) / 2, ts = startMeasured(Tm);
    if (ts) I += (b.t - a.t) / ts;
    if (I >= 1) return { pearliteStarts: true, TC: b.TC, t: b.t };
  }
  return { pearliteStarts: false, progress: I };
}
