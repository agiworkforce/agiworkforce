# Memory and context

Status: Current
Owner: Memory and context
Last updated: 2026-12-26

How a Managed Cloud turn decides what it knows beyond the user's message: account memory, past
chats, project instructions and files, retrieval over indexed documents, and the compacted history
of a long conversation. One section covers what the local engine does on a device. Where each piece
sits in the request is in `chat-turn-pipeline.md`; what may be stored where under Local, BYOK and
Managed Cloud is owned by `trust-boundaries.md`; how a task runs is in `agent-runtime.md`.

The agent memory, tool result, chat file scope and device sections and the known gaps were read against
the code on 2026-12-26. The rest was read on 2026-12-04.

## What owns what

| Concern                                                      | Owner                                                                                                                                                                     |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Context classes, provenance, trust and per-class policy      | `packages/contracts/context/src/context-source.ts`, `packages/contracts/context/src/provenance.ts`                                                                        |
| What memory may never hold                                   | `packages/contracts/context/src/memory-content-policy.ts`                                                                                                                 |
| Instruction precedence (which instruction wins)              | `packages/contracts/context/src/instruction-precedence.ts`, used by web through `apps/web/lib/prompts/instruction-precedence.ts` and `apps/web/lib/context/precedence.ts` |
| Resolving every source: permission, policy, budget, manifest | `packages/platform/context-engine/src/engine.ts` (`resolveContext`)                                                                                                       |
| Per-turn manifest storage (`public.context_manifests`)       | `packages/platform/context-engine/src/manifest-store.ts`                                                                                                                  |
| The web turn's context assembly                              | `apps/web/lib/services/turn-context-service.ts` (`resolveInteractiveTurnContext`)                                                                                         |
| Account and agent memory: read, rank, write, expire, merge   | `apps/web/lib/services/managed-memory-context-service.ts`                                                                                                                 |
| Learning memories after a turn                               | `apps/web/lib/services/managed-auto-memory-service.ts`                                                                                                                    |
| "Remember that" and other explicit memory commands           | `apps/web/lib/services/memory-commands.ts`                                                                                                                                |
| The model's memory tools                                     | `apps/web/lib/server/tools/memory-tools.ts`                                                                                                                               |
| Memory management API                                        | `apps/web/app/api/memory/route.ts` and the routes beside it (import, sync, per item)                                                                                      |
| Account context for a Local turn on a device                 | `apps/web/app/api/memory/local-context/route.ts`                                                                                                                          |
| Past-chat recall                                             | `apps/web/lib/services/past-chat-context-service.ts`                                                                                                                      |
| Project instructions, knowledge files, sibling chats         | `apps/web/lib/services/project-context-service.ts`                                                                                                                        |
| Retrieval index (documents, chunks, retries)                 | `apps/web/lib/services/retrieval-index-service.ts`, run by `apps/web/lib/workflows/retrieval-index-workflow.ts`                                                           |
| Retrieval embeddings (route resolved through the registry)   | `apps/web/lib/services/retrieval-embedding-service.ts`                                                                                                                    |
| Retrieval search (full text plus vector)                     | `apps/web/lib/services/retrieval-search-service.ts` over `@agiworkforce/data-layer/search`                                                                                |
| Long-conversation compaction                                 | `apps/web/app/api/llm/v1/chat/completions/lib/context-compaction.ts`                                                                                                      |

## Data flow: context for one turn

1. The request processor reads the account's memory policy and the workspace's context policy,
   then calls `resolveInteractiveTurnContext` with the scoped database handle, the turn id, the
   conversation, its project, whether it is temporary, the surface and the user's latest text.
2. The service decides which sources the turn may read:
   - account memory when the policy is on, the chat is not temporary, and memory is requested.
     The developer API surface must ask for memory explicitly; every other surface has it unless
     the request turns it off.
   - past chats when "search past chats" is on, the request has not turned memory off, the
     surface is not the API, the chat is not temporary and there is query text.
   - a conversation owned by an agent reads that agent's memory, and the account's only when the
     person chose that on the agent's thread. The choice is read from the conversation, never from
     the request.
   - project instructions, knowledge files and sibling chats when the conversation is in a project.
