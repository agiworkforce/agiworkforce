import { safeLinkTarget } from '@agiworkforce/types';

/**
 * What a new tab may open from a link the app did not write itself: a path of
 * this app, or an absolute http(s) address. Every other address opens nothing.
 */
export function safeOpenTarget(raw: string): string | null {
  return safeLinkTarget(raw);
}
