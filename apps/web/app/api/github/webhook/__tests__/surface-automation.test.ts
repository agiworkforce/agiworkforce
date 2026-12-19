import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type NextServerModule = typeof import('next/server');
type PipelineModule = typeof import('@/lib/code-review/pipeline');

vi.mock('server-only', () => ({}));
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<NextServerModule>()),
  after: (task: unknown) => {
    void task;
  },
}));
vi.mock('@shared/utils/env', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule10>()),
  requireEnv: (_key: string) => '',
  getOptionalEnv: (_key: string) => undefined,
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule9>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule8>()),
  withRateLimit: vi.fn().mockResolvedValue(null),
}));

const mocks = vi.hoisted(() => ({
  secret: 'test-webhook-secret',
  query: vi.fn(),
  execute: vi.fn(),
  getPrReviewSnapshot: vi.fn(),
  getPrHeadSha: vi.fn(),
  postPrReview: vi.fn(),
  postIssueComment: vi.fn(),
  reviewPullRequestDiff: vi.fn(),
  computeAsk: vi.fn(),
  hmac: (secret: string, body: string): string => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const cryptoMod = require('node:crypto') as typeof import('node:crypto');
    return 'sha256=' + cryptoMod.createHmac('sha256', secret).update(body).digest('hex');
  },
}));

vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule7>()),
  getNeonDb: () => ({
    query: (...args: unknown[]) => mocks.query(...args),
    execute: (...args: unknown[]) => mocks.execute(...args),
    transaction: vi.fn((fn: (db: unknown) => unknown) => fn({})),
    withUser: vi.fn(() => ({})),
    dispose: vi.fn(),
  }),
}));
vi.mock('@/lib/server/claimed-user-scope-db', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule11>()),
  createClaimedUserScopedDb: () => ({}),
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule5>()),
  resolveEntitlementBundle: async () => ({ plan: 'premium', subscription: null }),
}));
vi.mock('@/lib/services/organization-policy-code-gate', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule4>()),
  assertWorkspaceCodeAccess: async () => ({ allowed: true, code: 'allowed', reason: '' }),
}));
vi.mock('@/lib/services/managed-compute-access', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule3>()),
  evaluateManagedComputeAccess: (...args: unknown[]) => mocks.computeAsk(...args),
}));
vi.mock('@/lib/managed-compute-gate', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule2>()),
  isManagedComputePrivateBetaEnabled: () => true,
}));
vi.mock('@/lib/triggers/trigger-ingest', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule1>()),
  ingestTriggerEvent: async () => [],
}));
vi.mock('@/lib/github-app', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  GITHUB_WEBHOOK_SECRET: mocks.secret,
  verifyGitHubWebhookSignature: (body: string, sig: string, secret: string) =>
    sig === mocks.hmac(secret, body),
  getInstallationAccessToken: async () => 'ghs_token',
  getPrReviewSnapshot: (...args: unknown[]) => mocks.getPrReviewSnapshot(...args),
  getPrHeadSha: (...args: unknown[]) => mocks.getPrHeadSha(...args),
  listPrReviewCommentBodies: async () => [],
  postIssueComment: (...args: unknown[]) => mocks.postIssueComment(...args),
  postPrReview: (...args: unknown[]) => mocks.postPrReview(...args),
  getGitHubIssue: vi.fn(async () => null),
  getGitHubPullRequestForTask: vi.fn(async () => null),
  listGitHubFailedChecks: vi.fn(async () => []),
}));
vi.mock('@/lib/code-review/pipeline', async (importOriginal) => ({
  ...(await importOriginal<PipelineModule>()),
  reviewPullRequestDiff: (...args: unknown[]) => mocks.reviewPullRequestDiff(...args),
}));

import { POST } from '@/app/api/github/webhook/route';

const HEAD = 'a'.repeat(40);

function request(event: string, payload: unknown): NextRequest {
  const body = JSON.stringify(payload);
  return new NextRequest('http://localhost/api/github/webhook', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-github-event': event,
      'x-hub-signature-256': mocks.hmac(mocks.secret, body),
    },
    body,
  });
}

const SYNCHRONIZE = {
  action: 'synchronize',
  installation: { id: 42 },
  repository: { full_name: 'owner/repo' },
  pull_request: { number: 7, draft: false, author_association: 'MEMBER' },
};

const LINKED_INSTALLATION = {
  user_id: 'user-1',
  pr_review_enabled: true,
  review_model: null,
  verified_repositories: ['owner/repo'],
  writable_repositories: ['owner/repo'],
};

/**
 * WEB-SURFACE-ALLOWLIST-UNKNOWN-01: a workspace client allow-list refuses an `api` or `unknown`
 * client, and a webhook delivery is neither: no client is in the loop, so the review asks the
 * workspace policy as `automation` (through the shared GitHub Code gate, `github-code-access.ts`).
 */
describe('an automatic pull request review asks the workspace policy as automation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.computeAsk.mockResolvedValue({ allowed: true, code: 'allowed', reason: '' });
    mocks.execute.mockResolvedValue(1);
    mocks.postPrReview.mockResolvedValue(undefined);
    mocks.getPrHeadSha.mockResolvedValue(HEAD);
    mocks.getPrReviewSnapshot.mockResolvedValue({
      diff: 'diff --git a/a.ts b/a.ts\n@@ -1,1 +1,2 @@\n const a = 1;\n+const b = 2;',
      truncated: false,
      headSha: HEAD,
    });
    mocks.reviewPullRequestDiff.mockResolvedValue({
      status: 'no-findings',
      coverage: {
        diffTruncated: false,
        omittedHunks: 0,
        clippedLines: 0,
        failedCalls: 0,
        omittedFindings: 0,
      },
      posted: [],
      duplicates: 0,
      fabricated: 0,
      chunks: 1,
      outputTokens: 12,
    });
    mocks.query.mockImplementation(async (sql: string) => {
      if (sql.includes('from github_installations')) {
        return [LINKED_INSTALLATION];
      }
      if (sql.includes('count(*)')) return [{ cnt: '0' }];
      if (sql.includes('insert into github_pr_review_attempts')) return [{ id: 'attempt-1' }];
      return [];
    });
  });

  it('names the automation surface, never api or unknown', async () => {
    await POST(request('pull_request', SYNCHRONIZE));
    await vi.waitFor(() => expect(mocks.computeAsk).toHaveBeenCalled());

    // evaluateManagedComputeAccess(db, userId, subscription, surface, scope, feature): the
    // surface it passes on is the one the workspace policy is asked as.
    const [, userId, , surface, , feature] = mocks.computeAsk.mock.calls[0]!;
    expect({ userId, surface, feature }).toEqual({
      userId: 'user-1',
      surface: 'automation',
      feature: 'code',
    });
  });
});

type ImportedModule11 = typeof import('@/lib/server/claimed-user-scope-db');
type ImportedModule10 = typeof import('@shared/utils/env');
type ImportedModule9 = typeof import('@/lib/logger');
type ImportedModule8 = typeof import('@/lib/rate-limit');
type ImportedModule7 = typeof import('@/lib/server/neon-db');
type ImportedModule5 = typeof import('@/lib/services/entitlement-resolution');
type ImportedModule4 = typeof import('@/lib/services/organization-policy-code-gate');
type ImportedModule3 = typeof import('@/lib/services/managed-compute-access');
type ImportedModule2 = typeof import('@/lib/managed-compute-gate');
type ImportedModule1 = typeof import('@/lib/triggers/trigger-ingest');
type ImportedModule0 = typeof import('@/lib/github-app');
