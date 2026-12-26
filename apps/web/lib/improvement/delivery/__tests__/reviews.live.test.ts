// @vitest-environment node
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IMPROVEMENT_AUTO_MERGE_KEY } from '@/features/admin/lib/settings-definitions';

import { lockIssue, transitionIssue } from '../../issue-service';
import { queueTask } from '../../tasks';
import {
  ENGINEER,
  engineForEachTest,
  eventKinds,
  issueStatus,
  setSetting,
  sha,
} from '../../tasks/__tests__/engine-fixtures';
import { engineDatabaseUrl } from '../../tasks/__tests__/private-database';
import { listWatchedFixes } from '../index';

import { MERGED, deliveryHelpers } from './delivery-helpers';

vi.mock('server-only', () => ({}));

const sourceUrl = engineDatabaseUrl();

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL with the migrated schema, which ci.yml js-verify sets; approvals, events and partial unique keys are the behaviour under test and a fake adapter has none.
describe.skipIf(!sourceUrl)(
  'an open pull request that does not go the straight way, on PostgreSQL',
  { timeout: 60_000 },
  () => {
    const engine = engineForEachTest(sourceUrl);
    const { decide, observe, openFix, pendingApproval } = deliveryHelpers(engine);
    let db: DatabaseAdapter;
    beforeEach(() => {
      db = engine.db;
    });
    const watched = async () => (await listWatchedFixes(db))[0];

    /** Allowed, asked for, and then dropped by the queue. */
    async function givenBack() {
      await setSetting(db, IMPROVEMENT_AUTO_MERGE_KEY, 'low');
      const made = await openFix();
      await observe(made.fixId);
      expect((await watched())?.merge).not.toBeNull();
      await observe(made.fixId, { mergeRequested: true });
      expect(await watched()).toMatchObject({ merge: null, mergeRequested: true });
      await observe(made.fixId, { queued: true });
      expect(await pendingApproval('merge')).toBeUndefined();
      await observe(made.fixId, { queued: false });
      return made;
    }

    describe('a merge the queue gave back', () => {
      it('is not asked for again, and a person is asked once', async () => {
        const { issueId, fixId } = await givenBack();
        const [row] = await db.query<{ stuck: boolean }>(
          'select merge_stuck_at is not null as stuck from public.improvement_fixes',
        );
        expect(row?.stuck).toBe(true);
        for (let pass = 0; pass < 3; pass += 1) {
          expect((await watched())?.merge).toBeNull();
          await observe(fixId, { queued: false });
        }
        const kinds = await eventKinds(db, issueId);
        expect(kinds.filter((kind) => kind === 'merge_stuck')).toHaveLength(1);
        expect(kinds.filter((kind) => kind === 'merge_requested')).toHaveLength(1);
        expect(kinds.filter((kind) => kind === 'approval_requested')).toHaveLength(1);
        expect((await pendingApproval('merge'))?.reasons.join()).toContain('gave this commit back');
      });

      it('is asked for once more after a person approved it again', async () => {
        const { fixId } = await givenBack();
        await decide((await pendingApproval('merge'))!);
        expect((await watched())?.merge).toMatchObject({ headSha: sha('a') });
        await observe(fixId, { mergeRequested: true });
        await observe(fixId, { queued: false });
        expect((await watched())?.merge).toBeNull();
        expect(await pendingApproval('merge')).toBeDefined();
      });

      it('starts afresh with a new commit', async () => {
        const { fixId } = await givenBack();
        await observe(fixId, { headSha: sha('b') });
        expect(await watched()).toMatchObject({ headSha: sha('b'), mergeRequested: false });
        await decide((await pendingApproval('merge'))!);
        expect((await watched())?.merge).toMatchObject({ headSha: sha('b') });
      });

      it('is forgotten when somebody queues it by hand and it merges', async () => {
        const { fixId, issueId } = await givenBack();
        await observe(fixId, { queued: true });
        await observe(fixId, MERGED);
        const [row] = await db.query<{ merge_stuck_at: string | null }>(
          'select merge_stuck_at from public.improvement_fixes',
        );
        expect(row?.merge_stuck_at).toBeNull();
        expect(await issueStatus(db, issueId)).toBe('awaiting_deployment');
      });

      it('is not read into a look somebody else took before the merge was asked for', async () => {
        await setSetting(db, IMPROVEMENT_AUTO_MERGE_KEY, 'low');
        const { fixId } = await openFix();
        await observe(fixId, { readAt: '2026-12-26T10:00:00.000Z' });
        await observe(fixId, { mergeRequested: true, readAt: '2026-12-26T10:00:05.000Z' });
        await observe(fixId, { queued: false, readAt: '2026-12-26T10:00:04.000Z' }, null, 'slow');
        expect(await pendingApproval('merge')).toBeUndefined();
      });
    });

    describe('a pull request that was closed', () => {
      it('is still looked at, and decided about when it is opened again', async () => {
        const { issueId, fixId } = await openFix();
        await observe(fixId);
        await observe(fixId, { state: 'closed' });
        expect(await issueStatus(db, issueId)).toBe('ready_for_engineering');
        expect((await watched())?.fixId).toBe(fixId);
        await observe(fixId, { state: 'closed' });
        expect(await issueStatus(db, issueId)).toBe('ready_for_engineering');

        await observe(fixId);
        expect(await issueStatus(db, issueId)).toBe('awaiting_approval');
        expect(await pendingApproval('merge')).toBeDefined();
        await observe(fixId, { state: 'closed' });
        await observe(fixId, MERGED);
        expect(await issueStatus(db, issueId)).toBe('awaiting_deployment');
      });

      it('is left alone once its problem is closed', async () => {
        const { issueId, fixId } = await openFix();
        await observe(fixId, { state: 'closed' });
        await db.execute(
          `update public.improvement_issues set status = 'not_planned' where id = $1::uuid`,
          [issueId],
        );
        expect(await listWatchedFixes(db)).toEqual([]);
      });
    });

    describe('a person who said no', () => {
      it('is asked again about a new commit, and never about the old one', async () => {
        const { issueId, fixId } = await openFix();
        await observe(fixId);
        await decide((await pendingApproval('merge'))!, 'rejected');
        await observe(fixId);
        expect(await issueStatus(db, issueId)).toBe('ready_for_engineering');
        expect(await pendingApproval('merge')).toBeUndefined();

        await observe(fixId, { headSha: sha('b') });
        expect(await issueStatus(db, issueId)).toBe('awaiting_approval');
        expect((await pendingApproval('merge'))?.head_sha).toBe(sha('b'));
      });

      it('takes the question back with the problem', async () => {
        const { issueId, fixId } = await openFix();
        await observe(fixId);
        const approval = (await pendingApproval('merge'))!;
        await db.transaction(async (tx) => {
          await lockIssue(tx, issueId);
          await transitionIssue(tx, {
            issueId,
            to: 'ready_for_engineering',
            actor: ENGINEER,
            note: 'One more look.',
          });
        });
        // It can no longer be approved into nothing, before a runner looks and after.
        await expect(decide(approval)).rejects.toMatchObject({
          name: 'ApprovalCommitChangedError',
        });
        await observe(fixId);
        expect(await pendingApproval('merge')).toBeUndefined();
        expect(await issueStatus(db, issueId)).toBe('ready_for_engineering');
      });

      it('is not overruled while another fix they started waits', async () => {
        const { issueId, fixId } = await openFix();
        await observe(fixId, { state: 'closed' });
        await db.transaction((tx) => queueTask(tx, { issueId, kind: 'fix', actor: ENGINEER }));
        await observe(fixId);
        expect(await issueStatus(db, issueId)).toBe('ready_for_engineering');
      });
    });
  },
);