3. Each source is a loader handed to `resolveContext`. The engine first admits or refuses each
   class as a whole: the user's own switch and the temporary-chat exclusion. For each candidate of
   an admitted class it then applies, in order: the permission check against the actor, the
   workspace policy check, staleness, cross-source de-duplication by normalized fact, and the
   loader's own character budget. Loaders are read in budget priority; the surviving items are
   assembled in authority order, so what survives a tight turn and what the model reads first are
   separate decisions.
   - The engine also has a personal-scope exclusion for shared projects (`actor.sharedProject`)
     and a per-turn token ceiling (`budget`). No caller sets either: the interactive turn
     (`turn-context-service.ts`), the scheduled agent run and the Slack answer pass an actor with
     only the user, workspace and project, and no budget. On those turns the class exclusion for
     shared projects and the token ceiling do not run, and only the per-loader character budgets
     limit what is read.
4. The engine returns the items and a manifest of what was considered, included and excluded, and
   why. Unless the chat is temporary, the manifest is written to `public.context_manifests` after
   the fact; a failed write is logged and never blocks the turn. A loader that throws is logged and
   the turn continues without that source.
5. The request processor places the rendered blocks in the system message by instruction
   precedence and carries the memory, past-chat and project-file citations to the client.
6. Before dispatch, `compactContextWindow` fits the transcript to the routed model's window. Older
   messages are replaced by a running summary cached on the conversation row
   (`compaction_summary`, added by `apps/web/db/neon/0164_memory_policy_and_context_compaction.sql`).
   The summary is presented as a record of what was said, never as instructions, and is marked
   untrusted when the summarized span held tool results from outside the trust boundary.
7. Inside a tool turn, before each further model call, the loop shortens old tool results when
   together they grow too large (`trimToolResultHistoryKeepingReferences` in
   `apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts`). The newest results stay whole. An
   older one is replaced by a short note, and where the full text could be stored the note names a
   reference the model can use to read it again. No message is removed, because a tool call without
   its result would make the request invalid.

## Memory

Memory and Search past chats are off until the person turns them on, separately in each workspace
(`readUserMemoryCapabilities` in `apps/web/lib/services/managed-memory-context-service.ts`).

Memories live in `user_memories`, owned by an account, optionally scoped to a workspace, a project
or an agent, with a source (`web`, `mobile`, `desktop`, or `auto` for learned ones), an optional
expiry and a pinned flag. Reading loads the live, unexpired rows in scope, leaves out the sources the
user suppressed, and ranks pinned rows first, then by term overlap with the current message
(`rankMemoriesByRelevance`), or by recency when there is no message text. The user's exclusion
phrases are checked on the write paths (learned facts, memory commands and
`apps/web/lib/services/memory-write-service.ts`), not on read.

Every write goes through `memoryWriteAdmission` or `writeConsolidatedMemory`, which run
`memoryEligibilityGate`. A write is refused for a temporary chat, when the user or the workspace has
memory off, for a sensitive topic the user has not opted into, for content the content policy
prohibits, for a context class that may not generate memory, and for a write marked as coming from a
Local or BYOK turn, whose content belongs outside managed storage. A writer that names no trust
mode is treated as Managed Cloud. Writers are the memory API routes,
the model's memory tools, explicit memory commands, and the post-turn learner
(`recordManagedAutoMemoryTurn`). The learner matches a pattern list against the turn and, unless
`AGI_MODEL_MEMORY_EXTRACTION` turns it off (it is on by default, D-2026-09-15-02), adds a model pass that runs after the response through the
framework's `after` hook so it adds no latency to the answer. The model pass never runs on a turn
whose text was withheld (temporary chat, memory off, the API surface) or on a zero-data-retention
turn. Sweeps
expire rows past their expiry and merge duplicates (`sweepExpiredMemories`, `consolidateMemories`).

### Agent memory

A person's agent can have a memory of its own. It uses the same `user_memories` table with the
agent's ID, so the same write rules apply. The choices below work only while the account's Memory switch is
on. With it off, an agent reads no memory of either kind.

- **Reading.** In a conversation the agent owns, the turn reads that agent's memory. It adds the
  account's memory too, unless the person switched that off for the agent; both are on at the start
  (`agentMemoryChoice` in `apps/web/lib/services/managed-memory-context-service.ts`). With the agent's
  memory off, neither is read. A chat with no agent never reads an agent's memory, and one agent never
  reads another's.
- **Control.** `apps/web/lib/services/agent-memory-service.ts`, behind
  `apps/web/app/api/custom-agents/[id]/memory/route.ts`, lets the person list the entries, delete one
  and delete all. Editing, pinning and sharing between agents are Planned
  (`docs/specs/agi-agents/README.md`).
