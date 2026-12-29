# AGI Code: one name, four programs

Status: Current
Owner: CLI lead, with the desktop, web and VS Code surface leads
Last updated: 2026-12-26

"AGI Code" is the product name for coding with an agent (`PRODUCT_NAMES.code` in
`packages/contracts/types/src/product-names.ts`). Four different programs carry that name or run
its work. They keep sessions in different places and follow different plan rules, so a bug report
or a requirement that says only "AGI Code" is not yet complete. This page says which program is
which.

It owns the map between the four. It does not own what each one does in detail:

| Question                                                 | Owner                                                                                           |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| What the CLI does, its commands and sandbox              | `knowledge-base/30-surfaces/cli.md`, `apps/cli/README.md`                                       |
| What the VS Code extension does                          | `knowledge-base/30-surfaces/vscode.md`                                                          |
| How AGI Desktop holds the AGI Code window apart          | [desktop.md](desktop.md#agi-code-view)                                                          |
| What the cloud sessions still lack                       | `docs/specs/agi-code-cloud-parity/spec.md`                                                      |
| What a coding session must do                            | `docs/product/requirements.md`, sections 12 and 13                                              |
| Why the app was built from T3 Code, and the plan choices | [the decision record of 2026-12-24](../decisions/2026-12-24-agi-code-redesign-and-own-plans.md) |
| What a plan includes                                     | `docs/product/commercial.md`, `packages/contracts/types/src/billing-catalog.ts`                 |
| How a phone steers a session                             | [remote-control.md](remote-control.md) (Coming soon, refused by the server)                     |

## The four programs

| Program               | Where a person meets it                                                              | What runs the agent                                    | Where it runs                                      | Code                                                                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------ | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Web cloud sessions    | `/code` on the website; the same screens in the Desktop window; the phone app's Code | Our server, or a coding CLI started in the sandbox     | A cloud sandbox (E2B), never the person's computer | `apps/web/features/code`, `apps/web/app/api/code`, `apps/web/lib/services` (files that start with `cloud-code-`), `apps/web/lib/e2b` |
| The AGI Code window   | The Code tab of AGI Desktop, after a person turns it on                              | The AGI Code server, which starts `agi acp` by default | The person's computer                              | Shell side: `apps/desktop/electron/agiCode`. The app and its server are a separate project, not in this repository                   |
| The CLI agent, `agi`  | A terminal; and unseen, inside the other local programs                              | Itself. It is the engine of every local session        | The person's computer                              | `apps/cli`                                                                                                                           |
| The VS Code extension | The AGI Code panel in VS Code                                                        | `agi app-server`, one per workspace folder             | The machine that holds the workspace               | `apps/extension-vscode`                                                                                                              |

Two things sit between these and cause most of the confusion:

- **AGI Desktop's Code tab has two faces.** With the AGI Code window off, or in an app that does not
  carry it, the tab shows the hosted screens of `apps/web/features/code`. Those screens list cloud
  sessions, and in Desktop also local sessions that the bundled `agi` runs
  (`apps/desktop/electron/runtime/developerSessionService.ts`). With the window on, the separate
  app fills the Desktop window instead, and the hosted screens stay reachable for earlier sessions from
  Settings, in the group Code.
  `apps/web/features/code/CodeTab.tsx` makes the choice.
- **Zed and JetBrains use `agi acp` too.** They speak the Agent Client Protocol, an open protocol
  between an editor and an agent program
  ([protocol overview](https://agentclientprotocol.com/protocol/v1/overview), read 2026-12-26). They
  are clients of the CLI, not a fifth program (`apps/cli/README.md`, "Zed and JetBrains").

## How they connect

```mermaid
flowchart LR
  subgraph computer["The person's computer"]
    term["Terminal"]
    vsc["VS Code extension"]
    hosted["Desktop Code tab, hosted screens"]
    win["AGI Code window"]
    zed["Zed, JetBrains"]
    srv["AGI Code server (separate project)"]
    cli["agi: the CLI agent"]
    store[("CLI sessions, ~/.agiworkforce")]
    own[("AGI Code threads, ~/.agi-code")]
    term --> cli
    vsc -->|"agi app-server, JSON lines"| cli
    hosted -->|"agi app-server, through the desktop shell"| cli
    zed -->|"agi acp"| cli
    win --> srv
    srv -->|"agi acp"| cli
    srv --> own
    cli --> store
  end
  subgraph cloud["AGI servers"]
    code["/api/code"]
    llm["/api/llm/v1, /api/chat/sync"]
    db[("Neon: cloud_code tables")]
    box["E2B sandbox"]
    code --> db
    code --> box
  end
  web["Website, phone"] --> code
  hosted -->|"cloud sessions"| code
  cli -->|"Cloud models, account copy"| llm
```

- `agi app-server` is the typed thread and turn protocol. The contract is
  `crates/agiworkforce-protocol` in Rust and `packages/contracts/local-runtime/src/developer-sessions.ts`
  in TypeScript.
- `agi acp` puts the Agent Client Protocol in front of the same session host
  (`apps/cli/src/app_server/acp.rs`): an ACP session is a CLI thread and a prompt is a turn.
- `packages/contracts/local-runtime/src/agi-code.ts` is all the hosted page may ask of the AGI Code
  window: show it, hide it, open a thread, or press one of the buttons on its waiting screen.

## Where a model runs, and the plan rule

A session runs in one of these places, and the label says which.

| Place              | Which programs                                            | AGI plan needed                                                |
| ------------------ | --------------------------------------------------------- | -------------------------------------------------------------- |
| Local              | CLI, VS Code, Desktop local sessions, the AGI Code window | None                                                           |
| Your key           | The same                                                  | None. The maker of the model bills the person                  |
| Cloud, local agent | The same, signed in to an AGI account                     | A plan with `developer_surfaces`: Premium and up               |
| Cloud session      | Website, hosted Code tab, phone                           | A plan for which `planIncludesAgiCode` is true: Premium and up |
| Your plan          | The AGI Code window only. **Planned** (D-2026-12-24-03)   | None: the default the founder was told of, and can change      |

The two Cloud rows reach the same plans today by two different rules in
`packages/contracts/types/src/billing-catalog.ts`. `developer_surfaces` is a capability, and the model
gateway enforces it for a request that proves it comes from the CLI
(`apps/web/app/api/llm/v1/chat/completions/lib/request-surface.ts`). `planIncludesAgiCode` looks at the
plan's sandboxes and its daily budget for a coding agent, and
`apps/web/lib/services/cloud-code-session-service.ts` enforces it. A plan change has to look at both.

- D-2026-12-24-04 keeps AGI plan use in AGI Code at Premium and up, on Desktop and in the browser.
- Credits bought on Free do not open AGI Code (D-2026-12-24-06, `CREDIT_OPEN_CAPABILITIES`).
- Whether Free should get Cloud in the CLI and VS Code is founder question 18 in
  `audit/decisions/open-questions.md`. Today it does not.
- Clients show the rule before a person writes a task, but they never decide it. The mirrors are
  `apps/cli/src/plans.rs`, `apps/web/features/code/local-code.ts` (`managedLocalModelsIncluded`) and
  `apps/extension-vscode/src/features/model-picker/modelConstants.ts`.

**Your plan** means a plan the person already pays another company for, such as Claude or Gemini. The
decision says that AGI would run that company's own unmodified agent on the person's computer, and the
person would sign in on that company's page. AGI would never see the password or token. Nothing of it
is built in this repository, and the AGI Code build that the test steps describe offers only the AGI
agent (`docs/qa/agi-code/settings-agents-and-models.md`). It waits for the companies' terms and
answers; `docs/research/subscription-agents-in-agi-code-2026-12-24.md` holds what was read.

**Credentials.** The CLI keeps the AGI sign-in and provider keys in the operating system's credential
store (`apps/cli/src/auth.rs`). VS Code keeps its own editor session in `SecretStorage`. The AGI Code
window and the hosted page never receive either. A cloud session gets short-lived repository access.
Its models are reached through our proxy (`apps/web/lib/e2b/provider-proxy.ts`), so no provider key of
ours enters the sandbox; a coding CLI the proxy does not cover runs only on a key the person supplies
for it (`harnessNeedsUserCredential` in `apps/web/lib/e2b/templates.ts`).

## Where sessions live, and who can see them

| Session                                | Kept in                                                                                       | Also visible in                                                                        |
| -------------------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| CLI, VS Code, Desktop local, `agi acp` | `~/.agiworkforce/managed_sessions` (`apps/cli/src/sessions.rs`), or under `AGIWORKFORCE_HOME` | One another, for the same folder on the same computer                                  |
| The same, when it runs on Cloud        | The same, plus a copy of its messages in the account                                          | The chat history on the website and the other signed-in apps                           |
| Web cloud session                      | `cloud_code_sessions` and the tables beside it, in Neon                                       | Every signed-in Code screen; `agi code list`; open ones in the chat History of VS Code |
| AGI Code window                        | `~/.agi-code`, or `AGI_CODE_HOME`; shared with the AGI Code app                               | That app. A thread its `agi` agent ran is also a CLI session                           |

Five facts to know before you change any of this:

1. **A Cloud session of the CLI is copied to the account after every turn.** `sync_to_account` in
   `apps/cli/src/agent/mod.rs` pushes it to `/api/chat/sync`. VS Code and Desktop local sessions run the
   same path. Local and Your key sessions are never sent. Requirements CLI-SYNC-001, VS-SYNC-001 and
   DT-CODE-003 say no developer session appears in account history without a handoff, so code and
   requirement disagree. Which is right is an open product question, recorded in section 25 of
   `docs/product/requirements.md`. Do not "fix" either side before it is answered.
2. **A rewind on a Cloud session also removes the messages from the account.** Implemented on main,
   not released: the published CLI 0.0.1 cuts only the local copy, and VS Code and Desktop already say
   that the account is cleared, so `MINIMUM_SUPPORTED_RUNTIME_VERSION` has to be raised to the first
   release with it before either app ships (`audit/blockers/14-desktop-and-vscode-need-unpublished-cli.md`).
   - A turn is matched to its account message by who said it and in what words, never by its place in
     the chat (`apps/cli/src/platform/runtime/account_copy.rs`). A message changed on the website since
     then stays.
   - What still has to leave is written to `cloud/removals.json` in the CLI's folder, per account: the
     ids of the messages and a fingerprint, never their text. It goes on after a restart. At most
     `REMOVALS_PER_SYNC` messages go at a time, because they count against the account's limit on
     message changes (`apps/cli/src/cloud/removals.rs`).
   - What a sync has to say, for example that a legal hold kept a message, is printed in the terminal
     only (`CLI-ACCOUNT-NOTICES-TERMINAL-ONLY-01`). Two cases left by chats that 0.0.1 rewound are in
     `CLI-FIRST-RELEASE-REWIND-REMAINDERS-01`.
3. **DT-CODE-002 is not settled for the AGI Code window.** The requirement says that AGI Code sessions
   are the same sessions the CLI and VS Code see. For the hosted Code tab the code does that. For the
   window it is only partly true: the CLI can resume a session it served over ACP by its id, but the
   window keeps its own list of threads and does not import earlier ones. Unknown: whether a session
   started in the CLI can be opened in the window, and what is meant to happen to a thread run by
   another company's agent, which is never a CLI session. A run on one computer in both directions,
   and a decision about the second case, would settle it.
4. **A Cloud chat goes on in one account, and keeps what that account last said of it.** Implemented on
   main, not released: the published CLI 0.0.1 does not have it. The session file holds the account as a
   digest, whether the account shows the chat, and in which project (`AccountAnswer` in
   `apps/cli/src/platform/runtime/account_copy.rs`).
   - A chat begun in one account is not saved to another one the person signs in to later, even if it
     never reached the first. The way out is a copy, which belongs to the account that runs it: `/fork`
     in the terminal, "Continue in a copy" in VS Code.
   - A chat that somebody moved to another project on the website, or took out of one, stays there. One
     deleted there is not made again. One renamed there keeps that name, and still goes into its
     project.
   - `ThreadSummary.accountStanding` tells a client that opens or reads a thread when the account does not
     show it, or does not keep it in the project the turn asked for. `thread/list` leaves it out. VS Code
     shows it and Desktop does not yet (`CLI-ACCOUNT-NOTICES-TERMINAL-ONLY-01`).
   - What the model then gets of the project is in
     [memory-and-context.md](memory-and-context.md#an-account-project-in-a-coding-chat).
5. **The sandbox of a web cloud session holds the only copy of work that was not pushed.** Implemented on
   main, not deployed.
   - The sandbox is kept for `SANDBOX_MAX_AGE_MS` (24 hours) after the last use, running or paused
     (`apps/web/lib/e2b/reclaim-schedule.ts`, `apps/web/lib/e2b/reclaim.ts`). Then it is deleted with what
     was not pushed, and the transcript stays. The paused sandbox of an ordinary chat goes earlier
     (`PAUSED_SANDBOX_MAX_AGE_MS`).
   - It is never removed to make room for another sandbox (`evictColdestPausedSandbox` in
     `apps/web/lib/e2b/runtime.ts`). When the plan's sandboxes are all in use, a new session is refused, and
     closing an earlier one frees a place (`apps/web/lib/services/cloud-code-session-service.ts`).
   - A command, a cell or a file that fails keeps the session open (`releaseSessionAfterError` in
     `cloud-code-session-service.ts`). Among errors, only a sandbox that is gone ends it.
   - The website says the limit in the Changes panel. The phone and VS Code do not yet
     (`MOBILE-CODE-SESSION-KEEP-LIMIT-NOT-SHOWN-01`), and nothing warns a person before the work goes
     (`WEB-CODE-IDLE-WORK-DELETED-24H-01`).

**Moving work across.** Nothing moves between the computer and the cloud by itself, apart from the
account copy above. `agi code handoff` continues a local session in a new cloud session, and
`agi code start` sends a new task. Both list what will leave the computer and ask, unless the person
passes `--yes`. The other direction, `agi resume --teleport`, brings a cloud session's branch and history
down (`apps/cli/src/cloud/code_teleport.rs`). VS Code can also continue a chat in the cloud
(`apps/extension-vscode/src/features/cloud-tasks/continueInCloud.ts`). The server half is
`apps/web/app/api/code/sessions/handoff/route.ts`.

## Permissions

| Program                | What asks                                                                                                                                                                                                                                                                                                                                                                   |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Every local session    | The CLI decides. Modes are Plan, Ask first, Edit and run and Bypass permissions (`DEVELOPER_AGENT_MODE_LABELS`). Commands run in the operating system's sandbox on macOS and Linux; Windows has none (`apps/cli/README.md`)                                                                                                                                                 |
| VS Code                | The same, plus Edit automatically, which edits by itself and asks before every command. The question shows the change itself. What a reply wrote is then marked in the editor with Keep and Undo (`agentEditMarks.ts`), and the newest reply's changes can be undone as a whole from the checkpoint of that turn (`turnFiles.ts`). An untrusted workspace starts no runtime |
| Desktop hosted screens | The same, plus the shell: folders are approved in Desktop, and a command is confirmed in a native dialog ([desktop-local-runtime.md](desktop-local-runtime.md))                                                                                                                                                                                                             |
| AGI Code window        | Its own server and its own folder approvals. Folders allowed in Desktop do not count there. Its agent opens an untrusted folder restricted and asks in a form (`apps/cli/src/app_server/acp_trust.rs`)                                                                                                                                                                      |
| Web cloud session      | The server sorts each command into safe, needs approval or denied (`CommandRisk` in `apps/web/lib/services/cloud-code-agent-tools.ts`). The person picks a network level, `CLOUD_CODE_NETWORK_ACCESS` in `packages/contracts/types/src/cloud-code.ts`                                                                                                                       |

What each local mode does without asking (`mode_words` in `apps/cli/src/app_server/acp_options.rs`, and
the descriptions in `packages/contracts/local-runtime/src/developer-session.ts`):

| Mode               | Runs without asking                                                                                                                                                                                           | Asks                                                                                                                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan               | Reading                                                                                                                                                                                                       | Changes nothing                                                                                                                                                                   |
| Ask first          | Reading, commands classified as safe (`SAFE_COMMANDS` in `apps/cli/src/safety/dangerous_commands.rs` and the rules beside it, such as `ls`, `grep` and `git status`), and commands the person already allowed | Each edit, every other command, and a fetch from a website not yet allowed                                                                                                        |
| Edit and run       | Ordinary edits in the workspace, and the same commands as Ask first                                                                                                                                           | Other commands, a command that reads outside the workspace or reads a file that may hold secrets, changes to git hooks or MCP servers, and a fetch from a website not yet allowed |
| Bypass permissions | Everything, git hooks and MCP servers included. It must be turned on and confirmed                                                                                                                            | Nothing                                                                                                                                                                           |

Per tool: [agent-runtime.md](agent-runtime.md), "Approve and run".

The CLI starts in Ask first and VS Code in Edit and run (`agentMode` in
`apps/extension-vscode/src/platform/config.ts`). A Desktop session with no mode of its own starts in Ask first. In
every mode a short list of destructive commands is refused. That check is a last line and not a wall: some
spellings pass it (`CLI-NEVER-RUN-FLOOR-SPELLINGS-01`), so the sandbox is the real limit.

## State of each, 2026-12-26

| Program                          | State                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web cloud sessions               | Implemented on main. The rebuilt session page (PR 737) is not deployed; production serves the page from before it. Partially implemented against Claude's level: saved environments cannot start a session (`WEB-CODE-ENVIRONMENT-SETUP-UNUSED-01`), and turns that outlive a web request are off unless an environment switch is set (`areDurableCodeTurnsEnabled`; its production value is unknown) |
| Desktop Code tab, hosted screens | Implemented on main. AGI Desktop has never been released (`audit/blockers/38-desktop-public-release.md`)                                                                                                                                                                                                                                                                                              |
| AGI Code window                  | Implemented on main, switched off. A build can carry the server program, no released app does, and without it the setting does not appear                                                                                                                                                                                                                                                             |
| CLI                              | 0.0.1 is published. The source is newer and not released; `audit/blockers/14-desktop-and-vscode-need-unpublished-cli.md` says what waits on it                                                                                                                                                                                                                                                        |
| VS Code extension                | Preview 0.0.1 was put on the Marketplace by hand. The source, 0.0.2, is not released and wants a newer CLI first                                                                                                                                                                                                                                                                                      |
| Your plan                        | Planned                                                                                                                                                                                                                                                                                                                                                                                               |
| AGI Code in a browser            | Planned. It waits for a cost decision ([desktop.md, Not done](desktop.md#not-done))                                                                                                                                                                                                                                                                                                                   |

Labels a visitor sees are `SURFACE_STATUS` in `apps/web/lib/surface-status.ts`. A label is not a
result: look in `audit/ledger/verification-records.jsonl` for what has been seen working.

## The AGI Code project

The app and server behind the window are built from T3 Code, an MIT-licensed project, with our agent,
name and accounts (D-2026-12-24-02). Rules a new engineer needs:

- **It lives outside this repository** and has no home on GitHub yet (`docs/MAC_STUDIO_SETUP.md`,
  section 3). Until it has one, there is no pull request, no CI and no second copy to rely on.
- **Take upstream code as it is.** Write new code only where the maker's trademark policy, another
  company's terms, our trust boundaries or our own agent and accounts need it, and record why.
- **The MIT notice stays** with the code and in `THIRD_PARTY_LICENSES.md`. Some parts of the hosted
  screens come from the same source and are listed there.
- **It stays closed source** (D-2026-12-24-07).
- **Only the shell's side is here.** A change to the window's own screens is made in that project; a
  change to how Desktop starts, signs in, shows or stops it is made in `apps/desktop/electron/agiCode`.

## Which program is this bug about?

Ask where the person was and what the header said. Then:

| What was reported                                                                          | Program                               | Start in                                                                                     |
| ------------------------------------------------------------------------------------------ | ------------------------------------- | -------------------------------------------------------------------------------------------- |
| `/code` in a browser, a sandbox, a repository clone or a pull request that failed          | Web cloud sessions                    | `apps/web/lib/services/cloud-code-session-service.ts`                                        |
| A cloud session stops after some minutes                                                   | Web cloud sessions                    | `apps/web/lib/services/cloud-code-turn-budget.ts`, `WEB-CODE-TURN-DISCONNECT-RECOVERY-01`    |
| Desktop Code tab, a session on "this computer", panes, terminal                            | Desktop hosted screens over the CLI   | `apps/web/features/code/components/LocalSessionPanel.tsx`, then `developerSessionService.ts` |
| "AGI Code is open in another app", a blank Code view, a pairing page, a view over a dialog | AGI Code window, shell side           | `apps/desktop/electron/agiCode`                                                              |
| A thread, a setting or a diff inside that view                                             | AGI Code window, its own project      | The separate project; test steps in `docs/qa/agi-code`                                       |
| The agent answered wrongly, ran or refused a command, ignored instructions, an MCP server  | The CLI, whichever window showed it   | `apps/cli/src/agent`, `apps/cli/src/safety`, `apps/cli/src/mcp`                              |
| A VS Code panel, diff, status bar or command                                               | VS Code extension                     | `apps/extension-vscode/src/features/sidebar-webview`                                         |
| "Instructions only" in VS Code, or a coding chat without the files of its project          | The CLI's account copy                | `apps/cli/src/platform/runtime/account_copy.rs`, then `turnAccountContext.ts`                |
| It happens in Zed or a JetBrains editor                                                    | The CLI's ACP side                    | `apps/cli/src/app_server/acp.rs`                                                             |
| "Your plan does not include" on Cloud                                                      | The plan rules above                  | `packages/contracts/types/src/billing-catalog.ts`; check which of the two rules spoke        |
| A phone shows or steers a session on a computer                                            | Remote Control, which is not released | [remote-control.md](remote-control.md)                                                       |

If the same fault shows in the terminal, it belongs to the CLI. Trying `agi` in the same folder is the
quickest way to split the two. VS Code turns reach the server labelled `cli`
(`CLI-SURFACE-LABEL-VSCODE-01`), so server logs cannot tell the two apart.

## What can go wrong

- **The CLI is missing or too old.** VS Code and Desktop need at least
  `MINIMUM_SUPPORTED_RUNTIME_VERSION` (`packages/contracts/types/src/developer-session-versioning.ts`).
  Desktop bundles its own `agi`; VS Code uses the one on the machine. With a CLI that does not offer
  `cloudProjectInstructions`, such as 0.0.1, VS Code puts the instructions of an account project in the
  message and cannot say when its files were left out (`VSCODE-OLDER-CLI-PROJECT-FILES-UNSAID-01`).
- **Two programs own the AGI Code data folder.** Only one server may use `~/.agi-code` at a time. The
  tab then says that the other app has it open.
- **A request is cut while a cloud turn runs.** The page can offer Retry for a turn that still runs on
  the server (`WEB-CODE-TURN-DISCONNECT-RECOVERY-01`).
- **The sandbox provider is down or its limit is reached.** Cloud sessions cannot run; local sessions
  are not affected. An open cloud session keeps its files meanwhile, up to the time in the section above.

## How it is tested

| Part                     | Automated                                                                                                                                                                | Steps by hand                               |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------- |
| Web cloud and hosted tab | `apps/web/features/code/CloudCodePage.test.tsx`, `apps/web/features/code/CodeTab.test.tsx`, `apps/web/lib/services/cloud-code-session-service.test.ts`                   | `docs/qa/code`                              |
| CLI session host and ACP | `apps/cli/tests/app_server_stdio.rs`, `apps/cli/tests/developer_session_host.rs`, `apps/cli/tests/acp_folder_trust.rs`                                                   | `docs/qa/cli`                               |
| VS Code                  | `apps/extension-vscode/src/__tests__`                                                                                                                                    | `docs/qa/vscode`                            |
| AGI Code window          | `apps/desktop/electron/agiCode/__tests__/serverProcess.test.ts`, `codeView.test.ts` and `accountConnection.test.ts` beside it; `agi-code-acceptance.mjs` for a built app | `docs/qa/desktop/windows-tabs-and-panes.md` |
| Inside the window        | In the separate project                                                                                                                                                  | `docs/qa/agi-code`                          |

To run the window from source, give the path of the server program in `AGI_DESKTOP_CODE_SERVER`
(`apps/desktop/.env.example`). A stand-in server for shell work is described in
`docs/qa/desktop/windows-tabs-and-panes.md`. No recorded run shows the window in a signed app, or a
cloud session through to a pull request on a deployed build.

## Related documents

- [overview.md](overview.md) and [trust-boundaries.md](trust-boundaries.md): the two continuity domains
  and what may cross between them.
- [agent-runtime.md](agent-runtime.md): how an agent turn is built, on every surface.
- `knowledge-base/40-systems/sync-and-continuity.md`: how chat history is copied between apps.
- `docs/runbooks/cli-release.md`, `docs/runbooks/vscode-marketplace-publish.md`,
  `docs/runbooks/desktop-electron-macos-release.md`: how each program is released.
