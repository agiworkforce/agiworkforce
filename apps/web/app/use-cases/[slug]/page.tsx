import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { TerminalWindow } from '@/features/marketing/components/DeviceMockups';
import {
  AgentRunWindow,
  ProjectWindow,
  ResearchWindow,
} from '@/features/marketing/components/FeatureScenes';
import {
  USE_CASE_CONTENT,
  USE_CASE_SLUGS,
} from '@/features/marketing/components/pages/business/use-cases-content';
import { SitePage } from '@/features/site/components/SitePage';
import {
  UseCaseBrief,
  type BriefOpening,
  type BriefStart,
} from '@/features/site/use-cases/UseCaseBrief';
import { buildMetadata } from '@/lib/seo/metadata';

const OPENINGS: Record<string, { opening: BriefOpening; window: ReactNode; start: BriefStart }> = {
  startups: {
    opening: 'terminal',
    window: <TerminalWindow />,
    start: {
      kind: 'command',
      label: 'Copy command',
      value: 'agi exec "what does this repository do?"',
    },
  },
  'sales-teams': {
    opening: 'question',
    window: <ResearchWindow />,
    start: {
      kind: 'ask',
      label: 'Your account question',
      value:
        'Research the public record on the company I meet tomorrow: filings, releases, hiring and news. Cite the sources.',
    },
  },
  'it-providers': {
    opening: 'runbook',
    window: <AgentRunWindow />,
    start: {
      kind: 'command',
      label: 'Copy command',
      value: 'agi exec --json-events "classify this ticket"',
    },
  },
  consulting: {
    opening: 'project',
    window: <ProjectWindow />,
    start: {
      kind: 'ask',
      label: 'Your first request',
      value: 'Turn my interview notes into an executive summary with its sources.',
    },
  },
};

interface Props {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams() {
  return USE_CASE_SLUGS.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const entry = USE_CASE_CONTENT[slug];
  if (!entry) return {};
  return buildMetadata({
    title: entry.metaTitle,
    description: entry.metaDescription,
    path: `/use-cases/${entry.slug}`,
  });
}

export default async function UseCaseDetailPage({ params }: Props) {
  const { slug } = await params;
  const entry = USE_CASE_CONTENT[slug];
  const opening = OPENINGS[slug];
  if (!entry || !opening) notFound();

  const IDS = {
    hero: 'agi-usecase-title',
    facts: 'agi-usecase-facts-title',
    ledger: 'agi-usecase-ledger-title',
    close: 'agi-usecase-close-title',
  } as const;

  return (
    <SitePage>
      <UseCaseBrief
        slug={entry.slug}
        ids={IDS}
        crumbs={[{ label: 'Use cases', href: '/use-cases' }, { label: entry.crumb }]}
        opening={opening.opening}
        audience={entry.eyebrow}
        title={entry.title}
        lede={entry.lede}
        ctas={entry.ctas}
        start={opening.start}
        window={opening.window}
        facts={{ title: entry.factsTitle, items: entry.facts }}
        ledger={{ title: entry.ledgerTitle, rows: entry.ledgerRows }}
        close={{ title: entry.closeTitle, body: entry.closeBody, ctas: entry.closeCtas }}
      />
    </SitePage>
  );
}
