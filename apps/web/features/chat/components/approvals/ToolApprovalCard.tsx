'use client';

import { useMemo } from 'react';
import { APPROVAL_BOX_CLASS, ApprovalAnswers, useConfirmAction } from '@agiworkforce/ui';
import {
  TOOL_APPROVAL_EXPIRED,
  TOOL_APPROVAL_SCOPE_DECISIONS,
  TOOL_APPROVAL_SCOPE_LABELS,
  TOOL_APPROVAL_SESSION_SCOPE_NOTE,
  TOOL_APPROVAL_TASK_DECISION,
  TOOL_APPROVAL_TASK_SCOPE_LABEL,
  toolApprovalTaskScopeConfirmation,
  effectiveToolApprovalReview,
  toolApprovalRawParameters,
  cloudComputerApprovalNotice,
  toolApprovalScopeConfirmation,
  type ToolApprovalRequestContext,
  type ToolApprovalReview,
  type ToolApprovalScope,
} from '@agiworkforce/cloud-contracts';
import { TOOL_APPROVAL_ACTION_LABELS } from '@agiworkforce/types';
import { ToolApprovalActionDetails, ToolApprovalFacts } from './ToolApprovalActionDetails';
import type { ToolApprovalDecision } from '@/lib/hooks/useChatStream';

const EXPIRY_FORMAT = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

export interface ToolApprovalCardProps {
  toolCallId: string;
  label: string;
  /** Connector and tool named apart, for the "Always allow" confirmation. */
  connectorName?: string;
  toolLabel?: string;
  parameters?: Record<string, unknown>;
  review?: ToolApprovalReview;
  /** The agent, reason and expiry the server sent with the request. */
  request?: ToolApprovalRequestContext;
  decided: boolean;
  onDecide: (toolCallId: string, decision: ToolApprovalDecision) => void;
}

export function ToolApprovalCard({
  toolCallId,
  label,
  connectorName,
  toolLabel,
  parameters,
  review,
  request,
  decided,
  onDecide,
}: ToolApprovalCardProps) {
  const effective = effectiveToolApprovalReview(review);
  const { confirm, dialog } = useConfirmAction();
  const raw = useMemo(() => toolApprovalRawParameters(parameters), [parameters]);
  const expiresAt = request?.expiresAt ? new Date(request.expiresAt) : null;
  const expired = expiresAt !== null && expiresAt.getTime() <= Date.now();
  const closed = decided || expired;

  const decide = (decision: ToolApprovalDecision) => onDecide(toolCallId, decision);

  const allowForTask = () => {
    if (!effective.destructive) return decide(TOOL_APPROVAL_TASK_DECISION);
    const confirmation = toolApprovalTaskScopeConfirmation(label);
    confirm({
      title: confirmation.title,
      description: confirmation.message,
      confirmLabel: confirmation.confirmLabel,
      destructive: true,
      onConfirm: () => decide(TOOL_APPROVAL_TASK_DECISION),
    });
  };

  const allow = (scope: ToolApprovalScope) => {
    if (scope !== 'once' && effective.destructive) {
      const confirmation = toolApprovalScopeConfirmation(scope, label, {
        ...(connectorName ? { connectorName } : {}),
        ...(toolLabel ? { toolLabel } : {}),
      });
      confirm({
        title: confirmation.title,
        description: confirmation.message,
        confirmLabel: confirmation.confirmLabel,
        destructive: true,
        onConfirm: () => decide(TOOL_APPROVAL_SCOPE_DECISIONS[scope]),
      });
      return;
    }
    decide(TOOL_APPROVAL_SCOPE_DECISIONS[scope]);
  };

  const further = effective.scopes
    .filter((scope): scope is Exclude<ToolApprovalScope, 'once'> => scope !== 'once')
    .map((scope) => ({
      id: scope,
      label: TOOL_APPROVAL_SCOPE_LABELS[scope],
      hint: scope === 'session' ? TOOL_APPROVAL_SESSION_SCOPE_NOTE : undefined,
      disabled: closed,
      onChoose: () => allow(scope),
    }));
  const task = request?.taskScope
    ? [
        {
          id: 'task',
          label: TOOL_APPROVAL_TASK_SCOPE_LABEL,
          disabled: closed,
          onChoose: allowForTask,
        },
      ]
    : [];

  return (
    <section aria-label={`Approve ${label}`} className={APPROVAL_BOX_CLASS}>
      <p className="text-base font-semibold">{`${label}?`}</p>
      <ToolApprovalFacts request={request} destructive={effective.destructive} />
      {request?.cloudComputer ? (
        <p className="mt-2 break-words text-foreground">
          {cloudComputerApprovalNotice(request.cloudComputer)}
        </p>
      ) : null}

      <ToolApprovalActionDetails parameters={parameters} />

      {raw ? (
        <details className="mt-3">
          <summary className="cursor-pointer rounded-compact text-muted-foreground hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
            All details
          </summary>
          <pre className="mt-2 max-h-60 overflow-auto rounded-md bg-[var(--chat-code-bg)] p-3 font-mono leading-relaxed text-[color:var(--chat-code-text)]">
            {raw}
          </pre>
        </details>
      ) : null}

      <ApprovalAnswers
        className="mt-4"
        aria-label={`Decision for ${label}`}
        allow={{
          label: TOOL_APPROVAL_ACTION_LABELS.allow,
          disabled: closed,
          onChoose: () => allow('once'),
        }}
        deny={{
          label: TOOL_APPROVAL_ACTION_LABELS.deny,
          disabled: closed,
          onChoose: () => decide('rejected'),
        }}
        more={[...task, ...further]}
      />
      {expiresAt ? (
        <p className="mt-2 text-muted-foreground">
          {expired ? TOOL_APPROVAL_EXPIRED : `Expires ${EXPIRY_FORMAT.format(expiresAt)}`}
        </p>
      ) : null}
      {dialog}
    </section>
  );
}
