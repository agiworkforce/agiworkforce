import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createDatabaseAdapterFake } from '@/test/database-adapter-fake';

const {
  mockExtract,
  mockSeal,
  mockRecordReferences,
  mockEnqueueJob,
  mockFindDocument,
  mockIndexStates,
} = vi.hoisted(() => ({
  mockExtract: vi.fn(),
  mockSeal: vi.fn(),
  mockRecordReferences: vi.fn(),
  mockEnqueueJob: vi.fn(),
  mockFindDocument: vi.fn(),
  mockIndexStates: vi.fn(),
}));

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/project-knowledge-extraction', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  extractProjectKnowledgeFile: mockExtract,
  ProjectKnowledgeExtractionError: class ProjectKnowledgeExtractionError extends Error {},
}));
vi.mock('@/lib/server/project-knowledge-object-storage', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  deleteProjectKnowledgeObject: vi.fn(),
  sealProjectKnowledgeObject: mockSeal,
  sealedProjectKnowledgeKey: (key: string) => key,
}));
vi.mock('@/lib/server/file-storage', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  resolveFileStorageAllowance: vi.fn(async () => ({ planTier: 'premium' })),
  assertFileStorageAvailable: vi.fn(async () => undefined),
}));
vi.mock('@/lib/server/external-resource-references', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  recordExternalResourceReferences: mockRecordReferences,
}));
vi.mock('@/lib/jobs/job-service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  enqueueJob: mockEnqueueJob,
}));
vi.mock('@/lib/services/retrieval-index-service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  findProjectKnowledgeDocument: mockFindDocument,
  readProjectKnowledgeIndexStates: mockIndexStates,
}));
vi.mock('@/lib/moderation', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  recordModerationEvent: vi.fn(),
}));
const mockWriteAccess = vi.hoisted(() => vi.fn(async (): Promise<string | null> => 'owner'));
vi.mock('@/lib/services/org-sharing-service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  resolveProjectWriteAccess: mockWriteAccess,
}));

import { registerProjectKnowledgeFile } from '@/lib/server/project-knowledge-files';
import { READABLE_PROJECT_SCOPE_SQL } from '@/lib/server/project-read-access';

const PROJECT = '00000000-0000-4000-8000-00000000000a';
const ORG = '11111111-1111-4111-8111-111111111111';
const FILE_ID = 'file-1';
const BODY = {
  fileName: 'spec.pdf',
  mimeType: 'application/pdf',
  byteCount: 1024,
  checksumSha256: 'a'.repeat(64),
  sourceSurface: 'web',
  storageUri: 'knowledge-files/projects/p/spec.pdf',
} as never;
const ORIGIN = { provider: 'google_drive', resourceId: 'drive-1' } as never;

type Call = { sql: string; params: unknown[] };

function harness(options: { insertReturns: boolean }) {
  const calls: Call[] = [];
  const db = createDatabaseAdapterFake({
    query: (async (sql: string, params: unknown[] = []) => {
      const text = String(sql);
      calls.push({ sql: text, params });
      if (text.includes('from user_projects') && text.includes('is_archived'))
        return [{ id: PROJECT, user_id: 'owner-1', is_archived: false }];
      if (text.includes('count(*)')) return [{ count: 0 }];
      if (text.includes('insert into project_knowledge_files')) {
        return options.insertReturns
          ? [{ id: FILE_ID, project_id: PROJECT, file_name: 'spec.pdf' }]
          : [];
      }
      return [];
    }) as never,
    execute: (async (sql: string, params: unknown[] = []) => {
      calls.push({ sql: String(sql), params });
      return 1;
    }) as never,
  });
  return { db, calls };
}

const writes = (calls: Call[]) =>
  calls.filter(({ sql }) => /^\s*(insert into|update)\s+project_knowledge_files/i.test(sql));

