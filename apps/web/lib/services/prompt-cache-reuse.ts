import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  countCacheSessions,
  PROMPT_CACHE_LIFETIMES,
  type PromptCacheLifetimeDialect,
  type PromptCacheScope,
} from '@agiworkforce/types';

import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';

/**
 * A reading is reused this long: the answer changes on the scale of the short
 * lifetime, and a turn should cost no extra round trip most of the time.
 */
const READING_REUSE_MS = 5 * 60 * 1000;
const MAX_CACHED_READINGS = 5_000;

// The visit being served counts as one: no reply of it is stored yet.
const PERSONAL_BUCKETS_SQL = `select floor(extract(epoch from now()) / $2::numeric)::bigint as bucket
  union
 select distinct floor(extract(epoch from m.created_at) / $2::numeric)::bigint as bucket
   from public.web_conversations c
   join public.web_messages m on m.conversation_id = c.id
  where c.user_id = $1
    and c.organization_id is not distinct from $4::uuid
    and c.deleted_at is null
    and m.deleted_at is null
    and c.updated_at > now() - make_interval(mins => $3::int)
    and m.role = 'assistant'
    and m.model = $5
    and m.created_at > now() - make_interval(mins => $3::int)`;

const SHARED_BUCKETS_SQL = `select distinct floor(extract(epoch from occurred_at) / $2::numeric)::bigint as bucket
   from public.provider_cost_events
  where capability = 'chat'
    and model = $1
    and occurred_at > now() - make_interval(mins => $3::int)`;

interface BucketRow {
  bucket: string | number;
}

const readings = new Map<string, { expiresAt: number; sessions: number }>();

async function sessionsFor(
  key: string,
  sql: string,
  subject: string,
  dialect: PromptCacheLifetimeDialect,
  db: DatabaseAdapter,
  now: number,
  extraParams: unknown[] = [],
): Promise<number> {
  const cached = readings.get(key);
  if (cached && cached.expiresAt > now) return cached.sessions;
  const { shortMinutes, longMinutes } = PROMPT_CACHE_LIFETIMES[dialect];
  const rows = await db.query<BucketRow>(sql, [
    subject,
    shortMinutes * 60,
    longMinutes,
    ...extraParams,
  ]);
  const sessions = countCacheSessions(rows.map((row) => Number(row.bucket)));
  if (readings.size >= MAX_CACHED_READINGS) readings.clear();
  readings.set(key, { expiresAt: now + READING_REUSE_MS, sessions });
  return sessions;
}

/**
 * How often this turn's cached prefixes were needed afresh in the provider's
 * trailing long lifetime: this user's own sessions, from the replies this model
 * gave them, and every chat session on the model, from the cost ledger. A cache
 * belongs to one model, so turns on another one do not count. Each
 * session is a run of activity with no gap longer than the short lifetime, so
 * steady traffic reads as one. Read for a standard turn only, and never fails
 * a turn: without a reading the adapter keeps its default lifetime.
 */
export async function readPromptCacheReuse(
  input: {
    userId: string;
    /** The workspace the turn runs in: reuse in another workspace does not warm this one's prefix. */
    organizationId: string | null;
    model: string;
    dialect: PromptCacheLifetimeDialect;
    privacyClass: PromptCacheScope['privacyClass'];
  },
  db: DatabaseAdapter = getNeonDb(),
  now: number = Date.now(),
): Promise<PromptCacheScope['recentSessions'] | undefined> {
  if (input.privacyClass !== 'standard') return undefined;
  try {
    const [personal, shared] = await Promise.all([
      sessionsFor(
        `p:${input.dialect}:${input.model}:${input.userId}:${input.organizationId ?? 'personal'}`,
        PERSONAL_BUCKETS_SQL,
        input.userId,
        input.dialect,
        db,
        now,
        [input.organizationId, input.model],
      ),
      sessionsFor(
        `s:${input.dialect}:${input.model}`,
        SHARED_BUCKETS_SQL,
        input.model,
        input.dialect,
        db,
        now,
      ),
    ]);
    return { personal, shared };
  } catch (error) {
    logger.warn({ error, model: input.model }, 'Prompt cache reuse reading unavailable');
    return undefined;
  }
}