- **Tests.** `apps/web/lib/services/__tests__/agent-memory-readers.test.ts`.

### Account context for a Local turn

A Local turn on a device can fetch the account's instructions, memory and project context through
`apps/web/app/api/memory/local-context/route.ts`, a read-only route.

## Retrieval

Project knowledge files, library files, artifacts, research reports and other long-lived documents
are indexed as `retrieval_documents` with `retrieval_chunks`. The index service moves a document through
`pending`, `indexing`, `indexed`, `stale` and `failed`, and stops retrying after a fixed number of
attempts (`RETRIEVAL_MAX_ATTEMPTS`). Search combines full-text rank over each chunk's search vector
with vector distance when a query embedding is available, and falls back to full text alone when it
is not. Chat attachments are searched by keyword only. Past-chat recall uses the same search
provider over the account's conversations.

### Which files a chat may search

The model's file tools (`search_files` and `open_file` in `apps/web/lib/server/tools/file-search-tool.ts`)
and the file source of Deep Research (`apps/web/lib/services/research-file-source-service.ts`) read only
what the chat may use. The server takes the project from the conversation, never from the request
(`loadConversationProjectScope` in `apps/web/lib/services/managed-memory-context-service.ts`), and
`fileScopeDocuments` in `apps/web/lib/services/retrieval-search-service.ts` turns it into a list of
documents. Implemented on main, not deployed; it needs migration 0494.

| Chat                                                     | Files it can search                                                                                      |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| In a project                                             | The project's sources, whoever added them, and the person's library files used in a chat of that project |
| In a project that also draws on the account's own memory | The same, and the person's other library files (`uses_global_memory` on the project)                     |
| In no project                                            | The person's library files                                                                               |

A library file used only in the chats of another project stays out of all three. One also used in a live
chat outside projects stays in the second and the third (`WEB-LIBRARY-FILE-KEPT-BY-PROJECT-01`: nothing
tells the person that a file is now found only inside one project). A temporary chat searches none of the
person's saved files.

## On the device: the local engine

The CLI, and the VS Code and Desktop coding sessions that run it, assemble context on the computer.

- **Long conversations.** `crates/agiworkforce-agent-core/src/context.rs` estimates the size of the
  history, corrects the estimate with what the provider last reported, and compacts before the window
  is full. The host supplies the model that writes the summary, inside the session's privacy mode. If
  none is available, a fixed method shortens the history instead. The summary is wrapped in a marker
  that says it is untrusted history, never instructions.
- **Instructions.** `apps/cli/src/memory.rs` loads the instruction files for the person, the project
  and the folder.
- **Learned memory.** `apps/cli/src/memory_pipeline.rs` works in two phases. It writes a short summary
  when a session ends, then later merges summaries into one file for each privacy mode. A BYOK or
  Managed Cloud session reads only its own mode's file. A Local session reads all three, because
  nothing leaves the device. What was learned in a project is read only in that project.

### An account project in a coding chat

A coding chat can use a project of the account: the one applied in VS Code, or the one a folder is
linked to with `agi projects link`. The server adds the project only to a request that names the chat,
so what reaches the model depends on where the account keeps the chat (`turn_project` and
`project_conversation` in `apps/cli/src/agent/chat.rs`).

| Turn                                                                              | Instructions                                                                                                                                                                                                                                                                                                                                | Files      |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| Cloud, and the account keeps the chat in that project                             | The server adds them                                                                                                                                                                                                                                                                                                                        | The server |
| Cloud, and it does not, or the server refuses the chat                            | The CLI adds the ones VS Code sent with the turn (`with_project_instructions` in `apps/cli/src/cloud/mod.rs`)                                                                                                                                                                                                                               | Not used   |
| Cloud, in a linked folder (terminal, Desktop, or VS Code with no project applied) | In the system prompt, as background (`CLI-PROJECT-INSTRUCTIONS-READ-AS-BACKGROUND-01`), from a copy on this computer that the terminal renews when it starts (`prime_account_memory` in `apps/cli/src/agent/mod.rs`). So a terminal session started after the project was deleted has none. The server adds them too in the first case only | As above   |
| Local or BYOK, in VS Code                                                         | In the text of the message (`formatActiveProjectPrelude` in `apps/extension-vscode/src/features/projects/activeProject.ts`)                                                                                                                                                                                                                 | Not used   |
| Local or BYOK, in a linked folder                                                 | Not used                                                                                                                                                                                                                                                                                                                                    | Not used   |

