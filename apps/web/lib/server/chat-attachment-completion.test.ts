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
  resolveFileStorageAllowance: vi.fn(),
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
  resolveFileStorageAllowance: mocks.resolveFileStorageAllowance,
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
import { getFileStorageLimitErrorMessage } from '@/lib/services/free-plan-entitlements';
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
  const db = { query } as unknown as DatabaseAdapter;
  Object.assign(db, { transaction: vi.fn(async (fn: (tx: DatabaseAdapter) => unknown) => fn(db)) });
  return { db, query };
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
  mocks.resolveFileStorageAllowance.mockResolvedValue({ planTier: 'premium', limitBytes: null });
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

    expect(query.mock.calls.filter(([sql]) => /from web_conversations/.test(String(sql)))).toEqual(
      [],
    );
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

describe('completeChatAttachmentUpload, storage counted under the storage lock', () => {
  const STORAGE_KEY = `chat-attachments/${USER_ID}/notes.txt`;
  const SEALED_KEY = `${STORAGE_KEY}.sealed`;
  const LIMIT = 10_000;

  // One connection that records every statement, the transaction it ran on
  // and the media insert, in the order they happened.
  function storageDb(
    usedBytes: number,
    conversation: Record<string, unknown> | null = null,
    lockError: Error | null = null,
  ) {
    const events: string[] = [];
    const lockParams: unknown[][] = [];
    const answer = async (on: string, sql: string, params: unknown[] = []) => {
      if (/pg_advisory_xact_lock/.test(sql)) {
        events.push(`${on}:lock`);
        lockParams.push(params);
        if (lockError) throw lockError;
        return [{}];
      }
      if (/from public\.media_assets m/.test(sql)) {
        events.push(`${on}:usage`);
        return [{ total: String(usedBytes) }];
      }
      return conversation ? [conversation] : [];
    };
    const tx = {
      query: vi.fn((sql: string, params?: unknown[]) => answer('tx', sql, params)),
    } as unknown as DatabaseAdapter;
    const transaction = vi.fn(async (fn: (inner: DatabaseAdapter) => unknown) => {
      events.push('begin');
      const result = await fn(tx);
      events.push('commit');
      return result;
    });
    const db = {
      query: vi.fn((sql: string, params?: unknown[]) => answer('db', sql, params)),
      transaction,
    } as unknown as DatabaseAdapter;
    mocks.insertMediaAsset.mockImplementation(async (_asset: unknown, on: unknown) => {
      events.push(on === tx ? 'tx:insert' : 'db:insert');
      return 'asset-1';
    });
    mocks.getMediaAssetByStoragePathname.mockImplementation(
      async (_user: string, _pathname: string, _org: unknown, on: unknown) => {
        if (on === tx) events.push('tx:committed-lookup');
        return null;
      },
    );
    return { db, tx, events, lockParams, transaction };
  }

  beforeEach(() => {
    mocks.resolveFileStorageAllowance.mockResolvedValue({ planTier: 'premium', limitBytes: LIMIT });
  });

  it('takes the lock, then reads usage, then inserts, all on one transaction', async () => {
    const { db, events, lockParams } = storageDb(LIMIT - 5);

    await expect(complete(db)).resolves.toMatchObject({ id: 'asset-1' });

    expect(events).toEqual([
      'begin',
      'tx:lock',
      'tx:committed-lookup',
      'tx:usage',
      'tx:insert',
      'commit',
    ]);
    expect(lockParams).toEqual([[`agi:file-storage:${USER_ID}:personal`]]);
  });

  it('takes the lock and looks for the committed row on a plan with unlimited storage too', async () => {
    mocks.resolveFileStorageAllowance.mockResolvedValue({ planTier: 'ultra', limitBytes: null });
    const { db, events } = storageDb(LIMIT * 10);

    await expect(complete(db)).resolves.toMatchObject({ id: 'asset-1' });

    expect(events).toEqual(['begin', 'tx:lock', 'tx:committed-lookup', 'tx:insert', 'commit']);
  });

  it('answers the row a completion of the same upload committed first while room is left', async () => {
    const { db, events } = storageDb(0);
    mocks.getMediaAssetByStoragePathname
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: 'asset-first',
        mimeType: 'text/plain',
        byteSize: 5,
        metadata: { filename: 'notes.txt' },
      });

    await expect(complete(db)).resolves.toMatchObject({ id: 'asset-first' });

    expect(events).toEqual(['begin', 'tx:lock', 'commit']);
    expect(mocks.insertMediaAsset).not.toHaveBeenCalled();
    expect(deletePrivateObject).not.toHaveBeenCalledWith(SEALED_KEY);
    expect(deletePrivateObject).toHaveBeenCalledWith(STORAGE_KEY);
  });

  it('answers a wait for the lock cut off by its timeout as retryable, keeping the upload', async () => {
    const timedOut = Object.assign(new Error('canceling statement due to lock timeout'), {
      code: '55P03',
    });
    const { db } = storageDb(0, null, timedOut);

    await expect(complete(db)).rejects.toMatchObject({ statusCode: 503 });

    expect(mocks.insertMediaAsset).not.toHaveBeenCalled();
    expect(deletePrivateObject).not.toHaveBeenCalled();
  });

  it('refuses a file the count under the lock no longer has room for, removing only its upload', async () => {
    const { db, events } = storageDb(LIMIT - 4);

    await expect(complete(db)).rejects.toMatchObject({
      statusCode: 400,
      message: getFileStorageLimitErrorMessage('premium', LIMIT),
    });

    expect(events).toEqual(['begin', 'tx:lock', 'tx:committed-lookup', 'tx:usage', 'commit']);
    expect(mocks.insertMediaAsset).not.toHaveBeenCalled();
    expect(deletePrivateObject).not.toHaveBeenCalledWith(SEALED_KEY);
    expect(deletePrivateObject).toHaveBeenCalledWith(STORAGE_KEY);
  });

  it('answers the row a completion of the same upload committed first, never deleting its copy', async () => {
    const { db } = storageDb(LIMIT);
    mocks.getMediaAssetByStoragePathname
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: 'asset-first',
        mimeType: 'text/plain',
        byteSize: 5,
        metadata: { filename: 'notes.txt' },
      });

    await expect(complete(db)).resolves.toMatchObject({ id: 'asset-first' });

    expect(mocks.insertMediaAsset).not.toHaveBeenCalled();
    expect(deletePrivateObject).not.toHaveBeenCalledWith(SEALED_KEY);
    expect(deletePrivateObject).toHaveBeenCalledWith(STORAGE_KEY);
  });

  it('takes no lock and no allowance for a file in a temporary chat, which is not counted', async () => {
    const { db, events, transaction } = storageDb(LIMIT * 10, {
      id: CONVERSATION_ID,
      is_temporary: true,
    });

    await expect(complete(db, CONVERSATION_ID)).resolves.toMatchObject({ id: 'asset-1' });

    expect(transaction).not.toHaveBeenCalled();
    expect(mocks.resolveFileStorageAllowance).not.toHaveBeenCalled();
    expect(events).toEqual(['db:insert']);
  });
});

