/**
 * Schema.org JSON-LD builders.
 *
 * Every builder returns a plain object that {@link ../../components/seo/JsonLd}
 * serializes into a CSP-nonce-carrying `<script type="application/ld+json">`.
 *
 * The company, the site, the product and the founder are one graph: each has a
 * stable `@id`, and other nodes point at it instead of describing it again.
 * State only what the code owns and the page shows. No SearchAction (the only
 * search is inside the signed-in app), no rating or review (none exists), and
 * no price except the Free plan's, which is the one anybody can start today.
 */

import { BILLING_PLAN_PRICING } from '@agiworkforce/types';

import {
  OG_IMAGE_URL,
  SITE_ALTERNATE_NAMES,
  SITE_DISPLAY_NAME,
  SITE_LEGAL_NAME,
  SITE_URL,
  SUPPORT_EMAIL,
  absoluteUrl,
} from './site';
import { publicPageCrumbs, type Crumb } from './public-pages';
import { FOUNDER_NAME, FOUNDER_ROLE } from '@/lib/legal-constants';
import {
  AVAILABLE_NOW_LABEL,
  RELEASED_SURFACES,
  SURFACE_NAMES,
  joinSurfaceNames,
  releasedPlatforms,
} from '@/lib/surface-status';

type JsonLdObject = Record<string, unknown>;

const SCHEMA_CONTEXT = 'https://schema.org';
const FOUNDER_PATH = '/founder';

export const ORGANIZATION_ID = `${SITE_URL}/#organization`;
export const WEBSITE_ID = `${SITE_URL}/#website`;
export const SOFTWARE_ID = `${SITE_URL}/#software`;
export const FOUNDER_ID = `${SITE_URL}${FOUNDER_PATH}#person`;

/** Profiles the company itself runs. Add one only when its owner is confirmed. */
export const OFFICIAL_PROFILES = ['https://github.com/agiworkforce'] as const;

const ORGANIZATION_REF = { '@id': ORGANIZATION_ID };

const RELEASED_ON = `${AVAILABLE_NOW_LABEL} on ${joinSurfaceNames(
  RELEASED_SURFACES.map((surface) => SURFACE_NAMES[surface]),
)}.`;

function founderNode(): JsonLdObject {
  return {
    '@type': 'Person',
    '@id': FOUNDER_ID,
    name: FOUNDER_NAME,
    jobTitle: FOUNDER_ROLE,
    url: absoluteUrl(FOUNDER_PATH),
    worksFor: ORGANIZATION_REF,
  };
}

export function organizationSchema(): JsonLdObject {
  return {
    '@type': 'Organization',
    '@id': ORGANIZATION_ID,
    name: SITE_DISPLAY_NAME,
    alternateName: SITE_ALTERNATE_NAMES[0],
    legalName: SITE_LEGAL_NAME,
    url: SITE_URL,
    logo: `${SITE_URL}/logo.png`,
    description: `${SITE_LEGAL_NAME} makes ${SITE_DISPLAY_NAME}, an AI workspace that runs models from several developers.`,
    founder: { '@type': 'Person', '@id': FOUNDER_ID, name: FOUNDER_NAME },
    sameAs: [...OFFICIAL_PROFILES],
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'customer support',
      email: SUPPORT_EMAIL,
    },
  };
}

export function webSiteSchema(): JsonLdObject {
  return {
    '@type': 'WebSite',
    '@id': WEBSITE_ID,
    name: SITE_DISPLAY_NAME,
    alternateName: [...SITE_ALTERNATE_NAMES],
    url: SITE_URL,
    inLanguage: 'en',
    publisher: ORGANIZATION_REF,
  };
}

export function softwareApplicationSchema(): JsonLdObject {
  return {
    '@type': 'SoftwareApplication',
    '@id': SOFTWARE_ID,
    name: SITE_DISPLAY_NAME,
    description: `AI workspace for chat, projects, files, research and code with models from several developers. ${RELEASED_ON}`,
    applicationCategory: 'BusinessApplication',
    operatingSystem: releasedPlatforms().join(', '),
    url: SITE_URL,
    image: OG_IMAGE_URL,
    publisher: ORGANIZATION_REF,
    offers: {
      '@type': 'Offer',
      name: BILLING_PLAN_PRICING.free.label,
      price: BILLING_PLAN_PRICING.free.monthlyPriceUsd,
      priceCurrency: 'USD',
      url: absoluteUrl('/pricing'),
    },
  };
}

function breadcrumbNode(crumbs: readonly Crumb[]): JsonLdObject {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: crumb.name,
      item: absoluteUrl(crumb.path),
    })),
  };
}

export function breadcrumbSchema(crumbs: readonly Crumb[]): JsonLdObject {
  return { '@context': SCHEMA_CONTEXT, ...breadcrumbNode(crumbs) };
}

/** Pages that describe the product itself, where its node belongs. */
const PRODUCT_NODE_PATHS: ReadonlySet<string> = new Set([
  '/',
  '/web',
  '/features',
  '/pricing',
  '/download',
]);

/** The one graph the root layout renders, for the address being served. */
export function pageGraph(pathname: string): JsonLdObject {
  const path = pathname.split(/[?#]/u)[0] || '/';
  const crumbs = publicPageCrumbs(path);
  return {
    '@context': SCHEMA_CONTEXT,
    '@graph': [
      organizationSchema(),
      webSiteSchema(),
      ...(PRODUCT_NODE_PATHS.has(path) ? [softwareApplicationSchema()] : []),
      ...(path === FOUNDER_PATH
        ? [
            {
              '@type': 'ProfilePage',
              url: absoluteUrl(FOUNDER_PATH),
              mainEntity: { '@id': FOUNDER_ID },
            },
            founderNode(),
          ]
        : []),
      ...(crumbs.length > 0 ? [breadcrumbNode(crumbs)] : []),
    ],
  };
}

export interface ArticleSchemaInput {
  title: string;
  path: string;
  updated: string;
  published?: string | null;
  description?: string | null;
  /** The founder wrote it. Everything else is published by the company. */
  byFounder?: boolean;
  type?: 'Article' | 'BlogPosting' | 'TechArticle';
}

export function articleSchema(article: ArticleSchemaInput): JsonLdObject {
  return {
    '@context': SCHEMA_CONTEXT,
    '@type': article.type ?? 'Article',
    headline: article.title,
    url: absoluteUrl(article.path),
    mainEntityOfPage: absoluteUrl(article.path),
    inLanguage: 'en',
    ...(article.published ? { datePublished: article.published } : {}),
    dateModified: article.updated,
    ...(article.description ? { description: article.description } : {}),
    author: article.byFounder
      ? {
          '@type': 'Person',
          '@id': FOUNDER_ID,
          name: FOUNDER_NAME,
          url: absoluteUrl(FOUNDER_PATH),
        }
      : { '@type': 'Organization', '@id': ORGANIZATION_ID, name: SITE_DISPLAY_NAME, url: SITE_URL },
    publisher: {
      '@type': 'Organization',
      '@id': ORGANIZATION_ID,
      name: SITE_DISPLAY_NAME,
      url: SITE_URL,
    },
    isPartOf: { '@id': WEBSITE_ID },
  };
}
