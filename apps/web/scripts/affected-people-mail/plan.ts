import { escapeHtml } from '@/lib/html-escape';
import { isValidEmail } from '@/lib/support/handoff/config';

const ACCOUNT_ID_RE = /^user_[A-Za-z0-9]+$/u;
const SUBJECT_RE = /^subject:\s*(\S.*)$/iu;
const DRILL_MARK = '[DRILL]';
const UNFILLED_RE = /\[[^\]]+\]/gu;
const SHOWN_LINE_LIMIT = 10;

export class MailRefusal extends Error {}

export interface RecipientList {
  addresses: string[];
  accountIds: string[];
}

export interface Message {
  subject: string;
  text: string;
  html: string;
}

/** One address or account id on a line; empty lines and lines that start with # are skipped. */
export function parseRecipients(file: string): RecipientList {
  const addresses = new Map<string, string>();
  const accountIds = new Set<string>();
  const unread: number[] = [];
  file.split(/\r?\n/u).forEach((raw, index) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    if (ACCOUNT_ID_RE.test(line)) accountIds.add(line);
    else if (isValidEmail(line)) addresses.set(line.toLowerCase(), line);
    else unread.push(index + 1);
  });
  if (unread.length > 0) {
    const shown = unread.slice(0, SHOWN_LINE_LIMIT).join(', ');
    const more =
      unread.length > SHOWN_LINE_LIMIT ? ` and ${unread.length - SHOWN_LINE_LIMIT} more` : '';
    throw new MailRefusal(
      `Lines ${shown}${more} of the recipients file are neither an address nor an account id.`,
    );
  }
  return { addresses: [...addresses.values()], accountIds: [...accountIds] };
}

/** `Subject: …` on the first line, an empty line, then the text people read. */
export function parseMessage(file: string): Message {
  const [first = '', ...rest] = file.replace(/^\uFEFF/u, '').split(/\r?\n/u);
  const subject = SUBJECT_RE.exec(first.trim())?.[1]?.trim();
  const text = rest.join('\n').trim();
  if (!subject) throw new MailRefusal('The first line of the message has to be "Subject: …".');
  if (!text) throw new MailRefusal('The message has no text under its subject.');
  const unfilled = [...`${subject}\n${text}`.matchAll(UNFILLED_RE)]
    .map(([mark]) => mark)
    .filter((mark) => mark !== DRILL_MARK);
  if (unfilled.length > 0) {
    throw new MailRefusal(
      `The message still has parts to fill in: ${[...new Set(unfilled)].slice(0, SHOWN_LINE_LIMIT).join(' ')}`,
    );
  }
  const html = text
    .split(/\n{2,}/u)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replaceAll('\n', '<br>')}</p>`)
    .join('\n');
  return { subject, text, html };
}

export interface RecordedOutcome {
  campaignId: string;
  to: string;
  delivered: boolean;
}

/** Who an earlier run of this campaign reached: the mail service forgets its own duplicate keys after a day. */
export function reachedBefore(report: string, campaignId: string): Set<string> {
  const reached = new Set<string>();
  for (const line of report.split('\n')) {
    if (!line.trim()) continue;
    const outcome = JSON.parse(line) as RecordedOutcome;
    if (outcome.campaignId === campaignId && outcome.delivered) {
      reached.add(outcome.to.toLowerCase());
    }
  }
  return reached;
}

export function maskAddress(address: string): string {
  const [name = '', domain = ''] = address.split('@');
  return `${name.slice(0, 1)}***@${domain}`;
}