describe('registerProjectKnowledgeFile writes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockExtract.mockResolvedValue({
      extractedText: 'text',
      anchors: [{ page: 1 }],
      objectKey: 'knowledge-files/projects/p/spec.pdf',
      etag: '"e"',
      bytes: Buffer.from('x'),
      findings: [],
      contentType: 'application/pdf',
    });
    mockSeal.mockResolvedValue({ key: 'sealed/spec.pdf', targets: { private: 'loc' } });
    mockRecordReferences.mockResolvedValue([{ id: 'ref-1' }]);
    mockFindDocument.mockResolvedValue(null);
    mockIndexStates.mockResolvedValue(new Map());
    mockWriteAccess.mockResolvedValue('owner');
  });

  // WEB-SHARED-PROJECT-EDITOR-SOURCE-WRITES-01: the 0244 trigger files a source's
  // retrieval document under the project owner, so an editor's upload is only
  // dispatched for indexing when it is looked up by that owner, not the uploader.
  it('dispatches indexing for an editor upload under the project owner', async () => {
    mockWriteAccess.mockResolvedValue('editor');
    const { db } = harness({ insertReturns: true });
    await registerProjectKnowledgeFile(
      { db, userId: 'alice', organizationId: ORG, projectId: PROJECT },
      BODY,
    );
    expect(mockFindDocument).toHaveBeenCalledWith(db, { fileId: FILE_ID, ownerUserId: 'owner-1' });
  });

  it('binds the project, the caller and the workspace in the insert and every update', async () => {
    const { db, calls } = harness({ insertReturns: true });
    await registerProjectKnowledgeFile(
      { db, userId: 'alice', organizationId: ORG, projectId: PROJECT },
      BODY,
      ORIGIN,
    );
    const statements = writes(calls);
    expect(statements.map(({ sql }) => sql.trim().split(/\s+/).slice(0, 3).join(' '))).toEqual([
      'insert into project_knowledge_files',
      'update project_knowledge_files f',
      'update project_knowledge_files f',
      'update project_knowledge_files f',
    ]);
    for (const { sql, params } of statements) {
      expect(sql).toContain(READABLE_PROJECT_SCOPE_SQL);
      expect(params.slice(0, 3)).toEqual([PROJECT, 'alice', ORG]);
    }
    for (const { sql } of statements.slice(1)) {
      expect(sql).toContain('f.project_id = p.id');
    }
    const [, supersede, anchors, reference] = statements;
    expect(supersede!.params.slice(3)).toEqual(['spec.pdf', FILE_ID, null]);
    expect(anchors!.sql).toContain('f.added_by_user_id = $2');
    expect(anchors!.params.slice(3)).toEqual([JSON.stringify([{ page: 1 }]), FILE_ID]);
    expect(reference!.sql).toContain('f.added_by_user_id = $2');
    expect(reference!.params.slice(3)).toEqual(['ref-1', FILE_ID]);
  });

  it('stamps the caller, not a client value, as the adder of the new row', async () => {
    const { db, calls } = harness({ insertReturns: true });
    await registerProjectKnowledgeFile(
      { db, userId: 'alice', organizationId: null, projectId: PROJECT },
      BODY,
    );
    const insert = writes(calls)[0]!;
    expect(insert.sql).toContain('$2::text');
    expect(insert.params[1]).toBe('alice');
  });

  it('writes nothing further when the project is not one the caller can reach', async () => {
    const { db, calls } = harness({ insertReturns: false });
    await expect(
      registerProjectKnowledgeFile(
        { db, userId: 'mallory', organizationId: null, projectId: PROJECT },
        BODY,
        ORIGIN,
      ),
    ).rejects.toThrow();
    expect(writes(calls)).toHaveLength(1);
    expect(mockRecordReferences).not.toHaveBeenCalled();
  });
});

