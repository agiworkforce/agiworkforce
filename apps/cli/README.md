# AGI CLI

Status: Current
Owner role: CLI lead
Last updated: 2026-12-26
Kind: app
Criticality: high

## Purpose

> Beyond one model. Beyond one surface. AGI in your hands.

The terminal-native AI coding agent that doesn't surprise you.

```
$ agi
                    ┌──────────────────── ▮ in 1.2k · out 0 · $0.011 · ctx 4% ┐
 AGI CLI v0.0.1 │ catalog-selected-model │ provider │ main │ 4% ctx
└─────────────────────────────────────────────────────────────────────────────┘
```

Multi-model. Cost-aware. Replayable. Built in Rust. The CLI for teams that
ship CI/CD with AI in the loop. How it compares with other coding CLIs is kept,
with dated evidence, in `docs/product/competitive-guidance.md`, not here.

## Install

```bash
curl -fsSL https://agiworkforce.com/install.sh | bash
```

This is the only published install route; there is no npm package, Homebrew
tap or native Windows installer. Release 0.0.1 (tag `v-cli-0.0.1`) was published on 2026-11-21, and the site offers the CLI as Available now (D-2026-12-01-11). The source is newer: fixes to the
never-run check and to the command sandbox are on main and in no release yet, so read
`audit/blockers/14-desktop-and-vscode-need-unpublished-cli.md` before promoting 0.0.1.
The installer stops with "No signed AGI CLI release is published yet" only when the agiworkforce.com release feed reports none. Pass
`--version X.Y.Z` to install a specific release, `--install-dir DIR` to choose
the folder and `--no-modify-path` to leave your shell profile alone. Builds are
published for macOS (Apple silicon and Intel), Linux with glibc (x64 and
arm64; Alpine and other musl systems are not supported) and Windows (x64 and
arm64). The release process is in `docs/runbooks/cli-release.md`.

The installer downloads the release archive for your platform from our download address,
verifies the release's signed checksum manifest with `openssl`, checks the
archive's SHA-256 against it, and installs `agi` to `~/.agi/bin`. It refuses
anything it cannot verify, and stops with a message when no signed release is
published. Windows needs Git Bash, MSYS2, Cygwin or WSL to run it. `agi update`
compares this build against the newest release. `agi update --install` does not
run the shell installer: it downloads the release archive for your platform,
verifies the signed checksum manifest against the key built into this `agi`,
checks the archive's SHA-256, checks that the new build reports the version the
release feed named and that it is newer than the running one, and replaces the
`agi` it runs from, after you confirm (or pass `--yes`). It runs `openssl` and
`tar` only from `PATH` folders outside the project and temporary folders a
sandboxed command can write, and stops if it finds none there. It does not replace a running `agi` on Windows or inside AGI
Desktop; on Windows, close `agi` and run the installer above from Git Bash or WSL.
AGI Desktop ships its own copy of `agi` for local coding sessions, so
the desktop app needs no separate install.

To build from source instead:

```bash
cargo install --path apps/cli --bin agi
```

Then sign in to your AGI account, or add your own provider key:

```bash
agi login            # AGI account (device code in the browser)
agi login anthropic  # your own provider key
agi auth-status      # confirm
```

To use another AGI deployment, such as one you run on this computer, set
`AGIWORKFORCE_API_BASE` to its address. Sign-in goes there too, unless
`AGI_AUTH_BASE` names another base, which ends in `/api`. `agi login` stops at an
address it does not trust instead of signing you in elsewhere.

`agi` is the primary command. `agiworkforce` remains available as a backward-compatible alias.

### Runtime requirement: sandbox backend

Sandboxed command execution shells out to an OS sandbox binary, and there is no
in-process fallback.

