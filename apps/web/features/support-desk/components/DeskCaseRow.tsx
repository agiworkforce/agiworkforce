'use client';

import { memo } from 'react';
import {
  FINISHED_TICKET_STATUSES,
  SUPPORT_CASE_CATEGORY_LABEL,
  TICKET_PRIORITY_LABEL,
  TICKET_STATUS_LABEL,
  type SupportDeskCaseRow,
} from '@agiworkforce/cloud-contracts/support';

import {
  HANDLER_LABEL,
  UNPROVEN_LABEL,
  formatAgo,
  formatMoney,
  nameOrAbout,
  slaState,
  writerName,
} from '../lib/desk-format';

const CHIP = 'inline-flex items-center rounded-md border border-border px-1.5 py-0.5 text-metadata';

/**
 * Who the case is from, as far as the viewer may see: a name, else the email (only
 * for a viewer allowed to read it), else the account id; a signed-out visitor shows
 * the contact address they gave. A case somebody not signed in opened is only about the
 * account, so it says so, with the address that person gave in place of the account's.
 */
function customerLines(row: SupportDeskCaseRow): { primary: string; secondary: string | null } {
  const { displayName, email, userId, isSender, senderEmail } = row.customer;
  if (!userId) return { primary: 'Visitor', secondary: email };
  if (!isSender) {
    return {
      primary: nameOrAbout(row.customer, displayName ?? email ?? 'an account'),
      secondary: senderEmail,
    };
  }
  if (displayName) return { primary: displayName, secondary: email };
  if (email) return { primary: email, secondary: null };
  return { primary: 'Signed-in customer', secondary: null };
}

function shortId(id: string): string {
  return id.length > 14 ? `${id.slice(0, 13)}…` : id;
}

/** One inbox row: who, what, where it stands, and how long support has to answer. */
export const DeskCaseRow = memo(function DeskCaseRow({
  row,
  now,
  selected,
  onOpen,
}: {
  row: SupportDeskCaseRow;
  now: number;
  selected: boolean;
  onOpen: () => void;
}) {
  const sla = slaState(row, now);
  const who = customerLines(row);
  const urgent = row.priority === 'urgent' || row.priority === 'high';
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={selected ? 'true' : undefined}
      className={`flex w-full flex-col gap-1 border-b border-border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
        selected ? 'bg-muted' : 'hover:bg-surface-active'
      }`}
    >
      <span className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 truncate text-sm font-medium">{who.primary}</span>
        <span className="shrink-0 text-xs text-muted-foreground">
          {formatAgo(row.lastCustomerMessageAt ?? row.createdAt, now)}
        </span>
      </span>
      {who.secondary || row.customer.userId ? (
        <span className="flex min-w-0 items-baseline gap-2 text-xs text-muted-foreground">
          {who.secondary ? <span className="min-w-0 truncate">{who.secondary}</span> : null}
          {row.customer.userId ? (
            <span className="shrink-0 font-mono" title={row.customer.userId}>
              {shortId(row.customer.userId)}
            </span>
          ) : null}
        </span>
      ) : null}
      <span className="truncate text-sm">{row.title}</span>
      {row.lastCustomerMessagePreview ? (
        <span className="line-clamp-2 text-xs text-muted-foreground">
          {row.lastCustomerMessageVia ? (
            <span className="font-medium text-warning-text">
              {UNPROVEN_LABEL[row.lastCustomerMessageVia]}:{' '}
            </span>
          ) : null}
          {row.lastCustomerMessagePreview}
        </span>
      ) : null}
      <span className="flex flex-wrap items-center gap-1 pt-0.5">
        <span className={`${CHIP} font-mono`}>{row.reference}</span>
        <span className={CHIP}>{TICKET_STATUS_LABEL[row.status]}</span>
        <span className={`${CHIP} ${urgent ? 'border-border text-warning-text' : ''}`}>
          {TICKET_PRIORITY_LABEL[row.priority]}
        </span>
        <span className={CHIP}>{SUPPORT_CASE_CATEGORY_LABEL[row.category]}</span>
        {row.customer.plan ? <span className={CHIP}>{row.customer.plan}</span> : null}
        {row.productSurface ? <span className={CHIP}>{row.productSurface}</span> : null}
        <span className={CHIP}>{row.assignee ? row.assignee.displayName : 'Unassigned'}</span>
        {row.handler !== 'human' && !FINISHED_TICKET_STATUSES.includes(row.status) ? (
          <span className={`${CHIP} border-border text-foreground`}>
            {HANDLER_LABEL[row.handler]}
          </span>
        ) : null}
        {row.pendingRefund ? (
          <span className={`${CHIP} border-border text-warning-text`}>
            Refund {formatMoney(row.pendingRefund.amountMinor, row.pendingRefund.currency)} pending
          </span>
        ) : null}
        {row.openEngineeringEscalation ? <span className={CHIP}>With engineering</span> : null}
      </span>
      <span className="flex flex-wrap gap-x-2 text-xs">
        {sla.text ? (
          <span
            className={
              sla.kind === 'overdue'
                ? 'font-medium text-destructive-text'
                : sla.kind === 'due' && sla.soon
                  ? 'text-warning-text'
                  : 'text-muted-foreground'
            }
          >
            {sla.text}
          </span>
        ) : null}
        <span className="text-muted-foreground">
          {row.lastCustomerMessageAt
            ? `${writerName(row.lastCustomerMessageVia, row.customer.userId === null)} wrote ${formatAgo(row.lastCustomerMessageAt, now)}`
            : `Opened ${formatAgo(row.createdAt, now)}`}
        </span>
        <span className="text-muted-foreground">
          {row.lastStaffMessageAt
            ? `Support replied ${formatAgo(row.lastStaffMessageAt, now)}`
            : 'No support reply yet'}
        </span>
      </span>
    </button>
  );
});
