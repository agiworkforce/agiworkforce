import { afterEach, describe, expect, it, vi } from 'vitest';

import { isLocalProviderAddress } from './local-provider-address';

const TEST_MODEL = 'http://127.0.0.1:4010/v1';

afterEach(() => vi.unstubAllEnvs());

describe('isLocalProviderAddress', () => {
  it.each(['http://localhost:3000', 'http://127.0.0.1:3000', 'http://[::1]:3000'])(
    'lets a site at %s use a provider on this machine',
    (site) => {
      vi.stubEnv('NEXT_PUBLIC_APP_URL', site);
      expect(isLocalProviderAddress(TEST_MODEL)).toBe(true);
      expect(isLocalProviderAddress('http://localhost:1234')).toBe(true);
    },
  );

  it.each([
    'https://agiworkforce.com',
    'https://localhost.example.com',
    'https://127.0.0.1.example.com',
    'not an address',
    '',
  ])('refuses it to a site at "%s"', (site) => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', site);
    expect(isLocalProviderAddress(TEST_MODEL)).toBe(false);
  });

  it.each([
    'http://192.168.1.10:4010/v1',
    'http://10.0.0.2/v1',
    'http://169.254.169.254/latest/meta-data',
    'http://localhost.example.com/v1',
    'https://api.example.com/v1',
    'file:///etc/passwd',
    'not an address',
  ])('leaves %s to the egress policy', (address) => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'http://localhost:3000');
    expect(isLocalProviderAddress(address)).toBe(false);
  });
});
