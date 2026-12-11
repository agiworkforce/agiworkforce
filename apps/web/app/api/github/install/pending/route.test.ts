import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
type ScanModule0 = typeof import('@/lib/rate-limit');
type ScanModule1 = typeof import('@/lib/api-auth');
type ScanModule2 = typeof import('@/lib/csrf');
type ScanModule3 = typeof import('@/lib/logger');
type ScanModule5 = typeof import('@/lib/github-install-app-return');

const mocks = vi.hoisted(() => ({
  pending: vi.fn(
    async (
      ..._args: unknown[]
    ): Promise<{ accountLogin: string; accountType: 'User' | 'Organization' } | null> => ({
      accountLogin: 'acme',
      accountType: 'Organization',
    }),
  ),
  verify: vi.fn(async (..._args: unknown[]): Promise<string> => 'verified'),
  fetch: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  getClerkAuthUser: vi.fn(async () => ({ userId: 'user-1' })),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/github-install-app-return', async (importOriginal) => ({
  ...(await importOriginal<ScanModule5>()),
  pendingAppInstallation: (...args: unknown[]) => mocks.pending(...args),
  verifyAppInstall: (...args: unknown[]) => mocks.verify(...args),
}));

import { POST } from './route';

const STATE = 'b'.repeat(64);

function pendingRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost:3000/api/github/install/pending', {
    method: 'POST',
    headers: { authorization: 'Bearer token', 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/github/install/pending', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', mocks.fetch);
    mocks.pending.mockResolvedValue({ accountLogin: 'acme', accountType: 'Organization' });
    mocks.verify.mockResolvedValue('verified');
  });

  it("redeems GitHub's code for the signed-in starter before naming the account", async () => {
    const response = await POST(pendingRequest({ state: STATE, code: 'one-time-code' }));

    expect(await response.json()).toEqual({
      status: 'ready',
      accountLogin: 'acme',
      accountType: 'Organization',
    });
    expect(mocks.verify).toHaveBeenCalledWith(
      'user-1',
      STATE,
      'one-time-code',
      'http://localhost:3000/api/github/oauth/callback',
    );
    expect(mocks.verify.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.pending.mock.invocationCallOrder[0]!,
    );
  });

  it('names no account when GitHub does not prove the starter can reach the installation', async () => {
    mocks.verify.mockResolvedValue('ownership_failed');

    const response = await POST(pendingRequest({ state: STATE, code: 'one-time-code' }));

    expect(await response.json()).toEqual({ status: 'invalid_state' });
    expect(mocks.pending).not.toHaveBeenCalled();
  });

  it("names the GitHub account of the starter's proved installation, without consuming it", async () => {
    const response = await POST(pendingRequest({ state: STATE }));

    expect(await response.json()).toEqual({
      status: 'ready',
      accountLogin: 'acme',
      accountType: 'Organization',
    });
    expect(mocks.pending).toHaveBeenCalledWith('user-1', STATE);
  });

  it('names no account before GitHub proves access, and never asks GitHub itself', async () => {
    mocks.pending.mockResolvedValue(null);

    const response = await POST(pendingRequest({ state: STATE }));

    expect(await response.json()).toEqual({ status: 'invalid_state' });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('reports a lookup failure without failing the request', async () => {
    mocks.pending.mockRejectedValue(new Error('database unavailable'));

    const response = await POST(pendingRequest({ state: STATE }));

    expect(await response.json()).toEqual({ status: 'unavailable' });
  });

  it('rejects a malformed state', async () => {
    const response = await POST(pendingRequest({ state: 'short' }));

    expect(response.status).toBe(400);
    expect(mocks.pending).not.toHaveBeenCalled();
  });
});
