// Alloy-element effects applied to the Fe-C furnace: the CALPHAD shifts of the critical temperatures (src/model/steelCalphad.js) move the melting window of the furnace enthalpy model, and a monotone temperature map
// carries the alloyed temperature into the unalloyed Fe-C phase diagram so the phase panel stays consistent with the melt fraction.
// Anchors (real temperature -> diagram temperature): 25 -> 25; alloyed Ae1 -> 727; alloyed Ae3/Acm -> the diagram's own A3/Acm; alloyed solidus -> diagram solidus; alloyed liquidus -> diagram liquidus; linear in between.
// Valid only inside the CALPHAD tables (0.02-1.4 wt% C, up to 3 wt% of each of Mn, Cr, Ni, Si, Mo); elsewhere no shift is applied and the note says so. Interactions between elements are not computed (effects add).
import { criticalTemperatures } from './steelCalphad.js';
import { solidusT, liquidusT, a3Temperature, T_EUTECTOID, T_EUTECTIC, X_EUTECTOID, X_GAMMA_MAX } from './feC.js';

const NONE = (note = '') => ({ active: false, shift: { dTs: 0, dTL: 0 }, toDiagram: (T) => T, note });
const upperDiagram = (x) => (x <= X_EUTECTOID ? a3Temperature(x) : T_EUTECTOID + ((x - X_EUTECTOID) / (X_GAMMA_MAX - X_EUTECTOID)) * (T_EUTECTIC - T_EUTECTOID));

export function alloyMapping(x, alloy) {
  const a = { Mn: alloy?.Mn || 0, Cr: alloy?.Cr || 0, Ni: alloy?.Ni || 0, Si: alloy?.Si || 0, Mo: alloy?.Mo || 0 };
  if (!(a.Mn > 0 || a.Cr > 0 || a.Ni > 0 || a.Si > 0 || a.Mo > 0)) return NONE();
  const base = criticalTemperatures({ C: x }), al = criticalTemperatures({ C: x, ...a });
  if (!al.inRange) return NONE('Alloy shifts not applied: outside the computed range (0.02-1.4 wt% C, at most 3 wt% of each of Mn, Cr, Ni, Si, Mo).');
  const keys = ['a1', 'aEnd', 'solidus', 'liquidus'];
  if (keys.some((k) => al[k] === null || base[k] === null)) return NONE(`Alloy shifts not applied: not available for this alloy (${al.unavailable.join(', ')}).`);
  const d = Object.fromEntries(keys.map((k) => [k, al[k] - base[k]]));
  const diag = [[25, 25], [T_EUTECTOID + d.a1, T_EUTECTOID], [upperDiagram(x) + d.aEnd, upperDiagram(x)], [solidusT(x) + d.solidus, solidusT(x)], [liquidusT(x) + d.liquidus, liquidusT(x)]];
  const anchors = [diag[0]]; for (const p of diag.slice(1)) if (p[1] - anchors[anchors.length - 1][1] > 0.5) anchors.push(p);   // drop coincident diagram anchors (eutectoid composition)
  for (let i = 1; i < anchors.length; i++) if (!(anchors[i][0] > anchors[i - 1][0])) return NONE('Alloy shifts not applied: the shifted critical temperatures are not in increasing order for this alloy.');
  const last = anchors[anchors.length - 1];
  const toDiagram = (T) => {
    if (T <= anchors[0][0]) return T;
    for (let i = 0; i < anchors.length - 1; i++) if (T <= anchors[i + 1][0]) return anchors[i][1] + ((anchors[i + 1][1] - anchors[i][1]) * (T - anchors[i][0])) / (anchors[i + 1][0] - anchors[i][0]);
    return last[1] + (T - last[0]);
  };
  // Map for the CALPHAD enthalpy table (furnace.js): anchors are the CALPHAD base critical temperatures (Fe-C alone) and the same plus the alloy shifts.
  const tpairs = [[25, 25], [base.a1 + d.a1, base.a1], [base.aEnd + d.aEnd, base.aEnd], [base.solidus + d.solidus, base.solidus], [base.liquidus + d.liquidus, base.liquidus]];
  const tanch = [tpairs[0]]; for (const p of tpairs.slice(1)) if (p[1] - tanch[tanch.length - 1][1] > 0.5 && p[0] > tanch[tanch.length - 1][0]) tanch.push(p);
  const pw = (pts, idx) => (T) => { const k = idx, o = 1 - idx; if (T <= pts[0][k]) return T - pts[0][k] + pts[0][o]; for (let i = 0; i < pts.length - 1; i++) if (T <= pts[i + 1][k]) return pts[i][o] + ((pts[i + 1][o] - pts[i][o]) * (T - pts[i][k])) / (pts[i + 1][k] - pts[i][k]); const l = pts[pts.length - 1]; return l[o] + (T - l[k]); };
  const toTable = pw(tanch, 0), fromTable = pw(tanch, 1);
  return { active: true, shift: { dTs: d.solidus, dTL: d.liquidus, toTable, fromTable }, toDiagram, shifts: d, note: `Alloy shifts applied (CALPHAD): Ae1 ${d.a1 >= 0 ? '+' : ''}${d.a1.toFixed(0)}, Ae3/Acm ${d.aEnd >= 0 ? '+' : ''}${d.aEnd.toFixed(0)}, solidus ${d.solidus >= 0 ? '+' : ''}${d.solidus.toFixed(0)}, liquidus ${d.liquidus >= 0 ? '+' : ''}${d.liquidus.toFixed(0)} K.` };
}
