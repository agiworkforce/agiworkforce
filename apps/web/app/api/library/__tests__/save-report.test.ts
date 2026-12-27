import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({ query: vi.fn(), persist: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async () => ({
    db: { query: mocks.query },
    userId: 'user-1',
    organizationId: null,
  })),
}));
vi.mock('@/lib/server/generated-file-persist', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  persistGeneratedFileBytes: mocks.persist,
}));

import { POST } from '../route';

const REPORT_ID = '0190a000-0000-7000-8000-00000000000a';

async function save(body: Record<string, unknown>) {
  const response = await POST(
    new NextRequest('http://localhost:3000/api/library', {
      method: 'POST',
      body: JSON.stringify({ fileName: 'report.md', content: '# Report', ...body }),
    }),
  );
  return { status: response.status, body: await response.json() };
}

describe('POST /api/library', () => {
  beforeEach(() => {
    mocks.query.mockReset().mockResolvedValue([]);
    mocks.persist.mockReset().mockResolvedValue({ ok: true, file: { id: 'file-1' } });
  });

  it('keeps one file for a research report, however often it is saved', async () => {
    expect(await save({ researchReportId: REPORT_ID })).toEqual({
      status: 201,
      body: { id: 'file-1' },
    });
    expect(mocks.persist.mock.calls[0]![0]).toMatchObject({
      extraMetadata: { researchReportId: REPORT_ID },
    });

    mocks.query.mockResolvedValue([{ id: 'file-1', report_id: REPORT_ID }]);
    expect((await save({ researchReportId: REPORT_ID })).body).toEqual({ id: 'file-1' });
    expect(mocks.persist).toHaveBeenCalledTimes(1);
    const [sql, params] = mocks.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('user_id = $1');
    expect(sql).toContain('deleted_at is null');
    expect(params).toEqual(['user-1', null, [REPORT_ID]]);
  });

  it('saves an artifact as a new file each time', async () => {
    await save({});
    await save({});
    expect(mocks.persist).toHaveBeenCalledTimes(2);
    expect(mocks.query).not.toHaveBeenCalled();
  });
});
