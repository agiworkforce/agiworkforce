import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/features/docs/components/DocsShell', () => ({
  DocsShell: ({ children }: { children: ReactNode }) => children,
}));

vi.mock('@shared/components/seo/JsonLd', () => ({
  JsonLd: ({ data }: { data: Record<string, unknown>[] }) =>
    data.map((block, index) => (
      <script key={index} type="application/ld+json">
        {JSON.stringify(block)}
      </script>
    )),
}));

import { docsNavGroups } from '@/features/docs/lib/docs-nav';
import { getHelpArticle, helpArticlePath } from '@/lib/support/help-articles';

import HelpArticleLayout from '../[slug]/layout';
import HelpArticlePage from '../[slug]/page';

const { links: ACCOUNT_LINKS } = docsNavGroups().find((group) => group.id === 'account') ?? {
  links: [],
};
const ARTICLE_ID = ACCOUNT_LINKS[0]?.href.split('/').pop() ?? '';

async function renderArticle(slug: string) {
  return render(await HelpArticlePage({ params: Promise.resolve({ slug }) }));
}

async function renderArticleWithLayout(slug: string) {
  const params = Promise.resolve({ slug });
  return render(await HelpArticleLayout({ params, children: await HelpArticlePage({ params }) }));
}

describe('help article page chrome', () => {
  it('describes the visible article and its place in the site with the same canonical identity', async () => {
    const { container } = await renderArticleWithLayout(ARTICLE_ID);
    const blocks = Array.from(container.querySelectorAll('script[type="application/ld+json"]')).map(
      (script) => JSON.parse(script.textContent ?? '{}') as Record<string, unknown>,
    );
    const article = getHelpArticle(ARTICLE_ID);
    expect(article).not.toBeNull();
    expect(blocks.find((block) => block['@type'] === 'Article')).toMatchObject({
      headline: container.querySelector('h1')?.textContent,
      description: container.querySelector('.dx-desc')?.textContent,
      dateModified: article?.updated,
    });
    const breadcrumb = blocks.find((block) => block['@type'] === 'BreadcrumbList');
    const items = breadcrumb?.['itemListElement'] as { item: string; name: string }[];
    expect(items.at(-1)?.name).toBe(article?.title);
    expect(items.at(-1)?.item).toMatch(new RegExp(`${helpArticlePath(ARTICLE_ID)}$`));
  });

  it('emits the article structured data from the layout only, once per type', async () => {
    const page = await renderArticle(ARTICLE_ID);
    expect(page.container.querySelectorAll('script[type="application/ld+json"]')).toHaveLength(0);
    page.unmount();

    const { container } = await renderArticleWithLayout(ARTICLE_ID);
    const types = Array.from(container.querySelectorAll('script[type="application/ld+json"]')).map(
      (script) => (JSON.parse(script.textContent ?? '{}') as Record<string, unknown>)['@type'],
    );
    expect(types).toEqual(['Article', 'BreadcrumbList']);
  });

  it('emits no structured data for an unknown article', async () => {
    const { container } = render(
      await HelpArticleLayout({
        params: Promise.resolve({ slug: 'no-such-article' }),
        children: <span>child</span>,
      }),
    );
    expect(container.querySelectorAll('script[type="application/ld+json"]')).toHaveLength(0);
    expect(container.textContent).toBe('child');
  });

  it('opens with its heading, with no trail above it, and ends with one way back to help', async () => {
    const { container } = await renderArticle(ARTICLE_ID);
    const article = container.querySelector('article');

    expect(container.querySelector('nav[aria-label="Breadcrumb"]')).toBeNull();
    expect(article?.firstElementChild?.querySelector('h1')?.textContent).toBe(
      getHelpArticle(ARTICLE_ID)?.title,
    );
    expect(container.querySelector('.dx-back a')?.getAttribute('href')).toBe('/help');
  });

  it('renders the article description as the lede between the title and the meta line', async () => {
    const { container } = await renderArticle(ARTICLE_ID);
    const lede = container.querySelector('.dx-desc');

    expect(getHelpArticle(ARTICLE_ID)?.description).toBeTruthy();
    expect(lede?.textContent).toBe(getHelpArticle(ARTICLE_ID)?.description);
    expect(lede?.previousElementSibling?.classList.contains('dx-head')).toBe(true);
    expect(lede?.nextElementSibling?.classList.contains('dx-meta')).toBe(true);
  });

  it('gives every article a description', () => {
    for (const link of docsNavGroups().flatMap((group) => group.links)) {
      if (!link.href.startsWith('/help/')) continue;
      expect(getHelpArticle(link.href.split('/').pop() ?? '')?.description, link.href).toBeTruthy();
    }
  });

  it('renders the feedback block, support cards and related articles after the body', async () => {
    const { container } = await renderArticle(ARTICLE_ID);
    const body = container.querySelector('.dx-prose');
    const feedback = container.querySelector('.dx-feedback');
    const related = container.querySelector('#help-article-related');

    expect(feedback?.textContent).toContain('Was this article helpful?');
    expect(container.querySelector('#help-article-support')?.textContent).toBe('Need more help?');
    expect(related).not.toBeNull();
    expect(body?.compareDocumentPosition(feedback as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('draws related articles from the same corpus group and never the article itself', async () => {
    const { container } = await renderArticle(ARTICLE_ID);
    const hrefs = Array.from(container.querySelectorAll('.dx-related-link')).map((link) =>
      link.getAttribute('href'),
    );
    const siblings = ACCOUNT_LINKS.map((link) => link.href);

    expect(hrefs.length).toBeGreaterThan(0);
    expect(hrefs.length).toBeLessThanOrEqual(3);
    expect(hrefs).not.toContain(helpArticlePath(ARTICLE_ID));
    for (const href of hrefs) expect(siblings).toContain(href);
  });
});
