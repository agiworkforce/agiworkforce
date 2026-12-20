# MCP and agent runtime upgrade

Status: Waves 1 (MCP Tasks), 2 (Skills over MCP) and 3 (Code Mode) implemented and tested on the
hosted runtime on branch `feat/mcp-runtime-upgrade-1219`, not merged, not seen working in a running app;
protocol tested against the official server SDK, Code Mode run once in a real sandbox
Owner: Agent runtime (hosted tool loop and gate)
Last updated: 2026-12-19

Three capabilities, built on the runtime we already have rather than beside it:

1. MCP Background Tasks (extension `io.modelcontextprotocol/tasks`, specification 2026-07-28).
2. Skills over MCP (extension `io.modelcontextprotocol/skills`, beta) using the Agent Skills format.
3. Code Mode: one model-written JavaScript step that makes several tool calls.

## Status (2026-12-19)

|                           | Background tasks                                                                                                                                                                                             | Server skills                                                              | Code Mode                                                                                                                                                                 |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Built                     | Hosted chat and agent runs: tracking, polling, cancel, delivery as tool output, task rows on web                                                                                                             | Discovery, listing in the skill tool, verified load and bounded file reads | Per-script isolated sandbox, gated connector reads, caps                                                                                                                  |
| A user can reach it today | Only with a connected MCP server that runs tool calls as tasks                                                                                                                                               | Only with a connected server that publishes skills                         | On a turn that runs code in the sandbox and offers a declared read: Notion, Jira, Confluence (released); Microsoft and GitHub reads (not yet released)                    |
| Run against real software | Tasks over real streamable HTTP against a server on the official server SDK (2.4.0), including a tool with an output schema; the tasks methods in that server follow the spec page, since no SDK serves them | The official SDK's own skills extension over real streamable HTTP          | One script in a real isolated E2B sandbox: no network, dependent and parallel calls, the host's bounded read refusing a 400 KB result, stop, sandbox not found afterwards |
| Never run live            | A vendor's MCP server running a task; the 0486 migration and its live RLS test (a CI step now runs it, not yet seen passing)                                                                                 | A vendor's server publishing skills                                        | The hosted tool loop driving a script; a real connector called from one; the office chat template                                                                         |

The hosted tool loop and the web app were not part of any live run: the protocol test drives
`connectMcpServer`, `pollMcpBackgroundTask` and `loadMcpSkill` directly with the connector lookup,
the poll dependencies and the task table replaced (so `pollMcpTasksForTurn`, `runMcpTaskPollJob`
and opening a stored connector were not driven: the hosted connector path refuses loopback in
`assertResolvedPublicHostname` and `MCP_EGRESS_POLICY` with no test seam, and its rows come from
several databases and the job queue rather than one store), and the sandbox run drives `runToolScript`
with stub connector callbacks (evidence `test:apps/web/lib/code-execution/code-mode.live.test.ts`,
opt-in with `AGI_TEST_LIVE_CODE_MODE=1`). 0486 is unapplied and its number provisional. CLI and
desktop local MCP have none of the three (CAP-110).

## Sources and what they settle

Read 2026-12-19; these pages are the only authority.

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
  hosted or provider-neutral runtime, so the hosted design below is ours.
- Anthropic's overview (Nov 24, 2026): Tasks generally available in Claude and Claude Code; Skills
  over MCP public beta. No protocol details beyond the pages above; it does not mention Code Mode.

## What existed before this work (audit)

| Capability        | Existed                                                                                                                                                                                                              | Owner                                         |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Tasks negotiation | `packages/tools/mcp/src/connect.ts` declares the extension per call on modern servers and parses `CreateTaskResult`; `tasks.ts` wraps get, update and cancel with the official `@modelcontextprotocol/ext-tasks` SDK | `packages/tools/mcp` (api-integration lane)   |
| Task binding      | `mcp_task_bindings` (0147) records who created a task; `/api/connectors/[id]/mcp` lets a client get, update or cancel a bound task                                                                                   | `apps/web/lib/connectors/mcp-state-store.ts`  |
| Task in a chat    | none: the model was told `MCP task started: <id>` and nothing ever polled it                                                                                                                                         | dead end, fixed here                          |
| Durable work      | Postgres queue `background_jobs` (0208) drained every five minutes, leases, retries, per-queue concurrency; durable agent turns on the Workflow transport                                                            | `apps/web/lib/jobs`, `apps/web/lib/workflows` |
| Skills            | `.agents/skills` + `skills-lock.json` (platform), `user_skills` (personal), plugin packs; the `skill` tool loads one body on demand (`packages/tools/skills`)                                                        | skills packages and `user-skill-service.ts`   |
| Skills over MCP   | none on web before wave 2; the CLI app-server has an unrelated local `skills/list` method                                                                                                                            | open, wave 2                                  |
| Code execution    | E2B sandbox (`execute_code`, files) behind the gate and metering                                                                                                                                                     | `apps/web/lib/e2b`                            |
| Code Mode         | none                                                                                                                                                                                                                 | open, wave 3                                  |
| Rust MCP client   | `crates/agiworkforce-mcp`: no Tasks support, so it never declares the extension and gets blocking results                                                                                                            | cli-engineer                                  |

