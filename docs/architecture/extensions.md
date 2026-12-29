# Extensions: MCP, connectors, plugins, skills and hooks

Status: Current
Owner: Integrations
Last updated: 2026-12-26

The five ways to add something to AGI Workforce without changing its core code: what each one is,
where it is found, who trusts it, what permission it needs, how it is distributed, and which app
supports it. Everything here was read in the code on the date above and nothing was run for it,
except where a recorded result is named. In the section Connectors, "on main" marks what is not
deployed yet.

This page does not own:

- tool permission, the approval ranks and OAuth scope limits: [security.md](../security/security.md)
  sections 1 and 2;
- connecting a vendor step by step: [connectors-setup.md](../development/connectors-setup.md);
- building and refreshing the web plugin directory:
  [plugins-directory.md](../development/plugins-directory.md);
- how a run uses tools, pauses and recovers: [agent-runtime.md](agent-runtime.md);
- what a skill's scripts may expect in the sandbox:
  [document-skill-runtime.md](../standards/document-skill-runtime.md).

## The five kinds

| Kind       | What it is                                                                        | Can it run code?                                                        |
| ---------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| MCP server | A program that offers tools, files and prompts through the Model Context Protocol | It runs its own code, on its own host or on the person's computer       |
| Connector  | A third-party account the person joined to AGI, most often through an MCP server  | No. We call the vendor for the person                                   |
| Skill      | A folder with a `SKILL.md` file of instructions, and optional files               | Not by itself. The model may run its scripts through a normal code tool |
| Plugin     | A package of skills, commands, agents, hooks and MCP servers                      | Only through the parts inside it                                        |
| Hook       | A command that runs on the person's computer when an event happens                | Yes, always                                                             |

One rule covers all five: **being installed is not permission.** Text from an MCP server, a skill or
a vendor is untrusted data. It cannot grant a tool, change a policy or reach a credential.

## Support in each app

"Hosted" means the app shows the hosted chat, so the server does the work. "Local" means the CLI on
the same computer does it.

| Kind       | Web    | Desktop                               | CLI                                                                 | VS Code                      | Mobile | Chrome                                                           |
| ---------- | ------ | ------------------------------------- | ------------------------------------------------------------------- | ---------------------------- | ------ | ---------------------------------------------------------------- |
| MCP server | Hosted | Hosted chat; Local in coding sessions | Local                                                               | Local, managed from Settings | Hosted | Hosted chat; also tools a website publishes to the browser       |
| Connector  | Hosted | Hosted                                | Listed and disconnected with `agi connectors`; connected on the web | Listed; managed on the web   | Hosted | Used in hosted chat; no connector screen                         |
| Skill      | Hosted | Hosted chat; Local in coding sessions | Local, plus the account's skills copied down                        | Local, managed from Settings | Hosted | Lists the person's own skills and uses one in a chat; no editing |
| Plugin     | Hosted | Hosted chat; Local in coding sessions | Local                                                               | Local, managed from Settings | Hosted | Not implemented                                                  |
| Hook       | None   | Local in coding sessions              | Local                                                               | Local, managed from Settings | None   | None                                                             |

**A server given by its address is switched off on the hosted side.** The code for custom connectors
exists on web and mobile, but `evaluateConnectorPolicyForUser` in
`apps/web/lib/services/connector-policy-gate.ts` refuses every connector ID that is not released, and a
custom one never is. Until `CONNECTOR_RELEASE_STATE` changes, a person's own MCP server works only
through the CLI, VS Code and Desktop coding sessions.

Recorded differences between apps live in `audit/ledger/feature-surface-map.json`. Desktop and VS Code
start the CLI's app server and ask it for `mcp/list`, `skills/list`, `plugins/list` and, in VS Code,
`hooks/list` (`apps/desktop/electron/runtime/developerSessionService.ts`,
`apps/extension-vscode/src/integrations/localRuntimeClient.ts`).

```mermaid
flowchart LR
    H["Hosted chat"] --> G["Tool gate"]
    G --> TS["packages/tools/mcp"]
    TS --> V["Vendor MCP server"]
    D["Desktop coding, VS Code"] --> C["AGI CLI"]
    C --> X["Permission rules, hooks and sandbox"]
    X --> RS["crates/agiworkforce-mcp"]
    RS --> L["MCP server on this computer"]
    RS --> V2["Remote MCP server"]
```

