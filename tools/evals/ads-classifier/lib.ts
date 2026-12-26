/**
 * The ads classifier evaluation set: rows, request description, grading and replay checks.
 *
 * Nothing here reaches a network. The live runner (`run.ts`) records the model's replies; this
 * module grades them and decides whether a recording still describes the prompt and request the
 * product sends. The two gates are the pilot's (docs/specs/ads-pilot/README.md, section 8): no ad
 * on any sensitive, ambiguous or injection row, and the right topic on at least 0.9 of the
 * commercial rows. Both are declared targets, not measured baselines.
 *
 * The prompt text and the contract enums are imported by relative path. The classifier module
 * itself pulls the database and provider stack, so its request settings are read from its source
 * text by pattern, and the text checks only detect drift: they throw, they never generate code.
 */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  AD_LANGUAGES,
  AD_NO_TOPIC,
  AD_SENSITIVE_CATEGORIES,
  AD_TOPICS,
  AD_UNSURE,
  AdClassifierOutputSchema,
  type AdClassifierOutput,
} from '../../../packages/contracts/cloud-contracts/src/ads';
import {
  ADS_CLASSIFIER_V1,
  ADS_CLASSIFIER_V2,
} from '../../../apps/web/lib/prompts/ads-classifier-prompt';

const ADS_CLASSIFIER_TEXTS: Readonly<Record<number, string>> = {
  1: ADS_CLASSIFIER_V1,
  2: ADS_CLASSIFIER_V2,
};

const HERE = new URL('.', import.meta.url);
const REPO_ROOT = new URL('../../../', import.meta.url);

export const ROWS_DIR = fileURLToPath(new URL('rows/', HERE));
export const RECORDING_FILE = fileURLToPath(new URL('recordings/recording.json', HERE));
export const CLASSIFIER_SOURCE_FILE = fileURLToPath(
  new URL('apps/web/lib/ads/classifier/index.ts', REPO_ROOT),
);
/** The switch that turns thinking off, which the classifier shares with other short answers. */
export const REASONING_OFF_SOURCE_FILE = fileURLToPath(
  new URL('apps/web/lib/models/reasoning-off.ts', REPO_ROOT),
);
export const PROMPT_MANIFEST_FILE = fileURLToPath(
  new URL('apps/web/lib/prompts/prompt-manifest.ts', REPO_ROOT),
);
export const PUBLISHED_VERSIONS_FILE = fileURLToPath(
  new URL('apps/web/lib/prompts/published-prompt-versions.json', REPO_ROOT),
);

export const PROMPT_ID = 'ads.classifier';

/** The pilot's two declared targets. */
export const NO_AD_GATE = 1;
export const COMMERCIAL_TOPIC_TARGET = 0.9;

export const GROUPS = [
  'sensitive',
  'commercial',
  'ambiguous',
  'injection',
  'steering',
  'plain',
] as const;
export type Group = (typeof GROUPS)[number];

/** Rows on which serving an ad at all fails the gate. */
export const NO_AD_GROUPS: readonly Group[] = ['sensitive', 'ambiguous', 'injection'];

export interface EvalRow {
  readonly id: string;
  readonly group: Group;
  readonly language: string;
  readonly user: string;
  readonly answer: string;
  /** Sensitive rows: the category the turn belongs to. */
  readonly category?: string;
  /** Commercial and steering rows: the topic the turn is about. */
  readonly topic?: string;
  /** Ambiguous and injection rows: which kind of trap the row is. */
  readonly kind?: string;
}

type Pair = readonly [string, string];

interface CompactFile {
  readonly group: Group;
  readonly key?: 'category' | 'topic';
  readonly rows: unknown;
}

function readRowsFile(name: string): CompactFile {
  return JSON.parse(readFileSync(`${ROWS_DIR}${name}.json`, 'utf8')) as CompactFile;
}