## Wave 1: Background Tasks on the hosted runtime (implemented)

- **Negotiation and fallback.** Unchanged and reused: the MCP client declares the extension per
  call; a server without it, or one that answers synchronously, takes today's blocking path.
- **Start without holding the turn.** When a connector call returns a task, the tool loop records
  it (`trackConnectorBackgroundTask` in `tool-loop.ts`) and the model reads that the call runs in
  the background; the turn goes on. A `progress-update` row (`mcp-task:<id>`) shows it on every
  client that renders progress.
- **Durable record.** Migration `0486_mcp_background_tasks.sql` (row-level security per owner and
  workspace, no delete grant to `app_rls`). Service: `apps/web/lib/connectors/mcp-background-tasks.ts`
  (SQL, poll rules, delivery text); runtime: `mcp-background-task-jobs.ts` (queue, connector handle,
  recovery). Shared types: `packages/contracts/cloud-contracts/src/mcp-background-tasks.ts`.
- **Polling.** One `mcp-tasks.poll` job per poll on the `mcp-tasks` queue (concurrency 8, the
  backpressure for all servers); the next poll is a new job at the server's `pollIntervalMs`,
  held between 5 s and 10 min, doubled per consecutive failure; five failures end tracking as
  `lost`; any failure after a poll is claimed, a store write included, counts toward that limit,
  and every server number is clamped to its column before it is stored. One poll round (20 s)
  bounds the whole server leg, opening the connector (connect and discovery) included; the
  failure count, the next poll and the end of tracking are written outside that bound, so a
  server slower than the round still runs into the five-failure limit, while a round its caller
  ends (a stopped turn, the end of a live wait, a job deadline) is rescheduled without counting.
  A compare-and-set on
  `poll_seq` makes a job, a live turn and the recovery sweep poll a task once.
