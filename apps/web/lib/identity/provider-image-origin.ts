import 'server-only';

import { getIdentityProvider } from '@/lib/server/identity';

const HTTPS_SOURCE = /^https:\/\/(\*\.)?([a-z0-9.-]+)$/i;

/**
 * The provider names the hosts it serves itself from for the page policy; a
 * profile image the account set through the provider is served from one of
 * them, so an image there is fetched from the provider, never from a host the
 * account chose. Only exact https hosts and leading `*.` wildcards are read.
 */
function providerServesHost(host: string): boolean {
  const sources = getIdentityProvider().middleware.contentSecurityPolicyOrigins().script;
  return sources.some((source) => {
    const match = HTTPS_SOURCE.exec(source.trim());
    if (!match) return false;
    const [, wildcard, sourceHost] = match;
    const expected = sourceHost!.toLowerCase();
    return wildcard ? host.endsWith(`.${expected}`) : host === expected;
  });
}

export function isIdentityProviderImageUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return false;
  return providerServesHost(url.hostname.toLowerCase());
}