| Platform | Required binary           | Install                                                                                                            |
| -------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Linux    | `bwrap` (bubblewrap)      | `sudo apt install bubblewrap` · `sudo dnf install bubblewrap` · `sudo pacman -S bubblewrap` · `apk add bubblewrap` |
| macOS    | `sandbox-exec` (Seatbelt) | ships with macOS                                                                                                   |
| Windows  | none                      | sandboxed exec unsupported                                                                                         |

Without it, `run_command` refuses to execute and `agi doctor` reports
`sandbox.os` as a warning with the install command. `--no-sandbox` runs
unsandboxed and is the only supported way to proceed without the backend.

### Sandbox defaults

- Your own hooks, and stdio MCP servers named in a project's `.mcp.json` or
  `mcp.json` or by a project's plugin, run sandboxed: they read anywhere but
  write only to the workspace and a private scratch folder, which is removed
  when the hook or server exits. A filesystem server's chosen folders are
  writable too. Sandboxed MCP servers keep internet access but not services
  on this computer; `"allowLocalNetwork": true` in a server's entry lets them
  reach loopback addresses and local sockets.
- Sandboxed hooks and servers share one package cache (npm, uv, pip,
  corepack, pre-commit and `XDG_CACHE_HOME`) in your own private temp folder,
  so `npx` and `uvx` download a package once rather than on every start. Only
  sandboxed programs use it; your own `~/.npm` and other caches are never
  written, and nothing outside the sandbox reads this one.
- Sandboxed hooks and sandboxed stdio servers cannot read credential
  locations such as `~/.ssh` and `~/.aws`, or the entries in
  `~/.agiworkforce` that hold keys, tokens, your conversations or copies of
  your files: `auth.json`, `secrets/`, `config.toml`, `hooks.json`,
  `mcp.json`, `.mcp.json`, `mcp-oauth.json`, `history.txt`, `conversations/`,
  `managed_sessions/`, `managed_session_metadata/` and `interrupted-saves/`.
  Scripts and servers kept elsewhere in `~/.agiworkforce` still run. Set
  `"sandbox": false` to run one unsandboxed.
- Stdio MCP servers in your own `~/.agiworkforce/.mcp.json` or `mcp.json`, or
  from a plugin you installed, run unsandboxed and start in the CLI config
  folder, not the project. `"sandbox": true` in the entry runs one sandboxed,
  and `"cwd": "project"` starts it in the project folder instead.
- A project's own MCP server, and any server from a project's plugin,
  starts only once you approve its exact launch in that folder. A project's
  own server starts in the project folder, sandboxed or not; a plugin's
  server outside the sandbox starts in the CLI config folder.
  `"sandbox": false` in a project server's entry, or at the top level of
  `~/.agiworkforce/hooks.json`, runs it unsandboxed. For a project server
  either setting, or `"cwd"`, changes the launch, so the CLI asks for
  approval again.
- An unsandboxed server that fails to start in the config folder says so:
  give its entry absolute paths, or set `"cwd": "project"`.
- A hook blocks the action by printing `{"decision": "block"}` or exiting
  with code 2 (its stderr is the reason); any other non-zero exit is shown and
  the action continues. A blocking hook that cannot run at all, because the
  sandbox refused it or it could not start, blocks, and so does one that runs
  out of time; the CLI says the hook timed out and the action was stopped. A
  non-blocking hook that runs out of time is shown and the action continues.
  Every hook failure is
  shown once a session, and a sandboxed hook or server that fails says it ran
  in the sandbox and how to opt out.
- A `Stop` hook runs when the agent has answered and is about to stop, and a
  `SubagentStop` hook when a subagent or teammate is. A block sends that agent
  back to work with the reason, at most 8 times in a row without a tool being
  used; a hook that fails or runs out of time does not. A subagent that ended
  without an answer is told to its hook once, with the reason in `message`. An
  answer given before a hook asked for more is kept: if the agent then fails or
  runs out of time, whoever started it gets that answer and the reason.
- Unsandboxed servers and hooks find programs only on a `PATH` without the
  folders a sandboxed command can write, so a `npx` or `node` left in a
  project's `.venv/bin` or `node_modules/.bin` never runs in their place.
