import type { MapSearchAction } from '@agiworkforce/types';

export function isAllowedMapSearchProviderUrl(
  value: string,
  provider?: MapSearchAction['provider'],
): boolean {
  try {
    const url = new URL(value);
    const google =
      (!provider || provider === 'google_maps') &&
      url.origin === 'https://www.google.com' &&
      url.pathname === '/maps/search/' &&
      url.searchParams.get('api') === '1' &&
      Boolean(url.searchParams.get('query'));
    const openStreetMap =
      (!provider || provider === 'openstreetmap') &&
      url.origin === 'https://www.openstreetmap.org' &&
      url.pathname === '/search' &&
      Boolean(url.searchParams.get('query'));
    return google || openStreetMap;
  } catch {
    return false;
  }
}

const GOOGLE_MAPS_PLACE_ORIGIN = 'https://maps.google.com';
const GOOGLE_MAPS_ORIGIN = 'https://www.google.com';
const GOOGLE_MAPS_PATH_PREFIX = '/maps/';
const GOOGLE_MAPS_PLACE_ID_PARAM = 'cid';

export function isAllowedPlaceDirectionsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.username || url.password) return false;
    if (url.origin === GOOGLE_MAPS_PLACE_ORIGIN) {
      return url.pathname === '/' && Boolean(url.searchParams.get(GOOGLE_MAPS_PLACE_ID_PARAM));
    }
    return url.origin === GOOGLE_MAPS_ORIGIN && url.pathname.startsWith(GOOGLE_MAPS_PATH_PREFIX);
  } catch {
    return false;
  }
}

/**
 * A link that opens one place in Google Maps from its place ID alone. The query is only the
 * fallback Google Maps uses if it no longer knows the ID, so it is the words the user or the
 * plan used, never the provider's name for the place.
 */
export function googleMapsPlaceUrl(placeId: string, query: string): string {
  const url = new URL('https://www.google.com/maps/search/');
  url.searchParams.set('api', '1');
  url.searchParams.set('query', query.trim() || 'Google Maps');
  url.searchParams.set('query_place_id', placeId);
  return url.toString();
}

const GOOGLE_MAPS_LINK_HOSTS: ReadonlySet<string> = new Set([
  'www.google.com',
  'google.com',
  'maps.google.com',
  'maps.app.goo.gl',
]);

/**
 * A link Google sends to show an author or a photo on Google Maps. The Places reference does not
 * promise a host or path, so this accepts any https link on a Google Maps host and nothing else:
 * no credentials, and on google.com only under /maps.
 */
export function isGoogleMapsLinkUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return false;
    if (!GOOGLE_MAPS_LINK_HOSTS.has(url.hostname)) return false;
    return url.hostname === 'maps.google.com' || url.hostname === 'maps.app.goo.gl'
      ? true
      : url.pathname.startsWith('/maps');
  } catch {
    return false;
  }
}
