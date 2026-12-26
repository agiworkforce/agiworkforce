import 'server-only';

import type {
  LiveVoiceBackendUsage,
  LiveVoiceBackendUsageEntry,
} from '@agiworkforce/cloud-contracts';
import { getModelMetadataById, normalizeModelId } from '@agiworkforce/types';

export interface VoiceSessionDb {
  query<T>(sql: string, params?: unknown[]): Promise<T[]>;
}

export type VoiceSessionSurface = 'web' | 'mobile' | 'desktop';
export type VoiceSessionStatus = 'active' | 'closed';

export const VOICE_PACE_MIN = 0.25;
export const VOICE_PACE_MAX = 4;
export const VOICE_PACE_DEFAULT = 1;

/** What the server read from the provider of one backend reply or search. */
export interface MeteredVoiceBackendUsage extends LiveVoiceBackendUsage {
  /** The model that ran it; null when neither the provider nor the row named one. */
  backendModelId: string | null;
}

export interface VoiceSessionRecord {
  id: string;
  userId: string;
  organizationId: string | null;
  /** Null once the conversation was deleted; only a closed session can lose it (0435). */
  conversationId: string | null;
  provider: string;
  providerSessionId: string;
  modelId: string;
  surface: VoiceSessionSurface;
  voice: string;
  language: string | null;
  pace: number;
  activeTools: string[];
  lastTurnId: string | null;
  status: VoiceSessionStatus;
  closeReason: string | null;
  startedAt: string;
  lastSeenAt: string;
  closedAt: string | null;
  /** Seconds from `startedAt` the session's reservation or allowance covers; null before 0433. */
  fundedSeconds: number | null;
  providerEndedAt: string | null;
  providerEndResult: VoiceProviderEndResult | null;
  providerUsageSeconds: number | null;
  /** The provider's active and standby split of its usage, as reported; null before 0450 or when it reported none. */
  providerActiveSeconds: number | null;
  providerStandbySeconds: number | null;
  providerEndAttempts: number;
  billedSeconds: number | null;
  settledAt: string | null;
  /** The backend the session delegates to now; null before 0447. */
  backendModelId: string | null;
  /** The costliest backend it has delegated to, which prices it; null before 0447. */
  backendPriceModelId: string | null;
  /** What the server itself read of the backend's spend from the provider, reply by reply. */
  meteredBackendUsage: MeteredVoiceBackendUsage[];
  /** The server heard a backend reply start and has not heard what it used. */
  backendReplyOpen: boolean;
}

export type VoiceProviderEndResult =
  'closed' | 'not_found' | 'unconfirmed' | 'unreachable' | 'not_attempted';

export interface CreateVoiceSessionInput {
  db: VoiceSessionDb;
  /** Chosen before the session's usage is reserved, so the reservation can be named by it. */
  id: string;
  userId: string;
  organizationId: string | null;
  conversationId: string;
  provider: string;
  providerSessionId: string;
  modelId: string;
  surface: VoiceSessionSurface;
  voice: string;
  language: string | null;
  pace: number;
  activeTools: readonly string[];
  /** The time the first block covers, recorded so the server can end the session when it runs out. */
  fundedSeconds: number;
  /** The backend the session delegates to; it also prices the session until a costlier one. */
  backendModelId: string;
}

export interface UpdateVoiceSessionInput {
  db: VoiceSessionDb;
  userId: string;
  providerSessionId: string;
  voice?: string | undefined;
  language?: string | null | undefined;
  pace?: number | undefined;
  lastTurnId?: string | undefined;
}

/** A timestamptz as the driver returns it: a Date, or text from a driver configured to keep it. */
type Timestamp = string | Date;

