import Link from 'next/link';

import { COMPANY_SITE_NAME } from '@agiworkforce/types';
import { Action } from '@/features/site/components/Action';
import { Box } from '@/features/site/components/Box';
import { CompanyMark, OWN_MARK } from '@/features/site/components/CompanyMark';
import { SitePage } from '@/features/site/components/SitePage';
import { CompareMatrix } from '@/features/site/models/CompareMatrix';
import styles from '@/features/site/models/compare.module.css';
import {
  COMPARISONS,
  COMPARISONS_REVIEWED,
  COMPARISONS_YEAR,
  COMPARISON_CRITERIA,
  OUR_PRODUCT,
  comparisonPath,
  type ComparisonProduct,
} from '@/lib/comparisons/comparisons';
import { reviewedLabel } from '@/lib/comparisons/reviewed-label';
import { buildMetadata } from '@/lib/seo/metadata';

const COUNT_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
const APP_COUNT = COMPARISONS.length + 1;
const COUNT_WORD = COUNT_WORDS[APP_COUNT] ?? String(APP_COUNT);
const APP_NAMES = new Intl.ListFormat('en', { type: 'conjunction' }).format([
  COMPANY_SITE_NAME,
  ...COMPARISONS.map((comparison) => comparison.product.name),
]);

export const metadata = buildMetadata({
  title: `Best AI apps compared in ${COMPARISONS_YEAR}: models and prices`,
  description: `${APP_NAMES} side by side: whose models, monthly price, own API keys and platforms, with sources.`,
  path: '/compare',
});

const OTHERS = COMPARISONS.map((comparison) => ({
  id: comparison.slug,
  name: comparison.product.name,
  company: comparison.product.maker,
  href: comparisonPath(comparison),
  facts: comparison.product.facts,
}));

const SHOWN_CRITERIA = COMPARISON_CRITERIA.slice(0, 4);

function ComparisonPiece({ product }: { product: ComparisonProduct }) {
  return (
    <div className={styles['piece']}>
      <div className={styles['pair']}>
        <span className="s-chip" data-raised="">
          <CompanyMark company={OWN_MARK} />
          {OUR_PRODUCT.name}
        </span>
        <span className="s-chip" data-raised="">
          <CompanyMark company={product.maker} />
          {product.name}
        </span>
      </div>
      {SHOWN_CRITERIA.map((criterion) => (
        <div key={criterion.id} className={styles['pair']}>
          <p className={styles['asked']}>{criterion.label}</p>
          <p className={styles['answered']}>{OUR_PRODUCT.facts[criterion.id]}</p>
          <p className={styles['answered']}>{product.facts[criterion.id]}</p>
        </div>
      ))}
    </div>
  );
}

export default function ComparePage() {
  return (
    <SitePage>
      <section className={`s-wrap ${styles['head']}`} aria-labelledby="compare-title">
        <h1 className="s-hero" id="compare-title">
          Compare AI apps on models, price and control
        </h1>
        <div>
          <p className="s-lead">
            Some AI apps run one company&rsquo;s models. Some run models from several, on a plan or
            on your own API keys. This page puts {COUNT_WORD} of them side by side, with facts read
            on each product&rsquo;s own pages on {reviewedLabel(COMPARISONS_REVIEWED)}.
          </p>
          <div className="s-actions">
            <Action href="/pricing">See our plans</Action>
            <Action href="/ai-models" kind="line">
              See the models
            </Action>
          </div>
        </div>
      </section>

      <section className="s-wrap" id="side-by-side" aria-labelledby="compare-table-title">
        <h2 className="sr-only" id="compare-table-title">
          {`${COUNT_WORD.charAt(0).toUpperCase()}${COUNT_WORD.slice(1)} AI apps side by side`}
        </h2>
        <CompareMatrix
          labelledBy="compare-table-title"
          ours={{
            id: OWN_MARK,
            name: OUR_PRODUCT.name,
            company: OWN_MARK,
            href: null,
            facts: OUR_PRODUCT.facts,
          }}
          others={OTHERS}
          questions={COMPARISON_CRITERIA}
        />
      </section>

      <section className="s-mist" id="which" aria-labelledby="compare-which-title">
        <div className="s-wrap s-chapter">
          <h2 className={`s-h1 ${styles['sectionHead']}`} id="compare-which-title">
            Which AI app is best for you?
          </h2>
          <div className={`s-boxes ${styles['kinds']}`}>
            {COMPARISONS.map((comparison) => (
              <Box
                key={comparison.slug}
                name={comparison.heading}
                href={comparisonPath(comparison)}
                words={comparison.answer}
              >
                <ComparisonPiece product={comparison.product} />
              </Box>
            ))}
          </div>
        </div>
      </section>

      <section className="s-wrap" id="method" aria-labelledby="compare-method-title">
        <div className={`s-chapter ${styles['method']}`}>
          <h2 className="s-h2" id="compare-method-title">
            How we compare, and why to double-check us
          </h2>
          <div>
            <p className="s-copy">
              We make {COMPANY_SITE_NAME}, so read this as a vendor&rsquo;s page. Every product gets
              the same six questions. Our own answers come from the code that enforces our plans.
              Everyone else&rsquo;s come from their own pages, linked on each comparison. Where an
              official page did not answer, we say it is not confirmed.
            </p>
            <p className="s-copy">
              We do not score answer quality here, because we have not measured it against these
              products. Prices and limits change. Check the linked source before you pay. If
              something is wrong,{' '}
              <Link href="/contact" className="s-link">
                tell us
              </Link>{' '}
              and we will correct it.
            </p>
            <p className="s-copy">
              Deciding between one plan and several?{' '}
              <Link href="/blog/multi-model-ai-vs-separate-subscriptions" className="s-link">
                Read when one AI subscription replaces separate apps
              </Link>
              .
            </p>
          </div>
        </div>
      </section>
    </SitePage>
  );
}
