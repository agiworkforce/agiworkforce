import { afterEach, describe, expect, it, vi } from 'vitest';

import { BROWSER_SENTRY_DSN_ENV, sentryIngestOrigin } from './sentry-ingest-origin';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('sentryIngestOrigin', () => {
  it('returns the ingest origin of the browser DSN without its public key or project', () => {
    expect(
      sentryIngestOrigin({
        [BROWSER_SENTRY_DSN_ENV]: 'https://0123abcd@o42.ingest.us.sentry.example/4500000000000001',
      }),
    ).toBe('https://o42.ingest.us.sentry.example');
  });

  it('keeps an explicit port, which is part of the origin', () => {
    expect(
      sentryIngestOrigin({ [BROWSER_SENTRY_DSN_ENV]: 'https://key@errors.example.test:8443/7' }),
    ).toBe('https://errors.example.test:8443');
  });

  it('reads the browser DSN from the environment by default', () => {
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', 'https://key@o9.ingest.sentry.example/1');
    expect(sentryIngestOrigin()).toBe('https://o9.ingest.sentry.example');
  });

  it.each([
    ['unset', undefined],
    ['blank', '   '],
    ['plain http', 'http://key@o1.ingest.sentry.example/1'],
    ['not a url', 'o1.ingest.sentry.example'],
    ['a csp-breaking host', "https://key@a.example;script-src 'unsafe-inline'/1"],
  ])('adds nothing for %s', (_label, dsn) => {
    expect(sentryIngestOrigin({ [BROWSER_SENTRY_DSN_ENV]: dsn })).toBeUndefined();
  });

  it('ignores the server-only DSN, which no browser posts to', () => {
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', '');
    vi.stubEnv('SENTRY_DSN', 'https://key@o9.ingest.sentry.example/1');
    expect(sentryIngestOrigin()).toBeUndefined();
  });
});
