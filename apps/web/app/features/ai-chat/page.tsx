import Link from 'next/link';
import {
  BILLING_PLAN_PRICING,
  connectorsAvailabilityNote,
  connectorsReleased,
  PRODUCT_NAMES,
} from '@agiworkforce/types';
import { buildMetadata } from '@/lib/seo/metadata';
import { WEB_ENTRY_HREF } from '@/features/marketing/components/system/nav';
import { SitePage } from '@/features/site/components/SitePage';
import { AiChat } from '@/features/site/features/AiChat';
import { SURFACE_STATUS } from '@/lib/marketing-constants';

export const metadata = buildMetadata({
  title: 'AI chat features: files, search and sources',
  description:
    'Attach files, dictate, search the web and switch models in one chat. What the composer takes, what a reply shows and how branches and history work.',
  path: '/features/ai-chat',
});

const CONNECTORS_NOTE = connectorsReleased() ? '' : ` ${connectorsAvailabilityNote()}`;

const IDS = {
  hero: 'agi-features-ai-chat-title',
  moment: 'agi-features-ai-chat-moment-title',
  commands: 'agi-features-ai-chat-commands-title',
  links: 'agi-features-ai-chat-links-title',
  close: 'agi-features-ai-chat-close-title',
} as const;

const AROUND_THE_CHAT = [
  {
    title: 'Artifacts',
    body: 'Long outputs leave the message stream and open in a panel with a code toggle and version history.',
    href: '/features/artifacts',
    linkLabel: 'Learn more about artifacts',
  },
  {
    title: 'Projects',
    body: "Point a thread at a project and it starts with that project's files, sources, and instructions.",
    href: '/features/projects',
    linkLabel: 'Learn more about projects',
  },
  {
    title: 'Memory',
    body: 'Settings holds what the assistant has kept about you, as a list of sentences you edit directly.',
    href: '/features/memory',
    linkLabel: 'Learn more about memory',
  },
  {
    title: 'Tools and connectors',
    body: `Connected MCP servers and OAuth apps appear in the tool timeline under per-tool permissions.${CONNECTORS_NOTE}`,
    href: '/features/tools',
    linkLabel: 'Learn more about tools and connectors',
  },
] as const;

export default function AiChatFeaturePage() {
  return (
    <SitePage>
      <AiChat
        ids={IDS}
        crumbs={[{ label: 'Features', href: '/features' }, { label: 'AI chat' }]}
        title="What you can do in a chat"
        lead="Attach files, dictate, search the web and switch models. The reply shows the tools it used, its reasoning and its sources."
        slate={`${PRODUCT_NAMES.chat} on the web. ${SURFACE_STATUS.web}. The question and answer are an example.`}
        start={{ href: WEB_ENTRY_HREF, label: `Open ${PRODUCT_NAMES.chat}` }}
        desktop={{ href: '/desktop', label: 'See Desktop' }}
        anatomy={{
          title: 'The composer takes more than text.',
          label: `Authored example of a message with two files in the ${PRODUCT_NAMES.chat} composer`,
          notes: [
            {
              part: 'attach',
              title: 'Attach',
              body: 'Drag files and images straight into the composer; each becomes a preview you can inspect or remove before sending.',
            },
            {
              part: 'search',
              title: 'Search',
              body: 'Search-capable models reach the live web on their own when an answer should not come from model memory alone. The composer states whether search is on for the model you picked.',
            },
            {
              part: 'model',
              title: 'Pick a model',
              body: `The footer names the model in use. Which models you can pick depends on your plan: the ${BILLING_PLAN_PRICING.free.label} plan includes the everyday models, and the pricing page lists what each plan adds.`,
            },
            {
              part: 'dictate',
              title: 'Dictate',
              body: 'The voice button transcribes speech into editable text.',
            },
          ],
        }}
        commands={{
          title: 'Typing a slash opens the command menu.',
          body: 'The menu lists the built-in commands, the custom commands you saved in Settings, and every skill installed on this surface.',
          label: 'Slash commands',
          field: 'Your message',
          send: 'Send in a chat',
          items: [
            { command: '/search', example: '/search latest AI news', body: 'Search the web.' },
            {
              command: '/think',
              example: '/think solve this problem step by step',
              body: 'Extended reasoning.',
            },
            {
              command: '/image',
              example: '/image a futuristic city at dusk',
              body: 'Generate an image. Listed when an image model is available to you.',
            },
            {
              command: '/code',
              example: '/code chart the first 20 prime numbers',
              body: 'Run code in a sandbox. Listed when the selected model supports code execution.',
            },
          ],
        }}
        around={{
          title: 'The chat opens into the rest of the workspace.',
          items: AROUND_THE_CHAT,
        }}
        close={
          <>
            Chat runs in the browser with the command menu, the model footer, and the artifacts
            panel. Desktop carries the same chat in a macOS app, and{' '}
            <Link href="/desktop" className="s-link">
              Desktop
            </Link>{' '}
            is {SURFACE_STATUS.desktop.toLowerCase()}.
          </>
        }
      />
    </SitePage>
  );
}
