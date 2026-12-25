// Validation harness. A test binds a model to an observed dataset, with the
// pass band declared before the run. Residuals are signed (model - observed),
// in the unit of the observed quantity. Failures stay in the report.
import type { Quantity, Unit } from './quantity.js';

export type TestKind = 'consistency' | 'numerical' | 'heldout';

export interface Point { readonly x: number; readonly y: number; readonly sigma?: number }

export interface Dataset {
  readonly id: string;
  readonly description: string;
  readonly yUnit: Unit;
  readonly xLabel: string;          // e.g. 'T (K)'
  readonly sources: readonly string[];
  readonly status: 'read' | 'ocr-provisional';   // 'ocr-provisional': digits from a noisy text layer, not checked against print
  readonly points: readonly Point[];
}

// Pass band: |residual| <= abs + rel*|observed|. Declared in the test, before running.
export interface PassBand { readonly abs?: number; readonly rel?: number }

export interface HeldOutTest {
  readonly id: string;
  readonly kind: TestKind;
  readonly description: string;
  readonly model: (x: number) => Quantity;
  readonly dataset: Dataset;
  readonly band: PassBand;
  // Points in the dataset that were used to set the model's constants (for 'heldout', must be empty).
  readonly usedInFit?: readonly number[];
  // True once this dataset has informed a model choice (e.g. a term added after seeing its result).
  // Such a test cannot certify the model; it is reported but never badged 'within tested range'.
  readonly reusedForSelection?: boolean;
}

export interface Residual { readonly x: number; readonly observed: number; readonly predicted: number; readonly residual: number; readonly ok: boolean }

export interface TestReport {
  readonly id: string;
  readonly kind: TestKind;
  readonly n: number;
  readonly residuals: readonly Residual[];
  readonly maxAbs: number;
  readonly meanSigned: number;
  readonly passed: boolean;
  readonly datasetStatus: Dataset['status'];
  readonly validRange: readonly [number, number] | null;   // T range the model reported over the points
  readonly reusedForSelection: boolean;
}

export function runTest(t: HeldOutTest): TestReport {
  if (t.kind === 'heldout' && t.usedInFit && t.usedInFit.length > 0) {
    throw new Error(`${t.id}: held-out test uses fit points; that makes it a consistency check`);
  }
  const residuals: Residual[] = t.dataset.points.map((p, i) => {
    const pred = t.model(p.x).value;
    const r = pred - p.y;
    const tol = (t.band.abs ?? 0) + (t.band.rel ?? 0) * Math.abs(p.y);
    return { x: p.x, observed: p.y, predicted: pred, residual: r, ok: Math.abs(r) <= tol };
  });
  const maxAbs = Math.max(...residuals.map((r) => Math.abs(r.residual)));
  const meanSigned = residuals.reduce((a, r) => a + r.residual, 0) / Math.max(1, residuals.length);
  return {
    id: t.id, kind: t.kind, n: residuals.length, residuals, maxAbs, meanSigned,
    passed: residuals.every((r) => r.ok),
    datasetStatus: t.dataset.status,
    reusedForSelection: !!t.reusedForSelection,
    validRange: residuals.length ? [Math.min(...residuals.map((r) => r.x)), Math.max(...residuals.map((r) => r.x))] : null,
  };
}

// Registry: the app looks up whether a condition has a passing held-out test.
const registry = new Map<string, TestReport>();
export function record(report: TestReport): void { registry.set(report.id, report); }
export function passedHeldOut(modelId: string): boolean {
  const r = registry.get(modelId);
  return !!r && r.kind === 'heldout' && r.passed && !r.reusedForSelection;
}
