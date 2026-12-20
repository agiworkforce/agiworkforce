import { isTrustedConnectUrl } from '@agiworkforce/types';
import { z } from 'zod';

import { ConnectorRefSchema } from './connectors';

export const MAIL_SEND_MAX_RECIPIENTS = 20;
export const MAIL_SEND_MAX_ADDRESS_CHARS = 320;
export const MAIL_SEND_MAX_SUBJECT_CHARS = 250;
export const MAIL_SEND_MAX_BODY_CHARS = 100_000;
export const MAIL_SEND_MAX_REQUEST_BYTES = 512_000;

export const MAIL_SEND_ERROR_CODES = [
  'mail_not_available',
  'mail_trust_boundary',
  'mail_tool_blocked',
  'mail_reconnect_required',
  'mail_send_failed',
  'mail_send_outcome_unknown',
  'mail_already_sent',
  'mail_card_not_found',
  'mail_unfilled_placeholder',
] as const;
export type MailSendErrorCode = (typeof MAIL_SEND_ERROR_CODES)[number];

const MAIL_ADDRESS_PATTERN = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;
const ANGLE_ADDRESS_PATTERN = /<([^<>]*)>\s*$/;
const RECIPIENT_SEPARATOR_PATTERN = /[,;]/;
const LINE_BREAKS_PATTERN = /[\r\n]+/g;

export const MailAddressSchema = z
  .string()
  .trim()
  .max(MAIL_SEND_MAX_ADDRESS_CHARS)
  .regex(MAIL_ADDRESS_PATTERN);

const MailAddressListSchema = z.array(MailAddressSchema).max(MAIL_SEND_MAX_RECIPIENTS);

export const MailDraftSchema = z
  .strictObject({
    to: MailAddressListSchema.min(1),
    cc: MailAddressListSchema,
    bcc: MailAddressListSchema,
    subject: z
      .string()
      .max(MAIL_SEND_MAX_SUBJECT_CHARS)
      .transform((value) => value.replace(LINE_BREAKS_PATTERN, ' ').trim())
      .pipe(z.string().min(1)),
    body: z
      .string()
      .max(MAIL_SEND_MAX_BODY_CHARS)
      .refine((value) => value.trim().length > 0),
  })
  .refine(
    (draft) => draft.to.length + draft.cc.length + draft.bcc.length <= MAIL_SEND_MAX_RECIPIENTS,
    { message: `An email goes to at most ${MAIL_SEND_MAX_RECIPIENTS} addresses.` },
  );
export type MailDraft = z.infer<typeof MailDraftSchema>;

/**
 * The email card a send came from: the assistant message and the card's
 * position among that message's editable fences. With the draft's fingerprint
 * it names one send, for good, on every device.
 */
export const MailCardRefSchema = z.strictObject({
  messageId: z.string().uuid(),
  blockIndex: z.number().int().nonnegative().max(1_000),
  /**
   * The Gmail draft the card stands for, when the host knows it. Without it the server reads
   * the answer's own record of the Gmail draft tools it ran. A card with a draft sends that
   * draft, so the reply stays in its thread and the draft leaves Drafts.
   */
  gmailDraftId: z.string().trim().min(1).max(200).optional(),
});
export type MailCardRef = z.infer<typeof MailCardRefSchema>;

export const MailSendRequestSchema = z.strictObject({
  connectorId: ConnectorRefSchema,
  confirmed: z.literal(true),
  card: MailCardRefSchema,
  draft: MailDraftSchema,
});
export type MailSendRequest = z.input<typeof MailSendRequestSchema>;

/** Message metadata key holding the sends made from that message's email cards. */
export const MAIL_SENDS_METADATA_KEY = 'mailSends' as const;

/**
 * One send from one card. `pending` is written before the connector is asked
 * and blocks every later send of the draft until it settles; a pending record
 * whose outcome was never learned stays, because the email may have gone.
 */
export const MailSendRecordSchema = z.strictObject({
  status: z.enum(['pending', 'sent']),
  blockIndex: z.number().int().nonnegative(),
  fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
  connectorId: ConnectorRefSchema,
  to: z.array(z.string()).max(MAIL_SEND_MAX_RECIPIENTS),
  claimedAt: z.string().datetime({ offset: true }),
  sentAt: z.string().datetime({ offset: true }).optional(),
});
export type MailSendRecord = z.infer<typeof MailSendRecordSchema>;

