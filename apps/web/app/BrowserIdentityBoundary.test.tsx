// @vitest-environment node

import { use, type ReactNode } from 'react';
import { PassThrough } from 'node:stream';
import { renderToPipeableStream } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowserIdentityBoundary } from './BrowserIdentityBoundary';
import { BrowserIdentityBoundaryClient } from './BrowserIdentityBoundaryClient';
import { useSession } from '@/lib/identity/client';

const navigation = vi.hoisted(() => ({ pathname: '/', segments: [] as string[] }));
const requestHeaders = vi.hoisted(() => ({ nonce: null as string | null }));
type HeadersModule = typeof import('next/headers');
const MISSING_PROVIDER_ERROR = /useAuth[\s\S]*ClerkProvider/;

vi.mock('next/navigation', async (importOriginal) => {
  type NavigationModule = typeof import('next/navigation');
  const actual = await importOriginal<NavigationModule>();
  return {
    ...actual,
    usePathname: () => navigation.pathname,
    useSelectedLayoutSegments: () => navigation.segments,
    useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  };
});

vi.mock('next/headers', async (importOriginal) => ({
  ...(await importOriginal<HeadersModule>()),
  headers: async () => ({
    get: (name: string) => (name === 'x-nonce' ? requestHeaders.nonce : null),
  }),
}));

function SessionReader() {
  const session = useSession();
  return <p>{session.userId ?? 'Anonymous artifact viewer'}</p>;
}

function renderServer(element: ReactNode): Promise<string> {
  return new Promise((resolve, reject) => {
    const output = new PassThrough();
    let html = '';
    output.on('data', (chunk: Buffer) => {
      html += chunk.toString();
    });
    output.on('end', () => resolve(html));
    output.on('error', reject);
    const stream = renderToPipeableStream(element, {
      onAllReady: () => stream.pipe(output),
      onError: reject,
      onShellError: () => output.destroy(),
    });
  });
}

function firstHtml(element: ReactNode): Promise<string> {
  return new Promise((resolve, reject) => {
    const output = new PassThrough();
    let html = '';
    output.on('data', (chunk: Buffer) => {
      html += chunk.toString();
    });
    output.on('end', () => resolve(html));
    output.on('error', reject);
    const stream = renderToPipeableStream(element, {
      onShellReady: () => stream.pipe(output),
      onError: reject,
      onShellError: () => output.destroy(),
    });
  });
}

function LateText({ text }: { text: Promise<string> }) {
  return <p>{use(text)}</p>;
}

function lateText(): Promise<string> {
  return new Promise((resolve) => setTimeout(() => resolve('What each plan costs'), 20));
}

describe('BrowserIdentityBoundary', () => {
  const fetch = vi.fn(() => Promise.reject(new Error('Network is unavailable in this control')));

  beforeEach(() => {
    vi.stubEnv(
      'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY',
      `pk_test_${Buffer.from('clerk-fixture.invalid$').toString('base64')}`,
    );
    vi.stubGlobal('fetch', fetch);
    navigation.pathname = '/';
    navigation.segments = [];
  });

  afterEach(() => {
    try {
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });

  it('detects the real missing-provider failure without replacing the session hook', async () => {
    await expect(renderServer(<SessionReader />)).rejects.toThrow(MISSING_PROVIDER_ERROR);
  });

  it.each(['direct', 'rewrite'])(
    'supplies the real provider for a %s published-artifact route',
    async (mode) => {
      const token = 'a'.repeat(24);
      navigation.pathname = mode === 'direct' ? `/shared-artifact/${token}` : '/';
      navigation.segments = mode === 'direct' ? [] : ['shared-artifact', token];
      await expect(
        renderServer(
          <BrowserIdentityBoundaryClient nonce="">
            <SessionReader />
          </BrowserIdentityBoundaryClient>,
        ),
      ).resolves.toContain('Anonymous artifact viewer');
      await expect(renderServer(<SessionReader />)).rejects.toThrow(MISSING_PROVIDER_ERROR);
    },
  );

  // WEB-CSP-SCRIPT-GADGET-HOSTS-01: under 'strict-dynamic' the script tag the provider writes into
  // the server HTML runs only if it carries the page's nonce.
  it('puts the page nonce on the identity script tag the provider renders', async () => {
    navigation.pathname = '/pricing';
    const html = await renderServer(
      <BrowserIdentityBoundaryClient nonce="page-nonce-1">
        <SessionReader />
      </BrowserIdentityBoundaryClient>,
    );

    const tag = html.match(/<script[^>]*data-clerk-js-script[^>]*>/u)?.[0];
    expect(tag, 'the identity script tag is not in the server HTML').toBeDefined();
    expect(tag).toContain('nonce="page-nonce-1"');
  });

  it('reads the nonce the proxy set on the request and hands it to the provider', async () => {
    navigation.pathname = '/pricing';
    requestHeaders.nonce = 'request-nonce-2';
    const element = await BrowserIdentityBoundary({ children: <SessionReader /> });
    const html = await renderServer(element);

    const tag = html.match(/<script[^>]*data-clerk-js-script[^>]*>/u)?.[0];
    expect(tag).toContain('nonce="request-nonce-2"');
  });

  it.each(['/pricing', '/plugins/example', '/gallery/example'])(
    'sends the text of %s in the page itself, not in a block that a script swaps in',
    async (pathname) => {
      navigation.pathname = pathname;
      const html = await firstHtml(
        <BrowserIdentityBoundaryClient nonce="">
          <LateText text={lateText()} />
        </BrowserIdentityBoundaryClient>,
      );

      expect(html).toContain('What each plan costs');
      expect(html).not.toMatch(/<div hidden/u);
    },
  );
});
