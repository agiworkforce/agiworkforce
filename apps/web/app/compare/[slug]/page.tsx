import Link from 'next/link';
import { notFound } from 'next/navigation';

import { COMPANY_SITE_NAME, PRODUCT_NAMES } from '@agiworkforce/types';
import { WebAppPreview } from '@/features/marketing/components/app-preview/AppPreviews';
import { WEB_ENTRY_HREF } from '@/features/marketing/components/system/nav';
import { Action } from '@/features/site/components/Action';
import { CompanyMark, OWN_MARK } from '@/features/site/components/CompanyMark';
import { SitePage } from '@/features/site/components/SitePage';
import { Slate } from '@/features/site/components/Slate';
import { Window } from '@/features/site/components/Window';
import { FitBalance } from '@/features/site/models/FitBalance';
import styles from '@/features/site/models/versus.module.css';
import {
  COMPARISONS,
  COMPARISON_CRITERIA,
  OUR_PRODUCT,
  comparisonPath,
  findComparison,
} from '@/lib/comparisons/comparisons';
import { reviewedLabel } from '@/lib/comparisons/reviewed-label';
import { buildMetadata } from '@/lib/seo/metadata';
import { SURFACE_STATUS } from '@/lib/surface-status';
import { PageLink } from '@shared/components/layout/EmbeddedPage';

type PageProps = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return COMPARISONS.map((comparison) => ({ slug: comparison.slug }));
}

export async function generateMetadata({ params }: PageProps) {
  const comparison = findComparison((await params).slug);
  if (!comparison) notFound();
  return buildMetadata({
    title: comparison.title,
    description: comparison.description,
    path: comparisonPath(comparison),
  });
}

export default async function ComparisonPage({ params }: PageProps) {
  const comparison = findComparison((await params).slug);
  if (!comparison) notFound();
  const { product } = comparison;
  const others = COMPARISONS.filter((entry) => entry.slug !== comparison.slug);

  return (
    <SitePage>
      <section className={`s-wrap ${styles.head}`} aria-labelledby="versus-title">
        <nav className={styles.crumbs} aria-label="Breadcrumb">
          <ol>
            <li>
              <PageLink href="/">Home</PageLink>
            </li>
            <li>
              <PageLink href="/compare">Compare AI apps</PageLink>
            </li>
            <li aria-current="page">{product.name}</li>
          </ol>
        </nav>
        <h1 className="s-hero" id="versus-title">
          {comparison.heading}
        </h1>
        <div className={styles.halves}>
          <p className="s-lead">{comparison.answer}</p>
          <div className={styles.aside}>
            <p className="s-small">
              Written by the makers of {COMPANY_SITE_NAME}. Facts about {product.name} were read on
              its own pages on{' '}
              <time dateTime={comparison.reviewed}>{reviewedLabel(comparison.reviewed)}</time>.
            </p>
            <div className="s-actions">
              <Action href={WEB_ENTRY_HREF} arrow>
                Try it free
              </Action>
              <Action href="/pricing" kind="line">
                See plans
              </Action>
            </div>
          </div>
        </div>
      </section>

      <section className="s-wrap" id="table" aria-labelledby="versus-table-title">
        <h2 className="sr-only" id="versus-table-title">
          {COMPANY_SITE_NAME} and {product.name} side by side
        </h2>
        <table className={styles.table} aria-labelledby="versus-table-title">
          <thead>
            <tr>
              <th scope="col">
                <span className={styles.app}>
                  <CompanyMark company={OWN_MARK} size={24} />
                  {COMPANY_SITE_NAME}
                </span>
              </th>
              <td />
              <th scope="col">
                <span className={styles.app}>
                  <CompanyMark company={product.maker} size={24} />
                  {product.name}
                </span>
              </th>
            </tr>
          </thead>
          <tbody>
            {COMPARISON_CRITERIA.map((criterion) => (
              <tr key={criterion.id}>
                <td>{OUR_PRODUCT.facts[criterion.id]}</td>
                <th scope="row">{criterion.label}</th>
                <td>{product.facts[criterion.id]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <div className={`s-wrap ${styles.window}`}>
        <Window shared>
          <WebAppPreview />
        </Window>
        <Slate>
          {PRODUCT_NAMES.chat} on the web. {SURFACE_STATUS.web}. The question and answer are an
          example.
        </Slate>
      </div>

      <section className="s-mist" id="fit" aria-labelledby="versus-fit-title">
        <div className="s-wrap s-chapter">
          <h2 className={`s-h1 ${styles.fitHead}`} id="versus-fit-title">
            Which one fits you
          </h2>
          <FitBalance
            sides={[
              {
                id: OWN_MARK,
                name: COMPANY_SITE_NAME,
                company: OWN_MARK,
                reasons: comparison.pickUs,
              },
              {
                id: comparison.slug,
                name: product.name,
                company: product.maker,
                reasons: comparison.pickThem,
              },
            ]}
          />
        </div>
      </section>

      <section
        className={`s-wrap ${styles.questions}`}
        id="questions"
        aria-labelledby="versus-questions-title"
      >
        <div>
          <h2 className="s-h2" id="versus-questions-title">
            Questions people ask before switching
          </h2>
          <p className={styles.asideNote}>
            To test the money side with your own numbers, use the{' '}
            <Link href="/ai-models/cost-calculator" className="s-link">
              LLM API cost calculator
            </Link>
            .
          </p>
        </div>
        <dl>
          {comparison.questions.map((entry) => (
            <div key={entry.question}>
              <dt>{entry.question}</dt>
              <dd>{entry.answer}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="s-wrap" id="sources" aria-labelledby="versus-sources-title">
        <div className={styles.sources}>
          <h2 className="s-h2" id="versus-sources-title">
            Sources
          </h2>
          <div>
            <h3 className="s-h3">{COMPANY_SITE_NAME}</h3>
            <ul role="list">
              {OUR_PRODUCT.sources.map((source) => (
                <li key={source.href}>
                  <Link href={source.href} className="s-link">
                    {source.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="s-h3">{product.name}</h3>
            <ul role="list">
              {product.sources.map((source) => (
                <li key={source.href}>
                  <a href={source.href} className="s-link" rel="noopener">
                    {source.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <p className={styles.foot}>
            Other comparisons:{' '}
            {others.map((entry, index) => (
              <span key={entry.slug}>
                {index > 0 ? ', ' : ''}
                <Link href={comparisonPath(entry)} className="s-link">
                  {entry.product.name}
                </Link>
              </span>
            ))}
            . {product.name} is a trademark of its owner, who has not reviewed this page.
          </p>
        </div>
      </section>
    </SitePage>
  );
}
