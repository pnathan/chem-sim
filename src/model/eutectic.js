// Lever-rule readout for simple eutectic binaries with terminal solid solutions
// (alpha rich in A, beta rich in B). Input: a system from src/data/systems.js
// that has an `eutectic` block. Boundaries are the straight lines given there,
// so this is an approximation of the true curved liquidus and solidus.
//
// Returns { region, phases: [{ name, fraction }] }, fractions sum to 1.

const clamp01 = (v) => Math.min(1, Math.max(0, v));

export function eutecticState(sys, x, T) {
  const e = sys.eutectic;
  if (!e) throw new Error(`${sys.title}: no eutectic model`);
  const { TE, xE, xAlphaMax, xBetaMin, TmA, TmB } = e;
  const nA = e.nameA || 'alpha', nB = e.nameB || 'beta';
  const xMax = sys.xRange[1];

  if (x < 0 || x > xMax) throw new RangeError(`x out of range: ${x}`);

  // Left branch (x <= xE): liquidus from (0,TmA) to (xE,TE); solidus alpha from (0,TmA) to (xAlphaMax,TE).
  if (x <= xE) {
    const TL = TmA - (TmA - TE) * (x / xE);
    if (T >= TL) return one('liquid', 'liquid');
    if (T > TE) {
      const xL = xE * (TmA - T) / (TmA - TE);
      const xS = xAlphaMax * (TmA - T) / (TmA - TE);
      if (x <= xS) return one(nA, nA);
      const fL = clamp01((x - xS) / (xL - xS));
      return two('liquid + ' + nA, 'liquid', fL, nA, 1 - fL);
    }
    // at or below the eutectic
    if (x <= xAlphaMax) return one(nA, nA);
    const fB = clamp01((x - xAlphaMax) / (xBetaMin - xAlphaMax));
    return two(`${nA} + ${nB} (eutectic solid)`, nA, 1 - fB, nB, fB);
  }

  // Right branch (x > xE): liquidus from (xE,TE) to (xMax,TmB); solidus beta from (xBetaMin,TE) to (xMax,TmB).
  const TLr = TE + (TmB - TE) * (x - xE) / (xMax - xE);
  if (T >= TLr) return one('liquid', 'liquid');
  if (T > TE) {
    const xL = xE + (xMax - xE) * (T - TE) / (TmB - TE);
    const xS = xBetaMin + (xMax - xBetaMin) * (T - TE) / (TmB - TE);
    if (x >= xS) return one(nB, nB);
    const fL = clamp01((xS - x) / (xS - xL));
    return two('liquid + ' + nB, 'liquid', fL, nB, 1 - fL);
  }
  if (x >= xBetaMin) return one(nB, nB);
  const fB = clamp01((xBetaMin - x) / (xBetaMin - xAlphaMax));
  return two(`${nA} + ${nB} (eutectic solid)`, nA, fB, nB, 1 - fB);
}

function one(region, name) { return { region, phases: [{ name, fraction: 1 }] }; }
function two(region, n1, f1, n2, f2) {
  return { region, phases: [{ name: n1, fraction: f1 }, { name: n2, fraction: f2 }] };
}