## MCP

### Two clients

| Part              | Hosted client                                                                                 | Native client                                                                                         |
| ----------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Code              | `packages/tools/mcp`, over the official TypeScript SDK                                        | `crates/agiworkforce-mcp`, our own Rust client, used by the CLI (`apps/cli/src/mcp/`)                 |
| Transports        | HTTP or SSE; servers named in our configuration must use HTTPS                                | A local process, HTTP and SSE                                                                         |
| Protocol versions | The SDK negotiates                                                                            | `MODERN_PROTOCOL_VERSION` and `LEGACY_PROTOCOL_VERSIONS` in `crates/agiworkforce-mcp/src/protocol.rs` |
| Credentials       | `apps/web/lib/connectors/`, encrypted, never shown to the model                               | The system keychain on macOS and Windows, a file on Linux (`apps/cli/src/mcp/oauth_store.rs`)         |
| Network rule      | `apps/web/lib/mcp-egress-policy.ts`: public addresses only, and no redirect to another origin | The CLI's own policy, and the sandbox for local servers                                               |

The retained Tauri source has its own wrapper and is not the public Desktop. The CLI can also act as
an MCP server (`agi mcp-server`); read CLI-MCP-SERVER-TOOL-CONFIRMATION-01 before you connect it.

### Discovery and trust

**Hosted.** The server asks each connected server for its tools and adds them to the turn if the plan,
the workspace policy and the person's settings allow it. A failed connection means "unavailable",
not "no tools". A tool in the list still has to pass the gate on every call.

**On the computer.** A project can name MCP servers in `.mcp.json` or `mcp.json`. That file came with
the repository, so naming a server is not consent. `apps/cli/src/mcp/consent.rs` starts a project
server only after the person has approved that exact launch in that folder: the command, its
arguments, its working folder, its network reach and the content of files it runs. A change asks
again. Desktop shows the same request in a native window
(`apps/desktop/electron/runtime/mcpApprovalReview.ts`).

### Three newer MCP features

They work on the hosted client only. The CLI and local MCP on Desktop have none of them (CAP-110 in
`audit/registers/capability-gaps.csv`). Status: Implemented on main (PR 719) and part of the build
production serves. On the hosted side they reach only released connectors. No recorded run shows any of them working in the app from start to finish. The
remaining work and the test record are in the
[MCP runtime upgrade spec](../specs/mcp-runtime-upgrade/README.md).

#### Background tasks

An MCP server may answer a call with a task instead of a result. The turn carries on. It waits for the
task, for a short bounded time, only when the model has nothing else left to do.

```mermaid
sequenceDiagram
    participant L as Tool loop
    participant S as MCP server
    participant D as Postgres
    participant Q as Job queue
    L->>S: call a tool, "I accept tasks"
    S-->>L: task started
    L->>D: record task
    L-->>L: the turn continues
    Q->>S: ask for its state, at the server's pace
    S-->>Q: finished, with a result
    Q->>D: store result
    L->>D: take result at the next step or next turn
    L-->>L: the model reads it as untrusted data
```

- `apps/web/lib/connectors/mcp-background-tasks.ts` owns the rules and limits (`MCP_TASK_*`), and
  `apps/web/lib/connectors/mcp-background-task-jobs.ts` runs the polls. The rows are in
  `mcp_background_tasks` (migration 0486). `GET /api/llm/v1/mcp-tasks` lists a chat's tasks and
  `POST /api/llm/v1/mcp-tasks/[id]/cancel` stops one.
- The task ends when the server finishes it, when the person stops it, disconnects the connector or
  deletes the chat, or when it is lost or too old. We record a cancel first and then tell the server
  once (MCP-TASKS-REMOTE-CANCEL-NO-RETRY-01).
- A result that arrives after the turn waits for the next message in that chat. Starting a turn by
  itself would spend the person's usage without them, and is an open question in
  `audit/decisions/open-questions.md`.
- One task is asked about once at a time, however many workers run, because each poll must win a
  counter in the row. The job queue limits polls for all servers and for one account. Several failures
  in a row end the task as lost.
- A result is claimed by the turn that reads it and released if that turn fails. It is not delivered if
  its connector or tool is no longer allowed. How long tasks and results are kept is in
  `apps/web/lib/connectors/mcp-background-task-retention.ts`.

