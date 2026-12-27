import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

type RlsDbModule = typeof import('@/lib/server/rls-db');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type E2bRuntimeModule = typeof import('@/lib/e2b/runtime');
type CronAuthModule = typeof import('@/lib/server/cron-auth');
type AdsRetentionModule = typeof import('@/lib/ads/retention');
type MediaStorageModule = typeof import('@/lib/server/media-storage');

const scope = vi.hoisted(() => ({
  db: null as DatabaseAdapter | null,
  userId: '',
  organizationId: null as string | null,
  deleteObjects: vi.fn(async (pathnames: Array<string | null>) => ({
    deleted: pathnames.length,
    failedPathnames: [] as string[],
  })),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({
    db: scope.db,
    userId: scope.userId,
    organizationId: scope.organizationId,
  })),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: vi.fn(() => scope.db),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/e2b/runtime', async (importOriginal) => ({
  ...(await importOriginal<E2bRuntimeModule>()),
  killE2BSession: vi.fn(async () => undefined),
}));
vi.mock('@/lib/server/cron-auth', async (importOriginal) => ({
  ...(await importOriginal<CronAuthModule>()),
  verifyCronRequest: vi.fn(() => true),
}));
vi.mock('@/lib/ads/retention', async (importOriginal) => ({
  ...(await importOriginal<AdsRetentionModule>()),
  runAdsRetention: vi.fn(async () => ({ remaining: false, failures: [] })),
}));
vi.mock('@/lib/server/media-storage', async (importOriginal) => ({
  ...(await importOriginal<MediaStorageModule>()),
  deleteStoredMediaObjects: scope.deleteObjects,
}));

import { DELETE } from '@/app/api/chat/conversations/[id]/route';
import { getMediaAssetByContentHash, insertMediaAsset } from '@/lib/server/media-assets';
import { linkTemporaryChatFiles } from '@/lib/server/temporary-files';
import { GET } from './route';

// What an ended temporary chat leaves behind, executed by Postgres with the real foreign keys. Runs
// only against a loopback AGI_LIVE_DATABASE_URL at a migrated database (CI's test job sets one);
// every case rolls its transaction back.
const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const live = liveDatabaseUrl !== '' && LOOPBACK_HOSTS.has(new URL(liveDatabaseUrl).hostname);
const database = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;

afterAll(async () => {
  await database?.dispose();
});

beforeEach(() => {
  scope.deleteObjects.mockClear();
  scope.organizationId = null;
});

const SAME_BYTES = 'a'.repeat(64);

class RollBack extends Error {}

async function rolledBack(work: (db: DatabaseAdapter) => Promise<void>): Promise<void> {
  await database!
    .transaction(async (tx) => {
      const db: DatabaseAdapter = Object.assign(Object.create(tx) as DatabaseAdapter, {
        transaction: <T>(run: (inner: DatabaseAdapter) => Promise<T>) => run(db),
      });
      scope.db = db;
      scope.userId = `ended-chat-${randomUUID()}`;
      await db.execute(`insert into public.profiles (id) values ($1)`, [scope.userId]);
      await work(db);
      throw new RollBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RollBack)) throw error;
    });
}

async function chat(db: DatabaseAdapter, temporary: boolean) {
  const [conversation] = await db.query<{ id: string }>(
    `insert into public.web_conversations (user_id, organization_id, title, is_temporary)
     values ($1, $2, 'Chat', $3) returning id`,
    [scope.userId, scope.organizationId, temporary],
  );
  const id = conversation!.id;
  const file = `chat/${id}/letter.pdf`;
  await db.execute(
    `insert into public.media_assets
       (user_id, organization_id, kind, mime_type, storage_url, storage_pathname, conversation_id,
        temporary_chat)
     values ($1, $2, 'image', 'image/png', 'https://files.example.test/letter', $3, $4, $5)`,
    [scope.userId, scope.organizationId, file, id, temporary],
  );
  const [run] = await db.query<{ id: string }>(
    `insert into public.cloud_agent_runs
       (user_id, organization_id, request_id, conversation_id, origin_surface, work_mode, state,
        provider, model)
     values ($1, $2, $3, $4, 'web', 'chat', 'completed', 'fixture-provider', 'fixture-model')
     returning id`,
    [scope.userId, scope.organizationId, `request-${randomUUID()}`, id],
  );
  await db.execute(
    `insert into public.cloud_agent_events (run_id, user_id, sequence, emitted_at, event_type, envelope)
     values ($1, $2, 0, now(), 'text-delta', '{"event":{"type":"text-delta","delta":"private"}}')`,
    [run!.id, scope.userId],
  );
  return { id, file };
}

const left = async (db: DatabaseAdapter) => {
  const [row] = await db.query<{ chats: string[]; files: string[]; events: number }>(
    `select coalesce((select array_agg(id::text) from public.web_conversations where user_id = $1), '{}') as chats,
            coalesce((select array_agg(storage_pathname) from public.media_assets where user_id = $1), '{}') as files,
            (select count(*)::int from public.cloud_agent_events where user_id = $1) as events`,
    [scope.userId],
  );
  return row!;
};

async function end(id: string): Promise<void> {
  const response = await DELETE(
    new NextRequest(`https://agiworkforce.com/api/chat/conversations/${id}`, { method: 'DELETE' }),
    { params: Promise.resolve({ id }) },
  );
  expect(response.status).toBe(200);
  // Revoking shares takes on the caller's role and identity for the rest of the transaction.
  await scope.db!.execute('reset role');
  await scope.db!.execute(`select set_config('request.jwt.claim.sub', '', true)`);
}

