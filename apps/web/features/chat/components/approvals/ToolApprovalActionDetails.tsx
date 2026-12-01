'use client';

import { useMemo } from 'react';
import { TOOL_APPROVAL_NO_PARAMETERS, toolApprovalActionView } from '@agiworkforce/cloud-contracts';

/**
 * The action a person is deciding on, in full: every recipient or destination,
 * the whole content of a send, any amount, then every other parameter. Shared by
 * the in-chat card and the approvals inbox so both show the same thing.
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

  if (view.recipients.length + view.content.length + rows.length === 0) {
    return <p className="mt-3 text-sm text-muted-foreground">{TOOL_APPROVAL_NO_PARAMETERS}</p>;
  }

  return (
    <>
      {view.recipients.length > 0 ? (
        <ul aria-label="Recipients and destinations" className="mt-3 space-y-1 text-sm">
          {view.recipients.map(({ field, value }, index) => (
            <li key={`${field}:${index}`} className="flex gap-3">
              <span className="min-w-12 shrink-0 font-mono text-muted-foreground">{field}</span>
              <span className="min-w-0 break-all text-foreground">{value}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {view.content.map(({ field, text }) => (
        <div key={field} className="mt-3 text-sm">
          <p className="font-mono text-muted-foreground">{field}</p>
          <p
            tabIndex={0}
            aria-label={field}
            className="mt-1 max-h-96 overflow-y-auto whitespace-pre-wrap break-words rounded-compact bg-muted/50 p-2 text-sm text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          >
            {text}
          </p>
        </div>
      ))}

      {rows.length > 0 ? (
        <dl className="mt-3 grid grid-cols-[minmax(0,max-content)_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
          {rows.map(({ key, value }) => (
            <div key={key} className="contents">
              <dt className="truncate font-mono text-muted-foreground">{key}</dt>
              <dd className="whitespace-pre-wrap break-words font-mono text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </>
  );
}
