import 'server-only';

import { createHash } from 'node:crypto';
import {
  TOOL_APPROVAL_MAIL_MAX_ADDRESSES,
  TOOL_APPROVAL_MAIL_MAX_SUBJECT_CHARS,
  TOOL_APPROVAL_MAIL_MAX_TEXT_CHARS,
  TOOL_APPROVAL_MAX_NAMED_FILES,
  type ToolApprovalMail,
} from '@agiworkforce/cloud-contracts';

import { parseConnectorAuthorizationRequired } from '@/lib/connectors/connect-required';
import {
  GMAIL_SEND_DRAFT_ACTION,
  GMAIL_SERVER_GET_DRAFT,
  GMAIL_SERVER_GET_MESSAGE,
  GMAIL_SERVER_SEND_MESSAGE,
  callGmailServer,
  gmailMessageAttachments,
  type GmailActionResult,
} from '@/lib/connectors/gmail-actions';
import { wholeHtmlText } from '@/lib/url-fetch/url-fetch-tool';
import type { ConnectorServerToolCall } from '@/lib/user-connector-tools';

const GMAIL_LABEL = 'Gmail';
const SERVER_REPLY = 'reply';
const SENT_LABEL = 'SENT';
const ADDRESS_RE = /^[^\s@<>,;"]+@[^\s@<>,;"]+$/;
const MAX_ADDRESS_CHARS = 320;
const MAX_FILE_NAME_CHARS = 255;
const UNREADABLE_MESSAGE =
  "The email couldn't be checked against the one you approved, so nothing was sent.";
const DRAFT_CHANGED_MESSAGE =
  'The draft changed after you approved it, so nothing was sent. Ask again to send it as it is now.';
const REPLY_CHANGED_MESSAGE =
  'Who this reply goes to changed after you approved it, so nothing was sent. Ask again to send it.';

type MailCall = { kind: 'draft'; draftId: string } | { kind: 'reply'; messageId: string };

/** The calls that send an email the arguments only name by id. */
function mailCallOf(toolName: string, args: Record<string, unknown>): MailCall | null {
  const text = (key: string) => {
    const value = args[key];
    return typeof value === 'string' && value.trim() ? value.trim() : null;
  };
  if (toolName === GMAIL_SEND_DRAFT_ACTION) {
    const draftId = text('draft_id');
    return draftId ? { kind: 'draft', draftId } : null;
  }
  if (toolName === GMAIL_SERVER_SEND_MESSAGE) {
    const draftId = text('draftId');
    return draftId ? { kind: 'draft', draftId } : null;
  }
  if (toolName === SERVER_REPLY) {
    const messageId = text('messageId');
    return messageId ? { kind: 'reply', messageId } : null;
  }
  return null;
}

export function sendsMailById(toolName: string, args: Record<string, unknown>): boolean {
  return mailCallOf(toolName, args) !== null;
}

function addressOf(value: unknown): string | null {
  const text =
    typeof value === 'string'
      ? value
      : value && typeof value === 'object'
        ? (value as Record<string, unknown>)['email']
        : null;
  if (typeof text !== 'string') return null;
  const address = (/<([^<>]*)>\s*$/.exec(text)?.[1] ?? text).trim();
  return address.length <= MAX_ADDRESS_CHARS && ADDRESS_RE.test(address) ? address : null;
}

/** Every address of a list, or null when one cannot be read: a list with a gap is not the list. */
function addressesOf(value: unknown): string[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > TOOL_APPROVAL_MAIL_MAX_ADDRESSES) return null;
  const addresses = value.map(addressOf);
  return addresses.every((address) => address !== null) ? addresses : null;
}

