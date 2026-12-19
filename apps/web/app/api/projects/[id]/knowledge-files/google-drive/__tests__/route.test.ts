type OriginalObjectStorageModule = typeof import('@/lib/server/object-storage');
type OriginalProjectKnowledgeFilesModule = typeof import('@/lib/server/project-knowledge-files');
type OriginalProjectKnowledgeObjectStorageModule =
  typeof import('@/lib/server/project-knowledge-object-storage');
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createError } from '@/lib/errors';
import { getBillingPlanPricing, getPlanMaxAttachmentBytes } from '@agiworkforce/types';

const connectorRelease = vi.hoisted(() => ({ released: true }));
const mockAdmitAttachmentUpload = vi.hoisted(() => vi.fn(async (_input: unknown) => undefined));
const memberPolicy = vi.hoisted(() => ({ assert: vi.fn(async (): Promise<void> => undefined) }));
vi.mock('@/lib/connectors/member-connector-policy', () => ({
  assertMemberConnectorAllowed: memberPolicy.assert,
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  resolveEntitledPlanTier: vi.fn(async () => 'premium'),
}));

vi.mock('@/lib/server/attachment-allowance', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  admitAttachmentUpload: (input: unknown) => mockAdmitAttachmentUpload(input),
}));

vi.mock('@agiworkforce/types', async (importOriginal) => ({
  ...(await importOriginal<TypesModule>()),
  connectorsReleased: () => connectorRelease.released,
}));

type OAuthAccessModule = typeof import('@/lib/connectors/oauth-access');

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => {
  class GoogleDriveFileError extends Error {
    constructor(
      message: string,
      readonly status: number,
    ) {
      super(message);
    }
  }
  return {
    GoogleDriveFileError,
    withRateLimit: vi.fn(),
    requireCsrfToken: vi.fn(),
    getUserScopedDb: vi.fn(),
    isPrivateObjectStorageConfigured: vi.fn(),
    putPrivateObject: vi.fn(),
    resolveConnectorAccessToken: vi.fn(),
    downloadGoogleDriveFile: vi.fn(),
    registerProjectKnowledgeFile: vi.fn(),
    deleteProjectKnowledgeObject: vi.fn(),
  };
});

