import type { Metadata } from 'next';

import { OG_IMAGE, SITE_DISPLAY_NAME, absoluteUrl } from './site';

export interface BuildMetadataOptions {
  title: string;
  description: string;
  path: string;
  ogTitle?: string;
  ogDescription?: string;
  ogType?: 'website' | 'article';
  published?: string;
  updated?: string;
  imageAlt?: string;
  robots?: Metadata['robots'];
  feeds?: NonNullable<Metadata['alternates']>['types'];
}

/**
 * The whole `<title>`, brand included. It is absolute because the root layout's
 * `%s | brand` template reaches only the segments directly beneath it: a page
 * under a layout that sets its own title used to lose the brand.
 */
export function documentTitle(title: string): string {
  return title.includes(SITE_DISPLAY_NAME) ? title : `${title} | ${SITE_DISPLAY_NAME}`;
}

const SEARCH_SUMMARY_MAX = 160;

/** The opening of a longer text, cut at a sentence where one ends in time, else at a word. */
export function searchSummary(text: string): string {
  if (text.length <= SEARCH_SUMMARY_MAX) return text;
  const head = text.slice(0, SEARCH_SUMMARY_MAX);
  const sentence = head.lastIndexOf('. ');
  if (sentence >= SEARCH_SUMMARY_MAX / 2) return head.slice(0, sentence + 1);
  return `${head.slice(0, head.lastIndexOf(' ')).replace(/[,;:]$/u, '')}…`;
}

/**
 * Build page-specific metadata with a complete Open Graph + Twitter card.
 *
 * Why this exists: Next.js does NOT derive `og:title`/`og:description` from a
 * page's `title`/`description`, and it does NOT deep-merge a child page's
 * `openGraph` into the root layout's. A public page that sets only `title` and
 * `alternates.canonical` therefore inherits the layout's ENTIRE Open Graph
 * object, the home share card, so every such page unfurls as the homepage on
 * social and in AI answer engines. `buildMetadata` emits a full, self-contained
 * `openGraph` and `twitter` block (image dimensions included, sourced from
 * {@link OG_IMAGE}) plus a page-specific canonical, closing that gap in one place.
 */
export function buildMetadata(options: BuildMetadataOptions): Metadata {
  const {
    title,
    description,
    path,
    ogTitle,
    ogDescription,
    ogType = 'website',
    published,
    updated,
    imageAlt,
    robots,
    feeds,
  } = options;

  const canonical = absoluteUrl(path);
  const resolvedOgTitle = ogTitle ?? title;
  const resolvedOgDescription = ogDescription ?? description;
  const image = {
    url: OG_IMAGE.url,
    width: OG_IMAGE.width,
    height: OG_IMAGE.height,
    alt: imageAlt ?? OG_IMAGE.alt,
  };

  return {
    title: { absolute: documentTitle(title) },
    description,
    alternates: feeds ? { canonical, types: feeds } : { canonical },
    openGraph: {
      type: ogType,
      ...(ogType === 'article' && published ? { publishedTime: published } : {}),
      ...(ogType === 'article' && updated ? { modifiedTime: updated } : {}),
      locale: 'en_US',
      siteName: SITE_DISPLAY_NAME,
      url: canonical,
      title: resolvedOgTitle,
      description: resolvedOgDescription,
      images: [image],
    },
    twitter: {
      card: 'summary_large_image',
      title: resolvedOgTitle,
      description: resolvedOgDescription,
      images: [image.url],
    },
    ...(robots ? { robots } : {}),
  };
}