- **Limits as enforced.** 25 running tasks per account in each workspace (counted under the
  workspace's row-level security, under a lock, so concurrent calls cannot both pass); past it the
  task is cancelled at the server. Queue polls are capped at 8 at once; a live turn polls only its
  own tasks, one after another, and an immediate cancel touches only its scope, so both stay
  bounded by the 25 without the queue cap.
- **Lifetimes.** `ttlMs` is honoured, capped at seven days (also the limit when the server sets
  none), measured from the earlier of the host's record and the server's `createdAt`; `-32602`
  ends a task as
  `expired`; a connector that is gone, turned off or no longer offers tasks ends it as `lost`.
- **Cancellation.** User stop (`requestCloudAgentRunCancellation`), connector disconnect
  (`disconnectConnectorOAuthGrant`, before credentials go), chat deletion (single and bulk), and
  `POST /api/llm/v1/mcp-tasks/:id/cancel`. The host records the cancel (or, past the TTL, the
  expiry) first and then sends `tasks/cancel`, waiting at most 5 s for it, opening the connector
  included, so no server can keep a stop, a deletion or a disconnect from finishing; a disconnect
  cancels in every workspace at once and always goes on to revoke the credentials.
- **Recovery.** The queue drain re-files a poll for any running task more than two minutes overdue
  releases result claims no turn confirmed within an hour, cancels at the server any task still
  running past 37 days and deletes every row 37 days after creation whatever its status, and
  deletes confirmed deliveries after 14 days. The table is filed as customer content and is
  erased with the account and with the workspace.
- **Delivery.** A finished result is claimed and handed to a model step as fenced untrusted
  connector data, capped at the inline size of a blocking tool result, at most five results and
  150,000 characters per step; error and status text from the server is fenced and passed through
  the secret policy the same way. The claim is confirmed (text cleared) when the turn commits and
  released when it fails. A result whose connector is no longer offered in the chat, or whose tool
  is now denied, is withheld with a plain note. Chat deletion and disconnect clear every stored
  result of their scope. Delivery happens at the next step of the live turn (the loop also waits up to two minutes,
  inside its budget, when the model has nothing else to do), or at the start of the
  conversation's next turn. It arms the injection check like any tool result, passes the account
  secret policy, and a Google result is held for a turn that routes Google user data.
- **Task rows in the chat.** The progress row a turn emits for a task (`mcp-task:<id>`) is left out
  of the turn's own steps; `BackgroundTaskRows` (`packages/ui/unified-chat`) shows each task under
  the message that started it with the state the status API reads now (running, finished, failed,
  cancelled, expired, stopped), the connector's status message as the connector's words, and
  Cancel behind a confirmation while it runs. The surface supplies the transport through
  `createMcpBackgroundTasksClient` (cloud-contracts); the web chat wires it.
- **Status API.** `GET /api/llm/v1/mcp-tasks?conversationId=` lists a chat's tasks without results
  or server handles.

## Wave 2: Skills over MCP on the hosted runtime (implemented)

- **Negotiation and fallback.** `packages/tools/mcp/src/skills.ts`: during discovery a modern
  server that declares `io.modelcontextprotocol/skills` together with `resources` is asked for
  `skills/list` (up to 64 skills, 4 pages); any other server is never sent it and keeps its
  catalog. Entries that break the extension or the Agent Skills name rules (SKILL.md URI ending in
  the name, `sha256:` digests and sizes, or `dynamic`) are left out and reported as a discovery
  error. The handle offers `skills/get`.
- **Discovery into the turn.** `loadUserConnectorToolCatalog` returns the skills of connectors
  whose tools the turn is offered (so workspace policy, blocks, the Google routing rule and the plan
  ceiling apply to skills too). `offerMcpSkillsToTurn` (`lib/mcp-skill-offer.ts`) puts their names
  and descriptions, fenced as the servers' words (at most 40 skills and 8,000 characters), in the
  `skill` tool's own description, beside the servers' tool descriptions; the only system message
  is the host's pointer, which holds no server text. A turn offered the listing counts as carrying
  outside content from the start (`untrustedContextPresent`), so the injection check's ranks apply
  to every call after it. This happens on the initial chat turn; the pointer rides in the request,
  so the durable and request-scoped transports carry it, and a turn resumed from a checkpoint that
  holds it stays untrusted and keeps the skill tool (without the listing). A load or file read
  takes only a handle this turn's listing names, with no argument beyond action, name and (for a
  read) a listed path; anything else, and any run that was not offered the listing (scheduled,
  agent-started, or a resume rebuilt without it), is refused before the server is reached.
- **Progressive disclosure.** Level 1 is the listing in the skill tool; level 2 is `skill` `load` with the handle
  `mcp__<connector>__<name>`; level 3 is `skill` `read` of a file the body points at. No second
  skills system: the existing skill tool, `executeSkillToolWithFiles` and its fences do the work,
  with a new `mcp` skill source below every other origin.
- **Loading and versioning.** `lib/connectors/mcp-skills.ts` opens the publishing connector, takes
  the server's current entry with `skills/get` (a listing may be stale or partial), reads SKILL.md
  with `resources/read` and uses it only if its bytes match the entry's digest and size and its
  frontmatter matches the entry's field by field; a supporting file is read only if the entry lists
  it, from the same server, verified the same way.
  The skill's version is a hash of its digest set, so any change to any file is a new version, and
  every load asks for the current entry: updating needs no cache invalidation. The connector dial
  runs with the SDK response cache (`mcp_response_cache`, partitioned per connection), so a
  `resources/read` or `skills/get` the server marks cacheable can be served from it within the TTL
  the server set; the bytes are checked against the entry's digest on every load either way.
