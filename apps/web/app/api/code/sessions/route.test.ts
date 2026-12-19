import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
type ScanModule0 = typeof import('@/lib/security-audit');
type ScanModule1 = typeof import('@/lib/e2b/templates');
type ScanModule2 = typeof import('@/lib/services/cloud-code-session-service');

const { auditSpy } = vi.hoisted(() => ({
  auditSpy: vi.fn(async (_event: Record<string, unknown>) => undefined),
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  recordAuditEvent: auditSpy,
}));

const {
  mockGetUserScopedDb,
  mockCsrf,
  mockRateLimit,
  mockE2bReady,
  mockBetaEnabled,
  mockCreateSession,
  mockHasServerProviderKey,
} = vi.hoisted(() => ({
  mockGetUserScopedDb: vi.fn(),
  mockCsrf: vi.fn(),
  mockRateLimit: vi.fn(),
  mockE2bReady: vi.fn(),
  mockBetaEnabled: vi.fn(),
  mockCreateSession: vi.fn(),
  mockHasServerProviderKey: vi.fn(),
}));

const hoisted = vi.hoisted(() => ({ codeGate: vi.fn(async () => null as Response | null) }));
const mockCodeGate = hoisted.codeGate;
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: mockRateLimit }));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: mockCsrf }));
vi.mock('@/lib/e2b/gate', () => ({
  e2bProvisioningReady: mockE2bReady,
  E2B_API_KEY_ENV: 'E2B_API_KEY',
  e2bExecutionEnabled: vi.fn(),
}));
vi.mock('@/lib/managed-compute-gate', () => ({
  isManagedComputePrivateBetaEnabled: mockBetaEnabled,
  buildWorkspaceFeatureGateResponse: vi.fn(async () => null),
}));
vi.mock('@/lib/services/organization-policy-code-gate', () => ({
  buildWorkspaceCodeGateResponse: hoisted.codeGate,
}));
vi.mock('@/lib/server/rls-db', () => ({ getUserScopedDb: mockGetUserScopedDb }));
vi.mock('@/lib/services/subscription-service', () => ({
  SubscriptionService: {
    getSubscription: vi.fn(async () => ({ plan_tier: 'premium', status: 'active' })),
  },
}));
vi.mock('@/lib/e2b/templates', async (importOriginal) => {
  const actual = await importOriginal<ScanModule1>();
  return { ...actual, listCloudCodeRuntimes: vi.fn(async () => []) };
});
vi.mock('@/lib/services/cloud-code-session-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule2>();
  return {
    ...actual,
    createCloudCodeSession: mockCreateSession,
    listCloudCodeSessions: vi.fn(async () => []),
  };
});
vi.mock('@/lib/services/provider-adapter-service', () => ({
  hasServerProviderKey: mockHasServerProviderKey,
}));

import { SubscriptionService } from '@/lib/services/subscription-service';
import { createDatabaseAdapterFake } from '@/test/database-adapter-fake';
import { listCloudCodeRuntimes } from '@/lib/e2b/templates';
import { GET, POST } from './route';

const db = createDatabaseAdapterFake();
const SESSION = { id: 'session-1', title: 'workspace', state: 'ready' };

function postRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost:3000/api/code/sessions', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockCsrf.mockResolvedValue(null);
  mockRateLimit.mockResolvedValue(null);
  mockE2bReady.mockReturnValue(true);
  mockBetaEnabled.mockReturnValue(true);
  mockGetUserScopedDb.mockResolvedValue({ db, userId: 'user-1', organizationId: null });
  mockCreateSession.mockResolvedValue({ session: SESSION, reused: false });
  mockHasServerProviderKey.mockReturnValue(true);
});

describe('GET /api/code/sessions, whether the plan includes AGI Code', () => {
  async function availabilityFor(planTier: string) {
    vi.mocked(SubscriptionService.getSubscription).mockResolvedValueOnce({
      plan_tier: planTier,
      status: 'active',
    } as never);
    const response = await GET(new NextRequest('http://localhost:3000/api/code/sessions'));
    expect(response.status).toBe(200);
    return (await response.json()) as {
      availability: { planEntitled: boolean; planTier: string; maxSessions: number };
      runtimes: unknown[];
    };
  }

  it('tells a Free account its plan does not include it and reads no runtime catalogue', async () => {
    const body = await availabilityFor('free');

    expect(body.availability.planTier).toBe('free');
    expect(body.availability.planEntitled).toBe(false);
    expect(body.runtimes).toEqual([]);
    expect(listCloudCodeRuntimes).not.toHaveBeenCalled();
  });

  it('tells a paid account its plan includes it', async () => {
    const body = await availabilityFor('premium');

    expect(body.availability.planEntitled).toBe(true);
    expect(listCloudCodeRuntimes).toHaveBeenCalledTimes(1);
  });
});

