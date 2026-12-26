import type { FixResult, RunnerTask } from '@agiworkforce/cloud-contracts/improvement';

import type { IssueActor } from '../../issue-service';
import { claimTask, finishTask, queueTask, recordRunnerSeen } from '../../tasks';
import {
  CEO,
  ENGINEER,
  fixResult,
  seedIssue,
  seen,
  sha,
  type Engine,
} from '../../tasks/__tests__/engine-fixtures';
import { applyObservations, decideApproval, listWatchedFixes } from '../index';

export const RUNNER = 'runner-one';
export const MERGED = {
  state: 'merged' as const,
  mergeSha: sha('c'),
  mergedAt: '2026-12-26T10:00:00Z',
};

export type Observation = NonNullable<Parameters<typeof seen>[1]>;
type Candidate = Parameters<typeof applyObservations>[1]['deployCandidate'];

/** A change on its way to people, moved along the way a runner and staff move it. */
export function deliveryHelpers(engine: Engine) {
  /** One pass of a runner: it asks what to watch, and hands in what it read. */
  async function observe(
    fixId: string,
    over: Observation = {},
    deployCandidate: Candidate = null,
    runnerId = RUNNER,
  ): Promise<void> {
    await recordRunnerSeen(engine.db, { runnerId, engine: 'claude' });
    await listWatchedFixes(engine.db);
    const [fix] = await engine.db.query<{ id: string; branch: string; files: string[] }>(
      'select id, branch, reported_files as files from public.improvement_fixes where id = $1::uuid',
      [fixId],
    );
    await applyObservations(engine.db, { runnerId, fixes: [seen(fix!, over)], deployCandidate });
  }

  /** An agent's change with its pull request open, made the way a runner makes it. */
  async function openFix(
    seed: Parameters<typeof seedIssue>[1] = {},
    result: Partial<FixResult> = {},
  ): Promise<{ issueId: string; fixId: string; task: RunnerTask }> {
    const issueId = await seedIssue(engine.db, { status: 'ready_for_engineering', ...seed });
    await engine.db.transaction((tx) => queueTask(tx, { issueId, kind: 'fix', actor: ENGINEER }));
    const task = await claimTask(engine.db, { runnerId: RUNNER, engine: 'claude', kinds: ['fix'] });
    const outcome = await finishTask(engine.db, task!.id, {
      outcome: 'fixed',
      leaseToken: task!.leaseToken,
      spentMicrousd: 10,
      result: fixResult(task!.branch, result),
    });
    if (outcome.state !== 'succeeded') throw new Error(`The fix was not taken: ${outcome.state}`);
    const [fix] = await engine.db.query<{ id: string }>(
      'select id from public.improvement_fixes where issue_id = $1::uuid order by created_at desc limit 1',
      [issueId],
    );
    return { issueId, fixId: fix!.id, task: task! };
  }

  async function pendingApproval(action: string) {
    const [row] = await engine.db.query<{
      id: string;
      head_sha: string;
      risk_class: string;
      reasons: string[];
    }>(
      `select id, head_sha, risk_class, reasons from public.improvement_approvals
        where action = $1 and state = 'pending'`,
      [action],
    );
    return row;
  }

  const decide = (
    approval: { id: string; head_sha: string },
    decision: 'approved' | 'rejected' = 'approved',
    over: { actor?: IssueActor; mayApproveHigh?: boolean; headSha?: string } = {},
  ) =>
    engine.db.transaction((tx) =>
      decideApproval(tx, {
        approvalId: approval.id,
        decision,
        headSha: over.headSha ?? approval.head_sha,
        actor: over.actor ?? CEO,
        mayApproveHigh: over.mayApproveHigh ?? true,
      }),
    );

  /** A merged fix the web app serves. */
  async function releasedFix(seed: Parameters<typeof seedIssue>[1] = {}) {
    const made = await openFix(seed);
    await observe(made.fixId, MERGED);
    await observe(made.fixId, {
      ...MERGED,
      releases: [
        {
          surface: 'web',
          state: 'released',
          version: null,
          commitSha: sha('d'),
          evidence: 'health',
        },
      ],
    });
    return made;
  }

  return { observe, openFix, pendingApproval, decide, releasedFix };
}
