'use client';

import { useState, type ReactNode } from 'react';
import { toUserMessage } from '@/lib/user-error-message';
import { useQueryClient } from '@tanstack/react-query';
import { Spinner, useConfirmAction } from '@agiworkforce/ui';
import {
  FINISHED_TICKET_STATUSES,
  SUPPORT_CASE_CATEGORIES,
  SUPPORT_CASE_CATEGORY_LABEL,
  TICKET_PRIORITIES,
  TICKET_PRIORITY_LABEL,
  TICKET_STATUSES,
  TICKET_STATUS_LABEL,
  canDeskTransition,
  type SupportDeskCaseDetail,
  type SupportDeskCasePatch,
  type SupportDeskMutationResponse,
  type TicketStatus,
} from '@agiworkforce/cloud-contracts/support';

import {
  DeskRequestError,
  isStaleVersion,
  patchCase,
  returnToAssistant,
  takeOver,
} from '../lib/desk-api';
import { HANDLER_LABEL, lastWriter, slaState } from '../lib/desk-format';
import { applyMutation, reloadCase, useDeskCase } from '../lib/use-desk-queries';
import { useNow } from '../lib/use-now';
import { DeskCasePanel } from './DeskCasePanel';
import { DeskComposer } from './DeskComposer';
import { DeskThread } from './DeskThread';
import type { DeskViewer } from './desk-viewer';

const FIELD_CLASS =
  'min-h-9 rounded-lg border border-border bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60';
const BUTTON_CLASS =
  'inline-flex min-h-9 items-center gap-2 rounded-lg border border-border px-3 text-sm hover:bg-muted disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

const STATUS_EFFECT: Readonly<Record<TicketStatus, string>> = {
  open: 'The case goes back to waiting for a specialist, with a new response deadline. The customer sees the change.',
  in_progress: 'The customer sees that support is working on it, and the response deadline runs.',
  awaiting_customer:
    'The customer sees that support is waiting for their reply, and gets an email saying so when one can reach them. The deadline stops until they answer.',
  resolved:
    'The customer sees it as resolved, and gets an email saying so when one can reach them. Their next message reopens it.',
  closed: 'The customer sees it as closed. Their next message reopens it.',
};

const staleNotice = (writer: string) =>
  `This case changed a moment ago: someone else changed it, or ${writer} wrote again. It now shows the change; check it and make yours again if it still applies.`;

export function DeskCaseView({
  ticketId,
  viewer,
  onClose,
  onOpenCase,
}: {
  ticketId: string;
  viewer: DeskViewer;
  onClose: () => void;
  onOpenCase: (ticketId: string) => void;
}) {
  const query = useDeskCase(ticketId);
  const detail = query.data;

  if (query.isPending) {
    return (
      <div className="flex flex-1 items-center justify-center gap-2 text-sm text-muted-foreground">
        <Spinner size="sm" /> Loading the case
      </div>
    );
  }
  if (!detail) {
    const missing = query.error instanceof DeskRequestError && query.error.status === 404;
    return (
      <div
        role="alert"
        className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-sm"
      >
        <p>
          {missing
            ? 'This case does not exist or you cannot open it.'
            : 'The case could not be loaded.'}
        </p>
        <div className="flex gap-2">
          {missing ? null : (
            <button type="button" className={BUTTON_CLASS} onClick={() => void query.refetch()}>
              Try again
            </button>
          )}
          <button type="button" className={BUTTON_CLASS} onClick={onClose}>
            Back to the list
          </button>
        </div>
      </div>
    );
  }
  return (
    <LoadedCase
      detail={detail}
      viewer={viewer}
      stale={query.isError}
      lastUpdated={query.dataUpdatedAt}
      onClose={onClose}
      onOpenCase={onOpenCase}
    />
  );
}

