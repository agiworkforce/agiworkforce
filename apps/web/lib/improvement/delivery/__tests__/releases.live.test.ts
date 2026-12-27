// @vitest-environment node
import { randomUUID } from 'node:crypto';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  IMPROVEMENT_AUTO_DEPLOY_KEY,
  IMPROVEMENT_AUTO_MERGE_KEY,
} from '@/features/admin/lib/settings-definitions';

import { absorbSurfaces } from '../../issue-service';
import { claimTask, finishTask, queueTask } from '../../tasks';
import {
  ENGINEER,
  engineForEachTest,
  eventKinds,
  fixResult,
  issueStatus,
  setLever,
  setSetting,
  sha,
} from '../../tasks/__tests__/engine-fixtures';
import { engineDatabaseUrl } from '../../tasks/__tests__/private-database';
import {
  claimDeployment,
  closeFinishedWatches,
  coverReportedApps,
  finishDeployment,
  listWaitingForWeb,
  listWatchedFixes,
  reapExpiredDeployments,
  storeHistory,
} from '../index';

import { MERGED, RUNNER, deliveryHelpers } from './delivery-helpers';

vi.mock('server-only', () => ({}));
type AttainmentModule = typeof import('@/lib/server/slo/attainment');
vi.mock('@/lib/server/slo/attainment', async (importOriginal) => ({
  ...(await importOriginal<AttainmentModule>()),
  evaluateBurnRates: async () => ({ alerts: [], failed: [] }),
}));

