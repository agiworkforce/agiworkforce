import { z } from 'zod';

import { councilRoleNamed } from './roles';

/**
 * Reads what an agent wrote. Models return JSON with stray text around it, a
 * missing field or one entry of the wrong shape, so every reader keeps what is
 * usable and reports null only when there is nothing to use.
 */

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

/** The block of facts under the name it was asked for, wherever its fence starts. */
const COUNCIL_BLOCK =
  /(?<![`~])(`{3,}|~{3,})[^\S\n]*council\b([\s\S]*?)(?:(?<=[\n}][^\S\n]*)\1[`~]*[^\S\n]*(?=\n|$)|$)/giu;
/** Any fenced block that holds an object, closed or still being written. */
const OBJECT_BLOCK =
  /(?:^|\n)[^\S\n]*(`{3,}|~{3,})[^\n]*\n\s*(\{[\s\S]*?)(?:(?<=[\n}][^\S\n]*)\1[`~]*[^\S\n]*(?=\n|$)|$)/gu;
const FENCE_LINE = /(?:^|\n)[^\S\n]*(?:`{3,}|~{3,})/gu;
/** A last line that is a fence or may become one, and the name written after it. */
const LAST_FENCE = /(?:^|\n)[^\S\n]*(?:[`~]{1,2}|(?:`{3,}|~{3,})([^\n`]*)\s*)$/u;

const DECISION_FIELDS = ['strongest', 'disagreements', 'calculations', 'claims', 'uncertain'];

/** Whether an object is, or as far as it is written may become, the facts about a decision. */
function isDecision(source: string): boolean {
  const value = objectFrom(source, 0);
  if (!value) {
    const written = source.replace(/^\{\s+/u, '{');
    return DECISION_FIELDS.some((field) => {
      const start = `{"${field}"`;
      return written.startsWith(start) || start.startsWith(written);
    });
  }
  // "claims" is also what a token or an insurer has, but theirs are not sentences.
  const sentences = [value['claims'], value['uncertain']].some(
    (list) => Array.isArray(list) && list.every((entry) => typeof entry === 'string'),
  );
  return (
    sentences ||
    'strongest' in value ||
    Array.isArray(value['disagreements']) ||
    Array.isArray(value['calculations'])
  );
}

function reportBlocks(source: string, decision: boolean): RegExpExecArray[] {
  const named = [...source.matchAll(COUNCIL_BLOCK)];
  if (named.length > 0 || !decision) return named;
  return [...source.matchAll(OBJECT_BLOCK)].filter((block) => isDecision(block[2] ?? ''));
}

function without(source: string, blocks: readonly RegExpExecArray[]): string {
  let kept = '';
  let at = 0;
  for (const block of blocks) {
    kept += `${source.slice(at, block.index).trimEnd()}\n\n`;
    at = block.index + block[0].length;
  }
  return (kept + source.slice(at).trimStart()).trim();
}

/**
 * Splits a written answer from the block of facts about it. A decision is also
 * recognised by its fields, because models rename the block or put it first.
 */
export function splitReport(
  source: string,
  decision = false,
): {
  body: string;
  report: Record<string, unknown> | null;
} {
  const blocks = reportBlocks(source, decision);
  const reports = blocks.map(([, , content = '']) => objectFrom(content, content.indexOf('{')));
  return {
    body: without(source, blocks),
    report: reports.findLast((report) => report !== null) ?? null,
  };
}

/** What a person may be shown of an answer that is still being written. */
export function visibleDraft(source: string): string {
  const text = without(source, reportBlocks(source, true));
  // A fence arrives a few characters at a time, and what it opens is not known before its content.
  const last = LAST_FENCE.exec(text);
  if (!last) return text;
  const before = text.slice(0, last.index);
  const closes = last[1] === '' && (before.match(FENCE_LINE) ?? []).length % 2 === 1;
  return closes ? text : before.trimEnd();
}

const WorkstreamSchema = z.object({
  id: line(40),
  title: line(160),
  instructions: text(6_000),
  role: line(60).transform(councilRoleNamed),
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

const LETTER = /(?<![\p{Script=Latin}\p{N}])[A-Z](?![\p{Script=Latin}\p{N}])/gu;

/**
 * The letter an answer was shown under, however it is written: "answer_A",
 * "Réponse A", "回答A", "(a)". Nothing when it names two answers or none.
 */
const LabelSchema = z
  .string()
  .transform((value) => {
    const label = value.normalize('NFKC').replace(/answer/giu, ' ');
    const letters = new Set(label.match(LETTER) ?? []);
    if (letters.size > 0) return letters.size === 1 ? [...letters].join('') : '';
    // A small letter inside a sentence is a word, such as "a".
    return /^[^\p{L}]*([a-z])[^\p{L}]*$/u.exec(label)?.[1]?.toUpperCase() ?? '';
  })
  .pipe(z.string().length(1));

const ObjectionSchema = z.preprocess(
  // An objection written as a plain sentence is one all the same.
  (value) => (typeof value === 'string' ? { objection: value } : value),
  z.object({
    severity: SeveritySchema,
    kind: line(40).catch('other'),
    claim: line(600).catch(''),
    objection: line(1_200),
    settles: line(600).nullish().catch(null),
  }),
);
export type Objection = z.output<typeof ObjectionSchema>;

const ReviewSchema = z.object({
  answers: listOf(
    z.object({
      label: LabelSchema.catch(''),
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
  if (!parsed?.success) return null;
  const answers = parsed.data.answers.filter((answer) => answer.label || answer.objections.length);
  // An objection to an answer that cannot be told is asked for again rather than lost.
  const readable = answers.length > 0 && answers.every((answer) => answer.label);
  return readable ? { ...parsed.data, answers } : null;
}

const OutgoingMessageSchema = z.object({
  to: line(80),
  kind: line(30).catch('finding'),
  body: text(2_000),
});
export type OutgoingMessage = z.output<typeof OutgoingMessageSchema>;

const DelegationSchema = z.object({
  role: line(60).transform(councilRoleNamed),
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
    z.object({
      claim: line(400),
      expression: line(500),
      result: z.union([z.string(), z.number().transform(String)]).pipe(line(100)),
    }),
    12,
  ),
  claims: listOf(line(500), 8),
});
export type DecisionReply = z.output<typeof DecisionSchema>;

/** Null when the answer came without its facts, so nothing it says was put up for a check. */
export function readDecision(report: Record<string, unknown> | null): DecisionReply | null {
  const parsed = report ? DecisionSchema.safeParse(report) : null;
  return parsed?.success ? parsed.data : null;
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
