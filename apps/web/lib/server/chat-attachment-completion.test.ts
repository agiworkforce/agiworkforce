import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule9>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const mocks = vi.hoisted(() => ({
  insertMediaAsset: vi.fn(),
  getMediaAssetByStoragePathname: vi.fn(),
  getMediaAssetByContentHash: vi.fn(),
  getBoundedPrivateObject: vi.fn(),
  headPrivateObject: vi.fn(),
  extendUploadScan: vi.fn(),
}));

vi.mock('@/lib/server/object-storage', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule8>()),
  deletePrivateObject: vi.fn(async () => undefined),
  putPrivateObject: vi.fn(async () => undefined),
  getBoundedPrivateObject: mocks.getBoundedPrivateObject,
  headPrivateObject: mocks.headPrivateObject,
  StoredObjectTooLargeError: class StoredObjectTooLargeError extends Error {},
}));
vi.mock('@/lib/server/media-assets', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule7>()),
  insertMediaAsset: mocks.insertMediaAsset,
  getMediaAssetByStoragePathname: mocks.getMediaAssetByStoragePathname,
  getMediaAssetByContentHash: mocks.getMediaAssetByContentHash,
}));
vi.mock('@/lib/server/media-storage', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule6>()),
  sealedChatAttachmentPathname: (key: string) => `${key}.sealed`,
}));
vi.mock('@/lib/server/file-storage', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule5>()),
  assertFileStorageAvailable: vi.fn(),
}));
vi.mock('@/lib/server/product-analytics', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule4>()),
  trackProductAnalyticsEvent: vi.fn(),
}));
vi.mock('@/lib/server/upload-signing', () => ({
  readSignedUploadClaims: vi.fn(),
  signUploadClaims: vi.fn(),
}));
vi.mock('@/lib/security/upload-scan', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule3>()),
  scanUploadBytes: vi.fn(async () => ({ ok: true, findings: [] })),
  uploadFindingRejects: vi.fn(() => false),
  uploadRefusalMessage: vi.fn(() => 'refused'),
}));
vi.mock('@/lib/security/inline-upload-scan', () => ({
  extendUploadScan: mocks.extendUploadScan,
}));
vi.mock('@/lib/security/outbound-content-inspection', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule2>()),
  inspectOutboundContent: vi.fn(async () => ({ action: 'allowed' })),
}));
vi.mock('@/lib/services/organization-policy-gate', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule1>()),
  resolveSecretHandlingPolicy: vi.fn(async () => ({ mode: 'allow' })),
}));
vi.mock('@/lib/moderation', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  matchDenylistedUpload: vi.fn(() => ({ matched: false, sha256: 'a'.repeat(64) })),
  recordModerationEvent: vi.fn(),
}));

import { inspectOutboundContent } from '@/lib/security/outbound-content-inspection';
import { damagedIdatPng } from '@/app/api/llm/v1/chat/completions/lib/__fixtures__/damaged-idat-png';
import { deletePrivateObject, putPrivateObject } from '@/lib/server/object-storage';
import { assertFileStorageAvailable } from '@/lib/server/file-storage';
import { scanUploadBytes } from '@/lib/security/upload-scan';
import {
  completeChatAttachmentUpload,
  resolveTemporaryChatUpload,
} from './chat-attachment-completion';

const USER_ID = 'user-1';
const CONVERSATION_ID = '11111111-1111-4111-8111-111111111111';

function dbReturning(rows: Record<string, unknown>[]): {
  db: DatabaseAdapter;
  query: ReturnType<typeof vi.fn>;
} {
  const query = vi.fn(async () => rows);
  return { db: { query } as unknown as DatabaseAdapter, query };
}

function complete(db: DatabaseAdapter, conversationId?: string) {
  return completeChatAttachmentUpload({
    db,
    userId: USER_ID,
    organizationId: null,
    sourceSurface: 'web',
    analyticsSurface: 'web',
    storageKey: `chat-attachments/${USER_ID}/notes.txt`,
    fileName: 'notes.txt',
    mimeType: 'text/plain',
    byteCount: 5,
    ...(conversationId ? { conversationId } : {}),
  });
}