interface VoiceSessionRow {
  id: string;
  user_id: string;
  organization_id: string | null;
  conversation_id: string | null;
  provider: string;
  provider_session_id: string;
  model_id: string;
  surface: VoiceSessionSurface;
  voice: string;
  language: string | null;
  pace: string | number;
  active_tools: unknown;
  last_turn_id: string | null;
  status: VoiceSessionStatus;
  close_reason: string | null;
  started_at: Timestamp;
  last_seen_at: Timestamp;
  closed_at: Timestamp | null;
  funded_seconds: number | string | null;
  provider_ended_at: Timestamp | null;
  provider_end_result: VoiceProviderEndResult | null;
  provider_usage_seconds: number | string | null;
  provider_active_seconds: number | string | null;
  provider_standby_seconds: number | string | null;
  provider_end_attempts: number | string | null;
  billed_seconds: number | string | null;
  settled_at: Timestamp | null;
  backend_model_id: string | null;
  backend_price_model_id: string | null;
  backend_usage: Record<string, StoredBackendUsage> | null;
}

/** One entry of voice_sessions.backend_usage (0494), keyed by the provider's response or search id. */
interface StoredBackendUsage {
  i?: number;
  o?: number;
  c?: number;
  s?: number;
  m?: string | null;
  /** The reply has started and not reported its usage yet. */
  p?: number;
}

const COLUMNS = `id, user_id, organization_id, conversation_id, provider, provider_session_id,
                 model_id, surface, voice, language, pace, active_tools, last_turn_id, status,
                 close_reason, started_at, last_seen_at, closed_at, funded_seconds,
                 provider_ended_at, provider_end_result, provider_usage_seconds,
                 provider_active_seconds, provider_standby_seconds, provider_end_attempts, billed_seconds, settled_at, backend_model_id,
                 backend_price_model_id, backend_usage`;

function meteredUsageOf(
  stored: Record<string, StoredBackendUsage> | null | undefined,
): MeteredVoiceBackendUsage[] {
  return Object.values(stored ?? {})
    .filter((entry) => !entry.p)
    .map((entry) => ({
      backendModelId: entry.m ?? null,
      inputTokens: Number(entry.i) || 0,
      outputTokens: Number(entry.o) || 0,
      cachedTokens: Number(entry.c) || 0,
      webSearchCalls: Number(entry.s) || 0,
    }));
}

