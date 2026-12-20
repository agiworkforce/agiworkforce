import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  getTierPolicy,
  isFreeBillingPlanTier,
  normalizeBillingPlanTier,
} from '@agiworkforce/types';
import { exhaustedTierUnitRefusal } from '@/lib/services/tier-unit-quota-service';
import type { ManagedUsageRequestError } from '@/lib/services/managed-usage-request-service';
import { LIVE_VOICE_BLOCK_SECONDS, LIVE_VOICE_LEASE_SECONDS } from './live-voice-billing';

const SECONDS_PER_MINUTE = 60;
const GRANT_EVENT = 'free_voice_seconds_granted';
const SETTLED_EVENT = 'free_voice_seconds_settled';
const USER_LOCK_PREFIX = 'free-voice:';

/**
 * How long a grant nobody settled still counts against the month. A running
 * call renews its grant every block and a call whose tab went away is settled
 * by the voice session sweep within the session lease, so a grant older than
 * both belongs to an attempt that died before it could settle and used nothing.
 */
const UNSETTLED_GRANT_SECONDS = LIVE_VOICE_LEASE_SECONDS + LIVE_VOICE_BLOCK_SECONDS;

export type FreeVoiceUse = 'live' | 'dictation';

export interface FreeVoiceSessionState {
  grantedSeconds: number;
  /** Null while the session is still running. */
  settledSeconds: number | null;
}

export type FreeVoiceGrant =
  | {
      granted: true;
      grantedSeconds: number;
      /** False when this stretch had already been given to the session. */
      fresh: boolean;
    }
  | { granted: false; reason: 'allowance_used' | 'session_settled'; resetsAt: string };

/**
 * The seconds of voice a plan with no paid usage ledger is given each calendar
 * month, or null for a plan whose voice is paid from its usage budget instead.
 */
export function freeVoiceAllowanceSeconds(planTier: string | null | undefined): number | null {
  if (!isFreeBillingPlanTier(planTier)) return null;
  const minutes = getTierPolicy(planTier).voiceMinutesPerMonth ?? 0;
  return Math.max(0, Math.trunc(minutes)) * SECONDS_PER_MINUTE;
}

/**
 * What a session already running on the allowance is held to. Its owner's plan
 * can change mid-call, and the session keeps the funding it was admitted on.
 */
export const FREE_VOICE_SESSION_ALLOWANCE_SECONDS =
  freeVoiceAllowanceSeconds(normalizeBillingPlanTier(null)) ?? 0;

/**
 * The UTC calendar month of the transaction's `now()`, which is also the
 * `created_at` every row inserted in that transaction is stamped with. A month
 * total counts a row only when its label and its stamp agree, so the label must
 * come from this instant: the application clock and `clock_timestamp()` both
 * move past midnight while a grant waits for the account lock, and the row
 * would then be counted in neither month.
 */
const TRANSACTION_MONTH_SQL = `to_char(now() at time zone 'UTC', 'YYYY-MM')`;
const MONTH_LABEL = /^\d{4}-\d{2}$/;

async function readTransactionMonth(tx: DatabaseAdapter): Promise<string> {
  const [row] = await tx.query<{ period: string | null }>(
    `select ${TRANSACTION_MONTH_SQL} as period`,
  );
  if (typeof row?.period !== 'string' || !MONTH_LABEL.test(row.period)) {
    throw new Error('The database did not name the month of the voice allowance');
  }
  return row.period;
}

function periodStart(period: string): Date {
  const [year, month] = period.split('-').map(Number);
  return new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, 1));
}

function periodReset(period: string): string {
  const start = periodStart(period);
  return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1)).toISOString();
}

function wholeSeconds(value: number | string | null | undefined): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : 0;
}

async function lockUser(tx: DatabaseAdapter, userId: string): Promise<void> {
  await tx.query(`select pg_advisory_xact_lock(hashtextextended($1, 0))`, [
    `${USER_LOCK_PREFIX}${userId}`,
  ]);
}

async function readSession(
  db: DatabaseAdapter,
  userId: string,
  sessionId: string,
): Promise<(FreeVoiceSessionState & { period: string | null }) | null> {
  const [row] = await db.query<{
    events: number | string;
    granted: number | string | null;
    settled: number | string | null;
    period: string | null;
  }>(
    `select count(*) as events,
            coalesce(sum(quantity) filter (where event_type = $3), 0) as granted,
            max(quantity) filter (where event_type = $4) as settled,
            min(metadata->>'period') as period
       from public.usage_events
      where user_id = $1
        and event_type in ($3, $4)
        and metadata->>'sessionId' = $2`,
    [userId, sessionId, GRANT_EVENT, SETTLED_EVENT],
  );
  if (!row || wholeSeconds(row.events) === 0) return null;
  return {
    grantedSeconds: wholeSeconds(row.granted),
    settledSeconds: row.settled === null ? null : wholeSeconds(row.settled),
    period: row.period,
  };
}

/** Reads the month a session label names, or the database's own month when null. */
async function readConsumedSeconds(
  db: DatabaseAdapter,
  userId: string,
  period: string | null,
): Promise<number> {
  const [row] = await db.query<{ consumed: number | string | null }>(
    `with month as (
       select coalesce($2::text, ${TRANSACTION_MONTH_SQL}) as period
     )
     select coalesce(sum(
              case
                when sessions.settled is not null then sessions.settled
                when sessions.last_granted_at >= now() - make_interval(secs => $5)
                  then sessions.granted
                else 0
              end
            ), 0) as consumed
       from (
         select metadata->>'sessionId' as session_id,
                coalesce(sum(quantity) filter (where event_type = $3), 0) as granted,
                max(quantity) filter (where event_type = $4) as settled,
                max(created_at) filter (where event_type = $3) as last_granted_at
           from public.usage_events, month
          where user_id = $1
            and event_type in ($3, $4)
            and metadata->>'period' = month.period
            and created_at >= (month.period || '-01')::timestamp at time zone 'UTC'
          group by 1
       ) sessions`,
    [userId, period, GRANT_EVENT, SETTLED_EVENT, UNSETTLED_GRANT_SECONDS],
  );
  return wholeSeconds(row?.consumed);
}

