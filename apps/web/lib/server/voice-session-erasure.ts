import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { logger } from '@/lib/logger';

/** The reason a conversation's deletion gives (0435): the erasure deletes those conversations. */
const VOICE_SESSION_ERASED_CLOSE_REASON = 'conversation_deleted';

/**
 * What the settlement of a call reads and writes. While one is unfinished these rows stay with it:
 * without its reservation or its owner's balance no later run could settle the call, and the
 * erasure would then fail for good.
 */
const VOICE_SETTLEMENT_TABLES: ReadonlySet<string> = new Set([
  'voice_sessions',
  'live_voice_admissions',
  'managed_usage_requests',
  'managed_usage_plan_breaker_holds',
  'managed_usage_plan_daily_accounts',
  'free_usage_external_spend',
  'usage_events',
  'usage_limit_promotion_grants',
  'bonus_credit_grants',
  'expiring_credit_purchases',
  'credit_transactions',
  'token_credits',
  'subscriptions',
]);

export function waitsForVoiceSettlement(table: string, voiceSessionsUnfinished: boolean): boolean {
  return voiceSessionsUnfinished && VOICE_SETTLEMENT_TABLES.has(table);
}

/**
 * Ends the open live voice calls of a person or a workspace at the provider and settles them,
 * before their `voice_sessions` rows go: a row deleted with its call open leaves nothing on our
 * side that could end the call or settle its reservation, so the tab would keep talking on the
 * company's account. A server close reason is what keeps a failed provider end retried instead of
 * assumed done. Returns whether any session is still unfinished, which holds the rows, and so the
 * account or the workspace, open for the next run.
 */
export async function finishVoiceSessionsForErasure(
  db: DatabaseAdapter,
  subject: { userId: string } | { organizationId: string },
): Promise<boolean> {
  // One of the two is null, and a comparison with null matches no row.
  const owner = 'userId' in subject ? [subject.userId, null] : [null, subject.organizationId];
  try {
    await db.execute(
      `update public.voice_sessions
          set status = 'closed', close_reason = $3, closed_at = now(), last_seen_at = now()
        where (user_id = $1 or organization_id = $2::uuid) and status = 'active'`,
      [...owner, VOICE_SESSION_ERASED_CLOSE_REASON],
    );
    const open = await db.query<{ id: string; user_id: string }>(
      `select id, user_id from public.voice_sessions
        where (user_id = $1 or organization_id = $2::uuid)
          and (status = 'active' or provider_ended_at is null or settled_at is null)`,
      owner,
    );
    if (open.length === 0) return false;
    const { reconcileVoiceSessions } =
      await import('@/app/api/voice/live/sessions/lib/voice-session-reconcile');
    const { voiceSessionSettlementBackend } =
      await import('@/app/api/voice/live/sessions/lib/voice-session-backend');
    for (const session of open) {
      await reconcileVoiceSessions({
        db,
        userId: session.user_id,
        voiceSessionId: session.id,
        claimOwner: true,
        backendModelFor: (record) => voiceSessionSettlementBackend(db, record),
      });
    }
    const unfinished = await db.query<{ id: string }>(
      `select id from public.voice_sessions
        where (user_id = $1 or organization_id = $2::uuid)
          and (status = 'active' or provider_ended_at is null or settled_at is null)
        limit 1`,
      owner,
    );
    return unfinished.length > 0;
  } catch (error) {
    logger.error(
      { error, ...subject },
      '[erasure] live voice sessions not finished; their rows stay for the next run',
    );
    return true;
  }
}
