import * as Linking from 'expo-linking';
import { isAgiWorkforceUniversalLinkHost } from '@/src/integrations/universalLinks';

import { isActiveMobileSsoCallback } from '@/src/features/auth/services/mobileSsoCallback';

const ROOT_LAYOUT_SCHEME_HOSTS = new Set(['intent', 'pair']);

/**
 * Parameters a screen once acted on as it mounted (open the microphone, read a
 * named file). Screens no longer trust them, and a link from outside the app
 * that names one loses its whole query here as a second line of defence.
 *
 * The router decodes a custom-scheme query again after this gate and rejoins
 * it unencoded, so `%2576oice` or `a=%26voice%3D` become `voice` there. The
 * check therefore runs on every decoding of the query, not only the first.
 */
const IN_APP_ONLY_PARAM = /(?:^|[?&;#])(?:voice|audiouri|imageuri)=/i;
const MAX_DECODE_PASSES = 8;
// eslint-disable-next-line no-control-regex
const IGNORED_IN_KEYS = /[\s\u0000-\u001f\u007f]+/g;

function decodeOnce(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '));
  } catch {
    return value.replace(/%([0-9a-f]{2})/gi, (_, hex: string) =>
      String.fromCharCode(parseInt(hex, 16)),
    );
  }
}

function namesInAppOnlyParam(query: string): boolean {
  let current = query;
  for (let pass = 0; pass <= MAX_DECODE_PASSES; pass += 1) {
    if (IN_APP_ONLY_PARAM.test(current.replace(IGNORED_IN_KEYS, ''))) return true;
    const next = decodeOnce(current);
    if (next === current) return false;
    current = next;
  }
  return true;
}

function withoutQueryNamingInAppOnlyParam(url: string): string {
  const queryAt = url.search(/[?#]/);
  if (queryAt === -1) return url;
  return namesInAppOnlyParam(url.slice(queryAt)) ? url.slice(0, queryAt) : url;
}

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

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string | null {
  try {
    // The browser session consumes this link. Routing it to a second login screen
    // would clear the Cloud destination before Clerk finishes the exchange.
    if (isActiveMobileSsoCallback(path) || isHandledByRootLayout(path)) return null;
    return withoutQueryNamingInAppOnlyParam(path);
  } catch {
    return null;
  }
}
