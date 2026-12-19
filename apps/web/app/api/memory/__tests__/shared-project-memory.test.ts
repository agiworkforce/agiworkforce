import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type MemoryContextModule = typeof import('@/lib/services/managed-memory-context-service');
type MemoryWriteModule = typeof import('@/lib/services/memory-write-service');
type EditServiceModule = typeof import('@/lib/services/project-memory-edit-service');
type ManagedComputeAccessModule = typeof import('@/lib/services/managed-compute-access');
type EntitlementModule = typeof import('@/lib/services/entitlement-resolution');

// WEB-SHARED-PROJECT-MEMORY-AND-UPLOAD-01: a memory confined to a project is the
// caller's own row, and chat already admits every member who can read a shared
// project and writes that member's project memory there. Saving or editing it by
// hand must admit the same people: the owner, an editor and a viewer, while a
// member of no share gets the 404 any missing project gets.

const mocks = vi.hoisted(() => ({
  query: vi.fn<(sql: string, params: unknown[]) => Promise<unknown[]>>(),
  write: vi.fn(),
  policy: vi.fn(),
  runEdit: vi.fn(),
  editRoute: vi.fn(),
  computeAccess: vi.fn(),
}));

const CALLER = 'caller-1';
const ORG = '11111111-1111-4111-8111-111111111111';
const PROJECT = '0195f2a8-7c1d-7e3a-9b4f-2a6c8d0e1f23';

vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/cors', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  withCorsRoute: <T>(handler: T) => handler,
  handleCorsPreflightRequest: vi.fn(() => null),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getUserScopedDb: vi.fn(async () => ({
    db: { query: (sql: string, params: unknown[]) => mocks.query(sql, params) },
    userId: CALLER,
    organizationId: ORG,
  })),
}));
vi.mock('@/lib/services/memory-write-service', async (importOriginal) => ({
  ...(await importOriginal<MemoryWriteModule>()),
  assertMemoryWriteAllowed: vi.fn(async () => undefined),
}));
vi.mock('@/lib/services/managed-memory-context-service', async (importOriginal) => ({
  ...(await importOriginal<MemoryContextModule>()),
  writeConsolidatedMemory: mocks.write,
  loadManagedMemoryPolicy: mocks.policy,
}));
vi.mock('@/lib/services/project-memory-edit-service', async (importOriginal) => ({
  ...(await importOriginal<EditServiceModule>()),
  runProjectMemoryEdit: mocks.runEdit,
  resolveProjectMemoryEditRoute: mocks.editRoute,
}));
vi.mock('@/lib/services/managed-compute-access', async (importOriginal) => ({
  ...(await importOriginal<ManagedComputeAccessModule>()),
  evaluateManagedComputeWorkspaceAccess: mocks.computeAccess,
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<EntitlementModule>()),
  resolveEntitledPlanTier: vi.fn(async () => 'free'),
}));

import { POST as saveMemory } from '@/app/api/memory/route';
import { POST as editProjectMemory } from '@/app/api/projects/[id]/memory/edit/route';

type Role = 'owner' | 'editor' | 'viewer' | 'non-member';

/**
 * The project as each role reads it. The owner-only statement the routes used to
 * send (`user_id = $2`, no share) finds the owner alone; the readable scope finds
 * the owner and every member of the share.
 */
function answerAs(role: Role) {
  mocks.query.mockImplementation(async (sql) => {
    if (sql.includes('from user_projects p') && sql.includes('organization_shared_projects')) {
      return role === 'non-member' ? [] : [{ id: PROJECT }];
    }
    if (sql.includes('from user_projects')) {
      return role === 'owner' && /\buser_id = \$2/.test(sql) ? [{ id: PROJECT }] : [];
    }
    throw new Error(`Unexpected SQL: ${sql}`);
  });
}

function saveRequest(): NextRequest {
  return new NextRequest('http://localhost/api/memory', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ content: 'The launch review is on Thursdays', projectId: PROJECT }),
  });
}

function editRequest(): NextRequest {
  return new NextRequest(`http://localhost/api/projects/${PROJECT}/memory/edit`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: 'Remember the launch review is on Thursdays' }),
  });
}

beforeEach(() => {
  mocks.write.mockResolvedValue({
    id: 'memory-1',
    content: 'The launch review is on Thursdays',
    category: null,
    source: 'web',
    pinned: false,
    project_id: PROJECT,
    expires_at: null,
    created_at: '2026-12-13T00:00:00.000Z',
    updated_at: '2026-12-13T00:00:00.000Z',
    outcome: 'created',
    superseded_ids: [],
    superseded_by: null,
  });
  mocks.policy.mockResolvedValue({ enabled: true });
  mocks.computeAccess.mockResolvedValue({
    allowed: true,
    code: 'allowed',
    reason: 'allowed',
    organizationId: ORG,
  });
  mocks.editRoute.mockResolvedValue({ status: 'selected', provider: 'routed', routeId: 'route' });
  mocks.runEdit.mockResolvedValue({ changed: [], removals: [], reply: 'Nothing was changed.' });
});

describe('POST /api/memory with a shared project', () => {
  it.each(['owner', 'editor', 'viewer'] as const)(
    'saves the %s a memory confined to the project',
    async (role) => {
      answerAs(role);

      const response = await saveMemory(saveRequest());

      expect(response.status).toBe(201);
      expect(mocks.write).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ userId: CALLER, projectId: PROJECT, organizationId: ORG }),
      );
    },
  );

  it('answers a member of no share with 404 and saves nothing', async () => {
    answerAs('non-member');

    const response = await saveMemory(saveRequest());

    expect(response.status).toBe(404);
    expect(mocks.write).not.toHaveBeenCalled();
  });
});

describe('POST /api/projects/[id]/memory/edit on a shared project', () => {
  const context = { params: Promise.resolve({ id: PROJECT }) };

  it.each(['owner', 'editor', 'viewer'] as const)(
    'lets the %s change their own memory for the project',
    async (role) => {
      answerAs(role);

      const response = await editProjectMemory(editRequest(), context);

      expect(response.status).toBe(200);
      expect(mocks.runEdit).toHaveBeenCalledWith(
        expect.objectContaining({ userId: CALLER, organizationId: ORG, projectId: PROJECT }),
      );
    },
  );

  it('answers a member of no share with 404 and runs no edit', async () => {
    answerAs('non-member');

    const response = await editProjectMemory(editRequest(), context);

    expect(response.status).toBe(404);
    expect(mocks.runEdit).not.toHaveBeenCalled();
  });
});
