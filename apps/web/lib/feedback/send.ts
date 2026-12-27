'use client';

import {
  FEEDBACK_PICTURE_TIMEOUT_MS,
  feedbackAnswer,
  type FeedbackReportBody,
} from '@agiworkforce/cloud-contracts';
import type { SupportDiagnostics } from '@agiworkforce/cloud-contracts/support';
import { apiErrorMessage } from '@/lib/client/api-error-message';
import { FEEDBACK_REQUEST_TIMEOUT_MS, postFeedback } from './post';

/** A report as `POST /api/feedback` takes it, with the account it was written under. */
export type OutgoingReport = Omit<FeedbackReportBody, 'metadata'> & {
  written_by?: string | null;
  metadata: FeedbackReportBody['metadata'] & Record<string, unknown>;
  screenshot?: { data_url: string };
  diagnostics?: SupportDiagnostics;
};

export function withoutPicture(report: OutgoingReport): OutgoingReport {
  const { screenshot: _picture, ...rest } = report;
  return rest;
}

export type SendOutcome =
  /** `screenshotStored` is null when no screenshot was sent. */
  | { kind: 'sent'; screenshotStored: boolean | null }
  /** No answer came, so the server may or may not have it. The same id makes a repeat safe. */
  | { kind: 'unreachable' }
  | { kind: 'unavailable'; status: number }
  | { kind: 'limited'; retryAfterMs: number | null; message: string | null }
  /** The session is not the author's: over, or somebody else's. Nothing was stored. */
  | { kind: 'other_session' }
  | { kind: 'refused'; status: number; message: string | null };

function retryAfterMs(response: Response): number | null {
  const seconds = Number(response.headers.get('retry-after') ?? Number.NaN);
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null;
}

/** What the answer says when it is not a yes. Nothing here is about the report's own content. */
function waitingOutcome(
  status: number,
  message: string | null,
  waitMs: number | null,
): SendOutcome {
  if (status === 401 || status === 409) return { kind: 'other_session' };
  if (status === 429) return { kind: 'limited', retryAfterMs: waitMs, message };
  return { kind: 'unavailable', status };
}

export async function sendReport(report: OutgoingReport): Promise<SendOutcome> {
  let response: Response;
  try {
    response = await postFeedback(
      report,
      report.screenshot ? FEEDBACK_PICTURE_TIMEOUT_MS : FEEDBACK_REQUEST_TIMEOUT_MS,
    );
  } catch (error) {
    // The token request answers with its own status when the server refused it.
    const status = (error as { status?: unknown } | null)?.status;
    return typeof status === 'number'
      ? waitingOutcome(status, null, null)
      : { kind: 'unreachable' };
  }
  const { status } = response;
  const body: unknown = await response.json().catch(() => null);
  const message = apiErrorMessage(body, '') || null;
  switch (feedbackAnswer(status, body, Boolean(report.screenshot))) {
    case 'stored': {
      const stored = (body as { screenshot_stored?: unknown }).screenshot_stored;
      return { kind: 'sent', screenshotStored: typeof stored === 'boolean' ? stored : null };
    }
    case 'picture-refused': {
      const outcome = await sendReport(withoutPicture(report));
      return outcome.kind === 'sent' ? { ...outcome, screenshotStored: false } : outcome;
    }
    case 'refused':
      return { kind: 'refused', status, message };
    case 'waits':
    case 'unconfirmed':
      return waitingOutcome(status, message, retryAfterMs(response));
  }
}
