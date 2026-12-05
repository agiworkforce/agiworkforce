import { describe, expect, it, vi } from 'vitest';

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import robots from '@/app/robots';
import sitemap from '@/app/sitemap';
import { buildMetadata } from '@/lib/seo/metadata';
import { OG_IMAGE, SITE_URL } from '@/lib/seo/site';
import { COMPANY_SITE_NAME, PRODUCT_BRAND } from '@agiworkforce/types';
import {
  AUTH_ROUTE_PREFIXES,
  PRODUCT_ROUTE_PREFIXES,
  SIGN_IN_ENTRY_ROUTES,
} from '@agiworkforce/types/product-routes';
import { SIGN_IN_HREF, WEB_ENTRY_HREF } from '@/features/marketing/components/system/nav';
import { BLOG_POSTS } from '@/lib/blog-posts';
import {
  articleSchema,
  breadcrumbSchema,
  faqPageSchema,
  organizationSchema,
  softwareApplicationSchema,
  webSiteSchema,
} from '@/lib/seo/structured-data';
import {
  RELEASED_SURFACES,
  SURFACE_NAMES,
  SURFACE_PLATFORMS,
  UNRELEASED_SURFACES,
  releasedPlatforms,
  surfaceAvailabilitySummary,
} from '@/lib/surface-status';

vi.mock('@/features/marketing/components/MarketingLanding', () => ({
  MarketingLanding: () => null,
}));

type RobotsRule = {
  userAgent?: string | string[];
  allow?: string | string[];
  disallow?: string | string[];
};

const asList = (value: string | string[] | undefined): string[] =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];

/** RFC 9309 matching: `$` anchors the end, the longest match wins and allow wins a tie. */
function patternLength(pattern: string, path: string): number {
  if (pattern.endsWith('$')) return path === pattern.slice(0, -1) ? pattern.length : -1;
  return path.startsWith(pattern) ? pattern.length : -1;
}

function crawlable(rules: RobotsRule[], bot: string, path: string): boolean {
  const groups = rules.filter((rule) => asList(rule.userAgent).includes(bot));
  const longest = (patterns: string[]) =>
    Math.max(-1, ...patterns.map((pattern) => patternLength(pattern, path)));
  const allow = longest(groups.flatMap((rule) => asList(rule.allow)));
  const disallow = longest(groups.flatMap((rule) => asList(rule.disallow)));
  return disallow < 0 || allow >= disallow;
}

function og(meta: ReturnType<typeof buildMetadata>) {
  return meta.openGraph as {
    title?: string;
    description?: string;
    url?: string;
    images?: { url: string; width?: number; height?: number }[];
  };
}

