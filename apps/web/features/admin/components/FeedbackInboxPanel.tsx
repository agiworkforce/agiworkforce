'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useConfirmAction } from '@agiworkforce/ui';

import type { FeedbackRow } from '../services/operator-metrics';
import { operatorAction, operatorRead } from '../services/founder-console-client';
import { FEEDBACK_TRIAGE_STATUSES, type FeedbackTriageStatus } from '../lib/feedback-triage';
import { formatDateTime } from '../lib/operator-format';
import { ACTION_CLASS } from '../lib/operator-styles';
import { toUserMessage } from '@/lib/user-error-message';

type Filter = FeedbackTriageStatus | 'all';

const STATUS_LABEL: Record<FeedbackTriageStatus, string> = {
  new: 'New',
  read: 'Read',
  resolved: 'Resolved',
};

const CONTEXT_LABELS: ReadonlyArray<[keyof FeedbackRow['context'], string]> = [
  ['source', 'Source'],
  ['type', 'Kind'],
  ['platform', 'Surface'],
  ['version', 'Version'],
  ['server_release', 'Server release'],
  ['feedback_context', 'Report type'],
  ['finish_reason', 'Finish reason'],
  ['conversation_id', 'Conversation'],
  ['message_id', 'Message'],
  ['run_id', 'Run'],
];

