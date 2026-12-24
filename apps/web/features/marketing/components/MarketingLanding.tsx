import Link from 'next/link';
import {
  BILLING_PLAN_PRICING,
  COMPANY_SITE_NAME,
  MIN_PURCHASABLE_SEATS,
  PRODUCT_NAMES,
  connectorsAvailabilityNote,
  connectorsReleased,
} from '@agiworkforce/types';
import { Header } from '@shared/components/layout/Header';
import './legacy-landing.css';
import './motion/motion.css';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import { HeroAppWindow } from '@/features/marketing/components/HeroAppWindow';
import {
  MobileMockup,
  VSCodeMockup,
  ChromeMockup,
} from '@/features/marketing/components/SurfaceMockups';
import { RouteFlow } from '@/features/marketing/components/RouteFlow';
import { DesktopWindow, TerminalWindow } from '@/features/marketing/components/DeviceMockups';
import { DiffWindow } from '@/features/marketing/components/ShowcaseScenes';
import { Band, Columns, LinkRows, TitledSection } from '@/features/marketing/components/system';
import { ModelBench, type BenchGroup } from '@/features/marketing/components/home/ModelBench';
import { SurfaceTabs } from '@/features/marketing/components/home/SurfaceTabs';
import {
  HomeHero,
  HomePlans,
  HomeQuestions,
  HomeStart,
  type HomePlan,
  type HomeQuestion,
} from '@/features/marketing/components/home/HomeSections';
import '@/features/marketing/components/home/home.css';
import { RELEASES, releasePath } from '@/lib/changelog-entries';
import { PAID_UPGRADE_ACCESS_NOTE } from '@/lib/billing/paid-upgrade-copy';
import { LEGAL_ENTITY } from '@/lib/legal-constants';
import { publicModelGroups } from '@/lib/models/public-models';
import { WEB_ENTRY_HREF } from '@/features/marketing/components/system/nav';
import {
  BYOK_SURFACES,
  CLI_AVAILABILITY_NOTE,
  CLI_LOCAL_RUNTIMES,
  NOTIFY_CTA,
  SURFACE_STATUS,
  surfaceAvailabilitySummary,
} from '@/lib/marketing-constants';

const CONNECTORS_NOTE = connectorsReleased() ? '' : ` ${connectorsAvailabilityNote()}`;
const LATEST_ENTRY_COUNT = 3;
const LATEST_ENTRIES = RELEASES.slice(0, LATEST_ENTRY_COUNT).map((release) => ({
  meta: release.date,
  title: release.headline,
  body: release.body[0] ?? '',
  href: releasePath(release),
}));

const LIST = new Intl.ListFormat('en', { type: 'conjunction' });
const BENCH_GROUPS: readonly BenchGroup[] = publicModelGroups()
  .filter((group) => group.models.length > 0)
  .map((group) => ({
    id: group.id,
    label: group.label.replace(' models', ''),
    models: group.models.map((model) => ({
      id: model.id,
      name: model.name,
      developer: model.developer,
      contextWindow: model.contextWindow,
      inputCost: model.price.inputCost,
      outputCost: model.price.outputCost,
      reads: LIST.format(model.inputs).toLowerCase().replace('pdf', 'PDF'),
      plans: group.plans,
    })),
  }));
const BENCH_START =
  BENCH_GROUPS.find((group) => group.id === 'balanced')?.models[0]?.id ??
  BENCH_GROUPS[0]?.models[0]?.id ??
  '';

const { free, basic, premium, max, ultra, team, team_premium: teamPremium } = BILLING_PLAN_PRICING;

const PLANS: readonly HomePlan[] = [
  {
    name: free.label,
    price: `$${free.monthlyPriceUsd}`,
    summary: 'Everyday models, projects, memory, web search and file uploads. No card needed.',
  },
  {
    name: basic.label,
    price: `$${basic.monthlyPriceUsd} a month`,
    summary: `More use than ${free.label}, more models, deep research and image generation.`,
  },
  {
    name: premium.label,
    price: `$${premium.monthlyPriceUsd} a month`,
    summary: `Stronger models, multi-step tasks, API access and more use than ${basic.label}.`,
  },
  {
    name: max.label,
    price: `$${max.monthlyPriceUsd} a month`,
    summary: `Flagship models and more use than ${premium.label}.`,
  },
  {
    name: ultra.label,
    price: `$${ultra.monthlyPriceUsd} a month`,
    summary: 'The highest limits, no session limit, and video generation.',
  },
];

