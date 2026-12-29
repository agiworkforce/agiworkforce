import 'server-only';

import dns from 'node:dns/promises';
import { InvalidExtraEgressHostsError } from '@/lib/e2b/egress-hosts';
import { isInternalHostname } from '@/lib/egress-policy';
import { logger } from '@/lib/logger';

export const EGRESS_HOST_RESOLUTION_TIMEOUT_MS = 2_000;

export interface EgressHostResolver {
  resolve4(hostname: string): Promise<string[]>;
  resolve6(hostname: string): Promise<string[]>;
}

const defaultResolver: EgressHostResolver = {
  resolve4: (hostname) => dns.resolve4(hostname),
  resolve6: (hostname) => dns.resolve6(hostname),
};

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('DNS resolution timed out')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function resolveHostAddresses(
  hostname: string,
  resolver: EgressHostResolver,
  timeoutMs: number,
): Promise<string[]> {
  const [ipv4, ipv6] = await Promise.allSettled([
    withTimeout(resolver.resolve4(hostname), timeoutMs),
    withTimeout(resolver.resolve6(hostname), timeoutMs),
  ]);
  if (ipv4.status === 'rejected' && ipv6.status === 'rejected') {
    throw ipv4.reason instanceof Error ? ipv4.reason : new Error(String(ipv4.reason));
  }
  const addresses: string[] = [];
  if (ipv4.status === 'fulfilled') addresses.push(...ipv4.value);
  if (ipv6.status === 'fulfilled') addresses.push(...ipv6.value);
  return addresses;
}

export async function assertExtraEgressHostsResolveSafely(
  hosts: readonly string[],
  options: { resolver?: EgressHostResolver; timeoutMs?: number } = {},
): Promise<void> {
  const resolver = options.resolver ?? defaultResolver;
  const timeoutMs = options.timeoutMs ?? EGRESS_HOST_RESOLUTION_TIMEOUT_MS;

  // A wildcard admits every subdomain, and each of those resolves wherever its
  // owner points it; a lookup of the apex, or of any one name, proves nothing
  // about the rest. Nothing here can show a wildcard stays off private
  // addresses, so it is refused before any lookup (WEB-CODE-WILDCARD-EGRESS-APEX-ONLY-01).
  const wildcard = hosts.find((host) => host.startsWith('*.'));
  if (wildcard) {
    throw new InvalidExtraEgressHostsError(
      `"${wildcard}" is a wildcard. Each subdomain could point at a private address, so list the exact hostnames the session needs instead`,
    );
  }

  await Promise.all(
    hosts.map(async (host) => {
      let addresses: string[];
      try {
        addresses = await resolveHostAddresses(host, resolver, timeoutMs);
      } catch {
        throw new InvalidExtraEgressHostsError(`"${host}" could not be resolved`);
      }
      if (addresses.length === 0) {
        throw new InvalidExtraEgressHostsError(`"${host}" could not be resolved`);
      }
      if (addresses.some((address) => isInternalHostname(address))) {
        throw new InvalidExtraEgressHostsError(
          `"${host}" resolves to a private, loopback, or link-local address and cannot be used as an extra egress host`,
        );
      }
    }),
  );
}

/**
 * The saved hosts a sandbox may be opened with now. A host was checked when its
 * session was made, and its owner can point it somewhere else since, so each
 * opening looks again and leaves out a host that is private or has no address.
 * The saved list keeps it: the next opening asks again.
 */
export async function extraEgressHostsOpenNow(
  hosts: readonly string[],
  options: { resolver?: EgressHostResolver; timeoutMs?: number } = {},
): Promise<string[]> {
  const checked = await Promise.all(
    hosts.map(async (host) => {
      try {
        await assertExtraEgressHostsResolveSafely([host], options);
        return host;
      } catch (err) {
        if (!(err instanceof InvalidExtraEgressHostsError)) throw err;
        logger.warn({ host }, '[e2b] saved extra host left out of the sandbox network');
        return null;
      }
    }),
  );
  return checked.filter((host): host is string => host !== null);
}
