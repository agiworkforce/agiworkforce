import 'server-only';

import { escapeHtml } from '@/lib/html-escape';
import { logger } from '@/lib/logger';
import { redactAuditedSecrets } from '@/lib/security/secrets-audit';
import { SITE_URL } from '@/lib/seo/site';
import { safePath } from '@/lib/support/diagnostics/schema';
import {
  STAFF_QUEUE_PATH,
  describeDiagnostics,
  severityForPriority,
  type SupportDiagnostics,
  type SupportTicket,
  type HandoffReason,
} from '@agiworkforce/cloud-contracts/support';

import type { HandoffSessionRow } from './store';
import { sendSupportEmail, type SendEmailResult } from './resend-client';
import { getHandoffConfig } from './config';

const REASON_COPY: Record<HandoffReason, string> = {
  user_requested: 'The user asked for a human',
  hard_abstain: 'The agent refused to answer (billing / data deletion / security / legal)',
  low_confidence: 'The agent was not confident enough to answer',
  no_citation: 'The agent had no source to cite, so it abstained',
  action_refused: 'The agent refused or failed to run an account action',
};

function formatAt(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? singleLine(value) : date.toISOString();
}

const LINE_BREAK = /\r\n|[\n\r\v\f\u0085\u2028\u2029]/u;

/**
 * Free text that keeps its own line breaks, with every line after the first
 * indented, so nothing in it can start a line that reads as a heading or as
 * another speaker's turn.
 */
function indentedText(value: string): string {
  return value
    .split(LINE_BREAK)
    .map((line) => line.replace(/[\p{Cc}]/gu, (char) => (char === '\t' ? char : ' ')))
    .join('\n    ');
}

export interface EscalationEmailContent {
  subject: string;
  text: string;
  html: string;
  replyTo: string;
}

export function buildEscalationEmail(
  session: HandoffSessionRow,
  options: { droppedTurns?: number; timedOut?: boolean } = {},
): EscalationEmailContent {
  const ctx = session.account_context;
  const plan = ctx.planTier ?? (ctx.signedIn ? 'unknown' : 'signed out');
  const subject = `[AGI Support] ${session.reference_id} · ${session.reason} · ${plan}`;

  const lines: string[] = [];
  lines.push(`Reference: ${session.reference_id}`);
  lines.push(`Raised: ${formatAt(session.created_at)}`);
  lines.push(`Surface: ${session.surface}`);
  lines.push(`Why escalated: ${REASON_COPY[session.reason]}`);
  if (options.timedOut) {
    lines.push(
      'Note: this started as a live chat request. Nobody picked it up before the wait deadline, so it was emailed instead.',
    );
  }
  lines.push('');
  lines.push('SUMMARY');
  lines.push(singleLine(session.summary) || '(no summary supplied)');
  lines.push('');

  lines.push('WHAT THE AGENT ALREADY TRIED');
  if (session.attempted_actions.length === 0) {
    lines.push('(nothing, the agent did not attempt any account action)');
  } else {
    for (const attempt of session.attempted_actions) {
      const detail = attempt.detail ? singleLine(attempt.detail) : '';
      lines.push(
        `- ${singleLine(attempt.action)} → ${singleLine(attempt.outcome)}${detail ? ` (${detail})` : ''} @ ${formatAt(attempt.at)}`,
      );
    }
  }
  lines.push('');

  lines.push('SOURCES THE AGENT CITED');
  if (session.citations.length === 0) {
    lines.push('(none, the agent had nothing to cite)');
  } else {
    for (const citation of session.citations) {
      lines.push(`- ${singleLine(citation.title)}: ${singleLine(citation.url)}`);
    }
  }
  lines.push('');

  lines.push('ACCOUNT CONTEXT (server-derived, not supplied by the client)');
  lines.push(`- Signed in: ${ctx.signedIn ? 'yes' : 'no'}`);
  lines.push(`- User id: ${ctx.userId ?? '(anonymous)'}`);
  lines.push(`- Plan: ${ctx.planTier ?? 'unknown'}`);
  lines.push(`- Subscription status: ${ctx.subscriptionStatus ?? 'unknown'}`);
  lines.push(`- Current period ends: ${ctx.currentPeriodEnd ?? 'unknown'}`);
  lines.push(
    `- Usage: ${ctx.usagePercentage === null ? 'unknown' : `${ctx.usagePercentage}%`}` +
      `${ctx.usageResetAt ? ` (resets ${ctx.usageResetAt})` : ''}`,
  );
  lines.push(
    `- Has usage remaining: ${ctx.hasUsageRemaining === null ? 'unknown' : ctx.hasUsageRemaining ? 'yes' : 'no'}`,
  );
  if (ctx.degraded) lines.push(`- NOTE: ${ctx.degraded}`);
  lines.push('');

  lines.push('SUPPLIED BY THE REQUESTER (not verified)');
  lines.push(`- Contact email: ${singleLine(session.contact_email)}`);
  const pagePath = session.page_path ? singleLine(session.page_path) : '';
  if (pagePath) lines.push(`- Page: ${pagePath}`);
  const locale = session.locale ? singleLine(session.locale) : '';
  if (locale) lines.push(`- Locale: ${locale}`);
  lines.push('');

  lines.push('TRANSCRIPT (oldest first)');
  if (options.droppedTurns && options.droppedTurns > 0) {
    lines.push(`[${options.droppedTurns} earlier turns omitted to fit the size cap]`);
  }
  if (session.transcript.length === 0) {
    lines.push('(empty)');
  } else {
    for (const turn of session.transcript) {
      lines.push(
        `[${formatAt(turn.at)}] ${singleLine(turn.role).toUpperCase()}: ${indentedText(turn.content)}`,
      );
    }
  }

  const text = lines.join('\n');

  const html = [
    '<div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px;line-height:1.5">',
    `<h2 style="font-family:system-ui,sans-serif">${escapeHtml(session.reference_id)}</h2>`,
    `<pre style="white-space:pre-wrap;word-break:break-word">${escapeHtml(text)}</pre>`,
    '</div>',
  ].join('');

  return { subject, text, html, replyTo: session.contact_email };
}

