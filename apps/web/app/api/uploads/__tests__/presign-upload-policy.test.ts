type OriginalObjectStorageModule = typeof import('@/lib/server/object-storage');
import { createHash } from 'node:crypto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

const {
  mockGetClerkAuthUser,
  mockNeonQuery,
  mockGetPresignedUploadUrl,
  mockGetPresignedPrivateUploadUrl,
  mockResolveActiveOrganizationId,
} = vi.hoisted(() => ({
  mockGetClerkAuthUser: vi.fn(),
  mockNeonQuery: vi.fn(),
  mockGetPresignedUploadUrl: vi.fn(),
  mockGetPresignedPrivateUploadUrl: vi.fn(),
  mockResolveActiveOrganizationId: vi.fn(),
}));

const mockAdmitAttachmentUpload = vi.hoisted(() => vi.fn(async (_input: unknown) => undefined));
vi.mock('@/lib/server/attachment-allowance', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  admitAttachmentUpload: (input: unknown) => mockAdmitAttachmentUpload(input),
}));

vi.mock('@/app/api/uploads/presign/avatar-allowance', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  admitAvatarUpload: vi.fn(async () => undefined),
}));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn().mockResolvedValue(null) }));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn().mockResolvedValue(null) }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async () => ({
    db: {
      query: (...args: unknown[]) => mockNeonQuery(...args),
      execute: vi.fn().mockResolvedValue(1),
      transaction: vi.fn((fn: (db: unknown) => unknown) => fn({})),
      withUser: vi.fn(() => ({})),
      dispose: vi.fn(),
    },
    userId: (await mockGetClerkAuthUser()).userId,
    organizationId: await mockResolveActiveOrganizationId(),
  })),
}));
vi.mock('@/lib/server/object-storage', async (importOriginal) => ({
  ...(await importOriginal<OriginalObjectStorageModule>()),
  createPrivateObjectWriter: vi.fn(),
  createObjectCleanupPlan: vi.fn(),
  putPrivateObject: vi.fn(async ({ key }: { key: string }) => ({ key })),
  copyPrivateObjectIfUnchanged: vi.fn(),
  isObjectStorageConfigured: vi.fn(() => true),
  isPrivateObjectStorageConfigured: vi.fn(() => true),
  getPresignedUploadUrl: mockGetPresignedUploadUrl,
  getPresignedPrivateUploadUrl: mockGetPresignedPrivateUploadUrl,
  deleteObject: vi.fn(),
  deletePrivateObject: vi.fn(),
  getBoundedObject: vi.fn(),
  getBoundedPrivateObject: vi.fn(),
  StoredObjectTooLargeError: class StoredObjectTooLargeError extends Error {},
}));
vi.mock('@/lib/server/object-storage-runtime', () => ({
  getObjectStore: vi.fn(),
  objectStorageConfig: () => ({ secretAccessKey: 'test-object-storage-secret' }),
}));

import { POST } from '@/app/api/uploads/presign/route';
import {
  CHAT_IMAGE_ATTACHMENT_TOO_LARGE_MESSAGE,
  MAX_CHAT_ATTACHMENT_BYTES,
  MAX_CHAT_IMAGE_ATTACHMENT_BYTES,
  PROJECT_KNOWLEDGE_UPLOAD_PROTOCOL_VERSION,
} from '@agiworkforce/cloud-contracts';
import { attachmentSizeRefusal } from '@/lib/server/attachment-allowance';

const CHECKSUM = createHash('sha256').update('project source bytes').digest('hex');

type PresignBody = {
  kind: 'avatar' | 'knowledge-file' | 'chat-attachment';
  fileName: string;
  mimeType: string;
  byteCount: number;
  projectId?: string;
  uploadProtocolVersion?: number;
  checksumSha256?: string;
};

function presignRequest(body: PresignBody, origin = 'http://localhost:3000'): NextRequest {
  // http://localhost:3000 is the one non-production origin the R2 CORS
  // policy allowlists (see scripts/r2-apply-cors.mjs); any other origin now
  // gets routed through the same-origin chat-attachment or knowledge-file
  // upload proxy instead of a direct presigned URL.
  const authorized: PresignBody =
    body.kind === 'knowledge-file'
      ? {
          uploadProtocolVersion: PROJECT_KNOWLEDGE_UPLOAD_PROTOCOL_VERSION,
          checksumSha256: CHECKSUM,
          ...body,
        }
      : body;
  return new NextRequest(`${origin}/api/uploads/presign`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', origin },
    body: JSON.stringify(authorized),
  });
}

