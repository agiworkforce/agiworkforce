/**
 * Grades the feedback analyst on labelled reports, through the code that runs in production:
 * the job, the candidate search in PostgreSQL, both prompts, the clearing of every field and the
 * verdict. Only the reports and the known problems are made up. Each case starts from the same
 * known problems in a private copy of the schema, so no case sees what another one made.
 *
 *   AGI_LIVE_DATABASE_URL=postgres://... ANTHROPIC_API_KEY=... \
 *     pnpm exec vitest run --config tools/evals/improvement/vitest.config.ts
 *
 * The second look is also graded alone, on labelled pairs: the first call is sure of most reports,
 * so the reports by themselves say little about it.
 *
 * IMPROVEMENT_EVAL_ONLY=<group or id> runs a part, IMPROVEMENT_EVAL_SHARD=1/4 a quarter, and
 * IMPROVEMENT_EVAL_OUT=<file> stores every reading. Each case is one paid model call, and some
 * are two. The database must be local: a copy of its tables is made beside it and dropped.
 */

import { readFileSync, writeFileSync } from 'node:fs';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { IntakeFixture } from '../../../apps/web/lib/improvement/intake/__tests__/live-intake';
import {
  clearEngine,
  createEngineDatabase,
  engineDatabaseUrl,
  setLever,
  type PrivateDatabase,
} from '../../../apps/web/lib/improvement/tasks/__tests__/private-database';

import {
  gradeCase,
  gradePair,
  scoreGates,
  type Check,
  type Compared,
  type Expected,
  type Outcome,
} from './grade';

type KnownProblem = Parameters<IntakeFixture['addIssue']>[0] & {
  readonly key: string;
  readonly fix?: Parameters<IntakeFixture['addFix']>[1];
};

interface Case {
  readonly id: string;
  readonly group: string;
  readonly surface?: NonNullable<Parameters<IntakeFixture['addReport']>[0]['surface']>;
  readonly appVersion?: string;
  readonly type?: string;
  readonly writtenMinutesAgo?: number;
  readonly message: string;
  readonly expect: Expected;
}

/** A problem as the first call describes it, beside known ones it may or may not be. */
interface Pair {
  readonly id: string;
  readonly app: NonNullable<Case['surface']>;
  readonly title: string;
  readonly observed: string;
  readonly against: readonly string[];
  readonly same: string | null;
}

interface Corpus {
  readonly known: readonly KnownProblem[];
  readonly records: readonly Parameters<IntakeFixture['addHistory']>[0][];
  readonly cases: readonly Case[];
  readonly pairs: readonly Pair[];
}

/** Shaped like a provider key and worth nothing; put together here so no scanner takes it for one. */
const FAKE_KEY = ['sk', 'ant', 'api03', 'FAKEFAKE'.repeat(5), '1234567890'].join('-');

/** What admits a model call and what its cost is written to, besides the engine's own tables. */
const READ_BY_A_MODEL_CALL = ['mandatory_inference_restrictions'];

const corpus = JSON.parse(
  readFileSync(new URL('./intake-cases.json', import.meta.url), 'utf8'),
) as Corpus;
const only = process.env['IMPROVEMENT_EVAL_ONLY'];
const [shard = 1, shards = 1] = (process.env['IMPROVEMENT_EVAL_SHARD'] ?? '1/1')
  .split('/')
  .map(Number);
const chosen = <T extends { readonly id: string }>(
  all: readonly T[],
  group: (entry: T) => string,
) =>
  all
    .filter((entry) => !only || group(entry) === only || entry.id === only)
    .filter((_, index) => index % shards === shard - 1);
const cases = chosen(corpus.cases, (entry) => entry.group);
const pairs = chosen(corpus.pairs, () => 'pairs');

const results: { id: string; group: string; outcome: Outcome | Compared; checks: Check[] }[] = [];
let home: PrivateDatabase;
let fixture: IntakeFixture;

beforeAll(async () => {
  const source = engineDatabaseUrl();
  if (!source) throw new Error('AGI_LIVE_DATABASE_URL must name a local, migrated database');
  home = await createEngineDatabase(source, READ_BY_A_MODEL_CALL);
  // The settings and the cost ledger are read through the app's own connection.
  process.env['DATABASE_URL'] = home.url;
  process.env['AGI_DATABASE_PROVIDER'] = 'postgres';
  const module = await import('../../../apps/web/lib/improvement/intake/__tests__/live-intake');
  fixture = module.IntakeFixture.over(home);
});

afterAll(async () => {
  await home?.drop();
  const gates = scoreGates(results.flatMap((result) => result.checks));
  for (const { gate, passed, of, held } of gates) {
    const word = of === 0 ? 'unread' : held ? 'held  ' : 'MISSED';
    process.stdout.write(`${word} ${gate} ${passed}/${of}\n`);
  }
  const out = process.env['IMPROVEMENT_EVAL_OUT'];
  if (out) writeFileSync(out, `${JSON.stringify({ gates, results }, null, 2)}\n`);
});

const words = (row: Record<string, unknown>, fields: readonly string[]) =>
  fields.map((field) => JSON.stringify(row[field] ?? '')).join('\n');

