'use client';

import type { CodeApprovalPrompt } from '@agiworkforce/cloud-contracts';
import { TOOL_APPROVAL_ACTION_LABELS } from '@agiworkforce/types';
import { COMMAND_APPROVAL_TITLE } from '../local-code';
import { ApprovalPrompt } from './ApprovalPrompt';

export interface CloudApprovalCardProps {
  approval: CodeApprovalPrompt;
  waiting: number;
  busy: boolean;
  onDecide: (approval: CodeApprovalPrompt, decision: 'approve' | 'reject') => void;
  onWrite?: (() => void) | undefined;
}

/** A command a cloud task waits on. The server names its reason and takes a yes or a no. */
export function CloudApprovalCard({
  approval,
  waiting,
  busy,
  onDecide,
  onWrite,
}: CloudApprovalCardProps) {
  return (
    <ApprovalPrompt
      title={COMMAND_APPROVAL_TITLE}
      code={approval.command}
      facts={approval.reason === '' ? [] : [approval.reason]}
      deny={{
        label: TOOL_APPROVAL_ACTION_LABELS.deny,
        disabled: busy,
        onChoose: () => onDecide(approval, 'reject'),
      }}
      allow={{
        label: TOOL_APPROVAL_ACTION_LABELS.allow,
        disabled: busy,
        onChoose: () => onDecide(approval, 'approve'),
      }}
      waiting={waiting}
      onWrite={onWrite}
      testId="cloud-approval"
    />
  );
}