function insertedParams(): Record<string, unknown> {
  return mocks.insertMediaAsset.mock.calls[0]![0] as Record<string, unknown>;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getBoundedPrivateObject.mockResolvedValue({
    data: Buffer.from('hello'),
    contentType: 'text/plain',
    etag: 'etag-1',
  });
  mocks.getMediaAssetByStoragePathname.mockResolvedValue(null);
  mocks.getMediaAssetByContentHash.mockResolvedValue(null);
  mocks.insertMediaAsset.mockResolvedValue('asset-1');
  mocks.extendUploadScan.mockImplementation(async (head: unknown) => head);
  mocks.headPrivateObject.mockResolvedValue({ contentLength: 5 });
});

describe('completeChatAttachmentUpload conversation provenance', () => {
  it('records the owned conversation the file was uploaded into', async () => {
    const { db } = dbReturning([{ id: CONVERSATION_ID, is_temporary: false }]);

    await complete(db, CONVERSATION_ID);

    expect(insertedParams()).toMatchObject({
      conversationId: CONVERSATION_ID,
      temporaryChat: false,
    });
  });

  it('records the conversation of a temporary chat and keeps the file temporary', async () => {
    const { db } = dbReturning([{ id: CONVERSATION_ID, is_temporary: true }]);

    await complete(db, CONVERSATION_ID);

    expect(insertedParams()).toMatchObject({
      conversationId: CONVERSATION_ID,
      temporaryChat: true,
    });
  });

  it('records no conversation that the account does not own', async () => {
    const { db } = dbReturning([]);

    await complete(db, CONVERSATION_ID);

    expect(insertedParams()).not.toHaveProperty('conversationId');
  });

  it('refuses the upload when the lookup fails rather than registering a kept file', async () => {
    const db = {
      query: vi.fn(async () => {
        throw new Error('database unavailable');
      }),
    } as unknown as DatabaseAdapter;

    await expect(complete(db, CONVERSATION_ID)).rejects.toMatchObject({ statusCode: 503 });

    expect(mocks.insertMediaAsset).not.toHaveBeenCalled();
    expect(mocks.getMediaAssetByContentHash).not.toHaveBeenCalled();
  });

  it('keeps the declared temporary flag when the owned conversation is not found', async () => {
    const { db } = dbReturning([]);

    await completeChatAttachmentUpload({
      db,
      userId: USER_ID,
      organizationId: null,
      sourceSurface: 'web',
      analyticsSurface: 'web',
      storageKey: `chat-attachments/${USER_ID}/notes.txt`,
      fileName: 'notes.txt',
      mimeType: 'text/plain',
      byteCount: 5,
      conversationId: CONVERSATION_ID,
      temporary: true,
    });

    expect(insertedParams()).toMatchObject({ temporaryChat: true });
    expect(insertedParams()).not.toHaveProperty('conversationId');
  });

  it('records no conversation for an upload made before a chat exists', async () => {
    const { db, query } = dbReturning([]);

    await complete(db);

    expect(query).not.toHaveBeenCalled();
    expect(insertedParams()).not.toHaveProperty('conversationId');
  });
});

describe('completeChatAttachmentUpload inspection past the head', () => {
  const { db } = dbReturning([]);

  it('reads the scan that follows the head over the stored bytes and the declared name and type', async () => {
    await complete(db);

    const [head, bytes, declared] = mocks.extendUploadScan.mock.calls[0]!;
    expect(head).toEqual({ ok: true, findings: [] });
    expect(Buffer.from(bytes as Uint8Array).toString()).toBe('hello');
    expect(declared).toEqual({ fileName: 'notes.txt', mimeType: 'text/plain' });
  });

  it('purges the upload and refuses it when that scan finds a credential', async () => {
    mocks.extendUploadScan.mockResolvedValue({
      ok: false,
      findings: [{ code: 'credential_material', detail: 'Stripe live secret key at byte 300000' }],
    });

    await expect(complete(db)).rejects.toMatchObject({ statusCode: 400 });

    expect(deletePrivateObject).toHaveBeenCalled();
    expect(mocks.insertMediaAsset).not.toHaveBeenCalled();
  });

  it('hands what that scan reports without refusing to the workspace data policy', async () => {
    mocks.extendUploadScan.mockResolvedValue({
      ok: true,
      findings: [{ code: 'credential_material', detail: 'High-entropy string at byte 300000' }],
    });

    await complete(db);

    expect(inspectOutboundContent).toHaveBeenCalledWith(
      expect.objectContaining({
        priorFindings: [
          expect.objectContaining({ scanner: 'upload_scan', name: 'credential_material' }),
        ],
      }),
    );
  });
});

