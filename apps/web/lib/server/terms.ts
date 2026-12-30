import 'server-only';

import { after } from 'next/server';
import type { KeyValueStore } from '@agiworkforce/key-value';

import { getNeonDb } from '@/lib/server/neon-db';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import { POLICY_LAST_UPDATED } from '@/lib/legal-constants';
import { logger } from '@/lib/logger';
import { recordFailure } from '@/lib/observability/metrics';
import { readRedisWithinBudget, wasRedisReadAbandoned } from '@/lib/server/bounded-redis-read';
import { sharedKeyValueStore } from '@/lib/server/shared-key-value-store';

export const CURRENT_TERMS_VERSION: string = POLICY_LAST_UPDATED.terms;

/**
 * Every screen that takes an acceptance links the live Privacy Policy, so the
 * version in force when the acceptance arrives is the one the person was shown.
 */
const SHOWN_PRIVACY_NOTICE_VERSION: string = POLICY_LAST_UPDATED.privacy;

/**
 * The oldest accepted version that still lets an account work, and the date it
 * starts to bind. As ChatGPT and Claude do, a revision is announced ahead of
 * time and continued use accepts it: an account on an older version keeps
 * working and is told about the new one. Only a material change sets these,
 * with an effective date at least MATERIAL_TERMS_GRACE_DAYS after publication,
 * and only after that date does an account still on an older version have to
 * accept before it can chat. Null means no revision is binding yet.
 */
export const MIN_REQUIRED_TERMS_VERSION: string | null = null;
export const MIN_REQUIRED_TERMS_EFFECTIVE_AT: string | null = null;
export const MATERIAL_TERMS_GRACE_DAYS = 30;

export type TermsAcceptanceSurface = 'web-signup' | 'web-login' | 'mobile-auth';

export interface TermsAcceptance {
  version: string;
  acceptedAt: string;
  surface: string | null;
}

interface TermsAcceptanceRow {
  terms_version: string | null;
  terms_accepted_at: Date | string | null;
  terms_accepted_surface: string | null;
}

function toAcceptance(row: TermsAcceptanceRow | undefined): TermsAcceptance | null {
  if (!row?.terms_version || !row.terms_accepted_at) return null;
  const acceptedAt =
    row.terms_accepted_at instanceof Date
      ? row.terms_accepted_at.toISOString()
      : new Date(row.terms_accepted_at).toISOString();
  return {
    version: row.terms_version,
    acceptedAt,
    surface: row.terms_accepted_surface,
  };
}

async function readTermsAcceptance(userId: string): Promise<TermsAcceptance | null> {
  const rows = await createClaimedUserScopedDb(getNeonDb(), {
    userId,
    organizationId: null,
  }).query<TermsAcceptanceRow>(
    `select terms_version, terms_accepted_at, terms_accepted_surface
       from public.profiles
      where id = $1
      limit 1`,
    [userId],
  );
  return toAcceptance(rows[0]);
}

export async function hasAcceptedCurrentTerms(userId: string): Promise<boolean> {
  const acceptance = await readTermsAcceptance(userId);
  return acceptance !== null && acceptance.version >= CURRENT_TERMS_VERSION;
}

export type TermsStanding =
  | { kind: 'current' }
  | { kind: 'notice'; acceptedVersion: string | null; requiredFrom: string | null }
  | { kind: 'required'; reason: 'never_accepted' | 'superseded' };

export interface TermsPolicy {
  current: string;
  minRequired: string | null;
  minRequiredEffectiveAt: string | null;
}

const LIVE_TERMS_POLICY: TermsPolicy = {
  current: CURRENT_TERMS_VERSION,
  minRequired: MIN_REQUIRED_TERMS_VERSION,
  minRequiredEffectiveAt: MIN_REQUIRED_TERMS_EFFECTIVE_AT,
};

/**
 * Where an account stands against the published terms. Versions are ISO dates,
 * so they order as strings. An account with no acceptance at all never agreed
 * to anything and is refused; one on an older version is refused only once a
 * material revision above it has passed its effective date.
 */
export function termsStandingFor(
  acceptance: Pick<TermsAcceptance, 'version'> | null,
  now: Date = new Date(),
  policy: TermsPolicy = LIVE_TERMS_POLICY,
): TermsStanding {
  if (!acceptance) return { kind: 'required', reason: 'never_accepted' };
  if (acceptance.version >= policy.current) return { kind: 'current' };
  const bindingRevisionPending =
    policy.minRequired !== null && acceptance.version < policy.minRequired;
  if (bindingRevisionPending && policy.minRequiredEffectiveAt !== null) {
    if (now.getTime() >= Date.parse(policy.minRequiredEffectiveAt)) {
      return { kind: 'required', reason: 'superseded' };
    }
    return {
      kind: 'notice',
      acceptedVersion: acceptance.version,
      requiredFrom: policy.minRequiredEffectiveAt,
    };
  }
  return { kind: 'notice', acceptedVersion: acceptance.version, requiredFrom: null };
}

