import {
  riskIsWithin,
  type ImprovementRiskClass,
} from '@agiworkforce/cloud-contracts/improvement-risk';
import type {
  ImprovementCheckState,
  ImprovementFixState,
} from '@agiworkforce/cloud-contracts/improvement';

/** What a person has said about exactly the commit in question. */
export type CommitApproval = 'none' | 'pending' | 'approved' | 'rejected';

export interface MergePolicyInput {
  readonly state: ImprovementFixState;
  readonly checks: ImprovementCheckState;
  readonly riskClass: ImprovementRiskClass;
  readonly changedFiles: readonly string[];
  /** A test in the change was seen to fail without it. */
  readonly provenTest: boolean;
  /** What GitHub says differs from what the task recorded: its branch, its repository or its files. */
  readonly notAsRecorded: string | null;
  /** The head is the commit a finished task handed in, not one added since or left by a stopped task. */
  readonly headAssessed: boolean;
  /** The problem is still waiting for this merge: not closed, reopened or being worked on again. */
  readonly problemWaits: boolean;
  /** No later fix for the same problem exists. */
  readonly newestFix: boolean;
  /** The merge of this commit was asked for, and the merge queue gave the pull request back. */
  readonly stuck: boolean;
  readonly approval: CommitApproval;
  readonly pausedAreas: readonly string[];
  readonly autoMerge: 'none' | 'low' | 'medium';
}

export interface MergeDecision {
  readonly allowed: boolean;
  readonly by: 'person' | 'policy' | null;
  /** Nothing but a person's decision is missing, and nobody was asked yet. */
  readonly askPerson: boolean;
  /** Every reason the merge is refused, not only the first. */
  readonly refusals: string[];
}

const TEXT_OR_STYLING = /\.(md|css)$/;

const CHECK_REFUSAL: Readonly<Record<Exclude<ImprovementCheckState, 'passing'>, string>> = {
  none: 'no required check has reported',
  pending: 'the required checks are still running',
  failing: 'a required check failed',
};

/**
 * Whether one exact commit may merge. Two kinds of refusal: facts no person can wave
 * through (a failed check, a finished pull request, a commit someone turned down), and
 * limits on autonomous work, which an approval of that commit lifts.
 */
export function decideMerge(input: MergePolicyInput): MergeDecision {
  const facts: string[] = [];
  if (input.state !== 'open') facts.push('the pull request is not open');
  if (!input.problemWaits) facts.push('the problem is not waiting for this change');
  if (!input.newestFix) facts.push('a newer change for this problem exists');
  if (input.notAsRecorded) facts.push(input.notAsRecorded);
  if (input.checks !== 'passing') facts.push(CHECK_REFUSAL[input.checks]);
  if (input.approval === 'rejected') facts.push('a person turned this commit down');

  const limits: string[] = [];
  if (input.riskClass === 'high') {
    limits.push('a high-risk change always needs the CEO');
  } else if (input.autoMerge === 'none') {
    limits.push('every merge needs approval');
  } else if (!riskIsWithin(input.riskClass, input.autoMerge)) {
    limits.push(`the change is ${input.riskClass} risk and the limit is ${input.autoMerge}`);
  }
  if (!input.headAssessed) {
    limits.push('this commit was added after the change was checked, or its task was stopped');
  }
  if (input.stuck) limits.push('the merge queue gave this commit back without merging it');
  if (input.pausedAreas.length > 0) {
    limits.push(`autonomous work is stopped in ${input.pausedAreas.join(', ')}`);
  }
  const textOnly =
    input.changedFiles.length > 0 && input.changedFiles.every((file) => TEXT_OR_STYLING.test(file));
  if (!input.provenTest && !textOnly) {
    limits.push('no test was seen to fail without the change');
  }

  const approved = input.approval === 'approved';
  const allowed = facts.length === 0 && (approved || limits.length === 0);
  return {
    allowed,
    by: allowed ? (approved ? 'person' : 'policy') : null,
    askPerson: facts.length === 0 && !approved && limits.length > 0 && input.approval === 'none',
    refusals: approved ? facts : [...facts, ...limits],
  };
}
