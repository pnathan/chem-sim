// Hardness of a low-alloy iron-base charge (docs/ONE_LAB.md). Pure.
//
// As-quenched martensite, bainite, ferrite-pearlite: Maynier et al. (1978) equations as RECALLED by the author (not verified
// against the paper). Composition in wt%, Vr = cooling rate at 700 C in K/h.
//
// Tempered martensite: NOT a Maynier formula any more (the recalled tempered equation gave nonsense below 400 C). It is a
// Hollomon-Jaffe master curve, ANCHORED to recalled handbook values for 1045 and 4140 (1 h holds). It is not a prediction:
//   HV_tempered = HV_as-quenched x R(P, alloy),   R = r(P) + dr(P, alloy)
//   r(P): ratio for plain carbon steel (1045 anchors), linear between the anchor points below, smoothed monotone:
//     P 7.5 -> 1.00, 9.56 -> 0.80, 11.76 -> 0.72, 13.96 -> 0.60, 16.26 -> 0.425, 18.46 -> 0.315, 20 -> 0.25, held at 0.25 above.
//     (the recalled source table has a flat piece 9.56 to 11.76; 0.80 and 0.72 are the smoothing applied here)
//   dr: alloy resistance to softening, anchored to 4140: a(P) * min(1.5, (Cr + 2.5 Mo + 5 V + 0.3 Mn - 0.23) / 1.45),
//     a(P) = 0 at P 7.5 rising linearly to 0.085 at 9.56 (smoothing: no alloy term at the start of tempering),
//     then 0.038 at 11.76, 0.057 at 13.96, 0.097 at 16.26, 0.109 at 18.46 and held above.
// P = T(K) (20 + log10 t_h) / 1000, accumulated stepwise (see temper.js).
// Validity used for the flag: C 0.3 to 0.6 wt% and alloy total <= 5 wt%; outside it a number is still given for C 0.1 to 1.0.

const L10 = (x) => Math.log10(Math.max(x, 1e-9));
const VR_MIN = 1;                 // K/h: cooling rates below this are not used in the logarithm
const C_MIN = 0.1, C_MAX = 1.0;   // no value outside this carbon range (wt%)
const C_VALID = [0.3, 0.6];       // the range the tempering anchors are for
const ALLOY_LIMIT_WT = 5;

const R_PTS = [[7.5, 1.0], [9.56, 0.80], [11.76, 0.72], [13.96, 0.60], [16.26, 0.425], [18.46, 0.315], [20, 0.25]];
const A_PTS = [[7.5, 0], [9.56, 0.085], [11.76, 0.038], [13.96, 0.057], [16.26, 0.097], [18.46, 0.109]];

function interp(pts, x) {
  if (x <= pts[0][0]) return pts[0][1];
  const n = pts.length;
  if (x >= pts[n - 1][0]) return pts[n - 1][1];
  for (let i = 1; i < n; i++) {
    const [x1, y1] = pts[i - 1], [x2, y2] = pts[i];
    if (x <= x2) return y1 + (y2 - y1) * (x - x1) / (x2 - x1);
  }
  return pts[n - 1][1];
}

// R(P, alloy) of the anchored master curve. W: wt% (MN, SI, CR, NI, MO, V; missing = 0). P = 0 gives R = 1.
export function temperingRatio(P, W = {}) {
  const r = interp(R_PTS, P);
  const a = interp(A_PTS, P);
  const X = (W.CR ?? 0) + 2.5 * (W.MO ?? 0) + 5 * (W.V ?? 0) + 0.3 * (W.MN ?? 0) - 0.23;
  const dr = a * Math.min(1.5, X / 1.45);
  return { r, dr, R: r + dr };
}

export function hvMartensite(w, Vr) {
  const r = Math.max(Vr, VR_MIN);
  return 127 + 949 * w.C + 27 * w.SI + 11 * w.MN + 8 * w.NI + 16 * w.CR + 21 * L10(r);
}

export function hvBainite(w, Vr) {
  const r = Math.max(Vr, VR_MIN);
  return -323 + 185 * w.C + 330 * w.SI + 153 * w.MN + 65 * w.NI + 144 * w.CR + 191 * w.MO
    + (89 + 53 * w.C - 55 * w.SI - 22 * w.MN - 10 * w.NI - 20 * w.CR - 33 * w.MO) * L10(r);
}

export function hvFerritePearlite(w, Vr) {
  const r = Math.max(Vr, VR_MIN);
  return 42 + 223 * w.C + 53 * w.SI + 30 * w.MN + 12.6 * w.NI + 7 * w.CR + 19 * w.MO
    + (10 - 19 * w.SI + 4 * w.NI + 8 * w.CR + 130 * w.V) * L10(r);
}

// Rough tensile strength (MPa) from Vickers hardness: a common rule of thumb, roughly 3.2 HV. Not a fit to data.
export const tensileFromHv = (hv) => (hv == null ? null : 3.2 * hv);

