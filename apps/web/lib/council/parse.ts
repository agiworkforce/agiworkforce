import { z } from 'zod';

/**
 * Reads what an agent wrote. Models return JSON with stray text around it, a
 * missing field or one entry of the wrong shape, so every reader keeps what is
 * usable and reports null only when there is nothing to use.
 */

const REPORT_FENCE = '```council';

/**
 * Text that can be stored. PostgreSQL refuses a NUL and half of a character that
 * a cut went through, and one of either would lose a whole paid answer.
 */
export function storable(value: string): string {
  return value.replaceAll('\u0000', '').toWellFormed();
}

const line = (max: number) =>
  z
    .string()
    .transform((value) => storable(value.replace(/\s+/gu, ' ').trim().slice(0, max)))
    .pipe(z.string().min(1));

const text = (max: number) =>
  z
    .string()
    .transform((value) => storable(value.trim().slice(0, max)))
    .pipe(z.string().min(1));

/** Keeps the entries that fit the schema, up to a limit. */
function listOf<T extends z.ZodType>(schema: T, max: number): z.ZodType<z.output<T>[]> {
  return z
    .array(z.unknown())
    .catch([])
    .transform((entries) => {
      const kept: z.output<T>[] = [];
      for (const entry of entries) {
        const parsed = schema.safeParse(entry);
        if (parsed.success) kept.push(parsed.data);
        if (kept.length >= max) break;
      }
      return kept;
    }) as unknown as z.ZodType<z.output<T>[]>;
}

const flag = z.boolean().catch(false);

const MOST_OPENINGS = 12;
const MOST_CLOSINGS = 24;

function objectFrom(source: string, start: number): Record<string, unknown> | null {
  let end = source.lastIndexOf('}');
  for (let tries = 0; end > start && tries < MOST_CLOSINGS; tries += 1) {
    try {
      const value: unknown = JSON.parse(source.slice(start, end + 1));
      return value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : null;
    } catch {
      // A reply can carry text with a brace after the object; try the brace before it.
      end = source.lastIndexOf('}', end - 1);
    }
  }
  return null;
}

/**
 * The JSON object in a model's reply that has one of the wanted fields, or null.
 * Text before it may hold braces too, and a reply that was cut holds whole
 * objects inside the broken one, which are not the reply.
 */
export function readJsonObject(
  source: string,
  wanted?: readonly string[],
): Record<string, unknown> | null {
  let start = source.indexOf('{');
  for (let tries = 0; start >= 0 && tries < MOST_OPENINGS; tries += 1) {
    const value = objectFrom(source, start);
    if (value && (!wanted || wanted.some((field) => field in value))) return value;
    start = source.indexOf('{', start + 1);
  }
  return null;
}

/** Splits a written answer from the block of facts about it that follows. */
export function splitReport(source: string): {
  body: string;
  report: Record<string, unknown> | null;
} {
  const at = source.lastIndexOf(REPORT_FENCE);
  if (at < 0) return { body: source.trim(), report: null };
  return {
    body: source.slice(0, at).trim(),
    report: readJsonObject(source.slice(at + REPORT_FENCE.length)),
  };
}

/** What a person may be shown of an answer that is still being written. */
export function visibleDraft(source: string): string {
  const at = source.lastIndexOf(REPORT_FENCE);
  if (at >= 0) return source.slice(0, at).trimEnd();
  // The fence arrives a few characters at a time, so its beginning is held back too.
  for (let length = Math.min(REPORT_FENCE.length - 1, source.length); length > 0; length -= 1) {
    const tail = source.slice(-length);
    const before = source.at(-length - 1);
    if (REPORT_FENCE.startsWith(tail) && (before === undefined || before === '\n')) {
      return source.slice(0, -length).trimEnd();
    }
  }
  return source;
}

const WorkstreamSchema = z.object({
  id: line(40),
  title: line(160),
  instructions: text(6_000),
  role: line(60),
  team: line(60).nullish().catch(null),
  lead: flag,
  depends_on: listOf(line(40), 12),
  web: flag,
  code: flag,
});
export type PlannedWorkstream = z.output<typeof WorkstreamSchema>;

const PlanSchema = z.object({
  objective: text(2_000).catch(''),
  approach: text(4_000).catch(''),
  brief: text(8_000).nullish().catch(null),
  workstreams: listOf(WorkstreamSchema, 16),
  completion_criteria: listOf(line(400), 10),
  verify: listOf(line(400), 10),
  review_focus: listOf(line(300), 8),
});
export type PlanReply = z.output<typeof PlanSchema>;

export function readPlan(source: string): PlanReply | null {
  const value = readJsonObject(source, ['approach', 'objective']);
  if (!value) return null;
  const parsed = PlanSchema.safeParse(value);
  if (!parsed.success) return null;
  return parsed.data.approach || parsed.data.objective ? parsed.data : null;
}

const SEVERITIES = ['critical', 'major', 'minor'] as const;
export type Severity = (typeof SEVERITIES)[number];
const SEVERITY_WORDS: Readonly<Record<string, Severity>> = {
  critical: 'critical',
  blocker: 'critical',
  severe: 'critical',
  fatal: 'critical',
  major: 'major',
  high: 'major',
  medium: 'major',
  moderate: 'major',
  minor: 'minor',
  low: 'minor',
  trivial: 'minor',
  nit: 'minor',
  info: 'minor',
};
/** An objection whose weight cannot be read is heard rather than dropped. */
const SeveritySchema = z
  .string()
  .transform((value): Severity => SEVERITY_WORDS[value.trim().toLowerCase()] ?? 'major')
  .catch('major');

