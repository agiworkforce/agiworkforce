import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
type ScanModule0 = typeof import('@/lib/security-audit');
type ScanModule1 = typeof import('@/lib/rate-limit');
type ScanModule2 = typeof import('@/lib/api-auth');
type ScanModule3 = typeof import('@/lib/csrf');
type ScanModule4 = typeof import('@/lib/logger');
type ScanModule6 = typeof import('@/lib/github-install-app-return');

const { auditSpy } = vi.hoisted(() => ({
  auditSpy: vi.fn(async (_event: Record<string, unknown>) => undefined),
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  recordAuditEvent: auditSpy,
}));

const VERIFIED = {
  installationId: 987654,
  accountLogin: 'verified-org',
  accountType: 'Organization' as const,
  verifiedRepositories: ['verified-org/app'],
  writableRepositories: [],
  installationAuthority: 'none' as const,
};

const mocks = vi.hoisted(() => ({
  userId: 'user-1',
  consume: vi.fn(async (..._args: unknown[]): Promise<{ verified: unknown } | null> => null),
  link: vi.fn(async (..._args: unknown[]) => true),
  verify: vi.fn(async (..._args: unknown[]): Promise<string> => 'verified'),
  fetch: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  getClerkAuthUser: vi.fn(async () => ({ userId: mocks.userId })),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ScanModule4>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/github-install-app-return', async (importOriginal) => ({
  ...(await importOriginal<ScanModule6>()),
  consumeAppInstall: (...args: unknown[]) => mocks.consume(...args),
  linkVerifiedGitHubInstallation: (...args: unknown[]) => mocks.link(...args),
  verifyAppInstall: (...args: unknown[]) => mocks.verify(...args),
}));

import { POST } from './route';

const STATE = 'b'.repeat(64);

function completeRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost:3000/api/github/install/complete', {
    method: 'POST',
    headers: { authorization: 'Bearer token', 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function statusOf(response: Response): Promise<string> {
  return ((await response.json()) as { status: string }).status;
}

describe('POST /api/github/install/complete', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', mocks.fetch);
    mocks.consume.mockResolvedValue({ verified: VERIFIED });
    mocks.link.mockResolvedValue(true);
    mocks.verify.mockResolvedValue('verified');
    mocks.userId = 'user-1';
  });

  it('redeems the code for the signed-in starter, then links the proof it recorded', async () => {
    const response = await POST(completeRequest({ state: STATE, code: 'one-time-code' }));

    expect(await statusOf(response)).toBe('connected');
    expect(mocks.verify).toHaveBeenCalledWith(
      'user-1',
      STATE,
      'one-time-code',
      'http://localhost:3000/api/github/oauth/callback',
    );
    expect(mocks.verify.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.consume.mock.invocationCallOrder[0]!,
    );
  });

  it("refuses an account completing another account's install", async () => {
    mocks.userId = 'attacker';
    mocks.verify.mockResolvedValue('invalid_state');
    mocks.consume.mockResolvedValue(null);

    const response = await POST(completeRequest({ state: STATE, code: 'victim-code' }));

    expect(await statusOf(response)).toBe('invalid_state');
    expect(mocks.verify).toHaveBeenCalledWith('attacker', STATE, 'victim-code', expect.any(String));
    expect(mocks.link).not.toHaveBeenCalled();
  });

  it('reports a failed exchange without linking anything', async () => {
    mocks.verify.mockRejectedValue(new Error('GitHub OAuth code exchange failed: 400'));

    const response = await POST(completeRequest({ state: STATE, code: 'stale-code' }));

    expect(await statusOf(response)).toBe('failed');
    expect(mocks.link).not.toHaveBeenCalled();
  });

  it('links the installation GitHub proved at the callback, without calling GitHub again', async () => {
    const response = await POST(completeRequest({ state: STATE, code: 'one-time-code' }));

    expect(await statusOf(response)).toBe('connected');
    expect(mocks.consume).toHaveBeenCalledWith('user-1', STATE);
    expect(mocks.link).toHaveBeenCalledWith('user-1', VERIFIED);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('refuses an account that did not start the install', async () => {
    mocks.consume.mockResolvedValue(null);

    const response = await POST(completeRequest({ state: STATE, code: 'one-time-code' }));

    expect(await statusOf(response)).toBe('invalid_state');
    expect(mocks.link).not.toHaveBeenCalled();
  });

  it('does not link an install GitHub never proved, whatever code the app sends', async () => {
    mocks.consume.mockResolvedValue({ verified: null });

    const response = await POST(completeRequest({ state: STATE, code: 'one-time-code' }));

    expect(await statusOf(response)).toBe('ownership_failed');
    expect(mocks.link).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('reports an installation another account already owns', async () => {
    mocks.link.mockResolvedValue(false);

    const response = await POST(completeRequest({ state: STATE }));

    expect(await statusOf(response)).toBe('already_linked');
  });

  it('records the linked installation, and never the code or state', async () => {
    const response = await POST(completeRequest({ state: STATE, code: 'one-time-code' }));

    expect(await statusOf(response)).toBe('connected');
    expect(auditSpy).toHaveBeenCalledTimes(1);
    const event = auditSpy.mock.calls[0]![0];
    expect(event).toMatchObject({ userId: 'user-1', eventType: 'connector_added' });
    expect(event['detail']).toEqual({
      resourceType: 'github_installation',
      resourceId: '987654',
      resourceName: 'verified-org',
      source: 'github',
      status: 'connected',
    });
    expect(JSON.stringify(event['detail'])).not.toMatch(/one-time-code|b{64}/);
  });

  it('records nothing when the installation does not link', async () => {
    mocks.link.mockResolvedValue(false);
    await POST(completeRequest({ state: STATE }));
    mocks.consume.mockResolvedValue({ verified: null });
    await POST(completeRequest({ state: STATE }));

    expect(auditSpy).not.toHaveBeenCalled();
  });

  it('closes a denied authorization, spending the row and linking nothing', async () => {
    const response = await POST(completeRequest({ state: STATE, error: 'denied' }));

    expect(await statusOf(response)).toBe('denied');
    expect(mocks.verify).not.toHaveBeenCalled();
    expect(mocks.consume).toHaveBeenCalledWith('user-1', STATE);
    expect(mocks.link).not.toHaveBeenCalled();
  });

  it('rejects a malformed state', async () => {
    const response = await POST(completeRequest({ state: 'short', code: 'x' }));

    expect(response.status).toBe(400);
    expect(mocks.consume).not.toHaveBeenCalled();
  });
});
