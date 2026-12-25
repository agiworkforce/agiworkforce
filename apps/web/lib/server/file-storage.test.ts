import { describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { ErrorCode } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

const {
  admitUnderFileStorageLock,
  assertFileStorageFitsUnderLock,
  assertProjectCopyFitsFileStorage,
  lockFileStorage,
} = await import('./file-storage');
const { getFileStorageLimitErrorMessage } = await import('@/lib/services/free-plan-entitlements');

const ALLOWANCE = { planTier: 'premium' as const, limitBytes: 10_000 };
const SCOPE = { userId: 'user-1', organizationId: null };

function fakeTx(sourceBytes: number, usedBytes: number) {
  const statements: string[] = [];
  const query = vi.fn(async (sql: string, _params?: unknown[]) => {
    statements.push(sql);
    if (/pg_advisory_xact_lock/.test(sql)) return [{}];
    if (/media_assets/.test(sql)) return [{ total: String(usedBytes) }];
    return [{ total: String(sourceBytes) }];
  });
  return { tx: { query } as unknown as DatabaseAdapter, statements, query };
}

describe('assertProjectCopyFitsFileStorage', () => {
  it('locks the account storage before it counts, then counts on the same transaction', async () => {
    const { tx, statements, query } = fakeTx(2_000, 1_000);

    await assertProjectCopyFitsFileStorage(tx, SCOPE, 'proj-1', ALLOWANCE);

    expect(statements[0]).toMatch(/pg_advisory_xact_lock/);
    expect(query.mock.calls[0]?.[1]).toEqual(['agi:file-storage:user-1:personal']);
    expect(statements[1]).toMatch(/from public\.project_knowledge_files k/);
    expect(query.mock.calls[1]?.[1]).toEqual(['proj-1', 'user-1', null]);
    expect(statements[2]).toMatch(/from public\.media_assets m/);
  });

  it('keys the lock on the workspace, so a personal copy and a workspace copy do not wait on each other', async () => {
    const { tx, query } = fakeTx(0, 0);
    const organizationId = '11111111-1111-4111-8111-111111111111';

    await assertProjectCopyFitsFileStorage(
      tx,
      { userId: 'user-1', organizationId },
      'p',
      ALLOWANCE,
    );

    expect(query.mock.calls[0]?.[1]).toEqual([`agi:file-storage:user-1:${organizationId}`]);
  });

  it('refuses with the typed storage message when the copy would pass the cap', async () => {
    const { tx } = fakeTx(4_000, 7_000);

    await expect(
      assertProjectCopyFitsFileStorage(tx, SCOPE, 'proj-1', ALLOWANCE),
    ).rejects.toMatchObject({
      code: ErrorCode.VALIDATION_ERROR,
      message: getFileStorageLimitErrorMessage('premium', 10_000),
    });
  });

  it('admits a copy that lands exactly on the cap', async () => {
    const { tx } = fakeTx(3_000, 7_000);
    await expect(
      assertProjectCopyFitsFileStorage(tx, SCOPE, 'proj-1', ALLOWANCE),
    ).resolves.toBeUndefined();
  });

  it('admits a project with no files even when storage is already full', async () => {
    const { tx, statements } = fakeTx(0, 50_000);

    await assertProjectCopyFitsFileStorage(tx, SCOPE, 'proj-1', ALLOWANCE);

    expect(statements.some((sql) => /media_assets/.test(sql))).toBe(false);
  });

  it('does no work for a plan with unlimited storage', async () => {
    const { tx, query } = fakeTx(4_000, 50_000);

    await assertProjectCopyFitsFileStorage(tx, SCOPE, 'proj-1', {
      planTier: 'ultra',
      limitBytes: null,
    });

    expect(query).not.toHaveBeenCalled();
  });
});

describe('assertFileStorageFitsUnderLock', () => {
  it('takes the account and workspace lock first, then reads usage on the same transaction', async () => {
    const { tx, statements, query } = fakeTx(0, 1_000);

    await assertFileStorageFitsUnderLock(tx, SCOPE, 2_000, ALLOWANCE);

    expect(statements).toHaveLength(2);
    expect(statements[0]).toMatch(/pg_advisory_xact_lock\(hashtextextended\(\$1, 0\)\)/);
    expect(query.mock.calls[0]?.[1]).toEqual(['agi:file-storage:user-1:personal']);
    expect(statements[1]).toMatch(/from public\.media_assets m/);
    expect(statements[1]).toMatch(/from public\.project_knowledge_files k/);
    expect(query.mock.calls[1]?.[1]?.slice(0, 2)).toEqual(['user-1', null]);
  });

  it('uses the same key as a project copy, so an upload and a copy take turns', async () => {
    const upload = fakeTx(0, 0);
    const copy = fakeTx(1, 0);
    const organizationId = '11111111-1111-4111-8111-111111111111';
    const scope = { userId: 'user-1', organizationId };

    await assertFileStorageFitsUnderLock(upload.tx, scope, 1, ALLOWANCE);
    await assertProjectCopyFitsFileStorage(copy.tx, scope, 'proj-1', ALLOWANCE);
    const bare = fakeTx(0, 0);
    await lockFileStorage(bare.tx, scope);

    expect(upload.query.mock.calls[0]?.[1]).toEqual([`agi:file-storage:user-1:${organizationId}`]);
    expect(copy.query.mock.calls[0]?.[1]).toEqual(upload.query.mock.calls[0]?.[1]);
    expect(bare.query.mock.calls[0]?.[1]).toEqual(upload.query.mock.calls[0]?.[1]);
  });

  it('refuses with the typed storage message when the bytes would pass the cap', async () => {
    const { tx } = fakeTx(0, 9_000);

    await expect(assertFileStorageFitsUnderLock(tx, SCOPE, 1_001, ALLOWANCE)).rejects.toMatchObject(
      {
        code: ErrorCode.VALIDATION_ERROR,
        message: getFileStorageLimitErrorMessage('premium', 10_000),
      },
    );
  });

  it('admits bytes that land exactly on the cap', async () => {
    const { tx } = fakeTx(0, 9_000);
    await expect(
      assertFileStorageFitsUnderLock(tx, SCOPE, 1_000, ALLOWANCE),
    ).resolves.toBeUndefined();
  });

  it('takes no lock and reads nothing for a plan with unlimited storage', async () => {
    const { tx, query } = fakeTx(0, 50_000);

    await assertFileStorageFitsUnderLock(tx, SCOPE, 50_000, {
      planTier: 'ultra',
      limitBytes: null,
    });

    expect(query).not.toHaveBeenCalled();
  });
});

describe('lockFileStorage', () => {
  it('bounds its own wait inside the one lock statement, keeping the key its only parameter', async () => {
    const { tx, statements, query } = fakeTx(0, 0);

    await lockFileStorage(tx, SCOPE);

    expect(statements).toHaveLength(1);
    expect(statements[0]).toMatch(/set_config\('lock_timeout'/);
    expect(query.mock.calls[0]?.[1]).toEqual(['agi:file-storage:user-1:personal']);
  });

  it('answers a wait cut off by the lock timeout as retryable service unavailable', async () => {
    const timedOut = Object.assign(new Error('canceling statement due to lock timeout'), {
      code: '55P03',
    });
    const tx = { query: vi.fn(async () => Promise.reject(timedOut)) } as unknown as DatabaseAdapter;

    await expect(lockFileStorage(tx, SCOPE)).rejects.toMatchObject({
      statusCode: 503,
      code: ErrorCode.SERVICE_UNAVAILABLE,
    });
  });

  it('passes any other database error through unchanged', async () => {
    const cancelled = Object.assign(new Error('canceling statement due to statement timeout'), {
      code: '57014',
    });
    const tx = {
      query: vi.fn(async () => Promise.reject(cancelled)),
    } as unknown as DatabaseAdapter;

    await expect(lockFileStorage(tx, SCOPE)).rejects.toBe(cancelled);
  });
});

describe('admitUnderFileStorageLock', () => {
  it('takes the lock, then looks for the committed row, then reads usage, on one transaction', async () => {
    const { tx, statements } = fakeTx(0, 1_000);
    const order: string[] = [];
    const findCommitted = vi.fn(async () => {
      order.push(`lookup-after-${statements.length}`);
      return null;
    });

    await expect(
      admitUnderFileStorageLock(tx, SCOPE, 2_000, ALLOWANCE, findCommitted),
    ).resolves.toBeNull();

    expect(order).toEqual(['lookup-after-1']);
    expect(statements[0]).toMatch(/pg_advisory_xact_lock/);
    expect(statements[1]).toMatch(/from public\.media_assets m/);
  });

  it('answers the committed row without counting, even when storage is full', async () => {
    const { tx, statements } = fakeTx(0, 50_000);
    const row = { id: 'first' };

    await expect(
      admitUnderFileStorageLock(tx, SCOPE, 1_000, ALLOWANCE, async () => row),
    ).resolves.toBe(row);

    expect(statements).toHaveLength(1);
  });

  it('refuses with the typed storage message when nothing is committed and the bytes would pass the cap', async () => {
    const { tx } = fakeTx(0, 9_000);

    await expect(
      admitUnderFileStorageLock(tx, SCOPE, 1_001, ALLOWANCE, async () => null),
    ).rejects.toMatchObject({
      code: ErrorCode.VALIDATION_ERROR,
      message: getFileStorageLimitErrorMessage('premium', 10_000),
    });
  });

  it('still takes the lock and looks for the committed row on a plan with unlimited storage', async () => {
    const { tx, statements } = fakeTx(0, 50_000);
    const findCommitted = vi.fn(async () => null);

    await admitUnderFileStorageLock(
      tx,
      SCOPE,
      50_000,
      { planTier: 'ultra', limitBytes: null },
      findCommitted,
    );

    expect(statements).toHaveLength(1);
    expect(statements[0]).toMatch(/pg_advisory_xact_lock/);
    expect(findCommitted).toHaveBeenCalledTimes(1);
  });
});
