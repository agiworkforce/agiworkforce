// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  LIBRARY_KINDS,
  LIBRARY_ORIGINS,
  LIBRARY_SORTS,
  LibraryListResponseSchema,
  type LibraryListResponse,
} from '@agiworkforce/cloud-contracts';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { HEALTH_SPACE_KIND } from '@/lib/health-space';

type RateLimitModule = typeof import('@/lib/rate-limit');
type LoggerModule = typeof import('@/lib/logger');
type RlsDbModule = typeof import('@/lib/server/rls-db');
type EntitlementModule = typeof import('@/lib/services/entitlement-resolution');
type QuotaModule = typeof import('@/lib/services/tier-unit-quota-service');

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

const scope = vi.hoisted(() => ({
  db: null as DatabaseAdapter | null,
  userId: '',
  organizationId: null as string | null,
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => scope),
}));
// Neither the plan nor the download meter is under test, and a failed read of
// either would abort the transaction the Library reads share.
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<EntitlementModule>()),
  resolveEntitledPlanTier: vi.fn(async () => 'premium'),
}));
vi.mock('@/lib/services/tier-unit-quota-service', async (importOriginal) => ({
  ...(await importOriginal<QuotaModule>()),
  readDownloadUsage: vi.fn(async () => ({ usedBytes: 0, limitBytes: null, resetsAt: '' })),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));

const { GET } = await import('../route');

class RollBack extends Error {}

const database = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;

afterAll(async () => {
  await database?.dispose();
});

const DOCUMENT_BYTES = 100;
const SOURCE_BYTES = 20;
const PICTURE_BYTES = 3;

interface SourceRow {
  fileName: string;
  mimeType?: string | null;
  byteCount?: number;
  storageUri?: string | null;
  deleted?: boolean;
  superseded?: boolean;
}

function seeder(tx: DatabaseAdapter) {
  return {
    async project(input: {
      userId: string;
      name: string;
      organizationId?: string;
      health?: boolean;
    }): Promise<string> {
      const id = randomUUID();
      await tx.query(
        `insert into public.user_projects (id, user_id, name, organization_id, space_kind)
         values ($1::uuid, $2, $3, $4::uuid, $5)`,
        [
          id,
          input.userId,
          input.name,
          input.organizationId ?? null,
          input.health ? HEALTH_SPACE_KIND : null,
        ],
      );
      return id;
    },
    /** A stored source is refused in a removed project, so a project is removed after it. */
    async removeProject(id: string): Promise<void> {
      await tx.query(`update public.user_projects set deleted_at = now() where id = $1::uuid`, [
        id,
      ]);
    },
    async source(projectId: string, row: SourceRow): Promise<string> {
      const id = randomUUID();
      await tx.query(
        `insert into public.project_knowledge_files
           (id, project_id, file_name, mime_type, byte_count, source_surface, storage_uri,
            deleted_at, superseded_at)
         values ($1::uuid, $2::uuid, $3, $4, $5, 'web', $6,
                 case when $7::boolean then now() end, case when $8::boolean then now() end)`,
        [
          id,
          projectId,
          row.fileName,
          row.mimeType === undefined ? 'text/plain' : row.mimeType,
          row.byteCount ?? SOURCE_BYTES,
          row.storageUri === undefined
            ? `knowledge-files/projects/${projectId}/${id}`
            : row.storageUri,
          row.deleted ?? false,
          row.superseded ?? false,
        ],
      );
      return id;
    },
    async asset(input: {
      userId: string;
      fileName: string;
      deleted?: boolean;
      temporary?: boolean;
    }): Promise<string> {
      const id = randomUUID();
      const key = `live-library/${input.userId}/${id}`;
      await tx.query(
        `insert into public.media_assets
           (id, user_id, kind, mime_type, byte_size, storage_url, storage_pathname, metadata,
            temporary_chat, deleted_at)
         values ($1::uuid, $2, 'file', 'text/plain', $3, $4, $4, $5::jsonb, $6,
                 case when $7::boolean then now() end)`,
        [
          id,
          input.userId,
          DOCUMENT_BYTES,
          key,
          JSON.stringify({ filename: input.fileName, origin: 'uploaded', surface: 'file' }),
          input.temporary ?? false,
          input.deleted ?? false,
        ],
      );
      return id;
    },
  };
}

async function inRolledBackTransaction(
  run: (tx: DatabaseAdapter, seed: ReturnType<typeof seeder>) => Promise<void>,
): Promise<void> {
  scope.userId = `qa-library-${randomUUID()}`;
  scope.organizationId = null;
  await database!
    .transaction(async (tx) => {
      scope.db = tx;
      await run(tx, seeder(tx));
      throw new RollBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RollBack)) throw error;
    })
    .finally(() => {
      scope.db = null;
    });
}

