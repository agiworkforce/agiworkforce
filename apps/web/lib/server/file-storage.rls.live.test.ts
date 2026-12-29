import { createHash, randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, describe, expect, it, vi } from 'vitest';

type LoggerModule = typeof import('@/lib/logger');
type ObjectStorageModule = typeof import('@/lib/server/object-storage');
type UploadScanModule = typeof import('@/lib/security/upload-scan');
type OutboundInspectionModule = typeof import('@/lib/security/outbound-content-inspection');
type ProductAnalyticsModule = typeof import('@/lib/server/product-analytics');
type InfrastructureCostModule = typeof import('@/lib/services/infrastructure-cost');
type KnowledgeExtractionModule = typeof import('@/lib/server/project-knowledge-extraction');
type KnowledgeObjectStorageModule = typeof import('@/lib/server/project-knowledge-object-storage');
type RetrievalWorkflowModule = typeof import('@/lib/workflows/start-retrieval-index-workflow');

const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLoopbackDatabase(connectionString: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}

const live =
  process.env['AGI_TEST_LIVE_FILE_STORAGE_LOCK'] === '1' && isLoopbackDatabase(liveDatabaseUrl);

// Only object storage, scanning, extraction and the outside services are
// doubled; every statement runs on PostgreSQL as the row-security role.
const doubles = vi.hoisted(() => ({
  objects: new Map<string, Buffer>(),
  beforeSealedPut: async (): Promise<void> => undefined,
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/server/object-storage', async (importOriginal) => ({
  ...(await importOriginal<ObjectStorageModule>()),
  getBoundedPrivateObject: vi.fn(async (key: string) => {
    const data = doubles.objects.get(key);
    return data ? { data, contentType: 'text/plain', etag: 'etag-1' } : null;
  }),
  putPrivateObject: vi.fn(async ({ key, data }: { key: string; data: Uint8Array }) => {
    await doubles.beforeSealedPut();
    doubles.objects.set(key, Buffer.from(data));
    return { key };
  }),
  deletePrivateObject: vi.fn(async (key: string) => {
    doubles.objects.delete(key);
  }),
}));
vi.mock('@/lib/security/upload-scan', async (importOriginal) => ({
  ...(await importOriginal<UploadScanModule>()),
  scanUploadBytes: vi.fn(async () => ({ ok: true, findings: [] })),
}));
vi.mock('@/lib/security/inline-upload-scan', () => ({
  extendUploadScan: vi.fn(async (head: unknown) => head),
}));
vi.mock('@/lib/security/outbound-content-inspection', async (importOriginal) => ({
  ...(await importOriginal<OutboundInspectionModule>()),
  inspectOutboundContent: vi.fn(async () => ({ action: 'allowed' })),
}));
vi.mock('@/lib/server/product-analytics', async (importOriginal) => ({
  ...(await importOriginal<ProductAnalyticsModule>()),
  trackProductAnalyticsEvent: vi.fn(),
}));
vi.mock('@/lib/services/infrastructure-cost', async (importOriginal) => ({
  ...(await importOriginal<InfrastructureCostModule>()),
  recordGeneratedArtifactBytes: vi.fn(),
}));
vi.mock('@/lib/server/project-knowledge-extraction', async (importOriginal) => ({
  ...(await importOriginal<KnowledgeExtractionModule>()),
  extractProjectKnowledgeFile: vi.fn(async (input: { storageUri: string }) => ({
    extractedText: 'notes',
    anchors: [],
    objectKey: input.storageUri,
    etag: 'etag-1',
    bytes: doubles.objects.get(input.storageUri) ?? Buffer.alloc(0),
    findings: [],
    contentType: 'text/plain',
  })),
}));
vi.mock('@/lib/server/project-knowledge-object-storage', async (importOriginal) => {
  const actual = await importOriginal<KnowledgeObjectStorageModule>();
  return {
    ...actual,
    sealProjectKnowledgeObject: vi.fn(async (input: { key: string; bytes: Buffer }) => {
      await doubles.beforeSealedPut();
      const key = actual.sealedProjectKnowledgeKey(input.key);
      if (!key) return null;
      doubles.objects.set(key, input.bytes);
      return { key, targets: {} };
    }),
    deleteProjectKnowledgeObject: vi.fn(async (key: string) => {
      doubles.objects.delete(key);
    }),
  };
});
vi.mock('@/lib/workflows/start-retrieval-index-workflow', async (importOriginal) => ({
  ...(await importOriginal<RetrievalWorkflowModule>()),
  dispatchRetrievalIndexWorkflows: vi.fn(async () => undefined),
}));

