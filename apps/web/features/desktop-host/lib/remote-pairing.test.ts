import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: async (h: HeadersInit) => h,
}));
vi.mock('./runtime-client', async (importOriginal) => ({
  ...(await importOriginal<RuntimeClientModule>()),
  startRemoteControl: vi.fn(),
  stopRemoteControl: vi.fn(),
}));

import { beginRemotePairing, PAIR_FAILED } from './remote-pairing';
type CsrfModule = typeof import('@/lib/client/csrf');
type RuntimeClientModule = typeof import('./runtime-client');

function respondWith(status: number, body: unknown): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status })),
  );
}

describe('beginRemotePairing refusals', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows a plain sentence when the computer is not registered', async () => {
    respondWith(403, { error: 'device_not_registered' });
    const error = await beginRemotePairing().catch((e: Error) => e);
    expect((error as Error).message).toContain('has not finished signing in');
    expect((error as Error).message).not.toContain('device_not_registered');
  });

  it('keeps an unmapped server error as it is', async () => {
    respondWith(429, { error: 'Too many requests' });
    await expect(beginRemotePairing()).rejects.toThrow('Too many requests');
  });

  it('falls back to the generic message without an error field', async () => {
    respondWith(500, {});
    await expect(beginRemotePairing()).rejects.toThrow(PAIR_FAILED);
  });
});
