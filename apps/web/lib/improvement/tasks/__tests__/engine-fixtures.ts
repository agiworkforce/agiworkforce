import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, beforeAll, beforeEach, vi } from 'vitest';
import type {
  FixResult,
  ImprovementIssueKind,
  ImprovementIssueStatus,
  ImprovementSeverity,
  ImprovementSurface,
  RunnerFixObservation,
} from '@agiworkforce/cloud-contracts/improvement';

import { createIssue, type IssueActor } from '../../issue-service';

import {
  clearEngine,
  createEngineDatabase,
  setLever,
  type PrivateDatabase,
} from './private-database';

export { clearEngine, setLever };

export const CEO: IssueActor = { kind: 'staff', id: 'user_ceo' };
export const ENGINEER: IssueActor = { kind: 'staff', id: 'user_engineer' };
export const NOBODY = '00000000-0000-4000-8000-000000000000';

/** The repository the engine is set to in these tests. */
export const REPOSITORY = 'acme/shop';

const START_MS = 60_000;

export interface Engine {
  readonly db: DatabaseAdapter;
}

/** Gives a file its own database, empty and with the engine switched on before each test. */
export function engineForEachTest(sourceUrl: string | undefined): Engine {
  let home: PrivateDatabase | undefined;
  beforeAll(async () => {
    home = await createEngineDatabase(sourceUrl!);
  }, START_MS);
  afterAll(async () => {
    await home?.drop();
  }, START_MS);
  beforeEach(async () => {
    vi.stubEnv('PRODUCT_IMPROVEMENT_ENABLED', '');
    vi.stubEnv('IMPROVEMENT_GITHUB_REPOSITORY', REPOSITORY);
    await clearEngine(home!.db);
    await setLever(home!.db, 'on');
  });
  return {
    get db() {
      if (!home) throw new Error('The engine database is made before the first test');
      return home.db;
    },
  };
}

export async function setSetting(db: DatabaseAdapter, key: string, value: unknown): Promise<void> {
  await db.execute(
    `insert into public.platform_settings (key, value) values ($1, $2::jsonb)
     on conflict (key) do update set value = excluded.value`,
    [key, JSON.stringify(value)],
  );
}

export interface IssueSeed {
  kind?: ImprovementIssueKind;
  severity?: ImprovementSeverity;
  surfaces?: ImprovementSurface[];
  components?: string[];
  status?: ImprovementIssueStatus;
  files?: string[];
  /** Accounts that reported it; null is a signed-out report. */
  reporters?: (string | null)[];
  suspicious?: boolean;
}

/** A problem as intake leaves it, with its reports, placed directly in the status a test starts from. */
export async function seedIssue(db: DatabaseAdapter, seed: IssueSeed = {}): Promise<string> {
  const { id } = await db.transaction((tx) =>
    createIssue(
      tx,
      {
        title: 'Choosing a model does not change the route',
        kind: seed.kind ?? 'bug',
        severity: seed.severity ?? 'medium',
        problem: 'The composer shows the new model and the reply comes from the old one.',
        surfaces: seed.surfaces ?? ['web'],
        components: seed.components ?? ['composer'],
      },
      { kind: 'engine' },
    ),
  );
  await db.execute(
    `update public.improvement_issues set status = $2, likely_files = $3::text[] where id = $1::uuid`,
    [id, seed.status ?? 'awaiting_investigation', seed.files ?? []],
  );
  for (const userId of seed.reporters ?? ['user_reporter']) {
    await seedReport(db, id, { userId, suspicious: seed.suspicious ?? false });
  }
  return id;
}

export async function seedReport(
  db: DatabaseAdapter,
  issueId: string,
  report: { userId: string | null; suspicious?: boolean; surface?: ImprovementSurface },
): Promise<string> {
  const [row] = await db.query<{ id: string }>(
    `with source as (
       insert into public.feedback (user_id, message) values ($1, 'It is broken') returning id
     )
     insert into public.improvement_reports (origin, feedback_id, state, surface, issue_id, suspicious, analyzed_at)
     select 'feedback', source.id, 'analyzed', $4, $2::uuid, $3, now() from source returning id`,
    [report.userId, issueId, report.suspicious ?? false, report.surface ?? 'web'],
  );
  return row!.id;
}

export const sha = (letter: string) => letter.repeat(40);

let pullRequest = 1_000;

export const pullRequestUrl = (number: number) => `https://github.com/${REPOSITORY}/pull/${number}`;

export function fixResult(branch: string, over: Partial<FixResult> = {}): FixResult {
  pullRequest += 1;
  return {
    summary: 'The composer sends the model that is shown.',
    rootCause: 'The composer read the model before the change was stored.',
    changedFiles: [
      'apps/web/features/chat/components/composer/ModelPicker.tsx',
      'apps/web/features/chat/components/composer/__tests__/ModelPicker.test.tsx',
    ],
    regressionTests: ['apps/web/features/chat/components/composer/__tests__/ModelPicker.test.tsx'],
    testsFailWithoutFix: true,
    linesChanged: 24,
    baseSha: sha('0'),
    headSha: sha('a'),
    branch,
    pullRequest: { number: pullRequest, url: pullRequestUrl(pullRequest) },
    ...over,
  };
}

/** What an honest runner reads about a pull request that is as its task handed it in. */
export function seen(
  fix: { id: string; branch: string; files: string[] },
  over: Partial<RunnerFixObservation> = {},
): RunnerFixObservation {
  return {
    fixId: fix.id,
    readAt: new Date().toISOString(),
    state: 'open',
    headSha: sha('a'),
    headBranch: fix.branch,
    headRepository: REPOSITORY,
    files: fix.files,
    checks: 'passing',
    mergeSha: null,
    mergedAt: null,
    releases: [],
    ...over,
  };
}

export async function issueStatus(db: DatabaseAdapter, id: string): Promise<string> {
  const [row] = await db.query<{ status: string }>(
    'select status from public.improvement_issues where id = $1::uuid',
    [id],
  );
  return row!.status;
}

export async function eventKinds(db: DatabaseAdapter, id: string): Promise<string[]> {
  const rows = await db.query<{ kind: string }>(
    'select kind from public.improvement_issue_events where issue_id = $1::uuid order by id',
    [id],
  );
  return rows.map((row) => row.kind);
}

export async function taskRow(db: DatabaseAdapter, id: string) {
  const [row] = await db.query<{
    state: string;
    failure_reason: string | null;
    spent_microusd: string;
    lease_token: string | null;
    result: Record<string, unknown> | null;
    cancel_requested_by: string | null;
  }>(
    `select state, failure_reason, spent_microusd, lease_token, result, cancel_requested_by
       from public.improvement_tasks where id = $1::uuid`,
    [id],
  );
  return row!;
}
