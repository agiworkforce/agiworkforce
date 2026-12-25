'use client';

import type { CodeApprovalPrompt } from '@agiworkforce/cloud-contracts';
import { COMMAND_APPROVAL_TITLE, LOCAL_APPROVAL_DECISION_LABELS } from '../local-code';
import { ApprovalPrompt } from './ApprovalPrompt';

export interface CloudApprovalCardProps {
  approval: CodeApprovalPrompt;
  waiting: number;
  busy: boolean;
  onDecide: (approval: CodeApprovalPrompt, decision: 'approve' | 'reject') => void;
}

/** A command a cloud task waits on. The server names its reason and takes a yes or a no. */
export function CloudApprovalCard({ approval, waiting, busy, onDecide }: CloudApprovalCardProps) {
  return (
    <ApprovalPrompt
      title={COMMAND_APPROVAL_TITLE}
      code={approval.command}
      facts={approval.reason === '' ? [] : [approval.reason]}
      deny={{
        label: LOCAL_APPROVAL_DECISION_LABELS.deny,
        disabled: busy,
        onChoose: () => onDecide(approval, 'reject'),
      }}
      allow={{
        label: LOCAL_APPROVAL_DECISION_LABELS.approve_once,
        disabled: busy,
        onChoose: () => onDecide(approval, 'approve'),
      }}
      waiting={waiting}
      testId="cloud-approval"
    />
  );
}
