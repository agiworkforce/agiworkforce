const E2B_DOMAIN_ENV = 'E2B_DOMAIN';
const DEFAULT_E2B_DOMAIN = 'e2b.app';
const HOSTNAME_PATTERN = /^(?!-)[a-z0-9-]{1,63}(?:\.(?!-)[a-z0-9-]{1,63})+$/u;

/**
 * The domain E2B serves its API and every sandbox host under. The SDK reads the
 * same variable, so the API calls, `getHost` and the browser's CSP agree. Kept
 * free of server-only imports because the CSP is built in the edge proxy.
 */
export function e2bDomain(): string {
  return process.env[E2B_DOMAIN_ENV]?.trim() || DEFAULT_E2B_DOMAIN;
}

/**
 * The websocket origin of a sandbox's published port (`<port>-<id>.<domain>`),
 * for `connect-src`. Empty when the configured domain is not a plain hostname,
 * so a malformed value can never add a source or end the directive.
 */
export function e2bSandboxSocketOrigin(): string {
  const domain = e2bDomain().toLowerCase();
  return HOSTNAME_PATTERN.test(domain) ? `wss://*.${domain}` : '';
}
