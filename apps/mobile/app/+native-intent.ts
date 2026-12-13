import * as Linking from 'expo-linking';
import { isAgiWorkforceUniversalLinkHost } from '@/src/integrations/universalLinks';

import { isActiveMobileSsoCallback } from '@/src/features/auth/services/mobileSsoCallback';

const ROOT_LAYOUT_SCHEME_HOSTS = new Set(['intent', 'pair']);

/**
 * Query parameters that make a screen act as soon as it mounts: open the
 * microphone (`voice`), or read and send a file (`audioUri`, `imageUri`). The
 * app sets them only on its own navigation, and the intent handler in the root
 * layout passes file URIs on only after checking them, so a link from outside
 * the app never carries them to a screen.
 */
const IN_APP_ONLY_PARAMS = new Set(['voice', 'audioUri', 'imageUri']);

function isHandledByRootLayout(url: string): boolean {
  const parsed = Linking.parse(url);
  const scheme = (parsed.scheme ?? '').toLowerCase();
  const hostname = (parsed.hostname ?? '').toLowerCase();
  if (scheme === 'agiworkforce') return ROOT_LAYOUT_SCHEME_HOSTS.has(hostname);
  if (scheme !== 'https' || !isAgiWorkforceUniversalLinkHost(hostname)) return false;
  const segments = (parsed.path ?? '').split('/').filter(Boolean);
  return (
    (segments[0] === 'pair' && segments.length <= 2) ||
    (segments[0] === 'auth' && segments[1] === 'reset-password' && segments.length === 2)
  );
}

function paramName(pair: string): string {
  const raw = pair.split('=', 1)[0] ?? '';
  try {
    return decodeURIComponent(raw.replace(/\+/g, ' '));
  } catch {
    return raw;
  }
}

function withoutInAppOnlyParams(url: string): string {
  const hashAt = url.indexOf('#');
  const beforeHash = hashAt === -1 ? url : url.slice(0, hashAt);
  const hash = hashAt === -1 ? '' : url.slice(hashAt);
  const queryAt = beforeHash.indexOf('?');
  if (queryAt === -1) return url;
  const base = beforeHash.slice(0, queryAt);
  const kept = beforeHash
    .slice(queryAt + 1)
    .split('&')
    .filter((pair) => pair.length > 0 && !IN_APP_ONLY_PARAMS.has(paramName(pair)));
  return `${base}${kept.length > 0 ? `?${kept.join('&')}` : ''}${hash}`;
}

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string | null {
  try {
    // The browser session consumes this link. Routing it to a second login screen
    // would clear the Cloud destination before Clerk finishes the exchange.
    if (isActiveMobileSsoCallback(path) || isHandledByRootLayout(path)) return null;
    return withoutInAppOnlyParams(path);
  } catch {
    return null;
  }
}
