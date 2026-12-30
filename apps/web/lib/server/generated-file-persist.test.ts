import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'crypto';

const storeMedia = vi.fn();
const storePagePreviewObject = vi.fn();
const deleteStoredMedia = vi.fn();
const insertMediaAsset = vi.fn();
const recordGeneratedArtifactBytes = vi.fn();
let configured = true;

vi.mock('@/lib/server/media-storage', () => ({
  isGeneratedMediaStorageConfigured: () => configured,
  storeMedia: (...args: unknown[]) => storeMedia(...args),
  storePagePreviewObject: (...args: unknown[]) => storePagePreviewObject(...args),
  deleteStoredMedia: (...args: unknown[]) => deleteStoredMedia(...args),
}));
vi.mock('@/lib/services/infrastructure-cost', async (importOriginal) => ({
  ...(await importOriginal<LibServicesInfrastructureCostModule>()),
  recordGeneratedArtifactBytes: (...args: unknown[]) => recordGeneratedArtifactBytes(...args),
}));
vi.mock('@/lib/server/media-assets', () => ({
  insertMediaAsset: (...args: unknown[]) => insertMediaAsset(...args),
}));
vi.mock('@/lib/server/neon-db', () => ({ getNeonDb: () => ({}) }));

import { logger } from '@/lib/logger';
import {
  persistGeneratedFileBytes,
  generatedFileKind,
  classifyGeneratedFile,
  MAX_GENERATED_FILE_BYTES,
} from './generated-file-persist';
type LibServicesInfrastructureCostModule = typeof import('@/lib/services/infrastructure-cost');

