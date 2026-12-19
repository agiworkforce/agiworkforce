/**
 * The one matcher for the user's blocked sites. A block is the broadest match, the opposite of an
 * approval: blocking a name blocks that host on every scheme and every port, and every host below it
 * (`www.` and any other label). The match is on a dot boundary, never a bare suffix, so blocking
 * `example.com` does not block `notexample.com`. What is stored is the host, so an address typed
 * with a scheme, a port or a path is reduced to it, and an older entry that is an origin is read as
 * its host.
 */

const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//iu;

/** The host a typed address, an origin or a host names; null when it is not a website address. */
export function blockedHostOf(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  let text = value.trim();
  if (!text) return null;
  // An address that wraps another ("blob:https://x/uuid", "filesystem:https://x/temporary/a",
  // "view-source:https://x/") belongs to the origin inside it.
  for (let depth = 0; depth < 3; depth += 1) {
    const unwrapped = text.replace(/^(?:blob|filesystem|view-source):/iu, '');
    if (unwrapped === text) break;
    text = unwrapped;
  }
  text = text.replace(/^\*\./u, '').replace(/^\./u, '');
  if (text === '*') return null;
  let parsed: URL;
  try {
    parsed = new URL(SCHEME.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  const host = parsed.hostname.toLowerCase().replace(/\.$/u, '');
  return host.length > 0 ? host : null;
}

/** The stored list read as hosts: entries kept as origins are migrated, anything else is dropped. */
export function blockedHostsFrom(stored: unknown): string[] {
  if (!Array.isArray(stored)) return [];
  return [...new Set(stored.map(blockedHostOf).filter((host): host is string => host !== null))];
}

/**
 * The stored list read strictly: absent is an empty list, a list of valid entries is hosts, and
 * anything else (not a list, an entry that is not a website address) is unreadable, which is `null`.
 * Every reader of the list uses this one, so none takes a damaged list for an empty one.
 */
export function parseBlocklistStrict(stored: unknown): string[] | null {
  if (stored === undefined || stored === null) return [];
  if (!Array.isArray(stored)) return null;
  const hosts: string[] = [];
  for (const entry of stored) {
    const host = blockedHostOf(entry);
    if (host === null) return null;
    if (!hosts.includes(host)) hosts.push(host);
  }
  return hosts;
}

/** Whether `hostname` is the blocked host or any host below it, on a dot boundary. */
export function hostBlockedBy(hostname: string, blockedHosts: readonly string[]): boolean {
  const host = hostname.toLowerCase().replace(/\.$/u, '');
  return blockedHosts.some((blocked) => host === blocked || host.endsWith(`.${blocked}`));
}

/** Whether an address (a URL or an origin) is on a blocked host, on any scheme or port. */
export function urlBlockedBy(url: string, blockedHosts: readonly string[]): boolean {
  const host = blockedHostOf(url);
  return host !== null && hostBlockedBy(host, blockedHosts);
}

// Names under which every site is a different one: a block on these would cover the web.
const PUBLIC_SUFFIXES: ReadonlySet<string> = new Set([
  'com',
  'net',
  'org',
  'edu',
  'gov',
  'mil',
  'int',
  'io',
  'co',
  'app',
  'dev',
  'info',
  'biz',
  'me',
  'tv',
  'ai',
  'xyz',
  'online',
  'site',
  'store',
  'tech',
  'cloud',
  'uk',
  'de',
  'fr',
  'es',
  'it',
  'pt',
  'ru',
  'jp',
  'kr',
  'cn',
  'in',
  'br',
  'au',
  'ca',
  'nl',
  'se',
  'no',
  'ch',
  'at',
  'pl',
  'mx',
  'ar',
  'eu',
  'us',
  'co.uk',
  'org.uk',
  'ac.uk',
  'gov.uk',
  'me.uk',
  'com.au',
  'net.au',
  'org.au',
  'edu.au',
  'co.jp',
  'ne.jp',
  'or.jp',
  'ac.jp',
  'co.kr',
  'or.kr',
  'co.in',
  'net.in',
  'org.in',
  'com.br',
  'net.br',
  'org.br',
  'com.cn',
  'net.cn',
  'org.cn',
  'com.mx',
  'com.ar',
  'co.nz',
  'co.za',
  'com.tr',
  'com.tw',
  'com.hk',
  'com.sg',
  'co.il',
  'github.io',
  'herokuapp.com',
  'vercel.app',
  'netlify.app',
  'pages.dev',
  'blogspot.com',
]);

/** Why a host cannot be blocked, or null when it can: an empty or wildcard entry, or a whole public suffix. */
export function blockRefusal(address: string): string | null {
  const host = blockedHostOf(address);
  if (!host) return 'Enter a website address, for example bank.example.';
  if (PUBLIC_SUFFIXES.has(host))
    return `"${host}" is a whole public suffix: blocking it would block every site under it. Block the site's own name, for example bank.${host}.`;
  return null;
}
