import { buildMetadata } from '@/lib/seo/metadata';
import { billingPlanCapabilityPlanLabels } from '@agiworkforce/types';
import { Header } from '@shared/components/layout/Header';
import { PageHero } from '@/features/marketing/components/pages/surfaces/Shared';
import { WebWindow } from '@/features/marketing/components/DeviceMockups';
import { ResearchWindow } from '@/features/marketing/components/FeatureScenes';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import {
  Button,
  ButtonRow,
  Ledger,
  Prose,
  Section,
  Stack,
  webEntryHref,
} from '@/features/marketing/components/system';
import { PAID_UPGRADE_ACCESS_NOTE } from '@/lib/billing/paid-upgrade-copy';

const RESEARCH_PLANS = billingPlanCapabilityPlanLabels('deep_research');

export const metadata = buildMetadata({
  title: 'AI deep research with cited sources',
  description:
    'Approve a research plan, let it read the web, then check the cited report. How deep research works, what you control and which plans include it.',
  path: '/features/deep-research',
});

const IDS = {
  hero: 'agi-features-research-title',
  plan: 'agi-features-research-plan-title',
  run: 'agi-features-research-run-title',
  bounds: 'agi-features-research-bounds-title',
  close: 'agi-features-research-close-title',
} as const;

const RUN_BOUNDS = [
  'Gathering rounds and searches have configured limits.',
  'A gathering time budget limits further searching.',
  'Page reads have limits on count and extracted text.',
  'Reports can be incomplete when gathering ends early.',
] as const;

export default function DeepResearchPage() {
  return (
    <div data-design="agi" className="agi-ds-page">
      <Header />
      <main id="main-content">
        <PageHero
          id={IDS.hero}
          crumbs={[{ label: 'Features', href: '/features' }, { label: 'Deep research' }]}
          title="Deep research that shows its sources"
          lede="Ask a question that needs real reading. You approve the plan, it gathers from the web, and you get a report with links you can check."
          ctas={[]}
          visual={<ResearchWindow />}
        >
          <ButtonRow>
            <Button href={webEntryHref('/chat')}>Open chat</Button>
            <Button href="/pricing#pricing-compare-title" variant="secondary">
              See plans
            </Button>
          </ButtonRow>
        </PageHero>

        <section className="agi-lp-section" aria-labelledby={IDS.plan}>
          <div className="agi-ds-container">
            <div className="agi-lp-heading">
              <h2 className="agi-lp-h2" id={IDS.plan}>
                Review the plan before web gathering.
              </h2>
            </div>
            <div className="agi-lp-moments">
              <article className="agi-lp-moment">
                <div className="agi-lp-moment-copy">
                  <h3 className="agi-lp-moment-title">Review and edit before you start</h3>
                  <p className="agi-lp-moment-body">
                    Web search depends on the selected model, a supported search route and account
                    access. Web Deep Research presents an editable plan and waits for you to choose
                    Start research before gathering from the web. You can also choose sources and
                    report options.
                  </p>
                </div>
                <WebWindow />
              </article>
            </div>
          </div>
        </section>

        <Section id="inside-a-run" labelledBy={IDS.run} rule ground="2">
          <Stack gap="loose">
            <Stack gap="tight">
              <h2 className="agi-ds-h2" id={IDS.run}>
                A bounded loop that runs on the server.
              </h2>
              <Prose>
                Follow planning, approval, searching and report-writing progress in chat.
              </Prose>
            </Stack>
            <Ledger
              caption="Stages of a deep research run"
              rows={[
                {
                  label: 'Plan',
                  value:
                    'Creates an editable plan. Planning may use a model call; selected file sources may be looked up first.',
                },
                {
                  label: 'Approve',
                  value:
                    'Choose Start research to begin web gathering, or cancel. You can change the steps, sources and report options.',
                },
                {
                  label: 'Gather',
                  value:
                    'Searches allowed sources and can fetch page text within the run’s limits.',
                },
                {
                  label: 'Cite',
                  value:
                    'The model is asked to cite factual claims with numbered sources; citations help you check the report.',
                },
                {
                  label: 'Keep',
                  value:
                    'Saved reports are listed newest first. Export as Markdown, PDF or Word. In the chat report panel, turn a saved report into an artifact.',
                },
              ]}
            />
          </Stack>
        </Section>

        <div className="agi-lp-factline">
          <div className="agi-ds-container">
            <h2 className="agi-ds-h3" style={{ marginBottom: '1rem' }}>
              Configured limits bound the gathering phase.
            </h2>
            <ul className="agi-lp-factline-list">
              {RUN_BOUNDS.map((fact) => (
                <li key={fact}>{fact}</li>
              ))}
            </ul>
          </div>
        </div>

        <section className="agi-lp-close agi-ds-slab" aria-labelledby={IDS.close}>
          <div className="agi-ds-container">
            <div className="agi-lp-close-inner">
              <h2 className="agi-lp-h2" id={IDS.close}>
                Choose a plan with Deep Research.
              </h2>
              <p className="agi-lp-lede">
                Deep Research is included on {RESEARCH_PLANS} plans. Choose Auto or a model with
                research support. Availability also depends on account and workspace access.{' '}
                {PAID_UPGRADE_ACCESS_NOTE}
              </p>
              <ButtonRow>
                <Button href="/pricing#pricing-compare-title">See which plans include it</Button>
              </ButtonRow>
            </div>
          </div>
        </section>
      </main>
      <MarketingFooter />
    </div>
  );
}
