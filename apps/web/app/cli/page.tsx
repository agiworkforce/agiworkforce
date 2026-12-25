import { buildMetadata } from '@/lib/seo/metadata';
import { billingPlanCapabilityPlanLabels, PRODUCT_NAMES } from '@agiworkforce/types';
import { Action } from '@/features/site/components/Action';
import { Box } from '@/features/site/components/Box';
import { Reveal } from '@/features/site/components/Reveal';
import { SitePage } from '@/features/site/components/SitePage';
import { Slate } from '@/features/site/components/Slate';
import { ApprovalSession } from '@/features/site/developers/cli/ApprovalSession';
import { CLI_HELP } from '@/features/site/developers/cli/cli-help';
import { HelpDesk } from '@/features/site/developers/cli/HelpDesk';
import { Chips, Cmd, JsonEvent, Lines } from '@/features/site/developers/Pieces';
import { EnterpriseAccess, More } from '@/features/site/developers/Parts';
import { Row, StatusLine, Term, type Access } from '@/features/site/developers/Term';
import styles from '@/features/site/developers/cli/cli.module.css';
import { CliInstallCommand, CliReleaseProvider, CliReleaseStatus } from './CliInstallCommand';

export const metadata = buildMetadata({
  title: 'AI coding CLI: own API key or local model',
  description:
    'agi is a coding agent for the terminal on macOS, Linux and Windows. Run it on your own API key or a local Ollama or LM Studio model, with sandboxed commands.',
  path: '/cli',
});

const DEVELOPER_SURFACE_PLANS = billingPlanCapabilityPlanLabels('developer_surfaces');

const ROUTES: readonly {
  access: Access;
  title: string;
  body: string;
  points: readonly string[];
  cta: { href: string; label: string };
}[] = [
  {
    access: 'Local',
    title: 'Offline with local models',
    body: 'Point agi at Ollama or LM Studio and work entirely on your machine.',
    points: [
      'Local sessions never silently leave your device',
      'Session journals live under ~/.agiworkforce/',
      'No account required',
    ],
    cta: { href: '/local', label: 'How Local mode works' },
  },
  {
    access: 'Your key',
    title: 'Your provider keys and your billing',
    body: 'Run agi login anthropic, or any other provider, and paste your key. A bare agi login signs in to your AGI account instead.',
    points: [
      'The built-in providers, plus custom OpenAI-compatible endpoints',
      'Traffic goes directly to your provider',
      '/continue-with-your-key is an explicit, visible step',
      'agi auth-status shows every configured provider',
    ],
    cta: { href: '/byok', label: 'How provider keys work' },
  },
  {
    access: 'Cloud',
    title: 'Cloud compute in public alpha',
    body: 'Cloud execution from the CLI is public alpha, part of the higher paid plans, and still fails closed without an explicit route.',
    points: [
      `Cloud is included with ${DEVELOPER_SURFACE_PLANS}; upgrades start from the pricing page`,
      'No agi cloud command: managed runs use the normal model path',
      'Clear labels before anything routes to cloud',
      'Usage metered and transparent',
    ],
    cta: { href: '/get-started', label: 'Get started' },
  },
];

