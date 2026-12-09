import {
  CONNECTORS_COMING_SOON_MESSAGE,
  PRODUCT_NAMES,
  PRODUCT_BRAND,
  connectorsReleased,
} from '@agiworkforce/types';
import { Header } from '@shared/components/layout/Header';
import './legacy-landing.css';
import './motion/motion.css';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import { HeroAppWindow } from '@/features/marketing/components/HeroAppWindow';
import { MobileHeroVisual } from '@/features/marketing/components/MobileHeroVisual';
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
  LandingSurfaceIndex,
  LandingTrustTriptych,
  LatestBlock,
  StartCards,
} from '@/features/marketing/components/FlagshipSections';
import { RELEASES } from '@/lib/changelog-entries';
import { PublicWaitlistForm } from '@/features/marketing/components/PublicWaitlistForm';
import { WEB_ENTRY_HREF } from '@/features/marketing/components/system/nav';
import {
  BYOK_SURFACES,
  CLI_AVAILABILITY_NOTE,
  CLI_LOCAL_RUNTIMES,
  SURFACE_STATUS,
  surfaceCta,
} from '@/lib/marketing-constants';

const CONNECTORS_NOTE = connectorsReleased() ? '' : ` ${CONNECTORS_COMING_SOON_MESSAGE}`;
const LATEST_ENTRY_COUNT = 3;
const LATEST_ENTRIES = RELEASES.slice(0, LATEST_ENTRY_COUNT).map((release) => ({
  date: release.date,
  headline: release.headline,
  summary: release.body[0] ?? '',
}));

