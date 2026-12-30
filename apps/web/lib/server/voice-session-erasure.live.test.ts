// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const provider = vi.hoisted(() => ({ ends: true }));
// The provider and the settlement are the reconcile's own tests. Here: whose calls it is given.
vi.mock('@/app/api/voice/live/sessions/lib/voice-session-reconcile', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  reconcileVoiceSessions: async (input: {
    db: DatabaseAdapter;
    userId: string;
    voiceSessionId: string;
  }) => {
    if (!provider.ends) return;
    await input.db.execute(
      `update public.voice_sessions set provider_ended_at = now(), provider_end_result = 'closed', settled_at = now()
        where user_id = $1 and id = $2 and status = 'closed'`,
      [input.userId, input.voiceSessionId],
    );
  },
}));
vi.mock('@/app/api/voice/live/sessions/lib/voice-session-backend', () => ({
  voiceSessionSettlementBackend: async () => 'voice-backend-model',
}));

const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLoopbackDatabase(connectionString: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}

const live = isLoopbackDatabase(liveDatabaseUrl);
const db = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null!;
const { finishVoiceSessionsForErasure } = await import('./voice-session-erasure');

const member = `voice-erasure-${randomUUID()}`;
const organizationId = randomUUID();

async function openCall(workspace: string | null): Promise<string> {
  const [conversation] = await db.query<{ id: string }>(
    `insert into public.web_conversations (user_id, organization_id) values ($1, $2) returning id`,
    [member, workspace],
  );
  const [call] = await db.query<{ id: string }>(
    `insert into public.voice_sessions
       (user_id, organization_id, conversation_id, provider, provider_session_id, model_id,
        surface, voice)
     values ($1, $2, $3, 'openai', $4, 'voice-model', 'web', 'marin') returning id`,
    [member, workspace, conversation!.id, randomUUID()],
  );
  return call!.id;
}

async function stillActive(): Promise<string[]> {
  const rows = await db.query<{ id: string }>(
    `select id from public.voice_sessions where user_id = $1 and status = 'active'`,
    [member],
  );
  return rows.map((row) => row.id);
}

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; it removes what it made.
describe.skipIf(!live)('ending open voice calls before an erasure', () => {
  afterAll(async () => {
    await db.execute('delete from public.voice_sessions where user_id = $1', [member]);
    await db.execute('delete from public.web_conversations where user_id = $1', [member]);
    await db.execute('delete from public.organizations where id = $1', [organizationId]);
    await db.execute('delete from public.profiles where id = $1', [member]);
    await db.dispose();
  });

  it("ends a workspace's calls and leaves its members' own, then ends a person's", async () => {
    await db.execute('insert into public.profiles (id, email) values ($1, $2)', [
      member,
      `${member}@example.test`,
    ]);
    await db.execute(
      `insert into public.organizations (id, name, slug, licensed_seats)
       values ($1, 'Voice erasure', $2, 2)`,
      [organizationId, `voice-erasure-${organizationId}`],
    );
    const own = await openCall(null);
    await openCall(organizationId);

    provider.ends = false;
    expect(await finishVoiceSessionsForErasure(db, { organizationId })).toBe(true);
    provider.ends = true;
    expect(await finishVoiceSessionsForErasure(db, { organizationId })).toBe(false);
    expect(await stillActive()).toEqual([own]);

    expect(await finishVoiceSessionsForErasure(db, { userId: member })).toBe(false);
    expect(await stillActive()).toEqual([]);
  });
});
