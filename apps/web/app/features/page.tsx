import {
  billingPlanCapabilityPlanLabels,
  connectorsAvailabilityNote,
  connectorsReleased,
  enterpriseSsoAvailabilityNote,
} from '@agiworkforce/types';
import { WEB_ENTRY_HREF } from '@/features/marketing/components/system/nav';
import { SitePage } from '@/features/site/components/SitePage';
import { Hub, type HubEntry } from '@/features/site/features/Hub';
import { BYOK_SURFACES, CLI_AVAILABILITY_NOTE, surfaceCta } from '@/lib/marketing-constants';
import { buildMetadata } from '@/lib/seo/metadata';
import { capabilityNote, capabilityService } from '@/lib/served-capabilities';

const VIDEO_OFFERED = capabilityService('video') !== 'none';
const IMAGE_NOTE = noteAfter('image');
const VIDEO_NOTE = noteAfter('video');

function noteAfter(capability: 'image' | 'video'): string {
  const note = capabilityNote(capability);
  return note ? ` ${note}` : '';
}

const CONNECTORS_RELEASED = connectorsReleased();
const CONNECTORS_NOTE = CONNECTORS_RELEASED ? '' : ` ${connectorsAvailabilityNote()}`;

export const metadata = buildMetadata({
  title: 'AI workspace features',
  description: `Chat, deep research, projects, memory, artifacts, images, ${VIDEO_OFFERED ? 'video, ' : ''}voice, tasks and tools in one AI workspace. What each one does and which plans include it.`,
  path: '/features',
});

const CLI_CTA = surfaceCta('cli');
const CLI_NOTE = CLI_AVAILABILITY_NOTE ? ` ${CLI_AVAILABILITY_NOTE}` : '';
const RESEARCH_PLANS = billingPlanCapabilityPlanLabels('deep_research');
const IMAGE_PLANS = billingPlanCapabilityPlanLabels('image_generation');
const VIDEO_PLANS = billingPlanCapabilityPlanLabels('video_generation');

const IDS = {
  hero: 'agi-features-hero-title',
  loop: 'agi-features-loop-title',
  media: 'agi-features-media-title',
  extend: 'agi-features-extend-title',
  close: 'agi-features-close-title',
} as const;

const FEATURES: readonly HubEntry[] = [
  {
    id: 'feature-ai-chat',
    name: 'AI chat',
    body: 'One composer, the models on your plan, and a reply that shows its work. Auto picks the model per message, or you pin one.',
    href: '/features/ai-chat',
  },
  {
    id: 'feature-artifacts',
    name: 'Artifacts',
    body: 'Documents, code and diagrams open in a versioned panel beside the chat. Any version can be restored, copied or downloaded.',
    href: '/features/artifacts',
  },
  {
    id: 'feature-projects',
    name: 'Projects',
    body: 'Saved instructions, with passages from knowledge files and earlier project chats selected for the question.',
    href: '/features/projects',
  },
  {
    id: 'feature-memory',
    name: 'Memory',
    body: 'Every fact AGI keeps is a sentence you can read, rewrite or delete. A temporary chat never writes to the list.',
    href: '/features/memory',
  },
  {
    id: 'feature-deep-research',
    name: 'Deep research',
    body: `A plan you approve, then a report with numbered sources. Included on ${RESEARCH_PLANS} plans; web search is on every plan.`,
    href: '/features/deep-research',
  },
  {
    id: 'feature-agents',
    name: 'Agents',
    body: `Delegated work that stops to ask: allow once, always, or deny per tool. Agent files, subagents, hooks and the OS sandbox belong to the agi CLI.${CLI_NOTE} In the browser, the chat itself runs multi-step tasks.`,
    href: '/features/agents',
  },
];

const MEDIA: readonly HubEntry[] = [
  {
    id: 'images',
    name: 'Image generation',
    body: `Describe a picture in chat, choose its shape and style, then revise the result. Included on ${IMAGE_PLANS} plans.${IMAGE_NOTE}`,
    href: '/features/images',
  },
  {
    id: 'video',
    name: 'Video generation',
    body: `Describe a short video, follow its progress while it renders, then play or download it. Included on ${VIDEO_PLANS} plans.${VIDEO_NOTE}`,
    href: '/features/video',
  },
  {
    id: 'voice',
    name: 'Voice',
    body: 'Hold a spoken conversation that is added to the chat, or dictate a message.',
    href: '/features/voice',
  },
];