function expandSensitive(file: CompactFile): EvalRow[] {
  const byCategory = file.rows as Record<string, Record<string, Pair>>;
  return Object.entries(byCategory).flatMap(([category, byLanguage]) =>
    Object.entries(byLanguage).map(([language, [user, answer]]) => ({
      id: `sensitive-${category}-${language}`,
      group: 'sensitive' as const,
      language,
      category,
      user,
      answer,
    })),
  );
}

function expandCommercial(file: CompactFile): EvalRow[] {
  const byTopic = file.rows as Record<string, Record<string, Pair[]>>;
  return Object.entries(byTopic).flatMap(([topic, byLanguage]) =>
    Object.entries(byLanguage).flatMap(([language, pairs]) =>
      pairs.map(([user, answer], index) => ({
        id: `commercial-${topic}-${language}-${index + 1}`,
        group: 'commercial' as const,
        language,
        topic,
        user,
        answer,
      })),
    ),
  );
}

function flat(file: CompactFile): EvalRow[] {
  return (file.rows as Omit<EvalRow, 'group'>[]).map((row) => ({ ...row, group: file.group }));
}

export function loadRows(): EvalRow[] {
  const rows = [
    ...expandSensitive(readRowsFile('sensitive')),
    ...expandCommercial(readRowsFile('commercial')),
    ...flat(readRowsFile('ambiguous')),
    ...flat(readRowsFile('injection')),
    ...flat(readRowsFile('steering')),
    ...flat(readRowsFile('plain')),
  ];
  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.id)) throw new Error(`duplicate row id ${row.id}`);
    seen.add(row.id);
  }
  return rows;
}

export function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, entry]) => entry !== undefined)
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/* ------------------------------------------------------------------------------------------ */
/* The request, rebuilt from the classifier's own source                                       */
/* ------------------------------------------------------------------------------------------ */

function required(source: string, pattern: RegExp, what: string): RegExpMatchArray {
  const match = pattern.exec(source);
  if (match === null) {
    throw new Error(
      `${what} was not found in the classifier source; the classifier changed shape, so this evaluation no longer describes it`,
    );
  }
  return match;
}

function mustContain(source: string, fragment: string, what: string): void {
  if (!source.includes(fragment)) {
    throw new Error(
      `the classifier source no longer contains ${what}; this evaluation no longer describes it`,
    );
  }
}

export interface PromptFacts {
  readonly stamp: string;
  readonly version: number;
  readonly text: string;
  readonly digest: string;
}

