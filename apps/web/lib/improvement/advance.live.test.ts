// @vitest-environment node
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  IMPROVEMENT_AUTONOMY_KEY,
  IMPROVEMENT_NOTIFY_REPORTERS_KEY,
} from '@/features/admin/lib/settings-definitions';

import { advanceDidWork, advanceImprovement } from './advance';
import { claimTask, finishTask, heartbeatTask, queueTask } from './tasks';
import {
  ENGINEER,
  engineForEachTest,
  seedIssue,
  seedReport,
  setLever,
  setSetting,
  sha,
  taskRow,
} from './tasks/__tests__/engine-fixtures';
import { engineDatabaseUrl } from './tasks/__tests__/private-database';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
const { sweep } = vi.hoisted(() => ({ sweep: vi.fn(async () => ({ queued: 0 })) }));
vi.mock('./intake', async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  sweepUnanalysedReports: sweep,
}));

const sourceUrl = engineDatabaseUrl();
let db: DatabaseAdapter;

/** A problem whose newest fix is merged and in the given state on the web. */
async function fixedIssue(release: 'waiting' | 'released', releasedAt = 'now()'): Promise<string> {
  const issueId = await seedIssue(db, {
    status: release === 'released' ? 'monitoring' : 'awaiting_deployment',
    reporters: [],
  });
  await db.execute(
    `with fix as (
       insert into public.improvement_fixes
         (issue_id, branch, pull_request_number, pull_request_url, state, base_sha, head_sha,
          merge_sha, merged_at, risk_class, changed_files, summary)
       values ($1::uuid, 'improvement/x', (random() * 1000000)::int + 1, 'https://example.test/1',
               'merged', $2, $3, $3, now(), 'low', array['a.ts'], 'x') returning id
     )
     insert into public.improvement_fix_releases (fix_id, surface, state, evidence, released_at)
     select id, 'web', $4, 'seen', case when $4 = 'released' then ${releasedAt} end from fix`,
    [issueId, sha('0'), sha('a'), release],
  );
  return issueId;
}

const notices = () =>
  db.query<{ report: string }>(
    `select payload->>'reportId' as report from public.background_jobs
      where kind = 'improvement.notify-reporter' order by 1`,
  );

/** Written before the fix went live, as a report of the problem is. */
async function earlierReport(issueId: string, report: Parameters<typeof seedReport>[2]) {
  const id = await seedReport(db, issueId, report);
  await db.execute(
    `update public.improvement_reports set created_at = now() - interval '30 days' where id = $1::uuid`,
    [id],
  );
  return id;
}

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL with the migrated schema, which ci.yml js-verify sets; what a tick queues and stops is decided in SQL a fake adapter never runs.
describe.skipIf(!sourceUrl)('one tick of the engine on PostgreSQL', { timeout: 60_000 }, () => {
  const engine = engineForEachTest(sourceUrl);
  beforeEach(() => {
    db = engine.db;
    sweep.mockReset().mockResolvedValue({ queued: 0 });
  });

  it('only ends work while the engine is off', async () => {
    await setSetting(db, IMPROVEMENT_AUTONOMY_KEY, 'fix');
    await setSetting(db, IMPROVEMENT_NOTIFY_REPORTERS_KEY, true);
    const issueId = await seedIssue(db);
    await db.transaction((tx) => queueTask(tx, { issueId, kind: 'investigate', actor: ENGINEER }));
    const task = (await claimTask(db, {
      runnerId: 'runner-one',
      engine: 'claude',
      kinds: ['investigate'],
    }))!;
    await seedIssue(db);
    await earlierReport(await fixedIssue('released'), { userId: 'user_a' });
    await setLever(db, 'off');

    const summary = await advanceImprovement(db);
    expect(summary).toMatchObject({
      enabled: false,
      tasksStopped: 1,
      tasksQueued: 0,
      noticesQueued: 0,
      failed: [],
    });
    expect(advanceDidWork(summary)).toBe(true);
    expect(sweep).not.toHaveBeenCalled();
    expect(await notices()).toHaveLength(0);
    expect(
      await heartbeatTask(db, task.id, { leaseToken: task.leaseToken, spentMicrousd: 0 }),
    ).toMatchObject({ stop: true });
    await finishTask(db, task.id, {
      outcome: 'failed',
      leaseToken: task.leaseToken,
      spentMicrousd: 12,
      reason: 'The task was cancelled.',
    });
    expect(await taskRow(db, task.id)).toMatchObject({ state: 'cancelled', spent_microusd: '12' });
    expect(advanceDidWork(await advanceImprovement(db))).toBe(false);
  });

  it('runs the other steps when one fails', async () => {
    await setSetting(db, IMPROVEMENT_AUTONOMY_KEY, 'investigate');
    sweep.mockRejectedValue(new Error('the queue is down'));
    await seedIssue(db);
    expect(await advanceImprovement(db)).toMatchObject({ tasksQueued: 1, failed: ['reports'] });
  });

  it('queues one notice for each person whose app has the fix, once', async () => {
    await setSetting(db, IMPROVEMENT_NOTIFY_REPORTERS_KEY, true);
    const live = await fixedIssue('released');
    const told = await earlierReport(live, { userId: 'user_a' });
    await earlierReport(live, { userId: null });
    await earlierReport(live, { userId: 'user_b', suspicious: true });
    await earlierReport(live, { userId: 'user_c', surface: 'cli' });
    await earlierReport(await fixedIssue('waiting'), { userId: 'user_d' });
    await earlierReport(await fixedIssue('released', `now() - interval '20 days'`), {
      userId: 'user_e',
    });
    const done = await earlierReport(live, { userId: 'user_f' });
    await db.execute(
      `update public.improvement_reports set customer_notified_at = now() where id = $1::uuid`,
      [done],
    );

    expect(await advanceImprovement(db)).toMatchObject({ noticesQueued: 1, failed: [] });
    expect((await advanceImprovement(db)).noticesQueued).toBe(0);
    expect(await notices()).toEqual([{ report: told }]);
  });

  it('tells somebody on the desktop app about the web release that brings them the fix', async () => {
    await setSetting(db, IMPROVEMENT_NOTIFY_REPORTERS_KEY, true);
    const live = await fixedIssue('released');
    const told = await earlierReport(live, { userId: 'user_a', surface: 'desktop' });
    // One whose own release is still to come waits for that one.
    const both = await fixedIssue('released');
    await db.execute(
      `insert into public.improvement_fix_releases (fix_id, surface)
       select id, 'desktop' from public.improvement_fixes where issue_id = $1::uuid`,
      [both],
    );
    await earlierReport(both, { userId: 'user_b', surface: 'desktop' });
    expect((await advanceImprovement(db)).noticesQueued).toBe(1);
    expect(await notices()).toEqual([{ report: told }]);
  });

  it('tells nobody anything until the founder allows it', async () => {
    await earlierReport(await fixedIssue('released'), { userId: 'user_a' });
    expect((await advanceImprovement(db)).noticesQueued).toBe(0);
  });
});
