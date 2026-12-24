import { connectorsReleased } from '@agiworkforce/types';
import { buildMetadata } from '@/lib/seo/metadata';
import { Header } from '@shared/components/layout/Header';
import { PageHero } from '@/features/marketing/components/pages/surfaces/Shared';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import {
  Button,
  ButtonRow,
  Prose,
  Section,
  Stack,
  Bento,
} from '@/features/marketing/components/system';
import type { ReactNode } from 'react';
import { WebWindow, TerminalWindow } from '@/features/marketing/components/DeviceMockups';
import {
  AgentRunWindow,
  ProjectWindow,
  ResearchWindow,
} from '@/features/marketing/components/FeatureScenes';
import { USE_CASE_CONTENT } from '@/features/marketing/components/pages/business/use-cases-content';

export const metadata = buildMetadata({
  title: 'AI use cases for small teams',
  description:
    'How startups, consultants, sales teams and IT providers use one AI workspace: what each does with it, on which app, and what it costs to start.',
  path: '/use-cases',
});

const INDEX_ORDER = ['startups', 'consulting', 'it-providers', 'sales-teams'] as const;

const USE_CASE_VISUALS: Record<(typeof INDEX_ORDER)[number], ReactNode> = {
  startups: <TerminalWindow />,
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

export default function UseCasesPage() {
  return (
    <div data-design="agi" className="agi-ds-page">
      <Header />
      <main id="main-content">
        <PageHero
          id={IDS.hero}
          title="How teams use one AI workspace"
          lede="Startups, consultants, sales teams and IT providers do different work with the same product. Each page starts from the job."
          ctas={[]}
          visual={<WebWindow />}
        >
          <ButtonRow>
            <Button href="/download">See what&rsquo;s live</Button>
            <Button href="/teams" variant="secondary">
              See what teams get
            </Button>
          </ButtonRow>
        </PageHero>

        <Section id="usecases-index" labelledBy={IDS.index} rule>
          <Stack gap="loose">
            <Stack gap="tight">
              <h2 className="agi-ds-h2" id={IDS.index}>
                Each page opens on the surface its team works in.
              </h2>
              <Prose>
                {`Underneath they are the same product, with ${SHARED_ACROSS_PAGES}, so what changes between them is where the work starts.`}
              </Prose>
            </Stack>
            <Bento
              label="Use case pages"
              tiles={INDEX_ORDER.map((slug) => {
                const entry = USE_CASE_CONTENT[slug];
                if (!entry) throw new Error(`missing use case content for slug: ${slug}`);
                const label = entry.eyebrow.replace('Use case · ', '');
                return {
                  title: entry.title,
                  body: entry.lede,
                  href: `/use-cases/${entry.slug}`,
                  eyebrow: label,
                  visual: USE_CASE_VISUALS[slug],
                };
              })}
            />
          </Stack>
        </Section>

        <div className="agi-lp-factline">
          <div className="agi-ds-container">
            <ul className="agi-lp-factline-list">
              <li>Local runs on hardware you already own, free</li>
              <li>BYOK bills you at your provider&rsquo;s published rates</li>
              <li>cloud capacity is the part that carries a price</li>
            </ul>
          </div>
        </div>

        <section className="agi-lp-close agi-ds-slab" aria-labelledby={IDS.cost}>
          <div className="agi-ds-container">
            <div className="agi-lp-close-inner">
              <h2 className="agi-lp-h2" id={IDS.cost}>
                Every team can start without paying us.
              </h2>
              <p className="agi-lp-lede">
                Local and BYOK stay free on our side for as long as you use them. The pricing page
                is where cloud plans are written down.
              </p>
              <ButtonRow>
                <Button href="/pricing">See plans</Button>
              </ButtonRow>
            </div>
          </div>
        </section>
      </main>
      <MarketingFooter />
    </div>
  );
}
