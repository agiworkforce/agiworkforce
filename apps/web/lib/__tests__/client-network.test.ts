import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

// BILLING-FREE-NETWORK-CAP-PARTIAL-01: the Free per-network cap was keyed by the
// full IPv6 address, which one subscriber line rotates through at will, and
// put every request with no address into one shared bucket.
describe('the network a request comes from, for a cap shared across accounts', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  const from = (address: string | null) =>
    ({
      headers: new Headers(address === null ? {} : { 'x-real-ip': address }),
    }) as unknown as NextRequest;

  it('keys IPv4 by its address', async () => {
    const { clientNetworkIdentifier } = await import('../client-network');

    expect(clientNetworkIdentifier(from('203.0.113.7'))).toBe('net4:203.0.113.7');
    expect(clientNetworkIdentifier(from('::ffff:203.0.113.7'))).toBe('net4:203.0.113.7');
  });

  it('keys every IPv6 address in one /64 to the same network', async () => {
    const { clientNetworkIdentifier } = await import('../client-network');

    const first = clientNetworkIdentifier(from('2001:db8:1:2:aaaa:bbbb:cccc:dddd'));
    const rotated = clientNetworkIdentifier(from('2001:0db8:0001:0002::1'));
    const neighbour = clientNetworkIdentifier(from('2001:db8:1:3::1'));

    expect(first).toBe('net6:2001:db8:1:2::/64');
    expect(rotated).toBe(first);
    expect(neighbour).not.toBe(first);
  });

  it('names no network for a request with no parseable address, instead of one shared bucket', async () => {
    const { clientNetworkIdentifier } = await import('../client-network');

    expect(clientNetworkIdentifier(from(null))).toBeNull();
    expect(clientNetworkIdentifier(from('not-an-address'))).toBeNull();
    expect(clientNetworkIdentifier(from('2001:db8::1::2'))).toBeNull();
  });
});