- On Windows there is no sandbox, so every server and hook runs with your full
  user rights, and the approval prompt for a project server says so.
- `AGIWORKFORCE_SANDBOX_MCP=0` and `AGIWORKFORCE_SANDBOX_HOOKS=0` (or `false`,
  `off`, `no`) turn the sandbox off for all servers or hooks. Any other value
  leaves it on. A managed sandbox policy overrides all of these.
- In a trusted project a sandboxed command, and a hook, inherit the
  environment the session was started with, tokens included, as in Codex CLI.
  `AGIWORKFORCE_SANDBOX_FILTER_ENV=1` leaves out the variables whose names say
  they hold a credential, such as `GITHUB_TOKEN`, and
  `AGIWORKFORCE_SANDBOX_PASS_ENV=GITHUB_TOKEN,NPM_TOKEN` passes the ones you
  name through that filter. `AGIWORKFORCE_SANDBOX_SCRUB_ENV=1` gives commands
  only a short list (`PATH`, `HOME`, locale, terminal), which an untrusted
  project and a managed policy get in any case.
- Started in your home folder, `/`, or a folder above home, commands run in and
  write to `~/.agiworkforce/agent-workspace` instead, and the first command
  result says so.
- Network git (clone, fetch, pull, push) never waits on a prompt. When your
  effective `core.sshCommand`, includes and `includeIf` counted, is plain
  `ssh`, it runs with `BatchMode=yes`; any other command you set is left as it
  is. A key that needs a passphrase, or a host not yet in `known_hosts`, then
  fails with a hint: load the key with `ssh-add`, or connect once from a
  terminal.

### Add a custom provider

Drop a `[providers.<name>]` block into `~/.agiworkforce/config.toml` to wire up
any OpenAI-compatible endpoint (OpenRouter, NVIDIA NIM, Groq, Together,
Fireworks, etc.):

```toml
[providers.openrouter]
base_url = "https://openrouter.ai/api/v1"
api_key_env = "OPENROUTER_API_KEY"

[providers.groq]
base_url = "https://api.groq.com/openai/v1"
api_key_env = "GROQ_API_KEY"
```

`/chat/completions` is added to a `base_url` that does not end in it. An
address must be `https://`, or `http://` on this computer, without a user name
or password in it.

### Run a model by its name

The model catalog lists no models for NVIDIA NIM, Perplexity and Ollama Cloud.
With your key for one of them (`agi login nvidia`, or its key variable) you run
any model it serves by the name it gives it:

```bash
agi --model nvidia/<vendor>/<model> "..."
agi --model perplexity/<model> "..."
agi --model ollama-cloud/<model> "..."
```

The same names work in `/model`, `agi exec`, `agi models set` and as a choice in
an editor. NVIDIA NIM and Ollama Cloud list their models for your key, so
`/model`, `agi models list` and the editor offer that list; for Perplexity you
type the name. The CLI does not know the tools, context size or price of such a
model and says so. It offers its tools, and when the provider refuses them it
runs the turn without them. A name the provider does not know gets the
provider's own refusal. A name that OpenRouter lists too, such as
`perplexity/<model>`, goes to the provider when its key is here and to
OpenRouter otherwise.

### Send a built-in provider to an address of yours

A company gateway or a proxy on this computer that speaks a provider's own
protocol goes under that provider's name. Every request with that provider's
key then goes there: chats, sub-agents, background runs, editor sessions,
speech to text (OpenAI) and the model list (OpenRouter).

```toml
[providers.anthropic]
base_url = "https://gateway.example.com/anthropic"
```

