import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  resolveActiveOrganizationId: vi.fn(),
}));

const callerDb = { query: mocks.query } as never;

vi.mock('@/lib/services/active-workspace-service', () => ({
  resolveActiveOrganizationId: mocks.resolveActiveOrganizationId,
}));

vi.mock('@/lib/server/media-storage', () => ({ deleteStoredMedia: vi.fn() }));

vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  deleteVideoMediaAsset,
  getActiveWorkspaceMediaAssetById,
  getMediaAssetByStoragePathname,
  insertMediaAsset,
  listMediaAssets,
  softDeleteMediaAsset,
  upsertVideoMediaAsset,
} from './media-assets';
import { listLibraryEntries } from './library-entries';

const USER_ID = 'user-owner';
const ORGANIZATION_ID = '33333333-3333-4333-8333-333333333333';
const ASSET_ID = '22222222-2222-4222-8222-222222222222';

function assetRow() {
  return {
    id: ASSET_ID,
    user_id: USER_ID,
    kind: 'file',
    mime_type: 'application/pdf',
    byte_size: 12,
    storage_url: '/api/files/asset',
    storage_pathname: 'media/file/asset.pdf',
    prompt: null,
    provider: null,
    model: null,
    width: null,
    height: null,
    metadata: {},
    created_at: '2026-08-11T00:00:00.000Z',
    deleted_at: null,
  };
}