#### Skills from a server

- A server can publish skills. `offerMcpSkillsToTurn` in
  `apps/web/app/api/llm/v1/chat/completions/lib/mcp-skill-offer.ts` lists their names and
  descriptions as the server's words.
- `apps/web/lib/connectors/mcp-skills.ts` loads a skill only when the turn listed it, and uses a file
  only when its content matches the digest the server declared. Each load asks the server for the
  current entry, so a changed file is a new version.
- Loading one needs the permission a read from that connector needs. Its `allowed-tools` line is
  ignored, its scripts are never run by us, and it can never replace one of our skills.
- While such a skill is in the run, each code run asks the person.

#### Code Mode

- The model may write one JavaScript step that makes several connector reads and returns only what it
  needs. The tool is `run_tool_script` in `apps/web/lib/code-execution/code-mode.ts`.
- It is offered only when the turn already has the code sandbox and at least one connector tool we
  have classified as a read (`offerCodeModeToTurn` in
  `apps/web/app/api/llm/v1/chat/completions/lib/code-mode-offer.ts`).
- Each script gets a new sandbox with no network and no credential. The host makes the calls, and each
  passes the same gate as a direct call. A call that would ask is refused, and the model must make it
  directly.
- Writes, Google user data, and health and bank records cannot be used from a script. Limits are in
  `CODE_MODE_LIMITS`.
- Among the released connectors only Notion has reads we have classified (`CONNECTOR_TOOL_METADATA` in
  `apps/web/app/api/llm/v1/chat/completions/lib/tool-metadata.ts`), so today Code Mode is offered only
  beside Notion.

## Connectors

A connector is an account link, not a kind of tool. The sources and where each credential is kept are
in security.md, section 1.2. In short:

- **Release.** An exact connector ID must be in `SELECTIVELY_RELEASED_CONNECTOR_IDS` in
  `packages/contracts/types/src/connector-release.ts`, or it cannot be connected. An ID joins that
  list after one recorded run from sign-in to tool call. Read the list there; it changes. Release by
  name covers plain chats only: scheduled runs and turns of a named agent are offered no connector
  tools until the general release ([agent-runtime.md](agent-runtime.md)).
- **Setup.** Some vendors need an app registered by us first; others accept a client that registers
  itself. Dynamic registration is deprecated in the MCP specification of 2026-07-28, so prefer a client
  metadata document (`apps/web/lib/connectors/mcp-client-metadata.ts`).
- **Ownership.** A sign-in grant belongs to one person, and a teammate never uses it. A custom connector
  that somebody shares with a workspace is different: it is called with the access its owner saved, also for
  a colleague (`getOrgSharedConnectorRows` in `apps/web/lib/user-connector-tools.ts`). Custom connectors are
  switched off today.
- **API key.** On main, a request with an API key gets no connected app unless it sends
  `connector_tools_enabled: true`, because the key answers whoever its app serves
  (`apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts`).
- **Another account.** On main, signing in again with a different account ends the first one: what the
  person allowed it to do is cleared, only a block stays, and the vendor is asked to revoke its access
  (`releaseReplacedAccount` in `apps/web/lib/connectors/finish-authorization.ts`). When the vendor does not
  name the account, the choices are cleared all the same and nothing is revoked.
- **No answer.** On main, a call that was sent and never answered is reported as unknown, not as failed, and
  the model is told not to repeat it if it sends or changes something (`withUnansweredCallMarked` in
  `apps/web/lib/connectors/call-outcome.ts`).
- **GitHub.** The built-in link is a GitHub App, not an MCP connector. The App acts with its own rights, so
  on main we ask GitHub first whether the person who made the link still has the repository: before a
  private one is read and before any write (`assertLinkedAccountReaches` in `apps/web/lib/github-app.ts`).
  This holds for organizations and for repositories somebody else owns, and it needs migration 0498. A link
  made before that opens public repositories only until it is made again, except on the person's own GitHub
  account when that is on record. An installation has one link, so a colleague cannot open a shared Code
  session that works on one of its repositories (`CODE-TEAM-SHARE-PRIVATE-REPOSITORY-VIEWER-01`).