describe('POST /api/code/sessions, the full-network interim guard', () => {
  it('refuses full network for a harness whose managed credential would enter the sandbox unproxied', async () => {
    const response = await POST(
      postRequest({
        requestId: 'req-12345678',
        title: 'workspace',
        networkAccess: 'full',
        fullNetworkAcknowledged: true,
        runtimeId: 'droid',
      }),
    );
    expect(response.status).toBe(422);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('network_access_requires_proxy');
    expect(mockCreateSession).not.toHaveBeenCalled();
  });

  it('refuses extra egress hosts under trusted network for the same harness', async () => {
    const response = await POST(
      postRequest({
        requestId: 'req-12345690',
        title: 'workspace',
        networkAccess: 'trusted',
        runtimeId: 'droid',
        extraHosts: ['reports.example.com'],
      }),
    );
    expect(response.status).toBe(422);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('network_access_requires_proxy');
    expect(mockCreateSession).not.toHaveBeenCalled();
  });

  it('refuses a harness the proxy does not cover under trusted network with no extra hosts (D28: whatever the network preset)', async () => {
    const response = await POST(
      postRequest({
        requestId: 'req-12345692',
        title: 'workspace',
        networkAccess: 'trusted',
        runtimeId: 'droid',
      }),
    );
    expect(response.status).toBe(422);
    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('harness_credential_unavailable');
    expect(body.error.message).toContain('Droid');
    expect(mockCreateSession).not.toHaveBeenCalled();
  });

  it('refuses a harness the proxy does not cover with no network access at all', async () => {
    const response = await POST(
      postRequest({
        requestId: 'req-12345693',
        title: 'workspace',
        networkAccess: 'none',
        runtimeId: 'droid',
      }),
    );
    expect(response.status).toBe(422);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('harness_credential_unavailable');
    expect(mockCreateSession).not.toHaveBeenCalled();
  });

  it('allows a harness the proxy does not cover once an explicit credential is supplied, under any network preset', async () => {
    const response = await POST(
      postRequest({
        requestId: 'req-12345694',
        title: 'workspace',
        networkAccess: 'trusted',
        runtimeId: 'droid',
        harnessCredential: 'user-supplied-factory-key',
      }),
    );
    expect(response.status).toBe(201);
    expect(mockCreateSession).toHaveBeenCalledTimes(1);
  });

  it('allows managed mode for codex now that the credential proxy covers it', async () => {
    const response = await POST(
      postRequest({
        requestId: 'req-12345695',
        title: 'workspace',
        networkAccess: 'trusted',
        runtimeId: 'codex',
      }),
    );
    expect(response.status).toBe(201);
    expect(mockCreateSession).toHaveBeenCalledTimes(1);
  });

  it('allows extra egress hosts under trusted network for a proxied harness', async () => {
    const response = await POST(
      postRequest({
        requestId: 'req-12345691',
        title: 'workspace',
        networkAccess: 'trusted',
        runtimeId: 'claude',
        extraHosts: ['reports.example.com'],
      }),
    );
    expect(response.status).toBe(201);
    expect(mockCreateSession).toHaveBeenCalledTimes(1);
  });

  it('allows full network when no coding-agent harness is selected', async () => {
    const response = await POST(
      postRequest({
        requestId: 'req-12345679',
        title: 'workspace',
        networkAccess: 'full',
        fullNetworkAcknowledged: true,
        runtimeId: null,
      }),
    );
    expect(response.status).toBe(201);
    expect(mockCreateSession).toHaveBeenCalledTimes(1);
  });

  it('allows a harness runtime under trusted network', async () => {
    const response = await POST(
      postRequest({
        requestId: 'req-1234567a',
        title: 'workspace',
        networkAccess: 'trusted',
        runtimeId: 'claude',
      }),
    );
    expect(response.status).toBe(201);
    expect(mockCreateSession).toHaveBeenCalledTimes(1);
  });

  it('allows full network for a harness the credential proxy covers', async () => {
    const response = await POST(
      postRequest({
        requestId: 'req-1234567b',
        title: 'workspace',
        networkAccess: 'full',
        fullNetworkAcknowledged: true,
        runtimeId: 'claude',
      }),
    );
    expect(response.status).toBe(201);
    expect(mockCreateSession).toHaveBeenCalledTimes(1);
  });
});

