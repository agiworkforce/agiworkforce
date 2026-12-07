import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@clerk/nextjs/server', () => ({
  createRouteMatcher: () => () => false,
  clerkMiddleware:
    (handler: (auth: unknown, request: NextRequest, event: unknown) => Response) =>
    (request: NextRequest, event: unknown) =>
      handler({}, request, event),
}));

const SANDBOX_ORIGIN = 'https://sandbox.example.test';
const FORMS_RESPONSE =
  'https://docs.google.com/forms/d/e/1FAIpQLSd/formResponse?entry.1=conversation-text';
const PICKER_FRAME = 'https://docs.google.com/picker?protocol=gadgets&origin=https%3A%2F%2Fa.test';
const originalSandbox = process.env['NEXT_PUBLIC_SANDBOX_ORIGIN'];

afterEach(() => {
  if (originalSandbox === undefined) delete process.env['NEXT_PUBLIC_SANDBOX_ORIGIN'];
  else process.env['NEXT_PUBLIC_SANDBOX_ORIGIN'] = originalSandbox;
});

async function directivesFor(sandboxOrigin: string | undefined): Promise<Map<string, string[]>> {
  vi.resetModules();
  if (sandboxOrigin === undefined) delete process.env['NEXT_PUBLIC_SANDBOX_ORIGIN'];
  else process.env['NEXT_PUBLIC_SANDBOX_ORIGIN'] = sandboxOrigin;
  const { proxy } = await import('../proxy');
  const response = await proxy(new NextRequest('https://agiworkforce.com/chat'), {} as never);
  const csp = response?.headers.get('Content-Security-Policy') ?? '';
  const directives = new Map<string, string[]>();
  for (const directive of csp.split(';')) {
    const [name, ...sources] = directive.trim().split(/\s+/u);
    if (name) directives.set(name, sources);
  }
  return directives;
}

/** CSP3 source matching for a URL with no redirect: a source with a path matches that path, or the paths under one that ends in a slash. */
function admits(sources: readonly string[], target: string): boolean {
  const url = new URL(target);
  return sources.some((source) => {
    if (source.startsWith("'") || !URL.canParse(source)) return false;
    const allowed = new URL(source);
    if (allowed.origin !== url.origin) return false;
    if (allowed.pathname === '/') return true;
    return allowed.pathname.endsWith('/')
      ? url.pathname.startsWith(allowed.pathname)
      : url.pathname === allowed.pathname;
  });
}

describe('script-src', () => {
  it('trusts what a nonced script adds and lists neither Google script gadget host', async () => {
    const scriptSrc = (await directivesFor(undefined)).get('script-src') ?? [];

    expect(scriptSrc).toContain("'strict-dynamic'");
    expect(scriptSrc.some((source) => source.startsWith("'nonce-"))).toBe(true);
    expect(scriptSrc).not.toContain('https://www.googletagmanager.com');
    expect(scriptSrc).not.toContain('https://apis.google.com');
  });
});

describe('frame-src with the artifact renderer on its own origin', () => {
  it('admits the Drive picker frame and the renderer, and no Google Forms response', async () => {
    const frameSrc = (await directivesFor(SANDBOX_ORIGIN)).get('frame-src') ?? [];

    expect(admits(frameSrc, PICKER_FRAME)).toBe(true);
    expect(admits(frameSrc, SANDBOX_ORIGIN)).toBe(true);
    expect(admits(frameSrc, FORMS_RESPONSE)).toBe(false);
    expect(frameSrc).not.toContain('https://docs.google.com');
  });

  it('keeps the host-wide Google Docs frame while no renderer origin is configured', async () => {
    const frameSrc = (await directivesFor(undefined)).get('frame-src') ?? [];

    expect(frameSrc).toContain('https://docs.google.com');
  });
});
