import Link from 'next/link';
import {
  BILLING_PLAN_PRICING,
  COMPANY_SITE_NAME,
  MIN_PURCHASABLE_SEATS,
  PRODUCT_NAMES,
  connectorsAvailabilityNote,
  connectorsReleased,
} from '@agiworkforce/types';
import {
  ChromeAppPreview,
  DesktopAppPreview,
  EditorAppPreview,
  PhoneAppPreview,
  TerminalAppPreview,
  WebAppPreview,
} from '@/features/marketing/components/app-preview/AppPreviews';
import {
  ArtifactScenePreview,
  MemoryScenePreview,
  ProjectScenePreview,
  ResearchScenePreview,
} from '@/features/marketing/components/app-preview/ScenePreviews';
import { AgentRunScenePreview } from '@/features/marketing/components/app-preview/WorkScenePreviews';
import { ROUTES } from '@/features/marketing/components/landing/landing-content';
import { WEB_ENTRY_HREF } from '@/features/marketing/components/system/nav';
import { Reveal } from '@/features/site/components/Reveal';
import { SitePage } from '@/features/site/components/SitePage';
import { ApiBox, AppsBox, CodeBox, ServersBox } from '@/features/site/home/HomeBoxes';
import { HomeHero } from '@/features/site/home/HomeHero';
import {
  HomeAsk,
  HomePlans,
  HomeQuestions,
  HomeReleases,
  type HomePlan,
  type HomeQuestion,
} from '@/features/site/home/HomeSections';
import { HomeStory } from '@/features/site/home/HomeStory';
import { OWN_MARK } from '@/features/site/components/CompanyMark';
import { AUTO_ID, type LiveModelGroup } from '@/features/site/home/LiveWindow';
import { ModelIndex, type IndexedModel } from '@/features/site/home/ModelIndex';
import { RouteBench } from '@/features/site/home/RouteBench';
import { SurfaceStage } from '@/features/site/home/SurfaceStage';
import boxes from '@/features/site/home/home-boxes.module.css';
import styles from '@/features/site/home/home.module.css';
import { PAID_UPGRADE_ACCESS_NOTE } from '@/lib/billing/paid-upgrade-copy';
import { RELEASES, releasePath } from '@/lib/changelog-entries';
import { LEGAL_ENTITY } from '@/lib/legal-constants';
import {
  BYOK_SURFACES,
  CLI_AVAILABILITY_NOTE,
  CLI_LOCAL_RUNTIMES,
  NOTIFY_CTA,
  SURFACE_STATUS,
  surfaceAvailabilitySummary,
} from '@/lib/marketing-constants';
import { publicModelGroups } from '@/lib/models/public-models';

const CONNECTORS_NOTE = connectorsReleased() ? '' : ` ${connectorsAvailabilityNote()}`;
const LATEST = RELEASES.slice(0, 3).map((release) => ({
  date: release.date,
  title: release.headline,
  body: release.body[0] ?? '',
  href: releasePath(release),
}));

const LIST = new Intl.ListFormat('en', { type: 'conjunction' });
const usd = (value: number) => `$${value.toFixed(2)}`;
const contextLabel = (tokens: number) =>
  tokens >= 1_000_000
    ? `${Number((tokens / 1_000_000).toFixed(2))}M`
    : `${Math.round(tokens / 1000)}K`;

const GROUPS = publicModelGroups().filter((group) => group.models.length > 0);
const CATALOG = GROUPS.flatMap((group) => group.models.map((model) => ({ group, model })));
const WIDEST = Math.max(...CATALOG.map(({ model }) => model.contextWindow));