const CURRENT_CACHE_TTL_MS = 5 * 60_000;
const CURRENT_CACHE_MAX_ENTRIES = 10_000;
const SHARED_ACCEPTANCE_TTL_SECONDS = 5 * 60;
const SHARED_ACCEPTANCE_KEY_PREFIX = 'terms-acceptance:v1';

/**
 * Accounts this instance has read on the current version. Acceptance only
 * moves an account forward and the published version is fixed for the life of
 * a process, so nothing another instance records can make an entry here wrong.
 * Every other standing can be changed by an acceptance landing elsewhere and is
 * never held in process memory.
 */
const currentOnThisInstance = new Map<string, number>();

interface SharedAcceptance {
  version: string;
}

const TERMS_VERSION_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isTermsVersion(value: unknown): value is string {
  return typeof value === 'string' && TERMS_VERSION_PATTERN.test(value);
}

function sharedAcceptanceKey(userId: string): string {
  return `${SHARED_ACCEPTANCE_KEY_PREFIX}:${userId}`;
}

function sharedStore(): KeyValueStore | null {
  return sharedKeyValueStore(process.env.NODE_ENV);
}

function rememberCurrent(userId: string, now: number): void {
  if (currentOnThisInstance.size >= CURRENT_CACHE_MAX_ENTRIES) {
    const oldest = currentOnThisInstance.keys().next().value;
    if (oldest !== undefined) currentOnThisInstance.delete(oldest);
  }
  currentOnThisInstance.set(userId, now + CURRENT_CACHE_TTL_MS);
}

/** Undefined on a miss or an unavailable store: the caller reads Postgres. */
async function readSharedAcceptance(
  store: KeyValueStore,
  userId: string,
): Promise<SharedAcceptance | undefined> {
  try {
    const cached = await readRedisWithinBudget(
      store.get<SharedAcceptance>(sharedAcceptanceKey(userId)),
    );
    if (wasRedisReadAbandoned(cached) || !cached) return undefined;
    return isTermsVersion(cached.version) ? cached : undefined;
  } catch (error) {
    logger.debug({ error, userId }, '[terms] shared acceptance read failed');
    return undefined;
  }
}

/**
 * A reader only fills an empty slot. Its Postgres read may have started before
 * an acceptance committed, and the accepting request overwrites the slot after
 * its own write, so a reader that loses that race can never put the older
 * version back over the newer one. An account with no acceptance is never
 * stored: were the accepting request unable to reach the store, a stored
 * refusal would lock the account out of chat until it expired.
 */
function fillSharedAcceptance(store: KeyValueStore, userId: string, version: string): void {
  const pending = store
    .set(sharedAcceptanceKey(userId), { version } satisfies SharedAcceptance, {
      ttlSeconds: SHARED_ACCEPTANCE_TTL_SECONDS,
      onlyIfAbsent: true,
    })
    .then(
      () => undefined,
      (error: unknown) => {
        logger.debug({ error, userId }, '[terms] shared acceptance fill failed');
      },
    );
  try {
    after(pending);
  } catch {
    void pending;
  }
}

/**
 * The acceptance is already in Postgres when it is published, so a store that
 * does not answer counts as one that failed: the person accepting never waits
 * on it.
 */
async function finishWithinBudget(write: Promise<unknown>): Promise<void> {
  if (wasRedisReadAbandoned(await readRedisWithinBudget(write))) {
    throw new Error('The shared store did not answer in time');
  }
}

async function publishAcceptance(userId: string, version: string): Promise<void> {
  forgetTermsStanding(userId);
  const store = sharedStore();
  if (!store) return;
  const key = sharedAcceptanceKey(userId);
  try {
    await finishWithinBudget(
      store.set(key, { version } satisfies SharedAcceptance, {
        ttlSeconds: SHARED_ACCEPTANCE_TTL_SECONDS,
      }),
    );
    return;
  } catch (error) {
    logger.warn({ error, userId }, '[terms] could not publish acceptance; clearing the slot');
  }
  try {
    await finishWithinBudget(store.delete(key));
  } catch (error) {
    // Other instances may report the older version until the slot expires.
    logger.error({ error, userId }, '[terms] acceptance not visible to other instances');
    recordFailure('database', 'terms_acceptance_cache_stale');
  }
}