const ALL_KINDS = ['avatar', 'knowledge-file', 'chat-attachment'] as const;

beforeEach(() => {
  mockGetClerkAuthUser.mockResolvedValue({ userId: 'user-abc' });
  mockResolveActiveOrganizationId.mockResolvedValue('11111111-1111-4111-8111-111111111111');
  mockNeonQuery.mockResolvedValue([{ id: 'proj-1' }]);
  mockGetPresignedUploadUrl.mockResolvedValue({
    uploadUrl: 'https://r2.test/signed',
    publicUrl: 'https://cdn.test/object',
  });
  mockGetPresignedPrivateUploadUrl.mockResolvedValue({
    uploadUrl: 'https://r2.test/private-signed',
  });
});

afterEach(() => vi.unstubAllEnvs());

describe('POST /api/uploads/presign · type policy', () => {
  it.each(['development', 'production'])(
    'routes authenticated Chrome extension uploads through the existing proxy in %s',
    async (environment) => {
      vi.stubEnv('VERCEL_ENV', environment);
      const origin =
        environment === 'production' ? 'https://agiworkforce.com' : 'http://localhost:3000';
      const request = presignRequest(
        { kind: 'chat-attachment', fileName: 'fixture.txt', mimeType: 'text/plain', byteCount: 73 },
        origin,
      );
      request.headers.set('Origin', 'chrome-extension://ldfbegeiejcnnmfjlapffgoolhfkamjk');
      const response = await POST(request);
      const body = await response.json();
      expect(response.status).toBe(200);
      expect(body.uploadUrl).toMatch(
        new RegExp(
          `^${origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/api/uploads/chat-attachment/put\\?token=`,
        ),
      );
      expect(mockGetPresignedPrivateUploadUrl).not.toHaveBeenCalled();
      expect(mockGetClerkAuthUser).toHaveBeenCalled();
    },
  );

  it('preserves direct storage for ordinary web origins in production', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    const request = presignRequest(
      { kind: 'chat-attachment', fileName: 'fixture.txt', mimeType: 'text/plain', byteCount: 73 },
      'https://agiworkforce.com',
    );
    request.headers.set('Origin', 'https://agiworkforce.com');
    const response = await POST(request);
    expect(response.status).toBe(200);
    expect((await response.json()).uploadUrl).toBe('https://r2.test/private-signed');
    expect(mockGetPresignedPrivateUploadUrl).toHaveBeenCalledOnce();
  });

  it.each(ALL_KINDS)('refuses to sign an SVG upload for kind=%s', async (kind) => {
    const response = await POST(
      presignRequest({
        kind,
        fileName: 'avatar.svg',
        mimeType: 'image/svg+xml',
        byteCount: 2_048,
        projectId: 'proj-1',
      }),
    );

    expect(response.status).toBe(400);
    expect(mockGetPresignedUploadUrl).not.toHaveBeenCalled();
  });

  it.each(ALL_KINDS)(
    'refuses an SVG that hides its type behind a charset parameter for kind=%s',
    async (kind) => {
      const response = await POST(
        presignRequest({
          kind,
          fileName: 'logo.svg',
          mimeType: 'image/svg+xml; charset=utf-8',
          byteCount: 2_048,
          projectId: 'proj-1',
        }),
      );

      expect(response.status).toBe(400);
      expect(mockGetPresignedUploadUrl).not.toHaveBeenCalled();
    },
  );

  it.each(ALL_KINDS)(
    'refuses SVG bytes relabelled as application/xml for kind=%s',
    async (kind) => {
      const response = await POST(
        presignRequest({
          kind,
          fileName: 'payload.svg',
          mimeType: 'application/xml',
          byteCount: 2_048,
          projectId: 'proj-1',
        }),
      );

      expect(response.status).toBe(400);
      expect(mockGetPresignedUploadUrl).not.toHaveBeenCalled();
    },
  );

  it('still signs a PNG avatar', async () => {
    const response = await POST(
      presignRequest({
        kind: 'avatar',
        fileName: 'me.png',
        mimeType: 'image/png',
        byteCount: 120_000,
      }),
    );

    expect(response.status).toBe(200);
    expect(mockGetPresignedUploadUrl).toHaveBeenCalledTimes(1);
  });

  it('signs a PDF knowledge file only for the private bucket', async () => {
    const response = await POST(
      presignRequest({
        kind: 'knowledge-file',
        fileName: 'spec.pdf',
        mimeType: 'application/pdf',
        byteCount: 900_000,
        projectId: 'proj-1',
      }),
    );

    expect(response.status).toBe(200);
    expect(mockGetPresignedPrivateUploadUrl).toHaveBeenCalledWith(
      expect.objectContaining({
        key: expect.stringMatching(/^knowledge-files\/projects\/proj-1\//),
        contentType: 'application/pdf',
      }),
    );
    expect(mockGetPresignedUploadUrl).not.toHaveBeenCalled();
    expect(mockNeonQuery).toHaveBeenCalledWith(
      expect.stringContaining('organization_id is not distinct from $3::uuid'),
      ['proj-1', 'user-abc', '11111111-1111-4111-8111-111111111111'],
    );
  });

  it('routes a knowledge file through the same-origin proxy off the CORS-safe dev origin', async () => {
    const response = await POST(
      presignRequest(
        {
          kind: 'knowledge-file',
          fileName: 'spec.pdf',
          mimeType: 'application/pdf',
          byteCount: 900_000,
          projectId: 'proj-1',
        },
        'http://localhost:3100',
      ),
    );
    const body = (await response.json()) as {
      uploadUrl: string;
      uploadHeaders: Record<string, string>;
    };

    expect(response.status).toBe(200);
    expect(mockGetPresignedPrivateUploadUrl).not.toHaveBeenCalled();
    expect(body.uploadUrl).toMatch(
      /^http:\/\/localhost:3100\/api\/uploads\/knowledge-file\/put\?token=/,
    );
    expect(body.uploadUrl).not.toContain('key=');
    expect(body.uploadHeaders).toHaveProperty('x-csrf-token');
  });

  it('signs chat attachments only for the private bucket and returns no public locator', async () => {
    const response = await POST(
      presignRequest({
        kind: 'chat-attachment',
        fileName: 'notes.txt',
        mimeType: 'text/plain',
        byteCount: 128,
      }),
    );
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(mockGetPresignedPrivateUploadUrl).toHaveBeenCalledWith(
      expect.objectContaining({
        key: expect.stringMatching(/^chat-attachments\/user-abc\//),
        contentType: 'text/plain',
        contentLength: 128,
      }),
    );
    expect(mockGetPresignedUploadUrl).not.toHaveBeenCalled();
    expect(body).not.toHaveProperty('publicUrl');
  });

  it('refuses the version 1 presign shape, which authorized a key and not its content', async () => {
    const response = await POST(
      new NextRequest('http://localhost:3000/api/uploads/presign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'knowledge-file',
          fileName: 'spec.pdf',
          mimeType: 'application/pdf',
          byteCount: 900_000,
          projectId: 'proj-1',
        }),
      }),
    );

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      error: { code: 'UPLOAD_PROTOCOL_UPGRADE_REQUIRED' },
      requiredUploadProtocolVersion: PROJECT_KNOWLEDGE_UPLOAD_PROTOCOL_VERSION,
    });
    expect(mockGetPresignedPrivateUploadUrl).not.toHaveBeenCalled();
    expect(mockGetPresignedUploadUrl).not.toHaveBeenCalled();
  });

  it('refuses a checksum that is not a sha256 digest', async () => {
    const response = await POST(
      presignRequest({
        kind: 'knowledge-file',
        fileName: 'spec.pdf',
        mimeType: 'application/pdf',
        byteCount: 900_000,
        projectId: 'proj-1',
        checksumSha256: 'not-a-digest',
      }),
    );

    expect(response.status).toBe(400);
    expect(mockGetPresignedPrivateUploadUrl).not.toHaveBeenCalled();
  });

  it('does not sign a knowledge upload for a project outside the active workspace', async () => {
    mockNeonQuery.mockResolvedValueOnce([]);

    const response = await POST(
      presignRequest({
        kind: 'knowledge-file',
        fileName: 'spec.pdf',
        mimeType: 'application/pdf',
        byteCount: 900_000,
        projectId: 'proj-1',
      }),
    );

    expect(response.status).toBe(404);
    expect(mockGetPresignedUploadUrl).not.toHaveBeenCalled();
  });
});