const MODEL_MENU: readonly LiveModelGroup[] = [
  {
    id: AUTO_ID,
    label: 'Let the app choose',
    models: [
      {
        id: AUTO_ID,
        name: 'Auto',
        developer: 'Picks for you',
        developerId: OWN_MARK,
        context: '',
        price: '',
        plans: '',
      },
    ],
  },
  ...GROUPS.map((group) => ({
    id: group.id,
    label: group.label,
    models: group.models.map((model) => ({
      id: model.id,
      name: model.name,
      developer: model.developer,
      developerId: model.developerId,
      context: contextLabel(model.contextWindow),
      price: `${usd(model.price.inputCost)} / ${usd(model.price.outputCost)}`,
      plans: group.plans,
    })),
  })),
];

const firstOf = (id: string) => GROUPS.find((group) => group.id === id)?.models[0]?.id;
const TOUR = [AUTO_ID, firstOf('everyday'), firstOf('balanced'), firstOf('flagship')].filter(
  (id): id is string => Boolean(id),
);

const INDEX: readonly IndexedModel[] = CATALOG.map(({ group, model }) => ({
  id: model.id,
  name: model.name,
  developer: model.developer,
  developerId: model.developerId,
  context: `${contextLabel(model.contextWindow)} tokens`,
  contextShare: model.contextWindow / WIDEST,
  input: usd(model.price.inputCost),
  output: usd(model.price.outputCost),
  reads: LIST.format(model.inputs).toLowerCase().replace('pdf', 'PDF'),
  plans: group.plans,
}));

const { free, basic, premium, max, ultra, team, team_premium: teamPremium } = BILLING_PLAN_PRICING;

const PLANS: readonly HomePlan[] = [
  {
    name: free.label,
    price: `$${free.monthlyPriceUsd}`,
    per: 'no card needed',
    summary: 'Everyday models, projects, memory, web search and file uploads.',
  },
  {
    name: basic.label,
    price: `$${basic.monthlyPriceUsd}`,
    per: 'a month',
    summary: `More use than ${free.label}, more models, deep research and image generation.`,
  },
  {
    name: premium.label,
    price: `$${premium.monthlyPriceUsd}`,
    per: 'a month',
    summary: `Stronger models, multi-step tasks, API access and more use than ${basic.label}.`,
  },
  {
    name: max.label,
    price: `$${max.monthlyPriceUsd}`,
    per: 'a month',
    summary: `Flagship models and more use than ${premium.label}.`,
  },
  {
    name: ultra.label,
    price: `$${ultra.monthlyPriceUsd}`,
    per: 'a month',
    summary: 'The highest limits, no session limit, and video generation.',
  },
];