export function MarketingLanding() {
  return (
    <div data-design="agi" data-public-palette="flagship">
      <Header />
      <main id="main-content" tabIndex={-1} className="agi-shell">
        <LandingHero
          brand={PRODUCT_BRAND}
          titleLines={[]}
          em=""
          ctas={[{ href: WEB_ENTRY_HREF, label: 'Try chat' }, surfaceCta('desktop')]}
          visual={<MobileHeroVisual />}
        />

        <LandingSurfaceIndex
          title="The six surfaces"
          lede="Start on any surface and your projects and artifacts follow. Each one shows where your work runs."
          items={[
            {
              index: '01',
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
              index: '02',
              name: PRODUCT_NAMES.chat,
              tagline: 'Chat in the browser, with nothing to install.',
              body: 'Projects, artifacts, web search and shared links come with it. Your account and cloud live here.',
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
              index: '03',
              name: PRODUCT_NAMES.cli,
              tagline: 'agi, in your terminal.',
              body: 'A Rust agent for the shell. It resumes and forks sessions, reviews code, runs commands in a sandbox and works offline with local models.',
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
              index: '04',
              name: PRODUCT_NAMES.extension,
              tagline: 'Context from any page.',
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
              name: `${PRODUCT_NAMES.code} for VS Code`,
              tagline: 'Help where you code.',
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

        <RouteFlow
          title="Pick a model yourself or let Auto pick one for each request"
          lede="Ask for a model by name and that model answers. Leave it on Auto and the router reads each request, picks a model suited to the task and your plan while weighing cost, and prints the label under the answer. Run it local, on your keys, or in Cloud."
        />

        <LandingTrustTriptych
          title="Choose the route before work leaves your device."
          lede="The three routes are kept separate. A Local thread stays Local, and moving work anywhere else takes a label and your consent."
          cards={[
            {
              mode: 'Local',
              title: 'Stays on your device',
              body: 'Models run on your own hardware, offline and free.',
              points: [
                'Local chats, files, and sessions never silently leave your device',
                `${CLI_LOCAL_RUNTIMES.label} in the CLI`,
                'Mobile Local mode is planned, not published',
                'No account required',
              ],
              cta: { href: '/local', label: 'Run locally' },
            },
            {
              mode: 'BYOK',
              title: 'Your keys, billed by your provider',
              body: `Bring provider keys in the CLI. ${BYOK_SURFACES.availability}`,
              points: [
                'Keys saved on your own machine',
                'Traffic goes directly to your provider',
                'Visible provider label on every route',
                'Explicit, reviewed continuation from Local',
              ],
              cta: { href: '/byok', label: 'Set up BYOK' },
            },
            {
              mode: 'Cloud',
              title: 'Hosted, with no waitlist',
              body: 'Hosted capacity you can use as soon as you sign in.',
              points: [
                'Sign in and start, no waitlist',
                'Designed to be shared across Web, Mobile and Desktop',
                'Cloud routing with clear labels',
                'Usage metered and transparent',
              ],
              cta: { href: '/get-started', label: 'Get started' },
            },
          ]}
        />

        <LandingCapabilityGrid
          title="Chat, artifacts, projects, tools, memory and research"
          items={[
            {
              title: 'AI chat',
              body: 'Chat on every surface.',
              href: '/features/ai-chat',
            },
            {
              title: 'Artifacts',
              body: 'Documents, code and previews, with versions and share links.',
              href: '/features/artifacts',
            },
            {
              title: 'Projects',
              body: 'Chats, files and instructions kept together.',
              href: '/features/projects',
            },
            {
              title: 'Tools and connectors',
              body: `MCP servers and OAuth apps, behind explicit permissions.${CONNECTORS_NOTE}`,
              href: '/apps',
            },
            {
              title: 'Memory',
              body: 'Saved facts you can read, edit and delete.',
              href: '/features/memory',
            },
            {
              title: 'Deep research',
              body: 'Reports with citations you can check.',
              href: '/features/deep-research',
            },
          ]}
        />

        <LandingDevBand
          id="agi-fl-dev-title-for-developers"
          title={`${PRODUCT_NAMES.code} runs in the terminal and in VS Code`}
          body="Sessions resume and fork, and execution is sandboxed. The CLI can run offline on local models."
          ctas={[
            { href: '/agi-code', label: 'Explore Code' },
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
          title="Choose when the assistant asks."
          body="In the CLI, choose whether file edits and shell commands need your approval. Modes that accept edits or run automatically can skip individual prompts. Use Shift+Tab to change modes."
          ctas={[
            { href: '/features/tools', label: 'See tool permissions' },
            { href: '/security', label: 'Read the security model' },
          ]}
          visual={<DiffWindow />}
        />

        <section className="agi-fl-section" aria-labelledby="agi-mobile-launch-title">
          <h2 id="agi-mobile-launch-title" className="agi-fl-h2">
            {PRODUCT_NAMES.mobile} runs AI on the phone and is not released yet
          </h2>
          <p className="agi-fl-section-lede">
            Mobile is planned around Local Mode: chats and memory stay on the phone unless you move
            them. It is not on the App Store or Google Play yet, so there is nothing to install
            today. Leave your email to be told when it lands.
          </p>
          <div className="agi-fl-launch-form">
            <PublicWaitlistForm
              source="mobile"
              ctaLabel="Notify me"
              successMessage="You're on the list. We announce launches on the changelog, and we'll reach the addresses on this list when it ships."
            />
          </div>
        </section>

        <LatestBlock
          title="Latest releases"
          entries={LATEST_ENTRIES}
          more={{ href: '/release-notes', label: 'All release notes' }}
        />

        <StartCards
          title="Start where you work."
          cards={[
            {
              title: 'Start on your own',
              body: `Chat is free to try in the browser. The CLI offers Local and BYOK routes. ${CLI_AVAILABILITY_NOTE}`,
              points: [
                'Every admitted model behind one selector, with Auto as the default',
                'Projects, memory, artifacts and web search on the first day',
                'Every reply names the model that answered it',
                'The same account carries to Desktop, the CLI and the extensions once they are released',
              ],
              cta: { href: WEB_ENTRY_HREF, label: 'Try chat' },
            },
            {
              title: 'Bring your organisation',
              body: 'Seats, roles and a workspace console that decides where work is allowed to run.',
              points: [
                'SSO and directory provisioning, contract scoped',
                'Audit export you can read line by line',
                'Retention windows and data-rights handling',
                'Local and BYOK keep data on your hardware or your provider contract',
              ],
              cta: { href: '/contact-sales', label: 'Contact sales' },
            },
          ]}
        />
      </main>
      <MarketingFooter />
    </div>
  );
}
