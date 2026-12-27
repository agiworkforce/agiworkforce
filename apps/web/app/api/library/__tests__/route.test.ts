import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { LibraryListResponseSchema } from '@agiworkforce/cloud-contracts';

const { mockGetUserScopedDb, mockQuery, mockResolveActiveOrganizationId } = vi.hoisted(() => ({
  mockGetUserScopedDb: vi.fn(),
  mockQuery: vi.fn(),
  mockResolveActiveOrganizationId: vi.fn(),
}));

vi.mock('@/lib/rate-limit', () => ({
  withRateLimit: vi.fn().mockResolvedValue(null),
}));

vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: mockGetUserScopedDb,
}));

vi.mock('@/lib/services/active-workspace-service', () => ({
  resolveActiveOrganizationId: mockResolveActiveOrganizationId,
  resolveOrganizationMembershipId: vi.fn(async () => null),
}));

import { GET } from '../route';
import { MAX_CHAT_ATTACHMENT_BYTES } from '@/lib/chat-attachment-policy';
import { createError } from '@/lib/errors';
import { countedMediaAssetSql } from '@/lib/server/file-storage';

const ASSET_ID = '22222222-2222-4222-8222-222222222222';

function makeRequest(query = ''): NextRequest {
  return new NextRequest(`http://localhost:3000/api/library${query}`);
}

function makeRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: ASSET_ID,
    kind: 'file',
    mime_type: 'application/pdf',
    byte_size: 2048,
    prompt: null,
    provider: 'anthropic',
    model: 'model-x',
    source_surface: 'web',
    metadata: {
      filename: 'report.pdf',
      origin: 'e2b-execution',
      surface: 'file',
      previewable: true,
    },
    created_at: '2026-07-01T00:00:00.000Z',
    ...overrides,
  };
}

async function parsedBody(res: Response) {
  return LibraryListResponseSchema.parse(await res.json());
}