describe('persistGeneratedFileBytes', () => {
  const organizationId = '11111111-1111-4111-8111-111111111111';

  beforeEach(() => {
    configured = true;
    deleteStoredMedia.mockReset().mockResolvedValue(undefined);
    storeMedia.mockReset().mockImplementation(async (p: { data: Buffer }) => ({
      url: 'private-media/file/owner/x.bin',
      pathname: 'private-media/file/owner/x.bin',
      byteSize: p.data.byteLength,
      contentType: 'application/octet-stream',
    }));
    insertMediaAsset.mockReset().mockResolvedValue('asset_9');
  });

  it('keeps writing the wire and metadata key every other surface reads', async () => {
    const outcome = await persistGeneratedFileBytes({
      userId: 'user_1',
      organizationId,
      data: Buffer.from('<html><body>hi</body></html>', 'utf8'),
      mimeType: 'text/html',
      filename: 'index.html',
      provider: 'e2b',
      origin: 'e2b-execution',
    });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.file.surface).toBe('artifact');
    expect(insertMediaAsset).toHaveBeenCalledWith(
      expect.objectContaining({
        // The client surface and the presentation target sit in one payload.
        // This is the pair that used to share a name.
        sourceSurface: 'web',
        metadata: expect.objectContaining({ surface: 'artifact' }),
      }),
      expect.anything(),
    );
  });

  it('persists bytes, catalogs them, and returns a same-origin wire uri + true sha256', async () => {
    const data = Buffer.from('col_a,col_b\n1,2\n3,4\n', 'utf8');
    const expectedHash = createHash('sha256').update(data).digest('hex');

    const outcome = await persistGeneratedFileBytes({
      userId: 'user_1',
      organizationId,
      data,
      mimeType: 'text/csv',
      filename: 'table.csv',
      provider: 'e2b',
      origin: 'e2b-execution',
      model: 'test-model',
    });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.file).toMatchObject({
      id: 'asset_9',
      file_name: 'table.csv',
      mime_type: 'text/csv',
      uri: '/api/files/asset_9',
      byte_count: data.byteLength,
      kind: 'csv',
      checksum_sha256: expectedHash,
      surface: 'file',
      previewable: true,
    });
    expect(insertMediaAsset).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user_1',
        organizationId,
        provider: 'e2b',
        metadata: expect.objectContaining({
          filename: 'table.csv',
          origin: 'e2b-execution',
          checksumSha256: expectedHash,
          surface: 'file',
          previewable: true,
        }),
      }),
      expect.anything(),
    );
  });

  it('stores a table without a cell a spreadsheet would run, whichever tool wrote it', async () => {
    const outcome = await persistGeneratedFileBytes({
      userId: 'user_1',
      organizationId,
      data: Buffer.from('name,change\n=1+1,-2\n', 'utf8'),
      mimeType: 'text/csv',
      filename: 'table.csv',
      provider: 'e2b',
      origin: 'e2b-execution',
    });

    const stored = storeMedia.mock.calls[0]?.[0].data as Buffer;
    expect(stored.toString('utf8')).toBe("name,change\n'=1+1,-2\n");
    expect(outcome.ok && outcome.file.checksum_sha256).toBe(
      createHash('sha256').update(stored).digest('hex'),
    );
  });

  it('keeps admitted organization provenance across an async storage completion', async () => {
    const admittedOrganizationId = '11111111-1111-4111-8111-111111111111';
    const laterOrganizationId = '22222222-2222-4222-8222-222222222222';
    let finishStorage!: (value: {
      url: string;
      pathname: string;
      byteSize: number;
      contentType: string;
    }) => void;
    storeMedia.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishStorage = resolve;
        }),
    );
    const params = {
      userId: 'user_1',
      organizationId: admittedOrganizationId,
      data: Buffer.from('async result'),
      mimeType: 'text/plain',
      filename: 'result.txt',
      provider: 'e2b',
      origin: 'e2b-execution',
    };

    const completion = persistGeneratedFileBytes(params);
    expect(storeMedia).toHaveBeenCalledOnce();
    params.organizationId = laterOrganizationId;
    finishStorage({
      url: 'private-media/file/owner/result.txt',
      pathname: 'private-media/file/owner/result.txt',
      byteSize: params.data.byteLength,
      contentType: params.mimeType,
    });
    await expect(completion).resolves.toMatchObject({ ok: true });

    expect(insertMediaAsset).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: admittedOrganizationId }),
      expect.anything(),
    );
  });

  it('classifies artifact outputs on both the wire and the catalog metadata', async () => {
    const outcome = await persistGeneratedFileBytes({
      userId: 'user_1',
      organizationId: null,
      data: Buffer.from('<html><body>hi</body></html>', 'utf8'),
      mimeType: 'text/html',
      filename: 'page.html',
      provider: 'e2b',
      origin: 'e2b-execution',
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.file.surface).toBe('artifact');
    expect(outcome.file.previewable).toBe(true);
    expect(insertMediaAsset).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({ surface: 'artifact', previewable: true }),
      }),
      expect.anything(),
    );
  });

  it('removes private bytes and fails when the owner-scoped catalog row cannot be written', async () => {
    insertMediaAsset.mockResolvedValue(null);
    const outcome = await persistGeneratedFileBytes({
      userId: 'u',
      organizationId: null,
      data: Buffer.from('x'),
      mimeType: 'image/png',
      filename: 'chart.png',
      provider: 'e2b',
      origin: 'e2b-execution',
    });
    expect(outcome).toEqual({ ok: false, reason: 'storage_error' });
    expect(deleteStoredMedia).toHaveBeenCalledWith('private-media/file/owner/x.bin');
  });

  it('rejects oversized payloads with a typed reason (no storage call)', async () => {
    const outcome = await persistGeneratedFileBytes({
      userId: 'u',
      organizationId: null,
      data: Buffer.alloc(MAX_GENERATED_FILE_BYTES + 1),
      mimeType: 'application/pdf',
      filename: 'huge.pdf',
      provider: 'openai',
      origin: 'code-execution',
    });
    expect(outcome).toEqual({ ok: false, reason: 'too_large' });
    expect(storeMedia).not.toHaveBeenCalled();
  });

  it('reports not_configured without touching storage', async () => {
    configured = false;
    const outcome = await persistGeneratedFileBytes({
      userId: 'u',
      organizationId: null,
      data: Buffer.from('x'),
      mimeType: 'text/plain',
      filename: 'a.txt',
      provider: 'e2b',
      origin: 'e2b-execution',
    });
    expect(outcome).toEqual({ ok: false, reason: 'not_configured' });
    expect(storeMedia).not.toHaveBeenCalled();
  });

  it('reports storage_error when the upload throws (never rejects)', async () => {
    const refused = new AggregateError([new Error('connect ECONNREFUSED 127.0.0.1:9443')]);
    storeMedia.mockRejectedValue(refused);
    const warned = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const outcome = await persistGeneratedFileBytes({
      userId: 'u',
      organizationId: null,
      data: Buffer.from('x'),
      mimeType: 'text/plain',
      filename: 'a.txt',
      provider: 'anthropic',
      origin: 'code-execution',
    });
    expect(outcome).toEqual({ ok: false, reason: 'storage_error' });
    expect(warned).toHaveBeenCalledWith(
      expect.objectContaining({ err: refused }),
      expect.stringContaining('Failed to persist generated file bytes'),
    );
    warned.mockRestore();
  });

  it('removes staged private bytes when the catalog insert throws', async () => {
    insertMediaAsset.mockRejectedValueOnce(new Error('database unavailable'));
    const outcome = await persistGeneratedFileBytes({
      userId: 'u',
      organizationId: null,
      data: Buffer.from('x'),
      mimeType: 'application/pdf',
      filename: 'report.pdf',
      provider: 'e2b',
      origin: 'e2b-execution',
    });

    expect(outcome).toEqual({ ok: false, reason: 'storage_error' });
    expect(deleteStoredMedia).toHaveBeenCalledWith('private-media/file/owner/x.bin');
  });
});

