import type { NextRequest } from 'next/server';

import { clientIpRateLimitIdentifier, getClientIpForRateLimit } from '@/lib/rate-limit';

/**
 * The caller's network for a public, per-IP budget: an IPv4 address as is, an
 * IPv6 address by its /64, since one subscriber is routinely given a whole /64
 * and could otherwise rotate through it for a fresh budget per request. Kept
 * beside rate-limit.ts rather than in it, so the many tests that mock that
 * module whole are not asked to name two more exports.
 */
export function clientNetworkRateLimitIdentifier(request: NextRequest): string {
  const ip = getClientIpForRateLimit(request);
  const perIp = clientIpRateLimitIdentifier(request);
  return `${perIp.slice(0, perIp.length - ip.length)}${networkOf(ip)}`;
}

export function networkOf(ip: string): string {
  if (!ip.includes(':')) return ip;
  const bare = ip
    .replace(/^\[|\]$/g, '')
    .split('%')[0]!
    .toLowerCase();
  const [head = '', tail = ''] = bare.split('::');
  const headParts = head ? head.split(':') : [];
  const tailParts = tail ? tail.split(':') : [];
  if (tailParts.at(-1)?.includes('.')) return bare; // IPv4-mapped: keep whole
  const missing = 8 - headParts.length - tailParts.length;
  const groups = bare.includes('::')
    ? [...headParts, ...Array.from({ length: Math.max(0, missing) }, () => '0'), ...tailParts]
    : headParts;
  if (groups.length !== 8) return bare;
  return `${groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ''))
    .join(':')}::/64`;
}

/**
 * The network a Free request comes from, for the cap its accounts share: an
 * IPv4 address, or an IPv6 /64. Undefined when the address is unknown, since
 * every such request would otherwise share one cap.
 */
export function clientNetworkIdentifier(request: NextRequest): string | undefined {
  const ip = clientIpRateLimitIdentifier(request)?.replace(/^ip:/, '');
  return ip && ip !== 'unknown' ? networkOf(ip) : undefined;
}