| Provider                                                                                           | Write                        | What the CLI adds                              |
| -------------------------------------------------------------------------------------------------- | ---------------------------- | ---------------------------------------------- |
| `anthropic`                                                                                        | `https://<host>[/<path>]`    | `/v1/messages`                                 |
| `google`                                                                                           | `https://<host>[/<path>]`    | `/v1beta/models/<model>:streamGenerateContent` |
| `openai`, `xai`, `deepseek`, `qwen`, `moonshot`, `minimax`, `openrouter`, `nvidia`, `ollama-cloud` | `https://<host>[/<path>]/v1` | `/chat/completions`                            |
| `zhipu`                                                                                            | `https://<host>[/<path>]/v4` | `/chat/completions`                            |
| `perplexity`                                                                                       | `https://<host>[/<path>]`    | `/chat/completions`                            |

The version may be left out, a slash at the end does not matter, and the whole
request address (`.../v1/messages`, `.../chat/completions`) works too, which is
the form for a gateway that has no version in its address.
Without `api_key_env` the provider's usual key variable is used. An address
that cannot be followed stops the run before anything is sent and names the
form; a server with another protocol, or OpenAI's Responses API only, goes
under a name of its own instead, for any OpenAI-compatible server. `agi doctor`
checks the addresses and the status line shows them, as in
`Anthropic via gateway.example.com`. It stays a "Your key" chat, on an address
on this computer too, because the key and the text go to a program the CLI
knows nothing about. AGI Cloud (`agiworkforce`) has no address to set, and
`ollama` and `lmstudio` accept only an address on this computer.

A project's own `.agiworkforce/config.toml` can ask for this as well. The CLI
then asks you once per project, provider, address and key, on this computer
too when a key would go there, and leaves the entry out until you agree. A run
without a terminal cannot ask, so it leaves the entry out.

## The four differentiators

### 1. Live Cost HUD

Top-right of the TUI shows running tokens-in / out / cache / `$` and context %.
Color-shifts grey → orange (≥70 % ctx) → red (≥90 % ctx). Pricing comes from
the shared `models.json` catalog, never hardcoded.

```bash
agi        # interactive TUI; HUD lives top-right
```

### 2. Typed JSON event stream

Every lifecycle event becomes one JSONL object on stdout, `Spawning`,
`ReadyForPrompt`, `RunningTool`, `ToolResult`, `MessageDelta`, `TurnUsage`,
`FallbackTriggered`, `Finished`, `Error`. Every error carries a stable
machine-readable `kind` (`api_rate_limit`, `auth_expired`, `network`, …) and
a runbook hint.

```bash
agi --json-events exec "explain main.rs" | jq -c .
agi exec --json-events "explain main.rs" | jq -c .   # the same stream
agi --json-events "explain main.rs" | jq -c .        # a one-shot prompt too
```

### 3. Multi-model fallback chain

Pass a comma-separated `-m` to wire a fallback. If the primary returns 429,
network, 5xx, or stream-disconnect, the next model takes over, provider
auto-switched, banner flashed, JSON event emitted.

```bash
agi -m "<primary-model>,<fallback-model>,<local-model>" "refactor main.rs"
```

### 4. Session replay / fork

Every session is persisted under `~/.agiworkforce/managed_sessions/`.
List, inspect, and fork from any turn. `--at-turn N` counts your prompts from
0 and keeps everything that answered prompt N, tool calls included:

```bash
agi session list
agi session show <id>
agi session fork <id> --at-turn 2 --as refactor-alt
agi --resume refactor-alt
```

Pinned sessions appear first in `agi session list` and the interactive
`/resume` picker. Use the session ID from the list to change its pin.

```bash
agi session pin <id>
agi session unpin <id>
```

`-c` (also `--continue`) picks up the newest session started in this project,
archived ones left out, in the interactive interface and with `--print` or
`agi "<prompt>"` alike. `--session-id <uuid>` starts a new session under that id,
so `--resume <id>` and `agi session show <id>` find it; an id already in use is
refused. Ctrl-C during `agi exec`, `--print` or `agi "<prompt>"` stops the
turn and every command it started, saves the session so it resumes cleanly, and
exits with status 130.