describe('POST /api/code/sessions, the audit trail', () => {
  it('records the opened session by id alone', async () => {
    const response = await POST(
      postRequest({
        requestId: 'req-audit-0001',
        title: 'quarterly-close workspace',
        networkAccess: 'trusted',
        runtimeId: null,
      }),
    );

    expect(response.status).toBe(201);
    expect(auditSpy).toHaveBeenCalledTimes(1);
    const event = auditSpy.mock.calls[0]![0];
    expect(event).toMatchObject({
      userId: 'user-1',
      organizationId: null,
      eventType: 'code_session_lifecycle_changed',
    });
    expect(event['detail']).toEqual({
      resourceType: 'code_session',
      resourceId: 'session-1',
      status: 'opened',
    });
    expect(JSON.stringify(event['detail'])).not.toMatch(/quarterly-close|req-audit/);
  });

  it('records the opening once when a retry with the same requestId reuses the session', async () => {
    const body = {
      requestId: 'req-audit-0003',
      title: 'workspace',
      networkAccess: 'trusted',
      runtimeId: null,
    };
    mockCreateSession
      .mockResolvedValueOnce({ session: SESSION, reused: false })
      .mockResolvedValueOnce({ session: SESSION, reused: true });

    const first = await POST(postRequest(body));
    const retry = await POST(postRequest(body));

    expect(first.status).toBe(201);
    expect(retry.status).toBe(201);
    expect(((await retry.json()) as { session: { id: string } }).session.id).toBe('session-1');
    expect(auditSpy).toHaveBeenCalledTimes(1);
  });

  it('records nothing when the session is refused', async () => {
    const response = await POST(
      postRequest({
        requestId: 'req-audit-0002',
        title: 'workspace',
        networkAccess: 'full',
        fullNetworkAcknowledged: true,
        runtimeId: 'droid',
      }),
    );

    expect(response.status).toBe(422);
    expect(auditSpy).not.toHaveBeenCalled();
  });
});

describe('POST /api/code/sessions, a repository GitHub will not give a credential for', () => {
  const body = {
    requestId: 'req-access-0001',
    title: 'workspace',
    networkAccess: 'trusted',
    repositoryUrl: 'https://github.com/acme/HxF',
  };

  it('answers 422 with the sentence and the reason the page acts on, never a bare 503', async () => {
    const { CloudCodeGithubAccessError } =
      await import('@/lib/services/cloud-code-session-service');
    mockCreateSession.mockRejectedValue(
      new CloudCodeGithubAccessError({
        message:
          "GitHub has not given AGI access to read HxF. Review the AGI app's access on GitHub.",
        reason: 'github_access_review_required',
      }),
    );

    const response = await POST(postRequest(body));
    const answered = await response.json();

    expect(response.status).toBe(422);
    expect(answered.error.message).toBe(
      "GitHub has not given AGI access to read HxF. Review the AGI app's access on GitHub.",
    );
    expect(answered.error.details).toEqual({ reason: 'github_access_review_required' });
    expect(auditSpy).not.toHaveBeenCalled();
  });

  it('delivers the written cause of a provisioning failure instead of the generic outage text', async () => {
    const { CloudCodeUnavailableError } = await import('@/lib/services/cloud-code-session-service');
    mockCreateSession.mockRejectedValue(
      new CloudCodeUnavailableError('Repository setup failed. Try again.', true),
    );

    const response = await POST(postRequest(body));

    expect(response.status).toBe(503);
    expect((await response.json()).error.message).toBe('Repository setup failed. Try again.');
  });

  it('still hides an unavailable message nobody wrote for the reader', async () => {
    const { CloudCodeUnavailableError } = await import('@/lib/services/cloud-code-session-service');
    mockCreateSession.mockRejectedValue(new CloudCodeUnavailableError('sandbox said: disk full'));

    const response = await POST(postRequest(body));

    expect(response.status).toBe(503);
    expect((await response.json()).error.message).toBe('Service temporarily unavailable');
  });
});

