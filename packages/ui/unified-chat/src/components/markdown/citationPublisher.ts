/**
 * @file Which domain a citation belongs to, when its URL belongs to a router.
 *
 * A grounded search result does not arrive with the publisher's URL. Google's
 * grounding chunks hand back
 * `https://vertexaisearch.cloud.google.com/grounding-api-redirect/...`, and the
 * publisher's domain is in the chunk's title instead. Every consumer derived
 * the displayed host and the favicon from the URL, so a research answer showed
 * `vertexaisearch.cloud.google.com` under four different sources and rendered
 * Google's favicon for all of them. Observed live on 2026-09-08: the cards
 * correctly NAMED anthropic.com, claude.com and youtube.com while showing
 * Google as the host of each.
 *
 * Two problems at once, on a product sold on provider neutrality: the citation
 * advertises the routing vendor, and every source looks like it came from the
 * same place.
 *
 * This is the display half. The href is still the redirect, so a saved
 * conversation still accumulates dead citations once those redirects expire.
 * Fixing that means resolving the redirect to its target when the result is
 * ingested server-side, which is a network call and does not belong in a
 * streaming translation path.
 */

import { displaySourceSnippet } from '../../lib/message-sources';

/**
 * Hosts that stand in front of a publisher rather than being one.
 *
 * Deliberately exact hostnames, not a suffix match: `grounding.example.com`
 * must not be treated as a router because a substring matched, and a publisher
 * whose own domain contains a vendor's name must keep its identity.
 */
const ROUTING_REDIRECT_HOSTS: ReadonlySet<string> = new Set([
  'vertexaisearch.cloud.google.com',
  'grounding-api-redirect.googleapis.com',
]);

/** A bare registrable domain, which is the shape a grounded title carries. */
const BARE_DOMAIN_PATTERN = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9-]+)+$/i;

const WEB_PROTOCOLS: ReadonlySet<string> = new Set(['http:', 'https:']);

// Only a web address has a publisher. `javascript:` and `data:` parse with an
// empty host, and `javascript://example.com/...` with a real-looking one, so
// either would otherwise name a publisher for a link no one can open.
function hostOf(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (!WEB_PROTOCOLS.has(parsed.protocol)) return null;
    return parsed.hostname.toLowerCase().replace(/^www\./, '') || null;
  } catch {
    return null;
  }
}

export function isRoutingRedirectUrl(url: string): boolean {
  const host = hostOf(url);
  return host !== null && ROUTING_REDIRECT_HOSTS.has(host);
}

/**
 * The domain to show, and to draw a favicon for.
 *
 * The URL's own host wherever it is a publisher. Where it is a router, the
 * title, but only when the title is shaped like a domain: a grounded result
 * whose title is prose is not a hostname, and printing prose where a host
 * belongs is a different wrong answer to the same question.
 *
 * @returns the domain, or null when neither source yields one.
 */
export function citationPublisherDomain(citation: {
  url: string;
  title?: string;
  siteName?: string;
}): string | null {
  const host = hostOf(citation.url);
  if (host !== null && !ROUTING_REDIRECT_HOSTS.has(host)) return host;

  for (const candidate of [citation.siteName, citation.title]) {
    const trimmed = candidate
      ?.trim()
      .toLowerCase()
      .replace(/^www\./, '');
    if (trimmed && BARE_DOMAIN_PATTERN.test(trimmed)) return trimmed;
  }
  return host;
}

const COUNTRY_CODE_LABEL_LENGTH = 2;
const ALPHABETIC_LABEL_PATTERN = /^[a-z]+$/i;
const COUNTRY_SECOND_LEVEL_LABELS: ReadonlySet<string> = new Set([
  'ac',
  'co',
  'com',
  'edu',
  'gov',
  'net',
  'org',
]);

const GENERIC_TOP_LEVEL_LABELS: ReadonlySet<string> = new Set([
  'app',
  'biz',
  'com',
  'dev',
  'edu',
  'gov',
  'info',
  'int',
  'mil',
  'net',
  'org',
]);

function registrableLabel(domain: string): string {
  const labels = domain.split('.').filter(Boolean);
  if (labels.length < 2) return domain;
  const last = labels[labels.length - 1] ?? '';
  const secondLast = labels[labels.length - 2] ?? '';
  if (!ALPHABETIC_LABEL_PATTERN.test(last)) return domain;
  if (last.length === COUNTRY_CODE_LABEL_LENGTH) {
    const twoPartSuffix = labels.length >= 3 && COUNTRY_SECOND_LEVEL_LABELS.has(secondLast);
    return (twoPartSuffix ? labels[labels.length - 3] : secondLast) ?? domain;
  }
  return GENERIC_TOP_LEVEL_LABELS.has(last) ? secondLast : domain;
}

export function citationShortName(citation: {
  url: string;
  title?: string;
  siteName?: string;
}): string {
  const siteName = citation.siteName?.trim();
  if (siteName && !BARE_DOMAIN_PATTERN.test(siteName)) return siteName;
  const domain = citationPublisherDomain(citation);
  if (domain) return registrableLabel(domain);
  return citation.title?.trim() || citation.url;
}

export const CITATION_SNIPPET_MAX_CHARS = 180;
const CITATION_PUBLISHED_PHRASE_MAX_CHARS = 32;
const CITATION_DATE_FORMAT: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
};

export function citationSnippet(citation: { snippet?: string }): string | undefined {
  const trimmed = displaySourceSnippet(citation.snippet).replace(/\s+/g, ' ');
  if (!trimmed) return undefined;
  return trimmed.length > CITATION_SNIPPET_MAX_CHARS
    ? `${trimmed.slice(0, CITATION_SNIPPET_MAX_CHARS).trimEnd()}\u2026`
    : trimmed;
}

// Backends report this field in their own shape: an ISO instant from one, a
// relative phrase from another, so only a parseable value is reformatted.
export function citationPublishedLabel(citation: { publishedDate?: string }): string | undefined {
  const raw = citation.publishedDate?.trim();
  if (!raw) return undefined;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    return raw.length > CITATION_PUBLISHED_PHRASE_MAX_CHARS ? undefined : raw;
  }
  return parsed.toLocaleDateString(undefined, CITATION_DATE_FORMAT);
}

export function citationRetrievedLabel(citation: { retrievedAt?: string }): string | undefined {
  const parsed = citation.retrievedAt ? new Date(citation.retrievedAt) : null;
  if (!parsed || Number.isNaN(parsed.getTime())) return undefined;
  return `Retrieved ${parsed.toLocaleDateString(undefined, CITATION_DATE_FORMAT)}`;
}
