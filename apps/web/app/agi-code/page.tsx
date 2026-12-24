import { buildMetadata } from '@/lib/seo/metadata';
import { billingPlanCapabilityPlanLabels } from '@agiworkforce/types';
import { Header } from '@shared/components/layout/Header';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { PageHero } from '@/features/marketing/components/pages/surfaces/Shared';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import { RouteMap } from '@/features/marketing/components/LandingSections';
import {
  CapabilityGrid,
  DevBand,
  FinalCta,
  SurfaceIndex,
} from '@/features/marketing/components/SurfaceSections';
import { SURFACE_STATUS, surfaceCta } from '../../lib/marketing-constants';

const DEVELOPER_SURFACE_PLANS = billingPlanCapabilityPlanLabels('developer_surfaces');

export const metadata = buildMetadata({
  title: 'AI coding agent for the terminal and VS Code',
  description:
    'One coding agent in the agi command line and VS Code: sessions you can resume, sandboxed commands, diffs to review, and your own key or a local model.',
  path: '/agi-code',
});

export default function AgiCodePage() {
  return (
    <div data-design="agi">
      <Header />
      <main id="main-content" tabIndex={-1} className="agi-shell agi-surface">
        <PageHero
          id="agi-code-hero-title"
          eyebrow={PRODUCT_NAMES.code}
          title="One coding agent for your terminal and your editor"
          lede="It reads your repository, edits files, runs tests in a sandbox and shows the diff. Start a session in the terminal and pick it up in VS Code."
          ctas={[
            { href: '/cli', label: 'See the CLI' },
            { href: '/vscode-extension', label: 'See the VS Code extension', variant: 'secondary' },
          ]}
        />

        <SurfaceIndex
          title="Two developer surfaces with one workflow."
          lede="Work in the terminal or inside your editor with the same agent and the same permission model. You can always see where your work runs."
          items={[
            {
              index: '01',
              name: 'CLI',
              tagline: 'An agent in your terminal.',
              body: 'The agi binary is a Rust-native developer agent: sessions you can resume and fork, code review, and sandboxed execution. Works offline with local models.',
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
              index: '02',
              name: 'Code for VS Code',
              tagline: 'IDE-native assistance.',
              body: 'Chat with @agi inside your editor with workspace-scoped context. Review diffs before they land, run slash commands like /explain and /tests, and hand off to other surfaces explicitly.',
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
              frame: { variant: 'editor', title: 'AGI · VS Code', badge: '@agi' },
            },
          ]}
        />

        <CapabilityGrid
          title="What the agent does."
          items={[
            {
              title: 'Resume and fork sessions',
              body: 'Pick a session back up where you left it, or run agi session fork to branch from a chosen turn without losing the original.',
              href: '/cli',
            },
            {
              title: 'Code review',
              body: 'agi review reads your diff and returns severity-ranked findings with file and line references, before you commit.',
              href: '/cli',
            },
            {
              title: 'Sandboxed execution',
              body: 'Commands run inside an OS sandbox with network access denied by default; sensitive actions wait for your explicit approval.',
              href: '/cli',
            },
            {
              title: 'Hooks and skills',
              body: 'Run your own commands on agent lifecycle events, and package repeatable workflows as skills.',
              href: '/cli',
            },
            {
              title: 'MCP servers',
              body: 'Connect local MCP servers as stdio processes and call their tools mid-session, behind the same permission model.',
              href: '/integrations',
            },
            {
              title: 'Privacy modes',
              body: 'Set a privacy mode per project to pin the trust boundary. Local work stays local. Any other route is explicit and labeled.',
              href: '/local',
            },
          ]}
        />

        <DevBand
          id="agi-fl-dev-title-local-first"
          title="Works offline and routes on your rules."
          body="Point the CLI at a supported local runtime and work entirely offline after setup. Bring your own provider keys when you want frontier models. The provider label is visible on every request. Nothing moves between modes silently."
          ctas={[
            { href: '/local', label: 'How Local mode works' },
            { href: '/byok', label: 'How provider keys work' },
          ]}
        />

        <RouteMap
          title="Go deeper, surface by surface."
          routes={[
            {
              title: 'CLI',
              body: 'The command-line coding surface, in detail.',
              href: '/cli',
            },
            {
              title: 'Code for VS Code',
              body: 'Editor-native chat, diffs, and reviews.',
              href: '/vscode-extension',
            },
          ]}
        />

        <FinalCta
          title="Bring the agent to your repo."
          body={`Code for VS Code is available in preview from the Visual Studio Marketplace. Choose the route for every task: local models, your own keys, or Cloud, which is in public alpha and included with ${DEVELOPER_SURFACE_PLANS} on these two surfaces.`}
          ctas={[
            surfaceCta('vscode'),
            { href: '/cli', label: 'See the CLI' },
            { href: '/get-started', label: 'Get started' },
          ]}
        />
      </main>
      <MarketingFooter />
    </div>
  );
}