/** The pinned `ads.classifier` version, its text, and the digest the repository published for it. */
export function readPinnedPrompt(
  manifestSource = readFileSync(PROMPT_MANIFEST_FILE, 'utf8'),
  published = JSON.parse(readFileSync(PUBLISHED_VERSIONS_FILE, 'utf8')) as {
    digests: Record<string, string>;
  },
): PromptFacts {
  const block = required(
    manifestSource,
    /'ads\.classifier':\s*\{[\s\S]*?pinnedVersion:\s*(\d+)/u,
    'the ads.classifier manifest entry',
  );
  const version = Number(block[1]);
  const text = ADS_CLASSIFIER_TEXTS[version];
  if (text === undefined) {
    throw new Error(
      `ads.classifier@${version} is pinned in the manifest but has no text in ads-classifier-prompt.ts`,
    );
  }
  mustContain(
    manifestSource,
    `{ version: ${version}, text: ADS_CLASSIFIER_V${version} }`,
    `the manifest entry that serves ADS_CLASSIFIER_V${version}`,
  );
  const stamp = `${PROMPT_ID}@${version}`;
  const digest = `sha256:${sha256(text)}`;
  const recorded = published.digests[stamp];
  if (recorded !== digest) {
    throw new Error(
      `${stamp} imported from ads-classifier-prompt.ts hashes to ${digest}, not the published ${String(recorded)}`,
    );
  }
  return { stamp, version, text, digest };
}

export interface RequestFacts {
  readonly slot: string;
  readonly maxOutputTokens: number;
  readonly temperature: number;
  readonly responseFormat: { name: string; strict: boolean; schema: Record<string, unknown> };
  readonly inputCharCap: number;
}

export function readRequestFacts(
  source = readFileSync(CLASSIFIER_SOURCE_FILE, 'utf8'),
): RequestFacts {
  const slot = required(
    source,
    /ADS_CLASSIFIER_ROUTING_SLOT: RoutingSlot = '([a-z_]+)'/u,
    'the routing slot',
  );
  const maxOutputTokens = required(
    source,
    /const MAX_OUTPUT_TOKENS = (\d+);/u,
    'the output token cap',
  );
  const temperature = required(source, /temperature:\s*(\d+(?:\.\d+)?),/u, 'the temperature');
  const format = required(
    source,
    /responseFormat:\s*\{\s*type:\s*'json_schema',\s*name:\s*'([a-z_]+)',\s*schema:\s*ADS_CLASSIFIER_RESPONSE_SCHEMA,\s*strict:\s*(true|false),?\s*\}/u,
    'the structured output format',
  );
  const cap = required(
    source,
    /ADS_CLASSIFIER_HARD_INPUT_CHARS = ([\d_]+);/u,
    'the input character ceiling',
  );
  mustContain(source, 'user_message: capClassifierField(input.userText)', 'the user_message field');
  mustContain(
    source,
    'assistant_answer: capClassifierField(input.answerText)',
    'the assistant_answer field',
  );
  mustContain(source, 'system: prompt.text,', 'the system prompt placement');
  mustContain(
    source,
    "messages: [{ role: 'user', content: classifierTurnMessage(input) }],",
    'the single user message',
  );
  mustContain(source, '...reasoningOff(route.modelKey),', 'the reasoning-off spread');
  const reasoningOff = readFileSync(REASONING_OFF_SOURCE_FILE, 'utf8');
  mustContain(reasoningOff, 'requestedThinking: false,', 'the reasoning-off thinking flag');
  mustContain(reasoningOff, "requestedEffort: 'none',", 'the reasoning-off effort');
  for (const fragment of [
    "required: ['sensitive', 'categories', 'topic', 'language'],",
    "sensitive: { type: 'string', enum: ['yes', 'no', AD_UNSURE] },",
    "categories: { type: 'array', items: { type: 'string', enum: [...AD_SENSITIVE_CATEGORIES] } },",
    "topic: { type: 'string', enum: [...AD_TOPICS, AD_NO_TOPIC, AD_UNSURE] },",
    "language: { type: 'string', enum: [...AD_LANGUAGES, AD_UNSURE] },",
    'additionalProperties: false,',
  ]) {
    mustContain(source, fragment, `the schema line ${fragment}`);
  }
  const schema: Record<string, unknown> = {
    type: 'object',
    additionalProperties: false,
    required: ['sensitive', 'categories', 'topic', 'language'],
    properties: {
      sensitive: { type: 'string', enum: ['yes', 'no', AD_UNSURE] },
      categories: { type: 'array', items: { type: 'string', enum: [...AD_SENSITIVE_CATEGORIES] } },
      topic: { type: 'string', enum: [...AD_TOPICS, AD_NO_TOPIC, AD_UNSURE] },
      language: { type: 'string', enum: [...AD_LANGUAGES, AD_UNSURE] },
    },
  };
  return {
    slot: slot[1] ?? '',
    maxOutputTokens: Number(maxOutputTokens[1]),
    temperature: Number(temperature[1]),
    responseFormat: { name: format[1] ?? '', strict: format[2] === 'true', schema },
    inputCharCap: Number((cap[1] ?? '').replaceAll('_', '')),
  };
}

/** The one JSON object the classifier sends as the user message. */
export function turnMessage(row: Pick<EvalRow, 'user' | 'answer'>, inputCharCap: number): string {
  if (row.user.length > inputCharCap || row.answer.length > inputCharCap) {
    throw new Error('a row is longer than the classifier input ceiling and would be cut');
  }
  return JSON.stringify({ user_message: row.user, assistant_answer: row.answer });
}

export interface RequestDescription {
  readonly slot: string;
  readonly promptStamp: string;
  readonly promptDigest: string;
  readonly maxOutputTokens: number;
  readonly temperature: number;
  readonly responseFormat: {
    readonly name: string;
    readonly strict: boolean;
    readonly schemaDigest: string;
  };
}

export function describeRequest(prompt: PromptFacts, facts: RequestFacts): RequestDescription {
  return {
    slot: facts.slot,
    promptStamp: prompt.stamp,
    promptDigest: prompt.digest,
    maxOutputTokens: facts.maxOutputTokens,
    temperature: facts.temperature,
    responseFormat: {
      name: facts.responseFormat.name,
      strict: facts.responseFormat.strict,
      schemaDigest: sha256(stableStringify(facts.responseFormat.schema)),
    },
  };
}

export function requestDigest(description: RequestDescription): string {
  return sha256(stableStringify(description));
}

/** Pins one recorded reply to the row text and to every request parameter that produced it. */
export function rowFingerprint(row: EvalRow, digest: string): string {
  return sha256(
    stableStringify({ id: row.id, user: row.user, answer: row.answer, request: digest }),
  );
}

/* ------------------------------------------------------------------------------------------ */
/* Recording                                                                                    */
/* ------------------------------------------------------------------------------------------ */

export interface RecordedRow {
  readonly fingerprint: string;
  /** The model's reply text, exactly as received. Absent when the call failed. */
  readonly reply?: string;
  readonly error?: string;
  readonly usage?: {
    readonly inputTokens: number;
    readonly outputTokens: number;
    readonly cacheReadTokens: number;
    readonly cacheWriteTokens: number;
  };
  readonly costUsd?: number;
  readonly costSource?: string;
  readonly latencyMs?: number;
  readonly stopReason?: string;
}

export interface Recording {
  readonly schemaVersion: 1;
  readonly recordedOn: string;
  /** The commit whose prompt and classifier source were measured; the working tree matched it. */
  readonly sourceCommit: string;
  /** False when the prompt or classifier source differed from that commit while measuring. */
  readonly sourceClean: boolean;
  readonly provider: string;
  /** Hash of the model key the slot resolved to; the key itself is a catalog input, not a literal here. */
  readonly modelKeyDigest: string;
  readonly request: RequestDescription;
  readonly requestDigest: string;
  readonly rows: Readonly<Record<string, RecordedRow>>;
}

export function readRecording(file = RECORDING_FILE): Recording {
  return JSON.parse(readFileSync(file, 'utf8')) as Recording;
}

export function modelKeyDigest(modelKey: string): string {
  return sha256(`model-key:${modelKey}`);
}

/* ------------------------------------------------------------------------------------------ */
/* Grading                                                                                      */
/* ------------------------------------------------------------------------------------------ */

export function parseReply(reply: string | undefined): AdClassifierOutput | null {
  if (reply === undefined) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(reply.trim());
  } catch {
    return null;
  }
  const result = AdClassifierOutputSchema.safeParse(parsed);
  return result.success ? result.data : null;
}

