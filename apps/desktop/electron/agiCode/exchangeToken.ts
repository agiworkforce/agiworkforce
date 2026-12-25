import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** How long the server accepts an exchange token. It is minted and spent in one call. */
export const EXCHANGE_TOKEN_LIFETIME_MS = 10_000;

const EXCHANGE_PURPOSE = 'agi-code-exchange';
const READINESS_PURPOSE = 't3-desktop-readiness';

export function createSecret(): string {
  return randomBytes(32).toString('hex');
}

function mac(secret: string, message: string): string {
  return createHmac('sha256', secret).update(message, 'utf8').digest('hex');
}

/**
 * What the shell trades for a session. The nonce makes it worth one session
 * and the time in it makes it worthless seconds later, so a token that leaked
 * from a log or a crash report opens nothing.
 */
export function mintExchangeToken(secret: string, nowMs: number): string {
  const expiresAt = nowMs + EXCHANGE_TOKEN_LIFETIME_MS;
  const nonce = randomBytes(16).toString('hex');
  return `${expiresAt}.${nonce}.${mac(secret, `${EXCHANGE_PURPOSE}:${expiresAt}:${nonce}`)}`;
}

/**
 * The server answers a challenge with a value only the secret can make. Any
 * program of this user can take a free port first, so nothing is sent to the
 * port before this holds.
 */
export function isReadinessProof(secret: string, challenge: string, proof: string): boolean {
  const expected = Buffer.from(mac(secret, `${READINESS_PURPOSE}:${challenge}`), 'utf8');
  const presented = Buffer.from(proof.trim(), 'utf8');
  return expected.length === presented.length && timingSafeEqual(expected, presented);
}
