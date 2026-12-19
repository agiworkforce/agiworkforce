// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

/**
 * WEB-CODE-APPROVAL-WORKSPACE-POLICY-01, sibling routes: every Code session
 * route that claims the session and provisions its sandbox answers to the
 * workspace Code switch, as the agent, commit, commands and notebook execute
 * routes already do. Each handler is driven with an access evaluator that
 * refuses only when it is asked about the Code feature, so a route that leaves
 * the feature out is let through and the test fails.
 */

const mocks = vi.hoisted(() => ({
  getUserScopedDb: vi.fn(),
  evaluate: vi.fn(),
  service: vi.fn(),
}));

vi.mock('server-only', () => ({}));
type LoggerOriginalModule = typeof import('@/lib/logger');
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerOriginalModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
type RateLimitOriginalModule = typeof import('@/lib/rate-limit');
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitOriginalModule>()),
  withRateLimit: vi.fn(async () => null),
}));
type CsrfOriginalModule = typeof import('@/lib/csrf');
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfOriginalModule>()),
  requireCsrfToken: vi.fn(async () => null),
}));
type GateOriginalModule = typeof import('@/lib/e2b/gate');
vi.mock('@/lib/e2b/gate', async (importOriginal) => ({
  ...(await importOriginal<GateOriginalModule>()),
  e2bProvisioningReady: vi.fn(() => true),
}));
vi.mock('@/lib/managed-compute-gate', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  isManagedComputePrivateBetaEnabled: vi.fn(() => true),
}));
type RlsDbOriginalModule = typeof import('@/lib/server/rls-db');
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbOriginalModule>()),
  getUserScopedDb: mocks.getUserScopedDb,
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  resolveEntitlementBundle: vi.fn(async () => ({
    subscription: { plan_tier: 'premium', status: 'active' },
    plan: 'premium',
  })),
}));
vi.mock('@/lib/services/managed-compute-access', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  evaluateManagedComputeAccess: mocks.evaluate,
}));
vi.mock('@/lib/services/cloud-code-session-service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  readCloudCodeSessionChanges: mocks.service,
  discardCloudCodeSessionChanges: mocks.service,
  undoCloudCodeTurnFiles: mocks.service,
  listCloudCodeNotebookFiles: mocks.service,
  writeCloudCodeNotebookFile: mocks.service,
  readCloudCodeNotebookFile: mocks.service,
  openCloudCodeSessionPullRequest: mocks.service,
}));

import * as changes from './changes/route';
import * as notebookFiles from './notebook/files/route';
import * as notebookFile from './notebook/files/[...path]/route';
import * as pullRequest from './pull-request/route';

const SESSION_ID = '22222222-2222-4222-8222-222222222222';
const BASE = `http://localhost:3000/api/code/sessions/${SESSION_ID}`;

function upload(): NextRequest {
  const form = new FormData();
  form.set('file', new File(['print(1)'], 'a.py'));
  form.set('path', 'a.py');
  return new NextRequest(`${BASE}/notebook/files`, { method: 'POST', body: form });
}

type Handler = (request: NextRequest, context: { params: Promise<never> }) => Promise<Response>;

const cases: Array<[string, Handler, () => NextRequest, Record<string, unknown>]> = [
  ['GET changes', changes.GET as Handler, () => new NextRequest(`${BASE}/changes`), {}],
  [
    'POST changes (discard)',
    changes.POST as Handler,
    () =>
      new NextRequest(`${BASE}/changes`, {
        method: 'POST',
        body: JSON.stringify({}),
        headers: { 'content-type': 'application/json' },
      }),
    {},
  ],
  [
    'GET notebook files',
    notebookFiles.GET as Handler,
    () => new NextRequest(`${BASE}/notebook/files`),
    {},
  ],
  ['POST notebook files', notebookFiles.POST as Handler, upload, {}],
  [
    'GET one notebook file',
    notebookFile.GET as Handler,
    () => new NextRequest(`${BASE}/notebook/files/a.py`),
    { path: ['a.py'] },
  ],
  [
    'POST pull request (WEB-CODE-PULL-REQUEST-ACCESS-01)',
    pullRequest.POST as Handler,
    () => new NextRequest(`${BASE}/pull-request`, { method: 'POST' }),
    {},
  ],
];

beforeEach(() => {
  mocks.getUserScopedDb.mockResolvedValue({ db: {}, userId: 'user-1', organizationId: null });
  mocks.evaluate.mockImplementation(
    async (_db, _userId, _subscription, _surface, _scope, feature?: string) =>
      feature === 'code'
        ? {
            allowed: false,
            code: 'feature_disabled',
            reason: 'Your workspace administrator has turned off Code.',
          }
        : { allowed: true, code: 'allowed', reason: 'Allowed', organizationId: null },
  );
  mocks.service.mockResolvedValue({});
});

describe('Code session routes answer to the workspace Code switch', () => {
  it.each(cases)(
    '%s is refused when the workspace has turned Code off',
    async (_name, handler, request, params) => {
      const response = await handler(request(), {
        params: Promise.resolve({ sessionId: SESSION_ID, ...params }) as Promise<never>,
      });
      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toMatchObject({
        error: { code: 'feature_disabled' },
      });
      expect(mocks.service).not.toHaveBeenCalled();
    },
  );
});
