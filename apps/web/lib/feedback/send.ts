'use client';

import type { FeedbackReportBody } from '@agiworkforce/cloud-contracts';
import type { SupportDiagnostics } from '@agiworkforce/cloud-contracts/support';
import { apiErrorMessage } from '@/lib/client/api-error-message';
import { FEEDBACK_REQUEST_TIMEOUT_MS, postFeedback } from './post';

/** A picture is megabytes, and a report with one must still get through on a slow line. */
const PICTURE_REQUEST_TIMEOUT_MS = 90_000;

/** A report as `POST /api/feedback` takes it, with the account it was written under. */
export type OutgoingReport = Omit<FeedbackReportBody, 'metadata'> & {
  written_by?: string | null;
  metadata: FeedbackReportBody['metadata'] & Record<string, unknown>;
  screenshot?: { data_url: string };
  diagnostics?: SupportDiagnostics;
};

export type SendOutcome =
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

function outcomeOfStatus(
  status: number,
  message: string | null,
  waitMs: number | null,
): SendOutcome {
  if (status === 401 || status === 409) return { kind: 'other_session' };
  if (status === 429) return { kind: 'limited', retryAfterMs: waitMs, message };
  if (status >= 500) return { kind: 'unavailable', status };
  return { kind: 'refused', status, message };
}

export async function sendReport(report: OutgoingReport): Promise<SendOutcome> {
  let response: Response;
  try {
    response = await postFeedback(
      report,
      report.screenshot ? PICTURE_REQUEST_TIMEOUT_MS : FEEDBACK_REQUEST_TIMEOUT_MS,
    );
  } catch (error) {
    // The token request answers with its own status when the server refused it.
    const status = (error as { status?: unknown } | null)?.status;
    return typeof status === 'number'
      ? outcomeOfStatus(status, null, null)
      : { kind: 'unreachable' };
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    return outcomeOfStatus(
      response.status,
      apiErrorMessage(body, '') || null,
      retryAfterMs(response),
    );
  }
  const stored = (body as { screenshot_stored?: unknown } | null)?.screenshot_stored;
  return { kind: 'sent', screenshotStored: typeof stored === 'boolean' ? stored : null };
}
