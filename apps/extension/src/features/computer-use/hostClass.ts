/**
 * What a host name is, decided once and the same way everywhere. A host is first normalized:
 * lower case, one trailing dot removed ("chase.com." is "chase.com"), and in the punycode form
 * the URL parser already produces. Everything that classifies a host starts from that form.
 */
export function normalizeHostname(host: string): string {
  const lower = host.trim().toLowerCase();
  return lower.endsWith('.') ? lower.slice(0, -1) : lower;
}

function ipv4Octets(host: string): number[] | null {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/u.exec(host);
  if (!match) return null;
  const octets = match.slice(1).map(Number);
  return octets.every((octet) => octet >= 0 && octet <= 255) ? octets : null;
}

function localIpv4(octets: readonly number[]): boolean {
  const [a = 0, b = 0] = octets;
  return (
    a === 0 || // this host and 0.0.0.0
    a === 10 ||
    a === 127 || // all of 127.0.0.0/8
    (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
    (a === 169 && b === 254) || // link-local
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

/** The eight 16-bit groups of an IPv6 literal, with "::" expanded and a trailing dotted IPv4 read. */
function ipv6Groups(address: string): number[] | null {
  let text = address;
  const dotted = /(\d{1,3}(?:\.\d{1,3}){3})$/u.exec(text);
  if (dotted) {
    const octets = ipv4Octets(dotted[1]!);
    if (!octets) return null;
    const high = ((octets[0]! << 8) | octets[1]!).toString(16);
    const low = ((octets[2]! << 8) | octets[3]!).toString(16);
    text = `${text.slice(0, -dotted[1]!.length)}${high}:${low}`;
  }
  const halves = text.split('::');
  if (halves.length > 2) return null;
  const parse = (part: string): number[] | null => {
    if (part === '') return [];
    const groups = part
      .split(':')
      .map((group) => (/^[0-9a-f]{1,4}$/u.test(group) ? parseInt(group, 16) : NaN));
    return groups.some(Number.isNaN) ? null : groups;
  };
  const head = parse(halves[0]!);
  const tail = halves.length === 2 ? parse(halves[1]!) : [];
  if (!head || !tail) return null;
  if (halves.length === 1) return head.length === 8 ? head : null;
  const fill = 8 - head.length - tail.length;
  return fill < 1 ? null : [...head, ...new Array<number>(fill).fill(0), ...tail];
}

const quad = (high: number, low: number): number[] => [high >> 8, high & 255, low >> 8, low & 255];

function localIpv6(literal: string): boolean {
  const address = literal.replace(/^\[|\]$/gu, '').toLowerCase();
  const g = ipv6Groups(address);
  // A literal that cannot be read is not trusted to be public.
  if (!g) return true;
  const zeros = (from: number, to: number): boolean =>
    g.slice(from, to).every((group) => group === 0);
  if (zeros(0, 8) || (zeros(0, 7) && g[7] === 1)) return true; // :: and ::1
  // IPv4-compatible (::a.b.c.d, as ::7f00:1) and IPv4-mapped (::ffff:a.b.c.d)
  if (zeros(0, 6)) return localIpv4(quad(g[6]!, g[7]!));
  if (zeros(0, 5) && g[5] === 0xffff) return localIpv4(quad(g[6]!, g[7]!));
  // IPv4-translated (::ffff:0:a.b.c.d)
  if (zeros(0, 4) && g[4] === 0xffff && g[5] === 0) return localIpv4(quad(g[6]!, g[7]!));
  // NAT64: the well-known prefix carries an IPv4 address; the local-use prefix 64:ff9b:1::/48 is local
  if (g[0] === 0x64 && g[1] === 0xff9b) {
    if (g[2] === 1) return true;
    if (zeros(2, 6)) return localIpv4(quad(g[6]!, g[7]!));
  }
  // 6to4 (2002::/16) carries an IPv4 address in its next 32 bits
  if (g[0] === 0x2002) return localIpv4(quad(g[1]!, g[2]!));
  // unique local fc00::/7 and link-local fe80::/10
  return (g[0]! & 0xfe00) === 0xfc00 || (g[0]! & 0xffc0) === 0xfe80;
}

const LOCAL_SUFFIXES: readonly string[] = ['localhost', 'local', 'internal', 'lan', 'home.arpa'];

/**
 * A page on this machine or inside a private network: every loopback form, private,
 * link-local and unique-local addresses, names under `.localhost`, `.local`, `.internal`,
 * `.lan` and `.home.arpa`, and single-label names such as `intranet`. Chrome grants some of
 * these at install and a router or an admin page can live on any of them, so none is an
 * ordinary website.
 */
export function isLocalHostName(rawHost: string): boolean {
  const host = normalizeHostname(rawHost);
  if (host === '') return false;
  if (host.startsWith('[')) return localIpv6(host);
  const octets = ipv4Octets(host);
  if (octets) return localIpv4(octets);
  if (!host.includes('.')) return true;
  return LOCAL_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
}

/**
 * Whether a connection's remote address, as the browser reports it, is on this machine or inside
 * a private network: loopback, private, link-local, unique-local, carrier-grade NAT, and the
 * IPv4-mapped and NAT64 forms of those. A public name that resolves to one of them is a local page.
 */
export function isLocalIpAddress(raw: string): boolean {
  const address = raw
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/gu, '');
  if (address === '') return false;
  const octets = ipv4Octets(address);
  if (octets) return localIpv4(octets);
  return address.includes(':') ? localIpv6(address) : false;
}
