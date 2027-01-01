/**
 * What `agi <command> -h` prints for the commands /cli introduces, taken from the argument
 * definitions in apps/cli/src/lib.rs. The four options every command shares are listed once.
 * `cli-help.test.ts` reads those definitions and fails when a line here falls behind them.
 */
export interface CliHelp {
  readonly name: string;
  readonly about: string;
  readonly usage: string;
  readonly commands?: readonly HelpLine[];
  readonly args?: readonly HelpLine[];
  readonly options?: readonly HelpLine[];
}

export type HelpLine = readonly [term: string, help: string];

export const CLI_SHARED_OPTIONS = [
  '-C, --repo <PATH>',
  '--plain',
  '--screen-reader',
  '-h, --help',
] as const;

export const CLI_HELP: readonly CliHelp[] = [
  {
    name: 'exec',
    about: 'Run non-interactively (alias: e)',
    usage: 'agi exec [OPTIONS] <PROMPT>',
    args: [['<PROMPT>', '']],
    options: [
      ['-m, --model <MODEL>', ''],
      [
        '--provider <PROVIDER>',
        "Provider override (e.g. ollama, anthropic, openai). Falls back to the top-level --provider, then config. Required to run a local model or one on your own key that isn't the configured default",
      ],
      [
        '--full-auto',
        'Run every tool without asking, commands and file edits included. Use it only in a folder the run may change',
      ],
      ['--json', 'Print the result as JSON'],
      [
        '--json-events',
        'Emit machine-readable JSONL agent events on stdout, one per line; the same stream as `agi --json-events "<prompt>"`',
      ],
    ],
  },
  {
    name: 'review',
    about: 'Non-interactive code review',
    usage: 'agi review [OPTIONS] [PROMPT]',
    args: [['[PROMPT]', '']],
    options: [
      ['--base <BASE>', ''],
      ['--commit <COMMIT>', ''],
      [
        '--pr <PULL_REQUEST>',
        'Review a hosted pull request by number, URL or branch, read with the GitHub CLI',
      ],
      ['--post', 'Post the review to the pull request as a comment'],
      ['-m, --model <MODEL>', ''],
    ],
  },
  {
    name: 'apply',
    about: 'Apply latest diff as git patch (alias: a)',
    usage: 'agi apply [OPTIONS] [SESSION_ID]',
    args: [['[SESSION_ID]', '']],
    options: [['--file <FILE>', '']],
  },
  {
    name: 'sandbox',
    about: 'Run commands inside a sandbox',
    usage: 'agi sandbox [OPTIONS] [COMMAND]...',
    args: [['[COMMAND]...', '']],
    options: [['--full-auto', '']],
  },
  {
    name: 'mcp-server',
    about: "Run as MCP server (stdio), exposing the CLI's file, shell, git and LSP tools",
    usage: 'agi mcp-server [OPTIONS]',
  },
  {
    name: 'app-server',
    about: 'Run app server for IDE integration',
    usage: 'agi app-server [OPTIONS]',
    options: [
      ['--account-only', 'Serve account operations without opening a coding workspace'],
      [
        '--workspace-consent <DIRECTORY>',
        'Canonical folder explicitly approved by a native host for this stdio process. Does not save trust or change tool approval and sandbox policies',
      ],
      [
        '--workspace-consent-at-ms <WORKSPACE_CONSENT_AT_MS>',
        'Original native folder decision time; restarting the CLI must not renew consent',
      ],
      [
        '--listen <LISTEN>',
        "Transport: `stdio`, `ws`, or a WebSocket bind address such as `127.0.0.1:8788`. A WebSocket requires its bearer token in AGI_APP_SERVER_TOKEN; no argument carries it, since other local users can list a process's arguments [default: stdio]",
      ],
      [
        '--allow-public-listen',
        'Permit a non-loopback WebSocket bind after network controls are configured',
      ],
      [
        '--allowed-origin <ALLOWED_ORIGIN>',
        'Browser origin allowed to open the WebSocket; repeat for multiple origins',
      ],
      [
        '--allow-query-token',
        'Accept `?token=` for browser clients, which then get a read-only connection: they cannot start turns, answer approvals or change settings. URLs are logged, so the URL carries AGI_APP_SERVER_READ_ONLY_TOKEN, a separate credential that is read-only wherever it is presented; AGI_APP_SERVER_TOKEN is never accepted in a URL',
      ],
      ['--no-memory', 'Run without saved memory: sessions neither read memories nor save new ones'],
    ],
  },
  {
    name: 'resume',
    about: 'Continue previous session, from this device or from your account',
    usage: 'agi resume [OPTIONS] [SESSION_ID]',
    args: [['[SESSION_ID]', '']],
    options: [
      ['--cloud', 'Resolve the id against your AGI account rather than this device'],
      [
        '--teleport',
        "Bring a cloud Code session here: check out its branch in this repository and continue it with its history. Without an id, pick one of this repository's open sessions",
      ],
    ],
  },
  {
    name: 'fork',
    about: 'Fork a previous session',
    usage: 'agi fork [OPTIONS] <SESSION_ID>',
    args: [['<SESSION_ID>', '']],
  },
  {
    name: 'session',
    about: 'Inspect or branch sessions (replay)',
    usage: 'agi session [OPTIONS] <COMMAND>',
    commands: [
      ['list', 'List sessions, with pinned sessions first'],
      ['pin', 'Pin a session to the top of the resume list'],
      ['unpin', 'Return a pinned session to its usual position'],
      ['show', 'Show the turn-by-turn transcript of a session'],
      ['fork', 'Fork a session at a specific turn into a new named session'],
      ['archive', 'Archive a session (hidden from active listings, kept on disk)'],
      ['unarchive', 'Unarchive a previously archived session'],
      ['delete', "Permanently delete a session from this computer. This can't be undone"],
    ],
  },
  {
    name: 'plugin',
    about: 'Manage plugins',
    usage: 'agi plugin [OPTIONS] <COMMAND>',
    commands: [
      ['list', 'List installed plugins'],
      ['install', 'Install a plugin'],
      ['info', "Show one installed plugin's publisher, signature, version, links and source"],
      ['login', 'Sign in to the remote connections an installed plugin bundles'],
      [
        'configure',
        "Show or change an installed plugin's settings. With no KEY=VALUE pairs at a terminal, asks for each setting in turn",
      ],
      ['remove', 'Remove a plugin you installed'],
      ['enable', 'Turn an installed plugin back on'],
      ['disable', 'Turn an installed plugin off without removing it'],
      ['update', 'Update a plugin installed from git to its latest commit'],
      ['digest', 'Print the `sha256:<hex>` digest that `plugin install --integrity` checks'],
      ['sign', "Sign a plugin directory with a publisher's Ed25519 key"],
    ],
  },
  {
    name: 'history',
    about: 'Browse session history, on this device and in your account',
    usage: 'agi history [OPTIONS] [COMMAND]',
    commands: [
      [
        'delete',
        'Delete a conversation from your AGI account. You can restore it for 30 days from Recently deleted on the web',
      ],
    ],
    options: [
      ['--limit <LIMIT>', 'Maximum number of sessions to display [default: 20]'],
      ['--cloud', 'Show only the conversations stored in your AGI account'],
      [
        '--project <PROJECT>',
        'Show only the account conversations filed under this project (id or name)',
      ],
    ],
  },
  {
    name: 'login',
    about: 'Sign in to your AGI account, or store a provider API key',
    usage: 'agi login [OPTIONS] [PROVIDER]',
    args: [
      [
        '[PROVIDER]',
        'Omit for your AGI account; name a provider (anthropic, openai, google, …) to enter its API key under Your Key',
      ],
    ],
  },
  {
    name: 'auth-status',
    about: 'Show authentication status for all configured providers',
    usage: 'agi auth-status [OPTIONS]',
  },
  {
    name: 'init',
    about: 'Initialize ~/.agiworkforce/ directory structure and project registration',
    usage: 'agi init [OPTIONS]',
  },
  {
    name: 'onboarding',
    about: 'Run the first-run onboarding wizard again',
    usage: 'agi onboarding [OPTIONS]',
  },
];
