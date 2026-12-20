import { describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { ErrorCode } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

const { assertProjectCopyFitsFileStorage } = await import('./file-storage');
const { getFileStorageLimitErrorMessage } = await import('@/lib/services/free-plan-entitlements');

const ALLOWANCE = { planTier: 'basic' as const, limitBytes: 10_000 };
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
      message: getFileStorageLimitErrorMessage('basic', 10_000),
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
