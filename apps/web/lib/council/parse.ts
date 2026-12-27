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

/** Keeps the entries that fit the schema, up to a limit, and those that matter most when it cuts. */
function listOf<T extends z.ZodType>(
  schema: T,
  max: number,
  matters: (entry: z.output<T>) => boolean = () => true,
): z.ZodType<z.output<T>[]> {
  return z
    .array(z.unknown())
    .catch([])
    .transform((entries) => {
      const read = entries.flatMap((entry) => {
        const parsed = schema.safeParse(entry);
        return parsed.success ? [parsed.data] : [];
      });
      if (read.length <= max) return read;
      return [...read.filter(matters), ...read.filter((entry) => !matters(entry))].slice(0, max);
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
  /(?<![`~])(`{3,}|~{3,})(?:[^\S\n]*|[^\n`]*\n[^\S\n]*(?=council\s*\{))council\b([\s\S]*?)(?:(?<=[\n}][^\S\n]*)\1[`~]*[^\S\n]*(?=\n|$)|$)/giu;
/** Any fenced block that holds an object, closed or still being written. */
const OBJECT_BLOCK =
  /(?:^|\n)[^\S\n]*(`{3,}|~{3,})[^\n]*\n\s*(\{[\s\S]*?)(?:(?<=[\n}][^\S\n]*)\1[`~]*[^\S\n]*(?=\n|$)|$)/gu;
/** Where an object starts a line of its own, with the name of the block before it or without. */
const BARE_OBJECT = /(?:^|\n)[^\S\n]*(?:council\s*)?(?=\{)/giu;
const FENCE_LINE = /(?:^|\n)[^\S\n]*(?:`{3,}|~{3,})/gu;
/** A last line that is a fence or may become one, and the name written after it. */
const LAST_FENCE =
  /(?:^|\n)[^\S\n]*(?:[`~]{1,2}|(?:`{3,}|~{3,})([^\n`]*)(?:\s*|\n[^\S\n]*c[ouncil]{0,6}\s*))$/iu;

/** Every sum of a long answer. Each is worked out here, which costs nothing. */
const MOST_SUMS = 60;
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

/** A part of a reply that holds facts for the council and is not for its reader. */
interface ReportBlock {
  start: number;
  end: number;
  content: string;
}

function fencedBlocks(source: string, pattern: RegExp): ReportBlock[] {
  return [...source.matchAll(pattern)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
    content: match[2] ?? '',
  }));
}

/** Where the object that starts here closes, or the end of a text that stops inside it. */
function objectEnd(source: string, start: number): number {
  let depth = 0;
  let quoted = false;
  for (let at = start; at < source.length; at += 1) {
    const character = source[at];
    if (character === '\\') at += 1;
    else if (character === '"') quoted = !quoted;
    else if (!quoted && character === '{') depth += 1;
    else if (!quoted && character === '}') depth -= 1;
    if (depth === 0) return at + 1;
  }
  return source.length;
}

/** The facts about a decision that were written with no fence around them. */
function bareBlocks(source: string): ReportBlock[] {
  return [...source.matchAll(BARE_OBJECT)].flatMap((match) => {
    const from = match.index + match[0].length;
    const inCode = (source.slice(0, from).match(FENCE_LINE) ?? []).length % 2 === 1;
    const end = objectEnd(source, from);
    const content = source.slice(from, end);
    return inCode || !isDecision(content) ? [] : [{ start: match.index, end, content }];
  });
}

function reportBlocks(source: string, decision: boolean): ReportBlock[] {
  const named = fencedBlocks(source, COUNCIL_BLOCK);
  if (named.length > 0 || !decision) return named;
  const fenced = fencedBlocks(source, OBJECT_BLOCK).filter((block) => isDecision(block.content));
  return fenced.length > 0 ? fenced : bareBlocks(source);
}