const QUESTIONS: readonly HomeQuestion[] = [
  {
    question: `What is ${COMPANY_SITE_NAME}?`,
    answer: (
      <>
        {COMPANY_SITE_NAME} is an AI workspace made by {LEGAL_ENTITY}. You chat, research, write and
        code in one place, and choose which company&rsquo;s model does the work. It is an app that
        runs other developers&rsquo; models, not a model of its own. More on the{' '}
        <Link href="/about">about page</Link>.
      </>
    ),
  },
  {
    question: 'Which AI models does it include?',
    answer: (
      <>
        Models from OpenAI, Anthropic, Google, xAI and several open-weight developers. What you can
        pick depends on your plan. The <Link href="/ai-models">AI models page</Link> lists every one
        with its context window and API price.
      </>
    ),
  },
  {
    question: 'Is it free?',
    answer: (
      <>
        Yes, there is a {free.label} plan with everyday models and a usage allowance, and no card.
        Running a local model or your own API key in the command line is also free on our side. See{' '}
        <Link href="/pricing">pricing</Link> for the limits.
      </>
    ),
  },
  {
    question: 'Can I use my own API key?',
    answer: (
      <>
        Yes, on {BYOK_SURFACES.label}. The provider bills you directly. {BYOK_SURFACES.exclusion}{' '}
        <Link href="/byok">How to use your own key</Link>.
      </>
    ),
  },
  {
    question: 'Can it run models on my own computer?',
    answer: (
      <>
        Yes, in the command line, through {CLI_LOCAL_RUNTIMES.label}. Once a model is downloaded it
        works offline. The web app is cloud only. <Link href="/local">How local models work</Link>.
      </>
    ),
  },
  {
    question: 'How is it different from ChatGPT or Claude?',
    answer: (
      <>
        Those apps run their maker&rsquo;s models. This one runs models from several makers with one
        history and one bill. They have phone apps today and we do not.{' '}
        <Link href="/compare">Compare them side by side</Link>.
      </>
    ),
  },
];

