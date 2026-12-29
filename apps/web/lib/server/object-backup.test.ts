import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  execute: vi.fn(),
  query: vi.fn(),
  getObjectStore: vi.fn(),
  objectStorageConfig: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => ({ execute: mocks.execute, query: mocks.query }),
}));
vi.mock('./object-storage-runtime', () => ({
  getObjectStore: mocks.getObjectStore,
  objectStorageConfig: mocks.objectStorageConfig,
}));

import { OBJECT_STORAGE_ACCESS_KEY_ID_ENV } from '@agiworkforce/object-storage';

import { logger } from '@/lib/logger';

import {
  BACKUP_ACCESS_KEY_ID_ENV,
  BACKUP_BUCKET_ENV,
  BACKUP_ENDPOINT_ENV,
  BACKUP_SECRET_ACCESS_KEY_ENV,
  backupSharesPrimaryCredential,
  deleteBackupObject,
  missingBackupEnv,
  objectBackupReadiness,
  reconcileBackupDeletions,
  replicateObjectWithLegacyFallback,
  requeueReplicasAfterRestore,
  recordBackupReplica,
} from './object-backup';

function backupStore() {
  return {
    head: vi.fn(),
    delete: vi.fn(async () => undefined),
    put: vi.fn(async () => undefined),
    get: vi.fn(),
    getStream: vi.fn(),
    copyIfMatch: vi.fn(),
    presignPut: vi.fn(),
    presignGet: vi.fn(),
  };
}

