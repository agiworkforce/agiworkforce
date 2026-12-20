import { render } from '@testing-library/react';
import {
  CONNECTORS_COMING_SOON_DETAIL,
  CONNECTORS_COMING_SOON_MESSAGE,
  billingPlanCapabilityPlanLabels,
  canUseBillingPlanCapability,
  connectorsAvailabilityNote,
  connectorsReleased,
  hasReleasedConnectors,
} from '@agiworkforce/types';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@shared/components/seo/JsonLd', () => ({
  JsonLd: ({ data }: { data: Record<string, unknown>[] }) =>
    data.map((block, index) => (
      <script key={index} type="application/ld+json">
        {JSON.stringify(block)}
      </script>
    )),
}));

vi.mock('@/features/docs/components/DocsShell', () => ({
  DocsShell: ({ children }: { children: ReactNode }) => children,
}));

import { MANAGED_CLOUD_STATUS } from '@/lib/legal-constants';
import {
  ALL_DOC_PLANS,
  DOC_MATURITY_LABELS,
  MANAGED_CLOUD_MATURITY,
  planLabel,
  withinManagedCloudMaturity,
} from '@/lib/support/doc-metadata';
import { COMING_SOON_LABEL } from '@/lib/surface-status';

import HelpArticlePage from '../[slug]/page';

const PLAN_SEPARATOR = ', ';

type TypesModule = typeof import('@agiworkforce/types');

async function renderArticle(slug: string, page: typeof HelpArticlePage = HelpArticlePage) {
  const { container, unmount } = render(await page({ params: Promise.resolve({ slug }) }));
  const labels = Array.from(container.querySelectorAll('.dx-meta li')).map(
    (item) => item.textContent ?? '',
  );
  const body = container.querySelector('.dx-prose')?.textContent ?? '';
  unmount();
  return { labels, body };
}

const CONNECTOR_ARTICLES = ['connectors-and-mcp', 'mcp-connections'];

describe('help article label row', () => {
  it.each(CONNECTOR_ARTICLES)(
    'labels %s with the connector release state its body states',
    async (slug) => {
      const { labels, body } = await renderArticle(slug);
      const note = connectorsAvailabilityNote();

      expect(labels.length).toBeGreaterThan(0);
      expect(labels.includes(COMING_SOON_LABEL)).toBe(!hasReleasedConnectors());
      expect(body.includes(CONNECTORS_COMING_SOON_MESSAGE)).toBe(!hasReleasedConnectors());
      if (note) expect(body).toContain(note);
      if (!connectorsReleased()) expect(labels).not.toContain(DOC_MATURITY_LABELS.ga);
    },
  );

  describe.each([
    { state: 'no connector released', all: false, some: false },
    { state: 'some connectors released', all: false, some: true },
    { state: 'every connector released', all: true, some: true },
  ])('with $state', ({ all, some }) => {
    it.each(CONNECTOR_ARTICLES)('labels %s as its body states it', async (slug) => {
      vi.resetModules();
      vi.doMock('@agiworkforce/types', async (importOriginal) => {
        const actual = await importOriginal<TypesModule>();
        return {
          ...actual,
          connectorsReleased: () => all,
          hasReleasedConnectors: () => some,
          connectorsAvailabilityNote: () =>
            all ? '' : some ? CONNECTORS_COMING_SOON_DETAIL : CONNECTORS_COMING_SOON_MESSAGE,
        };
      });
      try {
        const { default: page } = await import('../[slug]/page');
        const { labels, body } = await renderArticle(slug, page);

        expect(labels.includes(COMING_SOON_LABEL)).toBe(!some);
        const maturity = all
          ? DOC_MATURITY_LABELS[withinManagedCloudMaturity('ga')]
          : some
            ? DOC_MATURITY_LABELS[withinManagedCloudMaturity('beta')]
            : COMING_SOON_LABEL;
        expect(labels).toContain(maturity);
        if (!all) expect(labels).not.toContain(DOC_MATURITY_LABELS.ga);
        expect(body.includes(CONNECTORS_COMING_SOON_MESSAGE)).toBe(!some);
        expect(body.includes(CONNECTORS_COMING_SOON_DETAIL)).toBe(some && !all);
      } finally {
        vi.doUnmock('@agiworkforce/types');
        vi.resetModules();
      }
    });
  });

  it('labels managed cloud no more mature than the status its terms give it', async () => {
    const { labels } = await renderArticle('managed-cloud');

    expect(MANAGED_CLOUD_STATUS).toBe(`public ${MANAGED_CLOUD_MATURITY}`);
    expect(labels).toContain(DOC_MATURITY_LABELS[MANAGED_CLOUD_MATURITY]);
    if (MANAGED_CLOUD_MATURITY !== 'ga') expect(labels).not.toContain(DOC_MATURITY_LABELS.ga);
  });

  it('names for AGI Work exactly the plans the catalogue and the article body give it', async () => {
    const { labels, body } = await renderArticle('agi-work');
    const eligible = ALL_DOC_PLANS.filter((plan) => canUseBillingPlanCapability(plan, 'agi_work'));
    const named = (labels.at(-1) ?? '').split(PLAN_SEPARATOR);

    expect(eligible.length).toBeGreaterThan(0);
    expect(eligible.length).toBeLessThan(ALL_DOC_PLANS.length);
    expect([...named].sort()).toEqual(eligible.map(planLabel).sort());
    expect(body).toContain(billingPlanCapabilityPlanLabels('agi_work'));
  });
});
