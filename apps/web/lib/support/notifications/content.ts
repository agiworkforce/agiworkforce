import { COMPANY_SITE_NAME } from '@agiworkforce/types';
import {
  SUPPORT_CASE_CATEGORY_LABEL,
  type SupportCaseCategory,
  type TicketPriority,
} from '@agiworkforce/cloud-contracts/support';

import { escapeHtml } from '@/lib/html-escape';
import { TRANSACTIONAL_EMAIL_FOOTER_STYLE } from '@/lib/services/notification-email-service';

import type { CustomerNotificationEvent, StaffNotificationEvent } from './outbox';

/**
 * Support emails carry no conversation content: no message text, no transcript, no
 * internal note, no amount the customer has not already seen. A customer email names
 * the reference and what happened, and links back to the conversation, where the
 * reply is read and answered (inbound email does not reach a conversation,
 * D-2026-12-13-10). A staff alert names the reference, category and priority, and
 * links to the desk.
 */

export interface EmailContent {
  subject: string;
  text: string;
  html: string;
}

const SUPPORT_NAME = `${COMPANY_SITE_NAME} Support`;

const CUSTOMER_LINE: Readonly<Record<CustomerNotificationEvent, string>> = {
  staff_reply: `You have a new reply from ${SUPPORT_NAME}.`,
  information_requested: `${SUPPORT_NAME} needs a little more information from you to continue.`,
  case_resolved: `${SUPPORT_NAME} marked your request as resolved. If it is not fixed, reply in the conversation and it reopens.`,
  refund_update: `There is an update on your refund request.`,
};

const CUSTOMER_SUBJECT: Readonly<Record<CustomerNotificationEvent, string>> = {
  staff_reply: 'New reply on your support request',
  information_requested: 'We need more information on your support request',
  case_resolved: 'Your support request is resolved',
  refund_update: 'Update on your refund request',
};

const STAFF_SUBJECT: Readonly<Record<StaffNotificationEvent, string>> = {
  staff_case_opened: 'New case',
  staff_customer_waiting: 'Customer waiting',
  staff_case_overdue: 'Overdue',
};

const NO_EMAIL_REPLIES =
  'Replies to this email are not read. To answer, open the conversation with the link above.';

function paragraph(text: string): string {
  return `<p style="margin:0 0 12px">${escapeHtml(text)}</p>`;
}

function wrap(parts: string[]): string {
  return `<div style="font-family:system-ui,sans-serif;font-size:14px;line-height:1.5">${parts.join('')}</div>`;
}

export function buildCustomerEmail(input: {
  event: CustomerNotificationEvent;
  reference: string;
  /** Absolute link to the conversation, or null when none can be given (see the note). */
  conversationUrl: string | null;
}): EmailContent {
  const line = CUSTOMER_LINE[input.event];
  const open = input.conversationUrl
    ? `Open the conversation: ${input.conversationUrl}`
    : 'Open support from the same browser you used, or sign in, to read it.';
  const text = [line, '', `Reference: ${input.reference}`, open, '', NO_EMAIL_REPLIES].join('\n');
  const html = wrap([
    paragraph(line),
    paragraph(`Reference: ${input.reference}`),
    input.conversationUrl
      ? `<p style="margin:0 0 12px"><a href="${escapeHtml(input.conversationUrl)}">Open the conversation</a></p>`
      : paragraph(open),
    `<p style="margin:0;${TRANSACTIONAL_EMAIL_FOOTER_STYLE}">${escapeHtml(NO_EMAIL_REPLIES)}</p>`,
  ]);
  return {
    subject: `[${SUPPORT_NAME}] ${CUSTOMER_SUBJECT[input.event]} (${input.reference})`,
    text,
    html,
  };
}

/** Whoever writes on a recovery or an appeal may not be the customer the case names. */
const UNPROVEN_WAITING = {
  subject: 'Reply waiting',
  line: 'A message on an access recovery or appeal case is waiting for a reply.',
};

const STAFF_LINE: Readonly<Record<StaffNotificationEvent, string>> = {
  staff_case_opened: 'A support case is waiting for a specialist.',
  staff_customer_waiting: 'A customer is waiting for a reply on a support case.',
  staff_case_overdue: 'A support case has passed its response deadline.',
};

export function buildStaffAlertEmail(input: {
  event: StaffNotificationEvent;
  reference: string;
  category: SupportCaseCategory;
  priority: TicketPriority;
  deskUrl: string;
  unprovenRequester: boolean;
}): EmailContent {
  const unproven = input.unprovenRequester && input.event === 'staff_customer_waiting';
  const line = unproven ? UNPROVEN_WAITING.line : STAFF_LINE[input.event];
  const what = unproven ? UNPROVEN_WAITING.subject : STAFF_SUBJECT[input.event];
  const facts = [
    `Reference: ${input.reference}`,
    `Category: ${SUPPORT_CASE_CATEGORY_LABEL[input.category]}`,
    `Priority: ${input.priority}`,
  ];
  const text = [line, '', ...facts, '', `Open it in the support desk: ${input.deskUrl}`].join('\n');
  const html = wrap([
    paragraph(line),
    ...facts.map(paragraph),
    `<p style="margin:0"><a href="${escapeHtml(input.deskUrl)}">Open it in the support desk</a></p>`,
  ]);
  return {
    subject: `[${SUPPORT_NAME}] ${what} ${input.reference} · ${input.priority} · ${SUPPORT_CASE_CATEGORY_LABEL[input.category]}`,
    text,
    html,
  };
}
