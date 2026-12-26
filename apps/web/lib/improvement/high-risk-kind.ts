import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { ImprovementIssueKind } from '@agiworkforce/cloud-contracts/improvement';
import { isHighRiskKind } from '@agiworkforce/cloud-contracts/improvement-risk';

import { ImprovementCapabilityError, type HoldsCapability } from './capability';
import { supersedeApprovals } from './delivery/approvals';
import {
  recordIssueEvent,
  settleAnsweredQuestions,
  type IssueActor,
  type IssueRecord,
} from './issue-service';

/**
 * A problem about security, accounts or money: who may take one out of that, and what follows
 * when one turns out to be one. The kind decides who must approve a fix, so every way out of
 * it needs what the direct edit needs, and none is quieter than another.
 */

/** Asks for the capability when high-risk work would go on, or end, as something else. */
export function assertMayLeaveHighRisk(
  move: {
    readonly from: readonly (ImprovementIssueKind | null | undefined)[];
    /** The kind it goes on as, or null when it ends there. */
    readonly to: ImprovementIssueKind | null;
  },
  holds: HoldsCapability,
): void {
  if (move.to !== null && isHighRiskKind(move.to)) return;
  if (!move.from.some((kind) => kind != null && isHighRiskKind(kind))) return;
  if (!holds('improvement.approve_high')) {
    throw new ImprovementCapabilityError('improvement.approve_high');
  }
}

/** What was approved, or asked, about a fix while its problem looked harmless no longer holds. */
export async function endApprovalsAtLowerRisk(
  tx: DatabaseAdapter,
  issueId: string,
  actor: IssueActor,
): Promise<void> {
  await supersedeApprovals(
    tx,
    { action: 'merge', issueId },
    'The problem turned out to be about security, accounts or money, so its fix needs the CEO.',
    actor,
  );
}

/** Makes an ordinary problem a high-risk one because a report of it says so. The row is locked. */
export async function raiseToHighRisk(
  tx: DatabaseAdapter,
  input: { issue: IssueRecord; kind: ImprovementIssueKind; reportId: string; actor: IssueActor },
): Promise<IssueRecord> {
  const { issue, kind, actor } = input;
  await tx.execute(
    `update public.improvement_issues set kind = $2, version = version + 1 where id = $1::uuid`,
    [issue.id, kind],
  );
  await recordIssueEvent(tx, {
    issueId: issue.id,
    kind: 'kind_raised',
    actor,
    note: 'A further report shows that it is about security, accounts or money.',
    detail: { reportId: input.reportId, from: issue.kind, to: kind },
  });
  await endApprovalsAtLowerRisk(tx, issue.id, actor);
  await settleAnsweredQuestions(tx, issue.id);
  return { ...issue, kind, version: issue.version + 1 };
}