describe('POST /api/code/sessions, the managed-compute billing gate', () => {
  it('refuses session creation for a delinquent enterprise subscription', async () => {
    vi.mocked(SubscriptionService.getSubscription).mockResolvedValueOnce({
      plan_tier: 'enterprise',
      status: 'canceled',
    } as never);

    const response = await POST(
      postRequest({
        requestId: 'req-33345678',
        title: 'workspace',
        networkAccess: 'none',
        runtimeId: null,
      }),
    );

    expect(response.status).toBe(403);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('subscription_inactive');
    expect(mockCreateSession).not.toHaveBeenCalled();
  });
});

describe('POST /api/code/sessions, the managed-credential availability guard', () => {
  it('rejects a harness with no managed credential and no explicit credential', async () => {
    mockHasServerProviderKey.mockReturnValue(false);
    const response = await POST(
      postRequest({
        requestId: 'req-2234567a',
        title: 'workspace',
        networkAccess: 'trusted',
        runtimeId: 'droid',
      }),
    );
    expect(response.status).toBe(422);
    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('harness_credential_unavailable');
    expect(body.error.message).toContain('Droid');
    expect(mockCreateSession).not.toHaveBeenCalled();
  });

  it('allows a harness with no managed credential when an explicit credential is supplied', async () => {
    mockHasServerProviderKey.mockReturnValue(false);
    const response = await POST(
      postRequest({
        requestId: 'req-2234567b',
        title: 'workspace',
        networkAccess: 'trusted',
        runtimeId: 'droid',
        harnessCredential: 'user-supplied-factory-key',
      }),
    );
    expect(response.status).toBe(201);
    expect(mockCreateSession).toHaveBeenCalledTimes(1);
  });

  it('allows a harness with a managed credential configured', async () => {
    const response = await POST(
      postRequest({
        requestId: 'req-2234567c',
        title: 'workspace',
        networkAccess: 'trusted',
        runtimeId: 'claude',
      }),
    );
    expect(response.status).toBe(201);
    expect(mockCreateSession).toHaveBeenCalledTimes(1);
  });

  it('rejects codex when the platform has no managed OpenAI key, even though the proxy covers it', async () => {
    mockHasServerProviderKey.mockReturnValue(false);
    const response = await POST(
      postRequest({
        requestId: 'req-2234567d',
        title: 'workspace',
        networkAccess: 'trusted',
        runtimeId: 'codex',
      }),
    );
    expect(response.status).toBe(422);
    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('harness_credential_unavailable');
    expect(body.error.message).toContain('Codex');
    expect(mockCreateSession).not.toHaveBeenCalled();
  });
});

describe('POST /api/code/sessions, the workspace Code policy', () => {
  beforeEach(() => {
    mockCodeGate.mockResolvedValue(null);
  });

  it('asks about opening a cloud session, naming the surface it came from', async () => {
    await POST(postRequest({ networkAccess: 'isolated' }));

    expect(mockCodeGate).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(String),
      expect.objectContaining({ act: 'open_cloud_session' }),
      expect.anything(),
    );
  });

  it('asks about every extra egress host the caller requested', async () => {
    await POST(postRequest({ networkAccess: 'trusted', extraHosts: ['a.example.com'] }));

    expect(mockCodeGate).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(String),
      { act: 'reach_host', host: 'a.example.com' },
      expect.anything(),
    );
  });

  it('returns the refusal and creates nothing when the workspace says no', async () => {
    mockCodeGate.mockResolvedValue(
      new Response(JSON.stringify({ error: { code: 'code_control_disabled' } }), { status: 403 }),
    );

    const response = await POST(postRequest({ networkAccess: 'isolated' }));

    expect(response.status).toBe(403);
  });
});

vi.mock('@/lib/server/neon-db', async () => {
  const { createDatabaseAdapterFake } = await import('@/test/database-adapter-fake');
  const privilegedDb = createDatabaseAdapterFake();
  return {
    getNeonDb: () => privilegedDb,
    getStripeWebhookDb: () => {
      throw new Error('Unexpected Stripe webhook database access');
    },
  };
});
