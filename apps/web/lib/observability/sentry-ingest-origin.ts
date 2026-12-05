/**
 * The one origin the browser Sentry client posts envelopes to, derived from the
 * DSN the bundle already carries, so the Content-Security-Policy `connect-src`
 * allows exactly the ingest host the founder's project names and nothing else.
 * Without it the policy blocks every browser envelope and client errors are
 * lost while the server keeps reporting, which looks like a quiet client.
 *
 * Dependency-free on purpose: `proxy.ts` runs on the edge and must not pull in
 * the Sentry SDK that `sentry-shared.ts` imports.
 */

export const BROWSER_SENTRY_DSN_ENV = 'NEXT_PUBLIC_SENTRY_DSN';

const HOSTNAME_PATTERN = /^(?!-)[a-z0-9-]{1,63}(?:\.(?!-)[a-z0-9-]{1,63})+$/u;

type EnvironmentSource = Readonly<Record<string, string | undefined>>;

/**
 * `https://<host>` of the browser DSN, or undefined when the DSN is unset or
 * is not an https URL with a plain hostname. Only the browser DSN counts:
 * `SENTRY_DSN` is server-only and no browser ever posts to it.
 */
export function sentryIngestOrigin(
  env: EnvironmentSource = { [BROWSER_SENTRY_DSN_ENV]: process.env['NEXT_PUBLIC_SENTRY_DSN'] },
): string | undefined {
  const dsn = env[BROWSER_SENTRY_DSN_ENV]?.trim();
  if (!dsn || !URL.canParse(dsn)) return undefined;
  const { protocol, hostname, host } = new URL(dsn);
  if (protocol !== 'https:' || !HOSTNAME_PATTERN.test(hostname)) return undefined;
  return `https://${host}`;
}
