# MCP and agent runtime upgrade

Status: Background tasks, server skills and Code Mode are implemented on main for the hosted client
(PR 719, merged 2026-12-20) and are in the build production serves. Migration 0486 was applied to
production on 2026-12-21. Tested, not seen working in the running app. The CLI and local Desktop part
is not implemented
Owner: Agent runtime (hosted tool loop and gate)
Last updated: 2026-12-26

Three capabilities, built on the runtime we already had rather than beside it:

1. MCP background tasks (extension `io.modelcontextprotocol/tasks`, specification 2026-07-28).
2. Skills over MCP (extension `io.modelcontextprotocol/skills`, beta) using the Agent Skills format.
3. Code Mode: one model-written JavaScript step that makes several tool calls.

**How they work is now in [extensions.md](../../architecture/extensions.md)**, and the permission
rules are in [security.md](../../security/security.md), section 1.1. This page keeps only what is
still open: the work left, what has and has not been proven, the known limitations, and the outside
sources the design rests on. Delete it when the open work is done or has moved to the registers.

## Open work

| Work                                                                                                          | Owner                     | Tracked in                          |
| ------------------------------------------------------------------------------------------------------------- | ------------------------- | ----------------------------------- |
| Background tasks, server skills and Code Mode in the CLI (`crates/agiworkforce-mcp`) and in local Desktop MCP | CLI and desktop engineers | CAP-110                             |
| See each feature work in the running app with a real vendor server                                            | Integrations engineer     | No record yet; see the next section |
| Show task rows with Cancel on mobile, Chrome and VS Code, where they draw the chat themselves                 | Each app's engineer       | This page                           |
| Give script rows their own label on mobile, Chrome and VS Code                                                | Each app's engineer       | This page                           |
| Present the questions of a task that is waiting for input                                                     | Agent runtime             | This page, wave 1 limitations       |
| Decide whether a finished task may start a turn by itself                                                     | Founder                   | `audit/decisions/open-questions.md` |

## What has been proven

|                           | Background tasks                                                                                                                       | Server skills                                                | Code Mode                                                                                                                                                            |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A person can reach it     | Only with a released connector whose server runs calls as tasks; custom servers are switched off                                       | Only with a released connector whose server publishes skills | On a turn that runs code in the sandbox and offers a declared read; among released connectors only Notion has one                                                    |
| Run against real software | Over real HTTP against a server on the official server SDK, including a tool with an output schema                                     | The official SDK's own skills extension over real HTTP       | One script in a real isolated E2B sandbox on 2026-12-20: no network, dependent and parallel calls, a refused oversized result, stop, and the sandbox gone afterwards |
| Database rules            | The live row-level security test passes in CI (`apps/web/db/neon/mcp-background-tasks-migration.live.test.ts`; main run of 2026-12-26) | No table of its own                                          | No table of its own                                                                                                                                                  |
| Never run                 | A vendor's own server running a task                                                                                                   | A vendor's own server publishing skills                      | The hosted tool loop driving a script; a real connector called from one; the office chat template                                                                    |

The protocol test (`apps/web/lib/connectors/__tests__/mcp-official-server.integration.test.ts`) drives
the client and the task functions directly, with the connector lookup and the task table replaced. It
does not drive the hosted tool loop, the job queue or a stored connector, because the hosted connector
path refuses local addresses. The sandbox run (`apps/web/lib/code-execution/code-mode.live.test.ts`,
started with `AGI_TEST_LIVE_CODE_MODE=1`) uses stand-in connector functions.

## Limitations (wave 1)

- `input_required` tasks are polled and shown but their `inputRequests` are not yet presented; the
  existing per-call input pause would have to carry a task, which needs its own design.
- Tasks from operator MCP servers (`executeWebMcpTool`) keep the old bind-only behaviour; only
  connector servers are followed, because the poller opens servers through the connector handle.
- After a turn has ended, a result waits for the conversation's next turn; no model turn is
  started automatically, because that would spend the person's usage without them. Whether it
  should is an open question in `audit/decisions/open-questions.md`.
- With a five-minute drain, background polls after a turn ends happen at most every five minutes.
- `notifications/tasks` subscriptions are not used; the spec makes polling sufficient.
- The poll round and the cancel bound reach the connection itself: `withUserConnectorMcpHandle`
  passes the signal to `connectMcpServer`, which closes the client when it aborts, ending a
  connect or discovery request at once, and returns no handle. Only those task paths pass a signal;
  other connector opens keep the SDK's own timeouts.
- The delivered text is not stored with the conversation, so a later turn cannot read it again.
- The SDK client pinned in `packages/tools/mcp/package.json` cannot decode a `resultType: "task"` reply, and strips
  `resultType` from the task methods' results that the ext-tasks schemas require. For a server
  that declares Tasks, `bridgeTaskResults` in `packages/tools/mcp/src/tasks.ts` watches the SDK's
  transport and hands a task reply to tools/call on as an empty complete result carrying the task
  under a per-connection key, marked `isError` so the SDK skips a tool's output schema for it;
  `connect.ts` reads the key first, so the marker never reaches the model or the task record. Only
  responses settle a call, and a call that ends unanswered (abort, timeout, failed send, closed
  transport) is forgotten. Validation, cancellation and input_required stay the SDK's. It depends
  on the SDK not replacing the transport's handlers after connect.
- A task created after the host gave up on its call (for example at the 120 s tool timeout) is
  cancelled with `tasks/cancel` when the late reply still reaches the client: the bridge keeps the
  last 64 abandoned call ids it sent. Over streamable HTTP the SDK aborts that call's own HTTP
  response, so the late reply never arrives (seen against the official server) and such a task
  runs until the server's TTL. Closing that needs the server to cancel work whose request stream
  closed, or the host to keep the stream open past its timeout.
