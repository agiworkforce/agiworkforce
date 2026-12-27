// @vitest-environment node
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  IMPROVEMENT_AUTONOMY_KEY,
  IMPROVEMENT_AUTO_MERGE_KEY,
} from '@/features/admin/lib/settings-definitions';

import { updateAgent } from '../../agents';
import { ENGINE_ACTOR, type IssueActor } from '../../issue-service';
import { claimTask, finishTask, planTasks, queueTask } from '../../tasks';
import {
  CEO,
  ENGINEER,
  engineForEachTest,
  eventKinds,
  fixResult,
  issueStatus,
  pullRequestUrl,
  seedIssue,
  setSetting,
  sha,
  taskRow,
} from '../../tasks/__tests__/engine-fixtures';
import { engineDatabaseUrl } from '../../tasks/__tests__/private-database';
import { closeFinishedWatches, listWatchedFixes, pauseArea, resumeArea } from '../index';

import { MERGED, RUNNER, deliveryHelpers, type Observation } from './delivery-helpers';

vi.mock('server-only', () => ({}));
type AttainmentModule = typeof import('@/lib/server/slo/attainment');
const { burning } = vi.hoisted(() => ({
  burning: vi.fn(async () => ({
    alerts: [] as { id: string; severity: string }[],
    failed: [] as { id: string; error: string }[],
  })),
}));
vi.mock('@/lib/server/slo/attainment', async (importOriginal) => ({
  ...(await importOriginal<AttainmentModule>()),
  evaluateBurnRates: burning,
}));

