import Link from 'next/link';
import { billingPlanCapabilityPlanLabels } from '@agiworkforce/types';
import { buildMetadata } from '@/lib/seo/metadata';
import { Header } from '@shared/components/layout/Header';
import { AgiWorkRunWindow } from '@/features/marketing/components/FeatureScenes';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import { PageHero } from '@/features/marketing/components/pages/surfaces/Shared';
import {
  Button,
  ButtonRow,
  Ledger,
  Prose,
  Section,
  Stack,
} from '@/features/marketing/components/system';

export const metadata = buildMetadata({
  title: 'AI agent for multi-step tasks',
  description:
    'Give an AI chat a goal and it plans the steps, uses tools and asks before sensitive ones, then hands back files and a record. How tasks run, pause and finish.',
  path: '/agi-work',
});

const TASK_ENTRY_HREF = '/login?redirectTo=%2Fagi-work';
const TASK_PLANS = billingPlanCapabilityPlanLabels('agi_work');

const IDS = {
  hero: 'agi-work-hero-title',
  how: 'agi-work-how-title',
  asks: 'agi-work-asks-title',
  states: 'agi-work-states-title',
  close: 'agi-work-close-title',
} as const;

const STEPS = [
  {
    title: 'Describe the result you want',
    body: 'Write the goal in the ordinary chat box. If the message needs several steps, the chat can run it as a task by itself. To ask for one directly, choose Run as task in the + menu.',
  },
  {
    title: 'Read the plan',
    body: 'The model is asked for three to six steps, shown before any tool runs. If it does not return a readable plan, the task continues without one instead of stopping.',
  },
  {
    title: 'Follow it, or leave it',
    body: 'A panel beside the chat shows progress, the pages it read, the files it made and the apps it used. You can pause, resume or stop it.',
  },
  {
    title: 'Take the result',
    body: 'Files are attached to the chat and kept in your Library. Past tasks stay in your task list, and you can run one again with the same goal.',
  },
] as const;

export default function AgiWorkPage() {
  return (
    <div data-design="agi" className="agi-ds-page">
      <Header />
      <main id="main-content">
        <PageHero
          id={IDS.hero}
          crumbs={[{ label: 'Features', href: '/features' }, { label: 'Multi-step tasks' }]}
          title="Give a chat a goal and let it do the steps"
          lede="Ask for something that takes several steps and the same chat plans it, uses tools, and then asks before destructive or unknown actions. There is no separate mode to switch to."
          ctas={[]}
          visual={<AgiWorkRunWindow />}
        >
          <ButtonRow>
            <Button href={TASK_ENTRY_HREF}>Start a task</Button>
            <Button href="/pricing" variant="secondary">
              See which plans include it
            </Button>
          </ButtonRow>
        </PageHero>

        <Section id="agi-work-how" labelledBy={IDS.how} rule>
          <Stack gap="loose">
            <h2 className="agi-ds-h2" id={IDS.how}>
              How a task runs
            </h2>
            <ol className="agi-ds-steps">
              {STEPS.map((step) => (
                <li key={step.title}>
                  <h3 className="agi-ds-h3">{step.title}</h3>
                  <Prose>{step.body}</Prose>
                </li>
              ))}
            </ol>
          </Stack>
        </Section>

        <Section id="agi-work-asks" labelledBy={IDS.asks} rule>
          <Stack>
            <h2 className="agi-ds-h2" id={IDS.asks}>
              What it does alone and what it asks first
            </h2>
            <Prose>
              Reading, searching and changes inside your own workspace run without a prompt. Sending
              something, changing data in a connected app, using an unknown tool, spending money or
              deleting for good stops the task until you approve, refuse or add guidance.
            </Prose>
            <Prose>
              You can make it ask more often. The{' '}
              <Link href="/features/tools" className="agi-ds-link">
                tool permissions page
              </Link>{' '}
              shows each setting, and a workspace admin can turn tasks off for a team.
            </Prose>
          </Stack>
        </Section>

        <Section id="agi-work-states" labelledBy={IDS.states} rule ground="2">
          <Stack gap="loose">
            <h2 className="agi-ds-h2" id={IDS.states}>
              What each status means
            </h2>
            <Ledger
              caption="Task statuses"
              rows={[
                { label: 'Queued', value: 'Waiting to start. You can already stop it.' },
                { label: 'Planning', value: 'Writing the steps. No tool has run yet.' },
                {
                  label: 'Running',
                  value:
                    'Working through the steps. The first step is marked in progress as the run starts, and the rest settle when it ends.',
                },
                {
                  label: 'Waiting for you',
                  value: 'It needs your approval for a tool, or an answer to a question.',
                },
                {
                  label: 'Paused',
                  value: 'You pressed Pause. The work so far is kept and Resume carries on.',
                },
                {
                  label: 'Ready for review',
                  value: 'Finished, with any files attached for you to check.',
                },
                {
                  label: 'Partially completed',
                  value: 'It used every step it was allowed. What it made is kept.',
                },
                {
                  label: 'Failed or timed out',
                  value: 'It stopped early. The activity list shows which step it reached.',
                },
                { label: 'Cancelled', value: 'You pressed Stop.' },
              ]}
            />
          </Stack>
        </Section>

        <Section id="agi-work-close" labelledBy={IDS.close} rule>
          <Stack>
            <h2 className="agi-ds-h2" id={IDS.close}>
              Plans and limits
            </h2>
            <Prose>
              Tasks are included in {TASK_PLANS}. On other plans the message is answered as an
              ordinary chat, and the reply says so. Tasks run in the cloud and can fail or stall, so
              check important results. For coding in a repository, use{' '}
              <Link href="/agi-code" className="agi-ds-link">
                the coding agent
              </Link>
              ; for a report built from the web, use{' '}
              <Link href="/features/deep-research" className="agi-ds-link">
                deep research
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