describe('POST /api/uploads/presign · avatar size policy', () => {
  it('refuses an avatar above the avatar cap even though it is under the attachment cap', async () => {
    const response = await POST(
      presignRequest({
        kind: 'avatar',
        fileName: 'huge.png',
        mimeType: 'image/png',
        byteCount: 20 * 1024 * 1024,
      }),
    );

    expect(response.status).toBe(400);
    expect(mockGetPresignedUploadUrl).not.toHaveBeenCalled();
  });

  it('refuses a non-image avatar', async () => {
    const response = await POST(
      presignRequest({
        kind: 'avatar',
        fileName: 'resume.pdf',
        mimeType: 'application/pdf',
        byteCount: 40_000,
      }),
    );

    expect(response.status).toBe(400);
    expect(mockGetPresignedUploadUrl).not.toHaveBeenCalled();
  });

  it.each(ALL_KINDS)('refuses a comma-list type for a %s upload', async (kind) => {
    const response = await POST(
      presignRequest({
        kind,
        fileName: 'me.png',
        mimeType: 'image/png;a=b,text/html',
        byteCount: 120_000,
        ...(kind === 'knowledge-file' ? { projectId: 'proj-1' } : {}),
      }),
    );

    expect(response.status).toBe(400);
    expect(mockGetPresignedUploadUrl).not.toHaveBeenCalled();
    expect(mockGetPresignedPrivateUploadUrl).not.toHaveBeenCalled();
  });

  it('binds the canonical avatar type, not the parameters the caller sent', async () => {
    const response = await POST(
      presignRequest({
        kind: 'avatar',
        fileName: 'me.png',
        mimeType: 'Image/PNG; a=b',
        byteCount: 120_000,
      }),
    );

    expect(response.status).toBe(200);
    expect(mockGetPresignedUploadUrl).toHaveBeenCalledWith(
      expect.objectContaining({ contentType: 'image/png' }),
    );
    expect((await response.json()).uploadHeaders['Content-Type']).toBe('image/png');
  });
});