// HV to HRC by a standard table (ASTM E140-style conversion, RECALLED, approximate). Linear between the points.
const HV_HRC = [[240, 20.3], [262, 24], [285, 27], [302, 30], [326, 33], [341, 35], [360, 37], [392, 40], [423, 43],
  [446, 45], [481, 48], [513, 50], [544, 52], [578, 54], [614, 56], [653, 58], [697, 60], [746, 62], [800, 64], [865, 66], [900, 67]];
export function hrcFromHv(hv) {
  if (hv == null || hv < HV_HRC[0][0] || hv > HV_HRC[HV_HRC.length - 1][0]) return null;
  for (let i = 1; i < HV_HRC.length; i++) {
    const [h1, c1] = HV_HRC[i - 1], [h2, c2] = HV_HRC[i];
    if (hv <= h2) return c1 + (c2 - c1) * (hv - h1) / (h2 - h1);
  }
  return null;
}

// Cooling rate through 700 C, K/h, from a time (s) and temperature (K) history: the slope where the history crosses 700 C
// going down. null when the history never crosses it.
export function coolingRateAt700(tS, TK) {
  const X = 973.15;
  if (!tS || !TK) return null;
  for (let i = 1; i < TK.length; i++) {
    if (TK[i - 1] >= X && TK[i] < X && tS[i] > tS[i - 1]) return (3600 * (TK[i - 1] - TK[i])) / (tS[i] - tS[i - 1]);
  }
  return null;
}

// Hardness of a set of products. products: {name, label, frac}; w: wt%; P: Hollomon-Jaffe parameter reached by the
// tempering history (0 for none); vrKph: cooling rate at 700 C (K/h) for the as-quenched formulas.
// Martensite-derived products get HV_as-quenched x R(P, alloy); bainite, retained austenite and the rest get their own
// formulas. Returns { HV, HRC, valid, note }; HV null with a note when it cannot be computed.
export function vickers({ products = [], w = {}, P = 0, vrKph = null } = {}) {
  const W = { C: 0, MN: 0, SI: 0, CR: 0, NI: 0, MO: 0, V: 0, ...w };
  if (!(W.C >= C_MIN && W.C <= C_MAX)) {
    return { HV: null, HRC: null, valid: false, note: `carbon ${(W.C ?? 0).toFixed(2)} wt% is outside ${C_MIN} to ${C_MAX} wt%: no hardness value` };
  }
  if (vrKph == null) return { HV: null, HRC: null, valid: false, note: 'cooling rate through 700 C unknown: no hardness value' };
  const alloyTot = Object.entries(W).filter(([el]) => el !== 'C' && el !== 'FE').reduce((a, [, v]) => a + (v ?? 0), 0);
  const { R } = temperingRatio(P, W);
  let sum = 0, tot = 0;
  const tempered = P > 0;
  for (const p of products) {
    const f = p.frac ?? 0;
    if (f <= 0) continue;
    const l = String(p.label ?? p.name ?? '').toLowerCase();
    // once tempered, the carbides belong to the tempered-martensite anchor (they are not weighted again as ferrite-pearlite)
    if (tempered && (p.name === 'TRANSITION_CARBIDE' || p.name === 'FE3C' || /^(fine carbide|cementite)$/.test(l))) continue;
    let H;
    if (/martens/.test(l)) H = hvMartensite(W, vrKph) * R;
    else if (/bainit/.test(l)) H = hvBainite(W, vrKph);
    else if (/retained/.test(l)) H = hvMartensite(W, vrKph);      // rough
    else H = hvFerritePearlite(W, vrKph);                         // ferrite, pearlite, carbides
    sum += f * H; tot += f;
  }
  if (tot <= 0) return { HV: null, HRC: null, valid: false, note: 'no products to measure' };
  const HV = sum / tot;
  const inRange = W.C >= C_VALID[0] && W.C <= C_VALID[1] && alloyTot <= ALLOY_LIMIT_WT;
  const notes = ['Maynier et al. (1978) equations as recalled; rule of mixtures over the products.'];
  if (P > 0) notes.push('Tempering: a Hollomon-Jaffe master curve anchored to recalled handbook values for 1045 and 4140; not a prediction.');
  if (!inRange) {
    const why = [];
    if (!(W.C >= C_VALID[0] && W.C <= C_VALID[1])) why.push(`carbon ${W.C.toFixed(2)} wt% is outside ${C_VALID[0]} to ${C_VALID[1]} wt%`);
    if (alloyTot > ALLOY_LIMIT_WT) why.push(`alloy total ${alloyTot.toFixed(1)} wt% is above ${ALLOY_LIMIT_WT} wt%`);
    notes.push(`Valid: no (${why.join('; ')}).`);
  }
  return { HV, HRC: hrcFromHv(HV), valid: inRange, note: notes.join(' ') };
}