/** The seconds of the database's current UTC calendar month an account has used. */
export async function readFreeVoiceConsumedSeconds(
  db: DatabaseAdapter,
  userId: string,
): Promise<number> {
  return readConsumedSeconds(db, userId, null);
}

export async function readFreeVoiceSession(
  db: DatabaseAdapter,
  userId: string,
  sessionId: string,
): Promise<FreeVoiceSessionState | null> {
  const state = await readSession(db, userId, sessionId);
  return state
    ? { grantedSeconds: state.grantedSeconds, settledSeconds: state.settledSeconds }
    : null;
}

/**
 * Gives a session its next stretch of the month's allowance, or refuses when
 * the month cannot hold it. A running session counts for everything it has
 * been granted, so two sessions cannot both be admitted on the same remainder.
 * Asking again for a stretch already given changes nothing. A session counts
 * in the month its first grant was stamped in, through every later row.
 */
export async function grantFreeVoiceSeconds(input: {
  db: DatabaseAdapter;
  userId: string;
  sessionId: string;
  use: FreeVoiceUse;
  grantKey: string;
  seconds: number;
  limitSeconds: number;
}): Promise<FreeVoiceGrant> {
  const seconds = Math.max(1, Math.ceil(input.seconds));
  return input.db.transaction(async (tx) => {
    await lockUser(tx, input.userId);
    const session = await readSession(tx, input.userId, input.sessionId);
    const period = session?.period ?? (await readTransactionMonth(tx));
    if (session && session.settledSeconds !== null) {
      return { granted: false, reason: 'session_settled', resetsAt: periodReset(period) };
    }
    const [existing] = await tx.query<{ id: string }>(
      `select id
         from public.usage_events
        where user_id = $1
          and event_type = $3
          and metadata->>'sessionId' = $2
          and metadata->>'grantKey' = $4
        limit 1`,
      [input.userId, input.sessionId, GRANT_EVENT, input.grantKey],
    );
    if (existing) {
      return { granted: true, grantedSeconds: session?.grantedSeconds ?? seconds, fresh: false };
    }

    const consumed = await readConsumedSeconds(tx, input.userId, period);
    if (consumed + seconds > input.limitSeconds) {
      return { granted: false, reason: 'allowance_used', resetsAt: periodReset(period) };
    }
    await tx.execute(
      `insert into public.usage_events (user_id, event_type, quantity, metadata)
       values ($1, $2, $3, $4::jsonb)`,
      [
        input.userId,
        GRANT_EVENT,
        seconds,
        JSON.stringify({
          sessionId: input.sessionId,
          grantKey: input.grantKey,
          period,
          use: input.use,
        }),
      ],
    );
    return {
      granted: true,
      grantedSeconds: (session?.grantedSeconds ?? 0) + seconds,
      fresh: true,
    };
  });
}

async function settleSession(
  input: { db: DatabaseAdapter; userId: string; sessionId: string; usedSeconds: number },
  ceiling: 'grant' | 'none',
): Promise<number | null> {
  return input.db.transaction(async (tx) => {
    await lockUser(tx, input.userId);
    const session = await readSession(tx, input.userId, input.sessionId);
    if (!session) return null;
    if (session.settledSeconds !== null) return session.settledSeconds;
    const usedSeconds = Math.max(0, Math.ceil(input.usedSeconds));
    const billedSeconds =
      ceiling === 'grant' ? Math.min(session.grantedSeconds, usedSeconds) : usedSeconds;
    await tx.execute(
      `insert into public.usage_events (user_id, event_type, quantity, metadata)
       values ($1, $2, $3, $4::jsonb)`,
      [
        input.userId,
        SETTLED_EVENT,
        billedSeconds,
        JSON.stringify({ sessionId: input.sessionId, period: session.period }),
      ],
    );
    return billedSeconds;
  });
}

/**
 * Ends a session at what it used, never more than it was granted, and returns
 * the rest of its grant to the month. Null when the session holds no grant, so
 * a caller can tell a session this allowance funded from one it did not.
 */
export async function settleFreeVoiceSeconds(input: {
  db: DatabaseAdapter;
  userId: string;
  sessionId: string;
  usedSeconds: number;
}): Promise<number | null> {
  return settleSession(input, 'grant');
}

/**
 * Ends a dictation at the audio length it really had, even past its grant.
 * The grant is sized from the file before the provider has read it, so a file
 * encoded below the assumed byte rate holds more audio than it was granted;
 * the excess counts against the month instead of being forgiven. Live voice
 * meters its own blocks and keeps the grant ceiling.
 */
export async function settleFreeDictationSeconds(input: {
  db: DatabaseAdapter;
  userId: string;
  sessionId: string;
  usedSeconds: number;
}): Promise<number | null> {
  return settleSession(input, 'none');
}

export function freeVoiceAllowanceUsedError(resetsAt: string): ManagedUsageRequestError {
  const refusal = exhaustedTierUnitRefusal('voice_minutes');
  refusal.limitContext = { resetsAt, alternativeModel: null };
  return refusal;
}
