import Link from 'next/link';

import { COMPANY_SITE_NAME } from '@agiworkforce/types';
import { Header } from '@shared/components/layout/Header';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import { PageHero } from '@/features/marketing/components/pages/surfaces/Shared';
import { DataTable, Prose, Section, Stack } from '@/features/marketing/components/system';
import {
  COMPARISONS,
  COMPARISONS_REVIEWED,
  COMPARISON_CRITERIA,
  OUR_PRODUCT,
  comparisonPath,
} from '@/lib/comparisons/comparisons';
import { reviewedLabel } from '@/lib/comparisons/reviewed-label';
import { buildMetadata } from '@/lib/seo/metadata';

export const metadata = buildMetadata({
  title: 'Compare AI apps: models, prices and keys',
  description: `${COMPANY_SITE_NAME}, ChatGPT, Claude, TypingMind and Open WebUI side by side: whose models, monthly price, own API keys, local models and platforms, with sources.`,
  path: '/compare',
});

const PRODUCTS = [
  { id: 'us', product: OUR_PRODUCT, href: null },
  ...COMPARISONS.map((comparison) => ({
    id: comparison.slug,
    product: comparison.product,
    href: comparisonPath(comparison),
  })),
];

export default function ComparePage() {
  return (
    <div data-design="agi" className="agi-ds-page">
      <Header />
      <main id="main-content">
        <PageHero
          id="agi-compare-title"
          title="Compare AI apps on models, price and control"
          lede={`Some AI apps run one company's models. Some run models from several, on a plan or on your own API keys. This page puts five of them side by side, with facts read on each product's own pages on ${reviewedLabel(COMPARISONS_REVIEWED)}.`}
          ctas={[
            { href: '/pricing', label: 'See our plans' },
            { href: '/ai-models', label: 'See the models', variant: 'secondary' },
          ]}
        />

        <Section id="side-by-side" labelledBy="agi-compare-table-title" rule>
          <Stack gap="loose">
            <h2 className="agi-ds-h2" id="agi-compare-table-title">
              Five AI apps side by side
            </h2>
            {COMPARISON_CRITERIA.map((criterion) => (
              <Stack gap="tight" key={criterion.id}>
                <h3 className="agi-ds-h3">{criterion.label}</h3>
                <DataTable
                  caption={`${criterion.label}, by product`}
                  rowHeading="Product"
                  columns={[{ key: 'answer', label: criterion.label }]}
                  rows={PRODUCTS.map(({ id, product, href }) => ({
                    id,
                    heading: href ? (
                      <Link href={href} className="agi-ds-link">
                        {product.name}
                      </Link>
                    ) : (
                      product.name
                    ),
                    cells: { answer: product.facts[criterion.id] },
                  }))}
                />
              </Stack>
            ))}
          </Stack>
        </Section>

        <Section id="which" labelledBy="agi-compare-which-title" rule>
          <Stack gap="loose">
            <h2 className="agi-ds-h2" id="agi-compare-which-title">
              Which kind of app fits
            </h2>
            <div className="agi-ds-grid-2">
              {COMPARISONS.map((comparison) => (
                <div className="agi-ds-card" key={comparison.slug}>
                  <h3 className="agi-ds-h3">
                    <Link href={comparisonPath(comparison)} className="agi-ds-link">
                      {comparison.heading}
                    </Link>
                  </h3>
                  <Prose size="sm">{comparison.answer}</Prose>
                </div>
              ))}
            </div>
          </Stack>
        </Section>

        <Section id="method" labelledBy="agi-compare-method-title" rule ground="2">
          <Stack>
            <h2 className="agi-ds-h2" id="agi-compare-method-title">
              How we compare, and why to double-check us
            </h2>
            <Prose>
              We make {COMPANY_SITE_NAME}, so read this as a vendor&rsquo;s page. Every product gets
              the same six questions. Our own answers come from the code that enforces our plans.
              Everyone else&rsquo;s come from their own pages, linked on each comparison. Where an
              official page did not answer, we say it is not confirmed.
            </Prose>
            <Prose>
              We do not score answer quality here, because we have not measured it against these
              products. Prices and limits change. Check the linked source before you pay. If
              something is wrong,{' '}
              <Link href="/contact" className="agi-ds-link">
                tell us
              </Link>{' '}
              and we will correct it.
            </Prose>
            <Prose>
              Deciding between one plan and several?{' '}
              <Link href="/blog/multi-model-ai-vs-separate-subscriptions" className="agi-ds-link">
                Read when one AI subscription replaces separate apps
              </Link>
              .
            </Prose>
          </Stack>
        </Section>
      </main>
      <MarketingFooter />
    </div>
  );
}
