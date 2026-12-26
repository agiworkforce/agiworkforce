'use client';

import {
  FEEDBACK_REPORT_QUEUE_MAX,
  RESPONSE_RATING_RATE_LIMITED,
  feedbackReportBody,
  type FeedbackReportType,
} from '@agiworkforce/cloud-contracts';
import type { ReportIdentity } from '@agiworkforce/utils/draft-identity';
import { collectDiagnostics } from '@/lib/support/diagnostics/collect';
import { pageReaderId } from '@shared/stores/page-account';
import { keepForLater, waitBeforeNextAttempt } from './outbox';
import { describeReportingClient, type ReportingClient } from './reporting-client';
import { sendReport, type OutgoingReport, type SendOutcome } from './send';
import { keepUnsentReport, removeUnsentReport } from './unsent-reports';

export interface ReportDraft {
  identity: ReportIdentity;
  /** What the person picked, as the first words of the subject. */
  label: string;
  /** Absent for a report that is of no kind, such as an appeal against a refusal. */
  type?: FeedbackReportType;
  message: string;
  screenshot: string | null;
  conversationId?: string | null;
  withDiagnostics: boolean;
  /** What only this form knows: the answer, the run, why the reply ended. */
  facts?: Record<string, unknown>;
}

export type SubmitResult =
  | { state: 'sent'; screenshotLost: boolean }
  | {
      state: 'saved';
      reportId: string;
      because: 'offline' | 'server';
      screenshotLost: boolean;
    }
  | { state: 'failed'; message: string };

export const FEEDBACK_SEND_FAILED = 'Could not send feedback. Please try again.';
const SESSION_CHANGED =
  'You are no longer signed in as the person who wrote this. Copy your text, reload the page and send it again.';
const NOT_SAVED =
  'Could not send feedback, and this browser could not save it. Keep this window open and try again.';
const NO_ROOM = `You already have ${FEEDBACK_REPORT_QUEUE_MAX} reports waiting to be sent. Delete one of them, or try again when you're back online.`;

const SURFACE_LABELS: Readonly<Record<ReportingClient['source'], string>> = {
  web: 'Web chat',
  desktop: 'Desktop app',
};

function reportOf(
  draft: ReportDraft,
  origin: ReportingClient,
  accountId: string | null,
): OutgoingReport {
  const { type, conversationId } = draft;
  const body = feedbackReportBody({
    ...draft.identity,
    source: origin.source,
    type: type ?? 'general',
    subject: `${draft.label} · ${SURFACE_LABELS[origin.source]}`,
    message: draft.message,
    platform: origin.platform,
    version: origin.version,
    userAgent: origin.userAgent,
    client: origin.client,
    pagePath: window.location.pathname,
    ...(conversationId ? { conversationId } : {}),
  });
  const { type: _type, ...metadata } = body.metadata;
  return {
    ...body,
    ...(accountId === null ? {} : { written_by: accountId }),
    metadata: { ...(type ? body.metadata : metadata), ...draft.facts },
    ...(draft.screenshot ? { screenshot: { data_url: draft.screenshot } } : {}),
    ...(draft.withDiagnostics
      ? {
          diagnostics: collectDiagnostics({
            surface: origin.source,
            appVersion: origin.client.appVersion,
            appBuild: origin.client.appBuild,
            conversationId,
          }),
        }
      : {}),
  } as OutgoingReport;
}

/** Sends, and keeps the report if the page goes away before the answer comes. */
async function sendWhileOpen(
  accountId: string | null,
  report: OutgoingReport,
): Promise<SendOutcome> {
  if (navigator.onLine === false) return { kind: 'unreachable' };
  let left = false;
  const keep = () => {
    left = true;
    keepUnsentReport(accountId, report, 'offline', Date.now() + waitBeforeNextAttempt(1));
  };
  window.addEventListener('pagehide', keep);
  try {
    const outcome = await sendReport(report);
    // The page came back from the browser's cache and its request had gone through.
    if (left && outcome.kind === 'sent') removeUnsentReport(report.report_id);
    return outcome;
  } finally {
    window.removeEventListener('pagehide', keep);
  }
}

/** Sends what somebody wrote. What cannot go now is kept in this browser for the same person. */
export async function submitReport(draft: ReportDraft): Promise<SubmitResult> {
  const accountId = pageReaderId();
  const report = reportOf(draft, await describeReportingClient(), accountId);
  const outcome = await sendWhileOpen(accountId, report);
  switch (outcome.kind) {
    case 'sent':
      return {
        state: 'sent',
        screenshotLost: Boolean(report.screenshot) && outcome.screenshotStored === false,
      };
    case 'unreachable':
    case 'unavailable': {
      const kept = await keepForLater(accountId, report, outcome);
      if (!kept.kept) {
        return { state: 'failed', message: kept.why === 'full' ? NO_ROOM : NOT_SAVED };
      }
      return {
        state: 'saved',
        reportId: report.report_id,
        because: outcome.kind === 'unreachable' ? 'offline' : 'server',
        screenshotLost: kept.withoutPicture,
      };
    }
    case 'limited':
      return { state: 'failed', message: RESPONSE_RATING_RATE_LIMITED };
    case 'other_session':
      return { state: 'failed', message: SESSION_CHANGED };
    case 'refused':
      return { state: 'failed', message: outcome.message ?? FEEDBACK_SEND_FAILED };
  }
}
