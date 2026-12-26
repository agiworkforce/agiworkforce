import { normalizeApprovedSiteOrigin } from '../options/site-allowlist';

export const ONE_TIME_SITE_GRANT_MAX_MS = 30 * 60_000;
/** How long a grant goes on at a time once it is past its limit and its own task still runs. */
export const ONE_TIME_SITE_GRANT_RENEWAL_MS = 60_000;
/** The renewal is decided this long before the grant would end, so it never lapses under the task. */
const RENEWAL_LEAD_MS = 5_000;
const GRANT_ID_PATTERN = /^site_once_[A-Za-z0-9_-]{8,128}$/;

export interface OneTimeSiteGrant {
  grantId: string;
  origin: string;
  hostPermissionAdded: boolean;
  expiresAtMs: number;
}

const grants = new Map<string, OneTimeSiteGrant>();

export function isOneTimeSiteGrantId(value: unknown): value is string {
  return typeof value === 'string' && GRANT_ID_PATTERN.test(value);
}

export function addOneTimeSiteGrant(
  grantId: string,
  origin: string,
  hostPermissionAdded: boolean,
  nowMs = Date.now(),
): OneTimeSiteGrant | null {
  const normalized = normalizeApprovedSiteOrigin(origin);
  if (!normalized || !isOneTimeSiteGrantId(grantId) || grants.has(grantId)) return null;
  const grant = {
    grantId,
    origin: normalized,
    hostPermissionAdded,
    expiresAtMs: nowMs + ONE_TIME_SITE_GRANT_MAX_MS,
  };
  grants.set(grantId, grant);
  return grant;
}

/**
 * What becomes of a grant now: it ends, goes on for its running task, or is looked at again in
 * `checkInMs`.
 */
export function settleOneTimeSiteGrant(
  grantId: string,
  inUse: boolean,
  nowMs = Date.now(),
): { ended: true } | { ended: false; checkInMs: number } {
  const grant = grants.get(grantId);
  if (!grant) return { ended: true };
  if (inUse && grant.expiresAtMs - nowMs <= RENEWAL_LEAD_MS)
    grant.expiresAtMs = nowMs + ONE_TIME_SITE_GRANT_RENEWAL_MS + RENEWAL_LEAD_MS;
  const left = grant.expiresAtMs - nowMs;
  if (left <= 0) return { ended: true };
  return { ended: false, checkInMs: left > RENEWAL_LEAD_MS ? left - RENEWAL_LEAD_MS : left };
}

export function removeOneTimeSiteGrant(grantId: string): OneTimeSiteGrant | null {
  const grant = grants.get(grantId) ?? null;
  grants.delete(grantId);
  return grant;
}

/**
 * The origins under a live grant. A browser task passes the grants it holds, and only those count:
 * what the person allowed for one task is not an answer for another that runs beside it.
 */
export function oneTimeGrantedOrigins(nowMs = Date.now(), held?: readonly string[]): string[] {
  return [
    ...new Set(
      [...grants.values()]
        .filter((grant) => grant.expiresAtMs > nowMs && (held?.includes(grant.grantId) ?? true))
        .map((grant) => grant.origin),
    ),
  ];
}

export function hasOneTimeSiteGrant(
  origin: string,
  nowMs = Date.now(),
  held?: readonly string[],
): boolean {
  const normalized = normalizeApprovedSiteOrigin(origin);
  return normalized !== null && oneTimeGrantedOrigins(nowMs, held).includes(normalized);
}

export function expiredOneTimeSiteGrants(nowMs = Date.now()): OneTimeSiteGrant[] {
  return [...grants.values()].filter((grant) => grant.expiresAtMs <= nowMs);
}

export function listOneTimeSiteGrants(): OneTimeSiteGrant[] {
  return [...grants.values()];
}

/** Drops every live grant whose origin the predicate names (a block on its host), and returns them. */
export function removeOneTimeGrantsWhere(
  predicate: (origin: string) => boolean,
): OneTimeSiteGrant[] {
  const removed: OneTimeSiteGrant[] = [];
  for (const grant of [...grants.values()]) {
    if (!predicate(grant.origin)) continue;
    grants.delete(grant.grantId);
    removed.push(grant);
  }
  return removed;
}
