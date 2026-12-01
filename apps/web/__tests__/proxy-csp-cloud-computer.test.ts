import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@clerk/nextjs/server', () => ({
  createRouteMatcher: () => () => false,
  clerkMiddleware:
    (handler: (auth: unknown, request: NextRequest, event: unknown) => Response) =>
    (request: NextRequest, event: unknown) =>
      handler({}, request, event),
}));

async function connectSrcFor(url: string): Promise<string> {
  vi.resetModules();
  const { proxy } = await import('../proxy');
  const response = await proxy(new NextRequest(url), {} as never);
  const csp = response?.headers.get('Content-Security-Policy') ?? '';
  return /connect-src ([^;]*);/u.exec(csp)?.[1] ?? '';
}

beforeEach(() => {
  vi.resetModules();
  delete process.env['E2B_DOMAIN'];
});
afterEach(() => {
  delete process.env['E2B_DOMAIN'];
});

describe('CSP connect-src for the cloud computer view', () => {
  it.each([
    'https://agiworkforce.com/chat/computer/0190a000-0000-7000-8000-0000000000a1',
    'https://agiworkforce.com/chat/agents',
    'https://agiworkforce.com/chat',
  ])('allows the sandbox websocket origin on the chat shell route %s', async (url) => {
    expect((await connectSrcFor(url)).split(' ')).toContain('wss://*.e2b.app');
  });

  it.each([
    'https://agiworkforce.com/login',
    'https://agiworkforce.com/pricing',
    'https://agiworkforce.com/code',
    'https://agiworkforce.com/chatter',
  ])('does not allow it on %s', async (url) => {
    expect(await connectSrcFor(url)).not.toContain('wss://*.');
  });

  it('follows the configured E2B domain instead of a fixed host', async () => {
    process.env['E2B_DOMAIN'] = 'sandboxes.example.test';
    const sources = (await connectSrcFor('https://agiworkforce.com/chat')).split(' ');
    expect(sources).toContain('wss://*.sandboxes.example.test');
    expect(sources).not.toContain('wss://*.e2b.app');
  });

  it('refuses a configured domain that is not a hostname', async () => {
    process.env['E2B_DOMAIN'] = 'evil.test; script-src *';
    const connect = await connectSrcFor('https://agiworkforce.com/chat');
    expect(connect).not.toContain('evil.test');
    expect(connect).not.toContain('script-src');
  });
});