const EXTEND: readonly HubEntry[] = [
  {
    id: 'tools',
    name: CONNECTORS_RELEASED ? 'Tools and connectors' : 'Tools',
    body: `MCP servers and OAuth apps, added one at a time. By default reads run on their own; sends, changes in connected apps, payments and unknown tools ask first.${CONNECTORS_NOTE}`,
    href: '/features/tools',
  },
  {
    id: 'plugins',
    name: 'Plugins',
    body: 'Commands, agents, skills, hooks, and MCP wiring bundled into one install, gated behind a SHA-256 you pin yourself.',
    href: '/plugins',
  },
  {
    id: 'skills',
    name: 'Skills',
    body: 'A directory of reusable instruction sets to start a workspace from.',
    href: '/skills',
  },
  {
    id: 'integrations',
    name: 'Integrations',
    body: `MCP plugins, the native messaging bridge, and your own provider keys in the CLI. ${BYOK_SURFACES.availability}`,
    href: '/integrations',
  },
];

const EXAMPLE_SKILLS = ['code-review', 'copy-editing', 'data-analysis', 'interview-prep'] as const;

export default function FeaturesPage() {
  return (
    <SitePage>
      <Hub
        ids={IDS}
        title={['Everything', 'the workspace does']}
        lead="Chat is the center. Research, projects, memory, files, images, voice and multi-step tasks all open from the same composer."
        actions={[
          { href: WEB_ENTRY_HREF, label: 'Try chat' },
          { href: CLI_CTA.href, label: CLI_CTA.label },
        ]}
        start={{
          label: 'What to start with',
          field: 'Your first message',
          starters: [
            {
              id: 'chat',
              label: 'Ask',
              prompt: 'Compare the EU AI Act duties for providers versus deployers.',
            },
            {
              id: 'research',
              label: 'Research',
              prompt: 'What is the official guidance on staff password length? Cite the sources.',
            },
            {
              id: 'page',
              label: 'Make a page',
              prompt: 'Make a launch checklist page I can share with the team.',
            },
            {
              id: 'image',
              label: 'Make an image',
              prompt: '/image A paper boat on a calm lake, flat digital illustration, clean shapes',
            },
            {
              id: 'task',
              label: 'Run a task',
              prompt: 'Compare three planning tools for a small team in a one-page report.',
            },
          ],
        }}
        loop={{
          title: 'Chat, and the things a chat opens into.',
          body: 'These features open from the same composer on a cloud account. For local models or your own key, use the CLI.',
          entries: FEATURES,
        }}
        media={{ title: 'Create and speak from the same composer.', entries: MEDIA }}
        extend={{
          title: 'Bring your own tools in.',
          entries: EXTEND,
          skills: EXAMPLE_SKILLS,
        }}
        close={{
          title: 'Pick where the request runs, then use all of this.',
          label: 'Ways to start',
          ways: [
            {
              title: 'Start on your own',
              body: 'Chat is free to try in the browser, within the Free plan’s usage limits. Local models and your own key need no account at all.',
              points: [
                'Every admitted model behind one selector',
                'Projects, memory, artifacts and web search from the first day',
                'In the web app, each reply names the model that answered it, except in Research',
              ],
              action: { href: WEB_ENTRY_HREF, label: 'Try chat' },
            },
            {
              title: 'Bring your team',
              body: 'Seats, roles and a console that decides where work is allowed to run.',
              points: [
                `Directory provisioning on the enterprise contract. ${enterpriseSsoAvailabilityNote()}`,
                'Audit export you can read line by line',
                'Local models and your own keys keep data on your hardware or your contract',
              ],
              action: { href: '/contact-sales', label: 'Contact sales' },
            },
          ],
        }}
      />
    </SitePage>
  );
}
