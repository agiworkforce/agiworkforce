'use client';

import {
  APPROVAL_BOX_CLASS,
  ApprovalAnswers,
  useConfirmAction,
  useUiTranslation,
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

const EXPIRY_SHOWN_WITHIN_MS = 60 * 60 * 1000;
const EXPIRY_FORMAT = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' });

export interface ToolApprovalCardProps {
  toolCallId: string;
  toolName?: string;
  label: string;
  /** The question itself, when the action can be asked in plain words. */
  question?: string;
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
  toolName,
  label,
  question = `${label}?`,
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
  const { t } = useUiTranslation('chat');
  const { confirm, dialog } = useConfirmAction();
  const expiresAt = request?.expiresAt ? new Date(request.expiresAt) : null;
  const timeLeft = expiresAt ? expiresAt.getTime() - Date.now() : Infinity;
  const expired = timeLeft <= 0;
  const closed = decided || expired;

  const decide = (decision: ToolApprovalDecision) => onDecide(toolCallId, decision);

  const allowForTask = () => {
    if (!effective.destructive) return decide(TOOL_APPROVAL_TASK_DECISION);
    const confirmation = toolApprovalTaskScopeConfirmation(label, t);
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
      const confirmation = toolApprovalScopeConfirmation(
        scope,
        label,
        {
          ...(connectorName ? { connectorName } : {}),
          ...(toolLabel ? { toolLabel } : {}),
        },
        t,
      );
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
      label: t(
        scope === 'session' ? 'approval.forChat' : 'approval.always',
        TOOL_APPROVAL_SCOPE_LABELS[scope],
      ),
      hint:
        scope === 'session'
          ? t('approval.forChatHint', TOOL_APPROVAL_SESSION_SCOPE_NOTE)
          : undefined,
      disabled: closed,
      onChoose: () => allow(scope),
    }));
  const task = request?.taskScope
    ? [
        {
          id: 'task',
          label: t('approval.forTask', TOOL_APPROVAL_TASK_SCOPE_LABEL),
          disabled: closed,
          onChoose: allowForTask,
        },
      ]
    : [];

  return (
    <section
      aria-label={t('approval.approve', 'Approve {{label}}', { label })}
      className={cn(
        APPROVAL_BOX_CLASS,
        'flex max-h-[60dvh] flex-col overflow-y-auto p-0',
        className,
      )}
    >
      <div className="shrink-0 px-4 pb-2 pt-3.5">
        <div className="flex items-baseline gap-3">
          <p className="min-w-0 flex-1 break-words text-[15px] font-semibold leading-6">
            {question}
          </p>
          {position ? <span className="shrink-0 text-muted-foreground">{position}</span> : null}
        </div>
        <ToolApprovalFacts request={request} destructive={effective.destructive} />
        {notice ? <p className="mt-1 text-muted-foreground">{notice}</p> : null}
        {request?.cloudComputer ? (
          <p className="mt-2 break-words text-foreground">
            {cloudComputerApprovalNotice(request.cloudComputer, t)}
          </p>
        ) : null}
      </div>

      <ToolApprovalChange label={label} className="min-h-12 flex-auto">
        <ToolApprovalActionDetails toolName={toolName} parameters={parameters} request={request} />
        {expiresAt && !expired && timeLeft <= EXPIRY_SHOWN_WITHIN_MS ? (
          <p className="mt-3 text-muted-foreground">
            {t('approval.expires', 'Expires {{time}}', { time: EXPIRY_FORMAT.format(expiresAt) })}
          </p>
        ) : null}
      </ToolApprovalChange>

      <div className="sticky bottom-0 shrink-0 bg-card px-4 pb-4 pt-3">
        {problem ? (
          <p role="alert" className="mb-3 text-warning-text">
            {problem}
          </p>
        ) : null}
        {expired ? (
          <p className="mb-3 text-muted-foreground">
            {t('approval.expired', TOOL_APPROVAL_EXPIRED)}
          </p>
        ) : null}
        <ApprovalAnswers
          aria-label={t('approval.decisionFor', 'Decision for {{label}}', { label })}
          allow={{
            label: t('approval.allow', TOOL_APPROVAL_ACTION_LABELS.allow),
            disabled: closed,
            onChoose: () => allow('once'),
          }}
          deny={{
            label: t('approval.deny', TOOL_APPROVAL_ACTION_LABELS.deny),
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
