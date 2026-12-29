import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { InvalidExtraEgressHostsError } from '../egress-hosts';
import {
  assertExtraEgressHostsResolveSafely,
  extraEgressHostsOpenNow,
  type EgressHostResolver,
} from '../egress-host-resolution';

function fakeResolver(addresses: {
  v4?: Record<string, string[]>;
  v6?: Record<string, string[]>;
  fail?: Set<string>;
}): EgressHostResolver {
  return {
    async resolve4(hostname: string) {
      if (addresses.fail?.has(hostname)) throw new Error('ENOTFOUND');
      const result = addresses.v4?.[hostname];
      if (!result) throw Object.assign(new Error('ENODATA'), { code: 'ENODATA' });
      return result;
    },
    async resolve6(hostname: string) {
      if (addresses.fail?.has(hostname)) throw new Error('ENOTFOUND');
      const result = addresses.v6?.[hostname];
      if (!result) throw Object.assign(new Error('ENODATA'), { code: 'ENODATA' });
      return result;
    },
  };
}

describe('assertExtraEgressHostsResolveSafely', () => {
  it('allows a host that resolves only to public addresses', async () => {
    const resolver = fakeResolver({ v4: { 'reports.example.com': ['93.184.216.34'] } });
    await expect(
      assertExtraEgressHostsResolveSafely(['reports.example.com'], { resolver }),
    ).resolves.toBeUndefined();
  });

  it('rejects a host whose A record is the cloud metadata address', async () => {
    const resolver = fakeResolver({
      v4: { 'metadata.169.254.169.254.nip.io': ['169.254.169.254'] },
    });
    await expect(
      assertExtraEgressHostsResolveSafely(['metadata.169.254.169.254.nip.io'], { resolver }),
    ).rejects.toThrow(InvalidExtraEgressHostsError);
  });

  it('rejects a host that resolves into an RFC1918 private range', async () => {
    const resolver = fakeResolver({ v4: { 'internal.example.com': ['10.20.30.40'] } });
    await expect(
      assertExtraEgressHostsResolveSafely(['internal.example.com'], { resolver }),
    ).rejects.toThrow(InvalidExtraEgressHostsError);
  });

  it('rejects a host that resolves into an IPv6 unique-local range', async () => {
    const resolver = fakeResolver({ v6: { 'internal.example.com': ['fd12:3456:789a::1'] } });
    await expect(
      assertExtraEgressHostsResolveSafely(['internal.example.com'], { resolver }),
    ).rejects.toThrow(InvalidExtraEgressHostsError);
  });

  it.each(['100.64.0.10', '198.18.0.1', '192.0.0.192', '::ffff:10.0.0.5', '64:ff9b::a00:5'])(
    'rejects a host at %s, which is not a public address either',
    async (address) => {
      const resolver = fakeResolver(
        address.includes(':')
          ? { v6: { 'inside.example.com': [address] } }
          : { v4: { 'inside.example.com': [address] } },
      );
      await expect(
        assertExtraEgressHostsResolveSafely(['inside.example.com'], { resolver }),
      ).rejects.toThrow(InvalidExtraEgressHostsError);
    },
  );

  it.each(['resolve4', 'resolve6'] as const)(
    'refuses a host when %s fails, though the other family is public',
    async (failing) => {
      const resolver = {
        resolve4: async () => ['93.184.216.34'],
        resolve6: async () => ['2606:2800:220:1:248:1893:25c8:1946'],
        [failing]: async () => {
          throw Object.assign(new Error('queryA ESERVFAIL'), { code: 'ESERVFAIL' });
        },
      };
      await expect(
        assertExtraEgressHostsResolveSafely(['reports.example.com'], { resolver }),
      ).rejects.toThrow('could not be resolved');
    },
  );

  it('leaves out of a reopened sandbox the hosts that moved, vanished or were wildcards', async () => {
    const resolver = fakeResolver({
      v4: { 'reports.example.com': ['93.184.216.34'], 'moved.example.com': ['169.254.169.254'] },
      fail: new Set(['gone.example.com']),
    });
    await expect(
      extraEgressHostsOpenNow(
        ['reports.example.com', 'moved.example.com', 'gone.example.com', '*.example.com'],
        { resolver },
      ),
    ).resolves.toEqual(['reports.example.com']);
  });

  it('rejects a host that fails to resolve at all', async () => {
    const resolver = fakeResolver({ fail: new Set(['ghost.example.com']) });
    await expect(
      assertExtraEgressHostsResolveSafely(['ghost.example.com'], { resolver }),
    ).rejects.toThrow(InvalidExtraEgressHostsError);
  });

  it('refuses a wildcard host whose apex is private', async () => {
    const resolver = fakeResolver({ v4: { 'example.com': ['10.0.0.5'] } });
    await expect(
      assertExtraEgressHostsResolveSafely(['*.example.com'], { resolver }),
    ).rejects.toThrow(InvalidExtraEgressHostsError);
  });

  // WEB-CODE-WILDCARD-EGRESS-APEX-ONLY-01: the sandbox allows every subdomain
  // a wildcard names, and no lookup made now can say where each of them
  // resolves, so a public apex proves nothing about internal.example.com.
  it('refuses a wildcard host even when its apex resolves only to public addresses', async () => {
    let looked = false;
    const resolver = fakeResolver({
      v4: { 'example.com': ['93.184.216.34'], 'internal.example.com': ['169.254.169.254'] },
    });
    const watching: EgressHostResolver = {
      resolve4: (host) => ((looked = true), resolver.resolve4(host)),
      resolve6: (host) => ((looked = true), resolver.resolve6(host)),
    };
    await expect(
      assertExtraEgressHostsResolveSafely(['*.example.com'], { resolver: watching }),
    ).rejects.toThrow(/wildcard/i);
    expect(looked).toBe(false);
  });

  it('refuses the whole list when one entry is a wildcard', async () => {
    const resolver = fakeResolver({
      v4: { 'reports.example.com': ['93.184.216.34'], 'example.org': ['93.184.216.35'] },
    });
    await expect(
      assertExtraEgressHostsResolveSafely(['reports.example.com', '*.example.org'], { resolver }),
    ).rejects.toThrow(InvalidExtraEgressHostsError);
  });

  it('is a no-op for an empty host list and never calls the resolver', async () => {
    let called = false;
    const resolver: EgressHostResolver = {
      async resolve4() {
        called = true;
        return [];
      },
      async resolve6() {
        called = true;
        return [];
      },
    };
    await assertExtraEgressHostsResolveSafely([], { resolver });
    expect(called).toBe(false);
  });

  it('allows a host reachable only over IPv6 with a public address', async () => {
    const resolver = fakeResolver({ v6: { 'v6only.example.com': ['2606:4700::1111'] } });
    await expect(
      assertExtraEgressHostsResolveSafely(['v6only.example.com'], { resolver }),
    ).resolves.toBeUndefined();
  });
});