function withoutAddresses(addresses: readonly string[], taken: readonly string[]): string[] {
  const seen = new Set(taken.map((address) => address.toLowerCase()));
  return addresses.filter((address) => {
    const key = address.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

interface WholeMail {
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  text: string;
  cut: boolean;
}

const sameWords = (left: string, right: string) =>
  left.replace(/\s+/g, '') === right.replace(/\s+/g, '');

/** What the receiver reads: the HTML version, whenever it says anything the plain one does not. */
function bodyText(plain: unknown, html: unknown): { text: string; cut: boolean } {
  const plainText = typeof plain === 'string' ? plain : '';
  if (typeof html !== 'string' || !html.trim()) return { text: plainText, cut: false };
  const rich = wholeHtmlText(html);
  return !rich.cut && sameWords(rich.text, plainText) ? { text: plainText, cut: false } : rich;
}

function shown(
  kind: ToolApprovalMail['kind'],
  mail: { [Key in keyof Omit<WholeMail, 'cut'>]: WholeMail[Key] | null } & { cut: boolean },
  files: string[] | null,
): ToolApprovalMail {
  const text = mail.text?.slice(0, TOOL_APPROVAL_MAIL_MAX_TEXT_CHARS) ?? null;
  return {
    service: GMAIL_LABEL,
    kind,
    to: mail.to,
    cc: mail.cc,
    bcc: mail.bcc,
    subject: mail.subject?.slice(0, TOOL_APPROVAL_MAIL_MAX_SUBJECT_CHARS) ?? null,
    text,
    cut: mail.cut || (mail.text !== null && text !== mail.text),
    files:
      files && files.length <= TOOL_APPROVAL_MAX_NAMED_FILES
        ? files.map((name) => name.slice(0, MAX_FILE_NAME_CHARS) || 'attachment')
        : null,
  };
}

function hashOf(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export interface GmailApprovalMail {
  mail: ToolApprovalMail;
  /** Names exactly this email, all of its text included; absent when it could not be read. */
  contentHash?: string;
}

type MailRead =
  | { ok: true; whole: WholeMail; contentHash: string; messageId: string | null }
  | { ok: false; failure: GmailActionResult };

const unreadable: MailRead = {
  ok: false,
  failure: { content: UNREADABLE_MESSAGE, isError: true },
};

async function readDraft(
  call: ConnectorServerToolCall,
  toolName: string,
  draftId: string,
): Promise<MailRead> {
  const read = await callGmailServer(call, toolName, GMAIL_SERVER_GET_DRAFT, {
    draftId,
    messageFormat: 'FULL_CONTENT',
  });
  if (!read.ok) return read;
  const draft = read.record;
  if (!draft || typeof draft['id'] !== 'string') return unreadable;
  const to = addressesOf(draft['toRecipients']);
  const cc = addressesOf(draft['ccRecipients']);
  const bcc = addressesOf(draft['bccRecipients']);
  if (!to || !cc || !bcc) return unreadable;
  const subject = typeof draft['subject'] === 'string' ? draft['subject'] : '';
  const messageId = typeof draft['messageId'] === 'string' ? draft['messageId'] : null;
  return {
    ok: true,
    whole: {
      to,
      cc,
      bcc,
      subject,
      ...bodyText(draft['plaintextBody'], draft['htmlBody']),
    },
    // Gmail gives a draft a new message id whenever it is saved, so a changed file shows here too.
    contentHash: hashOf([
      'draft',
      to,
      cc,
      bcc,
      subject,
      draft['plaintextBody'] ?? null,
      draft['htmlBody'] ?? null,
      messageId,
    ]),
    messageId,
  };
}

async function draftFiles(
  call: ConnectorServerToolCall,
  toolName: string,
  messageId: string | null,
): Promise<string[] | null> {
  if (!messageId) return null;
  const read = await callGmailServer(call, toolName, GMAIL_SERVER_GET_MESSAGE, {
    messageId,
    messageFormat: 'PLAIN_TEXT',
  });
  return read.ok && read.record
    ? gmailMessageAttachments(read.record).map((attachment) => attachment.fileName)
    : null;
}

function replyText(args: Record<string, unknown>) {
  return bodyText(args['body'], args['htmlBody']);
}

function replyFiles(args: Record<string, unknown>): string[] {
  const attachments = args['attachments'];
  if (!Array.isArray(attachments)) return [];
  return attachments.map((attachment) => {
    const name = (attachment as Record<string, unknown> | null)?.['filename'];
    return typeof name === 'string' && name ? name : 'attachment';
  });
}

const listed = (value: unknown): value is unknown[] => Array.isArray(value) && value.length > 0;

/**
 * Who a reply reaches, worked out here because Gmail's `reply` tool does not say before it sends.
 * `approvedGmailCall` then passes these addresses on the call, where they override Gmail's own.
 */
async function readReply(
  call: ConnectorServerToolCall,
  toolName: string,
  messageId: string,
  args: Record<string, unknown>,
  ownAddresses: readonly string[],
): Promise<MailRead> {
  const read = await callGmailServer(call, toolName, GMAIL_SERVER_GET_MESSAGE, {
    messageId,
    messageFormat: 'MINIMAL',
  });
  if (!read.ok) return read;
  const message = read.record;
  if (!message) return unreadable;
  const sender = addressOf(message['sender']);
  const originalTo = addressesOf(message['toRecipients']);
  const originalCc = addressesOf(message['ccRecipients']);
  const bcc = addressesOf(args['bcc']);
  const askedTo = listed(args['to']) ? addressesOf(args['to']) : [];
  const askedCc = listed(args['cc']) ? addressesOf(args['cc']) : [];
  if (!sender || !originalTo || !originalCc || !bcc || !askedTo || !askedCc) return unreadable;
  const labels = message['labelIds'];
  const ownMessage = Array.isArray(labels) && labels.includes(SENT_LABEL);
  const everyone = args['replyAll'] === true;
  const own = ownMessage ? [...ownAddresses, sender] : ownAddresses;
  const answered = ownMessage ? originalTo : [sender];
  const defaultTo = everyone
    ? [...answered, ...withoutAddresses(ownMessage ? [] : originalTo, [...answered, ...own])]
    : answered;
  const to = askedTo.length > 0 ? askedTo : defaultTo;
  const cc =
    askedCc.length > 0
      ? askedCc
      : everyone
        ? withoutAddresses(originalCc, [...to, ...bcc, ...own])
        : [];
  if (to.length === 0) return unreadable;
  const subject = typeof message['subject'] === 'string' ? message['subject'] : '';
  return {
    ok: true,
    whole: { to, cc, bcc, subject, ...replyText(args) },
    contentHash: hashOf(['reply', messageId, to, cc, bcc, subject, args['body'], args['htmlBody']]),
    messageId,
  };
}

function readMail(
  toolName: string,
  target: MailCall,
  args: Record<string, unknown>,
  call: ConnectorServerToolCall,
  ownAddresses: readonly string[],
): Promise<MailRead> {
  return target.kind === 'draft'
    ? readDraft(call, toolName, target.draftId)
    : readReply(call, toolName, target.messageId, args, ownAddresses);
}

function unreadMail(target: MailCall, args: Record<string, unknown>): GmailApprovalMail {
  if (target.kind === 'draft') {
    const nothing = { to: null, cc: null, bcc: null, subject: null, text: null, cut: false };
    return { mail: shown('draft', nothing, null) };
  }
  const asked = (key: string) => (listed(args[key]) ? addressesOf(args[key]) : null);
  return {
    mail: shown(
      'reply',
      {
        to: asked('to'),
        cc: asked('cc'),
        bcc: asked('bcc'),
        subject: null,
        ...replyText(args),
      },
      replyFiles(args),
    ),
  };
}

/** The email the call would send now, for the question; null when the arguments already show it. */
export async function readGmailApprovalMail(
  toolName: string,
  args: Record<string, unknown>,
  call: ConnectorServerToolCall,
  ownAddresses: readonly string[],
): Promise<GmailApprovalMail | null> {
  const target = mailCallOf(toolName, args);
  if (!target) return null;
  try {
    const read = await readMail(toolName, target, args, call, ownAddresses);
    if (!read.ok) return unreadMail(target, args);
    const files =
      target.kind === 'draft'
        ? await draftFiles(call, toolName, read.messageId).catch(() => null)
        : replyFiles(args);
    return { mail: shown(target.kind, read.whole, files), contentHash: read.contentHash };
  } catch {
    return unreadMail(target, args);
  }
}

export type ApprovedGmailCall =
  { ok: true; args: Record<string, unknown> } | { ok: false; result: GmailActionResult };

/** The approved call, only while it still sends the email its question showed. */
export async function approvedGmailCall(
  toolName: string,
  args: Record<string, unknown>,
  approvedContentHash: string,
  call: ConnectorServerToolCall,
  ownAddresses: readonly string[],
): Promise<ApprovedGmailCall> {
  const target = mailCallOf(toolName, args);
  if (!target) return { ok: false, result: { content: UNREADABLE_MESSAGE, isError: true } };
  const read = await readMail(toolName, target, args, call, ownAddresses).catch(() => unreadable);
  if (!read.ok) {
    return {
      ok: false,
      result: parseConnectorAuthorizationRequired(read.failure.content)
        ? read.failure
        : { content: UNREADABLE_MESSAGE, isError: true },
    };
  }
  if (read.contentHash !== approvedContentHash) {
    const content = target.kind === 'draft' ? DRAFT_CHANGED_MESSAGE : REPLY_CHANGED_MESSAGE;
    return { ok: false, result: { content, isError: true } };
  }
  if (target.kind === 'draft') return { ok: true, args };
  const { to, cc } = read.whole;
  const { cc: _askedCc, ...rest } = args;
  return {
    ok: true,
    args: { ...rest, to, ...(cc.length > 0 ? { cc } : {}), replyAll: false },
  };
}