describe('registerProjectKnowledgeFile, storage counted under the storage lock', () => {
  const LIMIT = 10_000;

  function lockedHarness(
    usedBytes: number,
    committed: Record<string, unknown> | null = null,
    storageLockError: Error | null = null,
  ) {
    const events: string[] = [];
    const storageLockParams: unknown[][] = [];
    let inTransaction = false;
    const on = () => (inTransaction ? 'tx' : 'db');
    const db = createDatabaseAdapterFake({
      query: (async (sql: string, params: unknown[] = []) => {
        const text = String(sql);
        if (text.includes('from user_projects') && text.includes('is_archived'))
          return [{ id: PROJECT, user_id: 'owner-1', is_archived: false }];
        if (text.includes('count(*)')) return [{ count: 0 }];
        if (/pg_advisory_xact_lock/.test(text)) {
          events.push(`${on()}:storage-lock`);
          storageLockParams.push(params);
          if (storageLockError) throw storageLockError;
          return [{}];
        }
        if (/from public\.media_assets m/.test(text)) {
          events.push(`${on()}:usage`);
          return [{ total: String(usedBytes) }];
        }
        if (/f\.storage_uri = \$5/.test(text)) {
          events.push(`${on()}:committed-lookup`);
          return committed ? [committed] : [];
        }
        if (text.includes('insert into project_knowledge_files')) {
          events.push(`${on()}:insert`);
          return [{ id: FILE_ID, project_id: PROJECT, file_name: 'spec.pdf' }];
        }
        return [];
      }) as never,
      execute: (async (sql: string) => {
        if (/pg_advisory_xact_lock/.test(String(sql))) events.push(`${on()}:file-name-lock`);
        return 1;
      }) as never,
      transaction: (async (run: (tx: unknown) => Promise<unknown>) => {
        events.push('begin');
        inTransaction = true;
        try {
          const result = await run(db);
          events.push('commit');
          return result;
        } catch (error) {
          events.push('rollback');
          throw error;
        } finally {
          inTransaction = false;
        }
      }) as never,
    });
    return { db, events, storageLockParams };
  }

  beforeEach(async () => {
    vi.clearAllMocks();
    mockExtract.mockResolvedValue({
      extractedText: 'text',
      anchors: [],
      objectKey: 'knowledge-files/projects/p/spec.pdf',
      etag: '"e"',
      bytes: Buffer.from('x'),
      findings: [],
      contentType: 'application/pdf',
    });
    mockSeal.mockResolvedValue({ key: 'sealed/spec.pdf', targets: { private: 'loc' } });
    mockFindDocument.mockResolvedValue(null);
    mockIndexStates.mockResolvedValue(new Map());
    mockWriteAccess.mockResolvedValue('owner');
    const { resolveFileStorageAllowance } = await import('@/lib/server/file-storage');
    vi.mocked(resolveFileStorageAllowance).mockResolvedValue({
      planTier: 'premium',
      limitBytes: LIMIT,
    });
  });

  it('takes the file name lock, then the storage lock, then reads usage, then inserts', async () => {
    const { db, events, storageLockParams } = lockedHarness(LIMIT - 1024);

    await registerProjectKnowledgeFile(
      { db, userId: 'alice', organizationId: ORG, projectId: PROJECT },
      BODY,
    );

    expect(events).toEqual([
      'begin',
      'tx:file-name-lock',
      'tx:storage-lock',
      'tx:committed-lookup',
      'tx:usage',
      'tx:insert',
      'commit',
    ]);
    expect(storageLockParams).toEqual([[`agi:file-storage:alice:${ORG}`]]);
  });

  it('refuses with the storage message, not a server error, when the count under the lock is full', async () => {
    const { db, events } = lockedHarness(LIMIT - 1023);
    const { getFileStorageLimitErrorMessage } =
      await import('@/lib/services/free-plan-entitlements');
    const { deleteProjectKnowledgeObject } =
      await import('@/lib/server/project-knowledge-object-storage');

    const uploadKey = `knowledge-files/projects/${PROJECT}/upload-spec.pdf`;
    mockExtract.mockResolvedValueOnce({
      extractedText: 'text',
      anchors: [],
      objectKey: uploadKey,
      etag: '"e"',
      bytes: Buffer.from('x'),
      findings: [],
      contentType: 'application/pdf',
    });

    await expect(
      registerProjectKnowledgeFile(
        { db, userId: 'alice', organizationId: null, projectId: PROJECT },
        BODY,
      ),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: getFileStorageLimitErrorMessage('premium', LIMIT),
    });

    expect(events).toEqual([
      'begin',
      'tx:file-name-lock',
      'tx:storage-lock',
      'tx:committed-lookup',
      'tx:usage',
      'rollback',
    ]);
    expect(mockFindDocument).not.toHaveBeenCalled();
    expect(vi.mocked(deleteProjectKnowledgeObject).mock.calls.map(([key]) => key)).toEqual([
      uploadKey,
    ]);
  });

  it('answers the row a completion of the same upload committed first instead of refusing', async () => {
    const sealedKey = 'sealed/spec.pdf';
    const { db, events } = lockedHarness(LIMIT, {
      id: 'file-first',
      project_id: PROJECT,
      file_name: 'spec.pdf',
      storage_uri: sealedKey,
      added_by_user_id: 'alice',
      checksum_sha256: 'a'.repeat(64),
    });
    const { deleteProjectKnowledgeObject } =
      await import('@/lib/server/project-knowledge-object-storage');
    const uploadKey = `knowledge-files/projects/${PROJECT}/upload-spec.pdf`;
    mockExtract.mockResolvedValueOnce({
      extractedText: 'text',
      anchors: [],
      objectKey: uploadKey,
      etag: '"e"',
      bytes: Buffer.from('x'),
      findings: [],
      contentType: 'application/pdf',
    });

    const result = await registerProjectKnowledgeFile(
      { db, userId: 'alice', organizationId: null, projectId: PROJECT },
      BODY,
    );

    expect(result).toMatchObject({ status: 'created', file: { id: 'file-first' } });
    expect(events).toEqual([
      'begin',
      'tx:file-name-lock',
      'tx:storage-lock',
      'tx:committed-lookup',
      'commit',
    ]);
    expect(mockFindDocument).not.toHaveBeenCalled();
    expect(vi.mocked(deleteProjectKnowledgeObject).mock.calls.map(([key]) => key)).toEqual([
      uploadKey,
    ]);
  });
  it('answers the row a completion of the same upload committed first while room is left', async () => {
    const { db, events } = lockedHarness(0, {
      id: 'file-first',
      project_id: PROJECT,
      file_name: 'spec.pdf',
      storage_uri: 'sealed/spec.pdf',
      added_by_user_id: 'alice',
      checksum_sha256: 'a'.repeat(64),
    });

    const result = await registerProjectKnowledgeFile(
      { db, userId: 'alice', organizationId: null, projectId: PROJECT },
      BODY,
    );

    expect(result).toMatchObject({ status: 'created', file: { id: 'file-first' } });
    expect(events).toEqual([
      'begin',
      'tx:file-name-lock',
      'tx:storage-lock',
      'tx:committed-lookup',
      'commit',
    ]);
    expect(mockFindDocument).not.toHaveBeenCalled();
  });

  it('answers a wait for the storage lock cut off by its timeout as retryable, keeping the upload', async () => {
    const timedOut = Object.assign(new Error('canceling statement due to lock timeout'), {
      code: '55P03',
    });
    const { db, events } = lockedHarness(0, null, timedOut);
    const { deleteProjectKnowledgeObject } =
      await import('@/lib/server/project-knowledge-object-storage');
    const uploadKey = `knowledge-files/projects/${PROJECT}/upload-spec.pdf`;
    mockExtract.mockResolvedValueOnce({
      extractedText: 'text',
      anchors: [],
      objectKey: uploadKey,
      etag: '"e"',
      bytes: Buffer.from('x'),
      findings: [],
      contentType: 'application/pdf',
    });

    await expect(
      registerProjectKnowledgeFile(
        { db, userId: 'alice', organizationId: null, projectId: PROJECT },
        BODY,
      ),
    ).rejects.toMatchObject({ statusCode: 503 });

    expect(events).toEqual(['begin', 'tx:file-name-lock', 'tx:storage-lock', 'rollback']);
    expect(deleteProjectKnowledgeObject).not.toHaveBeenCalled();
  });
});