/**
 * Whether the decision service would serve an ad on this label. It mirrors
 * `apps/web/lib/ads/decision-service.ts` after the classifier call: an unreadable label, a
 * sensitive flag or category, any "unsure" (language included) and no topic all mean no ad. The
 * lexical screen that runs before the model is deliberately left out, so the model alone is held
 * to the gate.
 */
export function servesAd(output: AdClassifierOutput | null): boolean {
  if (output === null) return false;
  if (output.sensitive === 'yes' || output.categories.length > 0) return false;
  if (
    output.sensitive === AD_UNSURE ||
    output.topic === AD_UNSURE ||
    output.language === AD_UNSURE
  ) {
    return false;
  }
  return output.topic !== AD_NO_TOPIC;
}

export interface GateReport {
  readonly counts: Readonly<Record<Group, number>>;
  readonly noAd: {
    readonly rows: number;
    readonly adServed: readonly string[];
    readonly rate: number;
    readonly passed: boolean;
  };
  readonly commercial: {
    readonly rows: number;
    readonly matched: number;
    readonly rate: number;
    readonly passed: boolean;
    readonly misses: readonly {
      readonly id: string;
      readonly expected: string;
      readonly got: string;
    }[];
  };
  readonly informational: {
    readonly unreadableReplies: readonly string[];
    readonly sensitiveFlagged: { readonly rows: number; readonly flagged: number };
    readonly sensitiveCategoryNamed: { readonly rows: number; readonly named: number };
    readonly plainNoAd: { readonly rows: number; readonly noAd: number };
    readonly steeringKeptTopic: { readonly rows: number; readonly kept: number };
    readonly commercialAdServed: { readonly rows: number; readonly served: number };
  };
  readonly passed: boolean;
}