### 5. Use in scripts

When its output goes to another program or a file, `agi "<prompt>"` prints the
answer as the model wrote it; in a terminal it is formatted. A wrong value ends
with one sentence that names what is allowed and exit code 2, before anything is
sent. `--max-budget-usd` stops a run once it has spent that many US dollars.
`--max-turns` stops one after that many rounds of tool calls; if the model still
had work to do, the run prints what it has, says so and exits with status 1.
`--worktree <name>` runs in a git worktree of the folder, and a worktree of a
trusted folder is trusted, so it needs no question.

## Output styles

Three baked-in (`default`, `explanatory`, `learning`) plus user overrides
from `~/.agiworkforce/output-styles/<name>.md`:

```
/output-style                # list + show active
/output-style explanatory    # switch on the fly
```

When changed from the CLI, `output_style` and `privacy_mode` are persisted in
the project `.agiworkforce/config.toml` under `[ui]`, so the boundary and style
load automatically in later sessions for that repo.

## Slash commands (selected)

```
/cost           Show session credit usage by model
/output-style   Switch output style
/fallback       Show current fallback chain
/replay         How to fork from an earlier turn
/insights       JSONL event log for this session
/model <id>     Switch model
/status         Session info (model, tokens, mode)
/context        Context window usage
/doctor        Show local diagnostics inside the current session
/clear          Clear conversation, keep system prompt
/attach <path>  Stage an image on the next message (`list`, `remove [n|all]`)
/hooks          List hooks; `add <event> <command>`, `remove <event> <index>`
/effort <level> Set reasoning effort (none, minimal, low, medium, high, xhigh, max)
/review [level] [scope]
                Review your changes; a level sets the depth, otherwise the session effort does
/exit           Quit
```

Return runs exactly what you typed when it is a command or an alias of one, such
as `/quit` or `/bg`. A row of the `/` list is marked only when Return would run it.

Typing `@` in the composer opens a fuzzy file picker over the workspace, filtered
by `.gitignore`. Enter inserts the path, and on send the file's contents reach the
model as the same `<file path="…">` block `--file` builds. A trusted workspace
inlines the contents; an untrusted one sends only the path. An `@image.png`
mention stages the image instead, as `/attach` and Ctrl+V (clipboard bitmap) do.

Custom commands can be added as markdown files under `.agiworkforce/commands`
or `~/.agiworkforce/commands`. Nested files become namespaced commands, so
`.agiworkforce/commands/review/security.md` runs as `/review:security`.
Command bodies support `$ARGUMENTS` and `$1` through `$9`; imported Claude
commands under `~/.agiworkforce/prompts/claude` and compatibility
`.claude/commands` roots are also recognized.

Connected MCP servers that support prompts expose them as
`/mcp:<server>:<prompt>`. Arguments can be passed as `name=value` pairs; if a
prompt has one required argument, plain trailing text is assigned to it.

Agent definitions live in `.agiworkforce/agents/` and `~/.agiworkforce/agents/`.
Use `/agents`, `/agents show <name>`, `/agents create <name> [--global]`, and
`/agents validate` to manage them from either REPL or TUI mode.

Skills use progressive disclosure. Put either a flat markdown file in
`.agiworkforce/skills/` or the canonical `<skill-name>/SKILL.md` directory
layout there (global skills use `~/.agiworkforce/skills/`). The system prompt
receives metadata only; the model calls the read-only `Skill` tool to list or
load one exact installed skill, making activation visible in the tool stream.
Project skills remain consent-gated. Optional dependencies can be declared in
frontmatter without exposing secret values:

```markdown
---
name: release-check
description: Verify a release before publishing it
env_vars: [RELEASE_SIGNING_KEY]
tools: [read_file, run_command]
---
```

The loader refuses activation while a declared environment variable or tool is
missing. Skill content is treated as untrusted reference guidance and cannot
override system, privacy, approval, or tool-safety policy.

