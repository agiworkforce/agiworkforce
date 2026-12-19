'use client';

import { useEffect, useRef, useState } from 'react';
import { useConfirmAction } from '@agiworkforce/ui';
import {
  developerApprovalAllows,
  type DeveloperApprovalDecision,
} from '@agiworkforce/local-runtime-contract';
import {
  LOCAL_APPROVAL_DECISION_LABELS,
  LOCAL_APPROVAL_RISK_LABELS,
  LOCAL_CODE_COPY,
  localApprovalDecisions,
  type LocalApproval,
} from '../local-code';
import styles from '../CloudCodePage.module.css';

export interface LocalApprovalCardProps {
  approval: LocalApproval;
  folder: string;
  waiting: number;
  /** False on a shell that reads only allow or deny, which would downgrade any other answer. */
  allDecisions: boolean;
  /** Why the last answer to this request was not sent, if it was not. */
  error?: string | null;
  onDecide: (approval: LocalApproval, decision: DeveloperApprovalDecision) => Promise<void>;
}

/**
 * How long an allow may be on its way before the card says it is waiting on
 * the desktop's own dialog. Shorter waits are the ones no dialog was raised for.
 */
export const LOCAL_APPROVAL_CONFIRM_HINT_MS = 600;

/**
 * One pending approval: what the agent wants to run, where, how risky the CLI
 * says it is, and every answer the CLI accepts. A rule that outlives this
 * request is confirmed first, naming what it will let run from then on.
 */
const PLAIN_DECISIONS: readonly DeveloperApprovalDecision[] = ['approve_once', 'deny'];

export function LocalApprovalCard({
  approval,
  folder,
  waiting,
  allDecisions,
  error = null,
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

  const cardRef = useRef<HTMLDivElement>(null);
  const denyRef = useRef<() => void>(() => {});
  denyRef.current = () => {
    if (!denying) choose('deny');
  };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      const target = event.target;
      const inCard = target instanceof Node && cardRef.current?.contains(target);
      if (!inCard && (waiting > 0 || !(target instanceof HTMLElement) || target.isContentEditable))
        return;
      if (
        !inCard &&
        target instanceof HTMLElement &&
        /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)
      )
        return;
      event.preventDefault();
      denyRef.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [waiting]);

  const facts: string[] = [];
  if (approval.riskLevel) facts.push(LOCAL_APPROVAL_RISK_LABELS[approval.riskLevel]);
  if (approval.reversible === false) facts.push(LOCAL_CODE_COPY.approvalIrreversible);
  const shown = approval.command ?? (approval.detail || approval.summary);

  return (
    <div
      ref={cardRef}
      className={styles['approval']}
      role="group"
      aria-label={LOCAL_CODE_COPY.approvalHeading}
      data-testid="local-approval"
    >
      <span className={styles['approvalHeading']}>{LOCAL_CODE_COPY.approvalHeading}</span>
      <span>{approval.summary}</span>
      <pre className={styles['approvalCommand']}>{shown}</pre>
      <span>{[`${LOCAL_CODE_COPY.approvalFolder}: ${folder}`, ...facts].join(' · ')}</span>
      {approval.command !== null && approval.detail !== '' && approval.detail !== shown && (
        <pre className={styles['approvalCommand']}>{approval.detail}</pre>
      )}
      <div className={styles['approvalActions']}>
        {localApprovalDecisions(approval)
          .filter((decision) => allDecisions || PLAIN_DECISIONS.includes(decision))
          .map((decision) => (
            <button
              key={decision}
              type="button"
              className={
                decision === 'approve_once' ? styles['primaryButton'] : styles['secondaryButton']
              }
              disabled={denying || (allowing && developerApprovalAllows(decision))}
              onClick={() => choose(decision)}
            >
              {decision === 'deny'
                ? `${LOCAL_APPROVAL_DECISION_LABELS[decision]} (Esc)`
                : LOCAL_APPROVAL_DECISION_LABELS[decision]}
            </button>
          ))}
      </div>
      {confirmingHere && <span role="status">{LOCAL_CODE_COPY.approvalConfirmHere}</span>}
      {error && <span role="alert">{error}</span>}
      {waiting > 0 && <span>{LOCAL_CODE_COPY.approvalMore(waiting)}</span>}
      {dialog}
    </div>
  );
}
