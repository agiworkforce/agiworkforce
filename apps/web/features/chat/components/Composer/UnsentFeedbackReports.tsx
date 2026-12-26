'use client';

import { useState, useSyncExternalStore } from 'react';
import { Button, useConfirmAction } from '@agiworkforce/ui';
import { onPageAccount, pageReaderId } from '@shared/stores/page-account';
import { sendUnsentReports, wasSentFromOutbox } from '@/lib/feedback/outbox';
import {
  onUnsentReports,
  removeUnsentReport,
  shownUnsentReports,
  type UnsentReport,
} from '@/lib/feedback/unsent-reports';

const NOTHING_WAITS: readonly UnsentReport[] = [];

function subscribe(listener: () => void): () => void {
  const stopReports = onUnsentReports(listener);
  const stopAccount = onPageAccount(listener);
  return () => {
    stopReports();
    stopAccount();
  };
}

function useUnsentReports(): readonly UnsentReport[] {
  return useSyncExternalStore(
    subscribe,
    () => shownUnsentReports(pageReaderId()),
    () => NOTHING_WAITS,
  );
}

/** What became of a report that was kept: it waits until it is seen to have gone. */
export function SavedFeedbackNotice({
  reportId,
  because,
  screenshotLost,
}: {
  reportId: string;
  because: 'offline' | 'server';
  screenshotLost: boolean;
}) {
  const waits = useUnsentReports().some(({ report }) => report.report_id === reportId);
  return (
    <>
      <p role="status" className="text-sm text-foreground">
        {!waits
          ? wasSentFromOutbox(reportId)
            ? 'Thanks, your feedback was sent.'
            : 'This feedback is no longer waiting in this browser.'
          : because === 'offline'
            ? "Saved. It will be sent when you're back online."
            : 'Saved. AGI could not take it just now, so it will be sent again soon.'}
      </p>
      {waits && screenshotLost ? (
        <p role="status" className="text-sm text-muted-foreground">
          Your screenshot was too large to keep here and will not be sent with it.
        </p>
      ) : null}
      <UnsentFeedbackReports />
    </>
  );
}

const writtenAt = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** What this person wrote here and AGI does not have yet: to read, to send now, or to delete. */
export function UnsentFeedbackReports() {
  const reports = useUnsentReports();
  const [sending, setSending] = useState(false);
  const { confirm, dialog } = useConfirmAction();

  const sendNow = async () => {
    setSending(true);
    try {
      await sendUnsentReports('person');
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      {reports.length > 0 ? (
        <section
          aria-label="Feedback waiting to be sent"
          className="space-y-2 rounded-lg border border-border/70 bg-muted/30 px-3 py-2"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium text-foreground">
              Waiting to be sent ({reports.length})
            </h3>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void sendNow()}
              isLoading={sending}
            >
              Send now
            </Button>
          </div>
          <ul className="max-h-40 space-y-2 overflow-y-auto">
            {reports.map(({ report, reason }) => (
              <li key={report.report_id} className="flex items-start justify-between gap-2 text-xs">
                <details className="min-w-0 flex-1">
                  <summary className="cursor-pointer truncate text-foreground">
                    {report.message}
                  </summary>
                  <p className="mt-1 whitespace-pre-wrap break-words text-muted-foreground">
                    {report.message}
                  </p>
                  <p className="mt-1 text-muted-foreground">
                    Written {writtenAt.format(new Date(report.occurred_at))}
                    {report.screenshot ? ', with a screenshot' : ''}
                  </p>
                  {reason === 'refused' ? (
                    <p className="mt-1 text-danger">
                      AGI did not accept this one. Copy what you need, then delete it or send it
                      again.
                    </p>
                  ) : null}
                </details>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Delete the unsent feedback: ${report.message.slice(0, 80)}`}
                  onClick={() =>
                    confirm({
                      title: 'Delete this unsent feedback?',
                      description:
                        'It has not reached AGI. What you wrote is removed from this browser and cannot be recovered.',
                      confirmLabel: 'Delete',
                      onConfirm: () => removeUnsentReport(report.report_id),
                    })
                  }
                >
                  Delete
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {dialog}
    </>
  );
}
