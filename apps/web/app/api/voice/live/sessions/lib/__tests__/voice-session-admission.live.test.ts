// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { getPlanMaxConcurrentTurns, getRoutingSlotModel } from '@agiworkforce/types';
import {
  removeVoiceTestAccounts,
  voiceLiveDatabaseEnabled,
  voiceLiveDatabaseUrl,
} from './voice-live-database';

/**
 * Live voice starts from several devices at once against one account, each
 * device on its own PostgreSQL connection and in the account's own row-level
 * scope. A barrier releases every device into the admission together, and the
 * test checks they were all waiting on it, so the starts really overlapped.
 */
vi.mock('server-only', () => ({}));

const { admitLiveVoiceSession, releaseLiveVoiceAdmission } =
  await import('../voice-session-admission');
const { createClaimedUserScopedDb } = await import('@/lib/server/claimed-user-scope-db');
const { USER_SCOPED_TABLES } = await import('@/lib/server/account-erasure');

const DEVICES = 8;
const BARRIER_KEY = 7_444_001;
const START_WINDOW_SECONDS = 120;
const LIVE_MODEL = getRoutingSlotModel('voice_live');

let control: DatabaseAdapter;
let devices: DatabaseAdapter[] = [];
const accounts: string[] = [];

async function openAccount(
  conversations: number,
): Promise<{ userId: string; conversationIds: string[] }> {
  const userId = `voice-admission-${randomUUID()}`;
  accounts.push(userId);
  const conversationIds = Array.from({ length: conversations }, () => randomUUID());
  await control.transaction(async (tx) => {
    await tx.execute(`insert into public.profiles (id) values ($1)`, [userId]);
    for (const id of conversationIds) {
      await tx.execute(
        `insert into public.web_conversations (id, user_id, server_version) values ($1, $2, 1)`,
        [id, userId],
      );
    }
  });
  return { userId, conversationIds };
}

/** Every device admits a start in its own conversation at the same moment. */
async function burst(userId: string, conversationIds: string[], planTier: string) {
  const [barrier] = await control.query<{ locked: boolean }>(
    `select pg_try_advisory_lock($1) as locked`,
    [BARRIER_KEY],
  );
  expect(barrier?.locked).toBe(true);
  const runs = devices.map((device, index) => {
    const scoped = createClaimedUserScopedDb(device, { userId, organizationId: null });
    const gated: DatabaseAdapter = {
      ...scoped,
      transaction: (callback) =>
        scoped.transaction(async (tx) => {
          await tx.query(`select pg_advisory_xact_lock_shared($1)`, [BARRIER_KEY]);
          return callback(tx);
        }),
    };
    return admitLiveVoiceSession({
      db: gated,
      userId,
      voiceSessionId: randomUUID(),
      conversationId: conversationIds[index]!,
      planTier,
      startWindowSeconds: START_WINDOW_SECONDS,
    });
  });
  let waiting = 0;
  for (let poll = 0; poll < 200 && waiting < DEVICES; poll += 1) {
    const [row] = await control.query<{ waiting: string }>(
      `select count(*) as waiting from pg_locks
        where locktype = 'advisory' and not granted and objid = $1`,
      [BARRIER_KEY],
    );
    waiting = Number(row?.waiting ?? 0);
    if (waiting < DEVICES) await new Promise((resolve) => setTimeout(resolve, 25));
  }
  await control.query(`select pg_advisory_unlock($1)`, [BARRIER_KEY]);
  expect(waiting).toBe(DEVICES);
  return Promise.all(runs);
}

