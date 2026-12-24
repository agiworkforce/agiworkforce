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
import { EditorWindow, TerminalWindow } from '@/features/marketing/components/DeviceMockups';
import { DiffWindow } from '@/features/marketing/components/ShowcaseScenes';
import {
  LandingCapabilityGrid,
  LandingDevBand,
  LandingHero,
  LandingPlans,
  LandingQuestions,
  LandingSurfaceIndex,
  LandingTrustTriptych,
  LatestBlock,
  StartCards,
  type LandingPlan,
  type LandingQuestion,
} from '@/features/marketing/components/FlagshipSections';
import { RELEASES, releasePath } from '@/lib/changelog-entries';
import { PAID_UPGRADE_ACCESS_NOTE } from '@/lib/billing/paid-upgrade-copy';
import { LEGAL_ENTITY } from '@/lib/legal-constants';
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
  date: release.date,
  headline: release.headline,
  summary: release.body[0] ?? '',
  href: releasePath(release),
}));

const { free, premium, max, ultra, team, team_premium: teamPremium } = BILLING_PLAN_PRICING;

const PLANS: readonly LandingPlan[] = [
  {
    name: free.label,
    price: `$${free.monthlyPriceUsd}`,
    summary: 'Everyday models, projects, memory, web search and file uploads. No card needed.',
  },
  {
    name: premium.label,
    price: `$${premium.monthlyPriceUsd} a month`,
    summary: 'Stronger models, deep research, images, multi-step tasks and API access.',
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

const QUESTIONS: readonly LandingQuestion[] = [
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
      <main id="main-content" tabIndex={-1} className="agi-shell">
        <LandingHero
          title="One AI workspace for GPT, Claude, Gemini and more"
          lede={`${COMPANY_SITE_NAME} is where you chat, research, write and code with models from OpenAI, Anthropic, Google and others. Pick the model for each chat, or let Auto pick, and keep every project in one place.`}
          note={`Free to start in your browser. ${surfaceAvailabilitySummary()}`}
          ctas={[
            { href: WEB_ENTRY_HREF, label: 'Try it free' },
            { href: '/pricing', label: 'See plans' },
          ]}
          visual={<HeroAppWindow />}
        />

        <LandingCapabilityGrid
          title="What you can do with it"
          items={[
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

        <RouteFlow
          title="Pick a model yourself or let Auto pick one for each request"
          lede="Ask for a model by name and that model answers. Leave it on Auto and the router reads each request, picks a model suited to the task and your plan while weighing cost, and shows its name with the answer."
          more={{ href: '/ai-models', label: 'See every model, its limits and its price' }}
        />

        <LandingSurfaceIndex
          title="One account in the browser, the terminal and your editor"
          lede="Start on the web. Add the command line, VS Code or Chrome when you need them. Desktop and phone apps are on the way."
          items={[
            {
              index: '01',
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
              index: '02',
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
              frame: { variant: 'terminal', title: 'agi · zsh' },
            },
            {
              index: '03',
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
              index: '04',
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
              index: '05',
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
              frame: { variant: 'desktop', title: PRODUCT_NAMES.desktop, badge: 'Cloud' },
            },
            {
              index: '06',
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

        <LandingTrustTriptych
          title="Choose where your work runs"
          lede="Every session runs in one of three ways, and it says which. Local work stays on your computer until you choose to move it."
          cards={[
            {
              mode: 'Cloud',
              title: 'Hosted, nothing to set up',
              body: 'Sign in and start. The models run on our service and count toward your plan.',
              points: [
                'On the web and in Chrome',
                `Included in the ${free.label} plan`,
                'Usage shown as a percentage with its reset time',
              ],
              cta: { href: '/get-started', label: 'Get started' },
            },
            {
              mode: 'Your own key',
              title: 'You pay the provider directly',
              body: `Bring an API key to the CLI. ${BYOK_SURFACES.availability}`,
              points: [
                'Keys saved on your own machine',
                'Requests go straight to your provider',
                'Every session names the provider it uses',
              ],
              cta: { href: '/byok', label: 'Use your own key' },
            },
            {
              mode: 'Local',
              title: 'On your own computer',
              body: 'Models run on your hardware, offline and at no cost to us or you.',
              points: [
                `${CLI_LOCAL_RUNTIMES.label} in the CLI`,
                'Local chats, files and sessions never silently leave your device',
                'No account required',
              ],
              cta: { href: '/local', label: 'Run a local model' },
            },
          ]}
        />

        <LandingDevBand
          id="agi-fl-dev-title-for-developers"
          title={`${PRODUCT_NAMES.code} runs in the terminal and in VS Code`}
          body="A coding agent that reads your repository, edits files, runs tests in a sandbox and shows the diff before anything lands. Sessions resume and fork, and the CLI can run offline on local models."
          ctas={[
            { href: '/agi-code', label: `See ${PRODUCT_NAMES.code}` },
            { href: '/cli', label: 'See the CLI' },
          ]}
          visual={
            <div className="agi-fl-devband-visual">
              <TerminalWindow view="changes" />
              <EditorWindow />
            </div>
          }
        />

        <LandingDevBand
          id="agi-fl-dev-title-approvals"
          title="You decide what it may do without asking"
          body="Choose whether file edits and shell commands need your approval. In the CLI, modes that accept edits or run automatically can skip individual prompts, and Shift+Tab changes the mode."
          ctas={[
            { href: '/features/tools', label: 'See tool permissions' },
            { href: '/security', label: 'Read the security model' },
          ]}
          visual={<DiffWindow />}
        />

        <LandingCapabilityGrid
          id="agi-fl-connect-title"
          title="Connect apps, servers and scripts"
          items={[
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

        <LandingPlans
          title="Plans"
          lede={`Start free. Paid plans add stronger models and more features. Teams pay per seat: $${team.monthlyPriceUsd} for a Standard seat and $${teamPremium.monthlyPriceUsd} for a Premium seat a month, from ${MIN_PURCHASABLE_SEATS} seats.`}
          plans={PLANS}
          note={PAID_UPGRADE_ACCESS_NOTE}
          ctas={[
            { href: '/pricing', label: 'Compare every plan' },
            { href: '/teams', label: 'See what teams get' },
            { href: '/ai-models/cost-calculator', label: 'Work out API costs' },
          ]}
        />

        <LandingQuestions
          title="Questions people ask first"
          questions={QUESTIONS}
          more={{ href: '/faq', label: 'More questions' }}
        />

        <LatestBlock
          title="Latest releases"
          entries={LATEST_ENTRIES}
          more={{ href: '/release-notes', label: 'All release notes' }}
        />

        <StartCards
          title="Start where you work"
          cards={[
            {
              title: 'On your own',
              body: `Open the web chat and send a message. The command line is there when you want your own key or a local model. ${CLI_AVAILABILITY_NOTE}`,
              points: [
                'Free plan with everyday models',
                'Projects, memory, artifacts and web search from the first day',
                'Auto chooses a model until you choose one',
              ],
              cta: { href: WEB_ENTRY_HREF, label: 'Try it free' },
            },
            {
              title: 'With your organization',
              body: 'Seats, roles and a console that decides which models, apps and data settings your team may use.',
              points: [
                'Owner and admin roles with member management',
                'Directory provisioning (SCIM), contract scoped',
                'Audit export and retention windows',
              ],
              cta: { href: '/contact-sales', label: 'Contact sales' },
            },
            {
              title: 'On your phone or Mac',
              body: 'Not released yet. Leave your email and we will tell you when you can install them.',
              points: [
                `${PRODUCT_NAMES.desktop}: ${SURFACE_STATUS.desktop.toLowerCase()}`,
                `${PRODUCT_NAMES.mobile}: ${SURFACE_STATUS.mobile.toLowerCase()}`,
              ],
              cta: NOTIFY_CTA,
            },
          ]}
        />
      </main>
      <MarketingFooter />
    </div>
  );
}
