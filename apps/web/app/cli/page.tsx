import { buildMetadata } from '@/lib/seo/metadata';
import Link from 'next/link';
import { Header } from '@shared/components/layout/Header';
import { PageHero } from '@/features/marketing/components/pages/surfaces/Shared';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import { ProductFrame } from '@/features/marketing/components/ProductFrame';
import { FeatureGrid } from '@/features/marketing/components/LandingSections';
import { DevBand, FinalCta, TrustTriptych } from '@/features/marketing/components/SurfaceSections';
import { billingPlanCapabilityPlanLabels, PRODUCT_NAMES } from '@agiworkforce/types';
import { CliInstallCommand, CliReleaseProvider, CliReleaseStatus } from './CliInstallCommand';

export const metadata = buildMetadata({
  title: 'AI coding CLI: own API key or local model',
  description:
    'agi is a coding agent for the terminal on macOS, Linux and Windows. Run it on your own API key or a local Ollama or LM Studio model, with sandboxed commands.',
  path: '/cli',
});

const DEVELOPER_SURFACE_PLANS = billingPlanCapabilityPlanLabels('developer_surfaces');

const SUBCOMMANDS: { cmd: string; desc: string }[] = [
  { cmd: 'exec', desc: 'Run a task non-interactively' },
  { cmd: 'review', desc: 'Non-interactive code review' },
  { cmd: 'apply', desc: 'Apply latest diff as a git patch' },
  { cmd: 'sandbox', desc: 'Run a command inside a sandbox' },
  { cmd: 'mcp-server', desc: 'Run as an MCP server (stdio)' },
  { cmd: 'app-server', desc: 'Run the app server for IDE integration' },
  { cmd: 'resume', desc: 'Continue a previous session' },
  { cmd: 'fork', desc: 'Fork a previous session' },
  { cmd: 'session', desc: 'Inspect or branch sessions' },
  { cmd: 'plugin', desc: 'Manage plugins' },
  { cmd: 'history', desc: 'Browse session history' },
  { cmd: 'login', desc: 'Sign in to a provider or configure BYOK' },
  { cmd: 'auth-status', desc: 'Show auth status for every provider' },
  { cmd: 'init', desc: 'Initialize ~/.agiworkforce/' },
  { cmd: 'onboarding', desc: 'Re-run the first-run onboarding' },
];

const FEATURES = [
  {
    title: 'agi exec for CI',
    body: 'Run any task non-interactively and stream typed JSON events. Every tool call, fallback, and turn usage arrives as machine-readable JSONL your pipeline can parse.',
  },
  {
    title: 'Resume, fork, replay',
    body: 'Every session persists with a turn-by-turn journal. Continue with agi resume. Branch with agi fork. Fork any past turn into a new named session.',
  },
  {
    title: 'Sandboxed by default',
    body: 'Tool execution runs inside macOS Seatbelt or Linux bubblewrap. Opting out is loud: the TUI shows a red “no sandbox” indicator whenever sandboxing is off.',
  },
  {
    title: 'Hooks, skills & plugins',
    body: 'Lifecycle hooks fire across the session. /skills lists every discovered skill. Custom slash commands are plain markdown files in your project or home directory.',
  },
  {
    title: 'MCP in both directions',
    body: 'Connect MCP servers over stdio, SSE, or Streamable HTTP with optional OAuth. Or expose agi itself to any MCP client with agi mcp-server.',
  },
  {
    title: 'Multi-model fallback',
    body: 'Pass a comma-separated model list and the CLI fails over on rate limits, network errors, and stream disconnects. A visible banner and a JSON event fire on each switch.',
  },
  {
    title: 'Live cost HUD',
    body: 'The TUI status line shows session tokens, credits and context usage. Credit totals are computed from the session cost ledger.',
  },
  {
    title: 'Bring your setup',
    body: 'agi migrate imports your settings from Claude Code, and imported commands and prompts are recognized where they already live.',
  },
];

export default function CliPage() {
  return (
    <CliReleaseProvider>
      <CliPageContent />
    </CliReleaseProvider>
  );
}

