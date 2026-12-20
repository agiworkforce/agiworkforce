import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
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

/** How long an expired link still answers "expired" before its row is removed. */
export const EXPIRED_SHARE_ROW_RETENTION_DAYS = 30;
const EXPIRED_SHARE_BATCH = 500;

/**
 * True while a legal hold covers the owner of the share row `alias` in the
 * workspace that stores its chat (or, once the chat is gone, the workspace that
 * holds its grant). No hold type names this copy, so any hold over the person
 * keeps it. Every path that destroys an expired copy asks this, so the sweep
 * and Revoke all cannot disagree about which copies a hold preserves.
 */
export function expiredShareHeldPredicate(alias: string): string {
  return legalHoldPredicate(null, {
    alias,
    nextParamIndex: 1,
    owner: `${alias}.owner_id`,
    organization: `coalesce(
      (select conversation.organization_id
         from public.web_conversations conversation
        where conversation.id = ${alias}.conversation_id
          and conversation.deleted_at is null),
      (select grant_row.organization_id
         from public.organization_shared_sessions grant_row
        where grant_row.shared_session_id = ${alias}.id))`,
  }).sql;
}

export interface RevokedConversationShare {
  id: string;
  was_live: boolean;
}

/**
 * Revoke all for one conversation the caller owns. Expired links go too: an
 * expired link no longer opens, but its row still holds the transcript it was
 * shared with, and Revoke all leaves none behind, except a copy a legal hold
 * preserves, which the expiry sweep also keeps until the hold is released.
 * `was_live` says which rows were still serving, the ones that count as revoked.
 */
export async function revokeConversationShares(
  db: Pick<DatabaseAdapter, 'query'>,
  input: { userId: string; conversationId: string },
): Promise<RevokedConversationShare[]> {
  return db.query<RevokedConversationShare>(
    `delete from shared_sessions share
      where share.owner_id = $1
        and share.conversation_id = $2
        and (share.expires_at > now() or not ${expiredShareHeldPredicate('share')})
      returning share.id, share.expires_at > now() as was_live`,
    [input.userId, input.conversationId],
  );
}

export interface ExpiredShareSweepResult {
  redacted: number;
  removed: number;
  remaining: boolean;
}

/**
 * An expired link stops opening at its expiry, but its row still holds the
 * transcript it was shared with. Each run empties that copy for every link that
 * expired in the last {@link EXPIRED_SHARE_ROW_RETENTION_DAYS} days, so the link
 * still answers "expired" and the owner's list still names it, and removes the
 * rows that expired before that. Each step has its own batch ceiling and its
 * own time budget, measured from when that step starts, so a backlog of one
 * never starves the other. Nothing ever extends `expires_at`, so an emptied row
 * never serves again. Neither step touches a link that
 * {@link expiredShareHeldPredicate} preserves; it goes on the first run after
 * the hold is released.
 */
export async function sweepExpiredSharedSessions(
  db: Pick<DatabaseAdapter, 'query'>,
  options: { maxBatches: number; stepBudgetMs: number; now?: () => number },
): Promise<ExpiredShareSweepResult> {
  const now = options.now ?? Date.now;
  const result: ExpiredShareSweepResult = { redacted: 0, removed: 0, remaining: false };
  const held = expiredShareHeldPredicate('candidate');
  const steps = [
    {
      field: 'redacted',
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
    for (let batch = 0; ; batch++) {
      if (batch >= options.maxBatches || now() > deadline) {
        result.remaining = true;
        break;
      }
      const [row] = await db.query<{ count: number }>(step.sql, [
        EXPIRED_SHARE_ROW_RETENTION_DAYS,
        EXPIRED_SHARE_BATCH,
      ]);
      const count = row?.count ?? 0;
      result[step.field] += count;
      if (count < EXPIRED_SHARE_BATCH) break;
    }
  }
  return result;
}