function target(store: ReturnType<typeof backupStore>) {
  return { store, bucket: 'agi-backup', region: 'us-west-1', endpoint: 'https://backup' };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.objectStorageConfig.mockReturnValue({
    privateBucket: 'agi-primary',
    endpoint: 'https://primary',
    region: 'us-east-1',
  });
  mocks.execute.mockResolvedValue(undefined);
  mocks.query.mockResolvedValue([]);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('objectBackupReadiness', () => {
  it('names every unset variable rather than reporting a single boolean', () => {
    const readiness = objectBackupReadiness({});

    expect(readiness.configured).toBe(false);
    expect(readiness.missing).toEqual([
      BACKUP_ENDPOINT_ENV,
      BACKUP_BUCKET_ENV,
      BACKUP_ACCESS_KEY_ID_ENV,
      BACKUP_SECRET_ACCESS_KEY_ENV,
    ]);
  });

  it('calls a backup written under the primary storage key dependent on that key', () => {
    // Readiness resolves the backup target, which only a production deployment may reach.
    vi.stubEnv('AGI_DEPLOY_ENV', 'production');
    const shared = {
      [BACKUP_ENDPOINT_ENV]: 'https://backup',
      [BACKUP_BUCKET_ENV]: 'agi-backup',
      [BACKUP_ACCESS_KEY_ID_ENV]: 'key-one',
      [BACKUP_SECRET_ACCESS_KEY_ENV]: 'backup-secret',
      [OBJECT_STORAGE_ACCESS_KEY_ID_ENV]: 'key-one',
    };

    expect(backupSharesPrimaryCredential(shared)).toBe(true);
    expect(objectBackupReadiness(shared).independentCredential).toBe(false);
    expect(
      objectBackupReadiness({ ...shared, [OBJECT_STORAGE_ACCESS_KEY_ID_ENV]: 'key-two' })
        .independentCredential,
    ).toBe(true);
  });

  it('does not call an unconfigured backup independent', () => {
    expect(objectBackupReadiness({}).independentCredential).toBe(false);
  });

  it('reports only what is still missing when the backup is half configured', () => {
    expect(
      missingBackupEnv({
        [BACKUP_ENDPOINT_ENV]: 'https://backup',
        [BACKUP_BUCKET_ENV]: 'agi-backup',
      }),
    ).toEqual([BACKUP_ACCESS_KEY_ID_ENV, BACKUP_SECRET_ACCESS_KEY_ENV]);
  });
});

describe('deleteBackupObject', () => {
  it('says unconfigured rather than claiming a delete no bucket received', async () => {
    await expect(deleteBackupObject('k', { target: null })).resolves.toBe('unconfigured');
  });

  it('removes the copy when the backup bucket holds it', async () => {
    const store = backupStore();
    store.head.mockResolvedValue({ contentLength: 10 });

    await expect(deleteBackupObject('k', { target: target(store) })).resolves.toBe('deleted');
    expect(store.delete).toHaveBeenCalledWith('agi-backup', 'k');
  });

  it('does not call delete for a key the backup never held', async () => {
    const store = backupStore();
    store.head.mockResolvedValue(null);

    await expect(deleteBackupObject('k', { target: target(store) })).resolves.toBe('absent');
    expect(store.delete).not.toHaveBeenCalled();
  });
});

describe('recordBackupReplica', () => {
  it('upserts on the object key so a re-copy moves the recovery point', async () => {
    await recordBackupReplica('private-media/a.png', 2_048, 'agi-backup');

    const [sql, params] = mocks.execute.mock.calls[0] ?? [];
    expect(sql).toContain('insert into public.object_backup_replicas');
    expect(sql).toContain('on conflict (object_key) do update');
    expect(params).toEqual(['private-media/a.png', 'agi-backup', 2_048]);
  });
});

describe('replicateObjectWithLegacyFallback', () => {
  function sourceHolding(bucket: string | null) {
    return {
      head: vi.fn(async (name: string) => (name === bucket ? { contentLength: 3 } : null)),
      get: vi.fn(async () => ({ data: new Uint8Array([1, 2, 3]), contentType: 'text/plain' })),
    };
  }

  it('copies from the private bucket and never looks at the public one when it holds the object', async () => {
    mocks.objectStorageConfig.mockReturnValue({
      privateBucket: 'agi-primary',
      publicBucket: 'agi-public',
    });
    const store = backupStore();
    store.head.mockResolvedValue(null);
    const source = sourceHolding('agi-primary');

    const result = await replicateObjectWithLegacyFallback('a.png', {
      source: source as never,
      target: target(store),
    });

    expect(result).toEqual({ outcome: 'replicated', bytes: 3 });
    expect(source.head).toHaveBeenCalledTimes(1);
    expect(source.head).toHaveBeenCalledWith('agi-primary', 'a.png');
  });

  it('copies an object only the legacy public bucket holds', async () => {
    mocks.objectStorageConfig.mockReturnValue({
      privateBucket: 'agi-primary',
      publicBucket: 'agi-public',
    });
    const store = backupStore();
    store.head.mockResolvedValue(null);
    const source = sourceHolding('agi-public');

    const result = await replicateObjectWithLegacyFallback('legacy.pdf', {
      source: source as never,
      target: target(store),
    });

    expect(result).toEqual({ outcome: 'replicated', bytes: 3 });
    expect(source.get).toHaveBeenCalledWith('agi-public', 'legacy.pdf');
    expect(store.put).toHaveBeenCalledWith(expect.objectContaining({ key: 'legacy.pdf' }));
  });

  it('reports a missing source when no public bucket is configured', async () => {
    const store = backupStore();
    const source = sourceHolding(null);

    const result = await replicateObjectWithLegacyFallback('gone.pdf', {
      source: source as never,
      target: target(store),
    });

    expect(result).toEqual({ outcome: 'missing-source', bytes: 0 });
    expect(store.put).not.toHaveBeenCalled();
  });
});

/** Answers the sweep's three statements: the keys it tracks, the files still listed, the forgetting. */
function trackedKeys(keys: string[], listed: string[] = []) {
  mocks.query.mockImplementation(async (sql: string) => {
    if (sql.includes('media_assets')) return listed.map((object_key) => ({ object_key }));
    if (sql.startsWith('delete from')) return [];
    return keys.map((object_key) => ({ object_key }));
  });
}

function forgottenKeys(): unknown {
  return mocks.query.mock.calls.find(([sql]) => String(sql).startsWith('delete from'))?.[1]?.[0];
}

describe('reconcileBackupDeletions', () => {
  it('deletes the backup copy of a key the primary no longer holds', async () => {
    const store = backupStore();
    store.head.mockResolvedValue({ contentLength: 10 });
    const source = { head: vi.fn(async () => null) };
    trackedKeys(['gone.png']);

    const result = await reconcileBackupDeletions(10, {
      target: target(store),
      source: source as never,
    });

    expect(source.head).toHaveBeenCalledWith('agi-primary', 'gone.png');
    expect(store.delete).toHaveBeenCalledWith('agi-backup', 'gone.png');
    expect(result).toEqual({ checked: 1, deleted: 1, retained: 0, missingPrimary: 0, failed: 0 });
  });

  it('keeps the copy of a file the product still lists, because that is the only one left', async () => {
    const store = backupStore();
    store.head.mockResolvedValue({ contentLength: 10 });
    const source = { head: vi.fn(async () => null) };
    trackedKeys(['lost.png', 'gone.png'], ['lost.png']);

    const result = await reconcileBackupDeletions(10, {
      target: target(store),
      source: source as never,
    });

    expect(store.delete).toHaveBeenCalledTimes(1);
    expect(store.delete).toHaveBeenCalledWith('agi-backup', 'gone.png');
    expect(forgottenKeys()).toEqual(['gone.png']);
    expect(result).toEqual({ checked: 2, deleted: 1, retained: 0, missingPrimary: 1, failed: 0 });
    // A restored database lists files their owners deleted since, so "copy it back" needs a check.
    expect(logger.error).toHaveBeenCalledWith(
      { key: 'lost.png' },
      expect.stringMatching(/after a database restore.*its owner may have deleted it/i),
    );
    // Checked again only after every other copy, so a lost file does not hold up the queue.
    expect(mocks.execute).toHaveBeenCalledWith(expect.stringContaining('set verified_at = now()'), [
      'lost.png',
    ]);
  });

  it('keeps the copy of a listed file that only the older public bucket holds, and calls it well', async () => {
    mocks.objectStorageConfig.mockReturnValue({
      privateBucket: 'agi-primary',
      publicBucket: 'agi-public',
    });
    const store = backupStore();
    const source = {
      head: vi.fn(async (bucket: string) =>
        bucket === 'agi-public' ? { contentLength: 3 } : null,
      ),
    };
    trackedKeys(['legacy.pdf'], ['https://files.example/legacy.pdf']);

    const result = await reconcileBackupDeletions(10, {
      target: target(store),
      source: source as never,
    });

    expect(store.delete).not.toHaveBeenCalled();
    expect(result).toEqual({ checked: 1, deleted: 0, retained: 1, missingPrimary: 0, failed: 0 });
  });

  it('deletes nothing when it cannot learn which files are listed', async () => {
    const store = backupStore();
    const source = { head: vi.fn(async () => null) };
    mocks.query.mockImplementation(async (sql: string) => {
      if (sql.includes('media_assets')) throw new Error('database down');
      return [{ object_key: 'lost.png' }];
    });

    await expect(
      reconcileBackupDeletions(10, { target: target(store), source: source as never }),
    ).rejects.toThrow('database down');
    expect(store.delete).not.toHaveBeenCalled();
  });

  it('keeps going past a key that fails and still forgets the orphans it finished', async () => {
    const store = backupStore();
    store.head.mockImplementation(async (_bucket: string, key: string) => {
      if (key === 'stuck.png') throw new Error('backup HEAD refused');
      return { contentLength: 10 };
    });
    const source = { head: vi.fn(async () => null) };
    trackedKeys(['done-before.png', 'stuck.png', 'gone-after.png']);

    const result = await reconcileBackupDeletions(10, {
      target: target(store),
      source: source as never,
    });

    expect(store.delete).toHaveBeenCalledWith('agi-backup', 'done-before.png');
    expect(store.delete).toHaveBeenCalledWith('agi-backup', 'gone-after.png');
    expect(result).toEqual({ checked: 3, deleted: 2, retained: 0, missingPrimary: 0, failed: 1 });
    expect(forgottenKeys()).toEqual(['done-before.png', 'gone-after.png']);
  });

  it('keeps the copy of a key the primary still holds and re-stamps its check', async () => {
    const store = backupStore();
    const source = { head: vi.fn(async () => ({ contentLength: 10 })) };
    trackedKeys(['live.png']);

    const result = await reconcileBackupDeletions(10, {
      target: target(store),
      source: source as never,
    });

    expect(store.delete).not.toHaveBeenCalled();
    expect(result).toEqual({ checked: 1, deleted: 0, retained: 1, missingPrimary: 0, failed: 0 });
    expect(mocks.execute).toHaveBeenCalledWith(expect.stringContaining('set verified_at = now()'), [
      'live.png',
    ]);
  });

  it('goes on page after page while there is time, and past keys that fail', async () => {
    const store = backupStore();
    store.head.mockImplementation(async (_bucket: string, key: string) => {
      if (key === 'k0') throw new Error('backup HEAD refused');
      return { contentLength: 10 };
    });
    const source = { head: vi.fn(async () => null) };
    const tracked = Array.from({ length: 5 }, (_, index) => ({
      object_key: `k${index}`,
      verified_at: `2026-01-0${index + 1} 00:00:00+00`,
    }));
    mocks.query.mockImplementation(async (sql: string, params: unknown[]) => {
      if (sql.includes('media_assets') || sql.startsWith('delete from')) return [];
      const start = tracked.findIndex((row) => row.object_key === params[3]) + 1;
      return tracked.slice(start, start + Number(params[0]));
    });
    const sweep = (until?: number) =>
      reconcileBackupDeletions(2, { target: target(store), source: source as never, until });

    await expect(sweep(Date.now() + 60_000)).resolves.toMatchObject({
      checked: 5,
      deleted: 4,
      failed: 1,
    });
    await expect(sweep()).resolves.toMatchObject({ checked: 2, deleted: 1, failed: 1 });
  });

  it('stops when a whole page fails, because the store is down', async () => {
    const source = {
      head: vi.fn(async () => {
        throw new Error('timeout');
      }),
    };
    trackedKeys(['a.png', 'b.png']);

    const result = await reconcileBackupDeletions(2, {
      target: target(backupStore()),
      source: source as never,
      until: Date.now() + 60_000,
    });

    expect(result).toMatchObject({ checked: 2, failed: 2 });
  });

  it('does nothing when no backup is configured', async () => {
    await expect(reconcileBackupDeletions(10, { target: null })).resolves.toEqual({
      checked: 0,
      deleted: 0,
      retained: 0,
      missingPrimary: 0,
      failed: 0,
    });
    expect(mocks.query).not.toHaveBeenCalled();
  });
});

describe('requeueReplicasAfterRestore', () => {
  it('marks every tracked replica due so the sweep re-checks the whole bucket', async () => {
    mocks.query.mockResolvedValueOnce([{ requeued: '2' }]);

    await expect(requeueReplicasAfterRestore()).resolves.toBe(2);

    const [sql] = mocks.query.mock.calls[0] as [string];
    expect(sql).toContain('object_backup_replicas');
    expect(sql).toContain("set verified_at = 'epoch'::timestamptz");
    expect(sql).not.toContain('where');
    expect(sql).toContain('count(*)');
  });
});
