import type { NextRequest } from 'next/server';
import { getClientIpForRateLimit } from './rate-limit';

const IPV4_ADDRESS =
  /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/u;
const IPV4_MAPPED_IPV6 = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/iu;

/** The eight 16-bit groups of an IPv6 address, or null when it is not one. */
function ipv6Groups(address: string): number[] | null {
  const halves = address.split('::');
  if (halves.length > 2) return null;
  const parse = (part: string): number[] | null => {
    if (part === '') return [];
    const groups = part.split(':');
    if (groups.some((group) => !/^[0-9a-f]{1,4}$/iu.test(group))) return null;
    return groups.map((group) => Number.parseInt(group, 16));
  };
  const head = parse(halves[0]!);
  const tail = halves.length === 2 ? parse(halves[1]!) : [];
  if (!head || !tail) return null;
  if (halves.length === 1) return head.length === 8 ? head : null;
  const missing = 8 - head.length - tail.length;
  return missing >= 1 ? [...head, ...new Array<number>(missing).fill(0), ...tail] : null;
}

/**
 * The network a request comes from, for a cap shared across accounts: an IPv4
 * address, or the /64 an IPv6 address sits in, since one subscriber line is
 * handed a whole /64 and rotates through it at will. Null when the request
 * carries no address that parses, so the caller applies no network cap rather
 * than pooling every such request into one bucket.
 */
export function clientNetworkIdentifier(request: NextRequest): string | null {
  const raw = getClientIpForRateLimit(request)
    .trim()
    .replace(/^\[|\]$/gu, '')
    .replace(/%.*$/u, '');
  const mapped = IPV4_MAPPED_IPV6.exec(raw)?.[1];
  const v4 = mapped ?? raw;
  if (IPV4_ADDRESS.test(v4)) return `net4:${v4}`;
  const groups = ipv6Groups(raw);
  if (!groups) return null;
  return `net6:${groups
    .slice(0, 4)
    .map((group) => group.toString(16))
    .join(':')}::/64`;
}
