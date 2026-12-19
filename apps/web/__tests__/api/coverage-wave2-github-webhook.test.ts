import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createHmac } from 'crypto';
import { NextRequest } from 'next/server';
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

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule4>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule3>()),
  withRateLimit: vi.fn().mockResolvedValue(null),
}));

const mockDbQuery = vi.fn();
const mockDbExecute = vi.fn();
const mockDbTransaction = vi.fn();

vi.mock('@/lib/server/neon-db', () => ({
  getStripeWebhookDb: vi.fn(),
  getNeonDb: vi.fn(() => ({
    query: (...args: unknown[]) => mockDbQuery(...args),
    execute: (...args: unknown[]) => mockDbExecute(...args),
    transaction: (...args: unknown[]) => mockDbTransaction(...args),
  })),
}));

const SECRET = 'test-webhook-secret-abc123';
const REPO_MEMBER_ASSOCIATION = 'OWNER';
const OUTSIDE_ASSOCIATION = 'NONE';

const mockVerifySignature = vi.fn();
const mockGetInstallationAccessToken = vi.fn();
const mockGetPrDiff = vi.fn();
const mockPostIssueComment = vi.fn();

// The installer's active workspace, which the GitHub Code gate resolves when
// the workspace saved no Code controls.
vi.mock('@/lib/services/active-workspace-service', async (importOriginal) => ({
  ...(await importOriginal<ActiveWorkspaceModule>()),
  resolveActiveOrganizationId: async () => null,
}));
vi.mock('@/lib/services/organization-policy-code-gate', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule2>()),
  assertWorkspaceCodeAccess: vi.fn(async () => ({
    allowed: true,
    code: 'allowed',
    reason: '',
    control: null,
    organizationId: null,
  })),
}));
const mockComputePolicy = vi.fn();
vi.mock('@/lib/services/managed-compute-access', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule1>()),
  evaluateManagedComputeAccess: (...args: unknown[]) => mockComputePolicy(...args),
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => {
  const { agiCodeMinimumPlan } = await vi.importActual<ScanModule1>('@agiworkforce/types');
  return {
    ...(await importOriginal<EntitlementResolutionModule>()),
    resolveEntitlementBundle: async () => ({
      plan: agiCodeMinimumPlan() ?? 'enterprise',
      subscription: null,
    }),
  };
});
vi.mock('@/lib/github-app', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  listPrReviewCommentBodies: vi.fn(async () => []),
  postPrReview: vi.fn(async () => undefined),
  verifyGitHubWebhookSignature: (...args: unknown[]) => mockVerifySignature(...args),
  getInstallationAccessToken: (...args: unknown[]) => mockGetInstallationAccessToken(...args),
  getPrReviewSnapshot: async (...args: unknown[]) => ({
    diff: (await mockGetPrDiff(...args)) as string,
    truncated: false,
    headSha: 'a'.repeat(40),
  }),
  getPrHeadSha: vi.fn(async () => 'a'.repeat(40)),
  postIssueComment: (...args: unknown[]) => mockPostIssueComment(...args),
  GITHUB_WEBHOOK_SECRET: 'test-webhook-secret-abc123',
  getGitHubIssue: vi.fn(async () => null),
  getGitHubPullRequestForTask: vi.fn(async () => null),
  listGitHubFailedChecks: vi.fn(async () => []),
}));

vi.mock('@agiworkforce/types', async () => {
  const actual = await vi.importActual<ScanModule1>('@agiworkforce/types');
  return {
    ...actual,
    getTaskModelForProvider: () => 'fixture-model',
    getProviderDefaultModel: () => 'fixture-model',
  };
});

import { POST } from '@/app/api/github/webhook/route';

function signPayload(body: string, secret: string): string {
  const hmac = createHmac('sha256', secret);
  hmac.update(body);
  return `sha256=${hmac.digest('hex')}`;
}

interface WebhookPayload {
  action?: string;
  comment?: { body: string; author_association?: string };
  sender?: { type?: string; login?: string };
  issue?: { pull_request?: object; number?: number };
  installation?: { id: number };
  repository?: { full_name: string };
}