describe('media asset active-workspace scoping', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.resolveActiveOrganizationId.mockResolvedValue(ORGANIZATION_ID);
    mocks.query.mockResolvedValue([]);
  });

  it('searches the Library and project sources for the typed text literally, declaring the escape on each ilike', async () => {
    await listLibraryEntries(
      { db: callerDb, userId: USER_ID, organizationId: ORGANIZATION_ID },
      { search: '50%_a\\b', sources: ['library', 'project'] },
    );

    const [sql, params] = mocks.query.mock.calls[0] as [string, unknown[]];
    const ilikes = sql.match(/\bilike \$\d+/g) ?? [];
    expect(ilikes).toHaveLength(4);
    expect(sql.match(/\bilike \$\d+ escape '\\'/g)).toHaveLength(4);
    expect(params).toContain('%50\\%\\_a\\\\b%');
  });

  it('stamps inserts with admitted organization provenance without re-resolving', async () => {
    mocks.query.mockResolvedValue([{ id: ASSET_ID }]);

    await expect(
      insertMediaAsset(
        {
          userId: USER_ID,
          organizationId: ORGANIZATION_ID,
          kind: 'file',
          mimeType: 'application/pdf',
          storageUrl: '/api/files/asset',
        },
        callerDb,
      ),
    ).resolves.toBe(ASSET_ID);

    const [sql, params] = mocks.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('(user_id, organization_id, kind');
    expect(params.slice(0, 2)).toEqual([USER_ID, ORGANIZATION_ID]);
    expect(mocks.resolveActiveOrganizationId).not.toHaveBeenCalled();
  });

  it("derives the temporary-chat flag only from the caller's own chat in the admitted workspace", async () => {
    mocks.query.mockResolvedValue([{ id: ASSET_ID }]);

    await insertMediaAsset(
      {
        userId: USER_ID,
        organizationId: ORGANIZATION_ID,
        kind: 'file',
        mimeType: 'application/pdf',
        storageUrl: '/api/files/asset',
        conversationId: '55555555-5555-4555-8555-555555555555',
      },
      callerDb,
    );

    const [sql, params] = mocks.query.mock.calls[0] as [string, unknown[]];
    expect(sql.replace(/\s+/g, ' ')).toMatch(
      /select 1 from public\.web_conversations c where c\.id = \$15::uuid and c\.user_id = \$1 and c\.organization_id is not distinct from \$2::uuid/i,
    );
    expect(params[0]).toBe(USER_ID);
    expect(params[1]).toBe(ORGANIZATION_ID);
    expect(params[14]).toBe('55555555-5555-4555-8555-555555555555');
  });

  it('preserves explicit durable video organization provenance', async () => {
    mocks.query.mockResolvedValue([{ id: ASSET_ID }]);

    await expect(
      upsertVideoMediaAsset(
        {
          id: ASSET_ID,
          userId: USER_ID,
          organizationId: ORGANIZATION_ID,
          mimeType: 'video/mp4',
          storageUrl: '/api/files/asset',
          storagePathname: 'media/video/asset.mp4',
          byteSize: 12,
          prompt: 'fixture prompt',
          provider: 'fixture-provider',
          model: 'fixture-model',
          sourceSurface: 'web',
          conversationId: null,
          metadata: {},
        },
        callerDb,
      ),
    ).resolves.toBe(ASSET_ID);

    expect(mocks.resolveActiveOrganizationId).not.toHaveBeenCalled();
    expect(mocks.query.mock.calls[0]?.[1]?.[2]).toBe(ORGANIZATION_ID);
  });

  it('uses the durable job organization when compensating a video asset', async () => {
    mocks.query.mockResolvedValue([{ id: ASSET_ID }]);

    await expect(deleteVideoMediaAsset(ASSET_ID, USER_ID, callerDb)).resolves.toBe(true);

    const [sql, params] = mocks.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('from public.video_generation_jobs job');
    expect(sql).toContain('media_assets.organization_id is not distinct from job.organization_id');
    expect(params).toEqual([ASSET_ID, USER_ID, 'file']);
    expect(mocks.resolveActiveOrganizationId).not.toHaveBeenCalled();
  });

  it('never deletes a video asset an active legal hold preserves', async () => {
    mocks.query.mockResolvedValue([]);

    await expect(deleteVideoMediaAsset(ASSET_ID, USER_ID, callerDb)).resolves.toBe(false);

    const [sql, params] = mocks.query.mock.calls[0] as [string, unknown[]];
    const deleteBody = sql.slice(sql.indexOf('delete from public.media_assets'));
    expect(deleteBody).toMatch(
      /not\s+public\.legal_hold_preserves\(\s*media_assets\.organization_id/u,
    );
    expect(deleteBody).toContain('media_assets.user_id::text');
    expect(deleteBody.indexOf('legal_hold_preserves')).toBeLessThan(
      deleteBody.indexOf('returning id'),
    );
    expect(params).toContain('file');
    expect(sql).toContain('$3::text');
  });

  it('uses one indistinguishable miss for foreign and inactive-workspace reads', async () => {
    await expect(getActiveWorkspaceMediaAssetById(USER_ID, ASSET_ID, callerDb)).resolves.toBeNull();

    const [sql, params] = mocks.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('user_id = $2');
    expect(sql).toContain('organization_id is not distinct from $3::uuid');
    expect(params).toEqual([ASSET_ID, USER_ID, ORGANIZATION_ID]);
  });

  it('keeps Personal reads and listings strictly on null organization', async () => {
    mocks.resolveActiveOrganizationId.mockResolvedValue(null);
    mocks.query.mockResolvedValue([assetRow()]);

    await expect(
      getMediaAssetByStoragePathname(USER_ID, 'media/file/asset.pdf', null, callerDb),
    ).resolves.toMatchObject({ id: ASSET_ID });
    // The fourth parameter is the temporary-chat flag 0218 added: a lookup must
    // not return a durable asset when it asked for a temporary one, or the reverse.
    expect(mocks.query.mock.calls[0]?.[1]).toEqual([USER_ID, 'media/file/asset.pdf', null, false]);

    mocks.query.mockClear();
    await expect(listMediaAssets(USER_ID, {}, callerDb)).resolves.toHaveLength(1);
    const [sql, params] = mocks.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('organization_id is not distinct from $2::uuid');
    expect(params).toEqual([USER_ID, null]);
  });

  it('cannot soft-delete an identically owned asset outside the active workspace', async () => {
    mocks.query.mockResolvedValue([]);

    await expect(softDeleteMediaAsset(USER_ID, ASSET_ID, callerDb)).resolves.toBe(false);

    const [sql, params] = mocks.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('organization_id is not distinct from $3::uuid');
    expect(params).toEqual([ASSET_ID, USER_ID, ORGANIZATION_ID]);
  });
});