export default function CliPage() {
  return (
    <CliReleaseProvider>
      <SitePage>
        <section aria-labelledby="agi-fl-cli-hero-title">
          <div className={`s-wrap ${styles['opening']}`}>
            <h1 className={`s-hero ${styles['title']}`} id="agi-fl-cli-hero-title">
              <span className="s-arrive-line">An AI coding agent</span>{' '}
              <span className="s-arrive-line" style={{ '--s-i': 1 } as React.CSSProperties}>
                for your terminal
              </span>
            </h1>
            <div
              className={`${styles['pitch']} s-arrive`}
              style={{ '--s-i': 1 } as React.CSSProperties}
            >
              <p className="s-lead">
                agi reads your repository, edits files, runs commands in a sandbox and shows you the
                diff. Use your own API key, or a model on your computer through Ollama or LM Studio.
              </p>
              <div className="s-actions">
                <Action href="/download#cli-downloads" arrow>
                  Check availability
                </Action>
                <Action href="/agi-code" kind="line">
                  Explore Code
                </Action>
              </div>
            </div>
          </div>
          <div
            className="s-wrap s-wrap--full s-arrive"
            style={{ '--s-i': 2 } as React.CSSProperties}
          >
            <ApprovalSession
              home={PRODUCT_NAMES.cli}
              label={`Authored example of the ${PRODUCT_NAMES.cli} in a terminal`}
            />
            <Slate
              end={
                <>
                  {PRODUCT_NAMES.cli} · <CliReleaseStatus />
                </>
              }
            >
              It asks before it changes a file. Answer it with the arrow keys, a letter or a click;
              this session is an example.
            </Slate>
          </div>
        </section>

        <section className="s-wrap s-chapter" aria-labelledby="agi-fl-cli-subcommands-title">
          <div className={styles['head']}>
            <Reveal as="h2" className="s-h1" id="agi-fl-cli-subcommands-title">
              One binary with {CLI_HELP.length} core subcommands.{' '}
              <span className="s-tone">Read the help before you install.</span>
            </Reveal>
          </div>
          <HelpDesk label="Subcommands" />
        </section>

        <section className={styles['sandbox']} aria-labelledby="agi-fl-dev-title-sandbox">
          <div className={`s-wrap ${styles['sandboxGrid']}`}>
            <div className={styles['sandboxText']}>
              <Reveal as="h2" className="s-h1" id="agi-fl-dev-title-sandbox">
                Risky actions run inside a box
              </Reveal>
              <p>
                On Linux the sandbox is bubblewrap. On macOS it is Seatbelt. Tool execution runs
                inside it by default, riskier actions ask for explicit approval, and turning it off
                is loud: the interface shows a red &ldquo;no sandbox&rdquo; indicator for as long as
                it is off.
              </p>
              <More href="/agi-code">Explore Code</More>
            </div>
            <Reveal>
              <Term label="The sandbox screen of the command line" title="/sandbox">
                <Row>
                  <strong>Sandbox</strong>
                </Row>
                <dl className={styles['facts']}>
                  <div>
                    <dt>Mode:</dt>
                    <dd>contained</dd>
                  </div>
                  <div>
                    <dt>Allowed:</dt>
                    <dd>
                      read-only ops + write_file &amp; edit_file (with confirmation), run_command
                      (with confirmation)
                    </dd>
                  </div>
                  <div>
                    <dt>Blocked:</dt>
                    <dd>apply_patch without confirmation, raw shell beyond cwd</dd>
                  </div>
                  <div>
                    <dt>Set via:</dt>
                    <dd>
                      --permission-mode &lt;auto|approve|skip&gt; at startup, or --no-sandbox to
                      disable OS-level sandbox
                    </dd>
                  </div>
                </dl>
              </Term>
            </Reveal>
          </div>
        </section>

        <section className="s-mist s-chapter" aria-labelledby="agi-fl-cli-manual-title">
          <div className="s-wrap">
            <Reveal
              as="h2"
              className={`s-h1 ${styles['manualTitle']}`}
              id="agi-fl-cli-manual-title"
            >
              A full agent runtime.{' '}
              <span className="s-tone">Everything around the prompt is there too.</span>
            </Reveal>
            <div className={`s-boxes ${styles['boxes']}`}>
              <Box
                name="agi exec for CI"
                className={styles['wide']}
                words="Runs any task non-interactively and streams typed JSON. Every tool call, fallback and turn usage arrives as JSONL your pipeline can parse."
              >
                <Lines>
                  <Cmd>agi exec --json-events &quot;fix the failing test&quot;</Cmd>
                  <JsonEvent event="ready_for_prompt" fields={[['session_id', '"…"']]} />
                  <JsonEvent
                    event="running_tool"
                    fields={[
                      ['session_id', '"…"'],
                      ['name', '"run_command"'],
                    ]}
                  />
                  <JsonEvent
                    event="tool_result"
                    fields={[
                      ['session_id', '"…"'],
                      ['name', '"run_command"'],
                      ['duration_ms', '1412'],
                      ['ok', 'true'],
                    ]}
                  />
                  <JsonEvent
                    event="finished"
                    fields={[
                      ['session_id', '"…"'],
                      ['reason', '"completed"'],
                    ]}
                  />
                </Lines>
              </Box>
              <Box
                name="Resume, fork, replay"
                whole
                className={styles['narrow']}
                words="Every session keeps a turn-by-turn journal. Continue it, branch it, or fork any past turn into a new named session."
              >
                <Lines>
                  <Cmd>agi resume</Cmd>
                  <Cmd>agi session show &lt;id&gt;</Cmd>
                  <Cmd>agi session fork &lt;id&gt; --at-turn 2 --as refactor-alt</Cmd>
                </Lines>
              </Box>
              <Box
                name="Hooks, skills and plugins"
                whole
                className={styles['third']}
                words="Lifecycle hooks fire across the session, /skills lists every discovered skill, and slash commands are plain markdown files."
              >
                <Lines>
                  <Chips
                    raised="PreToolUse"
                    items={[
                      'SessionStart',
                      'UserPromptSubmit',
                      'PreToolUse',
                      'PostToolUse',
                      'PreCompact',
                      'SubagentStart',
                      'SessionEnd',
                    ]}
                  />
                </Lines>
              </Box>
              <Box
                name="MCP in both directions"
                whole
                className={styles['third']}
                words="Connect servers with optional OAuth, or expose agi itself to any MCP client."
              >
                <Lines>
                  <Chips items={['stdio', 'SSE', 'Streamable HTTP']} />
                  <Cmd>agi mcp-server</Cmd>
                </Lines>
              </Box>
              <Box
                name="Bring your setup"
                whole
                className={styles['third']}
                words="Imports your settings from Claude Code. Imported commands and prompts are recognised where they already live."
              >
                <Lines>
                  <Cmd>agi migrate --dry-run</Cmd>
                  <Cmd>agi migrate</Cmd>
                </Lines>
              </Box>
              <Box
                name="Live cost"
                whole
                className={styles['narrow']}
                words="The status line shows session tokens, credits and context usage. Credit totals come from the session cost ledger."
              >
                <Lines>
                  <p className={styles['meter']}>
                    <b>42%</b>
                    <span aria-hidden="true">
                      ctx [███<i>░░░░░</i>]
                    </span>
                  </p>
                  <Chips items={['in 1.2K · out 567', 'T3', 'effort:High']} />
                </Lines>
              </Box>
              <Box
                name="Multi-model fallback"
                whole
                className={styles['wide']}
                words="Pass a comma-separated model list and the CLI fails over on rate limits, network errors and stream disconnects, with a visible banner and a JSON event on each switch."
              >
                <Lines>
                  <Cmd>agi -m &quot;&lt;primary&gt;,&lt;fallback&gt;,&lt;local&gt;&quot;</Cmd>
                  <JsonEvent
                    event="fallback_triggered"
                    fields={[
                      ['session_id', '"…"'],
                      ['from', '"<primary>"'],
                      ['to', '"<fallback>"'],
                      ['reason', '"api_rate_limit"'],
                    ]}
                  />
                </Lines>
              </Box>
            </div>
          </div>
        </section>

        <section className={styles['routes']} aria-labelledby="agi-fl-trust-title">
          <div className="s-wrap">
            <div className={styles['routesHead']}>
              <Reveal as="h2" className="s-h1" id="agi-fl-trust-title">
                Local, Your key and Cloud stay separate in the CLI
              </Reveal>
              <p>
                /privacy-mode shows the active trust boundary. A Local session only continues
                elsewhere when you explicitly ask.
              </p>
            </div>
            <ul role="list" className={`s-boxes ${styles['lanes']}`} data-joined="">
              {ROUTES.map((route) => (
                <li key={route.access} className={`s-box ${styles['lane']}`}>
                  <p
                    className={`dark ${styles['laneStatus']}`}
                    data-theme="dark"
                    data-site="window"
                  >
                    <StatusLine access={route.access} hints={false} />
                  </p>
                  <h3 className="s-h3">{route.title}</h3>
                  <p>{route.body}</p>
                  <ul role="list" className={styles['lanePoints']}>
                    {route.points.map((point) => (
                      <li key={point}>{point}</li>
                    ))}
                  </ul>
                  <More href={route.cta.href}>{route.cta.label}</More>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className={styles['install']} aria-labelledby="agi-fl-cli-install-title">
          <div className="s-wrap">
            <h2 className="s-h1" id="agi-fl-cli-install-title">
              Every install is verified.{' '}
              <span className="s-tone">Signature first, then checksum, then the binary.</span>
            </h2>
            <div className={styles['installLine']}>
              <CliInstallCommand />
            </div>
            <div className={styles['installText']}>
              <p>
                agi is built for macOS, Linux and Windows. Its installer checks each release&rsquo;s
                signature and checksum before it installs anything, and the download page shows
                which platforms a signed release covers.
              </p>
              <div className="s-actions">
                <Action href="/download#cli-downloads" kind="line">
                  Check availability
                </Action>
                <EnterpriseAccess />
              </div>
            </div>
          </div>
        </section>
      </SitePage>
    </CliReleaseProvider>
  );
}