async function upload(db: DatabaseAdapter, conversationId?: string) {
  const file = `chat-attachments/${scope.userId}/${randomUUID()}.pdf`;
  const id = await insertMediaAsset(
    {
      userId: scope.userId,
      organizationId: scope.organizationId,
      kind: 'file',
      mimeType: 'application/pdf',
      storageUrl: file,
      storagePathname: file,
      contentSha256: SAME_BYTES,
      temporaryChat: true,
      ...(conversationId ? { conversationId } : {}),
    },
    db,
  );
  return { id: id!, file };
}

const sentIn = (db: DatabaseAdapter, conversationId: string, assetIds: string[], userId?: string) =>
  linkTemporaryChatFiles(db, {
    conversationId,
    userId: userId ?? scope.userId,
    organizationId: scope.organizationId,
    assetIds,
  });

const sweep = () => GET(new NextRequest('https://agiworkforce.com/api/cron/purge-temporary-chats'));

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('a temporary chat the person ended', () => {
  it('goes on the next run with its reply log and files, and an open one stays', async () => {
    await rolledBack(async (db) => {
      const ended = await chat(db, true);
      const open = await chat(db, true);
      await end(ended.id);

      expect((await sweep()).status).toBe(200);

      expect(await left(db)).toEqual({ chats: [open.id], files: [open.file], events: 1 });
      expect(scope.deleteObjects.mock.calls.flat(2)).toContain(ended.file);
      expect(scope.deleteObjects.mock.calls.flat(2)).not.toContain(open.file);
    });
  });

  it('takes a file attached before the chat existed, once a message in it sent that file', async () => {
    await rolledBack(async (db) => {
      const first = await upload(db);
      const unsent = await upload(db);
      const ended = await chat(db, true);
      const open = await chat(db, true);
      await sentIn(db, ended.id, [first.id]);
      await sentIn(db, open.id, [first.id]);
      await sentIn(db, open.id, [unsent.id], 'someone-else');
      await end(ended.id);

      await sweep();

      expect((await left(db)).files.sort()).toEqual([unsent.file, open.file].sort());
    });
  });

  it('keeps the chat with a file storage refused to delete, so the next run takes both', async () => {
    await rolledBack(async (db) => {
      const refused = await chat(db, true);
      const clean = await chat(db, true);
      await end(refused.id);
      await end(clean.id);
      scope.deleteObjects.mockImplementationOnce(async (pathnames) => ({
        deleted: pathnames.length - 1,
        failedPathnames: [refused.file],
      }));

      expect((await sweep()).status).toBe(500);
      expect(await left(db)).toMatchObject({ chats: [refused.id], files: [refused.file] });

      expect((await sweep()).status).toBe(200);
      expect(await left(db)).toMatchObject({ chats: [], files: [] });
    });
  });

  it('takes a chat 30 days old even while storage refuses its file', async () => {
    await rolledBack(async (db) => {
      const old = await chat(db, true);
      await db.execute(
        `update public.web_conversations set created_at = now() - interval '31 days' where id = $1`,
        [old.id],
      );
      await end(old.id);
      scope.deleteObjects.mockResolvedValueOnce({ deleted: 0, failedPathnames: [old.file] });

      expect((await sweep()).status).toBe(500);

      expect(await left(db)).toMatchObject({ chats: [], files: [old.file] });
    });
  });

  it('stores a second copy for another chat, so ending one leaves the other its file', async () => {
    await rolledBack(async (db) => {
      const ended = await chat(db, true);
      const open = await chat(db, true);
      await upload(db, ended.id);
      const sameBytesIn = (conversationId: string | null) =>
        getMediaAssetByContentHash(scope.userId, SAME_BYTES, null, db, true, conversationId);

      expect(await sameBytesIn(open.id)).toBeNull();
      expect(await sameBytesIn(null)).toBeNull();
    });
  });

  it('leaves a saved chat and its files to their recovery window', async () => {
    await rolledBack(async (db) => {
      const saved = await chat(db, false);
      await end(saved.id);

      await sweep();

      expect(await left(db)).toEqual({ chats: [saved.id], files: [saved.file], events: 1 });
    });
  });

  it('stays while a legal hold covers it', async () => {
    await rolledBack(async (db) => {
      const [organization] = await db.query<{ id: string }>(
        `insert into public.organizations (name, slug) values ('Held', $1) returning id`,
        [scope.userId],
      );
      scope.organizationId = organization!.id;
      const held = await chat(db, true);
      await end(held.id);
      await db.execute(
        `insert into public.legal_holds (organization_id, name, scope, created_by_user_id)
         values ($1, 'Matter', 'organization', 'owner')`,
        [organization!.id],
      );

      await sweep();

      expect(await left(db)).toEqual({ chats: [held.id], files: [held.file], events: 1 });
    });
  });

  it('does not wait for a file that only a hold on files keeps', async () => {
    await rolledBack(async (db) => {
      const [organization] = await db.query<{ id: string }>(
        `insert into public.organizations (name, slug) values ('Files held', $1) returning id`,
        [scope.userId],
      );
      scope.organizationId = organization!.id;
      const ended = await chat(db, true);
      await end(ended.id);
      await db.execute(
        `insert into public.legal_holds
           (organization_id, name, scope, resource_types, created_by_user_id)
         values ($1, 'Matter', 'organization', array['file'], 'owner')`,
        [organization!.id],
      );

      await sweep();

      expect(await left(db)).toMatchObject({ chats: [], files: [ended.file] });
    });
  });
});