const { completeChatAttachmentUpload } = await import('./chat-attachment-completion');
const { registerProjectKnowledgeFile } = await import('./project-knowledge-files');
const { lockFileStorage, sumFileStorageBytes } = await import('./file-storage');
const { sealedChatAttachmentPathname } = await import('./media-storage');

/** Seeds, reads back and cleans up as the database owner, past row security. */
const owner = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;
/** Configured as production configures its row-security pool in rls-db.ts. */
const rlsPool = live
  ? new PostgresDatabaseAdapter({
      connectionString: liveDatabaseUrl,
      unsafeAllowUnverifiedJwtSubject: true,
    })
  : null;

const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** The cookie path: the session token's `sub` becomes the row-security subject. */
function userDb(userId: string): DatabaseAdapter {
  return rlsPool!.withUser(`${b64({ alg: 'none' })}.${b64({ sub: userId })}.x`).withOrg(null);
}

const seededUsers: string[] = [];
const seededProjects: string[] = [];

function newUser(): string {
  const userId = `qa-wave3-${randomUUID()}`;
  seededUsers.push(userId);
  return userId;
}

afterAll(async () => {
  if (owner) {
    for (const projectId of seededProjects) {
      await owner.query(`delete from public.project_knowledge_files where project_id = $1::uuid`, [
        projectId,
      ]);
      await owner.query(`delete from public.user_projects where id = $1::uuid`, [projectId]);
    }
    for (const userId of seededUsers) {
      await owner.query(`delete from public.project_knowledge_objects where user_id = $1`, [
        userId,
      ]);
      await owner.query(`delete from public.retrieval_documents where user_id = $1`, [userId]);
      await owner.query(`delete from public.media_assets where user_id = $1`, [userId]);
    }
  }
  await rlsPool?.dispose();
  await owner?.dispose();
});

const FILE_BYTES = 1_000;
const ARRIVAL_LIMIT_MS = 5_000;

/**
 * Holds every caller at the sealed write until both completions of the upload
 * have reached it, so both have passed every check made before the storage
 * lock and neither has committed. `bothArrived` says whether the race really
 * happened rather than one caller running alone after the time limit.
 */
function holdUntilBothArrive(): { bothArrived: () => boolean } {
  let arrived = 0;
  let release: () => void = () => undefined;
  const open = new Promise<void>((resolve) => {
    release = resolve;
  });
  doubles.beforeSealedPut = async () => {
    arrived += 1;
    if (arrived >= 2) release();
    await Promise.race([open, new Promise((resolve) => setTimeout(resolve, ARRIVAL_LIMIT_MS))]);
  };
  return { bothArrived: () => arrived >= 2 };
}

async function currentRole(db: DatabaseAdapter): Promise<string> {
  const [row] = await db.query<{ role: string }>(`select current_user as role`);
  return row?.role ?? '';
}