describe('POST /api/uploads/presign · chat attachment size', () => {
  beforeEach(() => {
    mockAdmitAttachmentUpload.mockImplementation(async (input: unknown) => {
      const { kind, byteCount, mimeType } = input as {
        kind: 'chat-attachment' | 'knowledge-file';
        byteCount: number;
        mimeType?: string;
      };
      const refusal = attachmentSizeRefusal('premium', kind, byteCount, mimeType);
      if (refusal) throw refusal;
    });
  });

  afterEach(() => mockAdmitAttachmentUpload.mockImplementation(async () => undefined));

  const chatFile = (mimeType: string, fileName: string, byteCount: number) =>
    POST(presignRequest({ kind: 'chat-attachment', fileName, mimeType, byteCount }));

  it('signs a document at the chat limit and refuses one byte more', async () => {
    const admitted = await chatFile('application/pdf', 'report.pdf', MAX_CHAT_ATTACHMENT_BYTES);
    expect(admitted.status).toBe(200);
    expect(mockGetPresignedPrivateUploadUrl).toHaveBeenCalledTimes(1);

    const refused = await chatFile('application/pdf', 'report.pdf', MAX_CHAT_ATTACHMENT_BYTES + 1);
    expect(refused.status).toBeGreaterThanOrEqual(400);
    expect(mockGetPresignedPrivateUploadUrl).toHaveBeenCalledTimes(1);
  });

  it('holds an image to the image ceiling, below the document limit', async () => {
    expect(MAX_CHAT_IMAGE_ATTACHMENT_BYTES).toBeLessThan(MAX_CHAT_ATTACHMENT_BYTES);
    const admitted = await chatFile('image/png', 'photo.png', MAX_CHAT_IMAGE_ATTACHMENT_BYTES);
    expect(admitted.status).toBe(200);

    const refused = await chatFile('image/png', 'photo.png', MAX_CHAT_IMAGE_ATTACHMENT_BYTES + 1);
    expect(refused.status).toBe(413);
    const body = (await refused.json()) as { error?: { message?: string } };
    expect(body.error?.message).toBe(CHAT_IMAGE_ATTACHMENT_TOO_LARGE_MESSAGE);
    expect(mockGetPresignedPrivateUploadUrl).toHaveBeenCalledTimes(1);
  });
});
