'use client';

import { useEffect, useState } from 'react';
import { useConfirmAction } from '@agiworkforce/ui';
import {
  developerApprovalAllows,
  type DeveloperApprovalDecision,
} from '@agiworkforce/local-runtime-contract';
import {
  LOCAL_APPROVAL_DECISION_LABELS,
  LOCAL_CODE_COPY,
  localApprovalDecisionHint,
  localApprovalDecisions,
  localApprovalFacts,
  localApprovalSummary,
  localApprovalTitle,
  type LocalApproval,
} from '../local-code';
import { ApprovalPrompt } from './ApprovalPrompt';

export interface LocalApprovalCardProps {
  approval: LocalApproval;
  folder: string;
  waiting: number;
  /** False on a shell that reads only allow or deny, which would downgrade any other answer. */
  allDecisions: boolean;
  /** Why the last answer to this request was not sent, if it was not. */
  error?: string | null;
  onWrite?: (() => void) | undefined;
  onDecide: (approval: LocalApproval, decision: DeveloperApprovalDecision) => Promise<void>;
}

/**
 * How long an allow may be on its way before the card says it is waiting on
 * the desktop's own dialog. Shorter waits are the ones no dialog was raised for.
 */
export const LOCAL_APPROVAL_CONFIRM_HINT_MS = 600;

const PLAIN_DECISIONS: readonly DeveloperApprovalDecision[] = ['approve_once', 'deny'];

/**
 * One pending approval: what the agent wants to do, why the CLI stopped to ask,
 * and every answer the CLI accepts. A rule that outlives this request is
 * confirmed first, naming what it will let run from then on.
 */
export function LocalApprovalCard({
  approval,
  folder,
  waiting,
  allDecisions,
  error = null,
  onWrite,
  onDecide,
}: LocalApprovalCardProps) {
  // An allow can wait on a native dialog for as long as the person takes, so
  // it holds only the allow buttons: a denial is always one press away, and a
  // denial in flight holds every button, since nothing is left to choose.
  const [answering, setAnswering] = useState<DeveloperApprovalDecision | null>(null);
  const [confirmingHere, setConfirmingHere] = useState(false);
  const { confirm, dialog } = useConfirmAction();
  const prefix = approval.proposedCommandPrefix?.length ? approval.proposedCommandPrefix : null;
  const allowing = answering !== null && developerApprovalAllows(answering);
  const denying = answering !== null && !developerApprovalAllows(answering);

  useEffect(() => {
    if (!allowing) {
      setConfirmingHere(false);
      return;
    }
    const timer = setTimeout(() => setConfirmingHere(true), LOCAL_APPROVAL_CONFIRM_HINT_MS);
    return () => clearTimeout(timer);
  }, [allowing]);

  const answer = async (decision: DeveloperApprovalDecision) => {
    setAnswering(decision);
    try {
      await onDecide(approval, decision);
    } finally {
      setAnswering((current) => (current === decision ? null : current));
    }
  };

  const choose = (decision: DeveloperApprovalDecision) => {
    if (decision !== 'always_allow_command' || !prefix) {
      void answer(decision);
      return;
    }
    confirm({
      title: LOCAL_CODE_COPY.alwaysAllowTitle,
      description: LOCAL_CODE_COPY.alwaysAllowBody(prefix.join(' ')),
      confirmLabel: LOCAL_CODE_COPY.alwaysAllowConfirm,
      onConfirm: () => answer(decision),
    });
  };

  const choice = (decision: DeveloperApprovalDecision) => ({
    label: LOCAL_APPROVAL_DECISION_LABELS[decision],
    disabled: denying || (allowing && developerApprovalAllows(decision)),
    onChoose: () => choose(decision),
  });

  const command = approval.command;
  const code = command ?? (approval.detail || approval.summary);
  const summary = localApprovalSummary(approval);
  const details =
    command === null
      ? []
      : approval.detail.split('\n').filter((line) => line.trim() !== '' && !command.includes(line));

  return (
    <>
      <ApprovalPrompt
        title={localApprovalTitle(approval)}
        summary={summary === code ? null : summary}
        code={code}
        details={details}
        facts={localApprovalFacts(approval, folder)}
        deny={choice('deny')}
        allow={choice('approve_once')}
        more={localApprovalDecisions(approval)
          .filter((decision) => allDecisions && !PLAIN_DECISIONS.includes(decision))
          .map((decision) => ({
            ...choice(decision),
            id: decision,
            hint: localApprovalDecisionHint(approval, decision),
          }))}
        status={confirmingHere ? LOCAL_CODE_COPY.approvalConfirmHere : null}
        error={error}
        waiting={waiting}
        onWrite={onWrite}
        testId="local-approval"
      />
      {dialog}
    </>
  );
}
