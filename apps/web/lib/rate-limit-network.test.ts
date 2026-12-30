import { NextRequest } from 'next/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  clientIpRateLimitIdentifier: (request: NextRequest) =>
    `ip:${request.headers.get('x-real-ip') ?? 'unknown'}`,
  getClientIpForRateLimit: (request: NextRequest) => request.headers.get('x-real-ip') ?? 'unknown',
}));

import { clientNetworkIdentifier } from './rate-limit-network';

const from = (ip?: string) =>
  clientNetworkIdentifier(
    new NextRequest('https://agiworkforce.com/api', ip ? { headers: { 'x-real-ip': ip } } : {}),
  );

describe('clientNetworkIdentifier', () => {
  it('names an IPv4 address as it is and an IPv6 address by its /64', () => {
    expect(from('203.0.113.7')).toBe('203.0.113.7');
    expect(from('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2::/64');
    expect(from('2001:db8:1:2:bbbb::9')).toBe(from('2001:db8:1:2:aaaa::1'));
    expect(from('2001:db8:1:3::1')).not.toBe(from('2001:db8:1:2::1'));
  });

  it('names no network when the address is unknown, so strangers never share one cap', () => {
    expect(from()).toBeUndefined();
  });
});
