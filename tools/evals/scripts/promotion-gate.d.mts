/**
 * The gate reads a measured run defensively, field by field, so these describe
 * what it needs rather than the whole report type: a fixture that supplies a
 * score and a threshold is a valid input to it.
 */
export interface SliceSummaryLike {
  readonly total: number;
  readonly passed: number;
  readonly score: number;
}

export interface SuiteSummaryLike {
  readonly version?: number;
  readonly priority?: string;
  readonly threshold?: number;
  readonly score: number;
  readonly completeness?: number | null;
  readonly cost?: {
    readonly meanUsd?: number | null;
    readonly totalUsd?: number | null;
    readonly meteredCases?: number | null;
  };
  readonly latency?: {
    readonly timedCases?: number;
    readonly p50Ms?: number | null;
    readonly p95Ms?: number | null;
    readonly ttfbP50Ms?: number | null;
  };
  readonly slices?: Readonly<Record<string, Readonly<Record<string, SliceSummaryLike>>>> | null;
}

export interface MeasuredRunLike {
  readonly source?: string;
  readonly promptStamp?: string;
  readonly modelKey?: string | null;
  readonly effort?: string;
  readonly thinking?: string;
  readonly runId?: string | null;
  readonly recordingSource?: string;
  readonly suites?: Readonly<Record<string, SuiteSummaryLike>>;
  readonly unsupportedSuites?: Readonly<Record<string, string>>;
}

export interface GateTolerance {
  readonly scoreDrop: number;
  readonly costIncreaseRatio: number;
  readonly latencyP95IncreaseRatio: number;
  readonly completenessDrop: number;
}

export interface PromptVersionRules {
  readonly decision: string;
  readonly scoreFloor: 'baseline' | 'corpus';
  readonly costPerTurnIncreaseRatio?: number;
  readonly minSliceRows?: number;
  readonly latency?: 'median' | 'p95' | 'sequential';
  readonly selfTest?: boolean;
  readonly sliceRowAllowance?: number;
  readonly sliceNoiseFrom?: 'repeat-spread';
  readonly noDropSuites?: readonly string[];
  readonly suiteNoise?: Readonly<Record<string, number>>;
  readonly noDropFloor?: Readonly<Record<string, number>>;
  readonly sliceNoise?: Readonly<
    Record<string, Readonly<Record<string, Readonly<Record<string, number>>>>>
  >;
}

export interface LatencyArm {
  readonly promptStamp: string;
  readonly requests: number;
  readonly medianMs: number | null;
  readonly medianTtfbMs: number | null;
}

export interface LatencyReport {
  readonly arms?: { readonly baseline?: LatencyArm; readonly candidate?: LatencyArm };
  readonly cached?: { readonly baseline?: LatencyArm; readonly candidate?: LatencyArm };
}

export interface GatePolicy {
  readonly schemaVersion: number;
  readonly tolerance: GateTolerance;
  readonly familyOverrides?: Readonly<Record<string, Partial<GateTolerance>>>;
  readonly promptVersions?: PromptVersionRules;
}

export interface GateFinding {
  readonly suite: string;
  readonly axis: string;
  readonly passed: boolean;
  readonly detail: string;
}

export interface GateVerdict {
  readonly passed: boolean;
  readonly refusals: readonly string[];
  readonly findings: readonly GateFinding[];
}

export interface CompareVerdict extends GateVerdict {
  readonly selfFindings: readonly GateFinding[];
}

export interface BaselineAudit {
  readonly passed: boolean;
  readonly problems: readonly string[];
  readonly unmet: readonly string[];
  readonly releaseUnmet: readonly string[];
  readonly audited: readonly string[];
}

export const MEASUREMENTS_DIR: string;
export const GATE_POLICY_FILE: string;
export function measurementFileName(key: string): string;
export function scoreFloor(
  base: Pick<SuiteSummaryLike, 'score' | 'threshold'>,
  tolerance: Pick<GateTolerance, 'scoreDrop'>,
): number;
export function auditBaselines(options: {
  readonly measurementsDir?: string;
  readonly families?: Readonly<Record<string, unknown>>;
  readonly releaseFamilies?: ReadonlySet<string>;
}): BaselineAudit;
export function autoReleaseFamilyIds(registry: unknown): Set<string>;

export function readGatePolicy(file?: string): GatePolicy;
export function toleranceFor(policy: GatePolicy, familyId: string): GateTolerance;
export function compareToBaseline(
  baseline: MeasuredRunLike,
  candidate: MeasuredRunLike,
  tolerance: GateTolerance,
  rules?: PromptVersionRules | null,
): GateFinding[];
export function promptVersionRules(
  policy: GatePolicy,
  baseline: MeasuredRunLike,
  candidate: MeasuredRunLike,
): PromptVersionRules | null;
export function scoreDropFor(
  base: { readonly priority?: string },
  tolerance: Pick<GateTolerance, 'scoreDrop'>,
): number;
export function compareRuns(options: {
  readonly baseline: MeasuredRunLike;
  readonly candidate: MeasuredRunLike;
  readonly repeat?: MeasuredRunLike;
  readonly policy?: GatePolicy;
  readonly label?: string;
}): CompareVerdict;
export function poolRuns<T extends MeasuredRunLike>(runs: readonly T[]): T;
export function compareLatency(
  report: LatencyReport,
  policy?: GatePolicy,
): {
  readonly passed: boolean;
  readonly findings: readonly GateFinding[];
  readonly notes: readonly GateFinding[];
};
export function sliceSpread(
  baseline: MeasuredRunLike,
  repeat: MeasuredRunLike,
): Record<string, Record<string, Record<string, number>>>;
export function suiteSpread(
  baseline: MeasuredRunLike,
  repeat: MeasuredRunLike,
): Record<string, number>;
export function medianOf(values: readonly (number | undefined | null)[]): number | null;
export function evaluatePromotionGate(options: {
  readonly familyId: string;
  readonly candidateModelKey: string;
  readonly measurementsDir?: string;
  readonly policy?: GatePolicy;
}): GateVerdict;