// llm-guardrail-allow: needs AGI_TEST_LIVE_FILE_STORAGE_LOCK=1 and a loopback AGI_LIVE_DATABASE_URL with the migrated schema.
describe.skipIf(!live)('one upload completed twice at once, with room left, as app_rls', () => {
  it('stores a chat attachment once and answers both callers with the live row', async () => {
    const userId = newUser();
    const db = userDb(userId);
    expect(await currentRole(db)).toBe('app_rls');
    const storageKey = `chat-attachments/${userId}/1700000000000_notes.txt`;
    doubles.objects.set(storageKey, Buffer.alloc(FILE_BYTES, 'a'));
    const race = holdUntilBothArrive();

    const complete = () =>
      completeChatAttachmentUpload({
        db,
        userId,
        organizationId: null,
        sourceSurface: 'web',
        analyticsSurface: 'web',
        storageKey,
        fileName: 'notes.txt',
        mimeType: 'text/plain',
        byteCount: FILE_BYTES,
      });
    const [first, second] = await Promise.all([complete(), complete()]);

    expect(race.bothArrived()).toBe(true);
    const rows = await owner!.query<{ id: string }>(
      `select id from public.media_assets
        where user_id = $1 and storage_pathname = $2 and deleted_at is null`,
      [userId, sealedChatAttachmentPathname(storageKey)],
    );
    expect(rows.map((row) => row.id)).toEqual([first.id]);
    expect(second.id).toBe(first.id);
    expect(await sumFileStorageBytes({ db, userId, organizationId: null })).toBe(FILE_BYTES);
  }, 30_000);

  it('stores a project source once and answers both callers with the live version', async () => {
    const userId = newUser();
    const db = userDb(userId);
    expect(await currentRole(db)).toBe('app_rls');
    const projectId = randomUUID();
    seededProjects.push(projectId);
    await owner!.query(
      `insert into public.user_projects (id, user_id, name) values ($1::uuid, $2, 'Wave 3 storage')`,
      [projectId, userId],
    );
    const uploadKey = `knowledge-files/projects/${projectId}/1700000000000-notes.txt`;
    const bytes = Buffer.alloc(FILE_BYTES, 'b');
    doubles.objects.set(uploadKey, bytes);
    const race = holdUntilBothArrive();

    const register = () =>
      registerProjectKnowledgeFile(
        { db, userId, organizationId: null, projectId },
        {
          fileName: 'notes.txt',
          mimeType: 'text/plain',
          byteCount: FILE_BYTES,
          checksumSha256: createHash('sha256').update(bytes).digest('hex'),
          sourceSurface: 'web',
          storageUri: uploadKey,
        },
      );
    const [first, second] = await Promise.all([register(), register()]);

    expect(race.bothArrived()).toBe(true);
    const rows = await owner!.query<{ id: string; superseded: boolean }>(
      `select id, superseded_at is not null as superseded
         from public.project_knowledge_files
        where project_id = $1::uuid and file_name = 'notes.txt' and deleted_at is null`,
      [projectId],
    );
    expect(rows).toEqual([{ id: first.file.id, superseded: false }]);
    expect(second.file.id).toBe(first.file.id);
    expect(await sumFileStorageBytes({ db, userId, organizationId: null })).toBe(FILE_BYTES);
  }, 30_000);
});

// llm-guardrail-allow: needs AGI_TEST_LIVE_FILE_STORAGE_LOCK=1 and a loopback AGI_LIVE_DATABASE_URL with the migrated schema.
describe.skipIf(!live)('waiting for the file storage lock, as app_rls', () => {
  it('ends a long wait with a retryable service-unavailable answer', async () => {
    const scope = { userId: newUser(), organizationId: null };
    let releaseHolder: () => void = () => undefined;
    const holderMayEnd = new Promise<void>((resolve) => {
      releaseHolder = resolve;
    });
    let holderLocked: () => void = () => undefined;
    const locked = new Promise<void>((resolve) => {
      holderLocked = resolve;
    });
    const holder = owner!.transaction(async (tx) => {
      await lockFileStorage(tx, scope);
      holderLocked();
      await holderMayEnd;
    });
    await locked;

    const waiter = userDb(scope.userId).transaction(async (tx) => {
      await lockFileStorage(tx, scope);
      return 'locked' as const;
    });
    const outcome = await Promise.race([
      waiter.catch((error: unknown) => error),
      new Promise((resolve) => setTimeout(() => resolve('still waiting'), 12_000)),
    ]);
    releaseHolder();
    await holder;
    await waiter.catch(() => undefined);

    expect(outcome).toMatchObject({ statusCode: 503 });
  }, 30_000);

  it('leaves the lock timeout of the rest of the transaction as it was', async () => {
    const scope = { userId: newUser(), organizationId: null };

    const setting = await userDb(scope.userId).transaction(async (tx) => {
      await tx.query(`set local lock_timeout = '7s'`);
      await lockFileStorage(tx, scope);
      const [row] = await tx.query<{ value: string }>(
        `select current_setting('lock_timeout') as value`,
      );
      return row?.value;
    });

    expect(setting).toBe('7s');
  }, 30_000);
});
