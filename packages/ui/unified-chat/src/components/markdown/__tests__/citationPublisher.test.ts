import { describe, expect, it } from 'vitest';

import {
  CITATION_SNIPPET_MAX_CHARS,
  citationPublishedLabel,
  citationPublisherDomain,
  citationRetrievedLabel,
  citationShortName,
  citationSnippet,
  isRoutingRedirectUrl,
} from '../citationPublisher';

const GROUNDING_REDIRECT =
  'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQF8x2Kq';

/**
 * Observed live on 2026-09-08: a research turn returned four sources whose
 * cards correctly NAMED anthropic.com, claude.com and youtube.com while showing
 * vertexaisearch.cloud.google.com as the host of every one and drawing Google's
 * favicon for all of them. Grounded results do not arrive with the publisher's
 * URL; the publisher is in the title.
 */
describe('citationPublisherDomain', () => {
  it('uses the URL host for an ordinary citation', () => {
    expect(
      citationPublisherDomain({ url: 'https://www.anthropic.com/news/x', title: 'Some headline' }),
    ).toBe('anthropic.com');
  });

  it('uses the title when the URL belongs to the router rather than a publisher', () => {
    expect(citationPublisherDomain({ url: GROUNDING_REDIRECT, title: 'anthropic.com' })).toBe(
      'anthropic.com',
    );
  });

  it('prefers an explicit site name over the title', () => {
    expect(
      citationPublisherDomain({
        url: GROUNDING_REDIRECT,
        title: 'anthropic.com',
        siteName: 'claude.com',
      }),
    ).toBe('claude.com');
  });

  it('does not print prose where a host belongs', () => {
    // A grounded title is usually a domain, but not always. Showing a sentence
    // in the host slot is a different wrong answer to the same question.
    expect(
      citationPublisherDomain({ url: GROUNDING_REDIRECT, title: 'A release note headline' }),
    ).toBe('vertexaisearch.cloud.google.com');
  });

  it('falls back to the redirect host when there is no title at all', () => {
    expect(citationPublisherDomain({ url: GROUNDING_REDIRECT })).toBe(
      'vertexaisearch.cloud.google.com',
    );
  });

  it('never overrides a real publisher with its own title', () => {
    // The title path applies only to a router host. A publisher whose title
    // happens to be a domain keeps its own URL host.
    expect(
      citationPublisherDomain({ url: 'https://example.org/post', title: 'attacker.test' }),
    ).toBe('example.org');
  });

  it('returns null for a URL it cannot parse and no usable title', () => {
    expect(citationPublisherDomain({ url: 'not a url' })).toBeNull();
  });

  it('strips a www prefix on both paths', () => {
    expect(citationPublisherDomain({ url: 'https://www.example.org/x' })).toBe('example.org');
    expect(citationPublisherDomain({ url: GROUNDING_REDIRECT, title: 'www.example.org' })).toBe(
      'example.org',
    );
  });
});

describe('isRoutingRedirectUrl', () => {
  it('recognises the grounding redirect', () => {
    expect(isRoutingRedirectUrl(GROUNDING_REDIRECT)).toBe(true);
  });

  it.each([
    ['a publisher', 'https://anthropic.com/news'],
    ['a lookalike subdomain', 'https://vertexaisearch.cloud.google.com.attacker.test/x'],
    ['a host merely containing the name', 'https://my-vertexaisearch.example.test/x'],
    ['garbage', 'not a url'],
  ])('does not treat %s as a router', (_label, url) => {
    expect(isRoutingRedirectUrl(url)).toBe(false);
  });
});

describe('citation hover labels', () => {
  const dateLabel = (iso: string) =>
    new Date(iso).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });

  it('collapses whitespace and caps the snippet at the shared length', () => {
    expect(citationSnippet({ snippet: '  one\n\n two  ' })).toBe('one two');
    expect(citationSnippet({ snippet: '   ' })).toBeUndefined();
    const long = citationSnippet({ snippet: 'word '.repeat(80) });
    expect(long?.endsWith('\u2026')).toBe(true);
    expect(long?.length).toBeLessThanOrEqual(CITATION_SNIPPET_MAX_CHARS + 1);
    expect(CITATION_SNIPPET_MAX_CHARS).toBe(180);
  });

  it('formats a parseable published date and keeps a short relative phrase', () => {
    expect(citationPublishedLabel({ publishedDate: '2026-03-04T12:00:00Z' })).toBe(
      dateLabel('2026-03-04T12:00:00Z'),
    );
    expect(citationPublishedLabel({ publishedDate: '3 days ago' })).toBe('3 days ago');
    expect(citationPublishedLabel({ publishedDate: 'x'.repeat(40) })).toBeUndefined();
    expect(citationPublishedLabel({})).toBeUndefined();
  });

  it('labels when the page was retrieved, only for a real instant', () => {
    expect(citationRetrievedLabel({ retrievedAt: '2026-05-06T08:00:00Z' })).toBe(
      `Retrieved ${dateLabel('2026-05-06T08:00:00Z')}`,
    );
    expect(citationRetrievedLabel({ retrievedAt: 'yesterday' })).toBeUndefined();
    expect(citationRetrievedLabel({})).toBeUndefined();
  });
});

describe('citationShortName', () => {
  it.each([
    ['https://github.com/qdrant/qdrant', 'github'],
    ['https://www.geekflare.com/vector-db', 'geekflare'],
    ['https://docs.python.org/3/', 'python'],
    ['https://www.bbc.co.uk/news', 'bbc'],
    ['https://1bench.dev/vector', '1bench'],
    ['https://qdrant.tech/blog', 'qdrant.tech'],
    ['https://blog.google/technology/two', 'blog.google'],
    ['http://10.0.0.25/status', '10.0.0.25'],
  ])('shortens %s to %s', (url, expected) => {
    expect(citationShortName({ url })).toBe(expected);
  });

  it('prefers a site name the source gave over the domain', () => {
    expect(citationShortName({ url: 'https://github.com/x', siteName: 'GitHub' })).toBe('GitHub');
  });

  it('ignores a site name that is only a hostname', () => {
    expect(citationShortName({ url: 'https://github.com/x', siteName: 'github.com' })).toBe(
      'github',
    );
  });

  it('shortens the publisher behind a routing redirect, not the router', () => {
    expect(citationShortName({ url: GROUNDING_REDIRECT, title: 'anthropic.com' })).toBe(
      'anthropic',
    );
  });
});

describe('a citation whose address is not a web page', () => {
  it('names no publisher for a scripted, data or mail address, even one with a host', () => {
    expect(citationPublisherDomain({ url: 'javascript:alert(1)' })).toBeNull();
    expect(citationPublisherDomain({ url: 'javascript://example.com/%0aalert(1)' })).toBeNull();
    expect(citationPublisherDomain({ url: 'data:text/html,x' })).toBeNull();
    expect(citationPublisherDomain({ url: 'mailto:a@b.c' })).toBeNull();
  });

  it('labels the source by its title before its raw address', () => {
    expect(
      citationShortName({ url: 'javascript://example.com/%0aalert(1)', title: 'Release notes' }),
    ).toBe('Release notes');
    expect(citationShortName({ url: 'not a url' })).toBe('not a url');
  });
});