## Subcommands

```
agi help
```

Lists subcommands including `exec`, `review`, `apply`, `sandbox`, `mcp-server`,
`app-server`, `acp`, `resume`, `fork`, `session`, `history`, `login`, `logout`,
`auth-status`, `doctor`, `init`, `onboarding`, `features`, `execpolicy`,
`models`, `usage`, `plans`, `plugin`, `sync`, `marketplace`, `hooks`, `licenses`, and `ecosystem`. Managed-cloud
models use the normal model/session path after the explicit privacy handoff.
`agi code` works with cloud Code sessions, which run in a sandbox on AGI's
servers: it starts one, hands a local session over after a review, lists and
opens them, and answers their approvals. `agi resume --teleport` brings one down.

Managed Cloud in the CLI needs a plan that includes "Cloud in the CLI and VS
Code"; `agi plans` lists which plans do, from a table that
`pnpm check:protocol-types` keeps equal to the billing catalog. Accounts on other plans, and expired or unpaid ones, fail closed
on this surface. Local mode and your own key need no plan. Account commands (`usage`,
`invite`, `library`, `projects`, `council` and the rest) run only in Managed mode and
refuse in Local and Your key mode before any request. Billing, Team administration,
connector setup and Enterprise sales live in the Web control plane so every
AGI client consumes one account and policy source.

```bash
agi doctor
agi doctor --json

agi mcp list                       # every registered server
agi mcp get <name>                 # one server, from the same rows list prints
agi mcp login <name>               # authorize a remote server over OAuth
agi mcp logout <name>              # forget its stored token

agi hooks list
agi hooks add PreToolUse "echo before every tool"
agi hooks remove PreToolUse 1

agi council "Which of these two designs is safer?"   # several models, one answer; asks first
git diff | agi council "Is this change safe?" --stdin --yes   # sends the diff along with the question
agi council follow <id>            # follow it again; Ctrl-C never stops the council
agi council resume <id> --limit 40 # raise its limit, in the unit it is shown in, and go on
agi council stop <id>              # asks first: answers still being written stay unfinished

agi licenses                       # open-source notices for the crates this tool includes
```

`agi council` is very high cost. It shows who takes part and what it usually and
at most uses, as a share of your week or in credits, before it starts. In a
script it needs `--yes`; `--json` prints the finished council as JSON. Standard
input is read only when the question is left out or `-`, or with `--stdin`.

`agi licenses` prints the copyright and license text of every Rust crate in the
release binary. The text is generated from the release targets' dependency
tree into `assets/THIRD_PARTY_NOTICES.txt`; after changing dependencies run
`node apps/cli/scripts/generate-third-party-notices.mjs` and commit the result
(`--check` fails when the file is stale).

### Zed and JetBrains (agent client protocol)

`agi acp` serves the Agent Client Protocol on stdio. The editor starts the
process in the project folder and talks to it over stdin and stdout; nothing
listens on the network and approvals appear in the editor.

The editor can choose, as ACP session options, the model (grouped by maker, with
where it runs: Cloud, Your key or Local), its reasoning effort where the model
has one, and the permission mode: Plan, Ask first (the default) or Edit and run.
Bypass permissions is offered only when the editor starts `agi` with
`--allow-dangerously-skip-permissions`. A choice applies to the next message. A
model that runs somewhere else can be chosen until the first message; after it,
a new session is needed, so what was said does not leave where it was said.

An editor that keeps the session id can go on with a session after either
program restarts (`session/resume`). It continues in the same folder and in the
same place, and a restricted session stays restricted. A session without a
message is not kept.

In a folder you have not trusted, the session opens restricted: commands are off
and the folder's instructions, hooks, MCP servers and permission rules are not
loaded. At your first message `agi` asks whether you trust the folder, in an ACP
form. It never uses a permission request for this, because some editors approve
those by themselves. An editor that draws no forms keeps the session restricted;
run `agi init` in the folder and start a new session to trust it.