- A cancel is recorded on our side first and sent to the server once, with no retry
  (MCP-TASKS-REMOTE-CANCEL-NO-RETRY-01).

## Limitations (wave 2)

- A server that publishes skills but offers no tool contributes no skill (skills ride on the dial
  that offers its tools).
- `resources/directory/read` is not used, verified content is not kept in a host cache of its own
  (only the SDK response cache, `mcp_response_cache`, for as long as the server allows), and
  `dynamic` skills are refused.
- Server skills are named in the skill tool's description, not in `skill` `list` output, and a
  resumed turn keeps the skill tool without the listing.
- Offering a server skill listing makes the whole turn count as carrying outside content: with a
  private source reachable, an outward send or an unshown fetch asks under Auto, and any tool that
  opens an egress path, sandboxed code included, asks under the other levels.
- Approval for code run while acting on a skill is per call, not stored per skill; the skill's own
  scripts are never run by the host.
- A connector set to ask before reads gets no skill loads rather than an approval card for one.
- CLI, desktop local MCP, mobile, Chrome and VS Code native clients get server skills only where
  they show the hosted chat.

## Limitations (wave 3)

- Run once in a real isolated E2B sandbox on the default template (`code-mode.live.test.ts`), not
  from the hosted tool loop and not on the office chat template (`code-interpreter-v1` base in
  `apps/web/scripts/build-e2b-office-template.mjs`). A template without `node` fails the run with the
  runner's error and withdraws only `run_tool_script` for the turn.
- Only declared connector reads are callable: Outlook, OneDrive, SharePoint and Teams reads,
  GitHub `get_pull_request_diff`, Notion `notion-search`, Jira `getJiraIssue` and
  `searchJiraIssuesUsingJql`, Confluence `getConfluenceContent` and `searchConfluence`, each
  classified from the vendor's documented tool list (read 2026-12-20). Notion `notion-fetch` is a
  declared read too, but it also opens items in the person's other connected sources by an id or
  URL and Notion does not say which addresses it refuses, so it keeps the egress leg and counts as
  a fetch by a model-built address: it asks under `auto_approve_read_only`, and under every level
  once outside content and a private source are in the run. A script always counts as outside
  content, so a script's call to it is refused. Canva's documentation does not classify its
  tools, and custom connectors' tools are undeclared, so none of those can be called from a
  script. A connector that is not released, such as Jira and Confluence today, offers no tool at all
  (`SELECTIVELY_RELEASED_CONNECTOR_IDS` in `packages/contracts/types/src/connector-release.ts`).
- A connector call that becomes a background task inside a script is recorded and delivered at a
  later step, but gets no task row and does not hold the end of the turn.
- A long script does not run as a background task; it is bounded at 90 seconds.
- The request file is polled (100 ms backing off to 500 ms), one sandbox file call per poll.
- A resumed turn keeps Code Mode only when its rebuilt request offers it again.
- The description lists every declared read; one the person set to ask is still listed and is
  refused inside the script.

## Sources and what they settle

Read 2026-12-19; these pages are the only authority on the protocols.

- Tasks (tasks.extensions.modelcontextprotocol.io, spec 2026-07-28). The client declares
  `_meta["io.modelcontextprotocol/clientCapabilities"].extensions["io.modelcontextprotocol/tasks"]`
  on each tools/call request; the server alone decides to answer with `CreateTaskResult`
  (`resultType: "task"`) and must not do so to a client that did not declare it. States:
  `working`, `input_required`, `completed`, `failed`, `cancelled` (the last three terminal).
  `tasks/get` returns the task with `result` (a `CallToolResult`; `isError: true` is still
  `completed`) or `error`; there is no separate result method and no `tasks/list`.
  `tasks/cancel` is cooperative. `ttlMs` (server-set, may change, `null` = unlimited) and
  `pollIntervalMs` (client SHOULD honour) may change; an unknown or purged task is `-32602`.
  `inputRequests` must be treated like standalone elicitation. Task ids are bearer handles.
  Not stated: a tool-level task-support declaration, a related-task `_meta` key.
- Skills over MCP (skills.extensions.modelcontextprotocol.io/specification/beta/skills, Beta).
  Declared in `server/discover` `capabilities.extensions`, optional `directoryRead`; methods
  `skills/list` (paginated, `ttlMs`, `cacheScope`, may be partial) and `skills/get`; files are
  resources read with `resources/read`, URIs `skill://<path>/<file>`; each `Skill` carries
  `uri`, `frontmatter`, `resources` (with `sha256:` digests and sizes) or `"dynamic"`. No version
  field and no change notification: refresh by re-calling, compare digests. Content is untrusted,
  tagged with its server, never shadows another origin's skill, `allowed-tools` ignored without
  approval, approvals bound to the `resources` set.
- Agent Skills (agentskills.io/specification). `SKILL.md` with `name` (1 to 64, lowercase,
  digits, single hyphens, equals the directory) and `description` (1 to 1024); optional
  `license`, `compatibility`, `metadata`, `allowed-tools` (experimental). Progressive disclosure:
  metadata at start, body on activation, files on demand.
- Code Mode (code.claude.com/docs/en/code-mode, experimental). Claude writes JavaScript that calls
  tools (shell, `edit`, MCP tools) in one step, in parallel or in sequence, and returns only the
  value it needs. Every tool call inside still passes permission rules and hooks under the tool's
  own name; long code stops at ten minutes unless backgrounded. The page does not describe a
  hosted or provider-neutral runtime, so the hosted design is ours.
- Anthropic's overview (Nov 24, 2026): Tasks generally available in Claude and Claude Code; Skills
  over MCP public beta. No protocol details beyond the pages above; it does not mention Code Mode.