const sourceUrl = engineDatabaseUrl();

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL with the migrated schema, which ci.yml js-verify sets; row locks, partial unique keys and constraints are the behaviour under test and a fake adapter has none.
describe.skipIf(!sourceUrl)('releases and deployments on PostgreSQL', { timeout: 60_000 }, () => {
  const engine = engineForEachTest(sourceUrl);
  const { decide, observe, openFix, pendingApproval, releasedFix } = deliveryHelpers(engine);
  let db: DatabaseAdapter;
  beforeEach(() => {
    db = engine.db;
  });

  describe('a release', () => {
    it('waits for every app the problem was reported in', async () => {
      const { issueId, fixId } = await openFix({ surfaces: ['web', 'cli'] });
      await observe(fixId, MERGED);
      const web = {
        surface: 'web' as const,
        state: 'released' as const,
        version: null,
        commitSha: null,
        evidence: 'seen',
      };
      await observe(fixId, { ...MERGED, releases: [web] });
      expect(await issueStatus(db, issueId)).toBe('awaiting_deployment');
      await observe(fixId, {
        ...MERGED,
        releases: [web, { ...web, surface: 'cli', version: '2.1.0' }],
      });
      expect(await issueStatus(db, issueId)).toBe('monitoring');
    });

    it('reopens the problem and stops its area when the fix is taken back, and watches again when it returns', async () => {
      const { issueId, fixId } = await releasedFix();
      const release = (state: 'waiting' | 'released') =>
        observe(fixId, {
          ...MERGED,
          releases: [{ surface: 'web', state, version: null, commitSha: null, evidence: 'read' }],
        });
      await release('waiting');
      expect(await issueStatus(db, issueId)).toBe('reopened');
      const pauses = await db.query<{ area: string }>(
        'select area from public.improvement_area_pauses where closed_at is null',
      );
      expect(pauses.map((pause) => pause.area)).toEqual(['composer']);
      await release('released');
      expect(await issueStatus(db, issueId)).toBe('monitoring');
    });

    it('follows the fix that merged, although a newer pull request is open beside it', async () => {
      const { issueId, fixId } = await openFix();
      await db.execute(
        `insert into public.improvement_fixes
           (issue_id, branch, pull_request_number, pull_request_url, base_sha, head_sha, risk_class,
            changed_files, summary, created_at)
         values ($1::uuid, 'improvement/later', 9999, 'https://example.test/9999', $2, $3, 'low',
                 array['a.ts'], 'x', now() + interval '1 minute')`,
        [issueId, sha('0'), sha('8')],
      );
      await observe(fixId, {
        ...MERGED,
        releases: [
          { surface: 'web', state: 'released', version: null, commitSha: null, evidence: 'seen' },
        ],
      });
      expect(await issueStatus(db, issueId)).toBe('monitoring');
    });

    it('leaves a problem that a report reopened alone, whatever its releases do', async () => {
      const { issueId, fixId } = await releasedFix();
      await db.execute(
        `insert into public.improvement_issue_events (issue_id, kind, actor_kind, from_status, to_status, detail)
         values ($1::uuid, 'status_changed', 'engine', 'monitoring', 'reopened', '{"reportId":"r"}')`,
        [issueId],
      );
      await db.execute(
        `update public.improvement_issues set status = 'reopened', monitor_until = null where id = $1::uuid`,
        [issueId],
      );
      for (const state of ['released', 'waiting', 'released'] as const) {
        await observe(fixId, {
          ...MERGED,
          releases: [{ surface: 'web', state, version: null, commitSha: null, evidence: 'seen' }],
        });
        expect(await issueStatus(db, issueId)).toBe('reopened');
      }
    });
  });

  describe('what two runners say about one release', () => {
    const at = (second: string) => `2026-12-26T10:00:${second}.000Z`;
    const web = (state: 'waiting' | 'released') => ({
      ...MERGED,
      releases: [
        { surface: 'web' as const, state, version: null, commitSha: null, evidence: 'read' },
      ],
    });

    it('is ordered by when each read production, not by who hands it in last', async () => {
      const { issueId, fixId } = await openFix();
      await observe(fixId, { ...MERGED, readAt: at('01') });
      await observe(fixId, { ...web('released'), readAt: at('30') });
      expect(await issueStatus(db, issueId)).toBe('monitoring');
      await observe(fixId, { ...web('waiting'), readAt: at('10') }, null, 'slow');
      expect(await issueStatus(db, issueId)).toBe('monitoring');
      expect(await db.query('select 1 from public.improvement_area_pauses')).toHaveLength(0);
      // A later reading that says so is a rollback.
      await observe(fixId, { ...web('waiting'), readAt: at('31') }, null, 'slow');
      expect(await issueStatus(db, issueId)).toBe('reopened');
    });

    it('is not decided for good by one whose clock runs ahead', async () => {
      const { issueId, fixId } = await openFix();
      await observe(fixId, { ...web('released'), readAt: '2999-01-01T00:00:00.000Z' });
      await observe(fixId, web('waiting'));
      expect(await issueStatus(db, issueId)).toBe('reopened');
    });
  });

  describe('an app that reports the problem after the change was made', () => {
    const release = (surface: 'web' | 'mobile' | 'desktop') => ({
      surface,
      state: 'released' as const,
      version: null,
      commitSha: null,
      evidence: 'seen',
    });
    const join = (issueId: string, surface: 'mobile' | 'desktop') =>
      db.transaction((tx) => absorbSurfaces(tx, issueId, [surface], []));
    const releases = () =>
      db.query('select surface, state from public.improvement_fix_releases order by surface');

    it('is waited for when the pull request was still open', async () => {
      const { issueId, fixId } = await openFix();
      await join(issueId, 'mobile');
      await observe(fixId, { ...MERGED, releases: [release('web')] });
      expect(await issueStatus(db, issueId)).toBe('awaiting_deployment');
      expect((await listWatchedFixes(db))[0]?.surfaces).toEqual(['mobile', 'web']);
      await observe(fixId, { ...MERGED, releases: [release('web'), release('mobile')] });
      expect(await issueStatus(db, issueId)).toBe('monitoring');
    });

    it('is waited for during the watch, which starts again once that app has the fix', async () => {
      const { issueId, fixId } = await releasedFix();
      await join(issueId, 'mobile');
      await observe(fixId, { ...MERGED, releases: [release('web')] });
      await endWatch();
      expect(await closeFinishedWatches(db)).toEqual({ resolved: 0 });
      await observe(fixId, { ...MERGED, releases: [release('web'), release('mobile')] });
      expect(await closeFinishedWatches(db)).toEqual({ resolved: 0 });
      expect(await issueStatus(db, issueId)).toBe('monitoring');
    });

    it('is followed when somebody asks for it after the problem was finished', async () => {
      const { issueId } = await releasedFix();
      await db.execute(
        `update public.improvement_issues set status = 'resolved', resolved_at = now() where id = $1::uuid`,
        [issueId],
      );
      expect(await listWatchedFixes(db)).toEqual([]);
      await join(issueId, 'mobile');
      await db.transaction((tx) => coverReportedApps(tx, issueId));
      expect((await listWatchedFixes(db))[0]?.surfaces).toEqual(['mobile', 'web']);
    });

    it('is not waited for when it only shows the web app', async () => {
      const { issueId, fixId } = await openFix({ surfaces: ['desktop'] });
      await observe(fixId, { ...MERGED, releases: [release('web')] });
      expect(await releases()).toEqual([{ surface: 'web', state: 'released' }]);
      expect(await issueStatus(db, issueId)).toBe('monitoring');
    });
  });

  /** The watch has ended, and nobody has looked at production since. */
  const endWatch = () =>
    db.execute(
      `with ended as (update public.improvement_issues set monitor_until = now() - interval '1 hour')
       update public.improvement_fix_releases set observed_at = now() - interval '3 days'`,
    );

  describe('the end of a watch', () => {
    const live = {
      ...MERGED,
      releases: [
        {
          surface: 'web' as const,
          state: 'released' as const,
          version: null,
          commitSha: null,
          evidence: 'seen',
        },
      ],
    };

    it('needs a look at production after it, and every report written before it read', async () => {
      const { issueId, fixId } = await releasedFix();
      await db.execute(`update public.improvement_fixes set merged_at = now() - interval '2 days'`);
      await endWatch();
      // The pull request was looked up, and production did not answer.
      await observe(fixId, MERGED);
      expect(await closeFinishedWatches(db)).toEqual({ resolved: 0 });
      await observe(fixId, live);
      await db.execute(
        `insert into public.feedback (user_id, message, created_at, metadata)
         values ('user_x', 'The model still does not change after I pick it',
                 now() - interval '1 day', '{"type":"bug","source":"web"}')`,
      );
      expect(await closeFinishedWatches(db)).toEqual({ resolved: 0 });
      await db.execute(
        `insert into public.improvement_reports (origin, feedback_id, state, surface, analyzed_at)
         select 'feedback', id, 'analyzed', 'web', now() from public.feedback where user_id = 'user_x'`,
      );
      expect(await closeFinishedWatches(db)).toEqual({ resolved: 1 });
      expect(await issueStatus(db, issueId)).toBe('resolved');
    });

    it('comes no sooner for a second change that merged during it', async () => {
      const { issueId, fixId } = await openFix();
      await observe(fixId);
      await decide((await pendingApproval('merge'))!, 'rejected');
      await db.transaction((tx) => queueTask(tx, { issueId, kind: 'fix', actor: ENGINEER }));
      const task = (await claimTask(db, { runnerId: RUNNER, engine: 'claude', kinds: ['fix'] }))!;
      await finishTask(db, task.id, {
        outcome: 'fixed',
        leaseToken: task.leaseToken,
        spentMicrousd: 1,
        result: fixResult(task.branch),
      });
      const [second] = await db.query<{ id: string }>(
        'select id from public.improvement_fixes where id <> $1::uuid',
        [fixId],
      );
      await observe(second!.id, live);
      expect(await issueStatus(db, issueId)).toBe('monitoring');

      const later = { mergeSha: sha('e'), mergedAt: '2026-12-26T10:30:00Z' };
      await observe(fixId, { ...MERGED, ...later });
      await endWatch();
      expect(await closeFinishedWatches(db)).toEqual({ resolved: 0 });
      await observe(fixId, { ...live, ...later });
      expect(await closeFinishedWatches(db)).toEqual({ resolved: 0 });
      const [row] = await db.query<{ again: boolean }>(
        'select monitor_until > now() as again from public.improvement_issues where id = $1::uuid',
        [issueId],
      );
      expect(row?.again).toBe(true);
      expect(await eventKinds(db, issueId)).toContain('watch_restarted');
    });
  });

  describe('a deployment', () => {
    const candidate = { commitSha: sha('c'), servingSha: sha('9'), onlyEngineChanges: true };

    async function mergedFix() {
      const made = await openFix();
      await observe(made.fixId, MERGED, candidate);
      return made;
    }

    it('starts only after the CEO approved exactly its commit', async () => {
      const { issueId, fixId } = await mergedFix();
      expect(await claimDeployment(db, RUNNER, randomUUID())).toBeNull();
      const approval = (await pendingApproval('deploy'))!;
      expect(approval).toMatchObject({ head_sha: sha('c'), risk_class: 'low' });
      await expect(
        decide(approval, 'approved', { mayApproveHigh: false, actor: ENGINEER }),
      ).rejects.toMatchObject({ name: 'ApprovalNeedsCeoError' });
      await decide(approval);

      const handed = await Promise.all([
        claimDeployment(db, RUNNER, randomUUID()),
        claimDeployment(db, 'two', randomUUID()),
      ]);
      const [deployment] = handed.filter((entry) => entry !== null);
      expect(handed.filter(Boolean)).toHaveLength(1);
      expect(deployment).toMatchObject({ commitSha: sha('c') });

      const body = {
        leaseToken: deployment!.leaseToken,
        state: 'verified' as const,
        previousSha: sha('9'),
        servingSha: sha('c'),
        evidence: 'The health answer names the commit.',
      };
      expect(await finishDeployment(db, deployment!.deploymentId, body)).toEqual({
        accepted: true,
        state: 'verified',
      });
      expect(await finishDeployment(db, deployment!.deploymentId, body)).toEqual({
        accepted: false,
        state: 'verified',
      });
      // Deployed is not live: the problem waits until the release is seen.
      expect(await issueStatus(db, issueId)).toBe('awaiting_deployment');
      expect(await eventKinds(db, issueId)).toContain('deployment_verified');
      expect(fixId).toBeTruthy();
    });

    it('does not believe a deployment that serves another commit', async () => {
      await mergedFix();
      await decide((await pendingApproval('deploy'))!);
      const deployment = (await claimDeployment(db, RUNNER, randomUUID()))!;
      expect(
        await finishDeployment(db, deployment.deploymentId, {
          leaseToken: deployment.leaseToken,
          state: 'verified',
          previousSha: null,
          servingSha: sha('9'),
          evidence: 'Deployed.',
        }),
      ).toEqual({ accepted: true, state: 'failed' });
    });

    it('stops the area after a rollback, and asks before the same commit is tried again', async () => {
      await setSetting(db, IMPROVEMENT_AUTO_DEPLOY_KEY, 'low');
      const { fixId } = await mergedFix();
      const deployment = (await claimDeployment(db, RUNNER, randomUUID()))!;
      expect(deployment.commitSha).toBe(sha('c'));
      await finishDeployment(db, deployment.deploymentId, {
        leaseToken: deployment.leaseToken,
        state: 'rolled_back',
        previousSha: sha('9'),
        servingSha: sha('9'),
        evidence: 'The health check failed.',
      });
      expect(
        await db.query('select 1 from public.improvement_area_pauses where closed_at is null'),
      ).toHaveLength(1);
      await observe(fixId, MERGED, candidate);
      const approval = (await pendingApproval('deploy'))!;
      expect(approval.reasons.join()).toContain('ended as rolled back');
      await decide(approval, 'rejected');
      await observe(fixId, MERGED, candidate);
      expect(await pendingApproval('deploy')).toBeUndefined();
      expect(await claimDeployment(db, RUNNER, randomUUID())).toBeNull();
    });

    it('needs the CEO again when the standing setting was lowered before a runner took it', async () => {
      await setSetting(db, IMPROVEMENT_AUTO_DEPLOY_KEY, 'low');
      await mergedFix();
      expect(await pendingApproval('deploy')).toBeUndefined();
      await setSetting(db, IMPROVEMENT_AUTO_DEPLOY_KEY, 'none');
      expect(await claimDeployment(db, RUNNER, randomUUID())).toBeNull();
      expect(await pendingApproval('deploy')).toBeDefined();
    });

    it('asks the CEO about commits nobody assessed, however low the fix was', async () => {
      await setSetting(db, IMPROVEMENT_AUTO_DEPLOY_KEY, 'low');
      const { fixId } = await openFix();
      await observe(fixId, { ...MERGED, headSha: sha('b') }, candidate);
      expect(await pendingApproval('deploy')).toMatchObject({ risk_class: 'high' });
      expect(await claimDeployment(db, RUNNER, randomUUID())).toBeNull();
    });

    it('ignores a commit this engine did not see merge', async () => {
      const { fixId } = await openFix();
      await observe(fixId, MERGED, { ...candidate, commitSha: sha('e') });
      expect(await db.query('select 1 from public.improvement_deployments')).toHaveLength(0);
    });

    it('asks about the newest commit when another fix merges before the answer', async () => {
      await mergedFix();
      const first = (await pendingApproval('deploy'))!;
      const next = await openFix();
      await observe(
        next.fixId,
        { ...MERGED, mergeSha: sha('e'), mergedAt: '2026-12-26T11:00:00Z' },
        { ...candidate, commitSha: sha('e') },
      );
      expect((await pendingApproval('deploy'))?.head_sha).toBe(sha('e'));
      await expect(decide(first)).rejects.toMatchObject({ name: 'ApprovalAlreadyDecidedError' });
    });

    it('keeps the newer question when a runner offers an older commit', async () => {
      const { fixId } = await mergedFix();
      const next = await openFix();
      const newer = { ...MERGED, mergeSha: sha('e'), mergedAt: '2026-12-26T10:30:00Z' };
      await observe(next.fixId, newer, { ...candidate, commitSha: sha('e') });
      const asked = (await pendingApproval('deploy'))!;
      expect(asked.head_sha).toBe(sha('e'));
      // The newest pull request could not be read this time, so this is the best it found.
      await observe(fixId, MERGED, candidate);
      expect((await pendingApproval('deploy'))?.id).toBe(asked.id);
      expect(await listWaitingForWeb(db)).toEqual([sha('e'), sha('c')]);
    });

    it('is handed to its runner again when the answer was lost, and to nobody else', async () => {
      await mergedFix();
      await decide((await pendingApproval('deploy'))!);
      const lease = randomUUID();
      const first = await claimDeployment(db, RUNNER, lease);
      expect(first).toMatchObject({ leaseToken: lease, commitSha: sha('c') });
      expect(await claimDeployment(db, RUNNER, lease)).toEqual(first);
      expect(await claimDeployment(db, RUNNER, randomUUID())).toBeNull();
      expect(await claimDeployment(db, 'two', lease)).toBeNull();
    });

    it('is over without a judgement when production held the commit already', async () => {
      const { issueId } = await mergedFix();
      await decide((await pendingApproval('deploy'))!);
      const deployment = (await claimDeployment(db, RUNNER, randomUUID()))!;
      expect(
        await finishDeployment(db, deployment.deploymentId, {
          leaseToken: deployment.leaseToken,
          state: 'already_live',
          previousSha: sha('d'),
          servingSha: sha('d'),
          evidence: 'Production serves a commit that holds it.',
        }),
      ).toEqual({ accepted: true, state: 'cancelled' });
      const [row] = await db.query<{ evidence: string }>(
        'select evidence from public.improvement_deployments',
      );
      expect(row?.evidence).toContain('holds it');
      expect(await eventKinds(db, issueId)).toContain('deployment_cancelled');
      expect(await db.query('select 1 from public.improvement_area_pauses')).toHaveLength(0);
    });

    it('does not put an older commit live once the fix is there another way', async () => {
      const { fixId } = await mergedFix();
      await decide((await pendingApproval('deploy'))!);
      await observe(fixId, {
        ...MERGED,
        releases: [
          { surface: 'web', state: 'released', version: null, commitSha: null, evidence: 'seen' },
        ],
      });
      expect(await claimDeployment(db, RUNNER, randomUUID())).toBeNull();
      const [row] = await db.query<{ state: string }>(
        'select state from public.improvement_deployments',
      );
      expect(row?.state).toBe('cancelled');
    });

    it('fails a deployment whose runner went silent', async () => {
      await mergedFix();
      await decide((await pendingApproval('deploy'))!);
      const deployment = (await claimDeployment(db, RUNNER, randomUUID()))!;
      expect(await reapExpiredDeployments(db)).toEqual({ expired: 0 });
      await db.execute(
        `update public.improvement_deployments set lease_expires_at = now() - interval '1 second'`,
      );
      expect(await reapExpiredDeployments(db)).toEqual({ expired: 1 });
      expect(
        await finishDeployment(db, deployment.deploymentId, {
          leaseToken: deployment.leaseToken,
          state: 'verified',
          previousSha: null,
          servingSha: sha('c'),
          evidence: 'late',
        }),
      ).toEqual({ accepted: false, state: 'failed' });
    });
  });

  it('hands out nothing and asks nobody while the engine is off', async () => {
    await setSetting(db, IMPROVEMENT_AUTO_MERGE_KEY, 'medium');
    await setSetting(db, IMPROVEMENT_AUTO_DEPLOY_KEY, 'low');
    const { issueId, fixId } = await openFix();
    await setLever(db, 'off');
    expect(await listWatchedFixes(db)).toEqual([]);
    await setSetting(db, IMPROVEMENT_AUTO_MERGE_KEY, 'none');
    await observe(fixId);
    expect(await pendingApproval('merge')).toBeUndefined();
    // What happened on the pull request is still a fact.
    await observe(fixId, MERGED, {
      commitSha: sha('c'),
      servingSha: sha('9'),
      onlyEngineChanges: true,
    });
    expect(await issueStatus(db, issueId)).toBe('awaiting_deployment');
    expect(await db.query('select 1 from public.improvement_deployments')).toHaveLength(0);
    expect(await claimDeployment(db, RUNNER, randomUUID())).toBeNull();
  });

  it('stores history once, takes a change, and survives the same record twice in a batch', async () => {
    const entry = {
      kind: 'commit' as const,
      ref: 'abc1234',
      title: 'fix(web): keep the picked model',
      body: 'Contact ada@example.com',
      state: 'merged' as const,
      commitSha: sha('a'),
      releasedOn: [] as never[],
    };
    expect(await storeHistory(db, [entry, entry])).toEqual({ changed: 1 });
    expect(await storeHistory(db, [entry])).toEqual({ changed: 0 });
    expect(await storeHistory(db, [{ ...entry, state: 'released', releasedOn: ['web'] }])).toEqual({
      changed: 1,
    });
    const [row] = await db.query<{ body: string; released_on: string[] }>(
      'select body, released_on from public.improvement_history',
    );
    expect(row?.released_on).toEqual(['web']);
    expect(row?.body).not.toContain('ada@example.com');
  });
});