export function mailSendRecordKey(blockIndex: number, fingerprint: string): string {
  return `${blockIndex}:${fingerprint}`;
}

/** The valid send records a message's metadata holds; anything malformed is ignored. */
export function readMailSendRecords(metadata: unknown): MailSendRecord[] {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return [];
  const raw = (metadata as Record<string, unknown>)[MAIL_SENDS_METADATA_KEY];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  return Object.values(raw).flatMap((entry) => {
    const parsed = MailSendRecordSchema.safeParse(entry);
    return parsed.success ? [parsed.data] : [];
  });
}

/**
 * The text a draft's fingerprint is the SHA-256 of. Client and server both
 * hash the draft as the schema normalizes it, so the card can tell that a
 * stored send is this draft without the record holding the email.
 */
export function mailDraftFingerprintSource(draft: MailDraft): string {
  return JSON.stringify([draft.to, draft.cc, draft.bcc, draft.subject, draft.body]);
}

export const MailCapabilitySchema = z.discriminatedUnion('state', [
  z.strictObject({
    state: z.literal('send'),
    connectorId: ConnectorRefSchema,
    connectorName: z.string().min(1),
    accountLabel: z.string().min(1).nullable(),
  }),
  z
    .strictObject({
      state: z.literal('connect'),
      connectorId: ConnectorRefSchema,
      connectorName: z.string().min(1),
      connectUrl: z.string(),
    })
    .refine((capability) => isTrustedConnectUrl(capability.connectUrl, capability.connectorId), {
      path: ['connectUrl'],
    }),
  z.strictObject({
    state: z.literal('coming_soon'),
    connectorName: z.string().min(1),
  }),
]);
export type MailCapability = z.infer<typeof MailCapabilitySchema>;

export const MailCapabilityResponseSchema = z.strictObject({
  capability: MailCapabilitySchema.nullable(),
});
export type MailCapabilityResponse = z.infer<typeof MailCapabilityResponseSchema>;

export const MailSendResponseSchema = z.strictObject({
  status: z.literal('sent'),
  connectorId: ConnectorRefSchema,
  replayed: z.boolean(),
  sentAt: z.string().datetime({ offset: true }),
});
export type MailSendResponse = z.infer<typeof MailSendResponseSchema>;

export function conversationMailPath(conversationId: string): string {
  return `/api/chat/conversations/${encodeURIComponent(conversationId)}/mail`;
}

export function parseMailRecipients(value: string): string[] {
  return value
    .split(RECIPIENT_SEPARATOR_PATTERN)
    .map((entry) => (ANGLE_ADDRESS_PATTERN.exec(entry)?.[1] ?? entry).trim())
    .filter((entry) => entry.length > 0);
}

/**
 * A fill-in label the model left for the person, such as "[Your name]" or
 * "[Landlord's name]": bracketed text starting with a capital letter (which
 * covers "Your …"), on one line, and not a link label. Lowercase asides such
 * as "[sic]" and numbered citations such as "[1]" are ordinary prose.
 */
const MAIL_PLACEHOLDER_PATTERN = /\[[A-Z][^[\]\n]{0,60}\](?!\()/u;

export const MAIL_PLACEHOLDER_FIELDS = ['to', 'cc', 'bcc', 'subject', 'body'] as const;
export type MailPlaceholderField = (typeof MAIL_PLACEHOLDER_FIELDS)[number];

export interface MailPlaceholder {
  field: MailPlaceholderField;
  text: string;
  index: number;
}

/** The first fill-in label left in a draft, in field order, or null when none remains. */
export function findMailPlaceholder(
  draft: Readonly<Record<MailPlaceholderField, string | readonly string[]>>,
): MailPlaceholder | null {
  for (const field of MAIL_PLACEHOLDER_FIELDS) {
    const raw = draft[field];
    const value = typeof raw === 'string' ? raw : raw.join(', ');
    const match = MAIL_PLACEHOLDER_PATTERN.exec(value);
    if (match) return { field, text: match[0], index: match.index };
  }
  return null;
}
