import { sourceFaviconPathFor } from '@agiworkforce/unified-chat/message-sources';

const WWW_PREFIX_PATTERN = /^www\./;

const SOURCE_DATE_FORMAT: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
};

export function formatSourceDate(value: string | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString(undefined, SOURCE_DATE_FORMAT);
}

export function sourceDisplayHost(url: string): string {
  try {
    return new URL(url).hostname.replace(WWW_PREFIX_PATTERN, '');
  } catch {
    return url;
  }
}

/**
 * A site's icon through the app's own favicon route, from the hostname. The address a
 * provider names for the icon is another company, which would learn what the person read.
 */
export function sourceFaviconUrl(url: string): string | undefined {
  try {
    const { hostname } = new URL(url);
    return sourceFaviconPathFor(hostname);
  } catch {
    return undefined;
  }
}
