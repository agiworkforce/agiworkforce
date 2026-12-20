import { safeExternalHref } from '@agiworkforce/unified-chat/citation-markers';

const BACKSLASH = '\\';

/**
 * What a new tab may open from a link the app did not write itself: a path of
 * this app, or an absolute http(s) address. A protocol-relative path, which a
 * browser resolves to another host, and every other scheme open nothing.
 */
export function safeOpenTarget(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.startsWith('/')) {
    const second = trimmed.charAt(1);
    return second === '/' || second === BACKSLASH ? null : trimmed;
  }
  return safeExternalHref(trimmed);
}