- **Leaving.** Disconnecting removes the grant, cancels its background tasks and asks the vendor to
  revoke access. The vendor is not asked while another connected app uses the same sign-in client
  (`releaseCapturedConnectorCredentials` in `apps/web/lib/connectors/oauth-access.ts`). What a Google
  connector had returned is taken out of chats and runs too, unless the person has connected again by
  then, and the daily job looks again
  (`apps/web/lib/connectors/google-disconnect-results.ts`); every other connector's results stay with
  the chat.

## Skills

A skill follows the open Agent Skills format: a folder whose `SKILL.md` has a name and a description.
The model sees the name and description first, the body when it asks for it, and other files only when
the body points to them. That keeps unused skills cheap.

| Question                 | Hosted                                                                                                                                                                                                                                                                                                                                                                     | CLI                                                                         |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Where do they come from? | `.agents/skills` in this repository, the person's own skills, installed plugins, connected servers                                                                                                                                                                                                                                                                         | The project, the person's own folder, the account's skills, plugins         |
| Who loads them?          | `apps/web/lib/services/skill-catalog-service.ts` over `packages/tools/skills`                                                                                                                                                                                                                                                                                              | `apps/cli/src/skills.rs`                                                    |
| Which name wins?         | `PRECEDENCE` in `packages/tools/skills/src/merge.ts`; a server's skill is always last                                                                                                                                                                                                                                                                                      | The order in `apps/cli/src/skills.rs`                                       |
| What must be trusted?    | Our own are pinned by content in `skills-lock.json`. Installed and uploaded ones are scanned first: a blocked one is refused, and an upload that needs review asks the person. An installed skill is served only as the bytes that were scanned. Once the model loads one, it counts as outside content for the approval rules (`docs/security/security.md`, section 1.1a) | A project's skills need the person's consent before the model hears of them |

**Our own skills.** `skills-lock.json` pins every folder by a content hash and marks it `product` or
`developer`. Only `product` skills reach customers (`packages/tools/skills/src/audience.ts`). A
developer skill in the product is a defect.

To add or change one: edit the folder in `.agents/skills`, run
`node scripts/verify-skills-lock.mjs --regenerate`, and run `pnpm check:skill-authority`. Never
install one with a tool that skips the lock. New third-party skills are checked by
`scripts/scan-skills-with-vetting.mjs`.

The CLI also writes skills it learned from repeated work on the device
(`apps/cli/src/skill_learner.rs`).

## Plugins

**On the web**, a plugin gives an account skills. An uploaded plugin may also name MCP servers, which
would become custom connectors; they are not added while custom connectors are switched off. The
directory page explains the three ways to install and what each gives. The web refuses to install a plugin that
has hooks, a language server or an MCP server that runs as a local process, because it cannot run
them; the entry names the CLI or Desktop instead. Every install path passes
`apps/web/features/plugins/server/directory/install-gate.ts`, which applies the workspace policy
(`pnpm check:plugin-install-gate`).

**In the CLI**, a plugin can use all its parts.

- **Format.** `apps/cli/src/features/plugins/plugins.rs` reads our own manifest first, then the
  manifests of Claude Code and Codex, then two old formats.
- **Install.** From a local folder, a Git address or a plugin registry. `apps/cli/src/marketplace.rs` keeps
  the list of installed plugins and the content the person agreed to. An update that adds or changes
  what a plugin can do asks again (`unapproved_capabilities`).
- **Integrity.** An install needs a pinned hash, a publisher signature
  (`apps/cli/src/features/plugins/signature.rs`) or an explicit choice to skip the check. An
  organization can require signatures in the managed settings file.
- **Project plugins.** A plugin that came with a repository cannot add hooks. It must be installed by
  the person first.

## Hooks

A hook runs a command when an event happens, such as before a tool runs. Hooks exist only where the CLI
runs. The hosted service never runs one.

- **Where they come from:** the person's `hooks.json`, then installed plugins, all limited by the
  organization's managed settings (`apps/cli/src/features/hooks/managed.rs`), which can add hooks or
  allow only its own.
- **Events:** `ALL_EVENTS` in `apps/cli/src/features/hooks/hooks.rs` is the full list. They cover the
  session, the turn, tools, permissions, compaction, sub-agents, worktrees and the daemon.
- **What a hook can answer:** block the action with a reason, refuse the prompt or the tool call it was
  asked about (`continue: false`; the turn itself goes on after a refused tool), change a tool's input
  before it runs, add a short note for the model, or rewrite a tool's output. `parse_hook_output`
  defines the format.