describe('generatedFileKind', () => {
  it('classifies by extension first, then mime', () => {
    expect(generatedFileKind('report.pdf', 'application/pdf')).toBe('pdf');
    expect(generatedFileKind('data.csv', 'text/csv')).toBe('csv');
    expect(generatedFileKind('chart.png', 'image/png')).toBe('image');
    expect(generatedFileKind('notes.md', 'text/markdown')).toBe('markdown');
    expect(generatedFileKind('bundle.zip', 'application/zip')).toBe('archive');
    expect(generatedFileKind('mystery.bin', 'application/octet-stream')).toBe('other');
  });
});

describe('classifyGeneratedFile', () => {
  it('classifies renderable/editable source text as artifact (always previewable)', () => {
    for (const [name, mime] of [
      ['page.html', 'text/html'],
      ['diagram.svg', 'image/svg+xml'],
      ['notes.md', 'text/markdown'],
      ['flow.mmd', 'text/plain'],
      ['flow.mermaid', 'text/plain'],
      ['data.json', 'application/json'],
      ['script.py', 'text/x-python'],
      ['app.tsx', 'application/octet-stream'],
      ['readme.txt', 'text/plain'],
      ['config.yaml', 'application/yaml'],
    ] as const) {
      expect(classifyGeneratedFile(name, mime)).toEqual({
        presentation: 'artifact',
        previewable: true,
      });
    }
  });

  it('classifies download deliverables with inline renderers as previewable files', () => {
    for (const [name, mime] of [
      ['report.pdf', 'application/pdf'],
      ['doc.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
      ['sheet.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
      ['deck.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
      ['table.csv', 'text/csv'],
    ] as const) {
      expect(classifyGeneratedFile(name, mime)).toEqual({
        presentation: 'file',
        previewable: true,
      });
    }
  });

  it('classifies raster images/charts as previewable files, not artifacts (ChatGPT/Claude parity)', () => {
    expect(classifyGeneratedFile('chart.png', 'image/png')).toEqual({
      presentation: 'file',
      previewable: true,
    });
    expect(classifyGeneratedFile('photo.jpg', 'image/jpeg')).toEqual({
      presentation: 'file',
      previewable: true,
    });
  });

  it('classifies svg as artifact even though its mime is image/*', () => {
    expect(classifyGeneratedFile('logo.svg', 'image/svg+xml').presentation).toBe('artifact');
    expect(classifyGeneratedFile('noext-svg', 'image/svg+xml').presentation).toBe('artifact');
  });

  it('classifies archives and unknown binaries as non-previewable files', () => {
    expect(classifyGeneratedFile('bundle.zip', 'application/zip')).toEqual({
      presentation: 'file',
      previewable: false,
    });
    expect(classifyGeneratedFile('mystery.bin', 'application/octet-stream')).toEqual({
      presentation: 'file',
      previewable: false,
    });
  });

  it('falls back to mime for extension-less names (csv beats generic text)', () => {
    expect(classifyGeneratedFile('output', 'text/csv')).toEqual({
      presentation: 'file',
      previewable: true,
    });
    expect(classifyGeneratedFile('output', 'text/plain').presentation).toBe('artifact');
    expect(classifyGeneratedFile('output', 'application/pdf')).toEqual({
      presentation: 'file',
      previewable: true,
    });
  });
});

describe('surface means a client everywhere else, so the classifier does not use the word', () => {
  it('classifies into presentation, not surface', () => {
    const classification = classifyGeneratedFile('index.html', 'text/html');

    expect(classification).toEqual({ presentation: 'artifact', previewable: true });
    expect(Object.keys(classification)).not.toContain('surface');
  });
});

describe('file lineage and versions', () => {
  const organizationId = '11111111-1111-4111-8111-111111111111';
  const conversationId = '22222222-2222-4222-8222-222222222222';

  type PersistDb = NonNullable<Parameters<typeof persistGeneratedFileBytes>[1]>;

  function lineageDb() {
    const query = vi.fn(async (sql: string, _params?: unknown[]) =>
      String(sql).includes('update public.media_assets') ? [{ version: 2 }] : [],
    );
    return { query, client: { query } as unknown as PersistDb };
  }

  beforeEach(() => {
    configured = true;
    deleteStoredMedia.mockReset().mockResolvedValue(undefined);
    storeMedia.mockReset().mockImplementation(async (p: { data: Buffer }) => ({
      url: 'private-media/file/owner/x.bin',
      pathname: 'private-media/file/owner/x.bin',
      byteSize: p.data.byteLength,
      contentType: 'application/octet-stream',
    }));
    insertMediaAsset.mockReset().mockResolvedValue('asset_9');
  });

  it('records a non-null parent_file_id for an export derived from an upload', async () => {
    const db = lineageDb();
    const outcome = await persistGeneratedFileBytes(
      {
        userId: 'user_1',
        organizationId,
        conversationId,
        data: Buffer.from('%PDF-1.7', 'utf8'),
        mimeType: 'application/pdf',
        filename: 'quarterly.pdf',
        provider: 'e2b',
        origin: 'e2b-execution',
        provenance: {
          parentFileId: 'upload_7',
          derivation: 'export',
          generatedByTurnId: 'turn_3',
        },
      },
      db.client,
    );

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.parentFileId).toBe('upload_7');

    const call = db.query.mock.calls.find(([sql]) =>
      String(sql).includes('insert into public.file_lineage'),
    ) as unknown as [string, unknown[]] | undefined;
    expect(call).toBeDefined();
    const params = call![1];
    expect(params[2]).toBe('asset_9');
    expect(params[3]).toBe('upload_7');
    expect(params[3]).not.toBeNull();
    expect(params[4]).toBe('export');
    expect(params[5]).toBe('turn_3');
    expect(params[6]).toBe(conversationId);
  });

  it('writes no lineage edge when the file was not derived from anything', async () => {
    const db = lineageDb();
    await persistGeneratedFileBytes(
      {
        userId: 'user_1',
        organizationId,
        data: Buffer.from('hi', 'utf8'),
        mimeType: 'text/plain',
        filename: 'notes.txt',
        provider: 'e2b',
        origin: 'e2b-execution',
      },
      db.client,
    );

    expect(
      db.query.mock.calls.some(([sql]) => String(sql).includes('insert into public.file_lineage')),
    ).toBe(false);
  });

  it('makes a file that supersedes another the next version of it', async () => {
    const db = lineageDb();
    const outcome = await persistGeneratedFileBytes(
      {
        userId: 'user_1',
        organizationId,
        data: Buffer.from('v2', 'utf8'),
        mimeType: 'text/plain',
        filename: 'notes.txt',
        provider: 'e2b',
        origin: 'e2b-execution',
        provenance: { supersedesFileId: 'asset_1' },
      },
      db.client,
    );

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.version).toBe(2);

    const revision = db.query.mock.calls.find(([sql]) =>
      String(sql).includes('update public.media_assets'),
    ) as unknown as [string, unknown[]] | undefined;
    expect(revision![1]).toEqual(['asset_9', 'asset_1', 'user_1']);
    // A version links only files of the same owner in the same workspace.
    expect(revision![0]).toMatch(/parent\.user_id = \$3/);
    expect(revision![0]).toMatch(
      /parent\.organization_id is not distinct from revised\.organization_id/,
    );
  });

  it('keeps the bytes when the lineage write fails and says so', async () => {
    const query = vi.fn(async (sql: string, _params?: unknown[]) => {
      if (String(sql).includes('insert into public.file_lineage')) {
        throw Object.assign(new Error('relation file_lineage does not exist'), { code: '42P01' });
      }
      return [];
    });
    const db = { query, client: { query } as unknown as PersistDb };

    const outcome = await persistGeneratedFileBytes(
      {
        userId: 'user_1',
        organizationId,
        data: Buffer.from('x', 'utf8'),
        mimeType: 'text/plain',
        filename: 'notes.txt',
        provider: 'e2b',
        origin: 'e2b-execution',
        provenance: { parentFileId: 'upload_7' },
      },
      db.client,
    );

    expect(outcome.ok).toBe(true);
    expect(deleteStoredMedia).not.toHaveBeenCalled();
  });
});

describe('page previews stored beside a generated file', () => {
  const organizationId = '11111111-1111-4111-8111-111111111111';
  const FILE_PATHNAME =
    'private-media/file/0123456789abcdef0123456789abcdef/11111111-1111-4111-8111-111111111111.pdf';
  const previews = {
    data: Buffer.from('pages'),
    record: {
      version: 1 as const,
      contentType: 'image/webp' as const,
      byteSize: 5,
      totalPages: 1,
      sourceSha256: 'a'.repeat(64),
      pages: [{ page: 1, width: 10, height: 10, offset: 0, length: 5 }],
    },
  };

  function persist(withPreviews: boolean) {
    return persistGeneratedFileBytes({
      userId: 'user_1',
      organizationId,
      data: Buffer.from('%PDF-1.7', 'utf8'),
      mimeType: 'application/pdf',
      filename: 'report.pdf',
      provider: 'e2b',
      origin: 'e2b-execution',
      ...(withPreviews ? { pagePreviews: previews } : {}),
    });
  }

  beforeEach(() => {
    configured = true;
    deleteStoredMedia.mockReset().mockResolvedValue(undefined);
    recordGeneratedArtifactBytes.mockReset();
    storePagePreviewObject.mockReset().mockImplementation(async () => ({
      pathname: FILE_PATHNAME.replace(/\.pdf$/, '.pages'),
      byteSize: 5,
    }));
    storeMedia.mockReset().mockImplementation(async (p: { data: Buffer }) => ({
      url: FILE_PATHNAME,
      pathname: FILE_PATHNAME,
      byteSize: p.data.byteLength,
      contentType: 'application/pdf',
    }));
    insertMediaAsset.mockReset().mockResolvedValue('asset_9');
  });

  it('stores the pages next to the file, records them on the same row and counts their bytes', async () => {
    const outcome = await persist(true);

    expect(outcome.ok).toBe(true);
    expect(storePagePreviewObject).toHaveBeenCalledWith({
      pathname: FILE_PATHNAME,
      data: previews.data,
    });
    expect(insertMediaAsset).toHaveBeenCalledWith(
      expect.objectContaining({
        byteSize: 8,
        metadata: expect.objectContaining({ pagePreviews: previews.record }),
      }),
      expect.anything(),
    );
    expect(recordGeneratedArtifactBytes).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user_1', bytes: 5 }),
    );
  });

  it('stores nothing extra for a file that has no previews', async () => {
    const outcome = await persist(false);

    expect(outcome.ok).toBe(true);
    expect(storePagePreviewObject).not.toHaveBeenCalled();
    expect(recordGeneratedArtifactBytes).not.toHaveBeenCalled();
    const metadata = insertMediaAsset.mock.calls[0]![0].metadata as Record<string, unknown>;
    expect(metadata).not.toHaveProperty('pagePreviews');
  });

  it('keeps the file, without a record of pages, when the pages cannot be stored', async () => {
    storePagePreviewObject.mockRejectedValue(new Error('bucket down'));

    const outcome = await persist(true);

    expect(outcome.ok).toBe(true);
    const metadata = insertMediaAsset.mock.calls[0]![0].metadata as Record<string, unknown>;
    expect(metadata).not.toHaveProperty('pagePreviews');
    expect(recordGeneratedArtifactBytes).not.toHaveBeenCalled();
  });

  it('removes the file object, which takes its pages with it, when the catalog row is refused', async () => {
    insertMediaAsset.mockResolvedValue(null);

    const outcome = await persist(true);

    expect(outcome).toEqual({ ok: false, reason: 'storage_error' });
    expect(deleteStoredMedia).toHaveBeenCalledWith(FILE_PATHNAME);
    expect(recordGeneratedArtifactBytes).not.toHaveBeenCalled();
  });
});
