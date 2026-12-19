import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createHmac } from 'crypto';
type ScanModule0 = typeof import('next/server');
type ScanModule1 = typeof import('@agiworkforce/types');

vi.mock('server-only', () => ({}));

// The route hands its background work to `next/server` `after`, which throws
// unless it is called inside a request scope. These tests invoke the handler
// directly, with no framework around it. The no-op keeps the behaviour the
// assertions below depend on: `processReview()` is started eagerly as the
// argument, so the work still runs.
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  after: (task: unknown) => {
    void task;
  },
}));

vi.mock('@shared/utils/env', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule6>()),
  requireEnv: (_key: string) => '',
  getOptionalEnv: (_key: string) => undefined,
}));

const { mockLogger } = vi.hoisted(() => ({
  mockLogger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule5>()),
  logger: mockLogger,
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule4>()),
  withRateLimit: vi.fn().mockResolvedValue(null),
}));
vi.mock('@agiworkforce/types', async () => {
  const actual = await vi.importActual<ScanModule1>('@agiworkforce/types');
  return {
    ...actual,
    getTaskModelForProvider: () => 'fixture-model',
    getProviderDefaultModel: () => 'fixture-model',
  };
});

process.env['ANTHROPIC_API_KEY'] = 'sk-ant-test';

const { mockPostReview, mockReviewPullRequestDiff, mockGetSubscription, mockListReviewComments } =
  vi.hoisted(() => ({
    mockPostReview: vi.fn().mockResolvedValue(undefined),
    mockReviewPullRequestDiff: vi.fn(),
    mockGetSubscription: vi.fn(),
    mockListReviewComments: vi.fn(),
  }));
const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

const mockNeonQuery = vi.fn();
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule3>()),
  getNeonDb: vi.fn(() => ({
    query: (...args: unknown[]) => mockNeonQuery(...args),
    execute: vi.fn().mockResolvedValue(1),
    transaction: vi.fn((fn: (db: unknown) => unknown) => fn({})),
    withUser: vi.fn(() => ({})),
    dispose: vi.fn(),
  })),
}));

const { WEBHOOK_SECRET, hoistedCreateHmac } = vi.hoisted(() => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const cryptoMod = require('node:crypto') as typeof import('node:crypto');
  return { WEBHOOK_SECRET: 'test-webhook-secret', hoistedCreateHmac: cryptoMod.createHmac };
});
vi.mock('@/lib/github-app', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule2>()),
  listPrReviewCommentBodies: (...args: unknown[]) => mockListReviewComments(...args),
  postPrReview: (...args: unknown[]) => mockPostReview(...args),
  GITHUB_WEBHOOK_SECRET: WEBHOOK_SECRET,
  verifyGitHubWebhookSignature: (body: string, sig: string, secret: string) => {
    const expected = 'sha256=' + hoistedCreateHmac('sha256', secret).update(body).digest('hex');
    return sig === expected;
  },
  getInstallationAccessToken: async () => 'ghs_token_abc',
  getPrReviewSnapshot: async () => ({
    diff: '+ added line',
    truncated: false,
    headSha: 'a'.repeat(40),
  }),
  getPrHeadSha: async () => 'a'.repeat(40),
  postIssueComment: vi.fn(async () => undefined),
  getGitHubIssue: vi.fn(async () => null),
  getGitHubPullRequestForTask: vi.fn(async () => null),
  listGitHubFailedChecks: vi.fn(async () => []),
}));

vi.mock('@/lib/managed-compute-gate', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule1>()),
  isManagedComputePrivateBetaEnabled: () => true,
}));

// The Code gate itself is covered in webhook/__tests__/actor-gates.test.ts;
// here it admits the installing account on a plan that includes Code.
vi.mock('@/lib/services/github-code-access', async (importOriginal) => {
  const { agiCodeMinimumPlan } = await vi.importActual<ScanModule1>('@agiworkforce/types');
  return {
    ...(await importOriginal<GitHubCodeAccessModule>()),
    authorizeGitHubCodeWork: async () => ({
      allowed: true,
      planTier: agiCodeMinimumPlan() ?? 'enterprise',
      organizationId: null,
    }),
  };
});

vi.mock('@/lib/services/subscription-service', () => ({
  SubscriptionService: {
    getSubscription: (...args: unknown[]) => mockGetSubscription(...args),
  },
}));

vi.mock('@/lib/code-review/pipeline', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  reviewPullRequestDiff: (...args: unknown[]) => mockReviewPullRequestDiff(...args),
  reviewCoverageIsPartial: () => false,
  reviewLineComments: () => [],
  reviewSummaryBody: () => '## AGI Code Review\n\nNo correctness or security defect found.',
}));

import { POST } from '@/app/api/github/webhook/route';

function sign(body: string): string {
  return 'sha256=' + createHmac('sha256', WEBHOOK_SECRET).update(body).digest('hex');
}

