import { buildMetadata } from '@/lib/seo/metadata';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { PRODUCT_NAMES, billingPlanCapabilityPlanLabels } from '@agiworkforce/types';
import { SitePage } from '@/features/site/components/SitePage';
import {
  WebElsewhere,
  WebHero,
  WebParts,
  WebReply,
  WebResearch,
} from '@/features/site/apps/web/WebSections';
import type { BrowserTab } from '@/features/site/apps/web/BrowserTabs';
import {
  AgentRunWindow,
  MemoryWindow,
  ProjectWindow,
  ResearchWindow,
} from '@/features/marketing/components/FeatureScenes';
import { WebAppPreview } from '@/features/marketing/components/app-preview/AppPreviews';
import {
  ArtifactScenePreview,
  ResearchAskPreview,
  ResearchPlanStepPreview,
  ResearchReportPreview,
  WebProofPreview,
} from '@/features/marketing/components/app-preview/ScenePreviews';
import { CLI_AVAILABILITY_NOTE, SURFACE_STATUS, surfaceCta } from '@/lib/marketing-constants';
import { MANAGED_CLOUD_STATUS } from '@/lib/legal-constants';
import { WEB_ENTRY_HREF } from '@/features/marketing/components/system/nav';
import { SUBSCRIPTION_GUIDE } from '@/lib/blog-posts';

export const metadata = buildMetadata({
  title: `${PRODUCT_NAMES.chat}: multi-model AI chat in your browser`,
  description:
    'Chat with models from OpenAI, Anthropic, Google and more in one browser tab, with projects, memory, files, research and artifacts. Free to start.',
  path: '/web',
});

const DESKTOP_CTA = surfaceCta('desktop');
const RESEARCH_PLANS = billingPlanCapabilityPlanLabels('deep_research');
const FINAL_CTA_BODY = [
  `Free to try in the browser. ${PRODUCT_NAMES.chat} uses cloud (${MANAGED_CLOUD_STATUS}).`,
  `${PRODUCT_NAMES.desktop} adds approved folders, computer use and scheduled work on the same cloud account; local models and your own key run in the ${PRODUCT_NAMES.cli}.`,
  CLI_AVAILABILITY_NOTE,
]
  .filter(Boolean)
  .join(' ');

const PROOF_NOTES = [
  'What a reply makes opens as an artifact, in a panel beside the chat with its version history.',
  'Each reply names the model that answered it in its actions menu, except in Research.',
  'Leave the model on Auto, or pick one. On Auto a chat keeps the model it started on, and when Auto moves it to another, that reply shows a receipt line.',
] as const;

const RESEARCH_STEPS: ReadonlyArray<{ title: string; body: string; visual: ReactNode }> = [
  {
    title: 'Ask',
    body: 'Ask in plain words with Deep Research on. Choose Auto or a model with research support.',
    visual: <ResearchAskPreview />,
  },
  {
    title: 'Approve',
    body: 'Review the plan. Edit, add or remove a step, then choose Start research. Only the searches on the plan you approved run.',
    visual: <ResearchPlanStepPreview />,
  },
  {
    title: 'Read',
    body: 'The model is asked to cite each factual claim with a numbered source. Open Sources to check them.',
    visual: <ResearchReportPreview />,
  },
];

const WINDOWS: readonly BrowserTab[] = [
  { id: 'chat', label: 'Chat', address: 'agiworkforce.com/chat', window: <WebAppPreview /> },
  {
    id: 'artifacts',
    label: 'Artifacts',
    address: 'agiworkforce.com/chat',
    window: <ArtifactScenePreview example="checklist" />,
  },
  {
    id: 'projects',
    label: 'Projects',
    address: 'agiworkforce.com/chat/projects',
    window: <ProjectWindow />,
  },
  {
    id: 'research',
    label: 'Deep research',
    address: 'agiworkforce.com/chat',
    window: <ResearchWindow />,
  },
  {
    id: 'agents',
    label: 'Agents',
    address: 'agiworkforce.com/chat',
    window: <AgentRunWindow />,
  },
  {
    id: 'memory',
    label: 'Memory',
    address: 'agiworkforce.com/chat',
    window: <MemoryWindow />,
  },
];

const PARTS = [
  {
    name: 'Artifacts',
    title: 'Substantial output leaves the message stream',
    body: 'Documents, code and diagrams in a versioned panel beside the chat.',
    href: '/features/artifacts',
  },
  {
    name: 'Projects',
    title: 'Project instructions and selected references',
    body: 'Keep instructions and reference material with a project.',
    href: '/features/projects',
  },
  {
    name: 'Deep research',
    title: 'Reports with numbered sources',
    body: 'Searches you approve, then a report with numbered citations.',
    href: '/features/deep-research',
  },
  {
    name: 'Agents',
    title: 'Delegated work that stops to ask',
    body: 'Risky steps stop for you inside a permission list you set.',
    href: '/features/agents',
  },
  {
    name: 'Memory',
    title: 'Facts you can read and delete',
    body: 'Plain sentences with their source beside each one.',
    href: '/features/memory',
  },
] as const;

const IDS = {
  hero: 'agi-web-title',
  proof: 'agi-web-proof-title',
  steps: 'agi-web-steps-title',
  inside: 'agi-web-inside-title',
} as const;

export default function WebSurfacePage() {
  return (
    <SitePage>
      <WebHero
        id={IDS.hero}
        status={`${PRODUCT_NAMES.chat} is ${SURFACE_STATUS.web.toLowerCase()}`}
        title="Multi-model AI chat in your browser"
        lead="Chat with models from OpenAI, Anthropic, Google and more in one tab. Your projects, saved facts, files and artifacts stay with you when you change model."
        start={{ href: WEB_ENTRY_HREF, label: 'Try it free' }}
        plans={{ href: '/pricing', label: 'See plans' }}
        tabsLabel={`Parts of ${PRODUCT_NAMES.chat}`}
        tabs={WINDOWS}
        newTab={{ href: WEB_ENTRY_HREF, label: `Open ${PRODUCT_NAMES.chat}` }}
      />

      <WebParts
        id={IDS.inside}
        anchor="inside"
        title="Everything a chat opens into."
        parts={PARTS}
      />

      <WebReply
        id={IDS.proof}
        title="From a request to a page you can share"
        notes={PROOF_NOTES}
        window={<WebProofPreview />}
        caption="Illustrative example"
      />

      <WebResearch
        id={IDS.steps}
        title="Ask, approve the plan, read the report"
        steps={RESEARCH_STEPS}
        note={`Illustrative example. Deep Research is included on ${RESEARCH_PLANS} plans.`}
      />

      <WebElsewhere
        title="Open it in a tab, or take it with you."
        body={FINAL_CTA_BODY}
        links={[
          { href: DESKTOP_CTA.href, label: DESKTOP_CTA.label },
          { href: '/pricing', label: 'See pricing' },
        ]}
      >
        Comparing this with your current subscriptions? Read{' '}
        <Link href={SUBSCRIPTION_GUIDE.path} className="s-link">
          {SUBSCRIPTION_GUIDE.title}
        </Link>{' '}
        for a cost calculation, a practical test and the difference between model access and
        official app subscriptions.
      </WebElsewhere>
    </SitePage>
  );
}
