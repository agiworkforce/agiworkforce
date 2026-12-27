'use client';

import { useState, useSyncExternalStore } from 'react';
import { useTranslation } from '@agiworkforce/ui/i18n';
import { FEEDBACK_REPORT_MAX_AGE_DAYS } from '@agiworkforce/cloud-contracts';
import { Button, useConfirmAction } from '@agiworkforce/ui';
import { onPageAccount, pageReaderId } from '@shared/stores/page-account';
import { sendUnsentReports, wasSentFromOutbox } from '@/lib/feedback/outbox';
import {
  onUnsentReports,
  removeUnsentReport,
  shownFeedback,
  type ReportNote,
  type UnsentReport,
} from '@/lib/feedback/unsent-reports';
import { translateUi } from '@agiworkforce/ui/translate';

const NOTHING_KEPT = { reports: [] as UnsentReport[], notes: [] as ReportNote[] };

function subscribe(listener: () => void): () => void {
  const stopReports = onUnsentReports(listener);
  const stopAccount = onPageAccount(listener);
  return () => {
    stopReports();
    stopAccount();
  };
}

function useKeptFeedback() {
  return useSyncExternalStore(
    subscribe,
    () => shownFeedback(pageReaderId()),
    () => NOTHING_KEPT,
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
  const { t } = useTranslation('settings');
  const kept = useKeptFeedback().reports.find(({ report }) => report.report_id === reportId);
  return (
    <>
      <p role="status" className="text-sm text-foreground">
        {!kept
          ? wasSentFromOutbox(reportId)
            ? 'Thanks, your feedback was sent.'
            : 'This feedback is no longer waiting in this browser.'
          : kept.reason === 'refused'
            ? t('feedbackReport.notSentTitle')
            : because === 'offline'
              ? "Saved. It will be sent when you're back online."
              : 'Saved. AGI could not take it just now, so it will be sent again soon.'}
      </p>
      {kept && screenshotLost ? (
        <p role="status" className="text-sm text-muted-foreground">
          Your screenshot was too large to keep here and will not be sent with it.
        </p>
      ) : null}
      <UnsentFeedbackReports />
    </>
  );
}

const writtenAt = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** What became of reports that are no longer kept, until the person has seen it. */
function ReportNotes({ notes }: { notes: readonly ReportNote[] }) {
  const { t } = useTranslation('settings');
  if (notes.length === 0) return null;
  return (
    <div className="flex items-start justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2">
      <ul role="status" className="space-y-1 text-xs text-foreground">
        {notes.map((note) => {
          const date = writtenAt.format(new Date(note.writtenAt));
          return (
            <li key={note.reportId}>
              {note.what === 'expired'
                ? t('feedbackReport.expired', { date, days: FEEDBACK_REPORT_MAX_AGE_DAYS })
                : t('feedbackReport.sentWithoutPicture', { date })}
            </li>
          );
        })}
      </ul>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => notes.forEach((note) => removeUnsentReport(note.reportId))}
      >
        {t('feedbackReport.noteSeen')}
      </Button>
    </div>
  );
}

/** What this person wrote here and AGI does not have yet: to read, to send now, or to delete. */
export function UnsentFeedbackReports() {
  const { reports, notes } = useKeptFeedback();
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
      <ReportNotes notes={notes} />
      {reports.length > 0 ? (
        <section
          aria-label={translateUi(
            'chat',
            'composer.box.feedbackWaiting',
            'Feedback waiting to be sent',
          )}
          className="space-y-2 rounded-lg border border-border bg-card px-3 py-2"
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
                <div className="min-w-0 flex-1">
                  <details>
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
                  </details>
                  {reason === 'refused' ? (
                    <p className="mt-1 text-danger">
                      AGI did not accept this one. Copy what you need, then delete it or send it
                      again.
                    </p>
                  ) : null}
                </div>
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
