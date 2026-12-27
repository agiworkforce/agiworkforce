import Link from 'next/link';
import { buildMetadata } from '@/lib/seo/metadata';
import { billingPlanCapabilityPlanLabels, PRODUCT_NAMES } from '@agiworkforce/types';
import { Action } from '@/features/site/components/Action';
import { AppMark, CONNECTED_APPS } from '@/features/site/components/AppMark';
import { Box } from '@/features/site/components/Box';
import { SitePage } from '@/features/site/components/SitePage';
import styles from '@/features/site/developers/code/code.module.css';
import { RUN_FRAMES } from '@/features/site/developers/code/RunFrames';
import { RunStrip } from '@/features/site/developers/code/RunStrip';
import { StartCommand, type StartQuestion } from '@/features/site/developers/code/StartCommand';
import { AccessLine, Branch, Chips, Cmd, Finding, Lines } from '@/features/site/developers/Pieces';
import { More } from '@/features/site/developers/Parts';
import { SURFACE_STATUS, surfaceCta } from '../../lib/marketing-constants';
import { EndedSessionSignIn } from '@shared/components/EndedSessionSignIn';

const DEVELOPER_SURFACE_PLANS = billingPlanCapabilityPlanLabels('developer_surfaces');
const MARKETPLACE = surfaceCta('vscode');
const APPS_SHOWN = 6;

export const metadata = buildMetadata({
  title: 'AI coding agent for the terminal and VS Code',
  description:
    'One coding agent in the agi command line and VS Code: sessions you can resume, sandboxed commands, diffs to review, and your own key or a local model.',
  path: '/agi-code',
});

const APPS = [
  {
    name: 'agi',
    title: 'CLI',
    tagline: 'An agent in your terminal.',
    body: 'A Rust-native developer agent: sessions you can resume and fork, code review, and sandboxed execution. Works offline with local models.',
    install: null,
    capabilities: [
      'Sessions, resume and fork',
      'Sandboxed execution',
      'Hooks, skills and MCP',
      'Privacy modes',
      'Offline with local models',
    ],
    platforms: 'macOS, Linux and Windows',
    status: SURFACE_STATUS.cli,
    href: '/cli',
  },
  {
    name: '@agi',
    title: `${PRODUCT_NAMES.code} for VS Code`,
    tagline: 'IDE-native assistance.',
    body: 'Chat with @agi inside your editor with workspace-scoped context. Choose whether it asks before it edits, see the diff of what a reply changed and hand off to other surfaces explicitly. Available in preview from the Visual Studio Marketplace.',
    install: MARKETPLACE,
    capabilities: [
      '@agi chat participant',
      'Workspace-scoped context',
      'Diff review',
      '/explain, /fix, /tests and /docs',
      'Explicit handoffs',
    ],
    platforms: 'VS Code',
    status: SURFACE_STATUS.vscode,
    href: '/vscode-extension',
  },
] as const;

const START: readonly StartQuestion[] = [
  {
    id: 'route',
    question: 'Where should the model run?',
    options: [
      {
        id: 'local',
        name: 'On this computer',
        detail: 'Through Ollama, offline after setup.',
        flags: '--provider ollama',
      },
      {
        id: 'key',
        name: 'With my own key',
        detail: 'Straight to a provider, on your bill.',
        flags: '--provider anthropic',
      },
      {
        id: 'cloud',
        name: 'In the cloud',
        detail: 'On your AGI account. Public alpha.',
        flags: '',
      },
    ],
  },
  {
    id: 'mode',
    question: 'How much may it do alone?',
    options: [
      {
        id: 'default',
        name: 'Ask me first',
        detail: 'The default. File edits wait for your answer.',
        flags: '',
      },
      {
        id: 'plan',
        name: 'Plan only',
        detail: 'It writes a plan before it changes a file.',
        flags: '--permission-mode plan',
      },
      {
        id: 'auto',
        name: 'Edit and run what is safe',
        detail:
          'A second model checks other ordinary steps. It can stop them or ask you. You are asked about the rest, and about all of them with a local model.',
        flags: '--permission-mode auto',
      },
    ],
  },
  {
    id: 'place',
    question: 'Which files may it touch?',
    options: [
      { id: 'here', name: 'This folder', detail: 'It works where you start it.', flags: '' },
      {
        id: 'worktree',
        name: 'Its own git worktree',
        detail: 'Parallel sessions never edit the same files.',
        flags: '--worktree',
      },
    ],
  },
];

