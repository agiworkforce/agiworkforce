# MCP and agent runtime upgrade

Status: Wave 1 (MCP Tasks on the hosted runtime) implemented and tested on branch
`feat/mcp-runtime-upgrade-1219`, not merged, not seen working in a running app; waves 2 and 3 open
Owner: Agent runtime (hosted tool loop and gate)
Last updated: 2026-12-19

Three capabilities, built on the runtime we already have rather than beside it:

1. MCP Background Tasks (extension `io.modelcontextprotocol/tasks`, specification 2026-07-28).
2. Skills over MCP (extension `io.modelcontextprotocol/skills`, beta) using the Agent Skills format.
3. Code Mode: one model-written JavaScript step that makes several tool calls.

## Sources and what they settle

Read 2026-12-19; these pages are the only authority.

- Tasks (tasks.extensions.modelcontextprotocol.io, spec 2026-07-28). The client declares
  `_meta["io.modelcontextprotocol/clientCapabilities"].extensions["io.modelcontextprotocol/tasks"]`
  on each `tools/call`; the server alone decides to answer with `CreateTaskResult`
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
| Skills over MCP   | none on web; the CLI app-server has an unrelated local `skills/list` method                                                                                                                                          | open, wave 2                                  |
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
- **Durable record.** Migration `0475_mcp_background_tasks.sql` (row-level security per owner and
  workspace, no delete grant to `app_rls`). Service: `apps/web/lib/connectors/mcp-background-tasks.ts`
  (SQL, poll rules, delivery text); runtime: `mcp-background-task-jobs.ts` (queue, connector handle,
  recovery). Shared types: `packages/contracts/cloud-contracts/src/mcp-background-tasks.ts`.
- **Polling.** One `mcp-tasks.poll` job per poll on the `mcp-tasks` queue (concurrency 8, the
  backpressure for all servers); the next poll is a new job at the server's `pollIntervalMs`,
  held between 5 s and 10 min, doubled per consecutive failure; five failures end tracking as
  `lost`; any failure after a poll is claimed, a store write included, counts toward that limit,
  and every server number is clamped to its column before it is stored. A compare-and-set on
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
  `POST /api/llm/v1/mcp-tasks/:id/cancel`. The host ends its tracking either way.
- **Recovery.** The queue drain re-files a poll for any running task more than two minutes overdue
  releases result claims no turn confirmed within an hour, cancels at the server any task still
  running past 37 days and deletes every row 37 days after creation whatever its status, and
  deletes confirmed deliveries after 14 days. The table is filed as customer content.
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
- The delivered text is not stored with the conversation, so a later turn cannot read it again.
- The per-surface rows above are read from code, not seen working on any surface.
- `mcp-background-tasks-migration.live.test.ts` needs a local `_test` Postgres and has not run.

## Waves 2 and 3 (plan)

- **Wave 2, Skills over MCP.** Discover `io.modelcontextprotocol/skills` in the connector catalog
  (`packages/tools/mcp` for `skills/list`, `skills/get`, `resources/read`), cache entries with
  digests per owner, show metadata to the model, load a body through the existing `skill` tool
  with an origin tag, verify digests, bind consent to the resource set, never let an MCP skill
  shadow a platform or personal one, ignore `allowed-tools`. Files: `packages/tools/mcp/src/skills.ts`,
  `packages/tools/skills/src/mcp-origin.ts`, `apps/web/lib/connectors/mcp-skills*.ts`, a new
  migration for the cache, `tool-loop.ts` skill branch, a cloud-contracts file for the wire.
- **Wave 3, Code Mode.** A `run_code_mode` tool whose JavaScript runs in the E2B sandbox with a
  host bridge: each tool call the script makes is sent back to the loop and passes the same gate,
  approvals, egress and injection rules as a direct call; the script returns one value; limits
  on calls, time and output. Files: `apps/web/lib/code-execution/code-mode*.ts`,
  `apps/web/lib/e2b` bridge, `tool-loop.ts`, tool metadata, a cloud-contracts file.
