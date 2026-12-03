import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@clerk/nextjs/server', () => ({
  createRouteMatcher: () => () => false,
  clerkMiddleware:
    (handler: (auth: unknown, request: NextRequest, event: unknown) => Response) =>
    (request: NextRequest, event: unknown) =>
      handler({}, request, event),
}));

const UPGRADE = 'upgrade-insecure-requests';
const MIXED = 'block-all-mixed-content';

async function cspFor(url: string): Promise<string> {
  vi.resetModules();
  const { proxy } = await import('../proxy');
  const response = await proxy(new NextRequest(url), {} as never);
  return response?.headers.get('Content-Security-Policy') ?? '';
}

// The nonce differs per response; everything else must match byte for byte.
function withoutNonceOrTransport(csp: string): string {
  return csp
    .replace(/'nonce-[^']+'/u, "'nonce-X'")
    .replace(`${UPGRADE};`, '')
    .replace(`${MIXED};`, '')
    .replace(/\s{2,}/gu, ' ')
    .trim();
}

beforeEach(() => {
  vi.resetModules();
});

describe('CSP transport directives (E2E-75)', () => {
  it('keeps both directives on https', async () => {
    const csp = await cspFor('https://agiworkforce.com/login');
    expect(csp).toContain(`${UPGRADE};`);
    expect(csp).toContain(`${MIXED};`);
  });

  it.each([
    'http://localhost:3000/login',
    'http://127.0.0.1:3000/login',
    'http://[::1]:3000/login',
    'http://qa.localhost:3000/login',
  ])('drops both directives for plain http on %s', async (url) => {
    const csp = await cspFor(url);
    expect(csp).not.toContain(UPGRADE);
    expect(csp).not.toContain(MIXED);
    expect(csp).toContain("default-src 'self'");
  });

  it('keeps both directives for http to a public hostname (fails closed)', async () => {
    const csp = await cspFor('http://agiworkforce.com/login');
    expect(csp).toContain(`${UPGRADE};`);
    expect(csp).toContain(`${MIXED};`);
  });

  it('keeps both directives for https on localhost', async () => {
    const csp = await cspFor('https://localhost/login');
    expect(csp).toContain(UPGRADE);
  });

  it('does not treat a lookalike host as loopback', async () => {
    const csp = await cspFor('http://localhost.evil.com/login');
    expect(csp).toContain(UPGRADE);
  });

  it('leaves the rest of the policy identical across cases', async () => {
    const secure = withoutNonceOrTransport(await cspFor('https://localhost/login'));
    const local = withoutNonceOrTransport(await cspFor('http://localhost/login'));
    const publicHttp = withoutNonceOrTransport(await cspFor('http://agiworkforce.com/login'));
    expect(local).toBe(secure);
    expect(publicHttp).toBe(secure);
  });
});
