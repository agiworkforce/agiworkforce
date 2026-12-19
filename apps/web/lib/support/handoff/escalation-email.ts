import 'server-only';

import { escapeHtml } from '@/lib/html-escape';
import { logger } from '@/lib/logger';
import { redactAuditedSecrets } from '@/lib/security/secrets-audit';
import { SITE_URL } from '@/lib/seo/site';
import { safePath } from '@/lib/support/diagnostics/schema';
import {
  describeDiagnostics,
  type SupportDiagnostics,
} from '@agiworkforce/cloud-contracts/support';

import { sendSupportEmail, type SendEmailResult } from './resend-client';
import { getHandoffConfig } from './config';

export interface SupportInboxEmailContent {
  subject: string;
  text: string;
  html: string;
}

/**
 * Every client-supplied value interpolated into a mail's header block passes
 * through this, so a line break or control character in it cannot forge a
 * line such as `Account:` or `Triage it:`.
 */
function singleLine(value: string): string {
  return value.replace(/[\s\p{Cc}]+/gu, ' ').trim();
}

function optionalLine(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const line = singleLine(value);
  return line.length > 0 ? line : null;
}

function emailPagePath(value: string | null): string | null {
  return optionalLine(safePath(value));
}

/** The free-text values describeDiagnostics prints, each reduced to one line. */
function singleLineDiagnostics(diagnostics: SupportDiagnostics): SupportDiagnostics {
  return {
    ...diagnostics,
    appVersion: optionalLine(diagnostics.appVersion),
    ...(diagnostics.appBuild !== undefined ? { appBuild: optionalLine(diagnostics.appBuild) } : {}),
    releaseSha: optionalLine(diagnostics.releaseSha),
    deployEnv: optionalLine(diagnostics.deployEnv),
    platform: optionalLine(diagnostics.platform),
    locale: optionalLine(diagnostics.locale),
    timeZone: optionalLine(diagnostics.timeZone),
    pagePath: emailPagePath(diagnostics.pagePath),
    conversationId: optionalLine(diagnostics.conversationId),
    recentEvents: diagnostics.recentEvents.map((event) => ({
      ...event,
      at: singleLine(event.at),
      message: singleLine(event.message),
    })),
  };
}

export const FEEDBACK_INBOX_PATH = '/admin#feedback';

export interface BugReportEmailInput {
  userId: string;
  source: string;
  subject: string;
  message: string;
  appVersion: string;
  serverRelease: string | null;
  pagePath: string | null;
  conversationId: string | null;
  screenshotAttached: boolean;
  diagnostics: SupportDiagnostics | null;
}

export function buildBugReportEmail(input: BugReportEmailInput): SupportInboxEmailContent {
  const subjectLine = singleLine(redactAuditedSecrets(input.subject));
  const inboxUrl = `${SITE_URL}${FEEDBACK_INBOX_PATH}`;
  const source = singleLine(input.source);

  const text = [
    'A signed-in user reported a bug from the in-product feedback form.',
    '',
    `Subject: ${subjectLine}`,
    `Source: ${source}`,
    `App version: ${optionalLine(input.appVersion) ?? 'unknown'}`,
    `Server release: ${optionalLine(input.serverRelease) ?? 'unknown'}`,
    `Page: ${emailPagePath(input.pagePath) ?? 'not given'}`,
    `Conversation: ${optionalLine(input.conversationId) ?? 'not given'}`,
    `Screenshot: ${input.screenshotAttached ? 'attached, open it in the inbox' : 'none'}`,
    `Account: ${singleLine(input.userId)}`,
    `Triage it: ${inboxUrl}`,
    '',
    'MESSAGE (credentials redacted)',
    redactAuditedSecrets(input.message),
    '',
    input.diagnostics
      ? `DIAGNOSTICS (sent with the report unless the reporter turned them off)\n${redactAuditedSecrets(describeDiagnostics(singleLineDiagnostics(input.diagnostics)))}`
      : 'DIAGNOSTICS: not attached',
  ].join('\n');

  const html = [
    '<div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px;line-height:1.5">',
    `<h2 style="font-family:system-ui,sans-serif">${escapeHtml(subjectLine)}</h2>`,
    `<p><a href="${escapeHtml(inboxUrl)}">Open the feedback inbox</a></p>`,
    `<pre style="white-space:pre-wrap;word-break:break-word">${escapeHtml(text)}</pre>`,
    '</div>',
  ].join('');

  return {
    subject: `[AGI Support] Bug report · ${source} · ${subjectLine}`,
    text,
    html,
  };
}

/**
 * Best effort: the report is already stored and triageable in the inbox, so a
 * mail that cannot be sent is logged and never fails the report.
 */
export async function notifyTeamOfBugReport(input: BugReportEmailInput): Promise<boolean> {
  try {
    const content = buildBugReportEmail(input);
    const sent = await sendSupportEmail({
      to: getHandoffConfig().fallbackEmail,
      subject: content.subject,
      text: content.text,
      html: content.html,
    });
    if (sent.delivered) return true;
    logger.warn(
      { userId: input.userId, source: input.source, reason: sent.reason },
      '[feedback] support team was not emailed about a bug report',
    );
  } catch (error) {
    logger.warn(
      { userId: input.userId, source: input.source, error },
      '[feedback] support team was not emailed about a bug report',
    );
  }
  return false;
}

export interface CustomerTicketEmailInput {
  to: string;
  ticketId: string;
  subject: string;
  body: string;
  followPath: string;
  idempotencyKey: string;
}

export async function sendCustomerTicketEmail(
  input: CustomerTicketEmailInput,
): Promise<SendEmailResult> {
  const subjectLine = singleLine(redactAuditedSecrets(input.subject));
  const followUrl = `${SITE_URL}${input.followPath}`;
  const text = [
    input.body,
    '',
    `Reference: ${input.ticketId}`,
    `Read and answer it at ${followUrl}`,
  ].join('\n');
  const html = [
    '<div style="font-family:system-ui,sans-serif;font-size:14px;line-height:1.5">',
    `<p style="white-space:pre-wrap">${escapeHtml(input.body)}</p>`,
    `<p>Reference: ${escapeHtml(input.ticketId)}</p>`,
    `<p><a href="${escapeHtml(followUrl)}">Read and answer it</a></p>`,
    '</div>',
  ].join('');
  return sendSupportEmail({
    to: input.to,
    subject: `[AGI Support] ${subjectLine}`,
    text,
    html,
    idempotencyKey: input.idempotencyKey,
  });
}
