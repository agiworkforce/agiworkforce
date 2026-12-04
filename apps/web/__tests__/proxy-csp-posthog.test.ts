import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

import { POSTHOG_US_INGEST_ORIGIN } from '@shared/lib/posthog-host';

type ClerkServerModule = typeof import('@clerk/nextjs/server');

vi.mock('@clerk/nextjs/server', async (importOriginal) => ({
  ...(await importOriginal<ClerkServerModule>()),
  createRouteMatcher: () => () => false,
  clerkMiddleware:
    (handler: (auth: unknown, request: NextRequest, event: unknown) => Response) =>
    (request: NextRequest, event: unknown) =>
      handler({}, request, event),
}));

async function directivesFor(url: string): Promise<Map<string, string[]>> {
  vi.resetModules();
  const { proxy } = await import('../proxy');
  const response = await proxy(new NextRequest(url), {} as never);
  const csp = response?.headers.get('Content-Security-Policy') ?? '';
  const directives = new Map<string, string[]>();
  for (const directive of csp.split(';')) {
    const [name, ...sources] = directive.trim().split(/\s+/u);
    if (name) directives.set(name, sources);
  }
  return directives;
}

describe('CSP for PostHog', () => {
  it('allows the one US ingestion origin the client accepts, in connect-src only', async () => {
    const directives = await directivesFor('https://agiworkforce.com/chat');
    expect(directives.get('connect-src')).toContain(POSTHOG_US_INGEST_ORIGIN);
    const elsewhere = [...directives]
      .filter(([name]) => name !== 'connect-src')
      .filter(([, sources]) => sources.some((source) => source.includes('posthog')))
      .map(([name]) => name);
    expect(elsewhere).toEqual([]);
    const posthogSources = (directives.get('connect-src') ?? []).filter((source) =>
      source.includes('posthog'),
    );
    expect(posthogSources).toEqual([POSTHOG_US_INGEST_ORIGIN]);
  });
});