describe('buildMetadata', () => {
  const meta = buildMetadata({
    title: 'BYOK: Bring Your Own Keys to the CLI',
    description: 'Bring your own provider API keys to the AGI CLI.',
    path: '/byok',
  });

  it('sets a page-specific canonical', () => {
    expect(meta.alternates?.canonical).toBe(`${SITE_URL}/byok`);
  });

  it('emits a complete, page-specific Open Graph block (not the home card)', () => {
    expect(og(meta).title).toBe('BYOK: Bring Your Own Keys to the CLI');
    expect(og(meta).title).not.toBe('AGI | One AI workspace across models and tools.');
    expect(og(meta).url).toBe(`${SITE_URL}/byok`);
  });

  it('uses the dynamic OG card at standard 1200x630 dimensions', () => {
    const image = og(meta).images?.[0];
    expect(image?.url).toBe(OG_IMAGE.url);
    expect(image?.width).toBe(1200);
    expect(image?.height).toBe(630);
  });

  it('emits a Twitter summary_large_image card mirroring the OG title', () => {
    const twitter = meta.twitter as { card?: string; title?: string };
    expect(twitter.card).toBe('summary_large_image');
    expect(twitter.title).toBe('BYOK: Bring Your Own Keys to the CLI');
  });

  it('names no X account, since none is confirmed as ours', () => {
    const twitter = meta.twitter as Record<string, unknown>;
    expect(twitter).not.toHaveProperty('site');
    expect(twitter).not.toHaveProperty('creator');
  });

  it('honors ogTitle/ogDescription overrides', () => {
    const m = buildMetadata({
      title: 'Getting Started',
      description: 'desc',
      path: '/get-started',
      ogTitle: 'Start with AGI',
      ogDescription: 'Other surfaces are coming soon.',
    });
    expect(og(m).title).toBe('Start with AGI');
    expect(og(m).description).toBe('Other surfaces are coming soon.');
  });

  it('publishes an article update date without inventing a publication date', () => {
    const article = buildMetadata({
      title: 'Pick a model',
      description: 'Choose a model for your conversation.',
      path: '/help/models-and-reasoning',
      ogType: 'article',
      updated: '2026-10-12',
    });
    expect(article.openGraph).toMatchObject({
      type: 'article',
      modifiedTime: '2026-10-12',
    });
    expect(article.openGraph).not.toHaveProperty('publishedTime');
  });

  it('does not attach article dates to website metadata or invent missing dates', () => {
    const website = buildMetadata({
      title: 'Help',
      description: 'Browse product help.',
      path: '/help',
      updated: '2026-10-12',
    });
    expect(website.openGraph).not.toHaveProperty('modifiedTime');
    const undated = buildMetadata({
      title: 'Guide',
      description: 'A guide without a verified update date.',
      path: '/guide',
      ogType: 'article',
    });
    expect(undated.openGraph).not.toHaveProperty('modifiedTime');
    expect(undated.openGraph).not.toHaveProperty('publishedTime');
  });
});