function makeWebhookRequest(payload: unknown, overrideSig?: string): NextRequest {
  const body = JSON.stringify(payload);
  return new NextRequest('http://localhost/api/github/webhook', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-github-event': 'issue_comment',
      'x-hub-signature-256': overrideSig ?? sign(body),
    },
    body,
  });
}

const VALID_PAYLOAD = {
  action: 'created',
  comment: { body: '@agi-workforce please review', author_association: 'COLLABORATOR' },
  sender: { type: 'User', login: 'contributor' },
  issue: { number: 1, pull_request: {} },
  installation: { id: 42 },
  repository: { full_name: 'owner/repo' },
};

async function waitForBackground(): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 250));
}

describe('RT-05: GitHub webhook uses Neon DB in background task', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Only the installation lookup finds a row: no attempt is in flight and the
    // monthly count is zero, so the review runs.
    mockNeonQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('from github_installations')) {
        return [
          {
            user_id: 'user-1',
            pr_review_enabled: true,
            review_model: null,
            verified_repositories: ['owner/repo'],
            writable_repositories: ['owner/repo'],
          },
        ];
      }
      if (sql.includes('insert into github_pr_review_attempts')) return [{ id: 'attempt-1' }];
      return [];
    });

    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ content: [{ text: 'LGTM - no issues' }] }),
    });
    mockGetSubscription.mockResolvedValue({ plan_tier: 'premium', status: 'active' });
    mockListReviewComments.mockResolvedValue([]);
    mockPostReview.mockResolvedValue(undefined);
    mockReviewPullRequestDiff.mockResolvedValue({
      status: 'no-findings',
      posted: [],
      duplicates: 0,
      fabricated: 0,
      chunks: 1,
      outputTokens: 12,
    });
  });

  it('queries Neon DB for installation lookup in background task', async () => {
    const req = makeWebhookRequest(VALID_PAYLOAD);
    await POST(req);
    await waitForBackground();

    expect(mockNeonQuery).toHaveBeenCalled();
    const [sql] = mockNeonQuery.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('github_installations');
    expect(sql).toMatch(/ownership_verified_at is not null/i);
  });

  it('posts review comment when installation found and pr_review_enabled', async () => {
    const req = makeWebhookRequest(VALID_PAYLOAD);
    await POST(req);
    await waitForBackground();

    expect(mockReviewPullRequestDiff).toHaveBeenCalledOnce();
    expect(mockPostReview).toHaveBeenCalledOnce();
    const callArgs = mockPostReview.mock.calls[0] as unknown[];
    expect(callArgs[4] as string).toContain('AGI Code Review');
  });

  it('posts no comment when a verified installation is not found', async () => {
    mockNeonQuery.mockResolvedValue([]);
    const req = makeWebhookRequest(VALID_PAYLOAD);
    await POST(req);
    await waitForBackground();

    expect(mockPostReview).not.toHaveBeenCalled();
  });

  it('posts no comment when pr_review_enabled = false', async () => {
    mockNeonQuery.mockResolvedValue([
      { user_id: 'user-1', pr_review_enabled: false, review_model: null },
    ]);
    const req = makeWebhookRequest(VALID_PAYLOAD);
    await POST(req);
    await waitForBackground();

    expect(mockPostReview).not.toHaveBeenCalled();
  });

  it('rejects forged webhook (bad HMAC) before background task runs', async () => {
    const req = makeWebhookRequest(VALID_PAYLOAD, 'sha256=deadbeef0000');
    const res = await POST(req);
    expect(res.status).toBe(401);

    await waitForBackground();
    expect(mockNeonQuery).not.toHaveBeenCalled();
    expect(mockPostReview).not.toHaveBeenCalled();
  });

  it('returns 200 immediately (fire-and-forget pattern)', async () => {
    const req = makeWebhookRequest(VALID_PAYLOAD);
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.received).toBe(true);
  });

  it('handles non-existent installation_id gracefully (no-op)', async () => {
    mockNeonQuery.mockResolvedValue([]);
    const req = makeWebhookRequest({ ...VALID_PAYLOAD, installation: { id: 9999 } });
    await POST(req);
    await waitForBackground();

    expect(mockPostReview).not.toHaveBeenCalled();
    expect(mockLogger.error).not.toHaveBeenCalled();
  });
});

type ImportedModule6 = typeof import('@shared/utils/env');
type ImportedModule5 = typeof import('@/lib/logger');
type ImportedModule4 = typeof import('@/lib/rate-limit');
type ImportedModule3 = typeof import('@/lib/server/neon-db');
type ImportedModule2 = typeof import('@/lib/github-app');
type ImportedModule1 = typeof import('@/lib/managed-compute-gate');
type ImportedModule0 = typeof import('@/lib/code-review/pipeline');
type GitHubCodeAccessModule = typeof import('@/lib/services/github-code-access');
