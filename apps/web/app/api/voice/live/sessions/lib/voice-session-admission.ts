import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { getPlanMaxConcurrentTurns } from '@agiworkforce/types';

export const CONCURRENT_VOICE_LIMIT_CODE = 'concurrent_voice_limit_reached';

export type VoiceAdmission =
  { admitted: true; limit: number | null } | { admitted: false; limit: number; active: number };

/**
 * Admits one live voice start against the plan's concurrent-turn ceiling, the
 * same number that bounds chat, counted separately because a voice session
 * runs for minutes and must not stop the account chatting meanwhile.
 *
 * The count and the insert run under one per-user advisory lock, so starts
 * from several devices at once are admitted one after another and cannot all
 * see room for themselves. A start counts while its session is active, or
 * while it has no session yet and is younger than `startWindowSeconds`; a
 * session in the conversation being started does not count, since this start
 * supersedes it. A plan whose ceiling is unlimited or custom is admitted.
 */
export async function admitLiveVoiceSession(input: {
  db: DatabaseAdapter;
  userId: string;
  voiceSessionId: string;
  conversationId: string;
  planTier: string;
  startWindowSeconds: number;
}): Promise<VoiceAdmission> {
  const limit = getPlanMaxConcurrentTurns(input.planTier);
  if (limit === null) return { admitted: true, limit };
  return input.db.transaction(async (tx) => {
    await tx.query(`select pg_advisory_xact_lock(hashtextextended($1, 0))`, [
      `agi:live-voice-admission:${input.userId}`,
    ]);
    const [row] = await tx.query<{ active: number | string }>(
      `select count(*) as active
         from public.live_voice_admissions a
         left join public.voice_sessions s on s.id = a.voice_session_id
        where a.user_id = $1
          and a.released_at is null
          and a.conversation_id is distinct from $2
          and (
            s.status = 'active'
            or (s.id is null and a.admitted_at > now() - make_interval(secs => $3))
          )`,
      [input.userId, input.conversationId, Math.max(1, Math.trunc(input.startWindowSeconds))],
    );
    const active = Number(row?.active ?? 0);
    if (active >= limit) return { admitted: false, limit, active };
    await tx.query(
      `insert into public.live_voice_admissions (voice_session_id, user_id, conversation_id)
       values ($1, $2, $3)`,
      [input.voiceSessionId, input.userId, input.conversationId],
    );
    await tx.query(
      `delete from public.live_voice_admissions a
        where a.user_id = $1
          and a.admitted_at < now() - make_interval(secs => $2)
          and not exists (
            select 1 from public.voice_sessions s
             where s.id = a.voice_session_id and s.status = 'active'
          )`,
      [input.userId, Math.max(1, Math.trunc(input.startWindowSeconds))],
    );
    return { admitted: true, limit };
  });
}

/** A start that failed before its session was recorded stops counting at once. */
export async function releaseLiveVoiceAdmission(input: {
  db: DatabaseAdapter;
  userId: string;
  voiceSessionId: string;
}): Promise<void> {
  await input.db.query(
    `update public.live_voice_admissions
        set released_at = now()
      where user_id = $1 and voice_session_id = $2 and released_at is null`,
    [input.userId, input.voiceSessionId],
  );
}
