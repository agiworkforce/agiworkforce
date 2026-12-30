import 'server-only';

const INTERNAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '0.0.0.0', '[::1]', '[::]']);

/**
 * The address people reach this site at, for links that leave the server.
 *
 * Behind a tunnel or a proxy Next.js reports the address it listens on, not the public one, so a
 * link built from the request would point at a port of the server. Such an internal address gives
 * way to the configured one. Forwarded headers are not read: a caller can write them, and a
 * sign-in link must not lead where a caller says.
 */
export function publicOrigin(request: Pick<Request, 'url'>): string {
  const own = new URL(request.url);
  if (process.env['NODE_ENV'] !== 'production' || !INTERNAL_HOSTNAMES.has(own.hostname)) {
    return own.origin;
  }
  const configured = process.env['NEXT_PUBLIC_APP_URL']?.trim();
  return configured && URL.canParse(configured) ? new URL(configured).origin : own.origin;
}