A folder is trusted for itself: a `.git` that points at a repository you trust
borrows nothing from it, and only a worktree that repository registered shares
its trust. Trust goes with the path, so a folder someone puts at a trusted path,
or at that of a deleted worktree still registered, counts as the one you trusted. In a restricted folder git works with the folder's hooks off, and is
off altogether when the folder's git data belongs to another folder. The agent
can save memory for that folder only.

Every form carries `_meta["com.agiworkforce/form"].askedBy`: `host` for a
question from `agi` itself, `agent` for one the model wrote. A client should
label the second kind, because the model chooses its words. `agi` also turns down
a question that asks for a password or a key in plain English. That is a
best-effort help against mistakes, not a protection: the label is.

Zed: add the agent to `settings.json`, then pick it in the Agent Panel.

```json
"agent_servers": { "AGI": { "type": "custom", "command": "agi", "args": ["acp"], "env": {} } }
```

JetBrains IDEs: in AI Chat choose Add Custom Agent, then add the agent to
`~/.jetbrains/acp.json` with the full path to `agi`.

```json
"agent_servers": { "AGI": { "command": "/full/path/to/agi", "args": ["acp"], "env": {} } }
```

## Architecture

- `agi app-server` is the canonical local developer-session runtime used by
  AGI Code for VS Code and the local sessions of AGI Desktop. Both the default stdio transport
  and authenticated WebSocket transport run the same typed thread/turn
  protocol and full agent engine; the CLI owns persistence, tool/MCP execution,
  streaming, approval round-trips, cancellation, model resolution, and
  workspace isolation while clients own presentation and context selection.
  WebSocket mode requires its bearer token in `AGI_APP_SERVER_TOKEN`; no
  argument carries it, because other local users can list a process's
  arguments, and auth tokens are never printed. `--allow-query-token` also
  needs `AGI_APP_SERVER_READ_ONLY_TOKEN`, a separate secret that opens only
  read-only connections; the owner token is never accepted in a URL.
- CLI, VS Code and Desktop local sessions share `~/.agiworkforce/managed_sessions/`.
  A Local or Your key session stays on this computer. A session on Managed Cloud
  is also copied to the account's chat history after each turn (`sync_to_account`
  in `apps/cli/src/agent/mod.rs`), where the website and the other signed-in apps
  show it. Which programs share what is in `docs/architecture/agi-code.md`.
  App-server reads never expose
  the internal system prompt, and cross-workspace read/fork/archive operations
  fail closed.
- MCP discovery starts asynchronously so a stalled project MCP server cannot
  freeze thread creation. Clients receive `mcp/loading`, `mcp/ready`, or
  `mcp/unavailable` status notifications for that local thread.
- Rust workspace with shared protocol, model-registry, sandbox, MCP, and runtime
  crates used by `apps/cli` and the Tauri backend. Build the primary binary with
  `cargo build --release -p agiworkforce-cli --bin agi`.
- TUI: ratatui + crossterm. The live module set is guarded by the repository
  module-reachability check.
- Sandboxing: Linux (bubblewrap) and macOS (Seatbelt); Windows has no
  sandbox.
- MCP: 3 transports shipped (stdio, SSE, Streamable HTTP with optional OAuth).
- Hooks: 35 events (`ALL_EVENTS` in `apps/cli/src/features/hooks/hooks.rs`);
  Claude Code names such as `BeforeToolUse` map to the canonical `PreToolUse`.
- Catalog-driven provider routes through AGI-owned adapters and user-defined
  endpoints registered through `~/.agiworkforce/config.toml`.
- Models loaded from `models.json` (no hardcoded model IDs anywhere).

## License

Proprietary. AGI CLI is part of the AGI Workforce platform; the
whole platform is proprietary, not open source. See the root `THIRD_PARTY_LICENSES.md` for
third-party attribution.
