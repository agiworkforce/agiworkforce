type OriginalObjectStorageModule = typeof import('@/lib/server/object-storage');
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  verifyCronRequest: vi.fn(),
  query: vi.fn(),
  getKeyValueStore: vi.fn(),
  objectBackupReadiness: vi.fn(),
  isCrossRegionBackup: vi.fn(),
  replicateObject: vi.fn(),
  legacyFallback: vi.fn(),
  resolveObjectBackupTarget: vi.fn(),
  recordBackupReplica: vi.fn(),
  reconcileBackupDeletions: vi.fn(),
  backupReplicaSummary: vi.fn(),
  objectKeyFromStorageUri: vi.fn(),
  error: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/cron-auth', () => ({ verifyCronRequest: mocks.verifyCronRequest }));
vi.mock('@/lib/server/neon-db', () => ({ getNeonDb: () => ({ query: mocks.query }) }));
vi.mock('@/lib/server/key-value', () => ({ getKeyValueStore: mocks.getKeyValueStore }));
vi.mock('@/lib/server/object-backup', () => ({
  objectBackupReadiness: mocks.objectBackupReadiness,
  isCrossRegionBackup: mocks.isCrossRegionBackup,
  replicateObject: mocks.replicateObject,
  replicateObjectWithLegacyFallback: (key: string) => {
    mocks.legacyFallback(key);
    return mocks.replicateObject(key);
  },
  resolveObjectBackupTarget: mocks.resolveObjectBackupTarget,
  recordBackupReplica: mocks.recordBackupReplica,
  reconcileBackupDeletions: mocks.reconcileBackupDeletions,
  backupReplicaSummary: mocks.backupReplicaSummary,
}));
vi.mock('@/lib/server/object-storage', async (importOriginal) => ({
  ...(await importOriginal<OriginalObjectStorageModule>()),
  objectKeyFromStorageUri: mocks.objectKeyFromStorageUri,
}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: mocks.error, debug: vi.fn() },
}));

import { NextRequest } from 'next/server';

import { GET } from './route';

const ROUTE = '/api/cron/replicate-object-backups';

function request(): NextRequest {
  return new NextRequest(`https://agiworkforce.com${ROUTE}`);
}

const NIL_UUID = '00000000-0000-0000-0000-000000000000';

const ASSETS = [
  {
    object_reference: 'private-media/image/a/1.png',
    row_id: '11111111-1111-4111-8111-111111111111',
    cursor_at: '2026-09-16T10:00:00.000000Z',
  },
  {
    object_reference: 'private-media/image/a/2.png',
    row_id: '22222222-2222-4222-8222-222222222222',
    cursor_at: '2026-09-16T11:00:00.000000Z',
  },
];

const KNOWLEDGE = [
  {
    object_reference: 'project-knowledge/p1/brief.pdf',
    row_id: '33333333-3333-4333-8333-333333333333',
    cursor_at: '2026-09-16T12:00:00.000000Z',
  },
];

const TARGET = { store: {}, bucket: 'agi-backup', region: 'us-west-1', endpoint: 'https://backup' };

function rowsFor(sql: string) {
  return sql.includes('project_knowledge_files') ? KNOWLEDGE : ASSETS;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.verifyCronRequest.mockReturnValue(true);
  mocks.objectBackupReadiness.mockReturnValue({
    configured: true,
    missing: [],
    crossRegion: true,
    independentCredential: true,
  });
  mocks.isCrossRegionBackup.mockReturnValue(true);
  mocks.query.mockImplementation(async (sql: string) => rowsFor(sql));
  mocks.objectKeyFromStorageUri.mockImplementation((value: string) => value);
  mocks.replicateObject.mockResolvedValue({ outcome: 'replicated', bytes: 1_024 });
  mocks.resolveObjectBackupTarget.mockReturnValue(TARGET);
  mocks.recordBackupReplica.mockResolvedValue(undefined);
  mocks.reconcileBackupDeletions.mockResolvedValue({
    checked: 0,
    deleted: 0,
    retained: 0,
    missingPrimary: 0,
    failed: 0,
  });
  mocks.backupReplicaSummary.mockResolvedValue({
    tracked: 2,
    newestReplicatedAt: '2026-09-16T11:00:00.000Z',
    oldestVerifiedAt: '2026-09-16T10:00:00.000Z',
  });
  mocks.getKeyValueStore.mockReturnValue(null);
});