const sourceUrl = engineDatabaseUrl();
const AS_HANDED_IN = { headSha: sha('a'), files: fixResult('x').changedFiles };

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL with the migrated schema, which ci.yml js-verify sets; row locks, partial unique keys and constraints are the behaviour under test and a fake adapter has none.
describe.skipIf(!sourceUrl)(
  'pull requests and approvals on PostgreSQL',
  { timeout: 60_000 },
  () => {
    const engine = engineForEachTest(sourceUrl);
    const { decide, observe, openFix, pendingApproval } = deliveryHelpers(engine);
    let db: DatabaseAdapter;
    beforeEach(() => {
      db = engine.db;
      burning.mockResolvedValue({ alerts: [], failed: [] });
    });

    async function snapshot() {
      const tables = [
        'improvement_issue_events',
        'improvement_approvals',
        'improvement_fix_releases',
        'improvement_deployments',
        'improvement_area_pauses',
      ];
      const parts = await Promise.all(
        tables.map((table) =>
          db.query(`select to_jsonb(t) - 'updated_at' as row from public.${table} t order by 1`),
        ),
      );
      const issues = await db.query(
        `select to_jsonb(i) - 'updated_at' as row from public.improvement_issues i order by 1`,
      );
      const fixes = await db.query(
        `select to_jsonb(f) - 'updated_at' - 'observed_at' as row from public.improvement_fixes f order by 1`,
      );
      return JSON.stringify([...parts, issues, fixes]);
    }

    describe('a pull request', () => {
      it('follows a fix from its pull request to resolved, once per step', async () => {
        const { issueId, fixId } = await openFix();
        expect(await issueStatus(db, issueId)).toBe('pull_request_open');

        await observe(fixId, { checks: 'pending' });
        expect(await pendingApproval('merge')).toBeUndefined();
        await observe(fixId);
        expect(await issueStatus(db, issueId)).toBe('awaiting_approval');
        const approval = (await pendingApproval('merge'))!;
        expect(approval.reasons).toContain('every merge needs approval');
        await decide(approval, 'approved', { mayApproveHigh: false, actor: ENGINEER });
        expect((await listWatchedFixes(db))[0]?.merge).toEqual(AS_HANDED_IN);

        await observe(fixId, { mergeRequested: true });
        await observe(fixId, MERGED);
        expect(await issueStatus(db, issueId)).toBe('awaiting_deployment');
        await observe(fixId, {
          ...MERGED,
          releases: [
            {
              surface: 'web',
              state: 'released',
              version: '1',
              commitSha: sha('d'),
              evidence: 'seen',
            },
          ],
        });
        expect(await issueStatus(db, issueId)).toBe('monitoring');

        expect(await closeFinishedWatches(db)).toEqual({ resolved: 0 });
        await db.execute(
          `update public.improvement_issues set monitor_until = now() - interval '1 minute'`,
        );
        burning.mockResolvedValueOnce({
          alerts: [{ id: 'chat', severity: 'critical' }],
          failed: [],
        });
        expect(await closeFinishedWatches(db)).toEqual({ resolved: 0 });
        burning.mockResolvedValueOnce({ alerts: [], failed: [{ id: 'chat', error: 'timed out' }] });
        expect(await closeFinishedWatches(db)).toEqual({ resolved: 0 });
        expect(await closeFinishedWatches(db)).toEqual({ resolved: 1 });
        expect(await issueStatus(db, issueId)).toBe('resolved');
      });

      it('changes nothing when the same observation comes again', async () => {
        const { fixId } = await openFix();
        const steps: Observation[] = [
          {},
          { headSha: sha('b') },
          { ...MERGED, headSha: sha('b') },
          {
            ...MERGED,
            headSha: sha('b'),
            releases: [
              {
                surface: 'web',
                state: 'released',
                version: null,
                commitSha: null,
                evidence: 'seen',
              },
            ],
          },
          {
            ...MERGED,
            headSha: sha('b'),
            releases: [
              {
                surface: 'web',
                state: 'waiting',
                version: null,
                commitSha: null,
                evidence: 'gone',
              },
            ],
          },
        ];
        for (const change of steps) {
          const step = { ...change, readAt: new Date().toISOString() };
          await observe(fixId, step);
          const once = await snapshot();
          await observe(fixId, step);
          await Promise.all([observe(fixId, step), observe(fixId, step)]);
          expect(await snapshot()).toBe(once);
        }
      });

      it('believes a merge only with its commit', async () => {
        const { issueId, fixId } = await openFix();
        await observe(fixId, { state: 'merged' });
        expect(await issueStatus(db, issueId)).toBe('pull_request_open');
      });

      it('goes back to engineering when somebody closes it, and is not tried again alone', async () => {
        await setSetting(db, IMPROVEMENT_AUTONOMY_KEY, 'fix');
        const { issueId, fixId } = await openFix();
        await observe(fixId);
        await observe(fixId, { state: 'closed' });
        expect(await issueStatus(db, issueId)).toBe('ready_for_engineering');
        expect(await pendingApproval('merge')).toBeUndefined();
        expect(await planTasks(db)).toEqual({ queued: 0 });
      });

      it('follows a change a person merged by hand after refusing it', async () => {
        const { issueId, fixId } = await openFix();
        await observe(fixId);
        await decide((await pendingApproval('merge'))!, 'rejected');
        expect(await issueStatus(db, issueId)).toBe('ready_for_engineering');
        expect((await listWatchedFixes(db))[0]?.merge).toBeNull();
        await observe(fixId, MERGED);
        expect(await issueStatus(db, issueId)).toBe('awaiting_deployment');
      });

      it('belongs to one problem only', async () => {
        const first = await openFix();
        const [row] = await db.query<{ pull_request_number: number }>(
          'select pull_request_number from public.improvement_fixes where id = $1::uuid',
          [first.fixId],
        );
        const issueId = await seedIssue(db, { status: 'ready_for_engineering' });
        await db.transaction((tx) => queueTask(tx, { issueId, kind: 'fix', actor: ENGINEER }));
        const task = (await claimTask(db, { runnerId: RUNNER, engine: 'claude', kinds: ['fix'] }))!;
        const outcome = await finishTask(db, task.id, {
          outcome: 'fixed',
          leaseToken: task.leaseToken,
          spentMicrousd: 0,
          result: fixResult(task.branch, {
            pullRequest: {
              number: row!.pull_request_number,
              url: pullRequestUrl(row!.pull_request_number),
            },
          }),
        });
        expect(outcome.state).toBe('blocked');
        expect((await taskRow(db, task.id)).failure_reason).toContain('already belongs');
      });
    });

    describe('an approval', () => {
      it('holds for one commit, and a new one needs a new answer', async () => {
        const { issueId, fixId } = await openFix();
        await observe(fixId);
        await decide((await pendingApproval('merge'))!);
        await observe(fixId, { headSha: sha('b'), checks: 'pending' });
        expect(await issueStatus(db, issueId)).toBe('pull_request_open');
        expect((await listWatchedFixes(db))[0]).toMatchObject({ headSha: sha('b'), merge: null });
        const [old] = await db.query<{ state: string; decided_by: string | null }>(
          'select state, decided_by from public.improvement_approvals',
        );
        expect(old).toEqual({ state: 'superseded', decided_by: null });

        await observe(fixId, { headSha: sha('b') });
        const next = (await pendingApproval('merge'))!;
        // Nobody assessed what the new commit holds, so it is not the engineer's to allow.
        expect(next).toMatchObject({ head_sha: sha('b'), risk_class: 'high' });
        await expect(decide(next, 'approved', { mayApproveHigh: false })).rejects.toMatchObject({
          name: 'ApprovalNeedsCeoError',
        });
        expect(await eventKinds(db, issueId)).toContain('approval_superseded');
      });

      it('refuses a person who was shown another commit', async () => {
        const { fixId } = await openFix();
        await observe(fixId);
        const approval = (await pendingApproval('merge'))!;
        await expect(decide(approval, 'approved', { headSha: sha('f') })).rejects.toMatchObject({
          name: 'ApprovalCommitChangedError',
        });
        await observe(fixId, { headSha: sha('b') });
        await expect(decide(approval)).rejects.toMatchObject({
          name: 'ApprovalAlreadyDecidedError',
        });
      });

      it.each<IssueActor>([
        ENGINE_ACTOR,
        { kind: 'agent', id: 'software_engineer' },
        { kind: 'runner', id: RUNNER },
      ])('is never given by $kind', async (actor) => {
        const { fixId } = await openFix();
        await observe(fixId);
        await expect(
          decide((await pendingApproval('merge'))!, 'approved', { actor }),
        ).rejects.toMatchObject({ name: 'ApprovalNeedsPersonError' });
      });

      it('is decided once when two people answer at the same moment', async () => {
        const { fixId } = await openFix();
        await observe(fixId);
        const approval = (await pendingApproval('merge'))!;
        const answers = await Promise.allSettled([
          decide(approval, 'approved'),
          decide(approval, 'rejected'),
        ]);
        expect(answers.filter((answer) => answer.status === 'fulfilled')).toHaveLength(1);
      });

      it('is not needed for a low-risk proven change under the limit, until its area is stopped', async () => {
        await setSetting(db, IMPROVEMENT_AUTO_MERGE_KEY, 'low');
        const { fixId } = await openFix();
        await observe(fixId);
        expect(await pendingApproval('merge')).toBeUndefined();
        expect((await listWatchedFixes(db))[0]?.merge).toEqual(AS_HANDED_IN);

        await db.transaction((tx) =>
          pauseArea(tx, { area: 'composer', reason: 'Stopped', actor: CEO }),
        );
        expect((await listWatchedFixes(db))[0]?.merge).toBeNull();
        await expect(
          db.transaction((tx) => resumeArea(tx, { area: 'composer', actor: ENGINE_ACTOR })),
        ).rejects.toMatchObject({ name: 'ApprovalNeedsPersonError' });
        await db.transaction((tx) => resumeArea(tx, { area: 'composer', actor: CEO }));
        expect((await listWatchedFixes(db))[0]?.merge).not.toBeNull();

        await db.transaction((tx) =>
          updateAgent(tx, {
            key: 'release_watcher',
            change: { expectedVersion: 0, enabled: false },
            actorUserId: 'user_ceo',
          }),
        );
        expect((await listWatchedFixes(db))[0]).toMatchObject({ fixId, merge: null });
      });

      it('is needed for a high-risk change under any limit', async () => {
        await setSetting(db, IMPROVEMENT_AUTO_MERGE_KEY, 'medium');
        const { fixId } = await openFix({}, { changedFiles: ['apps/web/lib/server/settings.ts'] });
        await observe(fixId);
        expect(await pendingApproval('merge')).toMatchObject({ risk_class: 'high' });
        expect((await listWatchedFixes(db))[0]?.merge).toBeNull();
      });
    });
  },
);
