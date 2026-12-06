import { readFileSync } from 'node:fs';
import type { IncomingHttpHeaders, IncomingMessage } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  clientKey,
  isProxyTrusted,
  proxyTrustDeclaration,
  resolveClientIp,
  resolveClientKey,
  resolveTrustedProxyHops,
  undeclaredProxyTrustProblem,
} from '../src/client-ip.js';
import { WebSocketRateLimiter, WS_CONNECTION_LIMIT } from '../src/middleware/rateLimit.js';
import { readTomlTables, tomlTable } from './deploy/toml-tables.js';
import { startServer } from './websocket/harness.js';

const serviceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const EDGE_SOCKET = '::ffff:10.0.0.7';
const CLIENT_A = '198.51.100.7';
const CLIENT_B = '198.51.100.8';
const SPOOFED = '1.2.3.4';

const PROXIED: NodeJS.ProcessEnv = { TRUST_PROXY: 'true' };
const DIRECT: NodeJS.ProcessEnv = {};

function requestFrom(remoteAddress: string | undefined, headers: IncomingHttpHeaders = {}) {
  return { headers, socket: { remoteAddress } } as unknown as IncomingMessage;
}

describe('resolveClientIp', () => {
  it('ignores a forwarding header entirely when TRUST_PROXY is disabled', () => {
    const req = requestFrom(CLIENT_A, { 'x-forwarded-for': SPOOFED });
    expect(resolveClientIp(req, DIRECT)).toBe(CLIENT_A);
  });

  it('refuses to name a client behind a proxy when no forwarding header is present', () => {
    expect(resolveClientIp(requestFrom(EDGE_SOCKET), PROXIED)).toBeNull();
  });

  it('uses the single entry the edge proxy wrote for an honest client', () => {
    const req = requestFrom(EDGE_SOCKET, { 'x-forwarded-for': CLIENT_A });
    expect(resolveClientIp(req, PROXIED)).toBe(CLIENT_A);
  });

  it('does not identify a client as the IP it declared for itself', () => {
    const req = requestFrom(EDGE_SOCKET, { 'x-forwarded-for': `${SPOOFED}, ${CLIENT_A}` });
    expect(resolveClientIp(req, PROXIED)).toBe(CLIENT_A);
    expect(resolveClientIp(req, PROXIED)).not.toBe(SPOOFED);
  });

  it('ignores a long fabricated chain and keeps the proxy-written entry', () => {
    const req = requestFrom(EDGE_SOCKET, {
      'x-forwarded-for': `${SPOOFED}, 5.6.7.8, 9.9.9.9, ${CLIENT_A}`,
    });
    expect(resolveClientIp(req, PROXIED)).toBe(CLIENT_A);
  });

  it('ignores a fabricated chain split across duplicate headers', () => {
    const req = requestFrom(EDGE_SOCKET, { 'x-forwarded-for': [SPOOFED, CLIENT_A] });
    expect(resolveClientIp(req, PROXIED)).toBe(CLIENT_A);
  });

  it('separates two genuine clients that both declare the same fake IP', () => {
    const a = requestFrom(EDGE_SOCKET, { 'x-forwarded-for': `${SPOOFED}, ${CLIENT_A}` });
    const b = requestFrom(EDGE_SOCKET, { 'x-forwarded-for': `${SPOOFED}, ${CLIENT_B}` });
    expect(resolveClientIp(a, PROXIED)).toBe(CLIENT_A);
    expect(resolveClientIp(b, PROXIED)).toBe(CLIENT_B);
  });

  it('accepts an IPv6 entry written by the proxy', () => {
    const req = requestFrom(EDGE_SOCKET, { 'x-forwarded-for': `${SPOOFED}, 2001:db8::1` });
    expect(resolveClientIp(req, PROXIED)).toBe('2001:db8::1');
  });

  it('refuses to name a client when the selected entry is not an IP', () => {
    const req = requestFrom(EDGE_SOCKET, { 'x-forwarded-for': `${CLIENT_A}, not-an-ip` });
    expect(resolveClientIp(req, PROXIED)).toBeNull();
  });

  it('skips the configured number of hops from the right', () => {
    const req = requestFrom(EDGE_SOCKET, {
      'x-forwarded-for': `${SPOOFED}, ${CLIENT_A}, 192.0.2.50`,
    });
    expect(resolveClientIp(req, { TRUST_PROXY: '1', TRUSTED_PROXY_HOPS: '2' })).toBe(CLIENT_A);
  });

  it('refuses to name a client when the chain is shorter than the hop count', () => {
    const req = requestFrom(EDGE_SOCKET, { 'x-forwarded-for': CLIENT_A });
    expect(resolveClientIp(req, { TRUST_PROXY: '1', TRUSTED_PROXY_HOPS: '3' })).toBeNull();
  });

  it('never collapses every proxied client onto the proxy socket address', () => {
    const a = requestFrom(EDGE_SOCKET);
    const b = requestFrom(EDGE_SOCKET, { 'x-forwarded-for': '' });
    expect(resolveClientIp(a, PROXIED)).toBeNull();
    expect(resolveClientIp(b, PROXIED)).toBeNull();
  });

  it('has no answer without a proxy when the socket has no peer address', () => {
    expect(resolveClientIp(requestFrom(undefined), DIRECT)).toBeNull();
    expect(resolveClientIp(requestFrom(undefined), PROXIED)).toBeNull();
  });
});