function CliPageContent() {
  return (
    <div data-design="agi">
      <Header />
      <main id="main-content" tabIndex={-1} className="agi-shell agi-surface">
        <PageHero
          id="agi-fl-cli-hero-title"
          eyebrow={
            <>
              {PRODUCT_NAMES.cli} · <CliReleaseStatus />
            </>
          }
          title="An AI coding agent for your terminal"
          lede="agi reads your repository, edits files, runs commands in a sandbox and shows you the diff. Use your own API key, or a model on your computer through Ollama or LM Studio."
          ctas={[]}
          visual={
            <div aria-hidden="true">
              <ProductFrame variant="terminal" title="agi · zsh" />
            </div>
          }
        >
          <div className="agi-fl-cta-row">
            <Link href="/download#cli-downloads" className="agi-fl-cta agi-fl-cta--primary">
              Check availability
            </Link>
            <Link href="/agi-code" className="agi-fl-cta agi-fl-cta--secondary">
              Explore Code
            </Link>
          </div>
        </PageHero>

        <FeatureGrid title="A full agent runtime." items={FEATURES} />

        <section className="agi-fl-section" aria-labelledby="agi-fl-cli-subcommands-title">
          <h2 id="agi-fl-cli-subcommands-title" className="agi-fl-h2">
            One binary with {SUBCOMMANDS.length} core subcommands.
          </h2>
          <p className="agi-fl-section-lede">
            Every subcommand below ships in the agi binary. Some have short aliases, such as e for
            exec and a for apply.
          </p>
          <table className="agi-ledger">
            <tbody>
              {SUBCOMMANDS.map((s) => (
                <tr key={s.cmd}>
                  <td className="agi-ledger-command">{s.cmd}</td>
                  <td>{s.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <DevBand
          id="agi-fl-dev-title-sandbox"
          title="Risky actions run inside a box."
          body="On Linux the sandbox is bubblewrap. On macOS it's Seatbelt. Tool execution runs under OS-level sandboxing by default. Riskier actions ask for explicit approval. Turning the sandbox off is a visible, deliberate choice."
          ctas={[{ href: '/agi-code', label: 'Explore Code' }]}
        />

        <TrustTriptych
          title="Local, BYOK and Cloud stay separate in the CLI."
          lede="/privacy-mode shows the active trust boundary. A Local session only continues elsewhere when you explicitly ask."
          cards={[
            {
              mode: 'Local',
              title: 'Offline with local models.',
              body: 'Point agi at Ollama or LM Studio and work entirely on your machine.',
              points: [
                'Local sessions never silently leave your device',
                '/privacy-mode shows the active trust boundary',
                'Session journals live under ~/.agiworkforce/',
                'No account required',
              ],
              cta: { href: '/local', label: 'How Local mode works' },
            },
            {
              mode: 'BYOK',
              title: 'Your provider keys and your billing.',
              body: 'Run agi login <provider>, such as agi login anthropic, and paste your key. A bare agi login signs in to your AGI account instead.',
              points: [
                'Provider keys for the built-in providers, plus custom OpenAI-compatible endpoints',
                'Traffic goes directly to your provider',
                '/continue-with-byok is an explicit, visible step',
                'agi auth-status shows every configured provider',
              ],
              cta: { href: '/byok', label: 'How provider keys work' },
            },
            {
              mode: 'Cloud',
              title: 'Cloud compute in public alpha.',
              body: 'Cloud execution from the CLI is public alpha, part of the higher paid plans, and still fails closed without an explicit route.',
              points: [
                `Included with ${DEVELOPER_SURFACE_PLANS}; upgrades start from the pricing page`,
                'No agi cloud command: managed runs use the normal model path',
                'Clear labels before anything routes to cloud',
                'Usage metered and transparent',
              ],
              cta: { href: '/get-started', label: 'Get started' },
            },
          ]}
        />

        <section className="agi-fl-section" aria-labelledby="agi-fl-cli-install-title">
          <p className="agi-fl-eyebrow">
            <CliReleaseStatus />
          </p>
          <h2 id="agi-fl-cli-install-title" className="agi-fl-h2">
            Every install is verified.
          </h2>
          <p className="agi-fl-section-lede">
            The agi binary is built for macOS, Linux, and Windows. Its installer checks each
            release&rsquo;s signature and checksum before it installs anything, and the download
            page shows which platforms a signed release covers.
          </p>
          <CliInstallCommand />
          <div className="agi-fl-cta-row">
            <Link href="/download#cli-downloads" className="agi-fl-cta agi-fl-cta--secondary">
              Check availability
            </Link>
          </div>
        </section>

        <FinalCta
          title="An agent for your terminal."
          body={`Resumable sessions, sandboxed execution, and Cloud in public alpha, included with ${DEVELOPER_SURFACE_PLANS}.`}
          ctas={[
            { href: '/download#cli-downloads', label: 'Check availability' },
            { href: '/agi-code', label: 'Explore Code' },
            { label: 'Discuss Enterprise access', waitlist: true },
          ]}
        />
      </main>
      <MarketingFooter />
    </div>
  );
}