async function list(query: string): Promise<LibraryListResponse> {
  const response = await GET(new NextRequest(`https://agiworkforce.com/api/library${query}`));
  const body: unknown = await response.json();
  expect(response.status, JSON.stringify(body)).toBe(200);
  return LibraryListResponseSchema.parse(body);
}

const ids = (page: LibraryListResponse): string[] => page.items.map((item) => item.id).sort();

describe.runIf(live)('GET /api/library against Postgres', () => {
  it('lists the current sources of owned projects beside stored files, under every sort and filter', async () => {
    await inRolledBackTransaction(async (_tx, seed) => {
      const { userId } = scope;
      const projectId = await seed.project({ userId, name: 'Orchard plan' });
      const asset = await seed.asset({ userId, fileName: 'letter.txt' });
      const source = await seed.source(projectId, { fileName: 'notes.txt', mimeType: null });
      const picture = await seed.source(projectId, {
        fileName: 'map.png',
        mimeType: 'image/png',
        byteCount: PICTURE_BYTES,
      });
      const everything = [asset, source, picture].sort();

      for (const sort of LIBRARY_SORTS) {
        expect(ids(await list(`?source=library,project&sort=${sort}`)), sort).toEqual(everything);
      }
      for (const kind of LIBRARY_KINDS) {
        for (const origin of LIBRARY_ORIGINS) {
          for (const surface of ['file', 'artifact']) {
            for (const sources of ['library', 'project', 'library,project']) {
              await list(
                `?source=${sources}&kind=${kind}&origin=${origin}&surface=${surface}&q=o_%25`,
              );
            }
          }
        }
      }
      expect(ids(await list('?source=project&surface=file'))).toEqual([source, picture].sort());
      expect(ids(await list('?source=library,project&kind=image'))).toEqual([picture]);
      expect(ids(await list('?source=library,project&q=orchard'))).toEqual(
        [source, picture].sort(),
      );
      expect(ids(await list(''))).toEqual([asset]);
      expect(ids(await list('?source=library,project&deleted=true'))).toEqual([]);

      const page = await list('?source=library,project');
      expect(page.items.find((item) => item.id === source)).toMatchObject({
        source: 'project',
        project: { id: projectId, name: 'Orchard plan' },
        uri: `/api/projects/${projectId}/knowledge-files/${source}`,
        mime_type: 'application/octet-stream',
        byte_count: SOURCE_BYTES,
      });
      expect(page).toMatchObject({
        storage_documents_bytes: DOCUMENT_BYTES + SOURCE_BYTES,
        storage_images_bytes: PICTURE_BYTES,
        storage_used_bytes: DOCUMENT_BYTES + SOURCE_BYTES + PICTURE_BYTES,
      });
    });
  }, 60_000);

  it('leaves out what the person does not own, has removed, or keeps in another workspace', async () => {
    await inRolledBackTransaction(async (tx, seed) => {
      const { userId } = scope;
      const strangerId = `${userId}-stranger`;
      const organizationId = randomUUID();
      await tx.query(
        `insert into public.organizations (id, name, slug) values ($1::uuid, $2, $3)`,
        [organizationId, 'Library live test', `live-library-${organizationId}`],
      );
      const kept = await seed.project({ userId, name: 'Kept' });
      const removed = await seed.project({ userId, name: 'Removed' });
      const theirs = await seed.project({ userId: strangerId, name: 'Theirs' });
      const work = await seed.project({ userId, name: 'Work', organizationId });

      const current = await seed.source(kept, { fileName: 'current.txt' });
      await seed.source(kept, { fileName: 'old.txt', superseded: true });
      await seed.source(kept, { fileName: 'gone.txt', deleted: true });
      await seed.source(kept, { fileName: 'pending.txt', storageUri: null, byteCount: 0 });
      await seed.source(removed, { fileName: 'removed.txt' });
      await seed.removeProject(removed);
      await seed.source(theirs, { fileName: 'theirs.txt' });
      const workSource = await seed.source(work, { fileName: 'work.txt' });
      await seed.asset({ userId: strangerId, fileName: 'theirs.txt' });
      await seed.asset({ userId, fileName: 'temporary.txt', temporary: true });
      const deleted = await seed.asset({ userId, fileName: 'deleted.txt', deleted: true });

      const health = await seed.project({ userId, name: 'Health', health: true });
      await seed.source(health, { fileName: 'results.txt' });

      const personal = await list('?source=library,project');
      expect(ids(personal)).toEqual([current]);
      // Health files stay out of the list but still take up storage.
      expect(personal).toMatchObject({
        storage_documents_bytes: 2 * SOURCE_BYTES,
        storage_images_bytes: 0,
        storage_used_bytes: 2 * SOURCE_BYTES,
      });
      expect(ids(await list('?source=library,project&deleted=true'))).toEqual([deleted]);

      scope.organizationId = organizationId;
      expect(ids(await list('?source=library,project'))).toEqual([workSource]);
    });
  }, 60_000);
});