function without(source: string, blocks: readonly ReportBlock[]): string {
  let kept = '';
  let at = 0;
  for (const block of blocks) {
    kept += `${source.slice(at, block.start).trimEnd()}\n\n`;
    at = block.end;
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
  const reports = blocks.map(({ content }) => objectFrom(content, content.indexOf('{')));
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

const WorkstreamSchema = z
  .object({
    id: line(40),
    title: line(160),
    instructions: text(6_000),
    member: line(120).nullish().catch(null),
    role: line(60).transform(councilRoleNamed).catch(''),
    team: line(60).nullish().catch(null),
    lead: flag,
    depends_on: listOf(line(40), 12),
    web: flag,
    code: flag,
  })
  .transform((entry) => ({ ...entry, role: entry.role || councilRoleNamed(entry.member ?? '') }))
  .refine((entry) => entry.role !== '');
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

/** How many disagreements between the answers a council keeps and puts to its adjudicator. */
export const MOST_DISAGREEMENTS = 12;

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

const ScoreSchema = z.union([
  z.number(),
  // "8/10" and "8,5" are numbers with something around them.
  z.string().transform((value) => Number.parseFloat(value.replace(',', '.'))),
]);

/** What makes a critic's scores scores of 10, or null when the scale they are on cannot be told. */
function scaleOf(scores: readonly number[]): number | null {
  const most = Math.max(0, ...scores);
  if (most > 100 || scores.some((score) => score < 0)) return null;
  // 1 beside 0 may be the best or next to the worst there is.
  if (most > 0 && most <= 1) return scores.every(Number.isInteger) ? null : 10;
  if (most <= 10) return 1;
  // 15 may be of 20, and 92 beside 6 may be two scales in one review.
  return most > 20 && scores.every((score) => score === 0 || score > 10) ? 0.1 : null;
}

const ReviewSchema = z.object({
  answers: listOf(
    z.object({
      label: LabelSchema.catch(''),
      score: ScoreSchema.pipe(z.number()).nullish().catch(null),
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
  if (!readable) return null;
  const scale = scaleOf(answers.flatMap((answer) => answer.score ?? []));
  const scored = answers.map((answer) => ({
    ...answer,
    score:
      typeof answer.score === 'number' && scale !== null
        ? Math.round(answer.score * scale * 10) / 10
        : null,
  }));
  return { ...parsed.data, answers: scored };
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

/** What agents write into a field that asks what went wrong when nothing did. */
const NOTHING_STOPS =
  /^[^\p{L}\p{N}]*(?:(?:none|no|nil|null|false|n[/.]?\s?a|nothing|not applicable|not blocked|unblocked|no (?:blocks?|blockers?|blocking issues?|issues?|problems?|obstacles?)|nothing (?:blocks?|stops?|is blocking|is stopping|is missing|missing)(?: me| us)?|(?:all )?(?:done|complete|completed|finished)|nein|keine?|nichts|non|aucune?|rien|ningun[oa]|nada|não|nenhuma?|nessun[oa]|niente|нет|ничего|なし|無し|ありません|없음|없습니다|无|無|没有|沒有|नहीं|कोई नहीं|لا|لا شيء|لا يوجد)(?: (?:at this time|at the moment|at present|so far|for now|currently))?)?[^\p{L}\p{N}]*$/iu;

const NoteSchema = line(600)
  .transform((note) => (NOTHING_STOPS.test(note) ? null : note))
  .nullish()
  .catch(null);

const WorkReportSchema = z.object({
  messages: listOf(OutgoingMessageSchema, 4),
  /** Why nothing could be delivered. */
  blocked: NoteSchema,
  /** What a result that was delivered leaves out. */
  missing: NoteSchema,
  send_back: listOf(z.object({ task: line(200), instructions: text(3_000) }), 6),
  delegate: listOf(DelegationSchema, 4),
});
export type WorkReport = z.output<typeof WorkReportSchema>;

export const EMPTY_WORK_REPORT: WorkReport = {
  messages: [],
  blocked: null,
  missing: null,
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

/** The numbers something was listed under, however they are written: 1, "2", [1, 2], "1 and 2". */
const NumbersSchema = z
  .unknown()
  .optional()
  .transform((value) => (JSON.stringify(value ?? null).match(/\d+/gu) ?? []).map(Number));

const DecisionSchema = z.object({
  strongest: LabelSchema.nullish().catch(null),
  disagreements: listOf(
    z
      .object({
        numbers: NumbersSchema,
        topic: line(300).catch(''),
        resolution: line(800),
        basis: z.enum(['evidence', 'reasoning', 'unresolved']).catch('reasoning'),
        sided_with: listOf(LabelSchema, 10),
      })
      .refine((entry) => entry.numbers.length > 0 || entry.topic),
    MOST_DISAGREEMENTS + 4,
  ),
  uncertain: listOf(line(500), 8),
  calculations: listOf(
    z.object({
      claim: line(400),
      expression: line(500),
      result: z.union([z.string(), z.number().transform(String)]).pipe(line(100)),
    }),
    MOST_SUMS,
  ),
  claims: listOf(line(500), 8),
});
export type DecisionReply = z.output<typeof DecisionSchema>;

/** Null when the answer came without its facts, so nothing it says was put up for a check. */
export function readDecision(report: Record<string, unknown> | null): DecisionReply | null {
  const parsed = report ? DecisionSchema.safeParse(report) : null;
  return parsed?.success ? parsed.data : null;
}

/** How many claims a fact checker is given: all that a decision and a plan can name. */
export const MOST_CLAIMS = 18;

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
    // With room for what it checked besides.
    MOST_CLAIMS + 6,
    (check) => check.result === 'failed',
  ),
});
export type VerificationReply = z.output<typeof VerificationSchema>;

export function readVerification(source: string): VerificationReply | null {
  const { body, report } = splitReport(source);
  const value = report ?? readJsonObject(body, ['checks']);
  const parsed = value ? VerificationSchema.safeParse(value) : null;
  return parsed?.success && parsed.data.checks.length > 0 ? parsed.data : null;
}
