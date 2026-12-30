import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type NeonDbModule = typeof import('@/lib/server/neon-db');
type CronAuthModule = typeof import('@/lib/server/cron-auth');

const scope = vi.hoisted(() => ({ db: null as DatabaseAdapter | null }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: vi.fn(() => scope.db),
}));
vi.mock('@/lib/server/cron-auth', async (importOriginal) => ({
  ...(await importOriginal<CronAuthModule>()),
  verifyCronRequest: vi.fn(() => true),
}));

import { ensureFlagDefinition } from '@/lib/feature-flags/flag-store';
import {
  platformLever,
  platformLeverDefinition,
  SOFT_DELETED_PURGE_LEVER,
} from '@/lib/feature-flags/platform-levers';
import { GET } from './route';

// What the nightly purge does with Recently deleted, executed by Postgres with the real foreign
// keys and the real hold function. Runs only against a loopback AGI_LIVE_DATABASE_URL at a migrated
// database (CI's test job sets one); every case rolls its transaction back.
const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const live = liveDatabaseUrl !== '' && LOOPBACK_HOSTS.has(new URL(liveDatabaseUrl).hostname);
const database = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;

class RollBack extends Error {}

async function rolledBack(work: (db: DatabaseAdapter) => Promise<void>): Promise<void> {
  await database!
    .transaction(async (tx) => {
      const db: DatabaseAdapter = Object.assign(Object.create(tx) as DatabaseAdapter, {
        transaction: <T>(run: (inner: DatabaseAdapter) => Promise<T>) => run(db),
      });
      scope.db = db;
      await work(db);
      throw new RollBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RollBack)) throw error;
    });
}

async function person(db: DatabaseAdapter): Promise<string> {
  const userId = `recently-deleted-${randomUUID()}`;
  await db.execute(`insert into public.profiles (id) values ($1)`, [userId]);
  return userId;
}

async function chat(
  db: DatabaseAdapter,
  owner: { userId: string; organizationId?: string },
  deletedDaysAgo: number | null,
): Promise<string> {
  const [row] = await db.query<{ id: string }>(
    `insert into public.web_conversations (user_id, organization_id, title, deleted_at)
     values ($1, $2, 'Chat', now() - make_interval(days => $3::int))
     returning id`,
    [owner.userId, owner.organizationId ?? null, deletedDaysAgo],
  );
  await db.execute(
    `insert into public.web_messages (conversation_id, role, content) values ($1, 'user', 'Hello')`,
    [row!.id],
  );
  return row!.id;
}

async function left(db: DatabaseAdapter, userId: string) {
  const [row] = await db.query<{ chats: string[]; messages: number }>(
    `select coalesce(array_agg(c.id::text), '{}') as chats,
            (select count(*)::int from public.web_messages m
              where m.conversation_id = any(array_agg(c.id))) as messages
       from public.web_conversations c
      where c.user_id = $1`,
    [userId],
  );
  return { chats: [...row!.chats].sort(), messages: row!.messages ?? 0 };
}

async function run(): Promise<Record<string, unknown>> {
  const response = await GET(
    new NextRequest('https://agiworkforce.com/api/cron/purge-soft-deleted-resources'),
  );
  expect(response.status).toBe(200);
  return (await response.json()) as Record<string, unknown>;
}

beforeEach(() => vi.stubEnv('SOFT_DELETED_RESOURCE_PURGE_ENABLED', ''));
afterEach(() => vi.unstubAllEnvs());
afterAll(async () => {
  await database?.dispose();
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('the purge of recently deleted chats', () => {
  it('removes a chat and its messages after 30 days, and nothing sooner', async () => {
    await rolledBack(async (db) => {
      vi.stubEnv('SOFT_DELETED_RESOURCE_PURGE_ENABLED', 'true');
      const userId = await person(db);
      await chat(db, { userId }, 31);
      const recoverable = await chat(db, { userId }, 29);
      const open = await chat(db, { userId }, null);

      expect(await run()).toMatchObject({ failed: 0 });

      expect(await left(db, userId)).toEqual({ chats: [recoverable, open].sort(), messages: 2 });
    });
  });

  it('keeps a chat under a legal hold, and takes it on the run after the release', async () => {
    await rolledBack(async (db) => {
      vi.stubEnv('SOFT_DELETED_RESOURCE_PURGE_ENABLED', 'true');
      const userId = await person(db);
      const organizationId = randomUUID();
      await db.execute(
        `insert into public.organizations (id, name, slug) values ($1::uuid, 'Held', $2)`,
        [organizationId, userId],
      );
      await db.execute(
        `insert into public.legal_holds (organization_id, name, scope, created_by_user_id)
         values ($1::uuid, 'Dispute', 'organization', $2)`,
        [organizationId, userId],
      );
      const held = await chat(db, { userId, organizationId }, 31);

      expect(await run()).toMatchObject({ failed: 0 });
      expect((await left(db, userId)).chats).toEqual([held]);

      await db.execute(
        `update public.legal_holds
            set released_at = now(), released_by_user_id = $2
          where organization_id = $1::uuid`,
        [organizationId, userId],
      );
      await run();
      expect((await left(db, userId)).chats).toEqual([]);
    });
  });

  it('runs once the switch in the founder console is on, and not before', async () => {
    await rolledBack(async (db) => {
      await db.execute(`delete from public.feature_flag_definitions where key = $1`, [
        SOFT_DELETED_PURGE_LEVER,
      ]);
      const userId = await person(db);
      const expired = await chat(db, { userId }, 31);

      await run();
      expect((await left(db, userId)).chats).toEqual([expired]);

      await ensureFlagDefinition(
        platformLeverDefinition(platformLever(SOFT_DELETED_PURGE_LEVER)!, 'on'),
        db,
      );
      await run();
      expect((await left(db, userId)).chats).toEqual([]);
    });
  });
});
