import 'server-only';

import { createHash, randomBytes } from 'node:crypto';
import { sessionAbsoluteLifetimeMs } from '@/lib/auth/session-policy';
import { getIdentityProvider } from '@/lib/server/identity';
import { getNeonDb } from '@/lib/server/neon-db';

export const DESKTOP_SIGN_IN_GRANT_TTL_SECONDS = 60;

// The provider stamps a session's start on its own clock and the database
// stamps a redemption on its own; the window allows for the two disagreeing.
const CLOCK_SKEW_ALLOWANCE_SECONDS = 60;

const CHALLENGE_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const CODE_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const VERIFIER_PATTERN = /^[A-Za-z0-9_-]{43,128}$/;

export function isDesktopSignInChallenge(value: unknown): value is string {
  return typeof value === 'string' && CHALLENGE_PATTERN.test(value);
}

export function isDesktopSignInCode(value: unknown): value is string {
  return typeof value === 'string' && CODE_PATTERN.test(value);
}

export function isDesktopSignInVerifier(value: unknown): value is string {
  return typeof value === 'string' && VERIFIER_PATTERN.test(value);
}

function codeHash(code: string): string {
  return createHash('sha256').update(code, 'utf8').digest('hex');
}

function challengeFor(verifier: string): string {
  return createHash('sha256').update(verifier, 'utf8').digest('base64url');
}

/**
 * `originSessionStartedAt` is when the lifetime of the session making the grant
 * began, already carried over if that session itself came from a grant. The
 * session the desktop app receives inherits it, so handing a sign-in on never
 * restarts the absolute lifetime. A redeemed grant is kept for that lifetime
 * because it is the only record linking the new session to its origin.
 */
export async function createDesktopSignInGrant(
  userId: string,
  challenge: string,
  originSessionStartedAt: number,
): Promise<string> {
  const code = randomBytes(32).toString('base64url');
  const db = getNeonDb();
  await db.execute(
    `delete from public.desktop_sign_in_grants
      where user_id = $1
        and ((consumed_at is null and expires_at < now())
          or consumed_at < now() - make_interval(secs => $2))`,
    [userId, sessionAbsoluteLifetimeMs() / 1000],
  );
  await db.execute(
    `insert into public.desktop_sign_in_grants
       (user_id, code_hash, code_challenge, expires_at, origin_session_started_at)
     values ($1, $2, $3, now() + make_interval(secs => $4), to_timestamp($5::double precision / 1000))`,
    [userId, codeHash(code), challenge, DESKTOP_SIGN_IN_GRANT_TTL_SECONDS, originSessionStartedAt],
  );
  return code;
}

/**
 * The earliest origin start among this user's grants redeemed in the window in
 * which a ticket minted from them could have become a session that began at
 * `sessionStartedAt`, or null when none was. A ticket is minted only for the
 * grant's own user and lasts DESKTOP_SIGN_IN_GRANT_TTL_SECONDS, so a session it
 * produced started inside that window after the redemption. A grant written
 * before origin starts were recorded counts from its own creation.
 */
export async function readInheritedSessionStart(
  userId: string,
  sessionStartedAt: number,
): Promise<number | null> {
  const rows = await getNeonDb().query<{ origin_started_at: number | string | null }>(
    `select (extract(epoch from min(coalesce(origin_session_started_at, created_at))) * 1000)::double precision
              as origin_started_at
       from public.desktop_sign_in_grants
      where user_id = $1
        and consumed_at is not null
        and consumed_at >= to_timestamp($2::double precision / 1000) - make_interval(secs => $3)
        and consumed_at <= to_timestamp($2::double precision / 1000) + make_interval(secs => $4)`,
    [
      userId,
      sessionStartedAt,
      DESKTOP_SIGN_IN_GRANT_TTL_SECONDS + CLOCK_SKEW_ALLOWANCE_SECONDS,
      CLOCK_SKEW_ALLOWANCE_SECONDS,
    ],
  );
  const raw = rows[0]?.origin_started_at;
  if (raw === null || raw === undefined) return null;
  const startedAt = Number(raw);
  if (!Number.isFinite(startedAt)) {
    throw new Error('Desktop sign-in grant origin start is not a time');
  }
  return startedAt;
}

export async function redeemDesktopSignInGrant(
  code: string,
  verifier: string,
): Promise<string | null> {
  const rows = await getNeonDb().query<{ user_id: string }>(
    `update public.desktop_sign_in_grants
        set consumed_at = now()
      where code_hash = $1
        and code_challenge = $2
        and consumed_at is null
        and expires_at > now()
      returning user_id`,
    [codeHash(code), challengeFor(verifier)],
  );
  return rows[0]?.user_id ?? null;
}

export function mintDesktopSignInTicket(userId: string): Promise<string> {
  return getIdentityProvider().createSignInToken(userId, DESKTOP_SIGN_IN_GRANT_TTL_SECONDS);
}
