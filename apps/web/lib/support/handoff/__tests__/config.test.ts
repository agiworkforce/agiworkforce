import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_FALLBACK_EMAIL, getHandoffConfig, isValidEmail } from '../config';

beforeEach(() => {
  vi.unstubAllEnvs();
  for (const key of [
    'AGI_SUPPORT_FALLBACK_EMAIL',
    'AGI_SUPPORT_FROM_EMAIL',
    'AGI_SUPPORT_HANDOFF_POLL_INTERVAL_MS',
    'RESEND_API_KEY',
  ]) {
    vi.stubEnv(key, '');
  }
});

afterEach(() => vi.unstubAllEnvs());

describe('getHandoffConfig · fail-closed defaults', () => {
  it('reports email as UNCONFIGURED without RESEND_API_KEY, even though the addresses default', () => {
    const config = getHandoffConfig();
    expect(config.fallbackEmail).toBe(DEFAULT_FALLBACK_EMAIL);
    expect(config.fromEmail).toBe(DEFAULT_FALLBACK_EMAIL);
    expect(config.emailConfigured).toBe(false);
  });

  it('only reports email configured when a key AND valid addresses are present', () => {
    vi.stubEnv('RESEND_API_KEY', 're_test');
    expect(getHandoffConfig().emailConfigured).toBe(true);
  });

  it('falls back to the default address when the configured one is junk, rather than pretending it is valid', () => {
    vi.stubEnv('AGI_SUPPORT_FALLBACK_EMAIL', 'not-an-address');
    expect(getHandoffConfig().fallbackEmail).toBe(DEFAULT_FALLBACK_EMAIL);
  });

  it('clamps a nonsense poll interval instead of disabling polling', () => {
    expect(getHandoffConfig().pollIntervalMs).toBe(3000);

    vi.stubEnv('AGI_SUPPORT_HANDOFF_POLL_INTERVAL_MS', '0');
    expect(getHandoffConfig().pollIntervalMs).toBe(1000);

    vi.stubEnv('AGI_SUPPORT_HANDOFF_POLL_INTERVAL_MS', '999999');
    expect(getHandoffConfig().pollIntervalMs).toBe(60_000);

    vi.stubEnv('AGI_SUPPORT_HANDOFF_POLL_INTERVAL_MS', 'banana');
    expect(getHandoffConfig().pollIntervalMs).toBe(3000);
  });
});

describe('isValidEmail', () => {
  it.each(['a@b.co', 'customer@example.com', 'first.last@sub.domain.org'])(
    'accepts %s',
    (value) => {
      expect(isValidEmail(value)).toBe(true);
    },
  );

  it.each(['', 'nope', 'a@b', 'a@@b.com', 'a b@c.com', undefined, null])('rejects %s', (value) => {
    expect(isValidEmail(value as string | null | undefined)).toBe(false);
  });
});
