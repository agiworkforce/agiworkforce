type ObjectBackupQueueModule = typeof import('@/lib/server/object-backup-queue');
type OriginalObjectStorageModule = typeof import('@/lib/server/object-storage');
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  verifyCronRequest: vi.fn(),
  queueFilesStoredBefore: vi.fn(),
  dueObjectBackups: vi.fn(),
  settleObjectBackup: vi.fn(),
  postponeObjectBackup: vi.fn(),
  countUnreplicatedObjects: vi.fn(),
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
vi.mock('@/lib/server/object-backup-queue', async (importOriginal) => ({
  ...(await importOriginal<ObjectBackupQueueModule>()),
  queueFilesStoredBefore: mocks.queueFilesStoredBefore,
  dueObjectBackups: mocks.dueObjectBackups,
  settleObjectBackup: mocks.settleObjectBackup,
  postponeObjectBackup: mocks.postponeObjectBackup,
  countUnreplicatedObjects: mocks.countUnreplicatedObjects,
}));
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

import { GET, maxDuration } from './route';

const ROUTE = '/api/cron/replicate-object-backups';

function request(): NextRequest {
  return new NextRequest(`https://agiworkforce.com${ROUTE}`);
}

const ASSETS = [
  { source: 'media', reference: 'private-media/image/a/1.png', revision: '1' },
  { source: 'media', reference: 'private-media/image/a/2.png', revision: '2' },
];

const KNOWLEDGE = {
  source: 'project-knowledge',
  reference: 'project-knowledge/p1/brief.pdf',
  revision: '3',
};

const QUEUED = [...ASSETS, KNOWLEDGE];

const TARGET = { store: {}, bucket: 'agi-backup', region: 'us-west-1', endpoint: 'https://backup' };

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
  mocks.queueFilesStoredBefore.mockResolvedValue(true);
  mocks.dueObjectBackups.mockResolvedValue(QUEUED);
  mocks.settleObjectBackup.mockResolvedValue(undefined);
  mocks.postponeObjectBackup.mockResolvedValue(undefined);
  mocks.countUnreplicatedObjects.mockResolvedValue(0);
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
});

describe(`GET ${ROUTE}`, () => {
  it('admits only the scheduler credential', async () => {
    mocks.verifyCronRequest.mockReturnValue(false);

    const response = await GET(request());

    expect(response.status).toBe(401);
    expect(mocks.dueObjectBackups).not.toHaveBeenCalled();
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
    expect(mocks.replicateObject).toHaveBeenCalledWith(ASSETS[0]?.reference);
    await expect(response.json()).resolves.toMatchObject({
      scanned: 3,
      replicated: 3,
      crossRegion: true,
      unreplicated: 0,
      backfillFinished: true,
    });
    expect(mocks.settleObjectBackup.mock.calls.map(([item]) => item)).toEqual(QUEUED);
  });

  it('queues the older files of both sources before it copies', async () => {
    mocks.queueFilesStoredBefore.mockImplementation(async (source: string) => source === 'media');

    const response = await GET(request());

    expect(mocks.queueFilesStoredBefore).toHaveBeenCalledWith('media');
    expect(mocks.queueFilesStoredBefore).toHaveBeenCalledWith('project-knowledge');
    await expect(response.json()).resolves.toMatchObject({ backfillFinished: false });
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
      ASSETS[0]?.reference,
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
      expect.objectContaining({ target: TARGET, until: expect.any(Number) }),
    );
    const { until } = mocks.reconcileBackupDeletions.mock.calls[0]?.[1] as { until: number };
    expect(until - Date.now()).toBeGreaterThan(240_000);
    expect(until - Date.now()).toBeLessThan(maxDuration * 1_000);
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

  it('keeps a file it could not copy yet in the queue, with the reason', async () => {
    mocks.replicateObject
      .mockResolvedValueOnce({ outcome: 'too-large', bytes: 0 })
      .mockResolvedValueOnce({ outcome: 'missing-source', bytes: 0 })
      .mockResolvedValueOnce({ outcome: 'replicated', bytes: 10 });
    mocks.countUnreplicatedObjects.mockResolvedValue(2);

    const response = await GET(request());

    expect(mocks.postponeObjectBackup).toHaveBeenCalledWith(ASSETS[0], 'too-large');
    expect(mocks.postponeObjectBackup).toHaveBeenCalledWith(ASSETS[1], 'missing-source');
    expect(mocks.settleObjectBackup).toHaveBeenCalledTimes(1);
    await expect(response.json()).resolves.toMatchObject({ unreplicated: 2 });
  });

  it('goes on until the queue has nothing due', async () => {
    const full = Array.from({ length: 50 }, (_, index) => ({
      source: 'media',
      reference: `private-media/image/a/${index}.png`,
      revision: String(index),
    }));
    mocks.dueObjectBackups.mockResolvedValueOnce(full).mockResolvedValueOnce(QUEUED);

    const response = await GET(request());

    await expect(response.json()).resolves.toMatchObject({ scanned: 53, replicated: 53 });
  });

  it('lets only the knowledge source fall back to the legacy public bucket', async () => {
    await GET(request());

    expect(mocks.legacyFallback).toHaveBeenCalledTimes(1);
    expect(mocks.legacyFallback).toHaveBeenCalledWith(KNOWLEDGE.reference);
  });

  it('reports failed as zero when no object throws', async () => {
    const response = await GET(request());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ failed: 0 });
  });

  it('counts a throwing object, keeps it queued and copies the rest', async () => {
    mocks.replicateObject.mockImplementation(async (key: string) => {
      if (key === ASSETS[0]?.reference) throw new Error('storage timeout');
      return { outcome: 'replicated', bytes: 1_024 };
    });

    const response = await GET(request());

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({ failed: 1, replicated: 2 });
    expect(mocks.postponeObjectBackup).toHaveBeenCalledWith(ASSETS[0], 'failed');
    expect(mocks.settleObjectBackup).not.toHaveBeenCalledWith(ASSETS[0]);
    expect(mocks.error).toHaveBeenCalledWith(
      expect.objectContaining({ objectKey: ASSETS[0]?.reference }),
      expect.any(String),
    );
  });

  it('keeps a file queued when its copy could not be recorded', async () => {
    mocks.recordBackupReplica.mockRejectedValueOnce(new Error('database unavailable'));

    const response = await GET(request());

    expect(response.status).toBe(500);
    expect(mocks.settleObjectBackup).not.toHaveBeenCalledWith(ASSETS[0]);
  });

  it('stops asking a backup store that refuses one object after another', async () => {
    mocks.dueObjectBackups.mockResolvedValue(
      Array.from({ length: 50 }, (_, index) => ({
        source: 'media',
        reference: `private-media/image/a/${index}.png`,
        revision: String(index),
      })),
    );
    mocks.replicateObject.mockRejectedValue(new Error('bucket refused'));

    const response = await GET(request());

    expect(response.status).toBe(500);
    expect(mocks.replicateObject).toHaveBeenCalledTimes(5);
  });

  it('answers 500 without leaking the failure to the scheduler body', async () => {
    mocks.dueObjectBackups.mockRejectedValue(new Error('connection terminated'));

    const response = await GET(request());

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: 'Internal server error' });
    expect(mocks.error).toHaveBeenCalled();
  });
});