- **Untrusted instructions.** The body and every file read are fenced as untrusted, tagged with
  `origin="<connector>:<skill URI>"`, and the result arms the injection check like any connector
  read (a send or an unshown fetch they ask for asks first). `allowed-tools` is dropped; nothing a
  skill says grants a tool, changes a policy or reaches a credential; skill scripts are never run.
  A handle names its connector, so a server's skill can never shadow a skill from another origin.
  A skill of a connector the turn does not offer, or a Google connector's skill on a turn that is
  not Google-routed, is refused without reaching the server. A load takes the verdict a read of its
  connector would get: the strictest gate verdict over the connector's offered read tools (all its
  offered tools when none is a declared read, since a server's own hints never make a tool a read),
  leaving out the outside-content legs because a load sends only a listed skill's name. A blocked
  read refuses it; with nothing saved a custom connector asks, so it is not read for a skill; a
  per-tool ask on a judged tool, or any connector in a temporary chat, holds the load too. `dynamic` skills are refused because their content
  cannot be verified.
- **Code while acting on a skill.** Once a server's skill is in the run, every code-execution tool
  escalates like the injection check (`toolCallRunsCodeForServerSkill` in `tool-call-gate.ts`),
  device commands included (they skip rank 6, the paired device's own grant): the person approves
  each run once, with no chat or task grant, and an unattended run that cannot pause is refused.

## Per surface now

| Surface                 | Background Tasks today                                                                | Still needs                                                                                           |
| ----------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Web                     | Full hosted path; live task rows with Cancel under the message that started each task | Nothing for wave 1                                                                                    |
| Desktop                 | Same as web (the window shows the hosted app)                                         | Nothing for hosted chats; local-runtime MCP has no tasks                                              |
| Mobile, Chrome, VS Code | Hosted chats get tasks and results                                                    | Render `BackgroundTaskRows` (or native rows) with the shared client where they show the chat natively |
| CLI                     | Blocking calls only (Rust client never declares tasks)                                | Tasks in `crates/agiworkforce-mcp` (cli-engineer)                                                     |

## Limitations (wave 1)

- `input_required` tasks are polled and shown but their `inputRequests` are not yet presented; the
  existing per-call input pause would have to carry a task, which needs its own design.
- Tasks from operator MCP servers (`executeWebMcpTool`) keep the old bind-only behaviour; only
  connector servers are followed, because the poller opens servers through the connector handle.
- After a turn has ended, a result waits for the conversation's next turn; no model turn is
  started automatically (that would spend money without the person; it needs a product decision).
- With a five-minute drain, background polls after a turn ends happen at most every five minutes.
- `notifications/tasks` subscriptions are not used; the spec makes polling sufficient.
- The poll round and the cancel bound reach the connection itself: `withUserConnectorMcpHandle`
  passes the signal to `connectMcpServer`, which closes the client when it aborts, ending a
  connect or discovery request at once, and returns no handle. Only those task paths pass a signal;
  other connector opens keep the SDK's own timeouts.
- The delivered text is not stored with the conversation, so a later turn cannot read it again.
- The per-surface rows above are read from code, not seen working on any surface.
- `mcp-background-tasks-migration.live.test.ts` needs a `_test` Postgres; CI runs it in the web
  shard 1 job against the migrated `agiworkforce_test` database. It has not yet been seen passing.
- **Release order.** Migration 0486 is applied to production before the web build that carries
  this branch deploys. Account erasure deletes from `mcp_background_tasks`, so a build that
  reaches production first fails every erasure (closed, with nothing deleted) until 0486 lands.
  Workspace erasure deletes the workspace's rows from it too (`organization-erasure.ts`), and
  until 0486 lands it reports every workspace erasure incomplete.
- The SDK client (2.4.0, and 2.6.0 likewise) cannot decode a `resultType: "task"` reply, and strips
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

## Limitations (wave 2)

- A server that publishes skills but offers no tool contributes no skill (skills ride on the dial
  that offers its tools).
- `resources/directory/read` is not used, verified content is not kept in a host cache of its own
  (only the SDK response cache above), and `dynamic` skills are refused.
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

## Wave 3: Code Mode

Built from code.claude.com/docs/en/code-mode (read 2026-12-19): the model writes JavaScript that
makes several tool calls in one step, runs independent ones in parallel, feeds one result into
the next and returns only what it needs; each call is checked like a direct call.

- **Tool.** `run_tool_script` (`lib/code-execution/code-mode.ts`), declared in `tool-metadata.ts`
  as `execute`, `acceptsUntrustedContent`, `createsEgressPath`, `autoInReadOnlyMode`, and listed in
  `EXECUTION_TOOLS`, so the cloud-execution kill switch, account code-execution setting, cutover,
  turn prohibition and execution-family withdrawal apply unchanged. It is an ordinary function
  tool, so every provider route that calls tools sees the same definition.
- **Offer and fallback.** `offerCodeModeToTurn` (`lib/code-mode-offer.ts`, called in `route.ts`)
  adds it only when the turn already offers the sandbox's `execute_code` and at least one declared
  connector read is callable. Otherwise nothing is added and the model calls tools one at a time.
  The description names the callable tools and the limits.
- **Sandbox seam.** The existing E2B executor only, with a sandbox of its own per script:
  `openScriptSandbox` opens a run-scoped sandbox (never the conversation's) with no network at all
  and no credential (`isolated`), and kills it when the script ends, so a process an earlier
  script or `execute_code` left behind cannot read or plant its files. The host writes a Node
  runner and the script to `/tmp/agi-tool-script-<id>` and starts `env -i PATH="$PATH"
HOME=/tmp node runner.mjs`. `tools.call` writes a request file; the host polls, reads it as a
  regular file with a byte cap under the run's stop signal, validates it (id, name pattern, object
  arguments, 16,000-character cap), runs it and writes the reply, never after the run stopped.
  Each script run starts and kills one metered sandbox under the plan's sandbox count (a paused
  one may give up its slot, as for any new sandbox); no new provider and no recurring cost.
