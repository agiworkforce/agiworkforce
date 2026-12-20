import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { logger } from '@/lib/logger';
import type { AuditEventDetail } from '@/lib/security-audit';
import { legalHoldPredicate } from './legal-hold-gate';

/**
 * An UPDATE, not a DELETE: callers pass a user-scoped `app_rls` transaction, and 0186 gives that
 * role an owner UPDATE policy on `shared_sessions` but no DELETE policy, so DELETE matched no rows.
 * Only live links are expired; an already expired link keeps its expiry, its retention clock.
 */
export async function revokeSharesOfDeletedConversations(
  db: Pick<DatabaseAdapter, 'query'>,
  input: { userId: string; organizationId: string | null; conversationId?: string },
): Promise<number> {
  const userId = input.userId?.trim();
  if (!userId) return 0;
  const rows = await db.query<{ token: string }>(
    `update public.shared_sessions share
        set expires_at = now()
       from public.web_conversations conversation
      where share.owner_id = $1
        and share.conversation_id = conversation.id
        and conversation.user_id = $1
        and conversation.organization_id is not distinct from $2
        and conversation.deleted_at is not null
        and ($3::uuid is null or conversation.id = $3::uuid)
        and share.expires_at > now()
      returning share.token`,
    [userId, input.organizationId, input.conversationId ?? null],
  );
  return rows.length;
}

/**
 * The audit detail of a revocation whose copy a legal hold kept, recorded in the
 * holding workspace's log, in the `reason` a refused held deletion records.
 */
export const LEGAL_HOLD_KEPT_COPY = {
  reason: 'legal_hold',
  held: 1,
} as const satisfies AuditEventDetail;

/** `unchanged`: the link had already stopped opening and a hold keeps its copy. */
export type RevokedShareLink =
  | { id: string; outcome: 'deleted' }
  | { id: string; outcome: 'kept'; legalHoldOrganizationId: string | null }
  | { id: string; outcome: 'unchanged' };

/**
 * The owner's revocation of one link, one statement in two parts like
 * {@link revokeConversationShares}: `doomed` deletes the copy unless a legal
 * hold covers it, and `cut` expires a live link `doomed` did not take, so a held
 * link stops opening at once and its copy stays for the expiry sweep. An expired
 * row is never rewritten, so its sweep clock is not restarted. The answer names
 * the link whenever the caller owns it, so the owner is told it is revoked in
 * every case where it no longer opens; nobody else learns the link exists.
 */
export async function revokeShareLink(
  db: Pick<DatabaseAdapter, 'query'>,
  input: { userId: string; token: string },
): Promise<RevokedShareLink | null> {
  const [owned] = await db.query<{
    id: string;
    deleted: boolean;
    kept: boolean;
    workspace_id: string | null;
  }>(
    `with owned as (
       select share.id, ${shareWorkspaceSql('share')}::text as workspace_id
         from public.shared_sessions share
        where share.token = $1
          and share.owner_id = $2
     ), doomed as (
       delete from public.shared_sessions share
        where share.token = $1
          and share.owner_id = $2
          and not ${expiredShareHeldPredicate('share')}
       returning share.id
     ), cut as (
       update public.shared_sessions share
          set expires_at = now()
        where share.token = $1
          and share.owner_id = $2
          and share.expires_at > now()
          and share.id not in (select doomed.id from doomed)
       returning share.id
     )
     select owned.id,
            owned.id in (select doomed.id from doomed) as deleted,
            owned.id in (select cut.id from cut) as kept,
            owned.workspace_id
       from owned`,
    [input.token, input.userId],
  );
  if (!owned) return null;
  if (owned.deleted) return { id: owned.id, outcome: 'deleted' };
  if (owned.kept) {
    return { id: owned.id, outcome: 'kept', legalHoldOrganizationId: owned.workspace_id };
  }
  return { id: owned.id, outcome: 'unchanged' };
}

/** How long an expired link still answers "expired" before its row is removed. */
export const EXPIRED_SHARE_ROW_RETENTION_DAYS = 30;
const EXPIRED_SHARE_BATCH = 500;

