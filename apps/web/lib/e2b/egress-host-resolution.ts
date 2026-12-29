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

/** The answers that say a name has no address of that family, which most hosts lack for IPv6. */
const NO_SUCH_ADDRESS: ReadonlySet<unknown> = new Set([dns.NODATA, dns.NOTFOUND]);

/** One family's addresses, none when the name has none. A lookup that failed says nothing and throws. */
async function addressesOf(lookup: Promise<string[]>, timeoutMs: number): Promise<string[]> {
  try {
    return await withTimeout(lookup, timeoutMs);
  } catch (error) {
    if (NO_SUCH_ADDRESS.has((error as NodeJS.ErrnoException).code)) return [];
    throw error;
  }
}

/**
 * Both families have to answer: the sandbox reaches a host over either, so a
 * public address in one does not vouch for the other.
 */
async function resolveHostAddresses(
  hostname: string,
  resolver: EgressHostResolver,
  timeoutMs: number,
): Promise<string[]> {
  const [ipv4, ipv6] = await Promise.all([
    addressesOf(resolver.resolve4(hostname), timeoutMs),
    addressesOf(resolver.resolve6(hostname), timeoutMs),
  ]);
  return [...ipv4, ...ipv6];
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