const receiptFor = (lane: number) =>
  ROUTES.rows.map((row) => ({ label: row.label, value: row.values[lane] ?? '' }));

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
    <SitePage>
      <HomeHero
        title={['One AI workspace for GPT,', 'Claude, Gemini and more']}
        lead={`${COMPANY_SITE_NAME} is where you chat, research, write and code with models from OpenAI, Anthropic, Google and others. Pick the model for each chat, or let Auto pick, and keep every project in one place.`}
        note={`Free to start in your browser. ${surfaceAvailabilitySummary()}`}
        slate={`${PRODUCT_NAMES.chat} on the web. ${SURFACE_STATUS.web}. The question and answer are an example; the models are the real list.`}
        start={{ href: WEB_ENTRY_HREF, label: 'Try it free' }}
        plans={{ href: '/pricing', label: 'See plans' }}
        groups={MODEL_MENU}
        tour={TOUR}
      />

      <HomeStory
        title="What you can do with it"
        lead="One window for the whole job. Keep scrolling and it changes what it is doing, not where you are."
        steps={[
          {
            title: 'Chat with the model you choose',
            body: 'Ask, attach files and search the web. Switch models inside the same chat.',
            href: '/features/ai-chat',
            more: 'About chat',
            scene: <WebAppPreview />,
          },
          {
            title: 'Research with sources',
            body: 'Approve a plan, then read a report with citations you can open and check.',
            href: '/features/deep-research',
            more: 'About research',
            scene: <ResearchScenePreview />,
          },
          {
            title: 'Keep work in projects',
            body: 'Chats, files and instructions for one piece of work stay together.',
            href: '/features/projects',
            more: 'About projects',
            scene: <ProjectScenePreview />,
          },
          {
            title: 'Make documents, code and pages',
            body: 'Artifacts open beside the chat, with versions, downloads and share links.',
            href: '/features/artifacts',
            more: 'About artifacts',
            scene: <ArtifactScenePreview />,
          },
          {
            title: 'Hand over a multi-step task',
            body: 'Give the chat a goal. It plans, uses tools and asks before sensitive steps.',
            href: '/agi-work',
            more: `About ${PRODUCT_NAMES.work}`,
            scene: <AgentRunScenePreview />,
          },
          {
            title: 'Let it remember what matters',
            body: 'Saved facts you can read, edit and delete.',
            href: '/features/memory',
            more: 'About memory',
            scene: <MemoryScenePreview view="facts" />,
          },
        ]}
      />

      <section className="s-coal s-chapter" aria-labelledby="home-models">
        <div className="s-wrap">
          <div className={styles.modelsHead}>
            <h2 className="s-h2" id="home-models">
              Pick a model yourself or let Auto pick one for each request
            </h2>
            <p>
              Ask for a model by name and that model answers. Leave it on Auto and the router reads
              each request, picks a model suited to the task and your plan while weighing cost, and
              shows its name with the answer.{' '}
              <Link href="/ai-models" className="s-link">
                See every model, its limits and its price
              </Link>
            </p>
          </div>
          <ModelIndex models={INDEX} initial={firstOf('balanced') ?? INDEX[0]?.id ?? ''} />
        </div>
      </section>

      <section className="s-wrap s-chapter" aria-labelledby="home-apps">
        <div className={styles.appsHead}>
          <Reveal as="h2" className="s-h1" id="home-apps">
            One account in the browser, the terminal and your editor
          </Reveal>
          <Reveal as="p" className="s-lead" order={1}>
            Start on the web. Add the command line, VS Code or Chrome when you need them. Desktop
            and phone apps are on the way.
          </Reveal>
        </div>
        <SurfaceStage
          label="Apps"
          surfaces={[
            {
              id: 'web',
              short: 'Browser',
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
              released: true,
              href: '/web',
              shape: 'window',
              scene: <WebAppPreview />,
            },
            {
              id: 'cli',
              short: 'Terminal',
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
              released: true,
              href: '/cli',
              shape: 'terminal',
              scene: <TerminalAppPreview view="changes" />,
            },
            {
              id: 'vscode',
              short: 'VS Code',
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
              released: true,
              href: '/vscode-extension',
              shape: 'window',
              scene: <EditorAppPreview />,
            },
            {
              id: 'chrome',
              short: 'Chrome',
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
              released: true,
              href: '/chrome-extension',
              shape: 'window',
              scene: <ChromeAppPreview />,
            },
            {
              id: 'desktop',
              short: 'Desktop',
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
              released: false,
              href: '/desktop',
              shape: 'window',
              scene: <DesktopAppPreview />,
            },
            {
              id: 'mobile',
              short: 'Phone',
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
              released: false,
              href: '/mobile',
              shape: 'phone',
              scene: <PhoneAppPreview />,
            },
          ]}
        />
      </section>

      <section className="s-chapter" aria-labelledby="home-routes">
        <div className={`s-wrap ${styles.routes}`}>
          <div className={styles.routesHead}>
            <h2 className="s-h1" id="home-routes">
              Choose where your work runs. <span className="s-tone">Every session says which.</span>
            </h2>
            <p className="s-lead">
              There are three ways, and you pick one per session. Local work stays on your computer
              until you choose to move it.
            </p>
          </div>
          <RouteBench
            legend="Where a session runs"
            routes={[
              {
                id: 'cloud',
                name: 'Cloud',
                line: `Hosted, nothing to set up. Included in the ${free.label} plan.`,
                scene: <TerminalAppPreview routeMode="managed" />,
                receipt: receiptFor(2),
                action: { href: '/get-started', label: 'Get started' },
              },
              {
                id: 'byok',
                name: 'Your own key',
                line: 'You pay the provider directly. Keys stay on your own machine.',
                scene: <TerminalAppPreview routeMode="byok" />,
                receipt: receiptFor(1),
                action: { href: '/byok', label: 'Use your own key' },
              },
              {
                id: 'local',
                name: 'Local',
                line: 'On your own computer, offline, with no account.',
                scene: <TerminalAppPreview routeMode="local" />,
                receipt: receiptFor(0),
                action: { href: '/local', label: 'Run a local model' },
              },
            ]}
          />
        </div>
      </section>

      <section className="s-mist s-chapter" aria-labelledby="home-control">
        <div className="s-wrap">
          <div className={boxes.head}>
            <h2 className="s-h1" id="home-control">
              You decide what it may do without asking
            </h2>
            <p className="s-lead">
              Choose whether file edits and shell commands need your approval. In the CLI, modes
              that accept edits or run automatically can skip individual prompts, and Shift+Tab
              changes the mode.
            </p>
            <div className={boxes.links}>
              <Link href="/features/tools" className="s-link">
                See tool permissions
              </Link>
              <Link href="/security" className="s-link">
                Read the security model
              </Link>
            </div>
          </div>
          <div className={`s-boxes ${boxes.boxes}`}>
            <CodeBox
              name={PRODUCT_NAMES.code}
              href="/agi-code"
              words="In the terminal and in VS Code, it reads your repository, edits files, runs tests in a sandbox and shows the diff before anything lands. Sessions resume and fork, and the CLI can run offline on local models."
            />
            <AppsBox
              name="Integrations"
              href="/integrations"
              words={`MCP servers and OAuth apps, behind explicit permissions.${CONNECTORS_NOTE}`}
            />
            <ServersBox
              name="MCP server directory"
              href="/connectors/mcp-directory"
              words="Search remote MCP servers and see who publishes them and which tools they add."
            />
            <ApiBox
              name="API"
              href="/api-docs"
              words="OpenAI-compatible endpoints for your own apps and scripts."
            />
          </div>
        </div>
      </section>

      <HomePlans
        title="Plans"
        lead={`Start free. Paid plans add stronger models and more features. Teams pay per seat: $${team.monthlyPriceUsd} for a Standard seat and $${teamPremium.monthlyPriceUsd} for a Premium seat a month, from ${MIN_PURCHASABLE_SEATS} seats.`}
        plans={PLANS}
        note={PAID_UPGRADE_ACCESS_NOTE}
        links={[
          { href: '/pricing', label: 'Compare every plan' },
          { href: '/teams', label: 'See what teams get' },
          { href: '/ai-models/cost-calculator', label: 'Work out API costs' },
        ]}
      />

      <HomeQuestions
        title="Questions people ask first"
        questions={QUESTIONS}
        more={{ href: '/faq', label: 'More questions' }}
      />

      <HomeReleases title="Latest releases" releases={LATEST} />

      <HomeAsk
        title="Start with a question"
        placeholder="What are you working on?"
        routes={[
          {
            title: 'On your own',
            body: `Open the web chat and send a message. The command line is there when you want your own key or a local model. ${CLI_AVAILABILITY_NOTE}`,
            action: { href: WEB_ENTRY_HREF, label: 'Try it free' },
          },
          {
            title: 'With your organization',
            body: 'Seats, roles and a console that decides which models, apps and data settings your team may use.',
            action: { href: '/contact-sales', label: 'Contact sales' },
          },
          {
            title: 'On your phone or Mac',
            body: 'Not released yet. Leave your email and we will tell you when you can install them.',
            action: { href: NOTIFY_CTA.href, label: NOTIFY_CTA.label },
          },
        ]}
      />
    </SitePage>
  );
}