function makeRequest(payload: WebhookPayload, options?: { signature?: string }): NextRequest {
  const body = JSON.stringify(payload);
  const sig = options?.signature ?? signPayload(body, SECRET);
  return new NextRequest('http://localhost/api/github/webhook', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-hub-signature-256': sig,
      'x-github-event': payload.action === undefined ? 'push' : 'issue_comment',
    },
    body,
  });
}

function makeBotMentionPayload(overrides?: Partial<WebhookPayload>): WebhookPayload {
  return {
    action: 'created',
    comment: {
      body: 'Hey @agi-workforce please review this PR',
      author_association: REPO_MEMBER_ASSOCIATION,
    },
    sender: { type: 'User', login: 'some-human' },
    issue: { pull_request: {}, number: 42 },
    installation: { id: 999 },
    repository: { full_name: 'acme-corp/my-repo' },
    ...overrides,
  };
}

describe('POST /api/github/webhook', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockVerifySignature.mockReturnValue(true);

    mockDbQuery.mockResolvedValue([
      {
        user_id: 'u1',
        pr_review_enabled: true,
        review_model: null,
        verified_repositories: ['acme-corp/my-repo'],
        writable_repositories: ['acme-corp/my-repo'],
      },
    ]);
    mockDbExecute.mockResolvedValue(undefined);
    mockComputePolicy.mockResolvedValue({
      allowed: true,
      code: 'allowed',
      reason: '',
      organizationId: null,
    });
    mockDbTransaction.mockImplementation(
      async (callback: (tx: { execute: typeof mockDbExecute }) => Promise<unknown>) =>
        callback({ execute: mockDbExecute }),
    );
    mockGetInstallationAccessToken.mockResolvedValue('ghs_access_token');
    mockGetPrDiff.mockResolvedValue('diff --git a/foo.ts b/foo.ts\n+const x = 1;');
    mockPostIssueComment.mockResolvedValue(undefined);
  });

  it('returns 401 when x-hub-signature-256 header is absent', async () => {
    mockVerifySignature.mockReturnValue(false);

    const payload = makeBotMentionPayload();
    const body = JSON.stringify(payload);
    const request = new NextRequest('http://localhost/api/github/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-github-event': 'issue_comment',
        // No x-hub-signature-256 header
      },
      body,
    });

    const response = await POST(request);
    expect(response.status).toBe(401);
    const json = (await response.json()) as { error: string };
    expect(json.error).toMatch(/invalid signature/i);
  });

  it('returns 401 when signature does not match payload', async () => {
    mockVerifySignature.mockReturnValue(false);

    const request = makeRequest(makeBotMentionPayload(), {
      signature: 'sha256=badc0de',
    });

    const response = await POST(request);
    expect(response.status).toBe(401);
    const json = (await response.json()) as { error: string };
    expect(json.error).toMatch(/invalid signature/i);
  });

  it('acknowledges a repository event without reviewing anything inline', async () => {
    // No automation trigger listens to this repository, so the ingest matches nothing.
    mockDbQuery.mockResolvedValue([]);
    const pushPayload = {
      ref: 'refs/heads/main',
      commits: [],
      repository: { full_name: 'agi/workforce' },
    };
    const body = JSON.stringify(pushPayload);
    const request = new NextRequest('http://localhost/api/github/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-hub-signature-256': signPayload(body, SECRET),
        'x-github-event': 'push',
      },
      body,
    });

    const response = await POST(request);
    expect(response.status).toBe(200);
    const json = (await response.json()) as { received: boolean; matched: number };
    expect(json.received).toBe(true);
    expect(json.matched).toBe(0);

    expect(mockGetInstallationAccessToken).not.toHaveBeenCalled();
  });

  it('refuses a repository event with no repository to route it by', async () => {
    const body = JSON.stringify({ ref: 'refs/heads/main', commits: [] });
    const request = new NextRequest('http://localhost/api/github/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-hub-signature-256': signPayload(body, SECRET),
        'x-github-event': 'push',
      },
      body,
    });

    const response = await POST(request);
    expect(response.status).toBe(400);
    expect(mockGetInstallationAccessToken).not.toHaveBeenCalled();
  });

  it('ignores an event nothing subscribes to', async () => {
    const body = JSON.stringify({ action: 'closed', repository: { full_name: 'agi/workforce' } });
    const request = new NextRequest('http://localhost/api/github/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-hub-signature-256': signPayload(body, SECRET),
        'x-github-event': 'issues',
      },
      body,
    });

    const response = await POST(request);
    expect(response.status).toBe(200);
    expect(mockGetInstallationAccessToken).not.toHaveBeenCalled();
  });

  it('acknowledges GitHub webhook setup pings through the event router', async () => {
    const body = JSON.stringify({ zen: 'Keep it logically awesome.' });
    const request = new NextRequest('http://localhost/api/github/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-hub-signature-256': signPayload(body, SECRET),
        'x-github-event': 'ping',
      },
      body,
    });

    const response = await POST(request);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ received: true, event: 'ping' });
    expect(mockDbTransaction).not.toHaveBeenCalled();
  });

  it('atomically removes a GitHub installation after an uninstall event', async () => {
    const body = JSON.stringify({ action: 'deleted', installation: { id: 999 } });
    const request = new NextRequest('http://localhost/api/github/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-hub-signature-256': signPayload(body, SECRET),
        'x-github-event': 'installation',
      },
      body,
    });

    const response = await POST(request);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      received: true,
      event: 'installation.deleted',
    });
    expect(mockDbTransaction).toHaveBeenCalledOnce();
    expect(mockDbExecute).toHaveBeenCalledTimes(2);
    expect(mockDbExecute.mock.calls[0]?.[0]).toContain('github_pr_review_attempts');
    expect(mockDbExecute.mock.calls[1]?.[0]).toContain('github_installations');
    expect(mockDbExecute.mock.calls[0]?.[1]).toEqual([999]);
    expect(mockDbExecute.mock.calls[1]?.[1]).toEqual([999]);
    expect(mockGetInstallationAccessToken).not.toHaveBeenCalled();
  });

  it('returns a retryable failure when installation cleanup cannot commit', async () => {
    mockDbTransaction.mockRejectedValueOnce(new Error('database unavailable'));
    const body = JSON.stringify({ action: 'deleted', installation: { id: 999 } });
    const request = new NextRequest('http://localhost/api/github/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-hub-signature-256': signPayload(body, SECRET),
        'x-github-event': 'installation',
      },
      body,
    });

    const response = await POST(request);
    expect(response.status).toBe(500);
    expect(response.headers.get('retry-after')).toBe('10');
    expect(mockGetInstallationAccessToken).not.toHaveBeenCalled();
  });

  it('returns 200 without invoking LLM when sender is the bot itself', async () => {
    const payload = makeBotMentionPayload({
      sender: { type: 'Bot', login: 'agi-workforce[bot]' },
    });
    const body = JSON.stringify(payload);
    const request = new NextRequest('http://localhost/api/github/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-hub-signature-256': signPayload(body, SECRET),
        'x-github-event': 'issue_comment',
      },
      body,
    });

    const response = await POST(request);
    expect(response.status).toBe(200);

    await vi.waitFor(
      () => {
        expect(mockGetInstallationAccessToken).not.toHaveBeenCalled();
      },
      { timeout: 500 },
    );
  });

  it('skips LLM call and returns 200 when installation is over monthly quota', async () => {
    mockDbQuery
      .mockResolvedValueOnce([
        {
          user_id: 'u1',
          pr_review_enabled: true,
          review_model: null,
          verified_repositories: ['acme-corp/my-repo'],
          writable_repositories: ['acme-corp/my-repo'],
        },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ cnt: '100' }]);

    const payload = makeBotMentionPayload();
    const body = JSON.stringify(payload);
    const request = new NextRequest('http://localhost/api/github/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-hub-signature-256': signPayload(body, SECRET),
        'x-github-event': 'issue_comment',
      },
      body,
    });

    const response = await POST(request);
    expect(response.status).toBe(200);

    await vi.waitFor(
      () => {
        expect(mockPostIssueComment).toHaveBeenCalledOnce();
        const commentBody = mockPostIssueComment.mock.calls[0]?.[4] as string;
        expect(commentBody).toMatch(/monthly review quota/i);

        expect(mockGetPrDiff).not.toHaveBeenCalled();
      },
      { timeout: 2000 },
    );
  });

  it.each(['managed_compute_disabled', 'privacy_mode_not_allowed', 'workspace_policy_unavailable'])(
    'sends no diff to a model when the owner workspace refuses managed compute (%s)',
    async (code) => {
      mockComputePolicy.mockResolvedValue({
        allowed: false,
        code,
        reason: 'Managed compute is not allowed in this workspace.',
        organizationId: 'org-1',
      });

      const payload = makeBotMentionPayload();
      const body = JSON.stringify(payload);
      const response = await POST(
        new NextRequest('http://localhost/api/github/webhook', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-hub-signature-256': signPayload(body, SECRET),
            'x-github-event': 'issue_comment',
          },
          body,
        }),
      );
      expect(response.status).toBe(200);

      await vi.waitFor(
        () => {
          expect(mockComputePolicy).toHaveBeenCalledWith(
            expect.anything(),
            'u1',
            null,
            'automation',
            { organizationId: null },
            'code',
          );
        },
        { timeout: 2000 },
      );
      expect(mockGetInstallationAccessToken).not.toHaveBeenCalled();
      expect(mockGetPrDiff).not.toHaveBeenCalled();
    },
  );

  it('skips processing when a pending attempt exists within debounce window', async () => {
    mockDbQuery
      .mockResolvedValueOnce([
        {
          user_id: 'u1',
          pr_review_enabled: true,
          review_model: null,
          verified_repositories: ['acme-corp/my-repo'],
          writable_repositories: ['acme-corp/my-repo'],
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'attempt-999',
          attempted_at: new Date().toISOString(),
          status: 'pending',
        },
      ]);

    const payload = makeBotMentionPayload();
    const body = JSON.stringify(payload);
    const request = new NextRequest('http://localhost/api/github/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-hub-signature-256': signPayload(body, SECRET),
        'x-github-event': 'issue_comment',
      },
      body,
    });

    const response = await POST(request);
    expect(response.status).toBe(200);

    await vi.waitFor(
      () => {
        expect(mockDbExecute).toHaveBeenCalled();
        const insertCall = mockDbExecute.mock.calls.find(
          (c) => Array.isArray(c[1]) && (c[1] as unknown[]).includes('skipped_debounce'),
        );
        expect(insertCall).toBeDefined();

        expect(mockGetPrDiff).not.toHaveBeenCalled();
      },
      { timeout: 2000 },
    );
  });

  it('ignores a review mention from outside the repository', async () => {
    const payload = makeBotMentionPayload({
      comment: {
        body: 'Hey @agi-workforce please review this PR',
        author_association: OUTSIDE_ASSOCIATION,
      },
    });
    const body = JSON.stringify(payload);
    const request = new NextRequest('http://localhost/api/github/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-hub-signature-256': signPayload(body, SECRET),
        'x-github-event': 'issue_comment',
      },
      body,
    });

    const response = await POST(request);
    expect(response.status).toBe(200);

    await vi.waitFor(
      () => {
        expect(mockGetInstallationAccessToken).not.toHaveBeenCalled();
        expect(mockGetPrDiff).not.toHaveBeenCalled();
      },
      { timeout: 500 },
    );
  });

  it('ignores issue comments on plain issues (not PRs)', async () => {
    const payload = makeBotMentionPayload({
      issue: { number: 10 }, // no pull_request property
    });
    const body = JSON.stringify(payload);
    const request = new NextRequest('http://localhost/api/github/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-hub-signature-256': signPayload(body, SECRET),
        'x-github-event': 'issue_comment',
      },
      body,
    });

    const response = await POST(request);
    expect(response.status).toBe(200);

    await vi.waitFor(
      () => {
        expect(mockGetInstallationAccessToken).not.toHaveBeenCalled();
        expect(mockGetPrDiff).not.toHaveBeenCalled();
      },
      { timeout: 500 },
    );
  });
});

type ImportedModule4 = typeof import('@/lib/logger');
type ImportedModule3 = typeof import('@/lib/rate-limit');
type ImportedModule2 = typeof import('@/lib/services/organization-policy-code-gate');
type ImportedModule1 = typeof import('@/lib/services/managed-compute-access');
type EntitlementResolutionModule = typeof import('@/lib/services/entitlement-resolution');
type ImportedModule0 = typeof import('@/lib/github-app');
type ActiveWorkspaceModule = typeof import('@/lib/services/active-workspace-service');