describe('robots', () => {
  const result = robots();
  const rules = Array.isArray(result.rules) ? result.rules : [result.rules];
  const agentNames = rules.flatMap((r) =>
    Array.isArray(r.userAgent) ? r.userAgent : [r.userAgent],
  );

  const AI_BOTS = [
    'GPTBot',
    'ChatGPT-User',
    'OAI-SearchBot',
    'ClaudeBot',
    'Claude-SearchBot',
    'Claude-User',
    'anthropic-ai',
    'PerplexityBot',
    'Perplexity-User',
    'Google-Extended',
    'Applebot-Extended',
    'Meta-ExternalAgent',
  ];

  it.each(AI_BOTS)('preserves public access for crawler or fetcher %s', (bot) => {
    const rule = rules.find((r) => r.userAgent === bot);
    expect(rule, `${bot} rule missing`).toBeDefined();
    expect(rule?.allow).toBe('/');
  });

  it('blocks CCBot (Common Crawl) entirely', () => {
    const ccbot = rules.find((r) => r.userAgent === 'CCBot');
    expect(ccbot?.disallow).toBe('/');
    expect(agentNames).toContain('CCBot');
  });

  it.each(['*', ...AI_BOTS, 'Googlebot', 'bingbot', 'Applebot'])(
    'keeps %s out of the signed-in product, the sign-in flow behind its entry pages and non-page paths',
    (bot) => {
      const signInFlow = AUTH_ROUTE_PREFIXES.filter(
        (prefix) => !(SIGN_IN_ENTRY_ROUTES as readonly string[]).includes(prefix),
      );
      for (const prefix of [...PRODUCT_ROUTE_PREFIXES, ...signInFlow]) {
        for (const path of [prefix, `${prefix}/`, `${prefix}/x`, `${prefix}?next=%2F`]) {
          expect(crawlable(rules, bot, path), `${bot} may fetch ${path}`).toBe(false);
        }
      }
      for (const path of ['/user', '/dev/', '/qa-artifacts', '/api/me']) {
        expect(crawlable(rules, bot, path), `${bot} may fetch ${path}`).toBe(false);
      }
    },
  );

  it.each(['*', ...AI_BOTS, 'Googlebot', 'bingbot', 'Applebot'])(
    'lets %s fetch the sign-in links on every marketing page, so it reads their noindex',
    (bot) => {
      for (const path of [WEB_ENTRY_HREF, SIGN_IN_HREF, '/login', '/signup']) {
        expect(crawlable(rules, bot, path), `${bot} is blocked from ${path}`).toBe(true);
      }
    },
  );

  it('leaves no sign-in route crawlable unless it serves noindex or redirects', () => {
    const nextConfig = readFileSync(join(process.cwd(), 'next.config.ts'), 'utf8');
    const servesNoindex = (route: string) =>
      ['layout.tsx', 'page.tsx'].some((file) => {
        const path = join(process.cwd(), 'app', route.slice(1), file);
        return existsSync(path) && /robots:\s*\{\s*index:\s*false/.test(readFileSync(path, 'utf8'));
      });
    const redirects = (route: string) => nextConfig.includes(`source: '${route}',`);
    const crawlableSignIn = AUTH_ROUTE_PREFIXES.filter((prefix) =>
      ['*', ...AI_BOTS, 'Googlebot', 'bingbot', 'Applebot'].some((bot) =>
        crawlable(rules, bot, prefix),
      ),
    );
    expect(crawlableSignIn).toContain('/login');
    for (const route of crawlableSignIn) {
      expect(servesNoindex(route) || redirects(route), `${route} is crawlable and indexable`).toBe(
        true,
      );
    }
  });

  it('stops each route prefix at its segment boundary, so public neighbours stay crawlable', () => {
    const neighbours = [
      '/openapi.json',
      ...[...PRODUCT_ROUTE_PREFIXES, ...AUTH_ROUTE_PREFIXES].map((prefix) => `${prefix}-guide`),
    ];
    for (const path of neighbours) {
      expect(crawlable(rules, '*', path), path).toBe(true);
    }
  });

  it('lets every allowed crawler fetch every address the sitemap lists', () => {
    const listed = sitemap().map((entry) => entry.url.replace(SITE_URL, '') || '/');
    expect(listed.length).toBeGreaterThan(100);
    for (const bot of ['*', ...AI_BOTS, 'Googlebot', 'bingbot', 'Applebot']) {
      const blocked = listed.filter((path) => !crawlable(rules, bot, path));
      expect(blocked, `${bot} is blocked from listed pages`).toEqual([]);
    }
  });

  it('lets every allowed crawler fetch the share image and nothing else under /api/', () => {
    const shareRule = rules.find((r) => Array.isArray(r.userAgent));
    const allow = (shareRule?.allow ?? []) as string[];
    const group = shareRule?.userAgent as string[];
    expect(allow).toEqual(['/api/og$', '/api/og?']);
    for (const bot of ['*', ...AI_BOTS, 'Googlebot', 'bingbot', 'Applebot']) {
      expect(group, `${bot} should get the share image allow`).toContain(bot);
    }
    expect(group).not.toContain('CCBot');

    const longestMatch = (patterns: string[], path: string) =>
      Math.max(
        0,
        ...patterns
          .filter((pattern) =>
            pattern.endsWith('$') ? path === pattern.slice(0, -1) : path.startsWith(pattern),
          )
          .map((pattern) => pattern.length),
      );
    const disallow = (rules.find((r) => r.userAgent === '*')?.disallow ?? []) as string[];
    const shareUrl = new URL(OG_IMAGE.url, SITE_URL);
    const sharePath = `${shareUrl.pathname}${shareUrl.search}`;
    expect(longestMatch(allow, sharePath)).toBeGreaterThan(longestMatch(disallow, sharePath));
    for (const blocked of ['/api/me', '/api/health', '/api/user/export', '/api/ogre']) {
      expect(longestMatch(allow, blocked), `${blocked} must stay blocked`).toBeLessThan(
        longestMatch(disallow, blocked),
      );
    }
  });

  it('points at the absolute sitemap URL', () => {
    expect(result.sitemap).toBe(`${SITE_URL}/sitemap.xml`);
  });
});

describe('sitemap', () => {
  const entries = sitemap();
  const paths = entries.map((e) => e.url.replace(SITE_URL, '') || '/');

  it.each(['/faq', '/features/agents', '/features/tools', '/apps', '/skills', '/get-started'])(
    'includes indexable public route %s',
    (route) => {
      expect(paths).toContain(route);
    },
  );

  it('excludes authenticated app and redirect routes', () => {
    for (const excluded of ['/chat', '/settings', '/billing', '/privacy-policy', '/sign-in']) {
      expect(paths).not.toContain(excluded);
    }
  });

  it('lists the populated blog and each published guide', () => {
    expect(BLOG_POSTS.length).toBeGreaterThan(0);
    expect(paths).toContain('/blog');
    for (const post of BLOG_POSTS) expect(paths).toContain(post.path);
  });

  it('lists the homepage at priority 1.0', () => {
    const home = entries.find((e) => e.url === SITE_URL);
    expect(home?.priority).toBe(1.0);
  });
});

describe('pages without published content', () => {
  it.each(['app/customers/page.tsx'])(
    '%s stays reachable for people but is marked noindex',
    (relativePath) => {
      const source = readFileSync(join(process.cwd(), relativePath), 'utf8');
      expect(source).toMatch(/robots:\s*\{\s*index:\s*false,\s*follow:\s*true\s*\}/);
    },
  );
});

describe('pages opened from a link that carries a token or a device code', () => {
  it.each([
    'app/invite/page.tsx',
    'app/slack/link/layout.tsx',
    'app/connect/[deviceType]/layout.tsx',
    'app/github/connect/page.tsx',
  ])('%s asks search engines not to index or follow it', (relativePath) => {
    const source = readFileSync(join(process.cwd(), relativePath), 'utf8');
    expect(source).toMatch(/robots:\s*\{\s*index:\s*false,\s*follow:\s*false\s*\}/);
  });
});

describe('homepage description', () => {
  it('states release status from the surface registry, not a surface count', async () => {
    const { metadata } = await import('@/app/page');
    const description = String(metadata.description);
    expect(description).toContain(surfaceAvailabilitySummary());
    expect(description).not.toMatch(/\bsix\b/i);
  });
});

describe('structured data', () => {
  it('describes a help article without inventing publication, author or rating claims', () => {
    const article = articleSchema({
      title: 'Pick a model',
      path: '/help/models-and-reasoning',
      updated: '2026-10-12',
    });
    expect(article).toMatchObject({
      '@type': 'Article',
      headline: 'Pick a model',
      mainEntityOfPage: `${SITE_URL}/help/models-and-reasoning`,
      dateModified: '2026-10-12',
    });
    for (const field of ['datePublished', 'author', 'aggregateRating', 'description']) {
      expect(article).not.toHaveProperty(field);
    }
  });

  it('WebSite schema has NO SearchAction (no public site search)', () => {
    const schema = webSiteSchema();
    expect(schema['@type']).toBe('WebSite');
    expect(schema['potentialAction']).toBeUndefined();
    expect(JSON.stringify(schema)).not.toContain('SearchAction');
  });

  it('Organization schema is well-formed', () => {
    const schema = organizationSchema();
    expect(schema['@type']).toBe('Organization');
    expect(schema['url']).toBe(SITE_URL);
  });

  it('Organization schema lists no social profile, since none is confirmed as ours', () => {
    const serialized = JSON.stringify(organizationSchema());
    expect(organizationSchema()).not.toHaveProperty('sameAs');
    expect(serialized).not.toMatch(/twitter\.com|x\.com|github\.com/);
  });

  it.each([organizationSchema, webSiteSchema])(
    'uses canonical brand names and their alias',
    (build) => {
      expect(build()).toMatchObject({ name: PRODUCT_BRAND, alternateName: COMPANY_SITE_NAME });
    },
  );

  it('does not advertise unreleased connectors in organization structured data', () => {
    expect(organizationSchema()['description']).not.toMatch(/connectors/i);
  });

  it('SoftwareApplication carries no offers, rating, download or install claims', () => {
    const schema = softwareApplicationSchema();
    for (const key of ['offers', 'aggregateRating', 'review', 'downloadUrl', 'installUrl']) {
      expect(schema[key], key).toBeUndefined();
    }
  });

  it('SoftwareApplication schema is well-formed', () => {
    const schema = softwareApplicationSchema();
    expect(schema['@type']).toBe('SoftwareApplication');
  });

  it('SoftwareApplication lists only the platforms of released surfaces', () => {
    const operatingSystem = softwareApplicationSchema()['operatingSystem'] as string;
    const listed = operatingSystem.split(', ');

    expect(listed).toEqual(releasedPlatforms());
    expect(listed).toEqual([
      ...new Set(RELEASED_SURFACES.flatMap((surface) => SURFACE_PLATFORMS[surface])),
    ]);
    for (const surface of UNRELEASED_SURFACES) {
      for (const platform of SURFACE_PLATFORMS[surface]) {
        if (releasedPlatforms().includes(platform)) continue;
        expect(listed, `${platform} belongs to unreleased ${surface}`).not.toContain(platform);
      }
    }
  });

  it.each([
    ['Organization', organizationSchema],
    ['SoftwareApplication', softwareApplicationSchema],
  ])('%s description names only released surfaces', (_type, build) => {
    const description = build()['description'] as string;

    for (const surface of RELEASED_SURFACES) {
      expect(description).toContain(SURFACE_NAMES[surface]);
    }
    for (const surface of UNRELEASED_SURFACES) {
      expect(description, `${surface} is not released`).not.toMatch(
        new RegExp(`\\b${SURFACE_NAMES[surface]}\\b`, 'i'),
      );
    }
  });

  it('FAQPage schema maps Q/A pairs to Question/Answer nodes', () => {
    const schema = faqPageSchema([{ q: 'Is it free?', a: 'Local and BYOK are free.' }]);
    expect(schema['@type']).toBe('FAQPage');
    const entities = schema['mainEntity'] as {
      '@type': string;
      name: string;
      acceptedAnswer: { text: string };
    }[];
    const first = entities[0];
    expect(first).toBeDefined();
    expect(first?.['@type']).toBe('Question');
    expect(first?.name).toBe('Is it free?');
    expect(first?.acceptedAnswer.text).toBe('Local and BYOK are free.');
  });

  it('BreadcrumbList builds ordered, absolute crumbs', () => {
    const schema = breadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Features', path: '/features' },
      { name: 'Agents', path: '/features/agents' },
    ]);
    const items = schema['itemListElement'] as { position: number; item: string }[];
    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({ position: 1, item: SITE_URL });
    expect(items[2]).toMatchObject({ position: 3, item: `${SITE_URL}/features/agents` });
  });
});

describe('public token pages are never indexable', () => {
  const TOKEN_PAGES = [
    'app/share/[token]/page.tsx',
    'app/shared-artifact/[token]/page.tsx',
    'app/chat/from-share/[token]/page.tsx',
  ];

  it.each(TOKEN_PAGES)('%s marks every metadata branch noindex', (relativePath) => {
    const source = readFileSync(join(process.cwd(), relativePath), 'utf8');
    const returns = source.split('generateMetadata')[1] ?? source;
    const metadataReturns = returns.match(/return\s*\{/g) ?? [];
    const noindexMarks = returns.match(/robots:\s*\{\s*index:\s*false/g) ?? [];
    expect(
      noindexMarks.length,
      `${relativePath}: ${metadataReturns.length} metadata branches but ${noindexMarks.length} marked noindex, a shared conversation must never reach a search index`,
    ).toBeGreaterThanOrEqual(metadataReturns.length);
  });
});