describe('the client address on the Fly deployment', () => {
  const flyEnv: NodeJS.ProcessEnv = tomlTable(
    readTomlTables(resolve(serviceRoot, 'fly.toml')),
    'env',
  );
  const FLY_PROXY_SOCKET = 'fdaa:0:1:a7b:1c3:0:a:2';
  const APP_IP = '66.241.124.10';

  it('trusts the Fly proxy from the deployed configuration', () => {
    expect(isProxyTrusted(flyEnv)).toBe(true);
  });

  it('takes the client Fly recorded, not the app address Fly appends after it', () => {
    const req = requestFrom(FLY_PROXY_SOCKET, { 'x-forwarded-for': `${CLIENT_A}, ${APP_IP}` });
    expect(resolveClientIp(req, flyEnv)).toBe(CLIENT_A);
  });

  it('ignores an address the client wrote ahead of the Fly entries', () => {
    const req = requestFrom(FLY_PROXY_SOCKET, {
      'x-forwarded-for': `${SPOOFED}, ${CLIENT_B}, ${APP_IP}`,
    });
    expect(resolveClientIp(req, flyEnv)).toBe(CLIENT_B);
  });

  it('refuses a Fly request that carries only the app address Fly appends', () => {
    const req = requestFrom(FLY_PROXY_SOCKET, { 'x-forwarded-for': APP_IP });
    expect(resolveClientIp(req, flyEnv)).toBeNull();
  });

  it('refuses a Fly request with no forwarding header instead of keying it on the Fly proxy', () => {
    expect(resolveClientIp(requestFrom(FLY_PROXY_SOCKET), flyEnv)).toBeNull();
  });

  it('gives two clients behind the same app address two identities', () => {
    const a = requestFrom(FLY_PROXY_SOCKET, { 'x-forwarded-for': `${CLIENT_A}, ${APP_IP}` });
    const b = requestFrom(FLY_PROXY_SOCKET, { 'x-forwarded-for': `${CLIENT_B}, ${APP_IP}` });
    expect(resolveClientIp(a, flyEnv)).not.toBe(resolveClientIp(b, flyEnv));
  });
});

describe('trusted proxy configuration', () => {
  it('trusts a proxy only for the documented TRUST_PROXY values', () => {
    expect(isProxyTrusted({ TRUST_PROXY: 'true' })).toBe(true);
    expect(isProxyTrusted({ TRUST_PROXY: '1' })).toBe(true);
    expect(isProxyTrusted({ TRUST_PROXY: 'yes' })).toBe(false);
    expect(isProxyTrusted({})).toBe(false);
  });

  it('defaults to a single hop and rejects unusable hop counts', () => {
    expect(resolveTrustedProxyHops({})).toBe(1);
    expect(resolveTrustedProxyHops({ TRUSTED_PROXY_HOPS: '2' })).toBe(2);
    expect(resolveTrustedProxyHops({ TRUSTED_PROXY_HOPS: '0' })).toBe(1);
    expect(resolveTrustedProxyHops({ TRUSTED_PROXY_HOPS: '-3' })).toBe(1);
    expect(resolveTrustedProxyHops({ TRUSTED_PROXY_HOPS: '1.5' })).toBe(1);
    expect(resolveTrustedProxyHops({ TRUSTED_PROXY_HOPS: 'all' })).toBe(1);
  });

  it('never hands Express an unbounded trust-proxy setting', () => {
    const source = readFileSync(resolve(serviceRoot, 'src/index.ts'), 'utf8');
    expect(source).not.toMatch(/app\.set\(\s*'trust proxy'\s*,\s*true\s*\)/);
    expect(source).toMatch(/app\.set\('trust proxy', resolveTrustedProxyHops\(\)\)/);
  });
});