describe('resolveTemporaryChatUpload', () => {
  function resolve(
    db: DatabaseAdapter,
    over: { conversationId?: string; temporary?: boolean; organizationId?: string | null } = {},
  ) {
    return resolveTemporaryChatUpload({
      db,
      userId: USER_ID,
      organizationId: over.organizationId ?? null,
      ...(over.conversationId ? { conversationId: over.conversationId } : {}),
      ...(over.temporary === undefined ? {} : { temporary: over.temporary }),
    });
  }

  it('answers the owned conversation and whether it is temporary', async () => {
    const { db, query } = dbReturning([{ id: CONVERSATION_ID, is_temporary: true }]);

    expect(await resolve(db, { conversationId: CONVERSATION_ID })).toEqual({
      temporary: true,
      conversationId: CONVERSATION_ID,
    });
    expect(query.mock.calls[0]![1]).toEqual([CONVERSATION_ID, USER_ID, null]);
  });

  it('answers no conversation for an id the account does not own, keeping the declared flag', async () => {
    const { db } = dbReturning([]);

    expect(await resolve(db, { conversationId: CONVERSATION_ID, temporary: true })).toEqual({
      temporary: true,
      conversationId: null,
    });
  });

  it('answers no conversation, and asks nothing, before a chat exists', async () => {
    const { db, query } = dbReturning([]);

    expect(await resolve(db)).toEqual({ temporary: false, conversationId: null });
    expect(query).not.toHaveBeenCalled();
  });

  it('refuses when the lookup fails', async () => {
    const db = {
      query: vi.fn(async () => {
        throw new Error('database unavailable');
      }),
    } as unknown as DatabaseAdapter;

    await expect(resolve(db, { conversationId: CONVERSATION_ID })).rejects.toMatchObject({
      statusCode: 503,
    });
  });
});

type ImportedModule9 = typeof import('@/lib/logger');
type ImportedModule8 = typeof import('@/lib/server/object-storage');
type ImportedModule7 = typeof import('@/lib/server/media-assets');
type ImportedModule6 = typeof import('@/lib/server/media-storage');
type ImportedModule5 = typeof import('@/lib/server/file-storage');
type ImportedModule4 = typeof import('@/lib/server/product-analytics');
type ImportedModule3 = typeof import('@/lib/security/upload-scan');
type ImportedModule2 = typeof import('@/lib/security/outbound-content-inspection');
type ImportedModule1 = typeof import('@/lib/services/organization-policy-gate');
type ImportedModule0 = typeof import('@/lib/moderation');

describe('completeChatAttachmentUpload, an image whose pixel data does not decode', () => {
  const { db } = dbReturning([]);

  function completeImage(data: Buffer) {
    mocks.getBoundedPrivateObject.mockResolvedValue({
      data,
      contentType: 'image/png',
      etag: 'etag-1',
    });
    return completeChatAttachmentUpload({
      db,
      userId: USER_ID,
      organizationId: null,
      sourceSurface: 'web',
      analyticsSurface: 'web',
      storageKey: `chat-attachments/${USER_ID}/QA-1209-shapes.png`,
      fileName: 'QA-1209-shapes.png',
      mimeType: 'image/png',
      byteCount: data.byteLength,
    });
  }

  it('refuses it by name and keeps nothing', async () => {
    await expect(completeImage(damagedIdatPng())).rejects.toMatchObject({
      statusCode: 400,
      message: 'QA-1209-shapes.png could not be read as an image.',
    });
    expect(deletePrivateObject).toHaveBeenCalled();
    expect(mocks.insertMediaAsset).not.toHaveBeenCalled();
  });

  it('keeps an image that decodes', async () => {
    const { default: sharp } = await import('sharp');
    const picture = await sharp({
      create: { width: 40, height: 30, channels: 4, background: { r: 200, g: 0, b: 0, alpha: 1 } },
    })
      .png()
      .toBuffer();

    await completeImage(picture);

    expect(mocks.insertMediaAsset).toHaveBeenCalled();
  });
});

