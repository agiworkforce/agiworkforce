const IN_APP_SENTINEL_ORIGIN = 'https://in-app.invalid';
const URL_PARSER_STRIPPED_CHARACTERS = /[\t\n\r]/g;
// eslint-disable-next-line no-control-regex -- an address of this app never holds a control character
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f]/;
const BACKSLASH = '\\';
const SAFE_LINK_PROTOCOLS: ReadonlySet<string> = new Set(['http:', 'https:']);

export const TRACKING_QUERY_PARAM_PATTERN = /^(utm_[a-z_]+|fbclid|gclid|mc_[ce]id)$/i;

/**
 * The URL parser drops tab, CR and LF anywhere in an address, so `/\t/host`
 * reaches the browser as `//host`. Removing them first means the checks below
 * read what the browser will read.
 */
function cleanLinkAddress(raw: string): string {
  return raw.replace(URL_PARSER_STRIPPED_CHARACTERS, '').trim();
}

/**
 * The address as a path of this app, or null. A second character of `/` or
 * `\` names another host whatever host it names, so it is refused before the
 * path is resolved; resolving alone would accept `//in-app.invalid/x`, which
 * names the sentinel itself. A resolved path that starts with `//` is refused
 * too: `/.//host` stays on this origin as an href, but any consumer that
 * reuses the normalised pathname turns it into a protocol-relative address.
 */
export function inAppPath(raw: string): string | null {
  const value = cleanLinkAddress(raw);
  if (value.charAt(0) !== '/' || CONTROL_CHARACTER.test(value)) return null;
  const second = value.charAt(1);
  if (second === '/' || second === BACKSLASH) return null;
  let resolved: URL;
  try {
    resolved = new URL(value, IN_APP_SENTINEL_ORIGIN);
  } catch {
    return null;
  }
  if (resolved.origin !== IN_APP_SENTINEL_ORIGIN) return null;
  return resolved.pathname.startsWith('//') ? null : value;
}

/**
 * True only for an address that is already a clean path of this app. Schemas
 * use it because a refinement passes the value on unchanged, so a value that
 * needed cleaning is refused rather than stored as written.
 */
export function isInAppPath(value: string): boolean {
  return inAppPath(value) === value;
}

export function stripTrackingParams(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  const trackingKeys = Array.from(new Set(parsed.searchParams.keys())).filter((key) =>
    TRACKING_QUERY_PARAM_PATTERN.test(key),
  );
  if (trackingKeys.length === 0) return url;
  trackingKeys.forEach((key) => parsed.searchParams.delete(key));
  return parsed.toString();
}

const FULL_HTTP_ADDRESS = /^https?:\/\//i;

export interface SafeLinkTargetOptions {
  /**
   * The origin of the page that will use the address. Only when it is given
   * may a `blob:` object URL pass, and only one this page minted.
   */
  readonly pageOrigin?: string;
}

/**
 * Where a link, fetch or frame may point: a path of this app, an absolute
 * http(s) address with tracking parameters removed, or a `blob:` URL of the
 * caller's own page origin. Anything else is null. An http(s) address written
 * in full (`https://host/...`) comes back as written, since it resolves the
 * same with or without a page. Any other spelling the parser accepts comes
 * back in the parsed form that was checked: `https:/x` parses on its own as
 * host `x`, but a browser would resolve the written form against the page.
 */
export function safeLinkTarget(raw: string, options: SafeLinkTargetOptions = {}): string | null {
  const value = cleanLinkAddress(raw);
  if (value.startsWith('/') || value.startsWith(BACKSLASH)) return inAppPath(value);
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  if (SAFE_LINK_PROTOCOLS.has(parsed.protocol)) {
    return stripTrackingParams(FULL_HTTP_ADDRESS.test(value) ? value : parsed.href);
  }
  if (parsed.protocol === 'blob:') {
    const { pageOrigin } = options;
    return pageOrigin && pageOrigin !== 'null' && parsed.origin === pageOrigin ? value : null;
  }
  return null;
}
