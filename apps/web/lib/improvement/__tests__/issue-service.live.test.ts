// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  absorbSurfaces,
  createIssue,
  IssueEvidenceMissingError,
  InvalidIssueTransitionError,
  mergeIssueInto,
  StaleIssueVersionError,
  transitionIssue,
  type IssueActor,
} from '../issue-service';

vi.mock('server-only', () => ({}));

/** The issue service against PostgreSQL: which statuses need proof, and who wins a race. */
const connectionString = process.env['AGI_LIVE_DATABASE_URL'];
const STAFF: IssueActor = { kind: 'staff', id: 'user_issue_service_test' };
const ENGINE: IssueActor = { kind: 'engine' };

let db: DatabaseAdapter;
const created: string[] = [];

beforeAll(() => {
  if (!connectionString) return;
  db = createDatabaseClient({ provider: 'postgres', connectionString, poolSize: 4 });
});

afterAll(async () => {
  if (!db) return;
  await db.execute('delete from public.improvement_issues where id = any($1::uuid[])', [created]);
  await db.dispose();
});

async function issue(title = 'Choosing a model does not change the route') {
  const record = await db.transaction((tx) =>
    createIssue(
      tx,
      {
        title,
        kind: 'bug',
        severity: 'high',
        problem: 'The composer shows the new model and the reply comes from the old one.',
        surfaces: ['web'],
        components: ['composer'],
      },
      ENGINE,
    ),
  );
  created.push(record.id);
  return record;
}

const move = (issueId: string, to: Parameters<typeof transitionIssue>[1]['to'], extra = {}) =>
  db.transaction((tx) => transitionIssue(tx, { issueId, to, actor: ENGINE, ...extra }));

