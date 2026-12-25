// Typed physical quantities. Units are part of the type, so adding K to °C,
// or wt% to at%, is a compile error. Provenance and validity propagate through
// every operation, so a model output carries the weakest evidence it depends on.

// Units. Each is a distinct literal type; there is no implicit conversion.
export type Unit =
  | 'C' | 'K'                       // temperatures (conversions are explicit below)
  | 'J/mol/K' | 'J/mol' | 'kJ/mol' | 'J/kg' | 'kJ/kg'
  | 'mJ/mol/K^2'
  | 'wt%' | 'at%'
  | 'K/s' | 'pm' | 'm' | 'dimensionless' | 'HV' | 'log10(s)';

// Provenance, ordered from strongest to weakest evidence.
//   measured    : measured directly; a value in a dataset with a stated uncertainty
//   assessed    : from a critical assessment or CALPHAD fit to data (fitted, so not independent of that data)
//   literature  : quoted from memory or a secondary source; not yet checked against the primary
//   calibrated  : tuned to reproduce a quantity this project displays; never validated by that quantity
export type Provenance = 'measured' | 'assessed' | 'literature' | 'calibrated';
const RANK: Record<Provenance, number> = { measured: 0, assessed: 1, literature: 2, calibrated: 3 };

// Validity: ranges over which the value has been tested. Undefined = not restricted.
export interface Validity {
  readonly T?: readonly [number, number];          // kelvin
  readonly x?: readonly [number, number];          // wt% of the stated component
  readonly rate?: readonly [number, number];       // K/s
}

export interface Quantity<U extends Unit = Unit> {
  readonly value: number;
  readonly unit: U;
  readonly sigma: number | null;   // one-standard-deviation uncertainty, same unit
  readonly provenance: Provenance;
  readonly sources: readonly string[];   // registry keys (see ts/data/sources.ts)
  readonly validity: Validity;
}

export function quantity<U extends Unit>(
  value: number, unit: U,
  meta: { provenance: Provenance; sources: readonly string[]; sigma?: number | null; validity?: Validity },
): Quantity<U> {
  if (!Number.isFinite(value)) throw new RangeError(`non-finite quantity value (${unit})`);
  return {
    value, unit,
    sigma: meta.sigma ?? null,
    provenance: meta.provenance,
    sources: [...new Set(meta.sources)],
    validity: meta.validity ?? {},
  };
}

// Derived quantities: provenance is the weakest of the inputs; sources are the union;
// validity is the intersection of the input ranges.
function weakest(ps: readonly Provenance[]): Provenance {
  return ps.reduce((a, b) => (RANK[b] > RANK[a] ? b : a));
}
function intersect(rs: readonly (readonly [number, number] | undefined)[]): readonly [number, number] | undefined {
  const defined = rs.filter((r): r is readonly [number, number] => r !== undefined);
  if (defined.length === 0) return undefined;
  return [Math.max(...defined.map((r) => r[0])), Math.min(...defined.map((r) => r[1]))];
}

export function derive<U extends Unit>(
  value: number, unit: U, inputs: readonly Quantity[],
): Quantity<U> {
  const T = intersect(inputs.map((q) => q.validity.T));
  const x = intersect(inputs.map((q) => q.validity.x));
  const rate = intersect(inputs.map((q) => q.validity.rate));
  const v: Validity = {
    ...(T ? { T } : {}),
    ...(x ? { x } : {}),
    ...(rate ? { rate } : {}),
  };
  return {
    value, unit, sigma: null,
    provenance: weakest(inputs.map((q) => q.provenance)),
    sources: [...new Set(inputs.flatMap((q) => q.sources))],
    validity: v,
  };
}

// Explicit conversions only.
function shiftT(v: Validity, d: number): Validity {
  return v.T ? { ...v, T: [v.T[0] + d, v.T[1] + d] } : { ...v };
}
export function celsiusToKelvin(q: Quantity<'C'>): Quantity<'K'> {
  return { ...q, value: q.value + 273.15, unit: 'K', validity: shiftT(q.validity, 273.15) };
}
export function kelvinToCelsius(q: Quantity<'K'>): Quantity<'C'> {
  return { ...q, value: q.value - 273.15, unit: 'C', validity: shiftT(q.validity, -273.15) };
}

// Status shown to the user. Derived from the quantity's own record and from
// whether a passing held-out test covers the condition.
export type Badge = 'within tested range' | 'extrapolated' | 'known wrong' | 'calibrated only' | 'untested';
export function badge(q: Quantity, cond: { T?: number; x?: number; rate?: number }, opts: { heldOutPassed: boolean; knownWrong?: boolean }): Badge {
  if (opts.knownWrong) return 'known wrong';
  const inside = (r: readonly [number, number] | undefined, v: number | undefined) =>
    r === undefined || v === undefined || (v >= r[0] && v <= r[1]);
  if (!inside(q.validity.T, cond.T) || !inside(q.validity.x, cond.x) || !inside(q.validity.rate, cond.rate)) return 'extrapolated';
  if (q.provenance === 'calibrated') return 'calibrated only';
  if (opts.heldOutPassed) return 'within tested range';
  return 'untested';
}
