export const GMAIL_CONNECTOR_ID = 'gmail';
export const GMAIL_SEND_DRAFT_ACTION = 'send_draft';
export const GMAIL_SERVER_SEND_MESSAGE = 'send_message';
const SERVER_REPLY = 'reply';

/** What a send answers after a question whose email could not be read. */
export const MAIL_NOT_READ_MESSAGE =
  'Nothing was sent, because Gmail could not be read. Try again.';
/** What it answers when the place that asked did not show the email. */
export const MAIL_NOT_SHOWN_MESSAGE =
  'Nothing was sent, because the email was not shown first. Ask for it in the chat.';
export const MAIL_NOT_BY_VOICE_MESSAGE =
  'Nothing was sent, because voice cannot show the email first. Ask for it in the chat.';
/** What a place that cannot show the email says in its question. */
export const MAIL_ONLY_FROM_CHAT =
  'This email can only be sent from the chat, where it is shown first. Allowing it here sends nothing.';

/**
 * The arguments under one spelling: a Google server reads `draft_id` and `draftId` as the same
 * field. Null when a call gives one field twice, because then nobody can say which one counts.
 */
export function gmailArguments(args: Record<string, unknown>): Record<string, unknown> | null {
  const entries = Object.entries(args).map(
    ([key, value]) =>
      [key.replace(/_+([a-z])/g, (_match, letter: string) => letter.toUpperCase()), value] as const,
  );
  return new Set(entries.map(([key]) => key)).size === entries.length
    ? Object.fromEntries(entries)
    : null;
}

/** The calls that send an email their arguments only name by id. */
export function gmailMailById(
  toolName: string,
  args: Record<string, unknown>,
): 'draft' | 'reply' | null {
  if (toolName === GMAIL_SEND_DRAFT_ACTION) return 'draft';
  if (toolName === SERVER_REPLY) return 'reply';
  if (toolName !== GMAIL_SERVER_SEND_MESSAGE) return null;
  const given = gmailArguments(args);
  return given && (given['draftId'] ?? '') === '' ? null : 'draft';
}

export function sendsMailById(
  serverId: string,
  toolName: string,
  args: Record<string, unknown>,
): boolean {
  return serverId === GMAIL_CONNECTOR_ID && gmailMailById(toolName, args) !== null;
}