async function addFix(issueId: string, state: 'open' | 'merged', release?: 'waiting' | 'released') {
  const [fix] = await db.query<{ id: string }>(
    `insert into public.improvement_fixes
       (issue_id, branch, pull_request_number, pull_request_url, state, base_sha, head_sha, merge_sha,
        merged_at, risk_class, changed_files, summary)
     values ($1::uuid, 'improve/test', $2, 'https://github.com/o/r/pull/1', $3, $4, $5,
             case when $3 = 'merged' then $5 end, case when $3 = 'merged' then now() end,
             'low', array['a.ts'], 'x')
     returning id`,
    [issueId, Math.floor(Math.random() * 2_000_000_000), state, 'a'.repeat(40), 'b'.repeat(40)],
  );
  if (release) {
    await db.execute(
      `insert into public.improvement_fix_releases (fix_id, surface, state, evidence, released_at)
       values ($1::uuid, 'web', $2, 'seen', case when $2 = 'released' then now() end)`,
      [fix!.id, release],
    );
  }
  return fix!.id;
}

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL with the migrated schema, which ci.yml js-verify sets; the rules under test are row locks and constraints a fake adapter never runs.
describe.skipIf(!connectionString)('issue service on PostgreSQL', () => {
  it('walks an issue to resolved only as its evidence appears', async () => {
    const { id } = await issue();
    await move(id, 'ready_for_engineering');
    await move(id, 'in_progress');
    await expect(move(id, 'pull_request_open')).rejects.toBeInstanceOf(IssueEvidenceMissingError);

    const fixId = await addFix(id, 'open');
    await move(id, 'pull_request_open');
    await expect(move(id, 'merged')).rejects.toBeInstanceOf(IssueEvidenceMissingError);

    await db.execute(
      `update public.improvement_fixes set state = 'merged', merge_sha = head_sha, merged_at = now() where id = $1::uuid`,
      [fixId],
    );
    await move(id, 'merged');
    // Merged with no app known to serve it: a deployment nobody saw is not a deployment.
    await expect(move(id, 'deployed')).rejects.toBeInstanceOf(IssueEvidenceMissingError);
    await db.execute(
      `insert into public.improvement_fix_releases (fix_id, surface) values ($1::uuid, 'web'), ($1::uuid, 'cli')`,
      [fixId],
    );
    await move(id, 'awaiting_deployment');
    await db.execute(
      `update public.improvement_fix_releases set state = 'released', evidence = 'seen', released_at = now()
        where fix_id = $1::uuid and surface = 'web'`,
      [fixId],
    );
    // One of two affected apps still serves the old build.
    await expect(move(id, 'deployed')).rejects.toBeInstanceOf(IssueEvidenceMissingError);
    await db.execute(
      `update public.improvement_fix_releases set state = 'released', evidence = 'seen', released_at = now()
        where fix_id = $1::uuid`,
      [fixId],
    );
    await move(id, 'deployed');
    await expect(move(id, 'monitoring')).rejects.toBeInstanceOf(IssueEvidenceMissingError);
    await move(id, 'monitoring', { monitorUntil: new Date(Date.now() + 3_600_000) });
    await expect(move(id, 'resolved')).rejects.toBeInstanceOf(IssueEvidenceMissingError);
    await db.execute(
      `update public.improvement_issues set monitor_until = now() - interval '1 minute' where id = $1::uuid`,
      [id],
    );
    expect((await move(id, 'resolved')).status).toBe('resolved');

    const reopened = await move(id, 'reopened', { note: 'reported again from the fixed build' });
    expect(reopened).toMatchObject({ status: 'reopened', reopenedCount: 1, monitorUntil: null });
  });

  it('lets one of two people win, and tells the other what they missed', async () => {
    const { id, version } = await issue();
    const both = await Promise.allSettled([
      db.transaction((tx) =>
        transitionIssue(tx, {
          issueId: id,
          to: 'confirmed',
          actor: STAFF,
          expectedVersion: version,
        }),
      ),
      db.transaction((tx) =>
        transitionIssue(tx, {
          issueId: id,
          to: 'not_planned',
          actor: STAFF,
          expectedVersion: version,
        }),
      ),
    ]);
    const refused = both.filter((result) => result.status === 'rejected');
    expect(refused).toHaveLength(1);
    expect((refused[0] as PromiseRejectedResult).reason).toBeInstanceOf(StaleIssueVersionError);
    const events = await db.query(
      `select 1 from public.improvement_issue_events where issue_id = $1::uuid and kind = 'status_changed'`,
      [id],
    );
    expect(events).toHaveLength(1);
  });

  it('moves the reports of a duplicate and never forms a chain', async () => {
    const [first, second, third] = [
      await issue(),
      await issue('Model choice ignored'),
      await issue('Wrong model'),
    ];
    const [feedback] = await db.query<{ id: string }>(
      `insert into public.feedback (subject, message) values ('s', $1) returning id`,
      [randomUUID()],
    );
    await db.execute(
      `insert into public.improvement_reports (origin, feedback_id, state, issue_id) values ('feedback', $1::uuid, 'analyzed', $2::uuid)`,
      [feedback!.id, first.id],
    );
    const fold = (issueId: string, targetIssueId: string) =>
      db.transaction((tx) => mergeIssueInto(tx, { issueId, targetIssueId, actor: STAFF }));
    await fold(first.id, second.id);
    await expect(fold(third.id, first.id)).rejects.toBeInstanceOf(IssueEvidenceMissingError);
    await fold(second.id, third.id);

    const rows = await db.query<{ id: string; duplicate_of: string | null }>(
      'select id, duplicate_of from public.improvement_issues where id = any($1::uuid[])',
      [[first.id, second.id]],
    );
    expect(rows.map((row) => row.duplicate_of)).toEqual([third.id, third.id]);
    const [report] = await db.query<{ issue_id: string }>(
      'select issue_id from public.improvement_reports where feedback_id = $1::uuid',
      [feedback!.id],
    );
    expect(report!.issue_id).toBe(third.id);
    await db.execute('delete from public.feedback where id = $1::uuid', [feedback!.id]);
    expect(
      await db.query('select 1 from public.improvement_reports where feedback_id = $1::uuid', [
        feedback!.id,
      ]),
    ).toHaveLength(0);
  });

  it('adds the parts a report names and never pushes one out', async () => {
    const { id } = await issue('Many parts');
    const parts = async () =>
      (
        await db.query<{ components: string[]; observations: string[] }>(
          'select components, observations from public.improvement_issues where id = $1::uuid',
          [id],
        )
      )[0]!;
    const absorb = (components: string[]) =>
      db.transaction((tx) => absorbSurfaces(tx, id, ['web'], components, components));
    await absorb(['zoom', 'composer']);
    expect((await parts()).components).toEqual(['composer', 'zoom']);
    // Agents are stopped by part, so names that sort first must not empty the list of the others.
    await absorb(Array.from({ length: 60 }, (_, index) => `aa-${index}`));
    const { components, observations } = await parts();
    expect(components).toHaveLength(20);
    expect(components.slice(0, 3)).toEqual(['composer', 'zoom', 'aa-0']);
    expect(observations).toHaveLength(40);
    expect(observations.slice(0, 2)).toEqual(['zoom', 'composer']);
  });

  it('does not deadlock when two people merge in opposite directions', async () => {
    const [left, right] = [await issue('Left'), await issue('Right')];
    const results = await Promise.allSettled([
      db.transaction((tx) =>
        mergeIssueInto(tx, { issueId: left.id, targetIssueId: right.id, actor: STAFF }),
      ),
      db.transaction((tx) =>
        mergeIssueInto(tx, { issueId: right.id, targetIssueId: left.id, actor: STAFF }),
      ),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const refusal = results.find((result) => result.status === 'rejected') as PromiseRejectedResult;
    expect([IssueEvidenceMissingError, InvalidIssueTransitionError]).toContain(
      refusal.reason.constructor,
    );
  });
});