// llm-guardrail-allow: needs AGI_TEST_LIVE_VOICE_CLOCK=1 and a loopback AGI_LIVE_DATABASE_URL ending in _test, which ci.yml js-verify sets for its migrated Postgres; commits rows under fresh accounts and removes them.
describe.skipIf(!voiceLiveDatabaseEnabled)('live voice starts across devices at once', () => {
  beforeAll(async () => {
    const open = () =>
      createDatabaseClient({
        provider: 'postgres',
        connectionString: voiceLiveDatabaseUrl,
        poolSize: 1,
        statementTimeoutMs: 30_000,
      });
    control = open();
    devices = Array.from({ length: DEVICES }, open);
  });

  afterAll(async () => {
    if (control) await removeVoiceTestAccounts(control, accounts);
    await Promise.all([control, ...devices].map((db) => db?.dispose()));
  });

  it.each(['free', 'premium'])(
    'admits exactly the %s plan concurrency ceiling from a parallel burst',
    async (planTier) => {
      const limit = getPlanMaxConcurrentTurns(planTier);
      expect(limit).not.toBeNull();
      expect(limit!).toBeLessThan(DEVICES);
      const { userId, conversationIds } = await openAccount(DEVICES);

      const results = await burst(userId, conversationIds, planTier);

      expect(results.filter((result) => result.admitted)).toHaveLength(limit!);
      const [stored] = await control.query<{ rows: string }>(
        `select count(*) as rows from public.live_voice_admissions where user_id = $1`,
        [userId],
      );
      expect(Number(stored?.rows)).toBe(limit);
    },
  );

  it('lets a start in the conversation already talking supersede it, and frees a failed start', async () => {
    const limit = getPlanMaxConcurrentTurns('premium')!;
    const { userId, conversationIds } = await openAccount(limit + 1);
    const beyondLimit = conversationIds[limit]!;
    const db = createClaimedUserScopedDb(control, { userId, organizationId: null });
    const first = randomUUID();
    const admit = (voiceSessionId: string, conversationId: string) =>
      admitLiveVoiceSession({
        db,
        userId,
        voiceSessionId,
        conversationId,
        planTier: 'premium',
        startWindowSeconds: START_WINDOW_SECONDS,
      });

    expect((await admit(first, conversationIds[0]!)).admitted).toBe(true);
    await control.execute(
      `insert into public.voice_sessions
         (id, user_id, conversation_id, provider, provider_session_id, model_id, surface, voice,
          funded_seconds)
       values ($1, $2, $3, 'openai', $4, $5, 'web', 'marin', 60)`,
      [first, userId, conversationIds[0], `sess_${randomUUID()}`, LIVE_MODEL],
    );

    for (const conversationId of conversationIds.slice(1, limit)) {
      expect((await admit(randomUUID(), conversationId)).admitted).toBe(true);
    }
    expect((await admit(randomUUID(), beyondLimit)).admitted).toBe(false);
    expect((await admit(randomUUID(), conversationIds[0]!)).admitted).toBe(true);

    const pending = randomUUID();
    await control.execute(
      `update public.voice_sessions set status = 'closed', closed_at = now() where id = $1`,
      [first],
    );
    await control.execute(
      `update public.live_voice_admissions set released_at = now() where user_id = $1`,
      [userId],
    );
    expect((await admit(pending, conversationIds[0]!)).admitted).toBe(true);
    for (const conversationId of conversationIds.slice(1, limit)) {
      expect((await admit(randomUUID(), conversationId)).admitted).toBe(true);
    }
    expect((await admit(randomUUID(), beyondLimit)).admitted).toBe(false);
    await releaseLiveVoiceAdmission({ db, userId, voiceSessionId: pending });
    expect((await admit(randomUUID(), beyondLimit)).admitted).toBe(true);
  });

  it('erases every admission of an account, held or released, with the erasure statement', async () => {
    const { userId, conversationIds } = await openAccount(2);
    const db = createClaimedUserScopedDb(control, { userId, organizationId: null });
    const admit = (voiceSessionId: string, conversationId: string) =>
      admitLiveVoiceSession({
        db,
        userId,
        voiceSessionId,
        conversationId,
        planTier: 'premium',
        startWindowSeconds: START_WINDOW_SECONDS,
      });
    const released = randomUUID();
    expect((await admit(released, conversationIds[0]!)).admitted).toBe(true);
    await releaseLiveVoiceAdmission({ db, userId, voiceSessionId: released });
    expect((await admit(randomUUID(), conversationIds[1]!)).admitted).toBe(true);
    const count = async () => {
      const [row] = await control.query<{ rows: string }>(
        `select count(*) as rows from public.live_voice_admissions where user_id = $1`,
        [userId],
      );
      return Number(row?.rows);
    };
    expect(await count()).toBe(2);

    const entry = USER_SCOPED_TABLES.find(({ table }) => table === 'live_voice_admissions');
    expect(entry).toBeDefined();
    await control.execute(`delete from public.${entry!.table} where ${entry!.column} = $1`, [
      userId,
    ]);

    expect(await count()).toBe(0);
  });
});
