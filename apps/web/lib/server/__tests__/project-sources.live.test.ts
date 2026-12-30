// @vitest-environment node
import { createHash, randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { MAX_PROJECT_KNOWLEDGE_FILES } from '@agiworkforce/types';
import { afterAll, describe, expect, it, vi } from 'vitest';

type LoggerModule = typeof import('@/lib/logger');
type ObjectStorageModule = typeof import('@/lib/server/object-storage');
type AllowanceModule = typeof import('@/lib/server/attachment-allowance');
type DriveFilesModule = typeof import('@/lib/connectors/google-drive-files');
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

const doubles = vi.hoisted(() => ({
  objects: new Map<string, Buffer>(),
  drive: { fileName: '', text: '', version: '' },
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/server/object-storage', async (importOriginal) => ({
  ...(await importOriginal<ObjectStorageModule>()),
  putPrivateObject: vi.fn(async ({ key, data }: { key: string; data: Uint8Array }) => {
    doubles.objects.set(key, Buffer.from(data));
    return { key };
  }),
}));
vi.mock('@/lib/server/attachment-allowance', async (importOriginal) => ({
  ...(await importOriginal<AllowanceModule>()),
  admitAttachmentUpload: vi.fn(async () => undefined),
}));
vi.mock('@/lib/connectors/google-drive-files', async (importOriginal) => ({
  ...(await importOriginal<DriveFilesModule>()),
  downloadGoogleDriveFile: vi.fn(async () => ({
    fileName: doubles.drive.fileName,
    mimeType: 'text/plain',
    data: Buffer.from(doubles.drive.text),
    version: doubles.drive.version,
    webViewLink: null,
  })),
}));
vi.mock('@/lib/server/project-knowledge-extraction', async (importOriginal) => ({
  ...(await importOriginal<KnowledgeExtractionModule>()),
  extractProjectKnowledgeFile: vi.fn(async (input: { storageUri: string }) => ({
    extractedText: doubles.objects.get(input.storageUri)?.toString() ?? '',
    anchors: [],
    findings: [],
    objectKey: input.storageUri,
    etag: 'etag-1',
    bytes: doubles.objects.get(input.storageUri) ?? Buffer.alloc(0),
    contentType: 'text/plain',
  })),
}));
vi.mock('@/lib/server/project-knowledge-object-storage', async (importOriginal) => {
  const actual = await importOriginal<KnowledgeObjectStorageModule>();
  return {
    ...actual,
    sealProjectKnowledgeObject: vi.fn(async (input: { key: string; bytes: Buffer }) => {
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

const { findReadableProjectKnowledgeFile, registerProjectKnowledgeFile } =
  await import('@/lib/server/project-knowledge-files');
const { importDriveFileIntoProject, readDriveSource } =
  await import('@/lib/server/project-drive-import');
const { retireProjectKnowledgeFile } = await import('@/lib/server/project-deletion');

const owner = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;
const rlsPool = live
  ? new PostgresDatabaseAdapter({
      connectionString: liveDatabaseUrl,
      unsafeAllowUnverifiedJwtSubject: true,
    })
  : null;

const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const seeded: { userId: string; projectId: string }[] = [];

interface Scope {
  db: DatabaseAdapter;
  userId: string;
  organizationId: null;
  projectId: string;
}

async function newProject(): Promise<Scope> {
  const userId = `qa-sources-${randomUUID()}`;
  const projectId = randomUUID();
  seeded.push({ userId, projectId });
  await owner!.query(`insert into public.profiles (id) values ($1)`, [userId]);
  await owner!.query(
    `insert into public.user_projects (id, user_id, name) values ($1::uuid, $2, 'Sources')`,
    [projectId, userId],
  );
  const db = rlsPool!.withUser(`${b64({ alg: 'none' })}.${b64({ sub: userId })}.x`).withOrg(null);
  return { db, userId, organizationId: null, projectId };
}

afterAll(async () => {
  for (const { projectId } of seeded) {
    await owner?.query(`delete from public.user_projects where id = $1::uuid`, [projectId]);
  }
  for (const { userId } of seeded) {
    for (const table of [
      'project_knowledge_objects',
      'external_resource_references',
      'retrieval_documents',
    ]) {
      await owner?.query(`delete from public.${table} where user_id = $1`, [userId]);
    }
    await owner?.query(`delete from public.profiles where id = $1`, [userId]);
  }
  await rlsPool?.dispose();
  await owner?.dispose();
});

let uploads = 0;
async function register(
  scope: Scope,
  fileName: string,
  text: string,
  replaces: { replacesFileId?: string | null } = {},
) {
  uploads += 1;
  const storageUri = `knowledge-files/projects/${scope.projectId}/17000000${uploads}-file.txt`;
  const bytes = Buffer.from(text);
  doubles.objects.set(storageUri, bytes);
  return registerProjectKnowledgeFile(scope, {
    fileName,
    mimeType: 'text/plain',
    byteCount: bytes.byteLength,
    checksumSha256: createHash('sha256').update(bytes).digest('hex'),
    sourceSurface: 'web',
    storageUri,
    ...replaces,
  });
}

async function fromDrive(
  scope: Scope,
  driveId: string,
  file: { fileName: string; text: string; version: string },
  options: { replacesFileId?: string } = {},
) {
  Object.assign(doubles.drive, file);
  const outcome = await importDriveFileIntoProject(
    scope,
    { accessToken: 't', accountKey: 'a' },
    { maxBytes: 1_000_000, tooLargeMessage: undefined },
    driveId,
    options,
  );
  if (outcome.status !== 'added') throw new Error('The file was not added');
  return outcome.registration.file;
}

async function current(scope: Scope): Promise<[string, string][]> {
  const rows = await owner!.query<{ file_name: string; extracted_text: string }>(
    `select file_name, extracted_text from public.project_knowledge_files
      where project_id = $1::uuid and deleted_at is null and superseded_at is null
      order by added_at, file_name`,
    [scope.projectId],
  );
  return rows.map((row) => [row.file_name, row.extracted_text]);
}

// llm-guardrail-allow: needs AGI_TEST_LIVE_FILE_STORAGE_LOCK=1 and a loopback AGI_LIVE_DATABASE_URL with the migrated schema.
describe.skipIf(!live)('project sources, as app_rls', () => {
  it('says when an upload replaced the source of the same name', async () => {
    const scope = await newProject();
    expect((await register(scope, 'report.txt', 'first')).notice).toBeUndefined();
    const second = await register(scope, 'report.txt', 'second');
    expect(second.notice).toBe('This replaced the earlier report.txt in this project.');
    expect(await current(scope)).toEqual([['report.txt', 'second']]);
  });

  it('refuses a save based on a version that is no longer current', async () => {
    const scope = await newProject();
    const loaded = await register(scope, 'Notes.md', 'v1', { replacesFileId: null });
    const newer = await register(scope, 'Notes.md', 'v2', { replacesFileId: loaded.file.id });

    await expect(
      register(scope, 'Notes.md', 'v1 and a line', { replacesFileId: loaded.file.id }),
    ).rejects.toMatchObject({ statusCode: 409 });
    await expect(
      register(scope, 'Notes.md', 'written from nothing', { replacesFileId: null }),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(await current(scope)).toEqual([['Notes.md', 'v2']]);

    await register(scope, 'Notes.md', 'v3', { replacesFileId: newer.file.id });
    expect(await current(scope)).toEqual([['Notes.md', 'v3']]);
  });

  it('replaces a Google Drive source that was renamed there, even in a full project', async () => {
    const scope = await newProject();
    for (let index = 1; index < MAX_PROJECT_KNOWLEDGE_FILES; index += 1) {
      await owner!.query(
        `insert into public.project_knowledge_files (project_id, file_name) values ($1::uuid, $2)`,
        [scope.projectId, `filler-${index}.txt`],
      );
    }
    const plan = await fromDrive(scope, 'drive-1', {
      fileName: 'Plan',
      text: 'Launch is 1 March',
      version: '1',
    });
    const renamed = await fromDrive(
      scope,
      'drive-1',
      { fileName: 'Plan FINAL', text: 'Launch is 9 June', version: '2' },
      { replacesFileId: plan.id },
    );
    expect((await current(scope)).filter(([name]) => name.startsWith('Plan'))).toEqual([
      ['Plan FINAL', 'Launch is 9 June'],
    ]);
    const [row] = await owner!.query<{ supersedes_id: string }>(
      `select supersedes_id from public.project_knowledge_files where id = $1::uuid`,
      [renamed.id],
    );
    expect(row?.supersedes_id).toBe(plan.id);
  });

  it('keeps two Google Drive files that share a title, and updates one imported again', async () => {
    const scope = await newProject();
    const title = 'Untitled document';
    await register(scope, title, 'uploaded by hand');
    await fromDrive(scope, 'drive-1', { fileName: title, text: 'one', version: '1' });
    await fromDrive(scope, 'drive-2', { fileName: title, text: 'two', version: '1' });
    await fromDrive(scope, 'drive-1', { fileName: title, text: 'one, edited', version: '2' });
    expect(Object.fromEntries(await current(scope))).toEqual({
      'Untitled document': 'uploaded by hand',
      'Untitled document (2)': 'one, edited',
      'Untitled document (3)': 'two',
    });
  });

  it('deletes the earlier versions of a source with the source', async () => {
    const scope = await newProject();
    const other = await register(scope, 'keep.txt', 'kept');
    const first = await register(scope, 'salaries.txt', 'first');
    const plan = await fromDrive(scope, 'drive-1', {
      fileName: 'renamed.txt',
      text: 'second',
      version: '1',
    });
    const second = await register(scope, 'salaries.txt', 'third');
    await owner!.query(
      `update public.project_knowledge_files set superseded_at = now() where id = $1::uuid`,
      [plan.id],
    );
    await owner!.query(
      `update public.project_knowledge_files set supersedes_id = $2::uuid where id = $1::uuid`,
      [second.file.id, plan.id],
    );
    const readable = (fileId: string) =>
      findReadableProjectKnowledgeFile(scope.db, scope, scope.projectId, fileId);
    const removed = await scope.db.transaction((tx) =>
      retireProjectKnowledgeFile(tx, { ...scope, fileId: second.file.id, access: 'owner' }),
    );

    expect(removed).toBe(true);
    const kept = await owner!.query<{ id: string }>(
      `select id from public.project_knowledge_files
        where project_id = $1::uuid and deleted_at is null`,
      [scope.projectId],
    );
    expect(kept.map((row) => row.id)).toEqual([other.file.id]);
    expect(await readable(first.file.id)).toBeNull();
  });

  it('refreshes a Google Drive source although another project already read the newer version', async () => {
    const first = await newProject();
    const second = { ...first, projectId: randomUUID() };
    seeded.push({ userId: first.userId, projectId: second.projectId });
    await owner!.query(
      `insert into public.user_projects (id, user_id, name) values ($1::uuid, $2, 'Second')`,
      [second.projectId, first.userId],
    );
    const old = { fileName: 'Plan', text: 'old', version: '1' };
    const stale = await fromDrive(first, 'drive-1', old);
    await fromDrive(second, 'drive-1', { ...old, text: 'new', version: '2' });

    expect(await readDriveSource(first, stale.id)).toMatchObject({
      external_id: 'drive-1',
      version: null,
    });
    const refreshed = await fromDrive(
      first,
      'drive-1',
      { ...old, text: 'new', version: '2' },
      { replacesFileId: stale.id },
    );
    expect(await readDriveSource(first, refreshed.id)).toMatchObject({ version: '2' });
  });
});
