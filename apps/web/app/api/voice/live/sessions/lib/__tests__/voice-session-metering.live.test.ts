// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { getRoutingSlotModel } from '@agiworkforce/types';
import {
  removeVoiceTestAccounts,
  voiceLiveDatabaseEnabled,
  voiceLiveDatabaseUrl,
} from './voice-live-database';

/**
 * The seconds a session is billed for are its own span, rounded up, from the
 * instants the database stamped as the driver hands them over: to the
 * millisecond, since a Date holds no finer. These cases take the record
 * through the real store and driver, so a span cut to whole seconds shows.
 */
vi.mock('server-only', () => ({}));

const { getVoiceSessionByProviderId, meteredVoiceSessionSeconds } =
  await import('../voice-session-store');

const LIVE_MODEL = getRoutingSlotModel('voice_live');

let control: DatabaseAdapter;
const accounts: string[] = [];

/** A session the database started at a whole second plus `startFraction`, `ageSeconds` ago. */
async function seed(input: {
  startFraction: number;
  ageSeconds: number;
  closedAfterSeconds: number | null;
}) {
  const userId = `voice-metering-${randomUUID()}`;
  accounts.push(userId);
  const conversationId = randomUUID();
  const id = randomUUID();
  const providerSessionId = `sess_${id}`;
  await control.transaction(async (tx) => {
    await tx.execute(`insert into public.profiles (id) values ($1)`, [userId]);
    await tx.execute(
      `insert into public.web_conversations (id, user_id, server_version) values ($1, $2, 1)`,
      [conversationId, userId],
    );
    await tx.execute(
      `insert into public.voice_sessions
         (id, user_id, conversation_id, provider, provider_session_id, model_id, surface, voice,
          started_at, last_seen_at, funded_seconds)
       values ($1, $2, $3, 'openai', $4, $5, 'web', 'marin',
               date_trunc('second', now()) - make_interval(secs => $6) + make_interval(secs => $7),
               now(), 120)`,
      [
        id,
        userId,
        conversationId,
        providerSessionId,
        LIVE_MODEL,
        input.ageSeconds,
        input.startFraction,
      ],
    );
    if (input.closedAfterSeconds !== null) {
      await tx.execute(
        `update public.voice_sessions
            set status = 'closed', close_reason = 'close_requested',
                closed_at = started_at + make_interval(secs => $2)
          where id = $1`,
        [id, input.closedAfterSeconds],
      );
    }
  });
  const record = await getVoiceSessionByProviderId(control, userId, providerSessionId);
  const [instants] = await control.query<{ started_ms: string }>(
    `select floor(extract(epoch from started_at) * 1000)::text as started_ms
       from public.voice_sessions where id = $1`,
    [id],
  );
  return { record: record!, startedMs: Number(instants!.started_ms) };
}

// llm-guardrail-allow: needs AGI_TEST_LIVE_VOICE_CLOCK=1 and a loopback AGI_LIVE_DATABASE_URL, which ci.yml js-verify sets for its migrated Postgres.
describe.skipIf(!voiceLiveDatabaseEnabled)(
  'live voice metered seconds from database instants',
  () => {
    beforeAll(() => {
      control = createDatabaseClient({
        provider: 'postgres',
        connectionString: voiceLiveDatabaseUrl,
        poolSize: 2,
        statementTimeoutMs: 30_000,
      });
    });

    afterAll(async () => {
      if (control) {
        await removeVoiceTestAccounts(control, accounts);
        await control.dispose();
      }
    });

    it('bills a closed session for its whole span, rounded up, when its end falls later in the second than its start', async () => {
      // 59.7 seconds: from .200 past one second to .900 past the 59th after it.
      const { record } = await seed({
        startFraction: 0.2,
        ageSeconds: 100,
        closedAfterSeconds: 59.7,
      });

      expect(meteredVoiceSessionSeconds(record, 0, Date.now())).toBe(60);
    });

    it('bills a closed session that ran exactly its funded minute for that minute', async () => {
      const { record } = await seed({
        startFraction: 0.900123,
        ageSeconds: 100,
        closedAfterSeconds: 60,
      });

      expect(meteredVoiceSessionSeconds(record, 0, Date.now())).toBe(60);
    });

    it('bills an open session from its start to the end the caller gives, not from the whole second before', async () => {
      const { record, startedMs } = await seed({
        startFraction: 0.9,
        ageSeconds: 30,
        closedAfterSeconds: null,
      });

      expect(meteredVoiceSessionSeconds(record, 0, startedMs + 59_200)).toBe(60);
    });

    it('keeps what the record hands the clients the database millisecond as ISO text', async () => {
      const { record, startedMs } = await seed({
        startFraction: 0.579987,
        ageSeconds: 30,
        closedAfterSeconds: 1.5,
      });

      expect(JSON.stringify(record.startedAt)).toBe(JSON.stringify(new Date(startedMs)));
      expect(JSON.stringify(record.closedAt)).toBe(JSON.stringify(new Date(startedMs + 1_500)));
    });
  },
);
