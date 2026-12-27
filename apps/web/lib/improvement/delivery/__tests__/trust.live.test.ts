// @vitest-environment node
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  IMPROVEMENT_AUTO_DEPLOY_KEY,
  IMPROVEMENT_AUTO_MERGE_KEY,
} from '@/features/admin/lib/settings-definitions';

import { claimTask, finishTask, queueTask } from '../../tasks';
import {
  ENGINEER,
  engineForEachTest,
  eventKinds,
  fixResult,
  issueStatus,
  seedIssue,
  seen,
  setSetting,
  sha,
  taskRow,
} from '../../tasks/__tests__/engine-fixtures';
import { engineDatabaseUrl } from '../../tasks/__tests__/private-database';
import { applyObservations, listWatchedFixes } from '../index';

import { MERGED, RUNNER, deliveryHelpers } from './delivery-helpers';

vi.mock('server-only', () => ({}));

const sourceUrl = engineDatabaseUrl();
const candidate = { commitSha: sha('c'), servingSha: sha('9'), onlyEngineChanges: true };

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL with the migrated schema, which ci.yml js-verify sets; what may merge is decided from rows a fake adapter does not have.
describe.skipIf(!sourceUrl)(
  'what a runner says is not believed by itself, on PostgreSQL',
  { timeout: 60_000 },
  () => {
    const engine = engineForEachTest(sourceUrl);
    const { decide, observe, openFix, pendingApproval } = deliveryHelpers(engine);
    let db: DatabaseAdapter;
    beforeEach(() => {
      db = engine.db;
    });

    const fixRow = async (fixId: string) => {
      const [row] = await db.query<{
        state: string;
        not_as_recorded: string | null;
        changed_files: string[];
        merged_outside: boolean;
        risk_class: string;
      }>(
        `select state, not_as_recorded, changed_files, merged_outside, risk_class
           from public.improvement_fixes where id = $1::uuid`,
        [fixId],
      );
      return row!;
    };

    describe('a pull request that is handed in', () => {
      async function handIn(url: string) {
        const issueId = await seedIssue(db, { status: 'ready_for_engineering' });
        await db.transaction((tx) => queueTask(tx, { issueId, kind: 'fix', actor: ENGINEER }));
        const task = (await claimTask(db, { runnerId: RUNNER, engine: 'claude', kinds: ['fix'] }))!;
        const outcome = await finishTask(db, task.id, {
          outcome: 'fixed',
          leaseToken: task.leaseToken,
          spentMicrousd: 0,
          result: fixResult(task.branch, { pullRequest: { number: 77, url } }),
        });
        return { outcome, reason: (await taskRow(db, task.id)).failure_reason };
      }

      it.each([
        'https://github.com/someone/else/pull/77',
        'https://github.com/acme/shop/pull/78',
        'https://github.com.example.test/acme/shop/pull/77',
        'https://github.com/acme/shop/pull/77?x=/',
        'https://example.test/acme/shop/pull/77',
      ])('is refused at %s', async (url) => {
        const { outcome, reason } = await handIn(url);
        expect(outcome.state).toBe('blocked');
        expect(reason).toContain('not one of the configured repository');
        expect(await db.query('select 1 from public.improvement_fixes')).toHaveLength(0);
      });

      it('is taken from the repository this server is set to, however it is spelt', async () => {
        expect((await handIn('https://github.com/Acme/Shop/pull/77')).outcome.state).toBe(
          'succeeded',
        );
      });

      it('is asked of nobody while the server is set to no repository', async () => {
        const issueId = await seedIssue(db, { status: 'ready_for_engineering' });
        await db.transaction((tx) => queueTask(tx, { issueId, kind: 'fix', actor: ENGINEER }));
        const ask = () =>
          claimTask(db, { runnerId: RUNNER, engine: 'claude', kinds: ['fix', 'investigate'] });
        for (const value of ['', 'shop', 'acme/shop/extra', 'https://github.com/acme/shop']) {
          vi.stubEnv('IMPROVEMENT_GITHUB_REPOSITORY', value);
          expect(await ask()).toBeNull();
        }
        vi.stubEnv('IMPROVEMENT_GITHUB_REPOSITORY', 'acme/shop');
        expect(await ask()).not.toBeNull();
      });
    });

    describe('a pull request that is not what its task handed in', () => {
      beforeEach(async () => {
        await setSetting(db, IMPROVEMENT_AUTO_MERGE_KEY, 'medium');
      });

      it.each([
        ['another branch', { headBranch: 'somebody/else' }, /another branch/],
        ['a fork', { headRepository: 'mallory/shop' }, /another repository/],
        ['a deleted fork', { headRepository: null }, /another repository/],
      ])('is not followed when it comes from %s', async (_name, over, reason) => {
        const { issueId, fixId } = await openFix();
        await observe(fixId, over);
        expect((await listWatchedFixes(db))[0]?.merge).toBeNull();
        expect(await pendingApproval('merge')).toBeUndefined();
        expect(await fixRow(fixId)).toMatchObject({
          state: 'closed',
          not_as_recorded: expect.stringMatching(reason),
        });
        expect(await issueStatus(db, issueId)).toBe('ready_for_engineering');
        // Even once somebody merged it, it proves nothing about this problem.
        await observe(fixId, { ...MERGED, ...over });
        expect(await issueStatus(db, issueId)).toBe('ready_for_engineering');
      });

      it.each([
        ['another file', ['apps/web/lib/billing/invoice.ts']],
        ['a file no agent may edit', ['.github/workflows/ci.yml']],
      ])('is merged by nobody here when it also holds %s', async (_name, more) => {
        const { fixId } = await openFix();
        const files = [...fixResult('x').changedFiles, ...more];
        await observe(fixId, { files });
        expect((await listWatchedFixes(db))[0]?.merge).toBeNull();
        expect(await pendingApproval('merge')).toBeUndefined();
        // Whoever looks sees what GitHub lists, with the risk that has.
        expect(await fixRow(fixId)).toMatchObject({ changed_files: files, risk_class: 'high' });
        expect((await fixRow(fixId)).not_as_recorded).not.toBeNull();
      });

      it.each([
        ['fewer files', fixResult('x').changedFiles.slice(0, 1)],
        ['no file', []],
        ['more than can be listed', null],
      ])('is merged by nobody here when GitHub lists %s', async (_name, files) => {
        const { fixId } = await openFix();
        await observe(fixId, { files });
        expect((await listWatchedFixes(db))[0]?.merge).toBeNull();
        expect(await pendingApproval('merge')).toBeUndefined();
      });

      it('takes back the question when that is found after it was put, and puts it again when it is right', async () => {
        await setSetting(db, IMPROVEMENT_AUTO_MERGE_KEY, 'none');
        const { fixId, issueId } = await openFix();
        await observe(fixId);
        const asked = (await pendingApproval('merge'))!;
        await observe(fixId, { files: ['apps/web/app/page.tsx'] });
        expect(await pendingApproval('merge')).toBeUndefined();
        expect(await eventKinds(db, issueId)).toContain('fix_not_as_recorded');
        await observe(fixId);
        expect((await pendingApproval('merge'))?.id).not.toBe(asked.id);
        expect(await pendingApproval('merge')).toBeDefined();
      });

      it('tells the runner the files the merge was allowed for', async () => {
        const { fixId } = await openFix();
        await observe(fixId);
        expect((await listWatchedFixes(db))[0]?.merge).toEqual({
          headSha: sha('a'),
          files: fixResult('x').changedFiles,
        });
      });
    });

    describe('the kind a problem has now', () => {
      const makeSecurity = () =>
        db.execute(`update public.improvement_issues set kind = 'security'`);

      it('stops a merge the standing setting allowed, and asks the CEO', async () => {
        await setSetting(db, IMPROVEMENT_AUTO_MERGE_KEY, 'medium');
        const { fixId } = await openFix();
        await observe(fixId);
        expect((await listWatchedFixes(db))[0]?.merge).not.toBeNull();
        await makeSecurity();
        expect((await listWatchedFixes(db))[0]?.merge).toBeNull();
        await observe(fixId);
        expect(await pendingApproval('merge')).toMatchObject({ risk_class: 'high' });
      });

      it('takes a waiting question away from everybody else', async () => {
        const { fixId } = await openFix();
        await observe(fixId);
        const approval = (await pendingApproval('merge'))!;
        expect(approval.risk_class).toBe('low');
        await makeSecurity();
        await expect(decide(approval, 'approved', { mayApproveHigh: false })).rejects.toMatchObject(
          { name: 'ApprovalNeedsCeoError' },
        );
        // Decided by the CEO, it holds, and is not asked a second time.
        await decide(approval);
        await observe(fixId);
        expect(await pendingApproval('merge')).toBeUndefined();
        expect((await listWatchedFixes(db))[0]?.merge).not.toBeNull();
      });

      it('undoes an answer an engineer gave while it was an ordinary problem', async () => {
        const { fixId } = await openFix();
        await observe(fixId);
        await decide((await pendingApproval('merge'))!, 'approved', {
          mayApproveHigh: false,
          actor: ENGINEER,
        });
        await makeSecurity();
        expect((await listWatchedFixes(db))[0]?.merge).toBeNull();
        await observe(fixId);
        expect(await pendingApproval('merge')).toMatchObject({ risk_class: 'high' });
      });

      it('stops a deployment under the standing setting', async () => {
        await setSetting(db, IMPROVEMENT_AUTO_DEPLOY_KEY, 'low');
        const { fixId } = await openFix();
        await observe(fixId);
        await observe(fixId, MERGED);
        await makeSecurity();
        await observe(fixId, MERGED, candidate);
        expect(await pendingApproval('deploy')).toMatchObject({ risk_class: 'high' });
      });
    });

    describe('a merge', () => {
      it('is one of ours when it was watched and is the commit on record', async () => {
        const { fixId } = await openFix();
        await observe(fixId);
        await observe(fixId, MERGED, candidate);
        expect((await fixRow(fixId)).merged_outside).toBe(false);
        expect(await pendingApproval('deploy')).toMatchObject({ risk_class: 'low' });
      });

      it('is stored as made outside when nobody was asked to watch it', async () => {
        const { fixId, task } = await openFix();
        await applyObservations(db, {
          runnerId: RUNNER,
          fixes: [
            seen({ id: fixId, branch: task.branch, files: fixResult('x').changedFiles }, MERGED),
          ],
          deployCandidate: candidate,
        });
        expect(await fixRow(fixId)).toMatchObject({ state: 'merged', merged_outside: true });
        expect(await pendingApproval('deploy')).toMatchObject({ risk_class: 'high' });
      });

      it('is stored as made outside when its commit was never seen before', async () => {
        const { fixId, issueId } = await openFix();
        await observe(fixId);
        await observe(fixId, { ...MERGED, headSha: sha('b') });
        expect((await fixRow(fixId)).merged_outside).toBe(true);
        // It did merge, so its release is followed like any other.
        expect(await issueStatus(db, issueId)).toBe('awaiting_deployment');
      });

      it('is never dated later than now, so a true one can always follow it', async () => {
        const { fixId } = await openFix();
        await observe(fixId, { ...MERGED, mergedAt: '2999-01-01T00:00:00Z' });
        const [row] = await db.query<{ sane: boolean }>(
          'select merged_at <= now() as sane from public.improvement_fixes where id = $1::uuid',
          [fixId],
        );
        expect(row?.sane).toBe(true);
      });
    });

    it('takes observations only from a runner that asked for something lately', async () => {
      const { fixId, task } = await openFix();
      const send = (runnerId: string) =>
        applyObservations(db, {
          runnerId,
          fixes: [seen({ id: fixId, branch: task.branch, files: [] }, MERGED)],
          deployCandidate: null,
        });
      await expect(send('never-seen')).rejects.toMatchObject({ name: 'RunnerNotSeenError' });
      await db.execute(
        `update public.improvement_runners set last_seen_at = now() - interval '1 hour'`,
      );
      await expect(send(RUNNER)).rejects.toMatchObject({ name: 'RunnerNotSeenError' });
      expect((await fixRow(fixId)).state).toBe('open');
    });
  },
);
