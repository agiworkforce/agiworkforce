import Link from 'next/link';
import { notFound } from 'next/navigation';

import { COMPANY_SITE_NAME } from '@agiworkforce/types';
import { Header } from '@shared/components/layout/Header';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import {
  Breadcrumb,
  Button,
  ButtonRow,
  Checklist,
  DataTable,
  Prose,
  Section,
  Stack,
  WEB_ENTRY_HREF,
} from '@/features/marketing/components/system';
import {
  COMPARISONS,
  COMPARISON_CRITERIA,
  OUR_PRODUCT,
  comparisonPath,
  findComparison,
} from '@/lib/comparisons/comparisons';
import { reviewedLabel } from '@/lib/comparisons/reviewed-label';
import { buildMetadata } from '@/lib/seo/metadata';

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
    <div data-design="agi" className="agi-ds-page">
      <Header />
      <main id="main-content">
        <Section labelledBy="agi-comparison-title">
          <Stack>
            <Breadcrumb
              items={[
                { label: 'Home', href: '/' },
                { label: 'Compare AI apps', href: '/compare' },
                { label: product.name },
              ]}
            />
            <h1 className="agi-ds-h1" id="agi-comparison-title">
              {comparison.heading}
            </h1>
            <Prose size="lg">{comparison.answer}</Prose>
            <Prose size="sm">
              Written by the makers of {COMPANY_SITE_NAME}. Facts about {product.name} were read on
              its own pages on{' '}
              <time dateTime={comparison.reviewed}>{reviewedLabel(comparison.reviewed)}</time>.
            </Prose>
            <ButtonRow>
              <Button href={WEB_ENTRY_HREF}>Try it free</Button>
              <Button href="/pricing" variant="secondary">
                See plans
              </Button>
            </ButtonRow>
          </Stack>
        </Section>

        <Section id="table" labelledBy="agi-comparison-table-title" rule>
          <Stack gap="loose">
            <h2 className="agi-ds-h2" id="agi-comparison-table-title">
              {COMPANY_SITE_NAME} and {product.name} side by side
            </h2>
            <DataTable
              caption={`${COMPANY_SITE_NAME} and ${product.name} compared`}
              rowHeading="Question"
              columns={[
                { key: 'us', label: COMPANY_SITE_NAME },
                { key: 'them', label: product.name },
              ]}
              rows={COMPARISON_CRITERIA.map((criterion) => ({
                id: criterion.id,
                heading: criterion.label,
                cells: {
                  us: OUR_PRODUCT.facts[criterion.id],
                  them: product.facts[criterion.id],
                },
              }))}
            />
          </Stack>
        </Section>

        <Section id="fit" labelledBy="agi-comparison-fit-title" rule>
          <Stack gap="loose">
            <h2 className="agi-ds-h2" id="agi-comparison-fit-title">
              Which one fits you
            </h2>
            <div className="agi-ds-grid-2">
              <div className="agi-ds-card">
                <h3 className="agi-ds-h3">Pick {product.name} when</h3>
                <Checklist items={comparison.pickThem} />
              </div>
              <div className="agi-ds-card">
                <h3 className="agi-ds-h3">Pick {COMPANY_SITE_NAME} when</h3>
                <Checklist items={comparison.pickUs} />
              </div>
            </div>
          </Stack>
        </Section>

        <Section id="questions" labelledBy="agi-comparison-questions-title" rule ground="2">
          <Stack gap="loose">
            <h2 className="agi-ds-h2" id="agi-comparison-questions-title">
              Questions people ask before switching
            </h2>
            {comparison.questions.map((entry) => (
              <Stack gap="tight" key={entry.question}>
                <h3 className="agi-ds-h3">{entry.question}</h3>
                <Prose>{entry.answer}</Prose>
              </Stack>
            ))}
            <Prose>
              To test the money side with your own numbers, use the{' '}
              <Link href="/ai-models/cost-calculator" className="agi-ds-link">
                LLM API cost calculator
              </Link>
              .
            </Prose>
          </Stack>
        </Section>

        <Section id="sources" labelledBy="agi-comparison-sources-title" rule>
          <Stack gap="loose">
            <h2 className="agi-ds-h2" id="agi-comparison-sources-title">
              Sources
            </h2>
            <ul className="list-disc ps-5">
              {product.sources.map((source) => (
                <li className="agi-ds-prose" key={source.href}>
                  <a href={source.href} className="agi-ds-link" rel="noopener">
                    {source.label}
                  </a>
                </li>
              ))}
              {OUR_PRODUCT.sources.map((source) => (
                <li className="agi-ds-prose" key={source.href}>
                  <Link href={source.href} className="agi-ds-link">
                    {COMPANY_SITE_NAME}: {source.label}
                  </Link>
                </li>
              ))}
            </ul>
            <Prose>
              Other comparisons:{' '}
              {others.map((entry, index) => (
                <span key={entry.slug}>
                  {index > 0 ? ', ' : ''}
                  <Link href={comparisonPath(entry)} className="agi-ds-link">
                    {entry.product.name}
                  </Link>
                </span>
              ))}
              . {product.name} is a trademark of its owner, who has not reviewed this page.
            </Prose>
          </Stack>
        </Section>
      </main>
      <MarketingFooter />
    </div>
  );
}
