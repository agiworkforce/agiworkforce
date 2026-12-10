import { PRODUCT_NAMES } from '@agiworkforce/types';
import { buildMetadata } from '@/lib/seo/metadata';
import Link from 'next/link';
import { Header } from '@shared/components/layout/Header';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import { DevBand, FinalCta, TrustTriptych } from '@/features/marketing/components/SurfaceSections';
import { ProductFrame } from '@/features/marketing/components/ProductFrame';
import { SURFACE_STATUS, surfaceCta } from '@/lib/surface-status';

const vscodeCta = surfaceCta('vscode');
const EDITOR_NAME = `${PRODUCT_NAMES.code} for VS Code`;

export const metadata = buildMetadata({
  title: 'Code for VS Code: the @agi chat participant',
  description:
    'Chat with @agi inside VS Code with context from your workspace, six slash commands, and diff review. Developer preview.',
  path: '/vscode-extension',
});

// Each description follows the chat participant's own command list in
// apps/extension-vscode/package.json.
const SLASH: { cmd: string; desc: string }[] = [
  { cmd: '/explain', desc: 'Explain the selected code or current file' },
  { cmd: '/fix', desc: 'Find and fix bugs or issues in the selected code' },
  { cmd: '/refactor', desc: 'Suggest refactoring improvements, each change explained' },
  { cmd: '/tests', desc: 'Generate unit tests for the selected code' },
  { cmd: '/docs', desc: 'Generate documentation comments for the selected code' },
  { cmd: '/model', desc: 'Switch the active model' },
];

export default function VscodeExtensionPage() {
  return (
    <div data-design="agi">
      <Header />
      <main id="main-content" tabIndex={-1} className="agi-shell agi-surface">
        <section className="agi-fl-hero" aria-labelledby="agi-vscode-hero-title">
          <div className="agi-fl-hero-backdrop" aria-hidden="true" />
          <div className="agi-fl-hero-split">
            <div className="agi-fl-hero-copy">
              <p className="agi-fl-eyebrow">
                {EDITOR_NAME} · {SURFACE_STATUS.vscode}
              </p>
              <h1 id="agi-vscode-hero-title" className="sr-only">
                {EDITOR_NAME}
              </h1>
              <div className="agi-fl-cta-row">
                <Link href={vscodeCta.href} className="agi-fl-cta agi-fl-cta--primary">
                  {vscodeCta.label}
                </Link>
                <Link href="/agi-code" className="agi-fl-cta agi-fl-cta--secondary">
                  Explore Code
                </Link>
                <Link href="/cli" className="agi-fl-cta agi-fl-cta--ghost">
                  See the CLI
                </Link>
              </div>
            </div>
            <div className="agi-fl-hero-visual agi-fl-hero-frame--main" aria-hidden="true">
              <ProductFrame variant="editor" title="AGI · VS Code" badge="@agi" />
            </div>
          </div>
        </section>

        <TrustTriptych
          eyebrow="In the preview"
          title="A focused start, on the suite's rules."
          lede="The Marketplace preview shows what context it attaches, opens proposed edits as diffs, and uses the model you select."
          cards={[
            {
              mode: '@agi chat',
              glyph: '◆',
              title: "Ask where you're typing.",
              body: 'A chat participant grounded in your workspace.',
              points: [
                'Attaches the open file, your selection and that file’s problems',
                'Every attachment is a chip you can remove before you send',
                'Mention other workspace files with @',
              ],
              cta: vscodeCta,
            },
            {
              mode: 'Diff review',
              glyph: '◇',
              title: 'Review changes in the diff view.',
              body: 'Proposed edits open in VS Code’s own diff view.',
              points: [
                'Accept or reject per hunk, per file, or all at once',
                '/fix and /refactor explain each change',
                'Restore a change you discarded',
              ],
              cta: { href: '/agi-code', label: 'Explore Code' },
            },
            {
              mode: 'Agent modes',
              glyph: '●',
              title: 'You choose how much it asks.',
              body: 'Four modes set how much the agent does before it checks with you.',
              points: [
                'Ask confirms edits and commands',
                'Auto, the default, edits workspace files and runs safe commands without asking',
                'Plan proposes a plan before it edits anything',
                'Bypass skips approval prompts once you confirm the risk',
              ],
              cta: { href: '/help/vscode-extension', label: 'Read the guide' },
            },
          ]}
        />

        <section className="agi-fl-section" aria-labelledby="agi-vscode-slash-title">
          <p className="agi-fl-eyebrow">Slash commands</p>
          <h2 id="agi-vscode-slash-title" className="agi-fl-h2">
            Six commands in the @agi chat.
          </h2>
          <p className="agi-fl-section-lede">
            Type / in the @agi chat to act on your selection: explain it, fix it, test it, document
            it, or switch the model behind the conversation.
          </p>
          <div className="agi-terminal">
            <div className="agi-terminal-bar">@agi · VS Code chat</div>
            <pre className="agi-terminal-pre">
              {SLASH.map((s, i) => (
                <span key={s.cmd}>
                  {i > 0 ? '\n' : null}
                  <span className="agi-terminal-prompt">{s.cmd.padEnd(11, ' ')}</span>
                  {s.desc}
                </span>
              ))}
            </pre>
          </div>
        </section>

        <DevBand
          eyebrow={PRODUCT_NAMES.code}
          title="One session, in the editor or the terminal."
          body="Code for VS Code runs on the AGI CLI on your own computer. Use the editor when you want context and diffs, and continue the same session in the terminal when you want it there."
          ctas={[
            { href: '/agi-code', label: 'Explore Code' },
            { href: '/cli', label: 'See the CLI' },
          ]}
        />

        <FinalCta
          eyebrow={SURFACE_STATUS.vscode}
          title="Bring @agi into your editor."
          body="Install the preview from the Visual Studio Marketplace. Open AGI Code from the Activity Bar. If the CLI is missing, run Install AGI CLI from the Command Palette."
          ctas={[
            vscodeCta,
            { href: '/cli', label: 'See the CLI' },
            { label: 'Discuss Enterprise access', waitlist: true },
          ]}
          stamp="VS Code · VSIX distribution"
        />
      </main>
      <MarketingFooter />
    </div>
  );
}
