type OriginalObjectStorageModule = typeof import('@/lib/server/object-storage');
type OriginalPermissionModule = typeof import('@/lib/services/organization-permission-service');
import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// WEB-SHARED-PROJECT-EDITOR-SOURCE-WRITES-01 and WEB-SHARED-PROJECT-MEMORY-AND-UPLOAD-01:
// the presign route is the one the web, the phone and the CLI all upload a
// project source through, so an editor must be able to sign and clean up an
// upload there, while a viewer and a non-member see the same 404.

const { mockQuery, mockPermissions, mockPresignPrivate, mockDeleteKnowledgeObject } = vi.hoisted(
  () => ({
    mockQuery: vi.fn<(sql: string, params: unknown[]) => Promise<unknown[]>>(),
    mockPermissions: vi.fn(),
    mockPresignPrivate: vi.fn(),
    mockDeleteKnowledgeObject: vi.fn(),
  }),
);

const CALLER = 'caller-1';
const ORG = '11111111-1111-4111-8111-111111111111';
const PROJECT = '33333333-3333-4333-8333-333333333333';
const CHECKSUM = createHash('sha256').update('project source bytes').digest('hex');

vi.mock('@/lib/server/attachment-allowance', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  admitAttachmentUpload: vi.fn(async () => undefined),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/services/organization-permission-service', async (importOriginal) => ({
  ...(await importOriginal<OriginalPermissionModule>()),
  resolveOrganizationPermissions: mockPermissions,
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getUserScopedDb: vi.fn(async () => ({
    db: { query: (sql: string, params: unknown[]) => mockQuery(sql, params) },
    userId: CALLER,
    organizationId: ORG,
  })),
}));
vi.mock('@/lib/server/object-storage', async (importOriginal) => ({
  ...(await importOriginal<OriginalObjectStorageModule>()),
  isObjectStorageConfigured: vi.fn(() => true),
  isPrivateObjectStorageConfigured: vi.fn(() => true),
  getPresignedUploadUrl: vi.fn(),
  getPresignedPrivateUploadUrl: mockPresignPrivate,
}));
vi.mock('@/lib/server/object-storage-runtime', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getObjectStore: vi.fn(),
  objectStorageConfig: () => ({ secretAccessKey: 'test-object-storage-secret' }),
}));
vi.mock('@/lib/server/project-knowledge-object-storage', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  deleteProjectKnowledgeObject: mockDeleteKnowledgeObject,
}));

import { DELETE, POST } from '@/app/api/uploads/presign/route';
import { PROJECT_KNOWLEDGE_UPLOAD_PROTOCOL_VERSION } from '@agiworkforce/cloud-contracts';

type Role = 'owner' | 'editor' | 'viewer' | 'non-member';

/**
 * Answers the way Postgres would for each role, by the statement's text: the
 * owner query sees only the caller's own row, a member's membership and grants
 * come from the org tables, and the readable scope admits owner and members.
 */
function answerAs(role: Role, options: { archived?: boolean } = {}) {
  const member = role === 'editor' || role === 'viewer';
  mockPermissions.mockResolvedValue(
    new Set(role === 'editor' ? ['content.read', 'content.share'] : ['content.read']),
  );
  mockQuery.mockImplementation(async (sql) => {
    const sharedScope = sql.includes('organization_shared_projects');
    if (sql.includes('from user_projects') && !sharedScope) {
      return role === 'owner' && /\buser_id = \$2/.test(sql) ? [{ id: PROJECT }] : [];
    }
    if (sql.includes('from user_projects p') && sharedScope) {
      return role === 'non-member'
        ? []
        : [
            {
              id: PROJECT,
              user_id: role === 'owner' ? CALLER : 'owner-1',
              is_archived: options.archived === true,
            },
          ];
    }
    if (sql.includes('from public.organization_members')) {
      return member ? [{ organization_id: ORG, role: 'member' }] : [];
    }
    if (sharedScope) {
      if (sql.includes("a.access = 'write'")) {
        return role === 'editor' ? [{ project_id: PROJECT }] : [];
      }
      return member ? [{ project_id: PROJECT }] : [];
    }
    throw new Error(`Unexpected SQL: ${sql}`);
  });
}

function presign(): Promise<Response> {
  return POST(
    new NextRequest('http://localhost:3000/api/uploads/presign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', origin: 'http://localhost:3000' },
      body: JSON.stringify({
        kind: 'knowledge-file',
        fileName: 'notes.pdf',
        mimeType: 'application/pdf',
        byteCount: 2_048,
        projectId: PROJECT,
        uploadProtocolVersion: PROJECT_KNOWLEDGE_UPLOAD_PROTOCOL_VERSION,
        checksumSha256: CHECKSUM,
      }),
    }),
  );
}

function cleanup(): Promise<Response> {
  return DELETE(
    new NextRequest('http://localhost:3000/api/uploads/presign', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', origin: 'http://localhost:3000' },
      body: JSON.stringify({
        kind: 'knowledge-file',
        projectId: PROJECT,
        storageKey: `knowledge-files/projects/${PROJECT}/1797000000000_abcdefghijklm.pdf`,
      }),
    }),
  );
}

beforeEach(() => {
  mockPresignPrivate.mockResolvedValue({ uploadUrl: 'https://r2.test/private-signed' });
  mockDeleteKnowledgeObject.mockResolvedValue(undefined);
});

describe('POST /api/uploads/presign on a shared project', () => {
  it.each(['owner', 'editor'] as const)('signs a source upload for the %s', async (role) => {
    answerAs(role);

    const response = await presign();

    expect(response.status).toBe(200);
    expect(mockPresignPrivate).toHaveBeenCalledWith(
      expect.objectContaining({
        key: expect.stringContaining(`knowledge-files/projects/${PROJECT}/`),
      }),
    );
  });

  it.each(['viewer', 'non-member'] as const)(
    'answers the %s with the same 404 and signs nothing',
    async (role) => {
      answerAs(role);

      const response = await presign();

      expect(response.status).toBe(404);
      expect(mockPresignPrivate).not.toHaveBeenCalled();
    },
  );

  it('refuses an editor on an archived project the way it refuses the owner', async () => {
    answerAs('editor', { archived: true });

    const response = await presign();

    expect(response.status).toBe(409);
    expect(mockPresignPrivate).not.toHaveBeenCalled();
  });
});

describe('DELETE /api/uploads/presign on a shared project', () => {
  it.each(['owner', 'editor'] as const)('removes an unfinished upload for the %s', async (role) => {
    answerAs(role);

    const response = await cleanup();

    expect(response.status).toBe(200);
    expect(mockDeleteKnowledgeObject).toHaveBeenCalledTimes(1);
  });

  it.each(['viewer', 'non-member'] as const)(
    'answers the %s with the same 404 and removes nothing',
    async (role) => {
      answerAs(role);

      const response = await cleanup();

      expect(response.status).toBe(404);
      expect(mockDeleteKnowledgeObject).not.toHaveBeenCalled();
    },
  );
});