const ChallengeSchema = z.object({
  verdict: line(600).catch(''),
  objections: listOf(
    z.object({
      severity: SeveritySchema,
      objection: line(800),
      instead: line(800).nullish().catch(null),
    }),
    8,
  ),
});
export type ChallengeReply = z.output<typeof ChallengeSchema>;

export function readChallenge(source: string): ChallengeReply | null {
  const value = readJsonObject(source, ['objections', 'verdict']);
  const parsed = value ? ChallengeSchema.safeParse(value) : null;
  return parsed?.success ? parsed.data : null;
}

const LabelSchema = z
  .string()
  .transform((value) => /\b([A-Z])\b/u.exec(value.toUpperCase().replace(/ANSWER/gu, ''))?.[1] ?? '')
  .pipe(z.string().length(1));

const ObjectionSchema = z.object({
  severity: SeveritySchema,
  kind: line(40).catch('other'),
  claim: line(600).catch(''),
  objection: line(1_200),
  settles: line(600).nullish().catch(null),
});
export type Objection = z.output<typeof ObjectionSchema>;

const ReviewSchema = z.object({
  answers: listOf(
    z.object({
      label: LabelSchema,
      score: z.coerce.number().min(0).max(10).nullish().catch(null),
      strengths: listOf(line(400), 6),
      objections: listOf(ObjectionSchema, 10),
    }),
    10,
  ),
  disagreements: listOf(
    z.object({
      topic: line(300),
      positions: listOf(z.object({ label: LabelSchema, position: line(600) }), 10),
    }),
    8,
  ),
  missing: listOf(line(500), 8),
  ranking: listOf(LabelSchema, 10),
  verdict: line(1_000).catch(''),
});
export type ReviewReply = z.output<typeof ReviewSchema>;

export function readReview(source: string): ReviewReply | null {
  const value = readJsonObject(source, ['answers']);
  const parsed = value ? ReviewSchema.safeParse(value) : null;
  return parsed?.success && parsed.data.answers.length > 0 ? parsed.data : null;
}

const OutgoingMessageSchema = z.object({
  to: line(80),
  kind: line(30).catch('finding'),
  body: text(2_000),
});
export type OutgoingMessage = z.output<typeof OutgoingMessageSchema>;

const DelegationSchema = z.object({
  role: line(60),
  title: line(160),
  instructions: text(6_000),
  web: flag,
  code: flag,
});
export type Delegation = z.output<typeof DelegationSchema>;

const WorkReportSchema = z.object({
  messages: listOf(OutgoingMessageSchema, 4),
  blocked: line(600).nullish().catch(null),
  send_back: listOf(z.object({ task: line(200), instructions: text(3_000) }), 6),
  delegate: listOf(DelegationSchema, 4),
});
export type WorkReport = z.output<typeof WorkReportSchema>;

export const EMPTY_WORK_REPORT: WorkReport = {
  messages: [],
  blocked: null,
  send_back: [],
  delegate: [],
};

export function readWorkReport(report: Record<string, unknown> | null): WorkReport {
  const parsed = report ? WorkReportSchema.safeParse(report) : null;
  return parsed?.success ? parsed.data : EMPTY_WORK_REPORT;
}

const ReplanSchema = z.object({
  note: line(1_000).catch(''),
  tasks: listOf(
    z.object({
      task: line(200),
      action: z.enum(['retry', 'cancel']),
      instructions: text(3_000).nullish().catch(null),
    }),
    8,
  ),
  add: listOf(DelegationSchema, 4),
  messages: listOf(OutgoingMessageSchema, 4),
});
export type ReplanReply = z.output<typeof ReplanSchema>;

export function readReplan(source: string): ReplanReply | null {
  const value = readJsonObject(source, ['tasks', 'add', 'note']);
  const parsed = value ? ReplanSchema.safeParse(value) : null;
  return parsed?.success ? parsed.data : null;
}

const DecisionSchema = z.object({
  strongest: LabelSchema.nullish().catch(null),
  disagreements: listOf(
    z.object({
      topic: line(300),
      resolution: line(800),
      basis: z.enum(['evidence', 'reasoning', 'unresolved']).catch('reasoning'),
      sided_with: listOf(LabelSchema, 10),
    }),
    10,
  ),
  uncertain: listOf(line(500), 8),
  calculations: listOf(
    z.object({ claim: line(400), expression: line(500), result: line(100) }),
    12,
  ),
  claims: listOf(line(500), 8),
});
export type DecisionReply = z.output<typeof DecisionSchema>;

export const EMPTY_DECISION: DecisionReply = {
  strongest: null,
  disagreements: [],
  uncertain: [],
  calculations: [],
  claims: [],
};

export function readDecision(report: Record<string, unknown> | null): DecisionReply {
  const parsed = report ? DecisionSchema.safeParse(report) : null;
  return parsed?.success ? parsed.data : EMPTY_DECISION;
}

const VerificationSchema = z.object({
  checks: listOf(
    z.object({
      claim: line(500),
      result: z
        .string()
        .transform((value) =>
          value
            .trim()
            .toLowerCase()
            .replace(/[\s-]+/gu, '_'),
        )
        .pipe(z.enum(['passed', 'failed', 'not_checked']))
        .catch('not_checked'),
      detail: line(800).catch(''),
    }),
    12,
  ),
});
export type VerificationReply = z.output<typeof VerificationSchema>;

export function readVerification(source: string): VerificationReply | null {
  const { body, report } = splitReport(source);
  const value = report ?? readJsonObject(body, ['checks']);
  const parsed = value ? VerificationSchema.safeParse(value) : null;
  return parsed?.success && parsed.data.checks.length > 0 ? parsed.data : null;
}
