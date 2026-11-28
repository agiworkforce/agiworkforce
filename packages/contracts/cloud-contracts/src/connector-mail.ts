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

export const MailSendRequestSchema = z.strictObject({
  connectorId: ConnectorRefSchema,
  confirmed: z.literal(true),
  draft: MailDraftSchema,
});
export type MailSendRequest = z.input<typeof MailSendRequestSchema>;

export const MailCapabilitySchema = z.discriminatedUnion('state', [
  z.strictObject({
    state: z.literal('send'),
    connectorId: ConnectorRefSchema,
    connectorName: z.string().min(1),
    accountLabel: z.string().min(1).nullable(),
  }),
  z.strictObject({
    state: z.literal('connect'),
    connectorId: ConnectorRefSchema,
    connectorName: z.string().min(1),
    connectUrl: z.string().startsWith('/'),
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
