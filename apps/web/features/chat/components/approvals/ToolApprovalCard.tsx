'use client';

import { useMemo } from 'react';
import { ChevronRight } from 'lucide-react';
import {
  APPROVAL_BOX_CLASS,
  ApprovalAnswers,
  useConfirmAction,
  type ApprovalFurtherAnswer,
} from '@agiworkforce/ui';
import { cn } from '@shared/lib/utils';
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
import {
  ToolApprovalActionDetails,
  ToolApprovalChange,
  ToolApprovalFacts,
} from './ToolApprovalActionDetails';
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
  /** "Question 2 of 3", when more than one waits. */
  position?: string;
  /** One more sentence to read before answering. */
  notice?: string;
  /** What went wrong with the last answer. */
  problem?: string;
  /** Answers of the place that asks, after the ones the server reviewed. */
  extraAnswers?: readonly ApprovalFurtherAnswer[];
  className?: string;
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
  position,
  notice,
  problem,
  extraAnswers = [],
  className,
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
    <section
      aria-label={`Approve ${label}`}
      className={cn(
        APPROVAL_BOX_CLASS,
        'flex max-h-[min(32rem,58dvh)] flex-col overflow-y-auto p-0',
        className,
      )}
    >
      <div className="shrink-0 px-4 pb-3 pt-3.5">
        <div className="flex items-baseline gap-3">
          <p className="min-w-0 flex-1 break-words text-base font-semibold">{`${label}?`}</p>
          {position ? <span className="shrink-0 text-muted-foreground">{position}</span> : null}
        </div>
        <ToolApprovalFacts request={request} destructive={effective.destructive} />
        {notice ? <p className="mt-1 text-muted-foreground">{notice}</p> : null}
        {request?.cloudComputer ? (
          <p className="mt-2 break-words text-foreground">
            {cloudComputerApprovalNotice(request.cloudComputer)}
          </p>
        ) : null}
      </div>

      <ToolApprovalChange label={label} className="min-h-16 flex-auto">
        <ToolApprovalActionDetails parameters={parameters} />
        {raw ? (
          <details className="group/raw mt-3">
            <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-compact text-muted-foreground marker:hidden hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              All details
              <ChevronRight
                className="h-3.5 w-3.5 shrink-0 group-open/raw:rotate-90 rtl:rotate-180 rtl:group-open/raw:rotate-90"
                aria-hidden="true"
              />
            </summary>
            <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words font-mono leading-relaxed text-[color:var(--chat-code-text)]">
              {raw}
            </pre>
          </details>
        ) : null}
        {expiresAt && !expired ? (
          <p className="mt-3 text-muted-foreground">
            {`Expires ${EXPIRY_FORMAT.format(expiresAt)}`}
          </p>
        ) : null}
      </ToolApprovalChange>

      <div className="sticky bottom-0 shrink-0 bg-card px-4 py-3">
        {problem ? (
          <p role="alert" className="mb-3 text-warning-text">
            {problem}
          </p>
        ) : null}
        {expired ? <p className="mb-3 text-muted-foreground">{TOOL_APPROVAL_EXPIRED}</p> : null}
        <ApprovalAnswers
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
          more={[...task, ...further, ...extraAnswers]}
        />
      </div>
      {dialog}
    </section>
  );
}