describe('WebSocketRateLimiter identity behind a trusted proxy', () => {
  let limiter: WebSocketRateLimiter;
  let previousTrustProxy: string | undefined;

  beforeEach(() => {
    previousTrustProxy = process.env['TRUST_PROXY'];
    process.env['TRUST_PROXY'] = 'true';
    limiter = new WebSocketRateLimiter();
  });

  afterEach(() => {
    limiter.shutdown();
    if (previousTrustProxy === undefined) delete process.env['TRUST_PROXY'];
    else process.env['TRUST_PROXY'] = previousTrustProxy;
  });

  it('caps a client that mints a fresh declared IP for every connection', () => {
    const results = [];
    for (let attempt = 0; attempt <= WS_CONNECTION_LIMIT; attempt++) {
      const req = requestFrom(EDGE_SOCKET, {
        'x-forwarded-for': `10.10.0.${attempt}, ${CLIENT_A}`,
      });
      expect(limiter.getClientIp(req)).toBe(CLIENT_A);
      results.push(limiter.checkConnection(limiter.getClientIp(req)));
    }

    expect(results.slice(0, WS_CONNECTION_LIMIT).every((result) => result.allowed)).toBe(true);
    expect(results[WS_CONNECTION_LIMIT]?.allowed).toBe(false);
  });

  it('still lets a second genuine client connect after the first is capped', () => {
    const spoofing = requestFrom(EDGE_SOCKET, { 'x-forwarded-for': `${SPOOFED}, ${CLIENT_A}` });
    for (let attempt = 0; attempt <= WS_CONNECTION_LIMIT; attempt++) {
      limiter.checkConnection(limiter.getClientIp(spoofing));
    }

    const other = requestFrom(EDGE_SOCKET, { 'x-forwarded-for': `${SPOOFED}, ${CLIENT_B}` });
    expect(limiter.checkConnection(limiter.getClientIp(other)).allowed).toBe(true);
  });
});

describe('the key every per-client limit uses', () => {
  it('two addresses in one /56 share a key', () => {
    expect(clientKey('2001:db8:0:1::1')).toBe(clientKey('2001:db8:0:ff:aaaa::2'));
    const a = requestFrom(EDGE_SOCKET, { 'x-forwarded-for': '2001:db8:0:1::1' });
    const b = requestFrom(EDGE_SOCKET, { 'x-forwarded-for': '2001:db8:0:2:ffff::9' });
    expect(resolveClientKey(a, PROXIED)).toBe(resolveClientKey(b, PROXIED));
  });

  it('keeps addresses in different /56 prefixes apart', () => {
    expect(clientKey('2001:db8:0:1::1')).not.toBe(clientKey('2001:db8:0:100::1'));
  });

  it('keys an IPv4 client on its own address, mapped or not', () => {
    expect(clientKey(CLIENT_A)).toBe(CLIENT_A);
    expect(clientKey(`::ffff:${CLIENT_A}`)).toBe(CLIENT_A);
    expect(clientKey(CLIENT_A)).not.toBe(clientKey(CLIENT_B));
  });

  it('has no key for text that is not an address', () => {
    expect(clientKey('not-an-ip')).toBeNull();
    expect(clientKey('')).toBeNull();
  });

  it('has no key when the client address cannot be established', () => {
    expect(resolveClientKey(requestFrom(EDGE_SOCKET), PROXIED)).toBeNull();
  });
});

describe('declaring the client address source', () => {
  it('reads only explicit true or false values as a declaration', () => {
    expect(proxyTrustDeclaration({ TRUST_PROXY: 'true' })).toBe('trusted');
    expect(proxyTrustDeclaration({ TRUST_PROXY: '1' })).toBe('trusted');
    expect(proxyTrustDeclaration({ TRUST_PROXY: 'false' })).toBe('direct');
    expect(proxyTrustDeclaration({ TRUST_PROXY: '0' })).toBe('direct');
    expect(proxyTrustDeclaration({ TRUST_PROXY: 'yes' })).toBe('undeclared');
    expect(proxyTrustDeclaration({ TRUST_PROXY: '' })).toBe('undeclared');
    expect(proxyTrustDeclaration({})).toBe('undeclared');
  });

  it('names a problem only for production without a declaration', () => {
    expect(undeclaredProxyTrustProblem({ NODE_ENV: 'production' })).toMatch(/TRUST_PROXY/);
    expect(undeclaredProxyTrustProblem({ NODE_ENV: 'production', TRUST_PROXY: 'yes' })).toMatch(
      /TRUST_PROXY/,
    );
    expect(undeclaredProxyTrustProblem({ NODE_ENV: 'production', TRUST_PROXY: 'false' })).toBe(
      null,
    );
    expect(undeclaredProxyTrustProblem({ NODE_ENV: 'production', TRUST_PROXY: 'true' })).toBe(null);
    expect(undeclaredProxyTrustProblem({ NODE_ENV: 'development' })).toBeNull();
  });

  it('declares the address source in every configuration that runs production', () => {
    const flyEnv = tomlTable(readTomlTables(resolve(serviceRoot, 'fly.toml')), 'env');
    expect(proxyTrustDeclaration(flyEnv)).toBe('trusted');
    const compose = readFileSync(resolve(serviceRoot, 'docker-compose.yml'), 'utf8');
    expect(compose).toMatch(/TRUST_PROXY: '\$\{TRUST_PROXY:\?/);
  });

  it('production without a declared proxy setting does not start', async () => {
    await expect(startServer({ TRUST_PROXY: undefined })).rejects.toThrow(
      /exited early \(1\)[\s\S]*TRUST_PROXY must be declared/,
    );
  }, 40000);

  it('production with an unrecognised proxy setting does not start', async () => {
    await expect(startServer({ TRUST_PROXY: 'yes' })).rejects.toThrow(
      /exited early \(1\)[\s\S]*TRUST_PROXY must be declared/,
    );
  }, 40000);
});