export default function AgiCodePage() {
  return (
    <SitePage>
      <EndedSessionSignIn />
      <section aria-labelledby="agi-code-hero-title">
        <div className={`s-wrap ${styles['opening']}`}>
          <h1 className="s-hero s-arrive" id="agi-code-hero-title">
            One coding agent for your terminal and your editor
          </h1>
          <div className="s-arrive" style={{ '--s-i': 1 } as React.CSSProperties}>
            <p className="s-lead">
              It reads your repository, edits files, runs tests in a sandbox and shows the diff.
              Start a session in the terminal and pick it up in VS Code.
            </p>
          </div>
        </div>
        <div className="s-arrive" style={{ '--s-i': 2 } as React.CSSProperties}>
          <RunStrip frames={RUN_FRAMES} label="One run, step by step" />
        </div>
      </section>

      <section className={styles['start']} aria-labelledby="agi-fl-dev-title-local-first">
        <div className="s-wrap">
          <div className={styles['startHead']}>
            <h2 className="s-h1" id="agi-fl-dev-title-local-first">
              Works offline and routes on your rules.{' '}
              <span className="s-tone">Set the rules, copy the command.</span>
            </h2>
          </div>
          <StartCommand binary="agi" questions={START} />
          <div className={styles['startMore']}>
            <More href="/local">How Local mode works</More>
            <More href="/byok">How provider keys work</More>
            <More href="/get-started">Get started</More>
          </div>
          <p className={styles['startNote']}>
            {`Cloud is in public alpha and included with ${DEVELOPER_SURFACE_PLANS} on these two surfaces.`}
          </p>
        </div>
      </section>

      <section className="s-wrap s-chapter" aria-labelledby="agi-surfaces-title">
        <div className={styles['pairHead']}>
          <h2 className="s-h1" id="agi-surfaces-title">
            Two developer surfaces with one workflow
          </h2>
          <p>
            The same agent and the same permission model, and you can always see where your work
            runs.
          </p>
        </div>
        <div className={styles['pair']}>
          {APPS.map((app) => (
            <div key={app.name} className={styles['app']}>
              <p className={styles['name']}>{app.name}</p>
              <h3 className="s-h2">
                <Link href={app.href}>{app.title}</Link>
              </h3>
              <p>
                {app.tagline} {app.body}
              </p>
              <ul role="list">
                {app.capabilities.map((capability) => (
                  <li key={capability}>{capability}</li>
                ))}
              </ul>
              <small>
                {app.platforms}. {app.status}.
              </small>
              <div className={styles['appLinks']}>
                {app.install ? (
                  <Action href={app.install.href} size="small">
                    {app.install.label}
                  </Action>
                ) : null}
                <More href={app.href}>
                  {app.href === '/cli' ? 'See the CLI' : 'See the VS Code extension'}
                </More>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="s-mist s-chapter" aria-labelledby="agi-fl-cap-title">
        <div className="s-wrap">
          <h2 className={`s-h1 ${styles['doesTitle']}`} id="agi-fl-cap-title">
            What the agent does
          </h2>
          <div className={`s-boxes ${styles['boxes']}`}>
            <Box
              name="Code review"
              href="/cli"
              className={styles['tall']}
              words="agi review reads your diff and returns severity-ranked findings with file and line references, before you commit."
            >
              <Lines>
                <Cmd>agi review --base main</Cmd>
                <Finding severity="MAJOR" at="src/greet.ts:2">
                  An empty name returns a greeting that ends in a comma.
                </Finding>
                <Finding severity="MINOR" at="src/greet.test.ts:1">
                  No test covers an empty or blank name.
                </Finding>
                <Finding severity="MINOR" at="src/index.ts:8">
                  The result is built twice in one request.
                </Finding>
              </Lines>
            </Box>
            <Box
              name="Resume and fork sessions"
              whole
              href="/cli"
              className={styles['half']}
              words="Pick a session back up where you left it, or branch from a chosen turn with agi session fork without losing the original."
            >
              <Lines>
                <Branch />
              </Lines>
            </Box>
            <Box
              name="Sandboxed execution"
              whole
              href="/cli"
              className={styles['half']}
              words="On macOS and Linux, commands run inside an OS sandbox with network access denied by default; in Ask mode, sensitive actions wait for your approval."
            >
              <Lines>
                <Cmd>agi sandbox pnpm test</Cmd>
                <Chips items={['Seatbelt on macOS', 'bubblewrap on Linux']} />
              </Lines>
            </Box>
            <Box
              name="Hooks and skills"
              whole
              href="/cli"
              className={styles['third']}
              words="Run your own commands on agent lifecycle events, and package repeatable workflows as skills."
            >
              <Lines>
                <Chips
                  raised="PostToolUse"
                  items={['SessionStart', 'PreToolUse', 'PostToolUse', 'SessionEnd', '/skills']}
                />
              </Lines>
            </Box>
            <Box
              name="MCP servers"
              whole
              href="/integrations"
              className={styles['third']}
              words="Connect local MCP servers as stdio processes and call their tools mid-session, behind the same permission model."
            >
              <ul className={`s-chips ${styles['apps']}`}>
                {CONNECTED_APPS.slice(0, APPS_SHOWN).map((app) => (
                  <li key={app.id} className="s-chip" data-raised="">
                    <AppMark mark={app.mark} />
                    {app.name}
                  </li>
                ))}
              </ul>
            </Box>
            <Box
              name="Privacy modes"
              whole
              href="/local"
              className={styles['third']}
              words="Pin the trust boundary per project. Local work stays local. Any other route is explicit and labeled."
            >
              <Lines>
                <AccessLine access="Local">on this computer</AccessLine>
                <AccessLine access="Your key">to your provider</AccessLine>
              </Lines>
            </Box>
          </div>
        </div>
      </section>
    </SitePage>
  );
}