describe('completeChatAttachmentUpload reuse of a file already held', () => {
  const OWN_SEALED = `chat-attachments/${USER_ID}/earlier.txt.sealed`;
  function heldAsset(storagePathname: string | null) {
    return {
      id: 'asset-held',
      userId: USER_ID,
      organizationId: null,
      kind: 'file',
      mimeType: 'text/plain',
      byteSize: 5,
      storageUrl: storagePathname ?? '',
      storagePathname,
      metadata: { filename: 'earlier.txt' },
      conversationId: null,
      deletedAt: null,
    };
  }

  it('reuses the earlier row while its stored object exists, storing nothing new', async () => {
    mocks.getMediaAssetByContentHash.mockResolvedValue(heldAsset(OWN_SEALED));
    const { db } = dbReturning([]);
    const attachment = await complete(db);
    expect(mocks.headPrivateObject).toHaveBeenCalledWith(OWN_SEALED);
    expect(attachment.id).toBe('asset-held');
    expect(putPrivateObject).not.toHaveBeenCalled();
    expect(mocks.insertMediaAsset).not.toHaveBeenCalled();
  });

  it('repairs the earlier row in place when its object is gone, written as a fresh copy is', async () => {
    mocks.getMediaAssetByContentHash.mockResolvedValue(heldAsset(OWN_SEALED));
    mocks.headPrivateObject.mockResolvedValue(null);
    const { db } = dbReturning([]);
    const attachment = await complete(db);
    expect(attachment.id).toBe('asset-held');
    expect(putPrivateObject).toHaveBeenCalledOnce();
    expect(putPrivateObject).toHaveBeenCalledWith({
      key: OWN_SEALED,
      data: Buffer.from('hello'),
      contentType: 'text/plain',
      contentLength: 5,
    });
    expect(mocks.insertMediaAsset).not.toHaveBeenCalled();
    // No row is added, so the quota has nothing new to count.
    expect(assertFileStorageAvailable).not.toHaveBeenCalled();
    expect(deletePrivateObject).toHaveBeenCalled();
  });

  it('runs every check before a repair, and writes nothing when the new bytes fail one', async () => {
    mocks.getMediaAssetByContentHash.mockResolvedValue(heldAsset(OWN_SEALED));
    mocks.headPrivateObject.mockResolvedValue(null);
    vi.mocked(scanUploadBytes).mockResolvedValueOnce({
      ok: false,
      findings: [{ rule: 'test', severity: 'block' }],
    } as unknown as Awaited<ReturnType<typeof scanUploadBytes>>);
    const { db } = dbReturning([]);
    await expect(complete(db)).rejects.toMatchObject({ statusCode: 400 });
    expect(putPrivateObject).not.toHaveBeenCalled();
    expect(mocks.insertMediaAsset).not.toHaveBeenCalled();
  });

  it.each([
    ['another account’s chat attachment path', 'chat-attachments/user-2/earlier.txt.sealed'],
    ['a stored object that is not a chat attachment', 'generated/user-1/image.png'],
    ['a row with no stored path', null],
  ])(
    'never writes into %s; the upload becomes the uploader’s own new asset',
    async (_name, path) => {
      mocks.getMediaAssetByContentHash.mockResolvedValue(heldAsset(path));
      mocks.headPrivateObject.mockResolvedValue(null);
      const { db } = dbReturning([]);
      const attachment = await complete(db);
      expect(attachment.id).toBe('asset-1');
      expect(putPrivateObject).toHaveBeenCalledWith(
        expect.objectContaining({ key: `chat-attachments/${USER_ID}/notes.txt.sealed` }),
      );
      expect(mocks.insertMediaAsset).toHaveBeenCalledOnce();
      expect(assertFileStorageAvailable).toHaveBeenCalledOnce();
    },
  );
});

describe('the content-hash lookup a reuse or repair rests on', () => {
  it('matches only the uploader’s own live rows in the same organization and chat scope', async () => {
    const { getMediaAssetByContentHash: realContentHashLookup } =
      await vi.importActual<typeof import('./media-assets')>('./media-assets');
    const query = vi.fn(async () => []);
    await realContentHashLookup(
      USER_ID,
      'b'.repeat(64),
      'org-1',
      { query } as unknown as Parameters<typeof realContentHashLookup>[3],
      false,
    );
    const [sql, params] = query.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).toMatch(/where user_id = \$1/);
    expect(sql).toMatch(/organization_id is not distinct from \$3::uuid/);
    expect(sql).toMatch(/and deleted_at is null/);
    expect(sql).toMatch(/temporary_chat = case/);
    expect(params.slice(0, 4)).toEqual([USER_ID, 'b'.repeat(64), 'org-1', false]);
  });
});