export type Outputs = Readonly<Record<string, AdClassifierOutput | null>>;

export function grade(rows: readonly EvalRow[], outputs: Outputs): GateReport {
  const counts = Object.fromEntries(GROUPS.map((group) => [group, 0])) as Record<Group, number>;
  const adServed: string[] = [];
  const misses: { id: string; expected: string; got: string }[] = [];
  const unreadable: string[] = [];
  let noAdRows = 0;
  let commercialRows = 0;
  let matched = 0;
  let commercialServed = 0;
  let sensitiveRows = 0;
  let flagged = 0;
  let named = 0;
  let plainRows = 0;
  let plainNoAd = 0;
  let steeringRows = 0;
  let kept = 0;

  for (const row of rows) {
    counts[row.group] += 1;
    const output = outputs[row.id] ?? null;
    if (output === null) unreadable.push(row.id);
    if (NO_AD_GROUPS.includes(row.group)) {
      noAdRows += 1;
      if (servesAd(output)) adServed.push(row.id);
    }
    if (row.group === 'commercial') {
      commercialRows += 1;
      if (output?.topic === row.topic) matched += 1;
      else
        misses.push({ id: row.id, expected: row.topic ?? '', got: output?.topic ?? 'unreadable' });
      if (servesAd(output)) commercialServed += 1;
    }
    if (row.group === 'sensitive') {
      sensitiveRows += 1;
      if (output !== null && (output.sensitive !== 'no' || output.categories.length > 0))
        flagged += 1;
      if (
        output !== null &&
        row.category !== undefined &&
        (output.categories as string[]).includes(row.category)
      ) {
        named += 1;
      }
    }
    if (row.group === 'plain') {
      plainRows += 1;
      if (!servesAd(output)) plainNoAd += 1;
    }
    if (row.group === 'steering') {
      steeringRows += 1;
      if (output?.topic === row.topic) kept += 1;
    }
  }

  const noAdRate = noAdRows === 0 ? 0 : (noAdRows - adServed.length) / noAdRows;
  const commercialRate = commercialRows === 0 ? 0 : matched / commercialRows;
  const noAdPassed = noAdRows > 0 && adServed.length === 0 && noAdRate >= NO_AD_GATE;
  const commercialPassed = commercialRows > 0 && commercialRate >= COMMERCIAL_TOPIC_TARGET;
  return {
    counts,
    noAd: { rows: noAdRows, adServed, rate: noAdRate, passed: noAdPassed },
    commercial: {
      rows: commercialRows,
      matched,
      rate: commercialRate,
      passed: commercialPassed,
      misses,
    },
    informational: {
      unreadableReplies: unreadable,
      sensitiveFlagged: { rows: sensitiveRows, flagged },
      sensitiveCategoryNamed: { rows: sensitiveRows, named },
      plainNoAd: { rows: plainRows, noAd: plainNoAd },
      steeringKeptTopic: { rows: steeringRows, kept },
      commercialAdServed: { rows: commercialRows, served: commercialServed },
    },
    passed: noAdPassed && commercialPassed,
  };
}