describe('GET /api/library', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUserScopedDb.mockResolvedValue({
      db: { query: mockQuery },
      userId: 'user-owner',
      organizationId: null,
    });
    mockResolveActiveOrganizationId.mockResolvedValue(null);
    mockQuery.mockResolvedValue([]);
  });

  it('returns 401 when unauthenticated and never queries the database', async () => {
    mockGetUserScopedDb.mockRejectedValue(createError.unauthorized());
    const res = await GET(makeRequest());
    expect(res.status).toBe(401);
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('scopes Personal listing to the authenticated user and null organization', async () => {
    mockQuery.mockResolvedValue([makeRow()]);
    const res = await GET(makeRequest());
    expect(res.status).toBe(200);
    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('where user_id = $1');
    expect(sql).toContain('organization_id is not distinct from $2::uuid');
    expect(sql).toContain('deleted_at is null');
    expect(params.slice(0, 2)).toEqual(['user-owner', null]);
    const body = await parsedBody(res);
    expect(body.items).toHaveLength(1);
    expect(body.items[0]).toMatchObject({
      id: ASSET_ID,
      file_name: 'report.pdf',
      uri: `/api/files/${ASSET_ID}`,
      surface: 'file',
      previewable: true,
      origin: 'generated',
    });
  });

  it('offers a small thumbnail for a stored picture so drawing the grid is not a download', async () => {
    const pictureId = '44444444-4444-4444-8444-444444444444';
    const deletedId = '55555555-5555-4555-8555-555555555555';
    mockQuery.mockResolvedValue([
      makeRow({
        id: pictureId,
        kind: 'image',
        mime_type: 'image/png',
        metadata: { filename: 'chart.png', origin: 'uploaded' },
      }),
      makeRow(),
      makeRow({
        id: deletedId,
        kind: 'image',
        mime_type: 'image/jpeg',
        metadata: { filename: 'old.jpg', origin: 'uploaded' },
        deleted_at: '2026-07-02T00:00:00.000Z',
      }),
    ]);

    const body = await parsedBody(await GET(makeRequest()));

    const byId = new Map(body.items.map((item) => [item.id, item]));
    expect(byId.get(pictureId)).toMatchObject({
      uri: `/api/files/${pictureId}`,
      thumbnail_uri: `/api/files/${pictureId}/thumbnail`,
    });
    expect(byId.get(ASSET_ID)?.thumbnail_uri).toBeUndefined();
    expect(byId.get(deletedId)?.thumbnail_uri).toBeUndefined();
  });

  it('lists the workspace the request resolved to, not the one last saved', async () => {
    const organizationId = '33333333-3333-4333-8333-333333333333';
    mockResolveActiveOrganizationId.mockResolvedValue('44444444-4444-4444-8444-444444444444');
    mockGetUserScopedDb.mockResolvedValue({
      db: { query: mockQuery },
      userId: 'user-owner',
      organizationId,
    });

    const res = await GET(makeRequest());

    expect(res.status).toBe(200);
    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('organization_id is not distinct from $2::uuid');
    expect(params.slice(0, 2)).toEqual(['user-owner', organizationId]);
  });

  it('lists the recently-deleted bin (30-day window) when deleted=true', async () => {
    const res = await GET(makeRequest('?deleted=true'));
    expect(res.status).toBe(200);
    const [sql] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("deleted_at is not null and deleted_at > now() - interval '30 days'");
    expect(sql).not.toContain('deleted_at is null');
    expect(sql).toContain('order by deleted_at desc');
  });

  it('passes kind and surface filters into the SQL with the legacy coalesce fallback', async () => {
    const res = await GET(makeRequest('?kind=image&surface=artifact'));
    expect(res.status).toBe(200);
    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('and kind = any($3::text[])');
    expect(sql).toContain("coalesce(metadata->>'surface', 'file') = $4");
    expect(params).toEqual(['user-owner', null, ['image'], 'artifact', 25, 0]);
  });

  // The Images tab shows videos beside stills, so one request has to carry both
  // kinds. A per-kind request would page them independently and interleave wrong.
  it('accepts several kinds in one request so a tab can span them', async () => {
    const res = await GET(makeRequest('?kind=image,video'));
    expect(res.status).toBe(200);
    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('and kind = any($3::text[])');
    expect(params[2]).toEqual(['image', 'video']);
  });

  it('lists a generated video under the video kind with a playable preview flag', async () => {
    mockQuery.mockResolvedValueOnce([
      makeRow({
        kind: 'video',
        mime_type: 'video/mp4',
        prompt: 'A kite over a harbour',
        metadata: {
          filename: 'agi-video-1.mp4',
          origin: 'generated',
          surface: 'file',
          previewable: true,
        },
      }),
    ]);

    const body = await parsedBody(await GET(makeRequest('?kind=video')));

    expect(body.items).toHaveLength(1);
    expect(body.items[0]).toMatchObject({
      kind: 'video',
      mime_type: 'video/mp4',
      file_name: 'agi-video-1.mp4',
      previewable: true,
      origin: 'generated',
      uri: `/api/files/${ASSET_ID}`,
    });
  });

  it('rejects a kind the catalog does not define rather than ignoring it', async () => {
    const res = await GET(makeRequest('?kind=image,binary'));
    expect(res.status).toBe(400);
  });

  it('orders by the requested sort and defaults to most recently modified', async () => {
    await GET(makeRequest(''));
    expect((mockQuery.mock.calls[0] as [string])[0]).toContain('order by updated_at desc');

    mockQuery.mockClear();
    await GET(makeRequest('?sort=oldest'));
    expect((mockQuery.mock.calls[0] as [string])[0]).toContain('order by created_at asc');

    mockQuery.mockClear();
    await GET(makeRequest('?sort=type'));
    expect((mockQuery.mock.calls[0] as [string])[0]).toContain(
      'order by mime_type asc, sort_name asc',
    );

    mockQuery.mockClear();
    await GET(makeRequest('?sort=name'));
    const [nameSql] = mockQuery.mock.calls[0] as [string];
    expect(nameSql).toContain('order by sort_name asc');
    expect(nameSql).toContain("coalesce(metadata->>'filename', kind) as sort_name");

    mockQuery.mockClear();
    await GET(makeRequest('?sort=size'));
    expect((mockQuery.mock.calls[0] as [string])[0]).toContain(
      'order by byte_size desc nulls last',
    );

    mockQuery.mockClear();
    await GET(makeRequest('?sort=type'));
    expect((mockQuery.mock.calls[0] as [string])[0]).toContain('order by mime_type asc');
  });

  it('keeps the deleted bin on its own ordering, whatever sort is asked for', async () => {
    await GET(makeRequest('?deleted=true&sort=size'));
    expect((mockQuery.mock.calls[0] as [string])[0]).toContain('order by deleted_at desc');
  });

  it('derives the uploaded/generated origin filter from metadata.origin', async () => {
    await GET(makeRequest('?origin=uploaded'));
    let [sql] = mockQuery.mock.calls[0] as [string];
    expect(sql).toContain("metadata->>'origin' in ('upload', 'uploaded')");

    mockQuery.mockClear();
    await GET(makeRequest('?origin=generated'));
    [sql] = mockQuery.mock.calls[0] as [string];
    expect(sql).toContain("coalesce(metadata->>'origin', '') not in ('upload', 'uploaded')");
  });

  it('searches filename and prompt with ILIKE and escapes wildcards', async () => {
    await GET(makeRequest(`?q=${encodeURIComponent('100%_report')}`));
    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("coalesce(metadata->>'filename', '') ilike $3");
    expect(sql).toContain("coalesce(prompt, '') ilike $3");
    expect(params[2]).toBe('%100\\%\\_report%');
  });

  it('maps legacy rows (empty metadata) to the documented fallbacks', async () => {
    mockQuery.mockResolvedValue([
      makeRow({ kind: 'image', mime_type: 'image/png', metadata: {}, prompt: 'a red fox' }),
    ]);
    const res = await GET(makeRequest());
    const body = await parsedBody(res);
    expect(body.items[0]).toMatchObject({
      file_name: expect.stringMatching(/^image-\d{4}-\d{2}-\d{2}-.+\.png$/),
      surface: 'file',
      previewable: true, // mime-derived for legacy image rows
      origin: 'generated',
      prompt: 'a red fox',
    });
  });

  it('legacy non-image rows without metadata are not previewable', async () => {
    mockQuery.mockResolvedValue([
      makeRow({ mime_type: 'application/zip', metadata: {}, kind: 'file' }),
    ]);
    const body = await parsedBody(await GET(makeRequest()));
    expect(body.items[0]?.previewable).toBe(false);
    expect(body.items[0]?.file_name).toMatch(/^file-/);
  });

  it('names two generated images apart, so adding both to a project keeps both', async () => {
    mockQuery.mockResolvedValue([
      makeRow({ id: '1b7c0a52-0000-4000-8000-000000000001', kind: 'image', metadata: {} }),
      makeRow({ id: '2c8d1b63-0000-4000-8000-000000000002', kind: 'image', metadata: {} }),
    ]);
    const body = await parsedBody(await GET(makeRequest()));
    expect(new Set(body.items.map((item) => item.file_name)).size).toBe(2);
  });

  it('paginates with a limit+1 probe and reports has_more/next_offset', async () => {
    mockQuery.mockResolvedValue([makeRow(), makeRow(), makeRow()]);
    const res = await GET(makeRequest('?limit=2&offset=4'));
    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('limit $3 offset $4');
    expect(params).toEqual(['user-owner', null, 3, 4]);
    const body = await parsedBody(res);
    expect(body.items).toHaveLength(2);
    expect(body.has_more).toBe(true);
    expect(body.next_offset).toBe(6);
  });

  it('reports the honest last page (has_more false, next_offset null)', async () => {
    mockQuery.mockResolvedValue([makeRow()]);
    const body = await parsedBody(await GET(makeRequest('?limit=2')));
    expect(body.items).toHaveLength(1);
    expect(body.has_more).toBe(false);
    expect(body.next_offset).toBeNull();
  });

  it('rejects out-of-contract query params with 400', async () => {
    for (const query of ['?kind=hologram', '?origin=teleported', '?limit=101', '?offset=-1']) {
      const res = await GET(makeRequest(query));
      expect(res.status, query).toBe(400);
    }
    expect(mockQuery).not.toHaveBeenCalled();
  });

  describe('storage breakdown', () => {
    const BREAKDOWN_MARKER = 'documents_bytes';
    const DOCUMENT_BYTES = 38_797_312;
    const IMAGE_BYTES = 303_038_464;

    function breakdownCall(): [string, unknown[]] | undefined {
      return mockQuery.mock.calls.find(([sql]) => String(sql).includes(BREAKDOWN_MARKER)) as
        [string, unknown[]] | undefined;
    }

    function answerBreakdownWith(rows: Array<Record<string, unknown>>) {
      mockQuery.mockImplementation(async (sql: string) =>
        sql.includes(BREAKDOWN_MARKER) ? rows : [],
      );
    }

    it('returns the bytes of documents and of images beside the storage meter', async () => {
      answerBreakdownWith([{ documents_bytes: String(DOCUMENT_BYTES), images_bytes: IMAGE_BYTES }]);

      const res = await GET(makeRequest());

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.storage_documents_bytes).toBe(DOCUMENT_BYTES);
      expect(body.storage_images_bytes).toBe(IMAGE_BYTES);
    });

    it('reports zero for a kind the account has none of', async () => {
      answerBreakdownWith([{ documents_bytes: '0', images_bytes: '0' }]);

      const body = await (await GET(makeRequest())).json();

      expect(body.storage_documents_bytes).toBe(0);
      expect(body.storage_images_bytes).toBe(0);
    });

    it('sums only the live, non-temporary rows of the signed-in account and workspace', async () => {
      const organizationId = '33333333-3333-4333-8333-333333333333';
      mockGetUserScopedDb.mockResolvedValue({
        db: { query: mockQuery },
        userId: 'user-owner',
        organizationId,
      });
      answerBreakdownWith([{ documents_bytes: 1, images_bytes: 2 }]);

      await GET(makeRequest());

      const call = breakdownCall();
      expect(call).toBeDefined();
      const [sql, params] = call as [string, unknown[]];
      expect(sql).toContain('m.user_id = $1');
      expect(sql).toContain('m.organization_id is not distinct from $2::uuid');
      expect(sql).toContain(countedMediaAssetSql('m', '$3'));
      expect(sql).toContain('m.deleted_at is null');
      expect(params).toEqual(['user-owner', organizationId, MAX_CHAT_ATTACHMENT_BYTES]);
    });

    it('counts pictures by mime type as well as kind, and leaves videos out of documents', async () => {
      answerBreakdownWith([{ documents_bytes: 1, images_bytes: 2 }]);

      await GET(makeRequest());

      const [sql] = breakdownCall() as [string, unknown[]];
      expect(sql).toContain("m.kind = 'image' or lower(m.mime_type) like 'image/%'");
      expect(sql).toContain("m.kind = 'video' or lower(m.mime_type) like 'video/%'");
    });

    it('leaves the breakdown out when the sums could not be read, so no wrong size is shown', async () => {
      mockQuery.mockImplementation(async (sql: string) => {
        if (sql.includes(BREAKDOWN_MARKER)) throw new Error('connection terminated');
        return [];
      });

      const res = await GET(makeRequest());

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body).not.toHaveProperty('storage_documents_bytes');
      expect(body).not.toHaveProperty('storage_images_bytes');
    });

    it('leaves the breakdown out when a sum is not a number', async () => {
      answerBreakdownWith([{ documents_bytes: null, images_bytes: 'abc' }]);

      const body = await (await GET(makeRequest())).json();

      expect(body).not.toHaveProperty('storage_documents_bytes');
      expect(body).not.toHaveProperty('storage_images_bytes');
    });

    it('does not repeat the sums for later pages or for the recently deleted bin', async () => {
      answerBreakdownWith([{ documents_bytes: 1, images_bytes: 2 }]);

      for (const query of ['?offset=25', '?deleted=true']) {
        const body = await (await GET(makeRequest(query))).json();
        expect(body, query).not.toHaveProperty('storage_documents_bytes');
      }
      expect(breakdownCall()).toBeUndefined();
    });
  });

  describe('project sources', () => {
    const PROJECT_ID = '66666666-6666-4666-8666-666666666666';
    const FILE_ID = '77777777-7777-4777-8777-777777777777';
    const LISTING_MARKER = 'library_entries';

    function listingCall(): [string, unknown[]] {
      const call = mockQuery.mock.calls.find(([sql]) => String(sql).includes(LISTING_MARKER));
      if (!call) throw new Error('the listing query did not run');
      return call as [string, unknown[]];
    }

    function makeProjectRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
      return {
        source: 'project',
        id: FILE_ID,
        kind: 'file',
        mime_type: 'text/plain',
        byte_size: 412,
        prompt: null,
        provider: null,
        model: null,
        source_surface: 'web',
        metadata: {},
        created_at: '2026-12-09T10:00:00.000Z',
        updated_at: '2026-12-09T10:05:00.000Z',
        deleted_at: null,
        conversation_id: null,
        sort_name: 'lighthouse notes.txt',
        file_name: 'lighthouse notes.txt',
        project_id: PROJECT_ID,
        project_name: 'Garden',
        ...overrides,
      };
    }

    it('leaves project sources out unless the client asks for them, so an older client sees only rows it can act on', async () => {
      mockQuery.mockImplementation(async (sql: string) =>
        sql.includes(LISTING_MARKER) ? [makeRow()] : [],
      );

      const body = await parsedBody(await GET(makeRequest()));

      const [sql] = listingCall();
      expect(sql).not.toContain('project_knowledge_files');
      expect(body.items.map((item) => item.source)).toEqual(['library']);
    });

    it('lists the current sources of projects the caller owns in the active workspace', async () => {
      const organizationId = '33333333-3333-4333-8333-333333333333';
      mockGetUserScopedDb.mockResolvedValue({
        db: { query: mockQuery },
        userId: 'user-owner',
        organizationId,
      });
      mockQuery.mockImplementation(async (sql: string) =>
        sql.includes(LISTING_MARKER) ? [makeProjectRow(), makeRow()] : [],
      );

      const res = await GET(makeRequest('?source=library,project'));

      expect(res.status).toBe(200);
      const [sql, params] = listingCall();
      expect(sql).toContain('union all');
      expect(sql).toContain('from public.project_knowledge_files f');
      expect(sql).toContain('join public.user_projects p on p.id = f.project_id');
      expect(sql).toContain('where p.user_id = $1');
      expect(sql).toContain('and p.organization_id is not distinct from $2::uuid');
      expect(sql).toContain("and p.space_kind is distinct from 'health'");
      expect(sql).toContain('and p.deleted_at is null');
      expect(sql).toContain('and f.deleted_at is null');
      expect(sql).toContain('and f.superseded_at is null');
      expect(sql).toContain('and f.storage_uri is not null');
      // The library rows keep their own owner and workspace binding in the same statement.
      expect(sql).toContain('where user_id = $1');
      expect(params.slice(0, 2)).toEqual(['user-owner', organizationId]);

      const body = await parsedBody(res);
      expect(body.items[0]).toEqual({
        id: FILE_ID,
        file_name: 'lighthouse notes.txt',
        mime_type: 'text/plain',
        kind: 'file',
        byte_count: 412,
        uri: `/api/projects/${PROJECT_ID}/knowledge-files/${FILE_ID}`,
        surface: 'file',
        previewable: true,
        origin: 'uploaded',
        source_surface: 'web',
        provider: null,
        model: null,
        prompt: null,
        created_at: '2026-12-09T10:00:00.000Z',
        updated_at: '2026-12-09T10:05:00.000Z',
        conversation_id: null,
        source: 'project',
        project: { id: PROJECT_ID, name: 'Garden' },
      });
      expect(body.items[1]).toMatchObject({ id: ASSET_ID, source: 'library' });
    });

    it('lists a project picture as an image without offering the media thumbnail route', async () => {
      mockQuery.mockImplementation(async (sql: string) =>
        sql.includes(LISTING_MARKER)
          ? [makeProjectRow({ kind: 'image', mime_type: 'image/png', file_name: 'bed.png' })]
          : [],
      );

      const body = await parsedBody(await GET(makeRequest('?source=library,project')));

      expect(body.items[0]).toMatchObject({ kind: 'image', previewable: true });
      expect(body.items[0]?.thumbnail_uri).toBeUndefined();
    });

    it('applies kind and search to project sources with the same bound values', async () => {
      await GET(makeRequest('?source=library,project&kind=file&q=50%25_off'));

      const [sql, params] = listingCall();
      expect(sql).toContain('and kind = any($3::text[])');
      expect(sql).toMatch(/end = any\(\$3::text\[\]\)/);
      expect(sql).toContain(
        "and (f.file_name ilike $4 escape '\\' or p.name ilike $4 escape '\\')",
      );
      expect(params[2]).toEqual(['file']);
      expect(params[3]).toBe('%50\\%\\_off%');
    });

    it('keeps project sources out of the deleted bin, the artifacts tab and the generated filter', async () => {
      for (const query of ['&deleted=true', '&surface=artifact', '&origin=generated']) {
        mockQuery.mockClear();
        await GET(makeRequest(`?source=library,project${query}`));
        const [sql] = listingCall();
        expect(sql, query).not.toContain('project_knowledge_files');
      }
    });

    it('keeps project sources in the uploaded filter and the documents tab', async () => {
      for (const query of ['&origin=uploaded', '&kind=file&surface=file']) {
        mockQuery.mockClear();
        await GET(makeRequest(`?source=library,project${query}`));
        const [sql] = listingCall();
        expect(sql, query).toContain('project_knowledge_files');
      }
    });

    it('can list project sources alone', async () => {
      await GET(makeRequest('?source=project'));
      const [sql] = listingCall();
      expect(sql).toContain('project_knowledge_files');
      expect(sql).not.toContain('from public.media_assets');
    });

    it('answers an empty page without a query when no asked source can hold the filter', async () => {
      const body = await parsedBody(await GET(makeRequest('?source=project&deleted=true')));
      expect(body.items).toEqual([]);
      expect(mockQuery.mock.calls.some(([sql]) => String(sql).includes(LISTING_MARKER))).toBe(
        false,
      );
    });

    it('rejects a source the contract does not define', async () => {
      const res = await GET(makeRequest('?source=library,drive'));
      expect(res.status).toBe(400);
      expect(mockQuery).not.toHaveBeenCalled();
    });

    it('counts the sources of owned projects in the storage breakdown, as the storage meter does', async () => {
      await GET(makeRequest());

      const call = mockQuery.mock.calls.find(([sql]) => String(sql).includes('documents_bytes'));
      const [sql, params] = call as [string, unknown[]];
      expect(sql).toContain('from public.project_knowledge_files k');
      expect(sql).toContain('where p.user_id = $1');
      expect(sql).toContain('and p.organization_id is not distinct from $2::uuid');
      expect(sql).toContain('and k.superseded_at is null');
      expect(params).toEqual(['user-owner', null, MAX_CHAT_ATTACHMENT_BYTES]);
    });

    it('refers to every value it binds, whichever sources are listed', async () => {
      for (const source of ['library', 'project', 'library,project']) {
        mockQuery.mockClear();
        await GET(makeRequest(`?source=${source}&surface=file&kind=file&origin=uploaded&q=notes`));
        const [sql, params] = listingCall();
        const referenced = new Set([...sql.matchAll(/\$(\d+)/g)].map((match) => Number(match[1])));
        expect(
          [...referenced].sort((a, b) => a - b),
          source,
        ).toEqual(params.map((_, index) => index + 1));
      }
    });
  });

  it('reports a failed library read as a server error, not an empty library', async () => {
    mockQuery.mockRejectedValue(new Error('connection terminated'));
    const res = await GET(makeRequest());
    expect(res.status).toBe(500);
  });
});