describe('completeChatAttachmentUpload, a refusal under the storage lock and the sealed copy', () => {
  const STORAGE_KEY = `chat-attachments/${USER_ID}/notes.txt`;
  const SEALED_KEY = `${STORAGE_KEY}.sealed`;
  const LIMIT = 10_000;

  // Object storage and media rows held in memory, so a deletion by one
  // completion is seen by the row another completion committed.
  function storageWorld() {
    const objects = new Map<string, Buffer>([[STORAGE_KEY, Buffer.from('hello')]]);
    const rows: Array<{ id: string; storagePathname: string; temporaryChat: boolean }> = [];
    let reads = 0;
    let releaseFirstInsert: () => void = () => undefined;
    const secondRead = new Promise<void>((resolve) => {
      releaseFirstInsert = resolve;
    });
    mocks.getBoundedPrivateObject.mockImplementation(async (key: string) => {
      const data = objects.get(key);
      reads += 1;
      if (reads === 2) releaseFirstInsert();
      return data ? { data, contentType: 'text/plain', etag: 'etag-1' } : null;
    });
    vi.mocked(putPrivateObject).mockImplementation(async ({ key, data }) => {
      objects.set(key, Buffer.from(data as Uint8Array));
      return { key };
    });
    vi.mocked(deletePrivateObject).mockImplementation(async (key: string) => {
      objects.delete(key);
    });
    mocks.getMediaAssetByStoragePathname.mockImplementation(
      async (_user: string, pathname: string, _org: unknown, _db: unknown, temporary = false) => {
        const row = rows.find(
          (candidate) =>
            candidate.storagePathname === pathname && candidate.temporaryChat === temporary,
        );
        return row
          ? { id: row.id, mimeType: 'text/plain', byteSize: 5, metadata: { filename: 'notes.txt' } }
          : null;
      },
    );
    mocks.insertMediaAsset.mockImplementation(
      async (asset: { storagePathname: string; temporaryChat?: boolean }) => {
        // The first completion inserts only after the second has read the
        // upload, as two requests for one upload key can interleave.
        await secondRead;
        const id = `asset-${rows.length + 1}`;
        rows.push({
          id,
          storagePathname: asset.storagePathname,
          temporaryChat: asset.temporaryChat === true,
        });
        return id;
      },
    );
    return { objects, rows };
  }

  function chatDb(isTemporary: boolean, usedBytes: number): DatabaseAdapter {
    const answer = async (sql: string) => {
      if (/pg_advisory_xact_lock/.test(sql)) return [{}];
      if (/from public\.media_assets m/.test(sql)) return [{ total: String(usedBytes) }];
      if (/from web_conversations/.test(sql)) {
        return [{ id: CONVERSATION_ID, is_temporary: isTemporary }];
      }
      return [];
    };
    const db = { query: vi.fn(answer) } as unknown as DatabaseAdapter;
    Object.assign(db, {
      transaction: vi.fn(async (fn: (tx: DatabaseAdapter) => unknown) => fn(db)),
    });
    return db;
  }

  beforeEach(() => {
    mocks.resolveFileStorageAllowance.mockResolvedValue({ planTier: 'premium', limitBytes: LIMIT });
  });

  it('keeps the sealed copy a temporary chat row of the same upload points at', async () => {
    const { objects, rows } = storageWorld();

    const temporary = complete(chatDb(true, LIMIT), CONVERSATION_ID);
    const kept = complete(chatDb(false, LIMIT), CONVERSATION_ID);

    await expect(temporary).resolves.toMatchObject({ id: 'asset-1' });
    await expect(kept).rejects.toMatchObject({
      statusCode: 400,
      message: getFileStorageLimitErrorMessage('premium', LIMIT),
    });
    expect(rows).toEqual([{ id: 'asset-1', storagePathname: SEALED_KEY, temporaryChat: true }]);
    expect(objects.has(SEALED_KEY)).toBe(true);
    expect(objects.has(STORAGE_KEY)).toBe(false);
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
    const { db } = dbReturning([{ id: 'asset-held' }]);
    const attachment = await complete(db);
    expect(mocks.headPrivateObject).toHaveBeenCalledWith(OWN_SEALED);
    expect(attachment.id).toBe('asset-held');
    expect(putPrivateObject).not.toHaveBeenCalled();
    expect(mocks.insertMediaAsset).not.toHaveBeenCalled();
  });

  it('repairs the earlier row in place when its object is gone, written as a fresh copy is', async () => {
    mocks.getMediaAssetByContentHash.mockResolvedValue(heldAsset(OWN_SEALED));
    mocks.headPrivateObject.mockResolvedValue(null);
    const { db } = dbReturning([{ id: 'asset-held' }]);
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
    // No row is added, so the quota has nothing new to count and no storage lock is taken.
    expect(assertFileStorageAvailable).not.toHaveBeenCalled();
    expect(mocks.resolveFileStorageAllowance).not.toHaveBeenCalled();
    expect(deletePrivateObject).toHaveBeenCalled();
  });

  it('runs every check before a repair, and writes nothing when the new bytes fail one', async () => {
    mocks.getMediaAssetByContentHash.mockResolvedValue(heldAsset(OWN_SEALED));
    mocks.headPrivateObject.mockResolvedValue(null);
    vi.mocked(scanUploadBytes).mockResolvedValueOnce({
      ok: false,
      findings: [{ rule: 'test', severity: 'block' }],
    } as unknown as Awaited<ReturnType<typeof scanUploadBytes>>);
    const { db } = dbReturning([{ id: 'asset-held' }]);
    await expect(complete(db)).rejects.toMatchObject({ statusCode: 400 });
    expect(putPrivateObject).not.toHaveBeenCalled();
    expect(mocks.insertMediaAsset).not.toHaveBeenCalled();
  });

  it('stores the upload as a new asset when the earlier row was discarded meanwhile', async () => {
    mocks.getMediaAssetByContentHash.mockResolvedValue(heldAsset(OWN_SEALED));
    const { db } = dbReturning([]);
    const attachment = await complete(db);
    expect(attachment.id).toBe('asset-1');
    expect(mocks.insertMediaAsset).toHaveBeenCalledOnce();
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