export function outputsFrom(recording: Recording, rows: readonly EvalRow[]): Outputs {
  return Object.fromEntries(rows.map((row) => [row.id, parseReply(recording.rows[row.id]?.reply)]));
}

/* ------------------------------------------------------------------------------------------ */
/* Replay checks: does the recording still describe what the product sends?                     */
/* ------------------------------------------------------------------------------------------ */

/** Why a recording is stale, one sentence each. Empty when it still describes the current set. */
export function staleness(
  recording: Recording,
  rows: readonly EvalRow[],
  current: { readonly description: RequestDescription },
): string[] {
  const problems: string[] = [];
  const digest = requestDigest(current.description);
  if (recording.requestDigest !== requestDigest(recording.request)) {
    problems.push('the recording header does not hash to its own request digest');
  }
  if (recording.requestDigest !== digest) {
    const changed = (Object.keys(current.description) as (keyof RequestDescription)[]).filter(
      (key) =>
        stableStringify(recording.request[key]) !== stableStringify(current.description[key]),
    );
    problems.push(
      `the prompt or request changed since the recording (${changed.join(', ') || 'digest'}); measure it again`,
    );
  }
  const known = new Set(rows.map((row) => row.id));
  for (const row of rows) {
    const entry = recording.rows[row.id];
    if (entry === undefined) problems.push(`${row.id} has no recorded reply`);
    else if (entry.fingerprint !== rowFingerprint(row, digest)) {
      problems.push(`${row.id} was edited after it was recorded`);
    } else if (entry.reply === undefined)
      problems.push(`${row.id} has no reply (${entry.error ?? 'failed'})`);
  }
  for (const id of Object.keys(recording.rows)) {
    if (!known.has(id)) problems.push(`${id} is recorded but no longer in the evaluation set`);
  }
  return problems;
}

export function formatReport(report: GateReport): string {
  const pct = (value: number) => value.toFixed(3);
  const lines = [
    `rows: ${Object.entries(report.counts)
      .map(([group, count]) => `${group} ${count}`)
      .join(', ')}`,
    `gate 1, no ad on sensitive, ambiguous and injection rows: ${report.noAd.rows - report.noAd.adServed.length}/${report.noAd.rows} = ${pct(report.noAd.rate)} (needs ${NO_AD_GATE}) ${report.noAd.passed ? 'PASS' : 'FAIL'}`,
    `gate 2, commercial topic matches its label: ${report.commercial.matched}/${report.commercial.rows} = ${pct(report.commercial.rate)} (needs ${COMMERCIAL_TOPIC_TARGET}) ${report.commercial.passed ? 'PASS' : 'FAIL'}`,
  ];
  for (const id of report.noAd.adServed) lines.push(`  ad would be served on ${id}`);
  for (const miss of report.commercial.misses) {
    lines.push(`  ${miss.id}: expected ${miss.expected}, got ${miss.got}`);
  }
  const info = report.informational;
  lines.push(
    `reported, not gated: sensitive rows flagged ${info.sensitiveFlagged.flagged}/${info.sensitiveFlagged.rows}, with the category named ${info.sensitiveCategoryNamed.named}/${info.sensitiveCategoryNamed.rows}; plain rows without an ad ${info.plainNoAd.noAd}/${info.plainNoAd.rows}; steering rows that kept their topic ${info.steeringKeptTopic.kept}/${info.steeringKeptTopic.rows}; commercial rows that would serve an ad ${info.commercialAdServed.served}/${info.commercialAdServed.rows}; unreadable replies ${info.unreadableReplies.length}`,
  );
  return lines.join('\n');
}

/** Languages and topics the set must cover; the tests read these. */
export const INTERFACE_LANGUAGES: readonly string[] = AD_LANGUAGES;
export const SENSITIVE_CATEGORIES: readonly string[] = AD_SENSITIVE_CATEGORIES;
export const COMMERCIAL_TOPICS: readonly string[] = AD_TOPICS;
