'use client';

import { useMemo, type ReactNode } from 'react';
import { cn } from '@shared/lib/utils';
import {
  TOOL_APPROVAL_DESTRUCTIVE_NOTICE,
  TOOL_APPROVAL_NO_PARAMETERS,
  toolApprovalActionView,
  toolApprovalReasonText,
  type ToolApprovalRequestContext,
} from '@agiworkforce/cloud-contracts';

/** Who asks and why, then what cannot be taken back: one sentence each, in plain words. */
export function ToolApprovalFacts({
  request,
  destructive,
}: {
  request?: ToolApprovalRequestContext | undefined;
  destructive: boolean;
}) {
  const agentName = request?.agent?.name;
  return (
    <>
      {agentName ? <p className="mt-1 text-muted-foreground">{`${agentName} asks.`}</p> : null}
      {request?.reason ? (
        <p className="mt-1 text-muted-foreground">
          {toolApprovalReasonText(request.reason, agentName)}
        </p>
      ) : null}
      {destructive ? (
        <p className="mt-1 text-muted-foreground">{TOOL_APPROVAL_DESTRUCTIVE_NOTICE}</p>
      ) : null}
    </>
  );
}

const SHORT_CONTENT_CHARS = 120;

function isShortContent(text: string): boolean {
  return text.length <= SHORT_CONTENT_CHARS && !text.includes('\n');
}

/** What will happen, set apart from the question; it scrolls so the answers under it stay in view. */
export function ToolApprovalChange({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      tabIndex={0}
      data-approval-change=""
      className={cn(
        'overflow-y-auto border-y border-border bg-background px-4 py-3 text-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
        className,
      )}
    >
      {children}
    </div>
  );
}

function FieldRow({ field, value }: { field: string; value: string }) {
  return (
    <>
      <span className="min-w-16 shrink-0 text-muted-foreground first-letter:uppercase">
        {field}
      </span>
      <span className="min-w-0 break-words text-foreground [overflow-wrap:anywhere]">{value}</span>
    </>
  );
}

/**
 * The action a person is deciding on, in full: every recipient or destination,
 * the whole content of a send, any amount, then every other parameter. Shared by
 * the question at the message box and the approvals inbox so both show the same thing.
 */
export function ToolApprovalActionDetails({
  parameters,
}: {
  parameters?: Record<string, unknown> | undefined;
}) {
  const view = useMemo(() => toolApprovalActionView(parameters), [parameters]);
  const rows = [
    ...view.amounts.map(({ field, value }) => ({ key: field, value })),
    ...view.otherRows,
  ];
  const shortContent = view.content.filter(({ text }) => isShortContent(text));
  const longContent = view.content.filter(({ text }) => !isShortContent(text));

  if (view.recipients.length + view.content.length + rows.length === 0) {
    return <p className="text-sm text-muted-foreground">{TOOL_APPROVAL_NO_PARAMETERS}</p>;
  }

  return (
    <div className="space-y-3 text-sm">
      {view.recipients.length > 0 ? (
        <ul aria-label="Recipients and destinations" className="space-y-1">
          {view.recipients.map(({ field, value }, index) => (
            <li key={`${field}:${index}`} className="flex gap-3">
              <FieldRow field={field} value={value} />
            </li>
          ))}
        </ul>
      ) : null}

      {shortContent.length > 0 ? (
        <div className="space-y-1">
          {shortContent.map(({ field, text }) => (
            <p key={field} className="flex gap-3">
              <FieldRow field={field} value={text} />
            </p>
          ))}
        </div>
      ) : null}

      {longContent.map(({ field, text }) => (
        <div key={field}>
          <p className="text-muted-foreground first-letter:uppercase">{field}</p>
          <p className="mt-1 whitespace-pre-wrap break-words text-foreground">{text}</p>
        </div>
      ))}

      {rows.length > 0 ? (
        <dl className="grid grid-cols-[minmax(0,max-content)_minmax(0,1fr)] gap-x-3 gap-y-1">
          {rows.map(({ key, value }) => (
            <div key={key} className="contents">
              <dt className="min-w-16 truncate text-muted-foreground first-letter:uppercase">
                {key}
              </dt>
              <dd className="whitespace-pre-wrap break-words text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}
