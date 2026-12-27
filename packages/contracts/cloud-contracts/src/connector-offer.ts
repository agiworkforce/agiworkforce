import { z } from 'zod';

/**
 * The inline Connect card under a reply, and the one continuation it may
 * start once the person connects the app from that card.
 *
 * The server decides which apps a turn offers and the state of each one from
 * the release, plan, policy and grant owners, then names them on the
 * response in {@link CONNECTOR_OFFER_HEADER}. The offer is saved on the reply's
 * metadata under {@link CONNECTOR_OFFER_METADATA_KEY}, by the client and with the
 * server's own copy of the reply, so the card survives a reload, also one while
 * the reply is written, and a full-page sign-in return.
 */

export const CONNECTOR_OFFER_HEADER = 'X-AGI-Connector-Offer';
export const CONNECTOR_OFFER_METADATA_KEY = 'connectorOffer';
export const CONNECTOR_OFFER_MAX_APPS = 3;

export const CONNECTOR_OFFER_STATES = ['connect', 'upgrade', 'coming_soon'] as const;
export type ConnectorOfferState = (typeof CONNECTOR_OFFER_STATES)[number];

const CONNECTOR_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
const MAX_HEADER_LENGTH = 1_024;

export const ConnectorOfferEntrySchema = z.strictObject({
  id: z.string().regex(CONNECTOR_ID_PATTERN),
  state: z.enum(CONNECTOR_OFFER_STATES),
});
export type ConnectorOfferEntry = z.infer<typeof ConnectorOfferEntrySchema>;

export const ConnectorOfferSchema = z
  .array(ConnectorOfferEntrySchema)
  .min(1)
  .max(CONNECTOR_OFFER_MAX_APPS)
  .refine((entries) => new Set(entries.map((entry) => entry.id)).size === entries.length);
export type ConnectorOffer = z.infer<typeof ConnectorOfferSchema>;

export function encodeConnectorOfferHeader(offer: ConnectorOffer): string {
  return JSON.stringify(ConnectorOfferSchema.parse(offer));
}

export function readConnectorOffer(value: unknown): ConnectorOffer | null {
  const parsed = ConnectorOfferSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function readConnectorOfferHeader(value: string | null | undefined): ConnectorOffer | null {
  if (!value || value.length > MAX_HEADER_LENGTH) return null;
  try {
    return readConnectorOffer(JSON.parse(value));
  } catch {
    return null;
  }
}

/**
 * The continuation intent. Pressing Connect on a card mints a random nonce
 * that rides the OAuth return path in {@link CONNECTOR_CONNECT_INTENT_PARAM};
 * a POST to {@link CONNECTOR_CONNECT_INTENT_PATH} confirms that this user's
 * own authorization carrying that nonce completed, and spends it: a nonce
 * answers completed once. A URL alone never re-sends a turn: the nonce has
 * to match one the same tab or window minted.
 */
export const CONNECTOR_CONNECT_INTENT_PARAM = 'connect_intent';
export const CONNECTOR_CONNECT_INTENT_PATH = '/api/connectors/oauth/intent';
/** Matches the life of the pending authorization the nonce rides on. */
export const CONNECTOR_CONNECT_INTENT_TTL_MS = 10 * 60 * 1000;
export const CONNECTOR_CONNECT_INTENT_PATTERN = /^[0-9a-f]{32}$/;

export function isConnectorConnectIntentNonce(value: unknown): value is string {
  return typeof value === 'string' && CONNECTOR_CONNECT_INTENT_PATTERN.test(value);
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const ConnectorConnectIntentRequestSchema = z.strictObject({
  connectorId: z.string().regex(CONNECTOR_ID_PATTERN),
  nonce: z.string().regex(CONNECTOR_CONNECT_INTENT_PATTERN),
  conversationId: z.string().regex(UUID_PATTERN),
  messageId: z.string().regex(UUID_PATTERN),
});
export type ConnectorConnectIntentRequest = z.infer<typeof ConnectorConnectIntentRequestSchema>;

export const ConnectorConnectIntentResponseSchema = z.strictObject({
  completed: z.boolean(),
  /**
   * False when re-running the reply could repeat a write or an external send
   * it already made; the reply then waits for the person's own Retry.
   */
  continueAutomatically: z.boolean(),
});
export type ConnectorConnectIntentResponse = z.infer<typeof ConnectorConnectIntentResponseSchema>;

/** The nonce a stored return path carries, or null. */
export function connectIntentOfReturnPath(returnPath: string): string | null {
  const queryStart = returnPath.indexOf('?');
  if (queryStart < 0) return null;
  const hashStart = returnPath.indexOf('#', queryStart);
  const query = returnPath.slice(queryStart + 1, hashStart < 0 ? undefined : hashStart);
  const nonce = new URLSearchParams(query).get(CONNECTOR_CONNECT_INTENT_PARAM);
  return isConnectorConnectIntentNonce(nonce) ? nonce : null;
}
