'use client';

import { Fragment, useMemo } from 'react';
import { Button, useConfirmAction } from '@agiworkforce/ui';
import {
  TOOL_APPROVAL_DESTRUCTIVE_NOTICE,
  TOOL_APPROVAL_EXPIRED,
  TOOL_APPROVAL_RISK_LABELS,
  TOOL_APPROVAL_SCOPE_DECISIONS,
  TOOL_APPROVAL_SCOPE_LABELS,
  TOOL_APPROVAL_SESSION_SCOPE_NOTE,
  TOOL_APPROVAL_TASK_DECISION,
  TOOL_APPROVAL_TASK_SCOPE_LABEL,
  toolApprovalTaskScopeConfirmation,
  effectiveToolApprovalReview,
  toolApprovalRawParameters,
  toolApprovalReasonText,
  cloudComputerApprovalLines,
  toolApprovalScopeConfirmation,
  type ToolApprovalRequestContext,
  type ToolApprovalReview,
  type ToolApprovalRiskTier,
  type ToolApprovalScope,
} from '@agiworkforce/cloud-contracts';
import { TOOL_APPROVAL_ACTION_LABELS } from '@agiworkforce/types';
import { cn } from '@shared/lib/utils';
import { ToolApprovalActionDetails } from './ToolApprovalActionDetails';
import type { ToolApprovalDecision } from '@/lib/hooks/useChatStream';

export const RISK_TEXT: Readonly<Record<ToolApprovalRiskTier, string>> = {
  low: 'text-muted-foreground',
  medium: 'text-warning-text',
  high: 'text-danger-text',
  critical: 'text-danger-text',
};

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
  const agentName = request?.agent?.name;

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

  return (
    <section
      aria-label={`Approve ${label}`}
      className="rounded-xl border border-border bg-background p-3 text-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 font-medium text-foreground">{label}</p>
        <span
          className={cn(
            'rounded-full border border-border px-2 py-0.5 text-xs font-medium',
            RISK_TEXT[effective.riskTier],
          )}
        >
          {TOOL_APPROVAL_RISK_LABELS[effective.riskTier]}
        </span>
      </div>
      {agentName ? (
        <p className="mt-1 text-xs text-muted-foreground">
          Agent <span className="font-medium text-foreground">{agentName}</span>
        </p>
      ) : null}
      {request?.reason ? (
        <p className="mt-1 text-xs text-muted-foreground">
          {toolApprovalReasonText(request.reason, agentName)}
        </p>
      ) : null}
      {request?.cloudComputer ? (
        <ul aria-label="What this step acts on" className="mt-3 space-y-1 text-xs">
          {cloudComputerApprovalLines(request.cloudComputer).map((line) => (
            <li key={line} className="break-words text-foreground">
              {line}
            </li>
          ))}
        </ul>
      ) : null}
      {effective.destructive ? (
        <p className="mt-1 text-xs text-muted-foreground">{TOOL_APPROVAL_DESTRUCTIVE_NOTICE}</p>
      ) : null}

      <ToolApprovalActionDetails parameters={parameters} />

      {raw ? (
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer rounded-compact text-muted-foreground hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
            Raw JSON
          </summary>
          <pre className="mt-1 max-h-60 overflow-auto rounded-compact bg-muted/50 p-2 font-mono leading-relaxed text-foreground">
            {raw}
          </pre>
        </details>
      ) : null}

      <div
        role="group"
        aria-label={`Decision for ${label}`}
        className="mt-3 flex flex-wrap items-center gap-2"
      >
        {effective.scopes.map((scope) => (
          <Fragment key={scope}>
            <Button
              type="button"
              size="sm"
              variant={scope === 'once' ? 'default' : 'outline'}
              disabled={closed}
              onClick={() => allow(scope)}
            >
              {TOOL_APPROVAL_SCOPE_LABELS[scope]}
            </Button>
            {scope === 'once' && request?.taskScope ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={closed}
                onClick={allowForTask}
              >
                {TOOL_APPROVAL_TASK_SCOPE_LABEL}
              </Button>
            ) : null}
          </Fragment>
        ))}
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={closed}
          onClick={() => decide('rejected')}
        >
          {TOOL_APPROVAL_ACTION_LABELS.deny}
        </Button>
      </div>
      {expiresAt ? (
        <p className="mt-2 text-xs text-muted-foreground">
          {expired ? TOOL_APPROVAL_EXPIRED : `Expires ${EXPIRY_FORMAT.format(expiresAt)}`}
        </p>
      ) : null}
      {effective.scopes.includes('session') ? (
        <p className="mt-2 text-xs text-muted-foreground">{TOOL_APPROVAL_SESSION_SCOPE_NOTE}</p>
      ) : null}
      {dialog}
    </section>
  );
}