function LoadedCase({
  detail,
  viewer,
  stale,
  lastUpdated,
  onClose,
  onOpenCase,
}: {
  detail: SupportDeskCaseDetail;
  viewer: DeskViewer;
  stale: boolean;
  lastUpdated: number;
  onClose: () => void;
  onOpenCase: (ticketId: string) => void;
}) {
  const client = useQueryClient();
  const now = useNow();
  const { confirm, dialog } = useConfirmAction();
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'error' | 'info'; text: string } | null>(null);
  const [tab, setTab] = useState<'conversation' | 'details'>('conversation');
  const deskCase = detail.case;
  const ticketId = deskCase.ticketId;
  const handler = detail.conversation.handler;
  const finished = FINISHED_TICKET_STATUSES.includes(deskCase.status);
  const sla = slaState(deskCase, now);
  // Recovery and appeals stay with a person (the server refuses the hand-back too).
  const personOnly =
    deskCase.escalationReason === 'recovery' || deskCase.escalationReason === 'appeal';

  const run = async (label: string, action: () => Promise<SupportDeskMutationResponse>) => {
    setBusy(label);
    setNotice(null);
    try {
      await applyMutation(client, ticketId, await action());
    } catch (error) {
      if (isStaleVersion(error)) {
        const reloaded = await reloadCase(client, ticketId).catch(() => detail);
        setNotice({ tone: 'info', text: staleNotice(lastWriter(reloaded, 'the')) });
      } else {
        setNotice({
          tone: 'error',
          text: toUserMessage(error, 'The change was not saved.'),
        });
      }
    } finally {
      setBusy(null);
    }
  };

  const patch = (change: Omit<SupportDeskCasePatch, 'expectedVersion'>, label: string) =>
    run(label, () => patchCase(ticketId, { expectedVersion: deskCase.version, ...change }));

  // Most of these post a line in the customer's conversation, and some send an email,
  // so a change is confirmed before it is made (a select can change on an arrow key).
  const askStatus = (to: TicketStatus) => {
    if (to === deskCase.status) return;
    confirm({
      title: `Mark this case ${TICKET_STATUS_LABEL[to].toLowerCase()}?`,
      description: STATUS_EFFECT[to],
      confirmLabel: `Mark ${TICKET_STATUS_LABEL[to].toLowerCase()}`,
      onConfirm: () => patch({ status: to }, 'status'),
    });
  };

  const askAssignee = (userId: string | null) => {
    const owed = deskCase.status === 'open' || deskCase.status === 'in_progress';
    if (userId === (deskCase.assignee?.userId ?? null)) return;
    const person = detail.assignableStaff.find((entry) => entry.userId === userId);
    confirm({
      title: userId
        ? `Assign this case to ${person?.displayName ?? 'them'}?`
        : 'Unassign this case?',
      description: userId
        ? finished
          ? 'They have the case if it opens again. The customer is not told.'
          : 'The customer sees that a named specialist from the support team has their case.'
        : !owed
          ? 'No specialist has the case any more. The customer is not told.'
          : handler === 'ai'
            ? 'The assistant stops answering, and the customer sees that their case is waiting for a specialist again.'
            : 'The customer sees that their case is waiting for a specialist again.',
      confirmLabel: userId ? 'Assign' : 'Unassign',
      onConfirm: () => patch({ assigneeUserId: userId }, 'assignee'),
    });
  };

  const askReturn = () =>
    confirm({
      title: 'Give this conversation back to the assistant?',
      description:
        'The assistant answers the customer’s next messages and you stop seeing them as waiting for support. The case stays open without a response deadline until it is resolved, or the customer asks for a person again.',
      confirmLabel: 'Return to assistant',
      onConfirm: () => run('return', () => returnToAssistant(ticketId, deskCase.version)),
    });

  return (
    // On a small window the header and the composer do not both fit, so the conversation keeps a
    // height of its own and the case scrolls. Each scrolling box is positioned, so the text for
    // screen readers inside it does not lengthen the box around it.
    <div className="relative flex min-w-0 flex-1 flex-col overflow-y-auto">
      {dialog}
      <header className="flex flex-col gap-2 border-b border-border px-4 py-3">
        <div className="flex items-start gap-2">
          <button
            type="button"
            onClick={onClose}
            className={`${BUTTON_CLASS} lg:hidden`}
            aria-label="Back to the list"
          >
            Back
          </button>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-semibold">{deskCase.title}</h2>
            <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              <span className="font-mono">{deskCase.reference}</span>
              {finished ? null : <span>{HANDLER_LABEL[handler]}</span>}
              {sla.text ? (
                <span
                  className={
                    sla.kind === 'overdue'
                      ? 'font-medium text-destructive-text'
                      : sla.kind === 'due' && sla.soon
                        ? 'text-warning-text'
                        : ''
                  }
                >
                  {sla.text}
                </span>
              ) : null}
            </p>
          </div>
          {finished || (handler === 'human' && personOnly) ? null : handler === 'human' ? (
            <button
              type="button"
              className={BUTTON_CLASS}
              disabled={busy !== null}
              onClick={askReturn}
            >
              {busy === 'return' ? <Spinner size="sm" /> : null}
              Return to assistant
            </button>
          ) : (
            <button
              type="button"
              className={BUTTON_CLASS}
              disabled={busy !== null}
              onClick={() => void run('takeover', () => takeOver(ticketId, deskCase.version))}
            >
              {busy === 'takeover' ? <Spinner size="sm" /> : null}
              Take over
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Status">
            <select
              className={FIELD_CLASS}
              value={deskCase.status}
              disabled={busy !== null}
              onChange={(event) => askStatus(event.target.value as TicketStatus)}
            >
              {TICKET_STATUSES.filter(
                (status) =>
                  status === deskCase.status || canDeskTransition(deskCase.status, status),
              ).map((status) => (
                <option key={status} value={status}>
                  {TICKET_STATUS_LABEL[status]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Priority">
            <select
              className={FIELD_CLASS}
              value={deskCase.priority}
              disabled={busy !== null}
              onChange={(event) =>
                void patch(
                  { priority: event.target.value as SupportDeskCasePatch['priority'] },
                  'priority',
                )
              }
            >
              {TICKET_PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  {TICKET_PRIORITY_LABEL[priority]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Category">
            <select
              className={FIELD_CLASS}
              value={deskCase.category}
              disabled={busy !== null}
              onChange={(event) =>
                void patch(
                  { category: event.target.value as SupportDeskCasePatch['category'] },
                  'category',
                )
              }
            >
              {SUPPORT_CASE_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {SUPPORT_CASE_CATEGORY_LABEL[category]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Assignee">
            <select
              className={FIELD_CLASS}
              value={deskCase.assignee?.userId ?? ''}
              disabled={busy !== null}
              onChange={(event) => askAssignee(event.target.value || null)}
            >
              <option value="">Unassigned</option>
              {detail.assignableStaff.map((person) => (
                <option key={person.userId} value={person.userId}>
                  {person.displayName}
                </option>
              ))}
              {deskCase.assignee &&
              !detail.assignableStaff.some(
                (person) => person.userId === deskCase.assignee?.userId,
              ) ? (
                <option value={deskCase.assignee.userId}>
                  {deskCase.assignee.displayName} (no longer on support)
                </option>
              ) : null}
            </select>
          </Field>
          {busy && busy !== 'return' && busy !== 'takeover' ? <Spinner size="sm" /> : null}
        </div>
        {notice ? (
          <p
            role={notice.tone === 'error' ? 'alert' : 'status'}
            className={`text-sm ${notice.tone === 'error' ? 'text-destructive-text' : 'text-foreground'}`}
          >
            {notice.text}
          </p>
        ) : null}
        {stale ? (
          <p role="status" className="text-xs text-warning-text">
            Could not refresh. Showing the case as of {new Date(lastUpdated).toLocaleTimeString()}.
          </p>
        ) : null}
        <div className="flex gap-1 xl:hidden" role="group" aria-label="Show">
          {(['conversation', 'details'] as const).map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={tab === name}
              onClick={() => setTab(name)}
              className={`min-h-9 rounded-lg px-3 text-sm ${tab === name ? 'bg-muted font-medium' : 'text-muted-foreground'}`}
            >
              {name === 'conversation' ? 'Conversation' : 'Details'}
            </button>
          ))}
        </div>
      </header>
      <div className="flex min-h-[26rem] flex-1 basis-0">
        <div
          className={`min-w-0 flex-1 flex-col ${tab === 'conversation' ? 'flex' : 'hidden xl:flex'}`}
        >
          <DeskThread
            messages={detail.messages}
            viewerId={viewer.userId}
            visitor={detail.conversation.visitor}
          />
          <DeskComposer detail={detail} />
        </div>
        <aside
          aria-label="Case details"
          className={`relative min-h-0 overflow-y-auto border-l border-border xl:block xl:w-80 xl:shrink-0 ${
            tab === 'details' ? 'block w-full' : 'hidden'
          }`}
        >
          <DeskCasePanel
            detail={detail}
            viewer={viewer}
            busy={busy !== null}
            onTags={(tags) => void patch({ tags }, 'tags')}
            onOpenCase={onOpenCase}
          />
        </aside>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      {label}
      {children}
    </label>
  );
}
