// @vitest-environment node
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  IMPROVEMENT_AUTO_DEPLOY_KEY,
  IMPROVEMENT_AUTO_MERGE_KEY,
} from '@/features/admin/lib/settings-definitions';

import {
  ENGINEER,
  engineForEachTest,
  eventKinds,
  issueStatus,
  setLever,
  setSetting,
  sha,
} from '../../tasks/__tests__/engine-fixtures';
import { engineDatabaseUrl } from '../../tasks/__tests__/private-database';
import {
  claimDeployment,
  finishDeployment,
  listWatchedFixes,
  reapExpiredDeployments,
  storeHistory,
} from '../index';

import { MERGED, RUNNER, deliveryHelpers } from './delivery-helpers';

vi.mock('server-only', () => ({}));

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

  describe('a deployment', () => {
    const candidate = { commitSha: sha('c'), servingSha: sha('9'), onlyEngineChanges: true };

    async function mergedFix() {
      const made = await openFix();
      await observe(made.fixId, MERGED, candidate);
      return made;
    }

    it('starts only after the CEO approved exactly its commit', async () => {
      const { issueId, fixId } = await mergedFix();
      expect(await claimDeployment(db, RUNNER)).toBeNull();
      const approval = (await pendingApproval('deploy'))!;
      expect(approval).toMatchObject({ head_sha: sha('c'), risk_class: 'low' });
      await expect(
        decide(approval, 'approved', { mayApproveHigh: false, actor: ENGINEER }),
      ).rejects.toMatchObject({ name: 'ApprovalNeedsCeoError' });
      await decide(approval);

      const handed = await Promise.all([claimDeployment(db, RUNNER), claimDeployment(db, 'two')]);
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
      const deployment = (await claimDeployment(db, RUNNER))!;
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
      const deployment = (await claimDeployment(db, RUNNER))!;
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
      expect(await claimDeployment(db, RUNNER)).toBeNull();
    });

    it('needs the CEO again when the standing setting was lowered before a runner took it', async () => {
      await setSetting(db, IMPROVEMENT_AUTO_DEPLOY_KEY, 'low');
      await mergedFix();
      expect(await pendingApproval('deploy')).toBeUndefined();
      await setSetting(db, IMPROVEMENT_AUTO_DEPLOY_KEY, 'none');
      expect(await claimDeployment(db, RUNNER)).toBeNull();
      expect(await pendingApproval('deploy')).toBeDefined();
    });

    it('asks the CEO about commits nobody assessed, however low the fix was', async () => {
      await setSetting(db, IMPROVEMENT_AUTO_DEPLOY_KEY, 'low');
      const { fixId } = await openFix();
      await observe(fixId, { ...MERGED, headSha: sha('b') }, candidate);
      expect(await pendingApproval('deploy')).toMatchObject({ risk_class: 'high' });
      expect(await claimDeployment(db, RUNNER)).toBeNull();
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

    it('does not put an older commit live once the fix is there another way', async () => {
      const { fixId } = await mergedFix();
      await decide((await pendingApproval('deploy'))!);
      await observe(fixId, {
        ...MERGED,
        releases: [
          { surface: 'web', state: 'released', version: null, commitSha: null, evidence: 'seen' },
        ],
      });
      expect(await claimDeployment(db, RUNNER)).toBeNull();
      const [row] = await db.query<{ state: string }>(
        'select state from public.improvement_deployments',
      );
      expect(row?.state).toBe('cancelled');
    });

    it('fails a deployment whose runner went silent', async () => {
      await mergedFix();
      await decide((await pendingApproval('deploy'))!);
      const deployment = (await claimDeployment(db, RUNNER))!;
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
    expect(await claimDeployment(db, RUNNER)).toBeNull();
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
