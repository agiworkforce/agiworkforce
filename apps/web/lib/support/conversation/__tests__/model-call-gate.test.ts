import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type RateLimitModule = typeof import('@/lib/rate-limit');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const mocks = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
  readSetting: vi.fn(async () => 30),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  checkRateLimit: mocks.checkRateLimit,
}));
vi.mock('@/lib/server/settings-registry', async (importOriginal) => ({
  ...(await importOriginal<SettingsRegistryModule>()),
  readSetting: mocks.readSetting,
}));

import { rateLimitConfigs } from '@/lib/rate-limit';
import { networkOf } from '@/lib/rate-limit-network';
import { supportModelCallGate } from '../model-call-gate';

type LoggerModule = typeof import('@/lib/logger');
type SettingsRegistryModule = typeof import('@/lib/server/settings-registry');

function request(ip: string): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/support/conversations', {
    headers: { 'x-real-ip': ip },
  });
}

const allowed = { success: true, limit: 1, remaining: 1, reset: 0, headers: {}, identifier: 'x' };

describe('support model-call gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkRateLimit.mockResolvedValue(allowed);
    mocks.readSetting.mockResolvedValue(30);
  });

  it('buckets an IPv6 caller by its /64 and an IPv4 caller by its address', () => {
    expect(networkOf('2001:db8:abcd:12:1:2:3:4')).toBe('2001:db8:abcd:12::/64');
    expect(networkOf('2001:0db8:abcd:0012:ffff::9')).toBe('2001:db8:abcd:12::/64');
    expect(networkOf('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(networkOf('203.0.113.7')).toBe('203.0.113.7');
  });

  it('holds signed-out callers to their share of the deployment ceiling', async () => {
    const admitted = await supportModelCallGate(request('2001:db8:abcd:12::77'), null)();
    expect(admitted).toBe(true);
    const keys = mocks.checkRateLimit.mock.calls.map((call) => [call[1], call[2], call[4]]);
    const ceiling = rateLimitConfigs['support-agent-global-day'].limit;
    expect(keys).toEqual([
      ['support-agent-anon-day', 'ip:2001:db8:abcd:12::/64', undefined],
      ['support-agent-anon-global-day', 'deployment', Math.floor((ceiling * 30) / 100)],
      ['support-agent-global-day', 'deployment', undefined],
    ]);
  });

  it('refuses a signed-out call once the share is used, and all of them at a zero share', async () => {
    mocks.checkRateLimit.mockImplementation(async (_request, key) =>
      key === 'support-agent-anon-global-day' ? { ...allowed, success: false } : allowed,
    );
    expect(await supportModelCallGate(request('203.0.113.7'), null)()).toBe(false);

    mocks.checkRateLimit.mockResolvedValue(allowed);
    mocks.readSetting.mockResolvedValue(0);
    expect(await supportModelCallGate(request('203.0.113.7'), null)()).toBe(false);
  });

  it('never counts a signed-in customer against the signed-out share', async () => {
    expect(await supportModelCallGate(request('203.0.113.7'), 'user_alice')()).toBe(true);
    expect(mocks.checkRateLimit.mock.calls.map((call) => call[1])).toEqual([
      'support-agent-user-day',
      'support-agent-global-day',
    ]);
    expect(mocks.readSetting).not.toHaveBeenCalled();
  });
});