/**
 * True while a legal hold covers the owner of the share row `alias` in the
 * workspace that stores its chat, deleted or not (or, once the chat row is gone,
 * the workspace that holds its grant). A chat in Recently deleted still names
 * its workspace: a public link has no grant row, so skipping a deleted chat
 * would leave its copy with no workspace and no hold. No hold type names this
 * copy, so any hold over the person keeps it. Every path that destroys a copy
 * asks this, so the sweep and every revocation cannot disagree about which
 * copies a hold preserves.
 */
export function expiredShareHeldPredicate(alias: string): string {
  return legalHoldPredicate(null, {
    alias,
    nextParamIndex: 1,
    owner: `${alias}.owner_id`,
    organization: shareWorkspaceSql(alias),
  }).sql;
}

/** The workspace {@link expiredShareHeldPredicate} asks the hold about, for the audit record. */
function shareWorkspaceSql(alias: string): string {
  return `coalesce(
      (select conversation.organization_id
         from public.web_conversations conversation
        where conversation.id = ${alias}.conversation_id),
      (select grant_row.organization_id
         from public.organization_shared_sessions grant_row
        where grant_row.shared_session_id = ${alias}.id))`;
}

export interface RevokedConversationShare {
  id: string;
  was_live: boolean;
  /** The copy stays, expired, because a legal hold covers its owner. */
  kept: boolean;
  /** The workspace whose hold kept it, null for a deleted copy. */
  legal_hold_organization_id: string | null;
}

/**
 * Revoke all for one conversation the caller owns. Expired links go too: an
 * expired link no longer opens, but its row still holds the transcript it was
 * shared with, and Revoke all leaves none behind, except a copy a legal hold
 * preserves. Like {@link revokeShareLink}, `doomed` deletes what no hold covers
 * and `cut` expires the live links it left, so a held link stops opening and
 * its copy stays for the expiry sweep. `was_live` says which links were still
 * serving, the ones that count as revoked, held ones included. A held copy
 * that had already expired is not touched and not returned.
 */
export async function revokeConversationShares(
  db: Pick<DatabaseAdapter, 'query'>,
  input: { userId: string; conversationId: string },
): Promise<RevokedConversationShare[]> {
  return db.query<RevokedConversationShare>(
    `with doomed as (
       delete from shared_sessions share
        where share.owner_id = $1
          and share.conversation_id = $2
          and not ${expiredShareHeldPredicate('share')}
       returning share.id, share.expires_at > now() as was_live
     ), cut as (
       update public.shared_sessions share
          set expires_at = now()
        where share.owner_id = $1
          and share.conversation_id = $2
          and share.expires_at > now()
          and share.id not in (select doomed.id from doomed)
       returning share.id, true as was_live,
                 ${shareWorkspaceSql('share')}::text as legal_hold_organization_id
     )
     select id, was_live, false as kept, null::text as legal_hold_organization_id from doomed
     union all
     select id, was_live, true as kept, legal_hold_organization_id from cut`,
    [input.userId, input.conversationId],
  );
}

export type ExpiredShareSweepStep = 'revokedForDeletedChats' | 'redacted' | 'removed';

export interface ExpiredShareSweepResult {
  /** Live links of chats in Recently deleted that this run expired. */
  revokedForDeletedChats: number;
  redacted: number;
  removed: number;
  remaining: boolean;
  /** The steps whose statement failed, in the order they ran; the others still ran. */
  failures: ExpiredShareSweepStep[];
}

/** The Postgres SQLSTATE of a failed statement, never its message. */
function sqlStateOf(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code) ? code : undefined;
}

/**
 * When a run began, by the database's clock, as text so that no digit is lost
 * on the way back. `deleted_at` is written by the database's `now()` to the
 * microsecond; a start taken from this process's clock, another machine's and
 * a millisecond at best, lands before a chat deleted in that millisecond and
 * skips it for a day. `clock_timestamp()`, because a caller's transaction
 * freezes `now()` at its own start.
 */
async function readSweepStart(db: Pick<DatabaseAdapter, 'query'>): Promise<string> {
  const [row] = await db.query<{ started_at: string | null }>(
    `select to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as started_at`,
  );
  if (typeof row?.started_at !== 'string' || !row.started_at) {
    throw new Error('The database did not answer when the expired share sweep began');
  }
  return row.started_at;
}