vi.mock('@/lib/rate-limit', () => ({
  REDIS_OUTAGE_POLICY_ENV: 'AGI_RATE_LIMIT_REDIS_OUTAGE_POLICY',
  acquireManagedTurnSlot: vi.fn(),
  checkRateLimit: vi.fn(),
  clientIpRateLimitIdentifier: vi.fn(),
  getClientIpForRateLimit: vi.fn(),
  isSharedStoreQuotaExhausted: vi.fn(),
  rateLimitConfigs: vi.fn(),
  readManagedTurnSlots: vi.fn(),
  resolveRedisOutagePolicy: vi.fn(),
  resolveTierRateLimit: vi.fn(),
  withRateLimitHandler: vi.fn(),
  withRateLimit: mocks.withRateLimit,
}));
vi.mock('@/lib/csrf', () => ({
  generateCsrfToken: vi.fn(),
  getOrCreateAnonSession: vi.fn(),
  getSessionIdFromRequest: vi.fn(),
  isBearerTokenValid: vi.fn(),
  readCookie: vi.fn(),
  resetCsrfCache: vi.fn(),
  validateCsrfFromRequest: vi.fn(),
  verifyCsrfToken: vi.fn(),
  requireCsrfToken: mocks.requireCsrfToken,
}));
vi.mock('@/lib/logger', () => ({
  PINO_LEVELS: vi.fn(),
  loggerOptions: vi.fn(),
  resolveLogLevel: vi.fn(),
  shouldUsePrettyLogTransport: vi.fn(),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/rls-db', () => ({
  ACTIVE_ORG_HEADER: vi.fn(),
  getCurrentUserRlsDb: vi.fn(),
  getVerifiedBearerUserScopedDb: vi.fn(),
  getUserScopedDb: mocks.getUserScopedDb,
}));
vi.mock('@/lib/server/object-storage', async (importOriginal) => ({
  ...(await importOriginal<OriginalObjectStorageModule>()),
  ObjectStorageTimeoutError: class ObjectStorageTimeoutError extends Error {},
  StoredObjectTooLargeError: class StoredObjectTooLargeError extends Error {},
  copyPrivateObjectIfUnchanged: vi.fn(),
  deleteObject: vi.fn(),
  deletePrivateObject: vi.fn(),
  getBoundedObject: vi.fn(),
  getBoundedPrivateObject: vi.fn(),
  getObject: vi.fn(),
  getObjectStream: vi.fn(),
  getPresignedPrivateDownloadUrl: vi.fn(),
  getPresignedPrivateUploadUrl: vi.fn(),
  getPresignedUploadUrl: vi.fn(),
  getPrivateObject: vi.fn(),
  getPrivateObjectStream: vi.fn(),
  headPrivateObject: vi.fn(),
  isObjectStorageConfigured: vi.fn(),
  objectKeyFromPublicUrl: vi.fn(),
  objectKeyFromStorageUri: vi.fn(),
  publicUrlForKey: vi.fn(),
  putObject: vi.fn(),
  isPrivateObjectStorageConfigured: mocks.isPrivateObjectStorageConfigured,
  putPrivateObject: mocks.putPrivateObject,
}));
vi.mock('@/lib/secure-random', () => ({
  SecureRandomUnavailableError: class SecureRandomUnavailableError extends Error {},
  isSecureRandomAvailable: vi.fn(),
  secureRandomFloat: vi.fn(),
  secureRandomInt: vi.fn(),
  secureToken: vi.fn(),
  secureTokenHex: vi.fn(),
  secureFilenameSegment: () => 'abcdefghijklm',
}));
vi.mock('@/lib/connectors/oauth-access', async (importOriginal) => ({
  ...(await importOriginal<OAuthAccessModule>()),
  disconnectConnectorOAuthGrant: vi.fn(),
  resolveConnectorAccessToken: mocks.resolveConnectorAccessToken,
}));
vi.mock('@/lib/connectors/google-drive-files', () => ({
  GOOGLE_DRIVE_CONNECTOR_ID: 'google-drive',
  GoogleDriveFileError: mocks.GoogleDriveFileError,
  downloadGoogleDriveFile: mocks.downloadGoogleDriveFile,
}));
vi.mock('@/lib/server/project-knowledge-files', async (importOriginal) => ({
  ...(await importOriginal<OriginalProjectKnowledgeFilesModule>()),
  checkProjectKnowledgeCapacity: vi.fn(),
  findReadableProjectKnowledgeFile: vi.fn(),
  findProjectKnowledgeFileByChecksum: vi.fn(),
  projectKnowledgeResponse: vi.fn(),
  readIndexStates: vi.fn(),
  registerProjectKnowledgeFile: mocks.registerProjectKnowledgeFile,
}));
vi.mock('@/lib/server/project-knowledge-object-storage', async (importOriginal) => ({
  ...(await importOriginal<OriginalProjectKnowledgeObjectStorageModule>()),
  assertUploadMatchesAuthorization: vi.fn(),
  createLocalProjectKnowledgeUploadUrl: vi.fn(),
  createProjectKnowledgeUploadAuthorization: vi.fn(),
  getProjectKnowledgeObject: vi.fn(),
  isProjectKnowledgeObjectStorageConfigured: vi.fn(),
  isSealedProjectKnowledgeKey: vi.fn(),
  sealProjectKnowledgeObject: vi.fn(),
  sealedProjectKnowledgeKey: vi.fn(),
  storeLocalProjectKnowledgeUpload: vi.fn(),
  verifyProjectKnowledgeUploadAuthorization: vi.fn(),
  deleteProjectKnowledgeObject: mocks.deleteProjectKnowledgeObject,
}));

const writableProject = vi.hoisted(() => vi.fn());
// Who may write the project is resolved by its own helper, tested with each role
// in [fileId]/__tests__/shared-editor-access.test.ts; here the caller is its owner.
vi.mock('@/lib/server/project-write-access', () => ({
  ARCHIVED_PROJECT_SOURCES_MESSAGE: 'archived',
  selectWritableProject: writableProject,
}));

import { POST } from '../route';

type TypesModule = typeof import('@agiworkforce/types');

const DRIVE_A = 'driveFileAAAA01';
const DRIVE_B = 'driveFileBBBB02';
const db = { query: vi.fn() };

function post(body: unknown) {
  return POST(
    new NextRequest('http://localhost/api/projects/p-1/knowledge-files/google-drive', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: 'p-1' }) },
  );
}

