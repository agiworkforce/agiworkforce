// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { getRoutingSlotModel } from '@agiworkforce/types';
import {
  removeVoiceTestAccounts,
  voiceLiveDatabaseEnabled,
  voiceLiveDatabaseUrl,
} from '../../lib/__tests__/voice-live-database';

type ApiAuthModule = typeof import('@/lib/api-auth');
type RateLimitModule = typeof import('@/lib/rate-limit');
type RlsDbModule = typeof import('@/lib/server/rls-db');

/**
 * What the web, mobile and desktop clients read back about a voice session,
 * from rows the database stamped to the microsecond and the real store and
 * driver. The times are the driver's Date serialised by the response: the
 * millisecond the database holds, truncated, with a `Z`. This pins that text.
 */
const scope = vi.hoisted(() => ({ db: undefined as DatabaseAdapter | undefined, userId: '' }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ApiAuthModule>()),
  getClerkAuthUser: async () => ({ userId: scope.userId }),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: async () => null,
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: async () => ({ db: scope.db, userId: scope.userId, organizationId: null }),
}));
vi.mock('../../lib/voice-session-reconcile', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  settleAbandonedVoiceSessions: async () => 0,
}));

const { NextRequest } = await import('next/server');
const { GET } = await import('../route');

const LIVE_MODEL = getRoutingSlotModel('voice_live');
const ISO_MS = `'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'`;

let control: DatabaseAdapter;
const accounts: string[] = [];

// llm-guardrail-allow: needs AGI_TEST_LIVE_VOICE_CLOCK=1 and a loopback AGI_LIVE_DATABASE_URL, which ci.yml js-verify sets for its migrated Postgres.
describe.skipIf(!voiceLiveDatabaseEnabled)('GET /api/voice/live/sessions/active times', () => {
  beforeAll(() => {
    control = createDatabaseClient({
      provider: 'postgres',
      connectionString: voiceLiveDatabaseUrl,
      poolSize: 2,
      statementTimeoutMs: 30_000,
    });
    scope.db = control;
  });

  afterAll(async () => {
    if (control) {
      await removeVoiceTestAccounts(control, accounts);
      await control.dispose();
    }
  });

  it('returns startedAt and closedAt as the millisecond ISO text the clients read today', async () => {
    const userId = `voice-times-${randomUUID()}`;
    accounts.push(userId);
    scope.userId = userId;
    const conversationId = randomUUID();
    const pastConversationId = randomUUID();
    const activeId = randomUUID();
    const closedId = randomUUID();
    await control.transaction(async (tx) => {
      await tx.execute(`insert into public.profiles (id) values ($1)`, [userId]);
      await tx.execute(
        `insert into public.web_conversations (id, user_id, server_version)
         values ($1, $3, 1), ($2, $3, 1)`,
        [conversationId, pastConversationId, userId],
      );
      await tx.execute(
        `insert into public.voice_sessions
           (id, user_id, conversation_id, provider, provider_session_id, model_id, surface, voice,
            started_at, last_seen_at, funded_seconds)
         values ($1, $2, $3, 'openai', $4, $5, 'web', 'marin',
                 date_trunc('second', now()) - interval '20 seconds' + interval '0.579987 seconds',
                 now(), 60)`,
        [activeId, userId, conversationId, `sess_${activeId}`, LIVE_MODEL],
      );
      await tx.execute(
        `insert into public.voice_sessions
           (id, user_id, conversation_id, provider, provider_session_id, model_id, surface, voice,
            started_at, last_seen_at, closed_at, status, close_reason, funded_seconds,
            provider_ended_at, provider_end_result, settled_at, billed_seconds)
         values ($1, $2, $3, 'openai', $4, $5, 'mobile', 'marin',
                 date_trunc('second', now()) - interval '300 seconds' + interval '0.123456 seconds',
                 now(),
                 date_trunc('second', now()) - interval '239 seconds' + interval '0.777999 seconds',
                 'closed', 'close_requested', 60, now(), 'closed', now(), 61)`,
        [closedId, userId, pastConversationId, `sess_${closedId}`, LIVE_MODEL],
      );
    });
    const [times] = await control.query<{
      active_started: string;
      closed_started: string;
      closed_closed: string;
    }>(
      `select to_char(a.started_at at time zone 'UTC', ${ISO_MS}) as active_started,
              to_char(c.started_at at time zone 'UTC', ${ISO_MS}) as closed_started,
              to_char(c.closed_at at time zone 'UTC', ${ISO_MS}) as closed_closed
         from public.voice_sessions a, public.voice_sessions c
        where a.id = $1 and c.id = $2`,
      [activeId, closedId],
    );
    expect(times!.active_started).toMatch(/\.579Z$/);
    expect(times!.closed_closed).toMatch(/\.777Z$/);

    const response = await GET(
      new NextRequest(
        `https://agiworkforce.com/api/voice/live/sessions/active?conversationId=${conversationId}&history=true`,
      ),
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe(
      JSON.stringify({
        session: {
          sessionId: `sess_${activeId}`,
          conversationId,
          surface: 'web',
          voice: 'marin',
          language: null,
          pace: 1,
          activeTools: [],
          lastTurnId: null,
          startedAt: times!.active_started,
        },
        history: [
          {
            sessionId: `sess_${activeId}`,
            conversationId,
            surface: 'web',
            voice: 'marin',
            language: null,
            pace: 1,
            status: 'active',
            startedAt: times!.active_started,
            closedAt: null,
            closeReason: null,
          },
          {
            sessionId: `sess_${closedId}`,
            conversationId: pastConversationId,
            surface: 'mobile',
            voice: 'marin',
            language: null,
            pace: 1,
            status: 'closed',
            startedAt: times!.closed_started,
            closedAt: times!.closed_closed,
            closeReason: 'close_requested',
          },
        ],
      }),
    );
  });
});