/**
 * An expired link stops opening at its expiry, but its row still holds the
 * transcript it was shared with. Each run first expires every link still live
 * whose chat was in Recently deleted before the run began, by the database's
 * own clock ({@link readSweepStart}), which a chat delete before the cleanup
 * became an UPDATE left serving. It then empties that copy
 * for every link that expired in the last
 * {@link EXPIRED_SHARE_ROW_RETENTION_DAYS} days, so the link
 * still answers "expired" to its owner and the owner's list still names it, and
 * removes the rows that expired before that. Each step has its own batch
 * ceiling and its own time budget, measured from when that step starts, so a
 * backlog of one never starves the next, and its own failure handling, so a
 * failed step is named in `failures`, keeps the counts of the batches it
 * finished, and never stops the next. Nothing ever extends `expires_at`, so
 * an emptied row never serves again. Neither the emptying nor the removal
 * touches a link that {@link expiredShareHeldPredicate} preserves; it goes on
 * the first run after the hold is released. Expiring a held link destroys
 * nothing, so the first step asks no hold.
 */
export async function sweepExpiredSharedSessions(
  db: Pick<DatabaseAdapter, 'query'>,
  options: { maxBatches: number; stepBudgetMs: number; now?: () => number },
): Promise<ExpiredShareSweepResult> {
  const now = options.now ?? Date.now;
  const result: ExpiredShareSweepResult = {
    revokedForDeletedChats: 0,
    redacted: 0,
    removed: 0,
    remaining: false,
    failures: [],
  };
  const held = expiredShareHeldPredicate('candidate');
  const steps = [
    {
      field: 'revokedForDeletedChats',
      params: async () => [EXPIRED_SHARE_BATCH, await readSweepStart(db)],
      sql: `with due as (
              select candidate.id from public.shared_sessions candidate
               where candidate.expires_at > now()
                 and exists (
                   select 1 from public.web_conversations chat
                    where chat.id = candidate.conversation_id
                      and chat.user_id = candidate.owner_id
                      and chat.deleted_at < $2::timestamptz
                 )
               limit $1
               for update of candidate skip locked
            ), revoked as (
              update public.shared_sessions session
                 set expires_at = now()
                from due
               where session.id = due.id
              returning session.id
            )
            select count(*)::int as count from revoked`,
    },
    {
      field: 'redacted',
      params: () => [EXPIRED_SHARE_ROW_RETENTION_DAYS, EXPIRED_SHARE_BATCH],
      sql: `with due as (
              select candidate.id from public.shared_sessions candidate
               where candidate.expires_at <= now()
                 and candidate.expires_at > now() - make_interval(days => $1)
                 and candidate.messages <> '[]'::jsonb
                 and not ${held}
               limit $2
               for update skip locked
            ), redacted as (
              update public.shared_sessions session
                 set messages = '[]'::jsonb
                from due
               where session.id = due.id
              returning session.id
            )
            select count(*)::int as count from redacted`,
    },
    {
      field: 'removed',
      params: () => [EXPIRED_SHARE_ROW_RETENTION_DAYS, EXPIRED_SHARE_BATCH],
      sql: `with due as (
              select candidate.id from public.shared_sessions candidate
               where candidate.expires_at <= now() - make_interval(days => $1)
                 and not ${held}
               limit $2
               for update skip locked
            ), removed as (
              delete from public.shared_sessions session
               using due
               where session.id = due.id
              returning session.id
            )
            select count(*)::int as count from removed`,
    },
  ] as const;
  for (const step of steps) {
    const deadline = now() + options.stepBudgetMs;
    try {
      const params = await step.params();
      for (let batch = 0; ; batch++) {
        if (batch >= options.maxBatches || now() > deadline) {
          result.remaining = true;
          break;
        }
        const [row] = await db.query<{ count: number }>(step.sql, [...params]);
        const count = row?.count ?? 0;
        result[step.field] += count;
        if (count < EXPIRED_SHARE_BATCH) break;
      }
    } catch (error) {
      result.failures.push(step.field);
      logger.error(
        {
          event: 'expired_share_sweep_step_failed',
          step: step.field,
          errorKind: error instanceof Error ? error.name : 'unknown',
          sqlState: sqlStateOf(error),
        },
        '[share] a step of the expired share sweep failed; the next step still runs',
      );
    }
  }
  return result;
}