function driveFile(name: string) {
  return {
    fileName: name,
    mimeType: 'application/pdf',
    data: new Uint8Array([1, 2, 3]),
    webViewLink: null,
    version: '7',
  };
}

describe('POST /api/projects/[id]/knowledge-files/google-drive', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.query.mockReset();
    db.query.mockResolvedValueOnce([]);
    writableProject.mockReset().mockResolvedValue({
      id: 'p-1',
      ownerUserId: 'user-1',
      isArchived: false,
      access: 'owner',
    });
    mocks.withRateLimit.mockResolvedValue(null);
    mocks.requireCsrfToken.mockResolvedValue(null);
    mocks.getUserScopedDb.mockResolvedValue({ db, userId: 'user-1', organizationId: 'org-1' });
    mocks.isPrivateObjectStorageConfigured.mockReturnValue(true);
    mocks.resolveConnectorAccessToken.mockResolvedValue({
      status: 'ready',
      accessToken: 'ya29.token',
      accountKey: 'acct-1',
    });
    mocks.putPrivateObject.mockResolvedValue(undefined);
    mocks.deleteProjectKnowledgeObject.mockResolvedValue(undefined);
  });

  it('returns 401 when the caller is not signed in', async () => {
    mocks.getUserScopedDb.mockRejectedValue(createError.unauthorized());

    const response = await post({ fileIds: [DRIVE_A] });

    expect(response.status).toBe(401);
  });

  it('returns the csrf refusal before reading the body', async () => {
    mocks.requireCsrfToken.mockResolvedValue(new Response(null, { status: 403 }));

    const response = await post({ fileIds: [DRIVE_A] });

    expect(response.status).toBe(403);
    expect(db.query).not.toHaveBeenCalled();
  });

  it.each([
    ['malformed json', '{'],
    ['no files', { fileIds: [] }],
    ['a malformed file id', { fileIds: ['../etc'] }],
    [
      'more than ten files',
      { fileIds: Array.from({ length: 11 }, (_, i) => `driveFile${i}xxxxx`) },
    ],
    ['an unknown field', { fileIds: [DRIVE_A], extra: 1 }],
  ])('rejects %s with 400', async (_label, body) => {
    const response = await post(body);

    expect(response.status).toBe(400);
    expect(db.query).not.toHaveBeenCalled();
  });

  it('refuses a project shared with the workspace', async () => {
    db.query.mockReset();
    db.query.mockResolvedValueOnce([{ project_id: 'p-1' }]);

    const response = await post({ fileIds: [DRIVE_A] });

    expect(response.status).toBe(409);
    expect(mocks.resolveConnectorAccessToken).not.toHaveBeenCalled();
  });

  it('returns 404 for a project the caller cannot write, before reading its share', async () => {
    db.query.mockReset();
    writableProject.mockResolvedValue(null);

    const response = await post({ fileIds: [DRIVE_A] });

    expect(response.status).toBe(404);
    expect(writableProject).toHaveBeenCalledWith(
      db,
      { userId: 'user-1', organizationId: 'org-1' },
      'p-1',
    );
    expect(db.query).not.toHaveBeenCalled();
  });

  it('refuses when private object storage is not configured', async () => {
    mocks.isPrivateObjectStorageConfigured.mockReturnValue(false);

    const response = await post({ fileIds: [DRIVE_A] });

    expect(response.status).toBe(503);
    expect(mocks.resolveConnectorAccessToken).not.toHaveBeenCalled();
  });

  it.each([
    ['reauthorization-required', 'google_drive_reconnect_required'],
    ['not-connected', 'google_drive_not_connected'],
  ])('asks the caller to connect Drive when access is %s', async (status, code) => {
    mocks.resolveConnectorAccessToken.mockResolvedValue({ status });

    const response = await post({ fileIds: [DRIVE_A] });

    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe(code);
    expect(mocks.resolveConnectorAccessToken).toHaveBeenCalledWith('user-1', 'google-drive');
    expect(mocks.downloadGoogleDriveFile).not.toHaveBeenCalled();
  });

  it('asks the caller to try again, not to reconnect, when Drive could not be reached', async () => {
    mocks.resolveConnectorAccessToken.mockResolvedValue({ status: 'unreachable' });

    const response = await post({ fileIds: [DRIVE_A] });

    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.error.message).toBe(
      "Couldn't reach Google Drive just now. It is still connected, so try again in a moment.",
    );
    expect(body.error.code).not.toBe('google_drive_reconnect_required');
    expect(mocks.downloadGoogleDriveFile).not.toHaveBeenCalled();
  });

  it('adds each Drive file under the caller scope and reports per-file outcomes', async () => {
    mocks.downloadGoogleDriveFile
      .mockResolvedValueOnce(driveFile('Plan.PDF'))
      .mockRejectedValueOnce(new mocks.GoogleDriveFileError('File is too large.', 413));
    mocks.registerProjectKnowledgeFile.mockResolvedValue({
      status: 'created',
      file: { id: 'kf-1' },
    });

    const response = await post({ fileIds: [DRIVE_A, DRIVE_B] });

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({
      results: [
        { fileId: DRIVE_A, status: 'added', file: { id: 'kf-1' } },
        { fileId: DRIVE_B, status: 'failed', message: 'File is too large.' },
      ],
    });
    expect(mocks.downloadGoogleDriveFile).toHaveBeenCalledWith(
      'ya29.token',
      DRIVE_A,
      getPlanMaxAttachmentBytes('premium'),
      `is too large. ${getBillingPlanPricing('premium').label} accounts can upload files up to ${Math.round(getPlanMaxAttachmentBytes('premium') / (1024 * 1024))} MB each.`,
    );
    expect(mockAdmitAttachmentUpload).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'knowledge-file', byteCount: 3 }),
    );
    const key = mocks.putPrivateObject.mock.calls[0]?.[0].key as string;
    expect(key).toMatch(/^knowledge-files\/projects\/p-1\/\d+_abcdefghijklm\.pdf$/);
    expect(mocks.registerProjectKnowledgeFile).toHaveBeenCalledWith(
      { db, userId: 'user-1', organizationId: 'org-1', projectId: 'p-1' },
      expect.objectContaining({ fileName: 'Plan.PDF', storageUri: key, byteCount: 3 }),
      expect.objectContaining({
        provider: 'google_drive',
        externalId: DRIVE_A,
        uri: `https://drive.google.com/file/d/${DRIVE_A}/view`,
        version: { kind: 'revision', value: '7' },
        accountKey: 'acct-1',
      }),
    );
  });

  it('keeps a file whose scanned text was withheld and passes the notice on', async () => {
    mocks.downloadGoogleDriveFile.mockResolvedValue(driveFile('scan.pdf'));
    mocks.registerProjectKnowledgeFile.mockResolvedValue({
      status: 'created',
      file: { id: 'kf-2' },
      notice: 'Scanned text was not extracted.',
    });

    const response = await post({ fileIds: [DRIVE_A] });

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({
      results: [
        {
          fileId: DRIVE_A,
          status: 'added',
          file: { id: 'kf-2' },
          notice: 'Scanned text was not extracted.',
        },
      ],
    });
    expect(mocks.deleteProjectKnowledgeObject).not.toHaveBeenCalled();
  });

  it('hides unexpected failure detail from the caller', async () => {
    mocks.downloadGoogleDriveFile.mockRejectedValue(new Error('socket hang up at 10.0.0.3'));

    const response = await post({ fileIds: [DRIVE_A] });

    expect(response.status).toBe(422);
    expect((await response.json()).results[0].message).toBe(
      'This file could not be added. Try again.',
    );
  });
});

describe('POST /api/projects/[id]/knowledge-files/google-drive while connectors are coming soon', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    connectorRelease.released = false;
    db.query.mockReset();
    mocks.withRateLimit.mockResolvedValue(null);
    mocks.requireCsrfToken.mockResolvedValue(null);
    mocks.getUserScopedDb.mockResolvedValue({ db, userId: 'user-1', organizationId: 'org-1' });
    mocks.isPrivateObjectStorageConfigured.mockReturnValue(true);
  });
  afterEach(() => {
    connectorRelease.released = true;
  });

  it('refuses before reading the project, the Drive grant or any file', async () => {
    const response = await post({ fileIds: [DRIVE_A] });

    expect(response.status).toBe(403);
    expect(JSON.stringify(await response.json())).toContain('Connectors are coming soon.');
    expect(db.query).not.toHaveBeenCalled();
    expect(mocks.resolveConnectorAccessToken).not.toHaveBeenCalled();
    expect(mocks.downloadGoogleDriveFile).not.toHaveBeenCalled();
    expect(mocks.putPrivateObject).not.toHaveBeenCalled();
  });
});