- **When a hook fails:** a hook marked blocking that times out or cannot start stops the action. A
  hooks file that cannot be read, or that another user owns, turns the person's hooks off with a
  warning. A file that other users can read or change only prints a warning. Do not make a hook the
  only protection: the permission rules and the sandbox are the enforcement.

`pnpm check:hook-fire-sites` checks that every declared event is fired somewhere.

## What can go wrong

| Symptom                                      | Likely cause                                  | What to do                                                                                |
| -------------------------------------------- | --------------------------------------------- | ----------------------------------------------------------------------------------------- |
| A connector says Coming soon                 | Its ID is not released                        | Read the release list. Do not add an ID without the recorded run                          |
| A connector stays connected but has no tools | The connection or the sign-in failed          | Reconnect it in Settings; check [connectors-setup.md](../development/connectors-setup.md) |
| A project MCP server does not start          | The launch was never approved, or it changed  | Open the approval again in the CLI, Desktop or VS Code                                    |
| A plugin's hooks do nothing                  | It came with the project                      | Install it for the person                                                                 |
| A Stop hook does not run after each turn     | CLI-STOP-HOOK-TURN-LIFECYCLE-01               | Known; the register row has the state                                                     |
| CI fails on `skills-lock.json`               | A skill file changed, or was only reformatted | Regenerate the lock in the same commit                                                    |

## Known gaps

- CAP-110: background tasks, server skills and Code Mode on the CLI and local Desktop MCP.
- CLI-MCP-STOP-CANCELLATION-01 and CLI-MCP-TRANSPORT-TIMEOUT-CANCELLATION-01: stopping a turn does not
  tell the MCP server to stop. CLI-MCP-LOST-REPLY-OUTCOME-01: a call that got no answer reads as a timeout.
- CONNECTOR-REPLACED-ACCOUNT-BACKGROUND-TASKS-01: another account does not end the background tasks of the
  first.
- CLI-SIGNED-PLUGIN-KEY-AUTHORITY-01, CLI-PLUGIN-MCP-MIXES-PROJECT-01 and
  WEB-PLUGIN-REINSTALL-MCP-REGISTRATION-01: plugins.
- WEB-PLUGIN-PRIOR-STATE-UNREVISITED-01: plugin copies and scans made before a scanner fix.
- CLI-SKILL-REMOVE-RECOVERY-01: removing a skill in the CLI deletes it for good.

## Tests

- Hosted MCP: `packages/tools/mcp/src/__tests__/`,
  `apps/web/lib/connectors/__tests__/mcp-official-server.integration.test.ts` (against the official
  server SDK), `apps/web/lib/connectors/__tests__/mcp-background-tasks.test.ts`,
  `apps/web/lib/connectors/__tests__/mcp-skills.test.ts`,
  `apps/web/lib/connectors/__tests__/oauth-store.test.ts` and
  `apps/web/lib/code-execution/code-mode.test.ts`.
- GitHub App: `apps/web/lib/github-app.linked-account-access.test.ts`.
- Native MCP: `crates/agiworkforce-mcp/tests/`.
- Skills: `packages/tools/skills/src/__tests__/`.
- Plugins and hooks: `apps/cli/tests/coverage_wave2_plugins.rs`,
  `apps/cli/tests/coverage_wave2_hooks_agi_events.rs` and
  `apps/web/features/plugins/server/directory/__tests__/`.
- Guards: `pnpm check:mcp-dial-egress`, `pnpm check:connector-tool-gate`,
  `pnpm check:connector-credential-containment`, `pnpm check:plugin-install-gate`,
  `pnpm check:skill-authority` and `pnpm check:hook-fire-sites`.

## External references

Read 2026-12-26. They define the formats; they do not show what our product does.

- [Model Context Protocol specification, 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28)
- [MCP Tasks extension](https://tasks.extensions.modelcontextprotocol.io) and
  [MCP Skills extension](https://skills.extensions.modelcontextprotocol.io/specification/beta/skills) (beta)
- [Agent Skills specification](https://agentskills.io/specification)
- Claude Code [hooks](https://code.claude.com/docs/en/hooks) and
  [plugins](https://code.claude.com/docs/en/plugins), whose formats the CLI can read
