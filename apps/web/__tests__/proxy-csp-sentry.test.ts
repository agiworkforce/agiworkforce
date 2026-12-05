import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@clerk/nextjs/server', () => ({
  createRouteMatcher: () => () => false,
  clerkMiddleware:
    (handler: (auth: unknown, request: NextRequest, event: unknown) => Response) =>
    (request: NextRequest, event: unknown) =>
      handler({}, request, event),
}));

async function connectSources(): Promise<string[]> {
  vi.resetModules();
  const { proxy } = await import('../proxy');
  const response = await proxy(new NextRequest('https://agiworkforce.com/chat'), {} as never);
  const csp = response?.headers.get('Content-Security-Policy') ?? '';
  const directive = csp
    .split(';')
    .map((entry) => entry.trim().split(/\s+/u))
    .find(([name]) => name === 'connect-src');
  return directive?.slice(1) ?? [];
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('CSP for browser error reporting', () => {
  it('allows the ingest origin of the configured browser DSN, and nothing more of it', async () => {
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', 'https://publickey@o42.ingest.us.sentry.example/7');
    const sources = await connectSources();
    expect(sources).toContain('https://o42.ingest.us.sentry.example');
    expect(sources.join(' ')).not.toContain('publickey');
  });

  it('adds no error-reporting origin while no browser DSN is configured', async () => {
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', '');
    expect((await connectSources()).join(' ')).not.toContain('sentry');
  });
});