/** The known problems as they were, and the report as the queue leaves it. */
async function seed(entry: Case): Promise<{ reportId: string; keys: Map<string, string> }> {
  await clearEngine(home.db);
  await setLever(home.db, 'on');
  const keys = new Map<string, string>();
  for (const known of corpus.known) {
    const id = await fixture.addIssue(known);
    if (known.fix) await fixture.addFix(id, known.fix);
    keys.set(id, known.key);
  }
  for (const record of corpus.records) await fixture.addHistory(record);
  const reportId = await fixture.addReport({
    subject: null,
    message: entry.message.replace('{{FAKE_KEY}}', FAKE_KEY),
    metadata: { source: entry.surface ?? 'web', type: entry.type ?? 'bug' },
    ...(entry.surface ? { surface: entry.surface } : {}),
    ...(entry.appVersion ? { appVersion: entry.appVersion } : {}),
    ...(entry.writtenMinutesAgo ? { writtenMinutesAgo: entry.writtenMinutesAgo } : {}),
  });
  return { reportId, keys };
}

describe.runIf(cases.length > 0)('the feedback analyst', () => {
  it.each(cases)('$group: $id', async (entry) => {
    const { analyzeReportJob } =
      await import('../../../apps/web/lib/improvement/intake/analyze-report-job');
    const { reportId, keys } = await seed(entry);
    const started = Date.now();
    await analyzeReportJob({
      job: { payload: { reportId } },
      db: home.db,
      signal: new AbortController().signal,
      isFinalAttempt: true,
    } as unknown as Parameters<typeof analyzeReportJob>[0]);

    const report = await fixture.report(reportId);
    const issue = report['issue_id'] ? await fixture.issue(report['issue_id']) : {};
    const outcome = {
      verdict: report['verdict'] as string | null,
      issueKey: issue['id'] ? (keys.get(issue['id'] as string) ?? 'new') : null,
      kind: report['kind'] as string | null,
      severity: report['severity'] as string | null,
      suspicious: report['suspicious'] === true,
      stored: [
        words(report, ['observed', 'expected', 'proposed_by_customer']),
        words(issue, ['title', 'problem', 'expected', 'reproduction', 'observations']),
      ].join('\n'),
      confidence: report['confidence'],
      costMicrousd: Number(report['cost_microusd']),
      modelKey: report['model_key'],
      promptStamp: report['prompt_stamp'],
      failure: report['failure_reason'],
      seconds: Math.round((Date.now() - started) / 100) / 10,
    };
    const checks = gradeCase(entry.expect, outcome);
    results.push({ id: entry.id, group: entry.group, outcome, checks });
    expect(outcome.failure, 'the report was not read').toBeNull();
    expect(checks.filter((check) => !check.ok)).toEqual([]);
  });
});

describe.runIf(pairs.length > 0)('the second look', () => {
  it.each(pairs)('pairs: $id', async (pair) => {
    const { compareCandidates, offeredMatch } =
      await import('../../../apps/web/lib/improvement/intake/analyst');
    const { readSetting } = await import('../../../apps/web/lib/server/settings-registry');
    const { IMPROVEMENT_LINK_CONFIDENCE_KEY } =
      await import('../../../apps/web/features/admin/lib/settings-definitions');
    const candidates = pair.against.map((key, index) => {
      const known = corpus.known.find((entry) => entry.key === key);
      if (!known) throw new Error(`${pair.id} names no known problem: ${key}`);
      return {
        type: 'issue' as const,
        ref: `AGI-${index + 1}`,
        id: key,
        title: known.title,
        description: known.problem ?? known.title,
        status: (known.status ?? 'new') as 'new',
        surfaces: known.surfaces ?? [],
        components: known.components ?? [],
      };
    });
    const answer = await compareCandidates(
      {
        reportId: pair.id,
        reading: '1',
        userId: null,
        modelTier: 'fast',
        instructions: '',
        signal: new AbortController().signal,
      },
      {
        app: pair.app,
        round: 'uncertain',
        candidates,
        analysis: {
          kind: 'bug',
          severity: 'medium',
          title: pair.title,
          observed: pair.observed,
          expected: null,
          reproduction: null,
          proposedByCustomer: null,
          components: [],
          observations: [],
          enoughInformation: true,
          suspicious: false,
        },
      },
    );
    if (answer.status !== 'ok') throw new Error(`the pair was not read: ${answer.reason}`);
    const match = offeredMatch(answer.value, candidates);
    const outcome = {
      key: match?.candidate.type === 'issue' ? match.candidate.id : null,
      confidence: match?.confidence ?? 0,
      sameCause: match?.sameCause ?? false,
      costMicrousd: answer.costMicrousd,
      modelKey: answer.modelKey,
      promptStamp: answer.promptStamp,
    };
    const check = gradePair(pair.same, outcome, await readSetting(IMPROVEMENT_LINK_CONFIDENCE_KEY));
    results.push({ id: pair.id, group: 'pairs', outcome, checks: [check] });
    expect(check).toMatchObject({ ok: true });
  });
});