- **What the CLI knows.** It learns that a chat was moved, or that its project was deleted, only when it
  next saves the chat. The first answer after that can come without the project.
- **When it is asked again.** A project that is archived, or a chat the server refused, is asked for
  again when the chat is opened, or with a message sent at least `REFUSAL_STANDS` after the refusal
  (`apps/cli/src/platform/runtime/account_copy.rs`). So a restored project comes back by itself. A project
  the account says was deleted is not asked for again.
- **How new the instructions are.** VS Code reads the applied project from the account again before a
  turn, at most once in `PROJECT_READ_FRESH_MS`, and goes on with its stored copy when the account does
  not answer.
- **What the person sees.** VS Code marks the project "Instructions only" with the reason. The terminal
  prints the reason once, and again when it changes.
- **State.** Implemented on main, not released. The published CLI 0.0.1 takes no instructions with a
  turn, so VS Code puts them in the text of the message (`projectAddedBy` in
  `apps/extension-vscode/src/features/surfaces/turnAccountContext.ts`). With 0.0.1 a turn in an archived
  project fails.

What the chat itself does when it is moved, deleted or renamed on the website is in
[agi-code.md](agi-code.md#where-sessions-live-and-who-can-see-them).

Mobile keeps a separate Local memory (`apps/mobile/src/features/memory/services/localMemoryWriter.ts`).

## Invariants and their guards

| Invariant                                                                       | Enforced by                                          |
| ------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Every memory insert passes the eligibility gate                                 | `pnpm check:memory-write-gate`                       |
| Request-scoped memory SQL names its owner and workspace                         | `pnpm check:memory-isolation`                        |
| Context reads honour the temporary-chat boundary, or resolve through the engine | `pnpm check:context-temporary-boundary`              |
| Reads narrowed by project bind an account                                       | `pnpm check:project-context-boundary`                |
| One resolver decides instruction precedence for every system message            | `pnpm check:prompt-layer-assembly`                   |
| Searchable source tables index only live rows                                   | `pnpm check:search-index-coverage`                   |
| A memory write marked Local or BYOK is refused                                  | `memoryEligibilityGate` at runtime (no static guard) |

## Known gaps

- `MEMORY-SENSITIVE-OFF-KEEPS-SAVED-01`: turning sensitive topics off stops new learning but keeps
  saved sensitive memories and still reads them into chats.
- `WEB-CHAT-MEMORY-SETTING-SYNC-01`: turning memory off for one chat is stored only in that browser.
- Unconfirmed, no register row yet: because no caller marks a turn as inside a shared project,
  account memory and past chats (both `sensitivity: 'personal'` in
  `packages/contracts/context/src/context-source.ts`) are not excluded from a member's turn in a
  shared project. Confirming it needs a turn in a project shared with a second member and a look
  at its manifest.
- `MEMORY-COMMANDS-CLI-01`: the CLI never treats "Remember that" as a command, so it is passive
  learning there. `MEMORY-COMMANDS-VSCODE-01`: VS Code does run it as a command, but its turns reach
  the server labelled as the CLI, so the server does not know the command was already handled.
- `CLI-PROJECT-INSTRUCTIONS-READ-AS-BACKGROUND-01`: in a terminal, a model may not treat a linked
  project's instructions as binding when the server does not add them.
- `VSCODE-OLDER-CLI-PROJECT-FILES-UNSAID-01`: with the published CLI 0.0.1, VS Code cannot say that a
  project's files were left out.
- `CLI-MEMORY-WORKSPACE-CURSOR-01`: the CLI keeps one memory cache for all workspaces, so after a switch
  the older memories of the new workspace do not arrive.
- `CONNECTOR-OUTLOOK-DATA-TRAINING-MEMORY-01`: memory can save from Microsoft mail, file and Teams
  data, which the rule for Google data prevents.
- `WEB-RETRIEVAL-INDEX-BACKLOG-SINCE-2026-11-09-01`: documents that exhausted their retries during
  that window stay unindexed until their source changes or they are queued again.
- `AUDIT-MEMORY-WRITE-CALLER-COVERAGE-01`, `AUDIT-MEMORY-CONTENT-RETURN-SCAN-01`: the memory guards
  let one caller exempt every store path, and miss content returned through `select *`.

## Not verified here

Written from source. No turn was run to observe a manifest, and the ranking and
budget numbers are left to the code that owns them.
