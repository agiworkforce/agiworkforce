'use client';

import { useState } from 'react';
import { Button } from '@agiworkforce/ui';
import type {
  ImprovementApprovalAction,
  ImprovementApprovalView,
  ImprovementFixView,
} from '@agiworkforce/cloud-contracts/improvement';

import { decideApproval } from '../lib/api';
import { asSentence, formatAgo, shortSha } from '../lib/format';
import { APPROVAL_QUESTION, CHECK_LABEL, RISK_LABEL } from '../lib/labels';
import type { ConsoleAction } from '../lib/useConsoleAction';
import type { ImprovementViewer } from '../lib/viewer';
import {
  FIELD_CLASS,
  IssueLink,
  LINK_CLASS,
  LONE_LINK_CLASS,
  LabelledField,
  Mark,
  riskTone,
} from './ConsoleParts';

const FILES_SHOWN = 8;

const APPROVE: Readonly<
  Record<ImprovementApprovalAction, { verb: string; consequence: string; done: string }>
> = {
  start_fix: {
    verb: 'Start the fix',
    consequence:
      'An agent writes the change and opens a pull request, within the spending limit. Merging it is a separate decision.',
    done: 'Approved. The fix starts when a runner takes it.',
  },
  merge: {
    verb: 'Merge',
    consequence:
      'Exactly this commit goes into the product’s code once every required check has passed. Going live is a separate step. Taking it out again needs another change.',
    done: 'Approved. It merges once every required check has passed.',
  },
  deploy: {
    verb: 'Put it live',
    consequence:
      'Exactly this commit goes live for every customer on the web. The runner checks what production serves afterwards and undoes it when that is wrong.',
    done: 'Approved. A runner puts it live and checks it.',
  },
};

const REJECT: Readonly<Record<ImprovementApprovalAction, { consequence: string; done: string }>> = {
  start_fix: {
    consequence: 'No agent works on this problem until somebody starts it again.',
    done: 'Turned down. The problem waits for a person.',
  },
  merge: {
    consequence:
      'This commit is never merged. The problem goes back in line and a new change needs a new decision.',
    done: 'Turned down. The problem is back in line.',
  },
  deploy: {
    consequence: 'This commit does not go live now. The merged code stays where it is.',
    done: 'Turned down. Nothing goes live.',
  },
};

/** An approval the person may not decide is shown and says who can. */
export function mayDecide(approval: ImprovementApprovalView, viewer: ImprovementViewer): boolean {
  return approval.action === 'deploy' || approval.riskClass === 'high'
    ? viewer.mayApproveHigh
    : viewer.mayApprove;
}

export function ChangeEvidence({ fix }: { fix: ImprovementFixView }) {
  const [all, setAll] = useState(false);
  const files = all ? fix.changedFiles : fix.changedFiles.slice(0, FILES_SHOWN);
  const hidden = fix.changedFiles.length - files.length;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="min-w-0">
        <h4 className="text-xs text-muted-foreground">Files changed ({fix.changedFiles.length})</h4>
        <ul className="mt-1 flex flex-col gap-0.5">
          {files.map((file) => (
            <li key={file} className="break-all font-mono text-xs">
              {file}
            </li>
          ))}
        </ul>
        {hidden > 0 ? (
          <button
            type="button"
            onClick={() => setAll(true)}
            className={`mt-1 min-h-6 text-xs ${LINK_CLASS}`}
          >
            Show {hidden} more
          </button>
        ) : null}
      </div>
      <div className="flex min-w-0 flex-col gap-3">
        <div>
          <h4 className="text-xs text-muted-foreground">Tests</h4>
          {fix.regressionTests.length > 0 ? (
            <ul className="mt-1 flex flex-col gap-0.5">
              {fix.regressionTests.map((test) => (
                <li key={test} className="break-all font-mono text-xs">
                  {test}
                </li>
              ))}
            </ul>
          ) : null}
          <p className="mt-1 text-sm">
            {fix.testsFailWithoutFix
              ? 'The new tests were seen to fail without the change.'
              : fix.regressionTests.length > 0
                ? 'Nobody has seen the new tests fail without the change.'
                : 'No test comes with this change.'}
          </p>
          <p className="text-sm">{CHECK_LABEL[fix.checks]}.</p>
        </div>
        <a
          href={fix.pullRequestUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={LONE_LINK_CLASS}
        >
          Open pull request {fix.pullRequestNumber}
        </a>
      </div>
    </div>
  );
}