describe(`GET ${ROUTE}`, () => {
  it('admits only the scheduler credential', async () => {
    mocks.verifyCronRequest.mockReturnValue(false);

    const response = await GET(request());

    expect(response.status).toBe(401);
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('fails the run and names the unset variables when no backup is configured', async () => {
    mocks.objectBackupReadiness.mockReturnValue({
      configured: false,
      missing: ['AGI_STORAGE_BACKUP_ENDPOINT', 'AGI_STORAGE_BACKUP_BUCKET'],
      crossRegion: false,
    });

    const response = await GET(request());

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      replicated: 0,
      reason: 'unconfigured',
      missing: ['AGI_STORAGE_BACKUP_ENDPOINT', 'AGI_STORAGE_BACKUP_BUCKET'],
    });
    expect(mocks.error).toHaveBeenCalled();
    expect(mocks.replicateObject).not.toHaveBeenCalled();
  });

  it('fails the run when a file the product still lists is gone from the main store', async () => {
    mocks.reconcileBackupDeletions.mockResolvedValue({
      checked: 5,
      deleted: 0,
      retained: 4,
      missingPrimary: 1,
      failed: 0,
    });

    const response = await GET(request());

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({ missingPrimary: 1 });
  });

  it('says so, and still copies, when the backup shares the primary storage key', async () => {
    mocks.objectBackupReadiness.mockReturnValue({
      configured: true,
      missing: [],
      crossRegion: true,
      independentCredential: false,
    });

    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.independentCredential).toBe(false);
    expect(body.replicated).toBe(3);
    expect(mocks.error).toHaveBeenCalledWith(expect.stringContaining('primary storage credential'));
  });

  it('replicates each stored object and reports whether the copy leaves the region', async () => {
    const response = await GET(request());

    expect(mocks.replicateObject).toHaveBeenCalledTimes(3);
    expect(mocks.replicateObject).toHaveBeenCalledWith(ASSETS[0]?.object_reference);
    await expect(response.json()).resolves.toMatchObject({
      scanned: 3,
      replicated: 3,
      crossRegion: true,
      cursors: {
        media: `2026-09-16T11:00:00.000000Z|${ASSETS[1]?.row_id}`,
        'project-knowledge': `2026-09-16T12:00:00.000000Z|${KNOWLEDGE[0]?.row_id}`,
      },
    });
  });

  it('backs up project knowledge files, not only media assets', async () => {
    await GET(request());

    const scanned = mocks.query.mock.calls.map(([sql]) => sql as string);
    expect(scanned.some((sql) => sql.includes('public.media_assets'))).toBe(true);
    expect(scanned.some((sql) => sql.includes('public.project_knowledge_files'))).toBe(true);
    expect(mocks.replicateObject).toHaveBeenCalledWith(KNOWLEDGE[0]?.object_reference);
  });

  it('skips a stored reference that resolves to no object key and counts it', async () => {
    mocks.objectKeyFromStorageUri.mockReturnValue(null);

    const response = await GET(request());

    expect(mocks.replicateObject).toHaveBeenCalledTimes(2);
    await expect(response.json()).resolves.toMatchObject({ scanned: 3, unreadable: 1 });
  });

  it('records every key it copied so a later deletion can reach the backup', async () => {
    await GET(request());

    expect(mocks.recordBackupReplica).toHaveBeenCalledTimes(3);
    expect(mocks.recordBackupReplica).toHaveBeenCalledWith(
      ASSETS[0]?.object_reference,
      1_024,
      TARGET.bucket,
    );
  });

  it('does not record a key it failed to copy', async () => {
    mocks.replicateObject
      .mockResolvedValueOnce({ outcome: 'missing-source', bytes: 0 })
      .mockResolvedValueOnce({ outcome: 'too-large', bytes: 0 })
      .mockResolvedValueOnce({ outcome: 'missing-source', bytes: 0 });

    await GET(request());

    expect(mocks.recordBackupReplica).not.toHaveBeenCalled();
  });

  it('propagates deletions the primary already made and reports the backlog it tracks', async () => {
    mocks.reconcileBackupDeletions.mockResolvedValue({
      checked: 5,
      deleted: 2,
      retained: 3,
      missingPrimary: 0,
      failed: 0,
    });

    const response = await GET(request());

    expect(mocks.reconcileBackupDeletions).toHaveBeenCalledWith(
      expect.any(Number),
      expect.objectContaining({ target: TARGET }),
    );
    await expect(response.json()).resolves.toMatchObject({
      reconciled: 5,
      backupDeletesPropagated: 2,
      tracked: 2,
      newestReplicatedAt: '2026-09-16T11:00:00.000Z',
      oldestVerifiedAt: '2026-09-16T10:00:00.000Z',
    });
  });

  it('reports a key whose backup deletion could not be reconciled instead of passing silently', async () => {
    mocks.reconcileBackupDeletions.mockResolvedValue({
      checked: 5,
      deleted: 2,
      retained: 2,
      missingPrimary: 0,
      failed: 1,
    });

    const response = await GET(request());

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({
      reconciled: 5,
      backupDeletesPropagated: 2,
      reconcileFailed: 1,
    });
  });

  it('counts an object already in the backup separately from one it had to copy', async () => {
    mocks.replicateObject
      .mockResolvedValueOnce({ outcome: 'already-present', bytes: 10 })
      .mockResolvedValueOnce({ outcome: 'too-large', bytes: 0 })
      .mockResolvedValueOnce({ outcome: 'already-present', bytes: 10 });

    const response = await GET(request());

    await expect(response.json()).resolves.toMatchObject({
      replicated: 0,
      alreadyPresent: 2,
      tooLarge: 1,
    });
  });

  it('keeps a cursor per source so one scan cannot skip the other', async () => {
    const store = {
      get: vi.fn(async () => '2026-09-16T09:00:00.000Z'),
      set: vi.fn(async () => true),
    };
    mocks.getKeyValueStore.mockReturnValue(store);

    await GET(request());

    expect(mocks.query).toHaveBeenCalledWith(expect.any(String), [
      '2026-09-16T09:00:00.000Z',
      NIL_UUID,
    ]);
    expect(store.set).toHaveBeenCalledWith(
      'agi-object-backup:cursor',
      `2026-09-16T11:00:00.000000Z|${ASSETS[1]?.row_id}`,
      expect.objectContaining({ ttlSeconds: expect.any(Number) }),
    );
    expect(store.set).toHaveBeenCalledWith(
      'agi-object-backup:knowledge-cursor',
      `2026-09-16T12:00:00.000000Z|${KNOWLEDGE[0]?.row_id}`,
      expect.objectContaining({ ttlSeconds: expect.any(Number) }),
    );
  });

  it('resumes after the last row it replicated, so rows sharing its timestamp are not skipped', async () => {
    const store = {
      get: vi.fn(async () => `2026-09-16T09:00:00.000000Z|${ASSETS[0]?.row_id}`),
      set: vi.fn(async () => true),
    };
    mocks.getKeyValueStore.mockReturnValue(store);

    await GET(request());

    expect(mocks.query).toHaveBeenCalledWith(expect.stringContaining('(created_at, id) >'), [
      '2026-09-16T09:00:00.000000Z',
      ASSETS[0]?.row_id,
    ]);
  });

  it('does not scan from the fallback window when a saved cursor cannot be read', async () => {
    const store = {
      get: vi.fn(async () => {
        throw new Error('kv unavailable');
      }),
      set: vi.fn(async () => true),
    };
    mocks.getKeyValueStore.mockReturnValue(store);

    const response = await GET(request());

    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.replicateObject).not.toHaveBeenCalled();
    expect(store.set).not.toHaveBeenCalled();
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({ cursorUnreadable: 2, scanned: 0 });
  });

  it('starts from the fallback window only when there is no saved cursor', async () => {
    const store = { get: vi.fn(async () => null), set: vi.fn(async () => true) };
    mocks.getKeyValueStore.mockReturnValue(store);

    const response = await GET(request());

    expect(response.status).toBe(200);
    expect(mocks.query).toHaveBeenCalledTimes(2);
  });

  it('lets only the knowledge source fall back to the legacy public bucket', async () => {
    await GET(request());

    expect(mocks.legacyFallback).toHaveBeenCalledTimes(1);
    expect(mocks.legacyFallback).toHaveBeenCalledWith(KNOWLEDGE[0]?.object_reference);
  });

  it('reports failed as zero when no object throws', async () => {
    const response = await GET(request());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ failed: 0 });
  });

  describe('object failures', () => {
    const THREE_ASSETS = [
      ...ASSETS,
      {
        object_reference: 'private-media/image/a/3.png',
        row_id: '44444444-4444-4444-8444-444444444444',
        cursor_at: '2026-09-16T11:30:00.000000Z',
      },
    ];

    function keyValue(initial: Record<string, string> = {}) {
      const values = new Map(Object.entries(initial));
      return {
        values,
        get: vi.fn(async (key: string) => values.get(key) ?? null),
        set: vi.fn(async (key: string, value: string) => {
          values.set(key, value);
          return true;
        }),
      };
    }

    function afterCursor(rows: typeof THREE_ASSETS, params: unknown[]) {
      const [at, id] = params as [string, string];
      const index = rows.findIndex((row) => row.cursor_at === at && row.row_id === id);
      return index === -1 ? rows : rows.slice(index + 1);
    }

    it('a throwing object is counted, the cursor stops before it, the next run retries it, and the knowledge source still runs', async () => {
      const store = keyValue();
      mocks.getKeyValueStore.mockReturnValue(store);
      mocks.query.mockImplementation(async (sql: string, params: unknown[]) =>
        afterCursor(sql.includes('project_knowledge_files') ? KNOWLEDGE : THREE_ASSETS, params),
      );
      mocks.replicateObject.mockImplementation(async (key: string) => {
        if (key === THREE_ASSETS[1]?.object_reference) throw new Error('storage timeout');
        return { outcome: 'replicated', bytes: 1_024 };
      });

      const first = await GET(request());
      const firstBody = await first.json();

      expect(first.status).toBe(500);
      expect(firstBody.failed).toBe(1);
      expect(mocks.error).toHaveBeenCalledWith(
        expect.objectContaining({ objectKey: THREE_ASSETS[1]?.object_reference }),
        expect.any(String),
      );
      const firstCursor = `${THREE_ASSETS[0]?.cursor_at}|${THREE_ASSETS[0]?.row_id}`;
      expect(store.values.get('agi-object-backup:cursor')).toBe(firstCursor);
      expect(firstBody.cursors.media).toBe(firstCursor);
      expect(mocks.replicateObject).not.toHaveBeenCalledWith(THREE_ASSETS[2]?.object_reference);
      expect(mocks.replicateObject).toHaveBeenCalledWith(KNOWLEDGE[0]?.object_reference);
      expect(store.values.get('agi-object-backup:knowledge-cursor')).toBe(
        `${KNOWLEDGE[0]?.cursor_at}|${KNOWLEDGE[0]?.row_id}`,
      );

      mocks.replicateObject.mockClear();
      mocks.replicateObject.mockResolvedValue({ outcome: 'replicated', bytes: 1_024 });

      const second = await GET(request());

      expect(second.status).toBe(200);
      expect(mocks.query).toHaveBeenLastCalledWith(
        expect.stringContaining('project_knowledge_files'),
        expect.any(Array),
      );
      expect(mocks.replicateObject.mock.calls.map(([key]) => key)).toEqual([
        THREE_ASSETS[1]?.object_reference,
        THREE_ASSETS[2]?.object_reference,
      ]);
      expect(store.values.get('agi-object-backup:cursor')).toBe(
        `${THREE_ASSETS[2]?.cursor_at}|${THREE_ASSETS[2]?.row_id}`,
      );
    });

    it('a throw on the first row leaves the stored cursor unchanged', async () => {
      const stored = `2026-09-16T09:00:00.000000Z|${NIL_UUID}`;
      const store = keyValue({ 'agi-object-backup:cursor': stored });
      mocks.getKeyValueStore.mockReturnValue(store);
      mocks.replicateObject.mockImplementation(async (key: string) => {
        if (key === ASSETS[0]?.object_reference) throw new Error('storage timeout');
        return { outcome: 'replicated', bytes: 1_024 };
      });

      const response = await GET(request());
      const body = await response.json();

      expect(response.status).toBe(500);
      expect(body.failed).toBe(1);
      expect(body.cursors.media).toBe(stored);
      expect(store.set).not.toHaveBeenCalledWith(
        'agi-object-backup:cursor',
        expect.anything(),
        expect.anything(),
      );
      expect(mocks.replicateObject).not.toHaveBeenCalledWith(ASSETS[1]?.object_reference);
      expect(mocks.replicateObject).toHaveBeenCalledWith(KNOWLEDGE[0]?.object_reference);
    });

    it('a failing replica record stops the source before that row', async () => {
      const store = keyValue();
      mocks.getKeyValueStore.mockReturnValue(store);
      mocks.recordBackupReplica.mockImplementation(async (key: string) => {
        if (key === ASSETS[1]?.object_reference) throw new Error('database unavailable');
      });

      const response = await GET(request());
      const body = await response.json();

      expect(response.status).toBe(500);
      expect(body.failed).toBe(1);
      expect(store.values.get('agi-object-backup:cursor')).toBe(
        `${ASSETS[0]?.cursor_at}|${ASSETS[0]?.row_id}`,
      );
    });

    it('an unreadable row completes and moves the cursor past it', async () => {
      const store = keyValue();
      mocks.getKeyValueStore.mockReturnValue(store);
      mocks.query.mockImplementation(async (sql: string) =>
        sql.includes('project_knowledge_files')
          ? []
          : ASSETS.map((row) => ({ ...row, object_reference: null })),
      );
      mocks.replicateObject.mockRejectedValue(new Error('storage timeout'));

      const response = await GET(request());
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body).toMatchObject({ unreadable: 2, failed: 0 });
      expect(mocks.replicateObject).not.toHaveBeenCalled();
      expect(store.values.get('agi-object-backup:cursor')).toBe(
        `${ASSETS[1]?.cursor_at}|${ASSETS[1]?.row_id}`,
      );
    });
  });

  it('answers 500 without leaking the failure to the scheduler body', async () => {
    mocks.query.mockRejectedValue(new Error('connection terminated'));

    const response = await GET(request());

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: 'Internal server error' });
    expect(mocks.error).toHaveBeenCalled();
  });
});
