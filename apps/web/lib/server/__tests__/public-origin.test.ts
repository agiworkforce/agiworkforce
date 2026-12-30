import { afterEach, describe, expect, it, vi } from 'vitest';

import { publicOrigin } from '@/lib/server/public-origin';

function originOf(url: string, headers: Record<string, string> = {}): string {
  return publicOrigin(new Request(url, { headers }));
}

describe('publicOrigin', () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each(['https://localhost:3001', 'http://127.0.0.1:3001', 'https://0.0.0.0:3000'])(
    'names the configured site when the server only knows its own port (%s)',
    (own) => {
      vi.stubEnv('NODE_ENV', 'production');
      vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://site.example/');
      expect(originOf(`${own}/api/auth/device/code`)).toBe('https://site.example');
    },
  );

  it('keeps a public address, so a preview never links to the main site', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://site.example');
    expect(originOf('https://preview.example/api/checkout')).toBe('https://preview.example');
  });

  it('never follows a forwarded host', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://site.example');
    expect(originOf('https://localhost:3001/x', { 'x-forwarded-host': 'evil.example' })).toBe(
      'https://site.example',
    );
  });

  it('keeps the local address in development and when nothing usable is configured', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://site.example');
    expect(originOf('http://localhost:3377/x')).toBe('http://localhost:3377');
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'not an address');
    expect(originOf('http://localhost:3001/x')).toBe('http://localhost:3001');
  });
});