export async function sendEscalationEmail(
  session: HandoffSessionRow,
  options: { droppedTurns?: number; timedOut?: boolean } = {},
): Promise<SendEmailResult> {
  const config = getHandoffConfig();
  const content = buildEscalationEmail(session, options);
  return sendSupportEmail({
    to: config.fallbackEmail,
    subject: content.subject,
    text: content.text,
    html: content.html,
    replyTo: content.replyTo,
  });
}

export interface TicketOpenedEmailInput {
  ticket: SupportTicket;
  userId: string;
}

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

export function buildTicketOpenedEmail({
  ticket,
  userId,
}: TicketOpenedEmailInput): SupportInboxEmailContent {
  const severity = severityForPriority(ticket.priority);
  const subjectLine = singleLine(redactAuditedSecrets(ticket.subject));
  const queueUrl = `${SITE_URL}${STAFF_QUEUE_PATH}`;

  const text = [
    'A customer raised a support ticket in Settings, Help.',
    '',
    `Ticket: ${ticket.id}`,
    `Subject: ${subjectLine}`,
    `Priority: ${ticket.priority} (${severity})`,
    `Support tier: ${ticket.supportTier ?? 'none on record'}`,
    `Account: ${userId}`,
    `Raised: ${formatAt(ticket.createdAt)}`,
    `Answer it: ${queueUrl}`,
    '',
    'MESSAGE (credentials redacted)',
    redactAuditedSecrets(ticket.message),
  ].join('\n');

  const html = [
    '<div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px;line-height:1.5">',
    `<h2 style="font-family:system-ui,sans-serif">${escapeHtml(subjectLine)}</h2>`,
    `<p><a href="${escapeHtml(queueUrl)}">Open the support queue</a></p>`,
    `<pre style="white-space:pre-wrap;word-break:break-word">${escapeHtml(text)}</pre>`,
    '</div>',
  ].join('');

  return {
    subject: `[AGI Support] New ticket ${severity.toUpperCase()} · ${subjectLine}`,
    text,
    html,
  };
}

export async function sendTicketOpenedEmail(
  input: TicketOpenedEmailInput,
): Promise<SendEmailResult> {
  const config = getHandoffConfig();
  const content = buildTicketOpenedEmail(input);
  return sendSupportEmail({
    to: config.fallbackEmail,
    subject: content.subject,
    text: content.text,
    html: content.html,
    idempotencyKey: `support-ticket-opened-${input.ticket.id}`,
  });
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