/**
 * One decision with everything it rests on in view, and the two answers under it. The action
 * belongs to the list: a decided card leaves it, and what happened must stay on screen.
 */
export function ApprovalCard({
  approval,
  viewer,
  now,
  action,
  namesIssue,
}: {
  approval: ImprovementApprovalView;
  viewer: ImprovementViewer;
  now: number;
  action: ConsoleAction;
  /** False where the problem is already on screen. */
  namesIssue: boolean;
}) {
  const [note, setNote] = useState('');
  const allowed = mayDecide(approval, viewer);
  const name = approval.issueRef || 'the release';
  const busyWith = (decision: string) => action.busy === `${approval.id}:${decision}`;
  const movedOn =
    approval.action === 'merge' &&
    approval.fix !== null &&
    approval.fix.headSha !== approval.headSha;
  const commit = approval.headSha ? shortSha(approval.headSha) : null;

  const decide = (decision: 'approved' | 'rejected') => {
    const approve = decision === 'approved';
    const words = APPROVE[approval.action];
    action.confirm({
      title: approve ? `${words.verb}: ${name}?` : `Turn down ${name}?`,
      description: approve
        ? `${words.consequence} You are asked to confirm it is you.`
        : REJECT[approval.action].consequence,
      confirmLabel: approve ? words.verb : 'Turn down',
      destructive: !approve,
      onConfirm: () =>
        action.run(
          `${approval.id}:${decision}`,
          approve ? words.done : REJECT[approval.action].done,
          (withStepUp) =>
            decideApproval(withStepUp, approval.id, {
              decision,
              headSha: approval.headSha,
              note: note.trim(),
            }),
        ),
    });
  };

  return (
    <article
      aria-label={`${APPROVAL_QUESTION[approval.action]} ${name}`}
      className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-h4">{APPROVAL_QUESTION[approval.action]}</h3>
          {!namesIssue ? null : approval.issueId ? (
            <p className="mt-1 text-sm">
              <IssueLink
                issue={{
                  id: approval.issueId,
                  ref: approval.issueRef,
                  title: approval.issueTitle,
                }}
              />
            </p>
          ) : (
            <p className="mt-1 text-sm">A merged change with no recorded problem</p>
          )}
        </div>
        <Mark tone={riskTone(approval.riskClass)}>{RISK_LABEL[approval.riskClass]}</Mark>
      </div>
      {approval.reasons.length > 0 ? (
        <div>
          <h4 className="text-xs text-muted-foreground">Why it asks</h4>
          <ul className="mt-1 list-disc pl-5 text-sm">
            {approval.reasons.map((reason) => (
              <li key={reason} className="break-words">
                {asSentence(reason)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {approval.fix ? <ChangeEvidence fix={approval.fix} /> : null}
      <p className="text-xs text-muted-foreground">
        Asked {formatAgo(approval.requestedAt, now)}
        {commit ? (
          <>
            {' for commit '}
            <span className="font-mono">{commit}</span>
          </>
        ) : null}
      </p>
      {movedOn ? (
        <p className="text-sm text-warning-text">
          The pull request has a newer commit than the one this question is about. A new question
          follows once that commit has been checked.
        </p>
      ) : null}
      {allowed ? (
        <div className="flex flex-col gap-3">
          <LabelledField label="Note, kept with the decision (optional)">
            {(id) => (
              <input
                id={id}
                value={note}
                maxLength={1_000}
                onChange={(event) => setNote(event.target.value)}
                className={FIELD_CLASS}
              />
            )}
          </LabelledField>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={action.busy !== null || movedOn}
              isLoading={busyWith('approved')}
              onClick={() => decide('approved')}
            >
              {APPROVE[approval.action].verb}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={action.busy !== null}
              isLoading={busyWith('rejected')}
              onClick={() => decide('rejected')}
            >
              Turn down
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          {viewer.mayApprove
            ? 'Only the CEO can decide this one.'
            : 'Engineering or the CEO decides this one.'}
        </p>
      )}
    </article>
  );
}
