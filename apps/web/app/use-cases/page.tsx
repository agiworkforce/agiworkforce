import type { ReactNode } from 'react';
import { connectorsReleased } from '@agiworkforce/types';
import { TerminalAppPreview } from '@/features/marketing/components/app-preview/AppPreviews';
import {
  AgentRunWindow,
  ProjectWindow,
  ResearchWindow,
} from '@/features/marketing/components/FeatureScenes';
import { USE_CASE_CONTENT } from '@/features/marketing/components/pages/business/use-cases-content';
import { SitePage } from '@/features/site/components/SitePage';
import { Window } from '@/features/site/components/Window';
import { UseCases } from '@/features/site/use-cases/UseCases';
import { buildMetadata } from '@/lib/seo/metadata';

export const metadata = buildMetadata({
  title: 'AI use cases for small teams',
  description:
    'How startups, consultants, sales teams and IT providers use one AI workspace: what each does with it, on which app, and what it costs to start.',
  path: '/use-cases',
});

const INDEX_ORDER = ['startups', 'consulting', 'it-providers', 'sales-teams'] as const;

const USE_CASE_VISUALS: Record<(typeof INDEX_ORDER)[number], ReactNode> = {
  startups: <TerminalAppPreview />,
  consulting: <ProjectWindow />,
  'it-providers': <AgentRunWindow />,
  'sales-teams': <ResearchWindow />,
};

const SHARED_ACROSS_PAGES = connectorsReleased()
  ? 'the same projects, connectors and routing'
  : 'the same projects and routing';

const IDS = {
  hero: 'agi-usecases-title',
  index: 'agi-usecases-index-title',
  cost: 'agi-usecases-cost-title',
} as const;

const PANELS = INDEX_ORDER.map((slug) => {
  const entry = USE_CASE_CONTENT[slug];
  if (!entry) throw new Error(`missing use case content for slug: ${slug}`);
  return {
    slug,
    crumb: entry.crumb,
    title: entry.title,
    lede: entry.lede,
    href: `/use-cases/${entry.slug}`,
    window: <Window>{USE_CASE_VISUALS[slug]}</Window>,
  };
});

export default function UseCasesPage() {
  return (
    <SitePage>
      <UseCases
        ids={IDS}
        title="How teams use one AI workspace"
        lead="Startups, consultants, sales teams and IT providers do different work with the same product. Each page starts from the job."
        actions={[
          { href: '/download', label: 'See what’s live' },
          { href: '/teams', label: 'See what teams get' },
        ]}
        index={{
          title: 'Each page opens on the surface its team works in.',
          body: `Underneath they are the same product, with ${SHARED_ACROSS_PAGES}, so what changes between them is where the work starts.`,
          label: 'Use case pages',
          panels: PANELS,
        }}
        facts={[
          { name: 'Local', body: 'Runs on hardware you already own, free.' },
          { name: 'Your key', body: 'Bills you at your provider’s published rates.' },
          { name: 'Cloud', body: 'Cloud capacity is the part that carries a price.' },
        ]}
        cost={{
          title: 'Every team can start without paying us.',
          body: 'Local models and your own key stay free on our side for as long as you use them. The pricing page is where cloud plans are written down.',
          action: { href: '/pricing', label: 'See plans' },
        }}
      />
    </SitePage>
  );
}
