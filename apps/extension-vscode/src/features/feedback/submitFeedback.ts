import {
  FEEDBACK_PATH,
  deviceArchitecture,
  deviceOperatingSystem,
  feedbackReportBody,
  responseRatingRemovePath,
  type FeedbackReportBody,
  type FeedbackReportType,
} from '@agiworkforce/cloud-contracts';
import { PRODUCT_BRAND } from '@agiworkforce/types';
import { randomUUID } from 'node:crypto';
import { release } from 'node:os';
import * as vscode from 'vscode';
import { getAccountToken, getCloudWebOrigin } from '../../utils/api';
import { accountRequestSignal, platformRequestHeaders } from '../../platform/platformHeaders';
import {
  connectionFailureMessage,
  parseRetryAfterMs,
  readAccountRefusal,
} from '../../utils/accountRefusal';
import type { VsCodeDiagnosticsBundle } from '../diagnostics';
import { getExtensionUserAgent, getExtensionVersion } from '../../platform/version';

export type AnswerRating = 'up' | 'down';

const FEEDBACK_SUBJECTS: Record<FeedbackReportType, string> = {
  bug: 'Bug report',
  feature: 'Feature request',
  general: 'Feedback',
};
const SUBJECT_PREVIEW_CHARS = 60;
/** The server will never take these as they are, so sending the same words again cannot help. */
const REFUSED_STATUSES: ReadonlySet<number> = new Set([400, 413, 422]);

export type FeedbackOutcome =
  | { status: 'sent' }
  | { status: 'signed-out' }
  | { status: 'rate-limited'; retryAfterMs?: number }
  | { status: 'refused'; reason: string }
  | { status: 'failed'; reason: string };

interface FeedbackBody {
  subject: string;
  message: string;
  metadata: Record<string, unknown>;
}

function editorFacts(): { platform: string; version: string; userAgent: string } {
  return {
    platform: `${vscode.env.appName} ${vscode.version} on ${process.platform}`,
    version: getExtensionVersion(),
    userAgent: getExtensionUserAgent(),
  };
}

async function sendFeedbackRequest(
  secrets: vscode.SecretStorage,
  request: { path: string; method: 'POST' | 'DELETE'; body?: FeedbackBody },
): Promise<FeedbackOutcome> {
  const token = await getAccountToken(secrets);
  if (token === undefined || token === '') return { status: 'signed-out' };
  try {
    const { body } = request;
    const response = await fetch(`${getCloudWebOrigin()}${request.path}`, {
      method: request.method,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        Authorization: `Bearer ${token}`,
        ...platformRequestHeaders(),
      },
      signal: accountRequestSignal(),
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (response.ok) return { status: 'sent' };
    if (response.status === 429) {
      const retryAfterMs = parseRetryAfterMs(response.headers.get('retry-after'));
      return { status: 'rate-limited', ...(retryAfterMs === undefined ? {} : { retryAfterMs }) };
    }
    const refusal = await readAccountRefusal(response);
    return {
      status: REFUSED_STATUSES.has(response.status) ? 'refused' : 'failed',
      reason: refusal?.message ?? `${PRODUCT_BRAND} answered HTTP ${response.status}`,
    };
  } catch (error) {
    return {
      status: 'failed',
      reason:
        connectionFailureMessage(error) ??
        (error instanceof Error ? error.message : `${PRODUCT_BRAND} could not be reached`),
    };
  }
}

/**
 * The report as it is sent, with an id that stays the same however often it is
 * sent, so one whose answer was lost is stored once.
 */
export function buildFeedbackReport(
  kind: FeedbackReportType,
  text: string,
  diagnostics?: VsCodeDiagnosticsBundle,
): FeedbackReportBody {
  const message = text.trim();
  const facts = editorFacts();
  return feedbackReportBody({
    reportId: randomUUID(),
    source: 'vscode',
    type: kind,
    subject: `${FEEDBACK_SUBJECTS[kind]}: ${message.slice(0, SUBJECT_PREVIEW_CHARS)}`,
    message,
    occurredAt: new Date().toISOString(),
    ...facts,
    client: {
      appVersion: facts.version,
      os: deviceOperatingSystem(process.platform),
      osVersion: release(),
      arch: deviceArchitecture(process.arch),
    },
    ...(diagnostics === undefined ? {} : { diagnostics }),
  });
}

export function submitFeedback(
  secrets: vscode.SecretStorage,
  report: FeedbackReportBody,
): Promise<FeedbackOutcome> {
  return sendFeedbackRequest(secrets, { path: FEEDBACK_PATH, method: 'POST', body: report });
}

export function submitAnswerRating(
  secrets: vscode.SecretStorage,
  rating: AnswerRating,
  answer: { messageId: string; conversationId?: string; modelLabel?: string },
): Promise<FeedbackOutcome> {
  const { platform, version, userAgent } = editorFacts();
  return sendFeedbackRequest(secrets, {
    path: FEEDBACK_PATH,
    method: 'POST',
    body: {
      subject: `Response rated ${rating}`,
      message: `${answer.modelLabel === undefined ? 'An answer' : `An answer from ${answer.modelLabel}`} in VS Code. The answer text stays on the user's device.`,
      metadata: {
        source: 'vscode',
        platform,
        version,
        user_agent: userAgent,
        feedback_context: 'response_rating',
        rating,
        message_id: answer.messageId,
        ...(answer.conversationId === undefined ? {} : { conversation_id: answer.conversationId }),
      },
    },
  });
}

export function removeAnswerRating(
  secrets: vscode.SecretStorage,
  messageId: string,
): Promise<FeedbackOutcome> {
  return sendFeedbackRequest(secrets, {
    path: responseRatingRemovePath(messageId),
    method: 'DELETE',
  });
}
