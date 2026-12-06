import { SESSION_HEARTBEAT_INTERVAL_MS } from '@agiworkforce/cloud-contracts/account-security';

export const SESSION_ABSOLUTE_LIFETIME_HOURS_ENV = 'SESSION_ABSOLUTE_LIFETIME_HOURS';

const MINUTE_MS = 60 * 1000;

const DEFAULT_ABSOLUTE_LIFETIME_HOURS = 30 * 24;
const HOUR_MS = 60 * 60 * 1000;

/**
 * Measured from session creation, not last use: the provider's inactivity window
 * renews on every request and so never ends a session that is being used.
 */
export function sessionAbsoluteLifetimeMs(): number {
  const configured = process.env[SESSION_ABSOLUTE_LIFETIME_HOURS_ENV]?.trim();
  if (!configured) return DEFAULT_ABSOLUTE_LIFETIME_HOURS * HOUR_MS;

  const lifetimeMs = Number(configured) * HOUR_MS;
  if (!Number.isFinite(lifetimeMs) || lifetimeMs <= 0) {
    return DEFAULT_ABSOLUTE_LIFETIME_HOURS * HOUR_MS;
  }
  return lifetimeMs;
}

export function isFiniteSessionTimestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function sessionAbsoluteDeadline(createdAt: number | null): number | null {
  return isFiniteSessionTimestamp(createdAt) ? createdAt + sessionAbsoluteLifetimeMs() : null;
}

export function hasOutlivedAbsoluteLifetime(createdAt: number | null, now: number): boolean {
  const deadline = sessionAbsoluteDeadline(createdAt);
  return deadline !== null && deadline <= now;
}

/**
 * Added to the limit the person picked before the server ends a session, so a person who is using
 * the page is never ended by the lag in the record: one heartbeat interval for the throttle on the
 * page, one for transit and the throttle on the store. The page itself signs out at the exact limit.
 */
export const IDLE_ENFORCEMENT_GRACE_MS = 2 * SESSION_HEARTBEAT_INTERVAL_MS;

/**
 * The sign-out limit a person picked in their security settings: minutes with no activity.
 * Unlike the provider's own expiry it is the person's choice, so a missing or unknown last
 * activity never counts as idle, and a limit of zero or less means they chose none.
 */
export function hasOutlivedPickedIdleLimit(
  lastActiveAt: number | null,
  limitMinutes: number,
  now: number,
): boolean {
  if (!isFiniteSessionTimestamp(lastActiveAt) || lastActiveAt > now) return false;
  if (!Number.isFinite(limitMinutes) || limitMinutes <= 0) return false;
  return now - lastActiveAt > limitMinutes * MINUTE_MS + IDLE_ENFORCEMENT_GRACE_MS;
}

/**
 * `idle` is the provider's own expiry, which renews on use and so ends a session
 * that stopped being used; `absolute` is this product's cap on total age.
 */
export type SessionLifetimeBound = 'idle' | 'absolute';

export interface SessionLifetime {
  createdAt: number | null;
  expireAt: number | null;
}

export function hasOutlivedIdleLifetime(expireAt: number | null, now: number): boolean {
  return isFiniteSessionTimestamp(expireAt) && expireAt <= now;
}

/**
 * The one answer to "should this session still be honoured". Both bounds are
 * asked here so a caller cannot enforce one and forget the other.
 */
export function sessionLifetimeExceeded(
  session: SessionLifetime,
  now: number,
): SessionLifetimeBound | null {
  if (hasOutlivedAbsoluteLifetime(session.createdAt, now)) return 'absolute';
  if (hasOutlivedIdleLifetime(session.expireAt, now)) return 'idle';
  return null;
}

export const SESSION_LIFETIME_AUDIT_SOURCE: Readonly<Record<SessionLifetimeBound, string>> =
  Object.freeze({
    absolute: 'absolute_session_timeout',
    idle: 'idle_session_timeout',
  });
