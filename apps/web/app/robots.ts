import { MetadataRoute } from 'next';

import { DISALLOW_APP, OG_IMAGE_PATH, SITE_URL } from '@/lib/seo/site';

/**
 * Crawlers the public pages are open to, by what each one does. Every name was
 * read on its vendor's own page on 2026-12-24 (docs/marketing/seo.md, Crawler
 * policy). They share one group with `*`: a crawler obeys only the most
 * specific group that names it, so a separate group that left out one of the
 * blocked paths would open that path to that crawler alone.
 *
 * Whether model-training crawlers stay welcome is the founder's decision.
 * Removing a name here does not block it; it falls back to `*`.
 */
export const SEARCH_CRAWLERS = [
  'Googlebot',
  'bingbot',
  'Applebot',
  'DuckAssistBot',
  'Amzn-SearchBot',
  'OAI-SearchBot',
  'Claude-SearchBot',
  'PerplexityBot',
  'MistralAI-Index',
  'meta-webindexer',
] as const;

export const USER_FETCHERS = [
  'ChatGPT-User',
  'Claude-User',
  'Perplexity-User',
  'MistralAI-User',
] as const;

export const TRAINING_CRAWLERS = [
  'GPTBot',
  'ClaudeBot',
  'Google-Extended',
  'Applebot-Extended',
  'meta-externalagent',
] as const;

const SHARE_IMAGE_ALLOW = [`${OG_IMAGE_PATH}$`, `${OG_IMAGE_PATH}?`];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: ['*', ...SEARCH_CRAWLERS, ...USER_FETCHERS, ...TRAINING_CRAWLERS],
        allow: ['/', ...SHARE_IMAGE_ALLOW],
        disallow: [...DISALLOW_APP],
      },
      { userAgent: 'CCBot', disallow: '/' },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