function ReportContext({ context }: { context: FeedbackRow['context'] }) {
  const entries = CONTEXT_LABELS.flatMap(([field, label]) => {
    const value = context[field];
    return value ? [{ field, label, value }] : [];
  });
  if (entries.length === 0) return null;
  return (
    <dl
      aria-label="Reporter-supplied context"
      className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm text-muted-foreground"
    >
      {entries.map(({ field, label, value }) => (
        <div key={field} className="contents">
          <dt>{label}</dt>
          <dd className="break-all font-mono">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function screenshotUrl(key: string): string {
  return `/api/operator?view=feedback-screenshot&key=${encodeURIComponent(key)}`;
}

/**
 * The screenshot through the admin-gated read. When it cannot be loaded (the
 * file was cleaned up, or storage is unreachable) the inbox says so in one line
 * instead of a broken image, and keeps the cause out of view.
 */
function ScreenshotPreview({ storageKey }: { storageKey: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <p data-testid="screenshot-unavailable" className="mt-3 text-sm text-muted-foreground">
        Screenshot unavailable
      </p>
    );
  }
  return (
    <a
      href={screenshotUrl(storageKey)}
      target="_blank"
      rel="noopener noreferrer"
      className="mt-3 block max-w-md overflow-hidden rounded-lg border border-border"
    >
      <img
        src={screenshotUrl(storageKey)}
        alt="Screenshot attached to this feedback"
        className="block w-full"
        onError={() => setFailed(true)}
      />
    </a>
  );
}

/**
 * Everything users send through feedback. Opening the inbox and each
 * screenshot is recorded as staff access to user data by the server.
 */
export default function FeedbackInboxPanel() {
  const [rows, setRows] = useState<FeedbackRow[] | null>(null);
  const [filter, setFilter] = useState<Filter>('new');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { confirm, dialog } = useConfirmAction();

  const load = useCallback(async () => {
    setError(null);
    try {
      const body = await operatorRead<{ feedback: FeedbackRow[] }>({ view: 'feedback' });
      setRows(body.feedback);
    } catch (e) {
      setError(toUserMessage(e, 'Feedback could not be loaded.'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(
    () => (rows ?? []).filter((row) => filter === 'all' || row.triageStatus === filter),
    [rows, filter],
  );

  async function setStatus(row: FeedbackRow, status: FeedbackTriageStatus) {
    setBusyId(row.id);
    setError(null);
    setNotice(null);
    try {
      await operatorAction({ action: 'feedback-status', feedbackId: row.id, status });
      setNotice(`Marked ${STATUS_LABEL[status].toLowerCase()}.`);
      await load();
    } catch (e) {
      setError(toUserMessage(e, 'The status did not change.'));
    } finally {
      setBusyId(null);
    }
  }

  function openTicket(row: FeedbackRow) {
    const who = row.email ?? row.userId ?? 'this account';
    confirm({
      title: `Open a support ticket for ${who}?`,
      description:
        'The ticket is opened in their name with this feedback as its first message. It appears in their Help and Support, and each reply you send there is also emailed to them.',
      confirmLabel: 'Open ticket',
      onConfirm: async () => {
        setBusyId(row.id);
        setError(null);
        try {
          const result = await operatorAction<{ ticketId: string; created: boolean }>({
            action: 'feedback-ticket',
            feedbackId: row.id,
          });
          setNotice(
            result.created
              ? 'Ticket opened. Reply to it under Support.'
              : 'This feedback already has a ticket. Reply to it under Support.',
          );
          await load();
        } catch (e) {
          setError(toUserMessage(e, 'The ticket was not opened.'));
        } finally {
          setBusyId(null);
        }
      },
    });
  }

  const counts = useMemo(() => {
    const result: Record<Filter, number> = { all: rows?.length ?? 0, new: 0, read: 0, resolved: 0 };
    for (const row of rows ?? []) result[row.triageStatus] += 1;
    return result;
  }, [rows]);

  return (
    <div className="flex flex-col gap-4">
      {dialog}
      <div role="group" aria-label="Feedback status" className="flex flex-wrap gap-2">
        {(['new', 'read', 'resolved', 'all'] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
            className={`rounded-md border px-4 py-1.5 text-sm transition-colors ${
              filter === value
                ? 'border-border bg-[var(--chat-surface-selected)] text-foreground'
                : 'border-border bg-card hover:border-input'
            }`}
          >
            {value === 'all' ? 'All' : STATUS_LABEL[value]}
            {rows === null ? null : ` (${counts[value]})`}
          </button>
        ))}
      </div>

      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="text-sm text-muted-foreground">
          {notice}
        </p>
      ) : null}

      {rows === null && error ? (
        <button type="button" className="self-start text-sm underline" onClick={() => void load()}>
          Try again
        </button>
      ) : rows === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : visible.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing here.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {visible.map((row) => (
            <li
              key={row.id}
              data-testid="feedback-item"
              className="rounded-2xl border border-border bg-card p-4"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-sm font-medium">{row.subject || 'No subject'}</span>
                <span className="text-sm text-muted-foreground">
                  {STATUS_LABEL[row.triageStatus]}, {formatDateTime(row.createdAt)}
                </span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {row.email ?? row.userId ?? 'Sent signed out'}
                {row.userId ? (
                  <>
                    {', '}
                    <a
                      href={`/admin?account=${encodeURIComponent(row.userId)}#accounts`}
                      className="underline underline-offset-2"
                    >
                      Open account
                    </a>
                  </>
                ) : null}
              </p>
              {row.pagePath ? (
                <p className="mt-1 font-mono text-sm text-muted-foreground">{row.pagePath}</p>
              ) : null}
              <p className="mt-2 whitespace-pre-wrap text-sm">{row.message}</p>
              <ReportContext context={row.context} />
              {row.diagnostics ? (
                <details className="mt-2 text-sm text-muted-foreground">
                  <summary className="cursor-pointer">Diagnostics</summary>
                  <pre
                    data-testid="feedback-diagnostics"
                    className="mt-1 whitespace-pre-wrap break-all font-mono"
                  >
                    {row.diagnostics}
                  </pre>
                </details>
              ) : null}
              {row.screenshotKey ? <ScreenshotPreview storageKey={row.screenshotKey} /> : null}
              <div className="mt-3 flex flex-wrap gap-2">
                {FEEDBACK_TRIAGE_STATUSES.filter((status) => status !== row.triageStatus).map(
                  (status) => (
                    <button
                      key={status}
                      type="button"
                      disabled={busyId === row.id}
                      onClick={() => void setStatus(row, status)}
                      className={ACTION_CLASS}
                    >
                      Mark {STATUS_LABEL[status].toLowerCase()}
                    </button>
                  ),
                )}
                {row.userId ? (
                  <button
                    type="button"
                    disabled={busyId === row.id}
                    onClick={() => openTicket(row)}
                    className={ACTION_CLASS}
                  >
                    {row.supportTicketId ? 'Ticket opened' : 'Reply with a ticket'}
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
