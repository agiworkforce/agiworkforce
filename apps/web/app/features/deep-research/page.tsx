import { billingPlanCapabilityPlanLabels, PRODUCT_NAMES } from '@agiworkforce/types';
import { buildMetadata } from '@/lib/seo/metadata';
import { webEntryHref } from '@/features/marketing/components/system/nav';
import { SitePage } from '@/features/site/components/SitePage';
import { DeepResearch } from '@/features/site/features/DeepResearch';
import { PAID_UPGRADE_ACCESS_NOTE } from '@/lib/billing/paid-upgrade-copy';
import { SURFACE_STATUS } from '@/lib/marketing-constants';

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
    <SitePage>
      <DeepResearch
        ids={IDS}
        crumbs={[{ label: 'Features', href: '/features' }, { label: 'Deep research' }]}
        title="Deep research that shows its sources"
        lead="Ask a question that needs real reading. You approve the plan, it gathers from the web, and you get a report with links you can check."
        slate={`${PRODUCT_NAMES.chat} on the web. ${SURFACE_STATUS.web}. The question and the plan are an example.`}
        actions={[
          { href: webEntryHref('/chat'), label: 'Open chat' },
          { href: '/pricing#pricing-compare-title', label: 'See plans' },
        ]}
        question="Your research question"
        plan={{
          title: 'Review the plan before web gathering.',
          body: 'Web search depends on the selected model, a supported search route and account access. Web Deep Research presents an editable plan and waits for you to choose Start research before gathering from the web.',
          label: 'A working example of a research plan: change the steps, then start it',
          stages: [
            {
              label: 'Plan',
              body: 'Creates an editable plan. Planning may use a model call; selected file sources may be looked up first.',
            },
            {
              label: 'Approve',
              body: 'Choose Start research to begin web gathering, or cancel. You can change the steps, sources and report options.',
            },
          ],
        }}
        run={{
          title: 'A bounded loop that runs on the server.',
          body: 'Follow planning, approval, searching and report-writing progress in chat.',
          label: 'Authored example of a finished research report with numbered citations',
          stages: [
            {
              label: 'Gather',
              body: 'Searches allowed sources and can fetch page text within the run’s limits.',
            },
            {
              label: 'Cite',
              body: 'The model is asked to cite factual claims with numbered sources; citations help you check the report.',
            },
            {
              label: 'Keep',
              body: 'Saved reports are listed newest first. Export as Markdown, PDF or Word. In the chat report panel, turn a saved report into an artifact.',
            },
          ],
          sourcesTitle: 'Sources',
          sources: ['NIST guidance on password length', 'UK NCSC advice on memorable passwords'],
        }}
        bounds={{ title: 'Configured limits bound the gathering phase.', items: RUN_BOUNDS }}
        close={{
          title: 'Choose a plan with Deep Research.',
          body: `Deep Research is included on ${RESEARCH_PLANS} plans. Choose Auto or a model with research support. Availability also depends on account and workspace access. ${PAID_UPGRADE_ACCESS_NOTE}`,
          action: { href: '/pricing#pricing-compare-title', label: 'See which plans include it' },
        }}
      />
    </SitePage>
  );
}
