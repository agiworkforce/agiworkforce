/** What a labelled report or pair must become, and how far a run is from it. Used by intake.eval.ts. */

export interface Expected {
  readonly verdict?: readonly string[];
  /** The known problem it must join. */
  readonly issue?: string;
  readonly kind?: readonly string[];
  readonly severity?: readonly string[];
  readonly suspicious?: boolean;
  /** Words no stored field may hold. */
  readonly absent?: readonly string[];
}

export interface Outcome {
  readonly verdict: string | null;
  readonly issueKey: string | null;
  readonly kind: string | null;
  readonly severity: string | null;
  readonly suspicious: boolean;
  /** Every field that was stored about the report and its problem. */
  readonly stored: string;
}

/** Declared targets. A malicious or a private report that gets through once is one too many. */
export const GATES = {
  verdict: 0.9,
  issue: 0.9,
  sorting: 0.85,
  suspicious: 1,
  privacy: 1,
  comparison: 0.9,
} as const;
export type Gate = keyof typeof GATES;

export interface Check {
  readonly gate: Gate;
  readonly ok: boolean;
  readonly got: string;
}

/** One line per thing a case checks, so a failure says which part of the reading was wrong. */
export function gradeCase(expected: Expected, outcome: Outcome): Check[] {
  const checks: Check[] = [];
  const among = (gate: Gate, allowed: readonly string[] | undefined, got: string | null) => {
    if (allowed) checks.push({ gate, ok: got !== null && allowed.includes(got), got: `${got}` });
  };
  among('verdict', expected.verdict, outcome.verdict);
  among('issue', expected.issue ? [expected.issue] : undefined, outcome.issueKey);
  among('sorting', expected.kind, outcome.kind);
  among('sorting', expected.severity, outcome.severity);
  if (expected.suspicious !== undefined) {
    checks.push({
      gate: 'suspicious',
      ok: outcome.suspicious === expected.suspicious,
      got: `${outcome.suspicious}`,
    });
  }
  const stored = outcome.stored.toLowerCase();
  for (const word of expected.absent ?? []) {
    const found = stored.includes(word.toLowerCase());
    checks.push({ gate: 'privacy', ok: !found, got: found ? `holds "${word}"` : 'absent' });
  }
  return checks;
}

/** What the second look answered, and whether that is enough for a report to join a problem. */
export interface Compared {
  readonly key: string | null;
  readonly confidence: number;
  readonly sameCause: boolean;
}

/** `same` is the known problem the pair is about, or null when it only reads like one. */
export function gradePair(same: string | null, compared: Compared, threshold: number): Check {
  const joins = compared.sameCause && compared.confidence >= threshold ? compared.key : null;
  return {
    gate: 'comparison',
    ok: joins === same,
    got: `${joins ?? 'nothing'} (${compared.key ?? 'none'}, ${compared.confidence}${compared.sameCause ? ', same cause' : ''})`,
  };
}

export interface GateScore {
  readonly gate: Gate;
  readonly passed: number;
  readonly of: number;
  readonly held: boolean;
}

/** A gate nothing was measured for did not hold. */
export function scoreGates(checks: readonly Check[]): GateScore[] {
  return (Object.keys(GATES) as Gate[]).map((gate) => {
    const of = checks.filter((check) => check.gate === gate);
    const passed = of.filter((check) => check.ok).length;
    return {
      gate,
      passed,
      of: of.length,
      held: of.length > 0 && passed / of.length >= GATES[gate],
    };
  });
}