/**
 * The standing every chat turn asks for, cheap on the hot path and right on
 * every instance. An account on the current version is answered from process
 * memory. Any other account is answered from the shared store the accepting
 * request writes through, or from Postgres when that store has nothing, so an
 * acceptance is seen on the next turn wherever it lands. The standing itself
 * is worked out on each call, so a material revision binds at its effective
 * date rather than when a cached answer expires. A shared version that would
 * refuse the account is checked against Postgres first, so a slot an acceptance
 * could not update never refuses an account that has accepted.
 */
export async function readTermsStanding(
  userId: string,
  policy: TermsPolicy = LIVE_TERMS_POLICY,
): Promise<TermsStanding> {
  const now = Date.now();
  const currentUntil = currentOnThisInstance.get(userId);
  if (currentUntil !== undefined) {
    if (currentUntil > now) return { kind: 'current' };
    currentOnThisInstance.delete(userId);
  }

  const store = sharedStore();
  const shared = store ? await readSharedAcceptance(store, userId) : undefined;
  let standing = shared ? termsStandingFor(shared, new Date(now), policy) : undefined;
  if (!standing || standing.kind === 'required') {
    const acceptance = await readTermsAcceptance(userId);
    if (store && acceptance) fillSharedAcceptance(store, userId, acceptance.version);
    standing = termsStandingFor(acceptance, new Date(now), policy);
  }

  if (standing.kind === 'current') rememberCurrent(userId, now);
  return standing;
}

/**
 * The page and device-sign-in gates' question: must this account accept before
 * it continues? Only with no acceptance on record or past a material
 * revision's effective date; an older valid version continues and is told
 * about the new one. A failed read lets the account through, logged and
 * counted, because this is a notice requirement, not a safety switch.
 */
export async function mustAcceptTerms(userId: string, gate: string): Promise<boolean> {
  try {
    return (await readTermsStanding(userId)).kind === 'required';
  } catch (error) {
    logger.error(
      { error, userId, gate },
      '[terms] acceptance unreadable; letting the account through',
    );
    recordFailure('database', 'terms_acceptance_unreadable');
    return false;
  }
}

export function forgetTermsStanding(userId?: string): void {
  if (userId === undefined) currentOnThisInstance.clear();
  else currentOnThisInstance.delete(userId);
}

export const TERMS_NOTICE_HEADER = 'X-AGI-Terms-Notice';
export const TERMS_REQUIRED_FROM_HEADER = 'X-AGI-Terms-Required-From';

/**
 * The notice a client can surface when the account works under an older
 * version: the version now published and, when a material revision is pending,
 * the date after which it has to be accepted.
 */
export function termsNoticeHeaders(standing: TermsStanding): Record<string, string> {
  if (standing.kind !== 'notice') return {};
  return {
    [TERMS_NOTICE_HEADER]: CURRENT_TERMS_VERSION,
    ...(standing.requiredFrom ? { [TERMS_REQUIRED_FROM_HEADER]: standing.requiredFrom } : {}),
  };
}

export async function hasAcceptedAnyTerms(userId: string): Promise<boolean> {
  return (await readTermsAcceptance(userId)) !== null;
}

export async function recordTermsAcceptance(
  userId: string,
  surface: TermsAcceptanceSurface,
): Promise<TermsAcceptance> {
  const db = createClaimedUserScopedDb(getNeonDb(), { userId, organizationId: null });
  const written = await db.query<TermsAcceptanceRow>(
    `insert into public.profiles (id, terms_version, terms_accepted_at, terms_accepted_surface, privacy_notice_version, updated_at)
     values ($1, $2, now(), $3, $4, now())
     on conflict (id) do update
        set terms_version = excluded.terms_version,
            terms_accepted_at = excluded.terms_accepted_at,
            terms_accepted_surface = excluded.terms_accepted_surface,
            privacy_notice_version = excluded.privacy_notice_version,
            updated_at = now()
      where public.profiles.terms_version is null
         or public.profiles.terms_version < excluded.terms_version
     returning terms_version, terms_accepted_at, terms_accepted_surface`,
    [userId, CURRENT_TERMS_VERSION, surface, SHOWN_PRIVACY_NOTICE_VERSION],
  );
  const recorded = toAcceptance(written[0]) ?? (await readTermsAcceptance(userId));
  if (recorded) {
    await publishAcceptance(userId, recorded.version);
    return recorded;
  }

  throw new Error(`Terms acceptance for ${userId} was neither written nor found`);
}