function reportedOrNull(value: number | string | null): number | null {
  if (value === null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * A record carries its instants as ISO text to the millisecond. Read straight
 * from the driver they are Dates, which every string reading of them (a
 * `Date.parse`, a template) cuts to the whole second.
 */
function isoText(value: Timestamp): string {
  return value instanceof Date ? value.toISOString() : value;
}

function isoTextOrNull(value: Timestamp | null): string | null {
  return value === null ? null : isoText(value);
}

function wholeOrNull(value: number | string | null): number | null {
  if (value === null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
}

export function clampVoicePace(pace: number | null | undefined): number {
  if (typeof pace !== 'number' || !Number.isFinite(pace)) return VOICE_PACE_DEFAULT;
  return Math.min(VOICE_PACE_MAX, Math.max(VOICE_PACE_MIN, Math.round(pace * 100) / 100));
}

function toRecord(row: VoiceSessionRow): VoiceSessionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    organizationId: row.organization_id,
    conversationId: row.conversation_id,
    provider: row.provider,
    providerSessionId: row.provider_session_id,
    modelId: row.model_id,
    surface: row.surface,
    voice: row.voice,
    language: row.language,
    pace: clampVoicePace(Number(row.pace)),
    activeTools: Array.isArray(row.active_tools) ? row.active_tools.map(String) : [],
    lastTurnId: row.last_turn_id,
    status: row.status,
    closeReason: row.close_reason,
    startedAt: isoText(row.started_at),
    lastSeenAt: isoText(row.last_seen_at),
    closedAt: isoTextOrNull(row.closed_at),
    fundedSeconds: wholeOrNull(row.funded_seconds),
    providerEndedAt: isoTextOrNull(row.provider_ended_at),
    providerEndResult: row.provider_end_result,
    providerUsageSeconds: wholeOrNull(row.provider_usage_seconds),
    providerActiveSeconds: reportedOrNull(row.provider_active_seconds),
    providerStandbySeconds: reportedOrNull(row.provider_standby_seconds),
    providerEndAttempts: wholeOrNull(row.provider_end_attempts) ?? 0,
    billedSeconds: wholeOrNull(row.billed_seconds),
    settledAt: isoTextOrNull(row.settled_at),
    backendModelId: row.backend_model_id,
    backendPriceModelId: row.backend_price_model_id,
    meteredBackendUsage: meteredUsageOf(row.backend_usage),
    backendReplyOpen: Object.values(row.backend_usage ?? {}).some((entry) => entry.p === 1),
  };
}

export async function createVoiceSession(
  input: CreateVoiceSessionInput,
): Promise<VoiceSessionRecord | null> {
  const [row] = await input.db.query<VoiceSessionRow>(
    `insert into public.voice_sessions
       (id, user_id, organization_id, conversation_id, provider, provider_session_id, model_id,
        surface, voice, language, pace, active_tools, funded_seconds, backend_model_id,
        backend_price_model_id)
     values ($12, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $13, $14, $14)
     on conflict (provider, provider_session_id) do nothing
     returning ${COLUMNS}`,
    [
      input.userId,
      input.organizationId,
      input.conversationId,
      input.provider,
      input.providerSessionId,
      input.modelId,
      input.surface,
      input.voice,
      input.language,
      clampVoicePace(input.pace),
      JSON.stringify([...input.activeTools]),
      input.id,
      Math.max(1, Math.trunc(input.fundedSeconds)),
      input.backendModelId,
    ],
  );
  return row ? toRecord(row) : null;
}

/**
 * Moves an open session to another backend. The price model only rises: when
 * the new backend is costlier it becomes the one the session is priced at.
 */
export async function updateVoiceSessionBackend(input: {
  db: VoiceSessionDb;
  userId: string;
  providerSessionId: string;
  backendModelId: string;
  priceModelId: string;
}): Promise<VoiceSessionRecord | null> {
  const [row] = await input.db.query<VoiceSessionRow>(
    `update public.voice_sessions
        set backend_model_id = $3,
            backend_price_model_id = $4,
            last_seen_at = now()
      where user_id = $1 and provider_session_id = $2 and status = 'active'
      returning ${COLUMNS}`,
    [input.userId, input.providerSessionId, input.backendModelId, input.priceModelId],
  );
  return row ? toRecord(row) : null;
}

/**
 * Adds what one backend response or search spent to the session's own count.
 * Entries merge under the provider's id, so readers whose connections overlap
 * and a replayed event count it once. A closed session still takes it: what the
 * provider billed does not depend on when the call was hung up. The entry keeps
 * the model that ran it: the one the provider names, else the one the session
 * delegated to when the reply was first heard of, so switching the model mid-call
 * never moves the price of a reply already under way. A start never replaces
 * what a finished reply used.
 */
export async function recordVoiceBackendUsage(input: {
  db: VoiceSessionDb;
  userId: string;
  voiceSessionId: string;
  entry: LiveVoiceBackendUsageEntry;
}): Promise<VoiceSessionRecord | null> {
  const { entry } = input;
  const stored: StoredBackendUsage =
    entry.kind === 'search'
      ? { s: 1 }
      : entry.kind === 'started'
        ? { p: 1 }
        : { i: entry.inputTokens, o: entry.outputTokens, c: entry.cachedTokens };
  const named = entry.kind === 'search' ? null : normalizeModelId(entry.model);
  const [row] = await input.db.query<VoiceSessionRow>(
    `update public.voice_sessions
        set backend_usage =
              case
                when $6::boolean and backend_usage -> $3::text is not null then backend_usage
                else backend_usage || jsonb_build_object(
                  $3::text,
                  $4::jsonb || jsonb_build_object(
                    'm', coalesce($5::text, backend_usage -> $3::text ->> 'm', backend_model_id)
                  )
                )
              end
      where user_id = $1 and id = $2
      returning ${COLUMNS}`,
    [
      input.userId,
      input.voiceSessionId,
      entry.id,
      JSON.stringify(stored),
      getModelMetadataById(named) ? named : null,
      entry.kind === 'started',
    ],
  );
  return row ? toRecord(row) : null;
}

export async function getActiveVoiceSessionForConversation(
  db: VoiceSessionDb,
  userId: string,
  conversationId: string,
): Promise<VoiceSessionRecord | null> {
  const [row] = await db.query<VoiceSessionRow>(
    `select ${COLUMNS}
       from public.voice_sessions
      where user_id = $1 and conversation_id = $2 and status = 'active'
      limit 1`,
    [userId, conversationId],
  );
  return row ? toRecord(row) : null;
}

export async function getVoiceSessionByProviderId(
  db: VoiceSessionDb,
  userId: string,
  providerSessionId: string,
): Promise<VoiceSessionRecord | null> {
  const [row] = await db.query<VoiceSessionRow>(
    `select ${COLUMNS}
       from public.voice_sessions
      where user_id = $1 and provider_session_id = $2
      limit 1`,
    [userId, providerSessionId],
  );
  return row ? toRecord(row) : null;
}

export async function updateVoiceSessionSettings(
  input: UpdateVoiceSessionInput,
): Promise<VoiceSessionRecord | null> {
  const [row] = await input.db.query<VoiceSessionRow>(
    `update public.voice_sessions
        set voice = coalesce($3, voice),
            language = case when $4::boolean then $5 else language end,
            pace = coalesce($6, pace),
            last_turn_id = coalesce($7, last_turn_id),
            last_seen_at = now()
      where user_id = $1 and provider_session_id = $2 and status = 'active'
      returning ${COLUMNS}`,
    [
      input.userId,
      input.providerSessionId,
      input.voice ?? null,
      input.language !== undefined,
      input.language ?? null,
      input.pace === undefined ? null : clampVoicePace(input.pace),
      input.lastTurnId ?? null,
    ],
  );
  return row ? toRecord(row) : null;
}

export async function closeVoiceSession(input: {
  db: VoiceSessionDb;
  userId: string;
  providerSessionId: string;
  reason: string;
  lastTurnId?: string | undefined;
}): Promise<VoiceSessionRecord | null> {
  const [row] = await input.db.query<VoiceSessionRow>(
    `update public.voice_sessions
        set status = 'closed',
            close_reason = $3,
            last_turn_id = coalesce($4, last_turn_id),
            closed_at = now(),
            last_seen_at = now()
      where user_id = $1 and provider_session_id = $2 and status = 'active'
      returning ${COLUMNS}`,
    [input.userId, input.providerSessionId, input.reason.slice(0, 64), input.lastTurnId ?? null],
  );
  return row ? toRecord(row) : null;
}

export async function touchVoiceSession(input: {
  db: VoiceSessionDb;
  userId: string;
  providerSessionId: string;
}): Promise<VoiceSessionRecord | null> {
  const [row] = await input.db.query<VoiceSessionRow>(
    `update public.voice_sessions
        set last_seen_at = now()
      where user_id = $1 and provider_session_id = $2 and status = 'active'
      returning ${COLUMNS}`,
    [input.userId, input.providerSessionId],
  );
  return row ? toRecord(row) : null;
}

/**
 * A session that outlived the block it could be billed for is over, whatever
 * the tab that opened it managed to report. Closing it here is what stops a
 * reconnect being handed a provider session that stopped existing hours ago.
 * The lease only decides when a silent session counts as expired; it closes at
 * the last check-in, so no voice minutes are billed after the tab went quiet.
 */
export async function closeExpiredVoiceSessions(input: {
  db: VoiceSessionDb;
  /** One user's sessions, or null for every user's on a sweep. */
  userId: string | null;
  maxOpenSeconds: number;
  limit?: number;
  reason?: string;
}): Promise<VoiceSessionRecord[]> {
  const rows = await input.db.query<VoiceSessionRow>(
    `update public.voice_sessions
        set status = 'closed',
            close_reason = $3,
            closed_at = last_seen_at,
            last_seen_at = now()
      where id in (
        select id
          from public.voice_sessions
         where ($1::text is null or user_id = $1)
           and status = 'active'
           and last_seen_at <= now() - make_interval(secs => $2)
         order by last_seen_at
         limit $4
         for update skip locked
      )
      returning ${COLUMNS}`,
    [
      input.userId,
      Math.max(1, Math.trunc(input.maxOpenSeconds)),
      (input.reason ?? 'expired').slice(0, 64),
      Math.max(1, Math.trunc(input.limit ?? 100)),
    ],
  );
  return rows.map(toRecord);
}

/**
 * What the session is billed for. The client's report is a hint its tab can
 * lose: a dropped connection settles with whatever usage event last arrived,
 * which is none at all when the drop came first, so the record's own span is
 * what the account is answerable for.
 */
export function meteredVoiceSessionSeconds(
  record: Pick<VoiceSessionRecord, 'startedAt' | 'closedAt'>,
  reportedSeconds: number,
  nowMs: number,
): number {
  const startedAt = Date.parse(record.startedAt);
  if (!Number.isFinite(startedAt)) return reportedSeconds;
  const closedAt = record.closedAt ? Date.parse(record.closedAt) : Number.NaN;
  const endedAt = Number.isFinite(closedAt) ? closedAt : nowMs;
  const elapsed = Math.ceil(Math.max(0, endedAt - startedAt) / 1_000);
  return Math.max(elapsed, reportedSeconds);
}

/**
 * A conversation carries at most one open session, so a second device starting
 * one closes the session it replaces rather than racing the partial index. The
 * closed records come back so the caller settles what they used.
 */
export async function closeVoiceSessionsForConversation(input: {
  db: VoiceSessionDb;
  userId: string;
  conversationId: string;
  reason: string;
}): Promise<VoiceSessionRecord[]> {
  const rows = await input.db.query<VoiceSessionRow>(
    `update public.voice_sessions
        set status = 'closed', close_reason = $3, closed_at = now(), last_seen_at = now()
      where user_id = $1 and conversation_id = $2 and status = 'active'
      returning ${COLUMNS}`,
    [input.userId, input.conversationId, input.reason.slice(0, 64)],
  );
  return rows.map(toRecord);
}

export async function listVoiceSessionHistory(
  db: VoiceSessionDb,
  userId: string,
  limit = 50,
): Promise<VoiceSessionRecord[]> {
  const rows = await db.query<VoiceSessionRow>(
    `select ${COLUMNS}
       from public.voice_sessions
      where user_id = $1
      order by started_at desc
      limit $2`,
    [userId, Math.min(Math.max(limit, 1), 200)],
  );
  return rows.map(toRecord);
}

/**
 * Raises a running session's funded time to cover `fundedSeconds` from its
 * start, once its next block is reserved or granted. Never lowers it, so a
 * late or repeated extension cannot shorten what was already funded.
 */
export async function fundVoiceSessionThrough(input: {
  db: VoiceSessionDb;
  userId: string;
  voiceSessionId: string;
  fundedSeconds: number;
}): Promise<VoiceSessionRecord | null> {
  const [row] = await input.db.query<VoiceSessionRow>(
    `update public.voice_sessions
        set funded_seconds = greatest(coalesce(funded_seconds, 0), $3),
            last_seen_at = now()
      where user_id = $1 and id = $2 and status = 'active'
      returning ${COLUMNS}`,
    [input.userId, input.voiceSessionId, Math.max(1, Math.trunc(input.fundedSeconds))],
  );
  return row ? toRecord(row) : null;
}

/**
 * Closes running sessions whose funded time, plus the grace, has passed, at
 * the end of their funded time: the account is billed for what it funded and
 * no more, whatever its tab still has open. The provider session is ended by
 * the caller, which finds these rows without a provider end.
 */
export async function closeVoiceSessionsPastFunding(input: {
  db: VoiceSessionDb;
  /** One user's sessions, or null for every user's on a sweep. */
  userId: string | null;
  voiceSessionId?: string | null;
  /** What a row written before funded time was recorded is read as. */
  blockSeconds: number;
  graceSeconds: number;
  limit?: number;
}): Promise<VoiceSessionRecord[]> {
  const rows = await input.db.query<VoiceSessionRow>(
    `update public.voice_sessions
        set status = 'closed',
            close_reason = 'funded_time_ended',
            closed_at = least(
              now(),
              started_at + make_interval(secs => coalesce(funded_seconds, $3))
            ),
            last_seen_at = now()
      where id in (
        select id
          from public.voice_sessions
         where ($1::text is null or user_id = $1)
           and ($2::uuid is null or id = $2)
           and status = 'active'
           and started_at + make_interval(secs => coalesce(funded_seconds, $3) + $4) <= now()
         order by started_at
         limit $5
         for update skip locked
      )
      returning ${COLUMNS}`,
    [
      input.userId,
      input.voiceSessionId ?? null,
      Math.max(1, Math.trunc(input.blockSeconds)),
      Math.max(0, Math.trunc(input.graceSeconds)),
      Math.max(1, Math.trunc(input.limit ?? 100)),
    ],
  );
  return rows.map(toRecord);
}

export interface VoiceSessionFundingClock {
  status: VoiceSessionStatus;
  /** What the row is funded for now; more than was asked once a later extension raised it. */
  fundedSeconds: number | null;
  /** The funded deadline asked about, in epoch milliseconds, never before the database's own. */
  deadlineMs: number;
  /** From the database's now() to that deadline, never short of it; zero or less once it passed. */
  remainingMs: number;
}

/**
 * When the time a session is funded for runs out, read on the database clock
 * that {@link closeVoiceSessionsPastFunding} decides against. `started_at` is
 * written by the database to the microsecond, and a timestamp read back into
 * JavaScript loses that, so the deadline is computed here and rounded up to the
 * millisecond: a wait or a queued run built from it can only land at or after
 * the moment the close accepts. `fundedSeconds` names the funding the caller
 * armed for; null reads the row's own.
 */
export async function readVoiceSessionFundingClock(input: {
  db: VoiceSessionDb;
  userId: string;
  voiceSessionId: string;
  fundedSeconds: number | null;
  /** What a row written before funded time was recorded is read as. */
  blockSeconds: number;
  graceSeconds: number;
}): Promise<VoiceSessionFundingClock | null> {
  const [row] = await input.db.query<{
    status: VoiceSessionStatus;
    funded_seconds: number | string | null;
    deadline_ms: string;
    remaining_ms: string;
  }>(
    `with due as (
       select session.status, session.funded_seconds,
              session.started_at + make_interval(
                secs => coalesce($3::int, session.funded_seconds, $4::int) + $5::int
              ) as deadline
         from public.voice_sessions session
        where session.user_id = $1 and session.id = $2
     )
     select due.status, due.funded_seconds,
            ceil(extract(epoch from due.deadline) * 1000)::text as deadline_ms,
            ceil(extract(epoch from due.deadline - now()) * 1000)::text as remaining_ms
       from due`,
    [
      input.userId,
      input.voiceSessionId,
      input.fundedSeconds === null ? null : Math.max(1, Math.trunc(input.fundedSeconds)),
      Math.max(1, Math.trunc(input.blockSeconds)),
      Math.max(0, Math.trunc(input.graceSeconds)),
    ],
  );
  if (!row) return null;
  const deadlineMs = Number(row.deadline_ms);
  const remainingMs = Number(row.remaining_ms);
  if (!Number.isFinite(deadlineMs) || !Number.isFinite(remainingMs)) return null;
  return {
    status: row.status,
    fundedSeconds: wholeOrNull(row.funded_seconds),
    deadlineMs,
    remainingMs,
  };
}

/** Closed sessions still to be ended at the provider or settled, oldest first. */
export async function listUnfinishedVoiceSessions(input: {
  db: VoiceSessionDb;
  userId: string | null;
  voiceSessionId?: string | null;
  limit?: number;
}): Promise<VoiceSessionRecord[]> {
  const rows = await input.db.query<VoiceSessionRow>(
    `select ${COLUMNS}
       from public.voice_sessions
      where ($1::text is null or user_id = $1)
        and ($2::uuid is null or id = $2)
        and status = 'closed'
        and (provider_ended_at is null or settled_at is null)
      order by closed_at
      limit $3`,
    [input.userId, input.voiceSessionId ?? null, Math.max(1, Math.trunc(input.limit ?? 100))],
  );
  return rows.map(toRecord);
}

/** Counts one failed attempt at ending the provider session; returns the new count. */
export async function recordVoiceProviderEndAttempt(input: {
  db: VoiceSessionDb;
  record: Pick<VoiceSessionRecord, 'id' | 'userId'>;
}): Promise<number | null> {
  const [row] = await input.db.query<{ provider_end_attempts: number | string }>(
    `update public.voice_sessions
        set provider_end_attempts = provider_end_attempts + 1
      where user_id = $1 and id = $2 and status = 'closed' and provider_ended_at is null
      returning provider_end_attempts`,
    [input.record.userId, input.record.id],
  );
  return row ? Number(row.provider_end_attempts) : null;
}

/** Records how the provider session ended, once; a second report changes nothing. */
export async function recordVoiceProviderEnd(input: {
  db: VoiceSessionDb;
  record: Pick<VoiceSessionRecord, 'id' | 'userId'>;
  result: VoiceProviderEndResult;
  usageSeconds: number | null;
  /** The provider's own split, stored as reported; evidence only, never priced. */
  activeSeconds?: number | null;
  standbySeconds?: number | null;
  countAttempt: boolean;
}): Promise<VoiceSessionRecord | null> {
  const reported = (value: number | null | undefined) =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
  const [row] = await input.db.query<VoiceSessionRow>(
    `update public.voice_sessions
        set provider_ended_at = now(),
            provider_end_result = $3,
            provider_usage_seconds = $4,
            provider_end_attempts = provider_end_attempts + case when $5::boolean then 1 else 0 end,
            provider_active_seconds = $6,
            provider_standby_seconds = $7
      where user_id = $1 and id = $2 and status = 'closed' and provider_ended_at is null
      returning ${COLUMNS}`,
    [
      input.record.userId,
      input.record.id,
      input.result,
      input.usageSeconds === null ? null : Math.max(0, Math.ceil(input.usageSeconds)),
      input.countAttempt,
      reported(input.activeSeconds),
      reported(input.standbySeconds),
    ],
  );
  return row ? toRecord(row) : null;
}

/** Marks a closed session settled at what it billed, once. */
export async function markVoiceSessionSettled(input: {
  db: VoiceSessionDb;
  record: Pick<VoiceSessionRecord, 'id' | 'userId'>;
  billedSeconds: number;
}): Promise<void> {
  await input.db.query(
    `update public.voice_sessions
        set settled_at = now(), billed_seconds = $3
      where user_id = $1 and id = $2 and status = 'closed' and settled_at is null`,
    [input.record.userId, input.record.id, Math.max(0, Math.ceil(input.billedSeconds))],
  );
}
