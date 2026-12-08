import type { IncomingMessage } from 'node:http';
import { isIP } from 'node:net';
import { ipKeyGenerator } from 'express-rate-limit';
import { TRUSTED_PROXY_HOPS_DEFAULT } from './constants.js';

const TRUSTED_VALUES = new Set(['true', '1']);
const DIRECT_VALUES = new Set(['false', '0']);

export type ProxyTrustDeclaration = 'trusted' | 'direct' | 'undeclared';

export function proxyTrustDeclaration(env: NodeJS.ProcessEnv = process.env): ProxyTrustDeclaration {
  const value = env['TRUST_PROXY'];
  if (value !== undefined && TRUSTED_VALUES.has(value)) return 'trusted';
  if (value !== undefined && DIRECT_VALUES.has(value)) return 'direct';
  return 'undeclared';
}

export function isProxyTrusted(env: NodeJS.ProcessEnv = process.env): boolean {
  return proxyTrustDeclaration(env) === 'trusted';
}

/**
 * Behind a hosting proxy the socket peer is the proxy, so a production relay
 * that guessed would key every client on one address. Production must say
 * which source it reads; the answer is null when it may start.
 */
export function undeclaredProxyTrustProblem(env: NodeJS.ProcessEnv = process.env): string | null {
  if (env['NODE_ENV'] !== 'production') return null;
  if (proxyTrustDeclaration(env) !== 'undeclared') return null;
  return (
    'TRUST_PROXY must be declared in production: "true" behind a proxy that writes ' +
    'X-Forwarded-For (with TRUSTED_PROXY_HOPS), or "false" when clients connect directly.'
  );
}

export function resolveTrustedProxyHops(env: NodeJS.ProcessEnv = process.env): number {
  const configured = Number(env['TRUSTED_PROXY_HOPS'] ?? TRUSTED_PROXY_HOPS_DEFAULT);
  return Number.isInteger(configured) && configured > 0 ? configured : TRUSTED_PROXY_HOPS_DEFAULT;
}

export function forwardedChain(req: IncomingMessage): string[] {
  const forwardedFor = req.headers['x-forwarded-for'];
  return (Array.isArray(forwardedFor) ? forwardedFor.join(',') : (forwardedFor ?? ''))
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function resolveClientIp(
  req: IncomingMessage,
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  if (!isProxyTrusted(env)) return req.socket.remoteAddress ?? null;

  const chain = forwardedChain(req);

  // Each proxy appends the peer it observed, so only the entry `hops` from the right was written
  // by a trusted proxy; everything left of it is client-supplied and spoofable. Without that
  // entry the socket peer is the proxy itself, which every client shares, so there is no answer.
  const claimed = chain[chain.length - resolveTrustedProxyHops(env)];
  return claimed && isIP(claimed) !== 0 ? claimed : null;
}

/**
 * The identity every per-client limit, blacklist and lockout keys on. One host
 * can pick any address in its IPv6 prefix, so IPv6 collapses to the /56 the
 * HTTP limiters already use; an IPv4-mapped address becomes its IPv4 form.
 * Null when the input is not an address.
 */
export function clientKey(ip: string): string | null {
  return isIP(ip) === 0 ? null : ipKeyGenerator(ip);
}

export function resolveClientKey(
  req: IncomingMessage,
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  const ip = resolveClientIp(req, env);
  return ip === null ? null : clientKey(ip);
}