export function MarketingLanding() {
  return (
    <div data-design="agi" data-public-palette="flagship">
      <Header />
      <main id="main-content" tabIndex={-1}>
        <HomeHero
          title="One AI workspace for GPT, Claude, Gemini and more"
          lede={`${COMPANY_SITE_NAME} is where you chat, research, write and code with models from OpenAI, Anthropic, Google and others. Pick the model for each chat, or let Auto pick, and keep every project in one place.`}
          note={`Free to start in your browser. ${surfaceAvailabilitySummary()}`}
          actions={[
            { href: WEB_ENTRY_HREF, label: 'Try it free' },
            { href: '/pricing', label: 'See plans' },
          ]}
        >
          <ModelBench groups={BENCH_GROUPS} initialId={BENCH_START} />
        </HomeHero>

        <TitledSection id="agi-home-uses-title" title="What you can do with it">
          <LinkRows
            rows={[
              {
                title: 'Chat with the model you choose',
                body: 'Ask, attach files and search the web. Switch models inside the same chat.',
                href: '/features/ai-chat',
              },
              {
                title: 'Research with sources',
                body: 'Approve a plan, then read a report with citations you can open and check.',
                href: '/features/deep-research',
              },
              {
                title: 'Keep work in projects',
                body: 'Chats, files and instructions for one piece of work stay together.',
                href: '/features/projects',
              },
              {
                title: 'Make documents, code and pages',
                body: 'Artifacts open beside the chat, with versions, downloads and share links.',
                href: '/features/artifacts',
              },
              {
                title: 'Hand over a multi-step task',
                body: 'Give the chat a goal. It plans, uses tools and asks before sensitive steps.',
                href: '/agi-work',
              },
              {
                title: 'Let it remember what matters',
                body: 'Saved facts you can read, edit and delete.',
                href: '/features/memory',
              },
            ]}
          />
        </TitledSection>

        <RouteFlow
          title="Pick a model yourself or let Auto pick one for each request"
          lede="Ask for a model by name and that model answers. Leave it on Auto and the router reads each request, picks a model suited to the task and your plan while weighing cost, and shows its name with the answer."
          more={{ href: '/ai-models', label: 'See every model, its limits and its price' }}
        />

        <TitledSection
          id="agi-home-apps-title"
          title="One account in the browser, the terminal and your editor"
          lede="Start on the web. Add the command line, VS Code or Chrome when you need them. Desktop and phone apps are on the way."
        >
          <SurfaceTabs
            label="Apps"
            items={[
              {
                id: 'web',
                name: PRODUCT_NAMES.chat,
                tagline: 'Chat in the browser, with nothing to install.',
                body: 'Ask a question, attach files, search the web and keep the work in projects. Start here: it is free and needs only an account.',
                capabilities: [
                  'Chat with projects & memory',
                  'Artifact sidecar',
                  'Web search',
                  'Shared conversations',
                  'Account & cloud',
                ],
                platforms: 'Any modern browser',
                status: SURFACE_STATUS.web,
                href: '/web',
                visual: <HeroAppWindow />,
              },
              {
                id: 'cli',
                name: PRODUCT_NAMES.cli,
                tagline: 'A coding agent for your terminal.',
                body: 'It reads and edits a repository, runs commands in a sandbox, reviews code and resumes earlier sessions. Use your own API key, or a model on your computer.',
                capabilities: [
                  'Sessions, resume & fork',
                  'Sandboxed execution',
                  'Hooks, skills & MCP',
                  'Privacy modes',
                  'Offline with local models',
                ],
                platforms: 'macOS · Linux · Windows',
                status: SURFACE_STATUS.cli,
                href: '/cli',
                visual: <TerminalWindow />,
              },
              {
                id: 'vscode',
                name: `${PRODUCT_NAMES.code} for VS Code`,
                tagline: 'The same coding agent inside your editor.',
                body: 'Chat with @agi in the editor, with workspace context, diff review and slash commands. Handoffs are explicit.',
                capabilities: [
                  '@agi chat participant',
                  'Workspace-scoped context',
                  'Diff review',
                  '/explain · /fix · /tests · /docs',
                  'Explicit handoffs',
                ],
                platforms: 'VS Code',
                status: SURFACE_STATUS.vscode,
                href: '/vscode-extension',
                visual: <VSCodeMockup />,
              },
              {
                id: 'chrome',
                name: PRODUCT_NAMES.extension,
                tagline: 'Ask about the page you are on.',
                body: 'A side panel that reads the page when you ask. Answers come back from Cloud. Pairing Desktop adds a local road for selections and captures, not a second place an answer comes from.',
                capabilities: [
                  'Side panel on any page',
                  'Page context on request',
                  'Chat answered by Cloud',
                  'Paired Desktop handoff',
                  'Scoped permissions',
                  'Workflow recording',
                ],
                platforms: 'Chrome (MV3)',
                status: SURFACE_STATUS.chrome,
                href: '/chrome-extension',
                visual: <ChromeMockup />,
              },
              {
                id: 'desktop',
                name: PRODUCT_NAMES.desktop,
                tagline: 'Your account on your Mac.',
                body: `${PRODUCT_NAMES.desktop} for macOS. Your cloud account in a window that stays open, plus approved folders and computer use that asks each session and before each app. The current app accepts no provider keys or local models.`,
                capabilities: [
                  'Cloud chat with visible model labels',
                  'Approved folders and programs',
                  'Computer use on macOS, asked per session and per app',
                  'Pairs with the Chrome extension',
                  'Quick Ask, screenshot and dictation shortcuts',
                ],
                platforms: 'macOS, Apple silicon and Intel',
                status: SURFACE_STATUS.desktop,
                href: '/desktop',
                visual: <DesktopWindow />,
              },
              {
                id: 'mobile',
                name: PRODUCT_NAMES.mobile,
                tagline: 'Local chats stay on the phone.',
                body: 'Local Mode is the planned default, so local chats and memory stay on the phone. Cloud is an explicit choice after sign-in.',
                capabilities: [
                  'On-device Local chat',
                  'Local data stays local',
                  'Projects & recents drawer',
                  'Cloud · account required',
                ],
                platforms: 'iPhone · Android',
                status: SURFACE_STATUS.mobile,
                href: '/mobile',
                visual: <MobileMockup />,
              },
            ]}
          />
        </TitledSection>

        <TitledSection
          id="agi-home-boundaries-title"
          title="Choose where your work runs"
          lede="Every session runs in one of three ways, and it says which. Local work stays on your computer until you choose to move it."
        >
          <Columns
            columns={[
              {
                label: 'Cloud',
                title: 'Hosted, nothing to set up',
                body: 'Sign in and start. The models run on our service and count toward your plan.',
                points: [
                  'On the web and in Chrome',
                  `Included in the ${free.label} plan`,
                  'Usage shown as a percentage with its reset time',
                ],
                action: (
                  <Link href="/get-started" className="agi-ds-link">
                    Get started
                  </Link>
                ),
              },
              {
                label: 'Your own key',
                title: 'You pay the provider directly',
                body: `Bring an API key to the CLI. ${BYOK_SURFACES.availability}`,
                points: [
                  'Keys saved on your own machine',
                  'Requests go straight to your provider',
                  'Every session names the provider it uses',
                ],
                action: (
                  <Link href="/byok" className="agi-ds-link">
                    Use your own key
                  </Link>
                ),
              },
              {
                label: 'Local',
                title: 'On your own computer',
                body: 'Models run on your hardware, offline and at no cost to us or you.',
                points: [
                  `${CLI_LOCAL_RUNTIMES.label} in the CLI`,
                  'Local chats, files and sessions never silently leave your device',
                  'No account required',
                ],
                action: (
                  <Link href="/local" className="agi-ds-link">
                    Run a local model
                  </Link>
                ),
              },
            ]}
          />
        </TitledSection>

        <Band
          id="agi-home-code-title"
          title={`${PRODUCT_NAMES.code} runs in the terminal and in VS Code`}
          body="A coding agent that reads your repository, edits files, runs tests in a sandbox and shows the diff before anything lands. Sessions resume and fork, and the CLI can run offline on local models."
          actions={
            <>
              <Link href="/agi-code" className="agi-fl-cta agi-fl-cta--secondary">
                See {PRODUCT_NAMES.code}
              </Link>
              <Link href="/cli" className="agi-fl-cta agi-fl-cta--ghost">
                See the CLI
              </Link>
            </>
          }
          visual={<TerminalWindow view="changes" />}
        />

        <Band
          id="agi-home-approvals-title"
          title="You decide what it may do without asking"
          body="Choose whether file edits and shell commands need your approval. In the CLI, modes that accept edits or run automatically can skip individual prompts, and Shift+Tab changes the mode."
          actions={
            <>
              <Link href="/features/tools" className="agi-fl-cta agi-fl-cta--secondary">
                See tool permissions
              </Link>
              <Link href="/security" className="agi-fl-cta agi-fl-cta--ghost">
                Read the security model
              </Link>
            </>
          }
          flip
          visual={<DiffWindow />}
        />

        <TitledSection id="agi-home-connect-title" title="Connect apps, servers and scripts">
          <LinkRows
            rows={[
              {
                title: 'Integrations',
                body: `MCP servers and OAuth apps, behind explicit permissions.${CONNECTORS_NOTE}`,
                href: '/integrations',
              },
              {
                title: 'MCP server directory',
                body: 'Search remote MCP servers and see who publishes them and which tools they add.',
                href: '/connectors/mcp-directory',
              },
              {
                title: 'API',
                body: 'OpenAI-compatible endpoints for your own apps and scripts.',
                href: '/api-docs',
              },
            ]}
          />
        </TitledSection>

        <TitledSection
          id="agi-home-plans-title"
          title="Plans"
          lede={`Start free. Paid plans add stronger models and more features. Teams pay per seat: $${team.monthlyPriceUsd} for a Standard seat and $${teamPremium.monthlyPriceUsd} for a Premium seat a month, from ${MIN_PURCHASABLE_SEATS} seats.`}
        >
          <HomePlans
            plans={PLANS}
            note={PAID_UPGRADE_ACCESS_NOTE}
            actions={[
              { href: '/pricing', label: 'Compare every plan' },
              { href: '/teams', label: 'See what teams get' },
              { href: '/ai-models/cost-calculator', label: 'Work out API costs' },
            ]}
          />
        </TitledSection>

        <TitledSection id="agi-home-questions-title" title="Questions people ask first">
          <HomeQuestions questions={QUESTIONS} more={{ href: '/faq', label: 'More questions' }} />
        </TitledSection>

        <TitledSection
          id="agi-home-releases-title"
          title="Latest releases"
          lede={
            <Link href="/release-notes" className="agi-ds-link">
              All release notes
            </Link>
          }
        >
          <LinkRows rows={LATEST_ENTRIES} />
        </TitledSection>

        <HomeStart
          title="Start where you work"
          routes={[
            {
              title: 'On your own',
              body: `Open the web chat and send a message. The command line is there when you want your own key or a local model. ${CLI_AVAILABILITY_NOTE}`,
              points: [
                'Free plan with everyday models',
                'Projects, memory, artifacts and web search from the first day',
                'Auto chooses a model until you choose one',
              ],
              action: (
                <Link href={WEB_ENTRY_HREF} className="agi-fl-cta agi-fl-cta--primary">
                  Try it free
                </Link>
              ),
            },
            {
              title: 'With your organization',
              body: 'Seats, roles and a console that decides which models, apps and data settings your team may use.',
              points: [
                'Owner and admin roles with member management',
                'Directory provisioning (SCIM), contract scoped',
                'Audit export and retention windows',
              ],
              action: (
                <Link href="/contact-sales" className="agi-fl-cta agi-fl-cta--secondary">
                  Contact sales
                </Link>
              ),
            },
            {
              title: 'On your phone or Mac',
              body: 'Not released yet. Leave your email and we will tell you when you can install them.',
              points: [
                `${PRODUCT_NAMES.desktop}: ${SURFACE_STATUS.desktop.toLowerCase()}`,
                `${PRODUCT_NAMES.mobile}: ${SURFACE_STATUS.mobile.toLowerCase()}`,
              ],
              action: (
                <Link href={NOTIFY_CTA.href} className="agi-fl-cta agi-fl-cta--secondary">
                  {NOTIFY_CTA.label}
                </Link>
              ),
            },
          ]}
        />
      </main>
      <MarketingFooter />
    </div>
  );
}
