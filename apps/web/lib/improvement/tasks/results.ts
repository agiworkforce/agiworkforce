import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type {
  FixResult,
  ImprovementIssueStatus,
  InvestigationResult,
} from '@agiworkforce/cloud-contracts/improvement';
import {
  assessChangeRisk,
  normalizeRepositoryPath,
} from '@agiworkforce/cloud-contracts/improvement-risk';

import { ForbiddenChangeError, PullRequestInUseError } from '../delivery/errors';
import { recordFix } from '../delivery/fixes';
import { transitionIssue, type IssueActor, type IssueRecord } from '../issue-service';

import { safeText, safeTextOrNull } from './safe-text';
import { setAssignedAgent, type FinishedTaskState, type TaskRecord } from './store';

export interface TaskEnd {
  readonly state: FinishedTaskState;
  readonly reason?: string | null;
  readonly result?: Record<string, unknown>;
  readonly detail?: Record<string, unknown>;
}

/** Stored results stay well under the column's 64 KB even when every character takes four bytes. */
const RESULT_TEXT_MAX = 2_500;
const EVIDENCE_ENTRY_MAX = 200;
const ROOT_CAUSE_MAX = 6_000;
const LIKELY_FILES_MAX = 40;
const PATH_MAX = 400;
const HTTPS_ADDRESS = /^https:\/\/\S+$/;

/**
 * What an investigation makes of a problem. A cause with a proposed change is ready for
 * engineering. A finding that there is nothing to fix is one model's reading, so it never
 * closes the problem: it waits for a person, who sees why.
 */
export async function applyInvestigation(
  tx: DatabaseAdapter,
  task: TaskRecord,
  issue: IssueRecord,
  result: InvestigationResult,
): Promise<TaskEnd> {
  const agent: IssueActor = { kind: 'agent', id: task.agent };
  const cause = safeText(result.rootCause, ROOT_CAUSE_MAX);
  const stored = {
    outcome: result.outcome,
    confidence: result.confidence,
    rootCause: safeText(result.rootCause, RESULT_TEXT_MAX),
    proposedChange: safeTextOrNull(result.proposedChange, RESULT_TEXT_MAX),
    testPlan: safeTextOrNull(result.testPlan, RESULT_TEXT_MAX),
    evidence: result.evidence.map((entry) => safeText(entry, EVIDENCE_ENTRY_MAX)),
  };
  await setAssignedAgent(tx, issue.id, null);

  if (result.outcome !== 'cause_found') {
    const finding = {
      cannot_reproduce: 'The investigator could not reproduce the problem.',
      not_a_defect: 'The investigator reads this as intended behaviour. A person decides.',
      already_fixed: 'The investigator reads the code as already fixed. A person decides.',
    }[result.outcome];
    await transitionIssue(tx, {
      issueId: issue.id,
      to: 'awaiting_reproduction',
      actor: agent,
      note: `${finding} ${stored.rootCause}`,
      detail: { outcome: result.outcome },
    });
    return { state: 'succeeded', result: stored };
  }

  const risk = assessChangeRisk({
    files: result.files,
    issueKind: issue.kind,
    surfaces: issue.surfaces,
  });
  await tx.execute(
    `update public.improvement_issues
        set root_cause = $2, likely_files = $3::text[], risk_class = $4, risk_reasons = $5::text[]
      where id = $1::uuid`,
    [
      issue.id,
      cause || 'The investigator named no cause.',
      result.files
        .flatMap((file) => normalizeRepositoryPath(safeText(file, PATH_MAX)) ?? [])
        .slice(0, LIKELY_FILES_MAX),
      risk.riskClass,
      risk.reasons,
    ],
  );
  const forbidden = risk.forbidden.map(({ path, reason }) => `${path} (${reason})`).join(', ');
  const agentCanFix = stored.proposedChange !== null && forbidden === '';
  const next: ImprovementIssueStatus = agentCanFix ? 'ready_for_engineering' : 'confirmed';
  await transitionIssue(tx, {
    issueId: issue.id,
    to: next,
    actor: agent,
    note: forbidden
      ? `A person has to make this change: it is in files no agent may edit. ${forbidden}`
      : stored.rootCause,
    detail: { outcome: result.outcome, riskClass: risk.riskClass },
  });
  return { state: 'succeeded', result: stored };
}

/**
 * Takes a finished change. Risk and forbidden files are computed here from the files it
 * touches, whatever the runner concluded, and the branch must be the one the task was given.
 */
export async function applyFixResult(
  tx: DatabaseAdapter,
  task: TaskRecord,
  issue: IssueRecord,
  result: FixResult,
): Promise<TaskEnd> {
  const stored = {
    rootCause: safeText(result.rootCause, RESULT_TEXT_MAX),
    summary: safeText(result.summary, RESULT_TEXT_MAX),
    baseSha: result.baseSha,
    headSha: result.headSha,
    branch: safeText(result.branch, 200),
    pullRequestNumber: result.pullRequest.number,
    linesChanged: result.linesChanged,
    testsFailWithoutFix: result.testsFailWithoutFix,
  };
  const detail = { pullRequestNumber: result.pullRequest.number, headSha: result.headSha };
  const opened = `Pull request ${result.pullRequest.number} is open and is not followed.`;
  const blocked = (reason: string): TaskEnd => ({
    state: 'blocked',
    reason: `${reason} ${opened}`,
    result: stored,
    detail,
  });
  if (result.branch !== task.branch) {
    return blocked('The change is not on the branch this task was given.');
  }
  if (!HTTPS_ADDRESS.test(result.pullRequest.url)) {
    return blocked('The pull request has no usable address.');
  }
  await setAssignedAgent(tx, issue.id, null);
  try {
    await recordFix(tx, { issueId: issue.id, taskId: task.id, result });
  } catch (error) {
    if (error instanceof ForbiddenChangeError) {
      const files = error.files.map(({ path, reason }) => `${path} (${reason})`).join(', ');
      return blocked(`The change touches files no agent may edit: ${files}.`);
    }
    if (error instanceof PullRequestInUseError) return blocked(`${error.message}.`);
    throw error;
  }
  return { state: 'succeeded', result: stored, detail };
}
