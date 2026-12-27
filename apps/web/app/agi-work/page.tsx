import Link from 'next/link';
import { billingPlanCapabilityPlanLabels, PRODUCT_NAMES } from '@agiworkforce/types';
import { buildMetadata } from '@/lib/seo/metadata';
import { WEB_ENTRY_HREF } from '@/features/marketing/components/system/nav';
import { SitePage } from '@/features/site/components/SitePage';
import { AgiWork } from '@/features/site/features/AgiWork';
import { SURFACE_STATUS } from '@/lib/marketing-constants';
import { EndedSessionSignIn } from '@shared/components/EndedSessionSignIn';

export const metadata = buildMetadata({
  title: 'AI agent for multi-step tasks',
  description:
    'Give an AI chat a goal and it plans the steps, uses tools and asks before sensitive ones, then hands back files and a record. How tasks run, pause and finish.',
  path: '/agi-work',
});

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
    body: 'Write the goal in the ordinary chat box. If the message needs several steps, the chat can run it as a task by itself. To ask for one directly, say so: “Run this as a task.”',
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
    <SitePage>
      <EndedSessionSignIn />
      <AgiWork
        ids={IDS}
        title="Give a chat a goal and let it do the steps"
        lead="Ask for something that takes several steps and the same chat plans it, uses tools, and then asks before destructive or unknown actions. There is no separate mode to switch to."
        slate={`${PRODUCT_NAMES.chat} on the web. ${SURFACE_STATUS.web}. The task is an example.`}
        goal={{
          label: 'Your goal',
          value: 'Compare three planning tools for a small team in a one-page report.',
        }}
        actions={[
          { href: WEB_ENTRY_HREF, label: 'Try chat' },
          { href: '/pricing', label: 'See which plans include it' },
        ]}
        how={{ title: 'How a task runs', steps: STEPS }}
        asks={{
          title: 'What it does alone and what it asks first',
          alone: {
            title: 'Runs without a prompt',
            items: ['Reading', 'Searching', 'Changes inside your own workspace'],
          },
          first: {
            title: 'Stops the task',
            items: [
              'Sending something',
              'Changing data in a connected app',
              'Using an unknown tool',
              'Spending money',
              'Deleting for good',
            ],
          },
          after: 'Until you approve, refuse or add guidance.',
          more: (
            <>
              You can make it ask more often. The{' '}
              <Link href="/features/tools" className="s-link">
                tool permissions page
              </Link>{' '}
              shows each setting, and a workspace admin can turn tasks off for a team.
            </>
          ),
        }}
        states={{
          title: 'What each status means',
          list: 'Task statuses',
          rows: [
            { id: 'queued', label: 'Queued', value: 'Waiting to start. You can already stop it.' },
            { id: 'planning', label: 'Planning', value: 'Writing the steps. No tool has run yet.' },
            {
              id: 'running',
              label: 'Running',
              value:
                'Working through the steps. The first step is marked in progress as the run starts, and the rest settle when it ends.',
            },
            {
              id: 'waiting',
              label: 'Waiting for you',
              value: 'It needs your approval for a tool, or an answer to a question.',
            },
            {
              id: 'paused',
              label: 'Paused',
              value: 'You pressed Pause. The work so far is kept and Resume carries on.',
            },
            {
              id: 'ready',
              label: 'Ready for review',
              value: 'Finished, with any files attached for you to check.',
            },
            {
              id: 'partial',
              label: 'Partially completed',
              value: 'It used every step it was allowed. What it made is kept.',
            },
            {
              id: 'failed',
              label: 'Failed or timed out',
              value: 'It stopped early. The activity list shows which step it reached.',
            },
            { id: 'cancelled', label: 'Cancelled', value: 'You pressed Stop.' },
          ],
        }}
        close={{
          title: 'Plans and limits',
          body: (
            <>
              Tasks are included in {TASK_PLANS}. On other plans the message is answered as an
              ordinary chat, and the reply says so. Tasks run in the cloud and can fail or stall, so
              check important results. For coding in a repository, use{' '}
              <Link href="/agi-code" className="s-link">
                the coding agent
              </Link>
              ; for a report built from the web, use{' '}
              <Link href="/features/deep-research" className="s-link">
                deep research
              </Link>
              .
            </>
          ),
        }}
      />
    </SitePage>
  );
}