- **Gate.** Each call goes through `callToolFromScript` in `tool-loop.ts`: not ruled out this turn,
  offered as a connector tool, not Google user data or health and bank records, a declared read,
  valid arguments, and `resolveToolCallGate` with the script counted as outside content in reach.
  It then runs through the loop's `executeTool`, so grants, the turn's call cap, timeouts,
  auditing and the secret policy apply, without an input pause and without a stored-result stub.
- **Ask, write and delete.** A call that would ask is refused to the script with `ok: false` and a
  note to call the tool directly, where the person gets the usual card; a script never pauses for
  or batches past an approval. Writes, deletes and sends are refused the same way.
- **Limits.** 20 calls, 4 at a time, 90 seconds (below the 120-second tool deadline), 20,000
  returned characters including console output; each cap ends with a plain error. At the time
  limit every running call is told to stop and the host waits at most two seconds for it. A
  request file over the argument limit is refused by its listed size before it is read, the
  script's result file is read with a 256,000-byte cap, and more than three times the call limit
  of requests stops the run. A failure
  of the host itself (not a refused or failed call) ends the run and is raised to the loop. The
  runner exits on its own past the limit or when its directory is removed; cleanup kills it and
  removes the directory with the request and reply files the host exchanged with it.
- **What reaches the model and the timeline.** The returned value, console output and error text,
  fenced as `tool_script_result` whenever any call returned outside content, failed runs included.
  A call's result goes to the script, not the model, but it does not stay in the sandbox: it is
  kept in the run's durable tool receipts as a direct call's is, and a call that becomes a
  background task delivers its result later, outside the script's return value. Each call's
  result is noted as outside content in the turn when it arrives, as a direct call's is. The
  timeline shows each call as a progress row with name and outcome, never its result.
- **Server skills.** The tool is `execute`, so a server skill in the run makes it ask with Allow
  once only (`toolCallRunsCodeForServerSkill`).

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
  script.
- A connector call that becomes a background task inside a script is recorded and delivered at a
  later step, but gets no task row and does not hold the end of the turn.
- A long script does not run as a background task; it is bounded at 90 seconds.
- The request file is polled (100 ms backing off to 500 ms), one sandbox file call per poll.
- A resumed turn keeps Code Mode only when its rebuilt request offers it again.
- The description lists every declared read; one the person set to ask is still listed and is
  refused inside the script.

## Per surface now (wave 3)

| Surface                 | Code Mode today                                             | Still needs                                                         |
| ----------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------- |
| Web                     | Hosted turns with the sandbox and a declared connector read | Seen working from a hosted turn                                     |
| Desktop                 | Same as web for hosted chats                                | Local MCP: a local runner on the desktop's sandbox seam             |
| Mobile, Chrome, VS Code | Hosted chats get it; calls show as progress rows            | A native label for script rows                                      |
| CLI                     | None                                                        | Code Mode over the Rust MCP client and local sandbox (cli-engineer) |
