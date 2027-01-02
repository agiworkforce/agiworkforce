# Security

Status: Current
Owner: Platform lead, with Legal/compliance co-owning section 1
Last updated: 2026-12-26
Rotation cadence: every 12 months per key, plus immediately on suspected exposure

The security policy of this repository: what an agent may do, how wide a
connector's token may be, how encryption keys are rotated and held, and how data is
erased. Sections 1 to 5 are live policies and section 6 records reviews that are
closed. The sentences here are checked against `docs/security/security-claims.json`
by `scripts/check-security-claims.mjs`.

Other subjects have their own document:

| Subject                                           | Document                                                                             |
| ------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Threats per component, controls and residual risk | [threat-model.md](threat-model.md); extension: `apps/extension/docs/threat-model.md` |
| Secret classes, encryption, a leaked secret       | [secrets-and-encryption.md](secrets-and-encryption.md)                               |
| Reports, triage, CI gates, exceptions, patching   | [vulnerability-management.md](vulnerability-management.md)                           |
| Checks on uploaded files                          | [upload-scanning.md](upload-scanning.md)                                             |
| Overrides and patches on dependencies             | [dependency-patches.md](dependency-patches.md)                                       |
| How to report a vulnerability                     | `SECURITY.md` at the repository root                                                 |
| Incidents                                         | `docs/runbooks/incident-response.md`                                                 |

Read on 2026-12-26: this introduction, sections 1.4 and 1.6c, the network line of 1.6, 1.8 item 7, and in section 3
the accepted risk and the rotation steps. The rest was read on 2026-12-20.

| Section | Subject                              | Owner                              |
| ------- | ------------------------------------ | ---------------------------------- |
| 1       | Agent authority and connector scopes | Legal/compliance and Platform lead |
| 2       | Connector OAuth scope ceilings       | Platform lead                      |
| 3       | Encryption key rotation              | Platform lead                      |
| 4       | Tauri updater signing key custody    | Platform lead                      |
| 5       | Data retention, erasure and holds    | Legal/compliance and Platform lead |
| 6       | Closed reviews                       | Platform lead                      |

---

## 1. Agent authority and connector scopes

The source-of-truth matrix that `/acceptable-use` and `/agent-permissions` are
written against. Every public sentence on those pages must trace to a row in this
section, and every row cites the implementing file. If you change the tool loop,
the approval gate, the connector surface, or an OAuth scope list, update this
section and the two pages in the same change.

### Why this section exists

A prior audit found that marketing copy described a permission model the code did
not implement. The fix is not "write more careful copy", it is to keep a single
matrix that copy is rendered against, so a behaviour change is visibly a copy
change. Do not add a row you cannot cite.

---

### 1.1 Managed Cloud, default tool authority

The gate is `resolveToolCallGate()` in
`apps/web/app/api/llm/v1/chat/completions/lib/tool-call-gate.ts`, a table of
ranks that `tool-loop.ts` calls once per tool call. Precedence, highest first:

| Rank | Condition                                                                                                                                                                                                                                                                                                                                                                       | Verdict                                                | Machine reason                     |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ---------------------------------- |
| 1    | User saved `deny` for the tool                                                                                                                                                                                                                                                                                                                                                  | deny                                                   | `blocked_by_user_permission`       |
| 2    | A device-step tool on a cloud-computer turn that the person's rule for its action refuses, or a navigation to a blocked address                                                                                                                                                                                                                                                 | deny                                                   | `cloud_computer_blocked`           |
| 3    | A device-step tool on a cloud-computer turn that reaches a password, one-time code, card field or CAPTCHA, or a page still holding a typed password                                                                                                                                                                                                                             | deny; the person is asked to take over                 | `cloud_computer_takeover`          |
| 4    | A device-step tool on a cloud-computer turn that is not a listed screen, navigation or read step, that the model marked for review, whose page reads as a submission, send, purchase, account change or unreadable, that reaches the gate unread, or that navigates to, or enters text into, a site nobody showed once outside content and a private source are both in the run | ask; unattended: pause if it can checkpoint, else deny | `cloud_computer_requires_approval` |
| 5    | Any other device-step tool on a cloud-computer turn                                                                                                                                                                                                                                                                                                                             | allow                                                  | `cloud_computer_screen_step`       |
| 6    | A device-step tool on a turn that carries a device host, unless it runs code while a skill a connected MCP server published is in the run                                                                                                                                                                                                                                       | allow                                                  | `auto_approval_mode`               |
| 7    | User saved `allow`, and the injection check holds: the trifecta triple, or a memory or schedule written with outside content in the run                                                                                                                                                                                                                                         | ask; unattended: pause if it can checkpoint, else deny | `lethal_trifecta`                  |
| 8    | User saved `allow`                                                                                                                                                                                                                                                                                                                                                              | allow                                                  | `always_allow`                     |
| 9    | User saved `ask`                                                                                                                                                                                                                                                                                                                                                                | ask                                                    | `user_requires_approval`           |
| 10   | `approvalMode` is `manual`, the injection check does not hold, and the account policy auto-approves this tool                                                                                                                                                                                                                                                                   | allow                                                  | `account_default_read_only`        |
| 11   | `approvalMode` is `manual`                                                                                                                                                                                                                                                                                                                                                      | ask                                                    | `manual_approval_mode`             |
| 12   | The injection check holds: the trifecta triple, or a memory or schedule written with outside content in the run                                                                                                                                                                                                                                                                 | ask; unattended: pause if it can checkpoint, else deny | `lethal_trifecta`                  |
| 13   | otherwise                                                                                                                                                                                                                                                                                                                                                                       | allow                                                  | `auto_approval_mode`               |

Ranks 4, 7 and 12 have the outcome `escalate`, which `resolveToolCallGate` turns
into a verdict. An attended turn asks. An unattended run has nobody to ask, so
it pauses at an approval checkpoint when the run can save one
(`unattendedEscalationPauses` with an `onApprovalCheckpoint` in `tool-loop.ts`),
and otherwise denies. An escalation never falls through to an allow.

The injection check behind ranks 7, 10 and 12 (`toolCallEscalatesForInjection`)
holds in three cases. One is the trifecta (section 1.1a). Another is code run
(any tool whose `actionClass` is `execute`, device commands included, which
therefore skip rank 6) while a skill that a connected MCP server published is in
the run (`toolCallRunsCodeForServerSkill`): the skills extension requires a
person's approval for each such run, so it asks under every level and a saved
allow, its card offers only Allow once, and an unattended run pauses or refuses
it. The third is a call that
persists model text while outside content, an attachment or a triggering event is
in the run: `save_memory` and `create_schedule`, the only declared tools marked
`persistsModelText` in `tool-metadata.ts`. Planted text there is read back later
as the person's own, in chats and in unattended runs, so the check needs no send
and no private source. Such a call asks even under a saved Always allow and under
`autonomous`, and an unattended run pauses at a checkpoint or refuses it. A
schedule created this way records where its prompt came from
(`metadata.promptOrigin`), and the record is dropped when the person rewrites the
prompt. A page fetch counts as shown only when its address came from the person's
own messages, a structured search-result list or an address they approved in the
run; text a page, a tool or an event wrote adds none (`turn-trust-context.ts`).

**Skills a connected MCP server publishes.** A turn offered a server's skill
listing (fenced in the `skill` tool's description, never a system message) counts
as carrying outside content from the start, and a loaded body or file counts as
outside content for the rest of the turn (`untrustedContent: true` on the result,
noted by `turnTrust.noteToolResult`). One read is exempt from the injection
check's outside-content legs: the load of a listed skill (`skills/get` and the
`resources/read` of its SKILL.md, `connectorReadLevel` in `tool-loop.ts`). It takes
the verdict the gate gives the connector's tools with those legs left out, so a
blocked read refuses it, a custom connector needs a saved allow on its tools, and a
per-tool ask holds it. The exemption is safe because the request carries nothing
the model chose except one handle the turn's listing names (matching
`mcp__<connector>__<name>`), and each connector allows one load per turn. A read of
one of the skill's files is not exempt: it takes the outside-content legs like any
call to that connector, so on a turn that has outside content in it (every turn
offered a listing has) a read of a connector whose tools open an egress path asks,
and the host refuses it. As a second bound each connector allows at most six file
reads per turn, and an entry lists at most 32 files (`MCP_SKILL_MAX_RESOURCES`).
Attempts count rather than successes; the count is the larger of the turn's
transcript and the turn's trust snapshot, which every checkpoint carries whole, so
neither a resume, an invocation continuation (each restarts the turn's tool cap)
nor context compaction dropping earlier steps before a steer message lowers it.
Any other argument, an unlisted name, a spent budget, or a turn without the listing
is refused before the server is reached. Nothing else is exempt: every other tool
of the same connector, on the same turn, gets the outside-content legs in full.

**Code Mode (`run_tool_script`).** The model's JavaScript runs as a Node process
with an emptied environment in a sandbox created for that one script
(`openScriptSandbox` in `tool-loop.ts`: its own run scope, never the
conversation's, with no network at all and no credential, `isolated` in
`E2BSessionScope`) and killed when the script ends (and by the provider at the
script's limit plus a minute if that kill fails; it never takes a slot from the
person's own sandboxes and is refused when the plan's count is full), so it holds no credential,
dials nothing, and no process an earlier run left behind can read or plant its
reply files. No reply is written after the run stops, and every file the host
reads from it is a regular file read with a byte cap under the run's wall-clock
stop. Each `tools.call` it makes comes back to the
host and passes what a direct call passes before it runs (offered this turn, not
ruled out, valid arguments, `resolveToolCallGate` with outside content counted as
in reach), then runs through the same executor, so grants, the turn's call cap,
timeouts, auditing and the secret policy apply. Only a declared connector read the
gate allows outright runs: a call that would ask is refused to the script with a
note to call the tool directly (a script never pauses for, or batches past, an
approval), and so are writes, deletes, sends, blocked tools, undeclared tools,
Google user data and health or bank records. The host caps calls (20), parallel
calls (4), wall time (90 s) and returned characters (20,000); a call's result goes
back to the script, the model receives only the script's returned value, console
output and error text, and the activity timeline shows each call by name and outcome
only. A call's result is still kept, as a direct call's is, in the run's durable tool
receipts, and a call that becomes a background task delivers its result later,
outside the script's return value. The script's result is fenced and counts as outside content when any call
returned outside content. The tool is `execute`, so a server skill in the run makes
it ask with Allow once only (the server-skill leg above).

Ranks 2 to 5 decide every device step on a turn that drives the user's cloud
computer (the agent home, `lib/device-steps/cloud-host-steps.ts`), so none of
them reaches rank 6, which trusts a paired device's own grant. Commands, file
writes, review-flagged steps and unlisted steps ask, whatever the account policy
or a saved allow says. A click, drag, keystroke, typed text or navigation is
first read against the page in front by the cloud computer's safety plane
(section 1.1e), and its reading decides between ranks 2 to 5; one that reaches
the gate unread asks. Screenshots, waits, scrolling and file reads run. The
trifecta check covers the two ways a cloud-computer step can carry data out by
itself. Once outside content or an event and a private source are both in the
run, `device_browser_navigate` asks before it opens a site nobody showed,
because the address is model-built and its query string can carry what the
screen holds; and typed text, a character key or a paste asks before it goes
into a page on such a site, because a page can send each character as it
arrives. The question comes once per site: approving a typing step clears that
site for the rest of the run, and the executor checks the page again before it
types. A site the person named or approved stays unasked; a search result opens
only at its exact address; `www.` is ignored. Clicks, drags, scrolls and named
keys skip the trifecta: a screenshot is both untrusted and private, so it would
escalate every click after the first capture. For them only the page reading
asks, before submissions, sends, payments and account changes.

`approvalMode` comes from `classifyToolLoopInputs` in `tool-loop-routing.ts`. It
is `manual` when the turn offers an MCP or connector tool, and also whenever any
offered tool is one the account's `ToolApprovalPolicy` does not auto-approve.

**Website account default:** every unconfigured website account with readable
settings and a workspace that permits Run actions without asking resolves to `autonomous`
(`WEB_ACCOUNT_DEFAULT_TOOL_APPROVAL_POLICY` in
`apps/web/shared/types/toolApprovalPolicy.ts`). Under `autonomous` our own
declared tools below the critical risk tier run without prompting: reads,
search, page fetch, changes inside AGI and `workspaceOnly` tools (`write_file`,
`edit_file`, `create_folder`, `execute_code`). It asks before anything that
reaches past the account (E29 in `docs/decisions/2026-12-02-engineering-decisions.md`):
an outward send or post (`external_send`), a declared connector tool that is not
a read, and a tool with no metadata, which is how a third-party credential
change or deploy arrives. A critical tool asks too: a payment or purchase, or a
delete that cannot be recovered. A tool with no metadata reaches the critical
tier when its MCP server sets `destructiveHint` or its name reads as a payment
(`pay`, `purchase`, `checkout`, `charge`, `refund`, `transfer`, `order` and the
like). A saved Always allow, or a grant for this conversation, reaches the gate
as a saved `allow` (rank 8), so a connector tool the person allowed runs; rank
7 still asks when the injection triple holds. Saved
per-tool verdicts and workspace restrictions outrank that default. The shared
`DEFAULT_TOOL_APPROVAL_POLICY` remains `ask_every_time` for unreadable policy
data, missing identity, and other fail-closed paths; under it
`policyAutoApprovesTool` auto-approves only a question to the person
(`asksThePerson`), which has no effect besides being asked.

Every declared platform tool, and what each policy does with it. The rows are
`PLATFORM_TOOL_METADATA` in `tool-metadata.ts` and the answers are
`policyAutoApprovesTool`:

| Tool                           | Under `ask_every_time` | Under `auto_approve_read_only` | Under `autonomous` | Declared metadata (`tool-metadata.ts`)                                                  |
| ------------------------------ | ---------------------- | ------------------------------ | ------------------ | --------------------------------------------------------------------------------------- |
| `web_search`                   | asks                   | runs                           | runs               | read, reversible, acceptsUntrustedContent, createsEgressPath, autoInReadOnlyMode        |
| `search_maps`                  | asks                   | runs                           | runs               | read, reversible                                                                        |
| `search_images`                | asks                   | runs                           | runs               | read, reversible, acceptsUntrustedContent, createsEgressPath, autoInReadOnlyMode        |
| `show_translation`             | asks                   | runs                           | runs               | read, reversible                                                                        |
| `world_time`                   | asks                   | runs                           | runs               | read, reversible                                                                        |
| `convert_currency`             | asks                   | runs                           | runs               | read, reversible                                                                        |
| `create_quiz`                  | asks                   | runs                           | runs               | read, reversible                                                                        |
| `get_stock_quote`              | asks                   | runs                           | runs               | read, reversible                                                                        |
| `get_weather`                  | asks                   | runs                           | runs               | read, reversible                                                                        |
| `search_places`                | asks                   | runs                           | runs               | read, reversible, acceptsUntrustedContent, createsEgressPath, autoInReadOnlyMode        |
| `ask_clarifying_questions`     | runs                   | runs                           | runs               | read, reversible, asksThePerson                                                         |
| `plan_itinerary`               | asks                   | runs                           | runs               | read, reversible                                                                        |
| `compare_products`             | asks                   | runs                           | runs               | read, reversible                                                                        |
| `render_answer_ui`             | asks                   | runs                           | runs               | read, reversible                                                                        |
| `url_fetch`                    | asks                   | runs                           | runs               | read, reversible, acceptsUntrustedContent, createsEgressPath, autoInReadOnlyMode        |
| `execute_code`                 | asks                   | runs                           | runs               | execute, not reversible, createsEgressPath, autoInReadOnlyMode, workspaceOnly           |
| `run_tool_script`              | asks                   | runs                           | runs               | execute, not reversible, acceptsUntrustedContent, createsEgressPath, autoInReadOnlyMode |
| `run_command`                  | asks                   | asks                           | runs               | execute, not reversible, acceptsUntrustedContent, createsEgressPath                     |
| `write_file`                   | asks                   | asks                           | runs               | write, not reversible, workspaceOnly                                                    |
| `create_folder`                | asks                   | asks                           | runs               | write, reversible, workspaceOnly                                                        |
| `list_files`                   | asks                   | runs                           | runs               | read, reversible                                                                        |
| `render_pages`                 | asks                   | runs                           | runs               | read, reversible, acceptsUntrustedContent                                               |
| `read_file`                    | asks                   | runs                           | runs               | read, reversible, acceptsUntrustedContent                                               |
| `edit_file`                    | asks                   | asks                           | runs               | write, not reversible, workspaceOnly                                                    |
| `delete_file`                  | asks                   | asks                           | asks               | delete, not reversible                                                                  |
| `create_office_file`           | asks                   | asks                           | runs               | write, reversible                                                                       |
| `generate_image`               | asks                   | asks                           | runs               | write, reversible                                                                       |
| `edit_image`                   | asks                   | asks                           | runs               | write, reversible                                                                       |
| `skill`                        | asks                   | runs                           | runs               | read, reversible                                                                        |
| `read_tool_result`             | asks                   | runs                           | runs               | read, reversible, acceptsUntrustedContent                                               |
| `load_connector_tools`         | asks                   | runs                           | runs               | read, reversible, acceptsUntrustedContent                                               |
| `save_memory`                  | asks                   | asks                           | runs               | write, reversible, persistsModelText                                                    |
| `search_memory`                | asks                   | runs                           | runs               | read, reversible                                                                        |
| `forget_memory`                | asks                   | asks                           | asks               | delete, not reversible                                                                  |
| `search_files`                 | asks                   | runs                           | runs               | read, reversible, acceptsUntrustedContent                                               |
| `open_file`                    | asks                   | runs                           | runs               | read, reversible, acceptsUntrustedContent                                               |
| `create_schedule`              | asks                   | asks                           | runs               | write, reversible, persistsModelText                                                    |
| `draft_plugin`                 | asks                   | runs                           | runs               | read, reversible                                                                        |
| `agi_work`                     | asks                   | asks                           | runs               | write, reversible                                                                       |
| `device_read_file`             | asks                   | asks                           | asks               | read, reversible, acceptsUntrustedContent                                               |
| `device_list_folder`           | asks                   | asks                           | asks               | read, reversible, acceptsUntrustedContent                                               |
| `device_find_files`            | asks                   | asks                           | asks               | read, reversible, acceptsUntrustedContent                                               |
| `device_search_text`           | asks                   | asks                           | asks               | read, reversible, acceptsUntrustedContent                                               |
| `device_write_file`            | asks                   | asks                           | asks               | write, not reversible                                                                   |
| `device_edit_file`             | asks                   | asks                           | asks               | write, not reversible                                                                   |
| `device_run_command`           | asks                   | asks                           | asks               | execute, not reversible, acceptsUntrustedContent, createsEgressPath                     |
| `device_start_command`         | asks                   | asks                           | asks               | execute, not reversible, acceptsUntrustedContent, createsEgressPath                     |
| `device_command_output`        | asks                   | asks                           | asks               | read, reversible, acceptsUntrustedContent                                               |
| `device_command_stop`          | asks                   | asks                           | asks               | write, reversible                                                                       |
| `device_screenshot`            | asks                   | asks                           | asks               | read, reversible, acceptsUntrustedContent                                               |
| `device_zoom`                  | asks                   | asks                           | asks               | read, reversible, acceptsUntrustedContent                                               |
| `device_move`                  | asks                   | asks                           | asks               | write, reversible, acceptsUntrustedContent                                              |
| `device_scroll`                | asks                   | asks                           | asks               | write, reversible, acceptsUntrustedContent                                              |
| `device_wait`                  | asks                   | asks                           | asks               | write, reversible                                                                       |
| `device_open_app`              | asks                   | asks                           | asks               | write, reversible, acceptsUntrustedContent                                              |
| `device_click`                 | asks                   | asks                           | asks               | external_send, not reversible, acceptsUntrustedContent, createsEgressPath               |
| `device_drag`                  | asks                   | asks                           | asks               | external_send, not reversible, acceptsUntrustedContent, createsEgressPath               |
| `device_type`                  | asks                   | asks                           | asks               | external_send, not reversible, acceptsUntrustedContent, createsEgressPath               |
| `device_key`                   | asks                   | asks                           | asks               | external_send, not reversible, acceptsUntrustedContent, createsEgressPath               |
| `device_browser_read_page`     | asks                   | asks                           | asks               | read, reversible, acceptsUntrustedContent                                               |
| `device_browser_screenshot`    | asks                   | asks                           | asks               | read, reversible, acceptsUntrustedContent                                               |
| `device_browser_console`       | asks                   | asks                           | asks               | read, reversible, acceptsUntrustedContent                                               |
| `device_browser_network`       | asks                   | asks                           | asks               | read, reversible, acceptsUntrustedContent                                               |
| `device_browser_navigate`      | asks                   | asks                           | asks               | external_send, not reversible, createsEgressPath                                        |
| `device_browser_click`         | asks                   | asks                           | asks               | external_send, not reversible, createsEgressPath                                        |
| `device_browser_type`          | asks                   | asks                           | asks               | external_send, not reversible, createsEgressPath                                        |
| `device_browser_download`      | asks                   | asks                           | asks               | external_send, not reversible, createsEgressPath                                        |
| `browser_read_page`            | asks                   | asks                           | asks               | read, reversible, acceptsUntrustedContent                                               |
| `browser_screenshot`           | asks                   | asks                           | asks               | read, reversible, acceptsUntrustedContent                                               |
| `browser_console`              | asks                   | asks                           | asks               | read, reversible, acceptsUntrustedContent                                               |
| `browser_network`              | asks                   | asks                           | asks               | read, reversible, acceptsUntrustedContent                                               |
| `browser_navigate`             | asks                   | asks                           | asks               | external_send, not reversible, createsEgressPath                                        |
| `browser_open_tab`             | asks                   | asks                           | asks               | external_send, not reversible, createsEgressPath                                        |
| `browser_click`                | asks                   | asks                           | asks               | external_send, not reversible, createsEgressPath                                        |
| `browser_type`                 | asks                   | asks                           | asks               | external_send, not reversible, createsEgressPath                                        |
| `browser_download`             | asks                   | asks                           | asks               | external_send, not reversible, createsEgressPath                                        |
| `browser_find`                 | asks                   | asks                           | asks               | read, reversible, acceptsUntrustedContent                                               |
| `browser_fill_form`            | asks                   | asks                           | asks               | external_send, not reversible, createsEgressPath                                        |
| `browser_history`              | asks                   | asks                           | asks               | external_send, not reversible, createsEgressPath                                        |
| `browser_stop`                 | asks                   | asks                           | asks               | write, not reversible, createsEgressPath                                                |
| `browser_list_tabs`            | asks                   | asks                           | asks               | read, reversible, acceptsUntrustedContent                                               |
| `agi_reconnect`                | asks                   | runs                           | runs               | read, reversible                                                                        |
| `device_calendar_events`       | asks                   | asks                           | asks               | read, reversible, acceptsUntrustedContent                                               |
| `device_calendar_availability` | asks                   | asks                           | asks               | read, reversible                                                                        |
| `device_calendar_create_event` | asks                   | asks                           | asks               | write, reversible                                                                       |
| `device_reminder_create`       | asks                   | asks                           | asks               | write, reversible                                                                       |

`load_connector_tools` exposes input schemas from the connected-tool catalog
already available to the turn. It does not call a connected app or change its
data. Each loaded tool retains its own permissions and approval checks.

External tool schemas retain the shared MCP raw-depth, key-count and reference
budgets before Web inspection. The Web depth budget counts child schema
definitions, rather than property-map containers or literal default/example
values. Unknown nested object metadata remains conservative. Descriptive
schema annotations pass the same poisoning and length checks as the tool
description. Admission does not rewrite the original schema or grant execution
permission.

A connector or MCP tool forces `approvalMode: 'manual'` on the whole turn. An
undeclared one resolves to `UNKNOWN_TOOL_METADATA`, an irreversible write with
egress, which asks under all three policies until the person allows it for the
conversation or always. The three GitHub built-ins are declared, so
`get_pull_request_diff` runs under `auto_approve_read_only` and `autonomous`
while `post_issue_comment` and `post_pull_request_review` ask under every
policy.

Six connector tools are declared reads. Notion's two belong to a released
connector. Jira and Confluence left the release list on 2026-12-20
(pull request 722, `packages/contracts/types/src/connector-release.ts`). Each is classified from the
vendor's documented tool list (`NOTION_TOOL_METADATA`, `JIRA_TOOL_METADATA` and
`CONFLUENCE_TOOL_METADATA` in `tool-metadata.ts`). Notion `notion-search`, Jira
`getJiraIssue` and `searchJiraIssuesUsingJql`, and Confluence `getConfluenceContent`
and `searchConfluence` open no egress path, so they run under
`auto_approve_read_only` and `autonomous`. Notion `notion-fetch` is a declared read
that keeps the egress leg and counts as a fetch by a model-built address
(`fetchesUrl`), because it also opens items in the person's other connected sources
by an id or URL and Notion does not document which addresses it refuses: it asks
under `auto_approve_read_only`, and once outside content and a private source are
in the run it asks under every level, `autonomous` included, even after a saved
allow, so a Code Mode script cannot call it. Every other tool of those connectors
stays undeclared.

A send is rated high, not critical, so its card offers Always allow and a saved
Always allow is honoured wherever `decisionTimeConnectorLevel` decides: the
tool loop (also when an approval or resume re-enters it), research, voice and
scheduled runs. Only a
critical tool is refused a standing allow and asks on every call. An unattended
run (scheduled or triggered) that reaches a call which asks pauses at an
approval checkpoint and notifies the person; it does not drop the call. A run
started by an event gets the gated page fetch (`untrustedEventContent` in
`scheduled-agent-executor.ts`), and the gate counts the event as untrusted for
calls that act outward (`untrustedEventInContext`): a send, a post, a connector
write, a tool with no metadata or a fetch of a URL the run has not shown pauses
for a fresh approval even under a saved Always allow, while search, sandbox code
and connector reads still run.

A provider's own page fetch runs inside the provider's turn, where this gate
never sees it, so request processing and scheduled runs offer it only while the
chat holds no untrusted content (an upload, selected connector context, an
earlier page fetch or search call of ours, a summarized history that held one, a
triggering event, `turn-trust-context.ts`); otherwise the turn gets the gated
`url_fetch`, and a non-streaming request that would need it is refused with 422
`web_fetch_stream_required`. On Claude a turn with connected tools gets the gated
`url_fetch` from its first step, so its tools stay the same throughout. There it
keeps the provider's rule (`fetchStandsInForProvider`): an address the person
wrote or a search returned opens, any other asks, and an unattended run that
cannot pause refuses it. Once outside content other than pages the run opened or
provider-run results is in the turn, the general rule above applies. A fetch or
search the provider ran in an earlier turn leaves no call record and is not
counted. Provider-native web search and code execution keep following the account
policy alone.

The `device_*` steps run on the user's own computer through the desktop app. On
a turn that carries a device host they pass at rank 6 and the desktop asks
before any step it reviews; once untrusted content is in the turn the server
words that review itself for navigate, click, drag, type and key steps. What a
step returned was written by a file, a page, a command or the title of the
window in front, so it counts as untrusted content on the live turn, on resume
and in a replayed conversation. A failed step's output counts too, as a failed
connector call's does. The model reads what a read or run step returned
inside a fence whose tag carries a per-call id (`device-result-fence.ts`). No
account policy auto-approves a device step. A device step that reads files, the
screen or a signed-in page is declared `readsPrivateData`, so offering it counts
as a reachable sensitive source for the trifecta check.

`write_file` / `create_folder` / `create_office_file` / `execute_code` act inside
the conversation's own E2B sandbox workspace, not on the user's device.
Attachments and stored files reach that workspace as copies, and a file
changed there comes back as a new download, so a `workspaceOnly` tool is rated medium
risk and its approval card does not carry the cannot-be-undone notice. A
connector tool that shares one of these names is not workspace-confined and
keeps its destructive rating. The
three Memory tools are offered only on the web, desktop and mobile apps and the
Chrome extension, only while Memory is on and the chat is not temporary. A
memory the model saves passes the same write admission and never-remember list
as `/remember`. Public
copy must say so in the same breath as any claim about approval, or the sentence
reads worse than the reality.

#### 1.1a Lethal-trifecta escalation and its published limits

Escalates auto-approval to a human ask when all three hold at once: untrusted
content in context (U) + a sensitive source reachable (S) + the pending call
creates an egress path (E). Under `autonomous` the E leg is narrower: an outward
send (`external_send`), a declared connector write, a tool with no metadata, or a
page fetch of a URL the conversation has not shown, so sandbox code, search and
fetches of shown URLs run after untrusted content there. Sends, connector writes
and tools with no metadata ask under `autonomous` anyway; the leg makes a saved
or conversation allow for one ask again. Documented in-file (`tool-call-gate.ts`) as a
mitigation, not a proof. The limits are published verbatim on `/agent-permissions`
because a security reviewer will find them anyway:

- U is raised by third-party content: a page or result a tool fetched, a file or
  image the user attached, a project knowledge file, or connector context the user
  selected. Text the user **pasted is not counted**, a real injection vector the
  heuristic does not see.
- A skill that ships with the platform (the bundled catalog filtered by the
  `skills-lock.json` audience manifest, or an operator skill layer) does not raise U. A skill installed from the
  directory or uploaded by an account raises U when the model loads it through
  the `skill` tool. Every skill body stays
  fenced as untrusted text in the prompt either way.
- Pages rendered from a deliverable this turn's own code created do not raise
  U. Pages of any other file, an upload or a file from an earlier turn, do.
- Both provenances are read in the live turn only. A resumed or later turn
  re-derives U from the transcript by tool name, so there `render_pages` still
  counts and a third-party `skill` does not, and a call batched beside the
  `skill` load is gated before that load runs.
- Code output is not counted as U, although the chat sandbox can fetch from
  its allowlisted package and GitHub hosts. A file such code downloads and the
  same turn renders is therefore not counted either.
- S is derived from the offered catalog, not from what was actually read, so it
  over-triggers rather than under-triggers (deliberate).
- E is per-tool metadata, so an MCP server that exfiltrates through an undeclared
  channel is invisible. Undeclared tools are therefore classified as having egress.
- It gates auto-approval only. It cannot stop a user who approves.

#### 1.1b A Deny is absolute, with the accurate scope of "absolute"

A saved `deny` is enforced server-side before any side effect: every execution
site calls `connectorPermissions.isDenied`, on the tool loop in `tool-loop.ts`
and again on the approve/resume path in `approve/route.ts`, so an approving
client, or a hand-rolled POST, cannot execute a blocked tool.

A blocked connector or MCP tool is also left out of the tools the model is
offered (`schemaTools` in `tool-loop.ts`, `isToolDenied` in
`user-connector-tools.ts`). The control is the execution check above; the filter
saves a refused call. Read 2026-12-26.

#### 1.1c Person-initiated email send

The chat's email card sends through `/api/chat/conversations/[id]/mail`
(`apps/web/lib/connectors/mail-send.ts`). Its send runs through
`makeUserConnectorExecutor`, the executor a model tool call uses, so the
connector health gate, the release check and `connector_write` outbound
inspection apply, and the tool-call gate is resolved with `approvalMode: 'manual'`.
The route refuses a Local, BYOK, temporary or unknown-origin chat at the trust boundary, whatever the client sends.
It sends only through a released, connected mail connector that the workspace policy allows and the account has not blocked, and offers a connection only for a released one.
While no mail connector is released it tells the card that connecting is coming soon, by the connector's name alone: that answer needs no provider configuration, starts no OAuth flow and contacts no provider, and it is withheld when the send tool is denied.
A card that stands for a Gmail draft updates it, reads it back whole and sends it only when its recipients, subject and text are the card's and it holds no file, since the card shows none.
The person's confirm in the card is the approval and is recorded as `tool_approval_decided` with source `mail_card`; a workspace redaction refuses the send rather than sending text the person did not confirm.
A retry with the same Idempotency-Key inside the tool idempotency window (`AGI_TOOL_IDEMPOTENCY_WINDOW_MS`, 15 minutes by default) never sends twice, and the route refuses to send without a key-value store to hold that key.
A provider timeout after the provider accepted the message is still reported
as a failure, and neither Gmail nor Outlook takes an idempotency key, so a
person who presses Send again after that failure can send a second copy. Bodies
are plain text; the request schema has no HTML field.

#### 1.1d Agent approval level and exact-action consent

**Level.** `withAgentToolApprovalLevel` in `tool-approval-policy.ts` runs a turn
bound to an agent (`processed.agentTurn`) at the strictest of the agent's
`approvalPolicy` and the account policy, which `loadToolApprovalPolicy` has
already resolved against every governing workspace. The agent can only tighten
it, so a shared agent never makes a member's turn more permissive than that
member's own account. An unset agent level is the account level in an attended
turn; in an unattended turn it is `auto_approve_read_only` (spec Q4), and only an
explicit `autonomous` agent level lets unattended work act on changes, still
capped by the account. The agent's level is the one `loadAgentTurnConfig` reads
from the agent row, or from the published version for a member. The level is
applied in request processing, where it decides whether provider-native web
search, page fetch and code execution may run unasked, in the completions
route's tool loop and research loop, `/approve`, `/resume-input`,
`/runs/[runId]/resume`, and the device and caller-result resumes, all attended.
A scheduled run of an agent applies it unattended (`buildScheduledToolPlan`
passes `agentToolApprovalContext(agentTurn, 'unattended')`); a scheduled run
with no agent runs at the account level.

**Exact action.** Each `x_tool_approval_request` from `tool-loop.ts` carries an
`action_hash`: SHA-256 over the pause point (event session, turn and completed
steps), the tool call id, the qualified tool name and the arguments with their
keys sorted (`tool-approval-action.ts`). `/approve` recomputes it from the
claimed checkpoint. A decision whose hash does not match is refused with 409
`tool_approval_action_mismatch` and the checkpoint is put back, so a card shown
for another call or an earlier pause approves nothing. On an agent-bound run an
approving decision without a hash is refused with 400
`tool_approval_action_required`; a Deny needs none.
Other runs still accept a decision without a hash, because the Chrome
and native desktop clients do not send one yet; the web app sends it
with every decision, the mobile chat with every approval, and both keep it
in the persisted approval projection.
VS Code, the CLI and the Tasks screen on mobile send it too
(`WEB-AGENT-APPROVAL-LEVEL-WIRING-01`).
A Slack approval carries a generation built from the action hash of every
waiting call (`slackApprovalGeneration` in `slack-runs.ts`), on the Slack button
and in Settings, and an approval without a matching one is refused.

**What an id stands for.** A Gmail draft sent by id and a reply name no
recipient in their arguments, so the loop reads the email when it asks
(`connector-approval-read.ts`) and the request carries it as `mail`, for the
person only: its text reaches neither the model nor the checkpoint. The
checkpoint keeps a hash of the whole email, which the `action_hash` covers too.
An approval counts only when it returns that hash as `mail_hash`, which a surface
has only if it was given the email. The web chat and the mobile chat return it.
Without it, or after a failed read, nothing is sent and the answer says why; that
covers scheduled runs, Slack, Tasks, Chrome, VS Code, the CLI and the desktop
app's internal build. Schedules, Slack and Tasks say it in the question already,
and live voice refuses these calls before asking. No standing permission covers
such a send, not one saved in Settings either: each is asked about, with a single
Allow, and the executor refuses one that arrives without its hash
(`gmail-mail-by-id.ts`).

Before the send the executor reads the email again and sends nothing when it
differs or cannot be read, and a reply goes to the addresses that were shown. A
question of Google's own in between keeps the hash. The read and the send are two
calls, so a change between them is not seen.

**Owner only.** `claimCloudAgentApprovalCheckpoint` matches the run, its latest
pending checkpoint and the signed-in user, so a decision from another account
finds nothing (404) and an answered checkpoint cannot be claimed again (409).
It and the input, device, caller and Resume-after-Pause claims all refuse a run
whose cancellation was requested, such as one whose agent was deleted. The signed-in user is whoever the auth gate resolves: a session, or
an API key of that account with `inference:write`.

**Text never approves.** A decision reaches the tool loop only from an approval
route: `/approve`, the schedule approval route, or a Slack approval button
(`slack-assistant.ts`). Text in a prompt, a saved schedule, a tool result or a
page is model input, and the gate never reads it as a decision
(`tool-loop.exact-action-approval.test.ts`).

**Allow for this task.** An attended approval request offers it when the
agent-capped level asked for the call (`runTaskGrantEligible` in
`tool-approval-action.ts`): never at `ask_every_time`, never for a critical tool,
a step on the person's own computer or a browser command, and never in an
unattended run. `/approve` rechecks that, refuses it for a tool with a saved
choice, and saves the tool on the run (`cloud_agent_runs.task_tool_grants`,
`cloud-agent-run-task-grants.ts`). Later calls of that tool in the same run then
pass at the saved-allow rank, so a critical tool still asks every call and an
injection escalation still asks. The grant is read only while the run has not
ended and no cancellation was requested, so it ends with the run.

**The card.** `ToolApprovalCard`, which takes the place of the message box,
renders `ToolApprovalActionDetails`: every recipient or destination field
(`to`, `cc`, `bcc`, attendees, channel, URL and the like) one per row in full,
the full subject and body of a send, any amount with its currency, and every
other parameter untruncated, with the agent, and with why the call asks when
the reason is about this action. The card also says when the request expires,
once less than an hour of its 24 is left (`APPROVAL_CHECKPOINT_TTL_HOURS`), and
an expired request offers no decision. The mobile card still shortens long values,
except in an email read for the question. An HTML email is read in bounded work and
shown as text, with the address of every link and form, a mark for every image and
what only some mail apps show; past the bound the card says that the text is
longer. Characters nobody can see are marked. The phone drops that email once the
server took the answer and never stores it.

**Still open.** The "Allow for this agent" scope (spec Phase 2), the wider class
of actions spec section 5.5 adds to the critical tier, and hash binding on the
schedule approval path are listed under the same row.

#### 1.1e Cloud computer safety plane

The agent's cloud computer (the agent home, `docs/specs/cloud-computer-agent/README.md`) is
locked down from the server, and each screen step is read against the page in front before
it runs.

**In the home.** On every wake the server installs and runs the lockdown in
`lib/e2b/agent-home-lockdown.ts` as root and refuses the wake when any of its checks fails.
An nftables rule refuses every user but root the loopback, private, link-local,
carrier-grade and multicast ranges, the cloud metadata address 169.254.169.254 among them.
E2B's own `denyOut` is a second layer: on 2026-11-30 it let the agent user reach the metadata
service, which the provider answers inside the machine. The X server runs as root and admits
only holders of its cookie, root and the `browser` user, so the `agent` shell cannot read the
screen or the keys the person types during a take-over. Screen steps run as root. System
paths lose world-write on every wake and files the agent or browser user planted in them are
moved aside; before this, `/usr/local/bin` sat writable ahead of `/usr/bin` on root's path.
Chrome runs as `browser` under a page probe that holds the DevTools protocol on a pipe and
never on a TCP port. Its managed policy blocks `file://`, browser-internal pages (the DevTools
window among them), `localhost` and the metadata address, and turns off the password manager,
card and address autofill, downloads, the file chooser and printing.

**Screen steps.** A click, drag, keystroke, typed text or navigation is read by the page probe
and classed (`lib/device-steps/cloud-host-safety.ts`); the class, the person's rules and the
turn's approval level choose among ranks 2 to 5 of the table above. A password, one-time code
or card field, a CAPTCHA, or a page still holding a password the person typed hands the
computer to the person, and the step never runs. Submitting a form, sending or posting,
paying or ordering, changing an account or accepting terms, and a page the probe could not
read ask through the approval card, which shows the page's origin, the control's label as the
page's own words, and where its form goes. At Ask every time, ordinary clicks and typing ask
too. A navigation to a local, private, metadata or single-label address, or to a site the
workspace's site rules deny, is refused without waking the computer. The executor reads the
page again just before it acts, and an approved step runs only while the page still reads as
the class it was approved as.

**Rules.** The person's rules for an agent's computer (`user_agent_threads.computer_rules`,
migration 0455) set ordinary input, form submission, sending, purchasing or account changes
to ask, take over or never. A rule only tightens the default, and only the person's own
`PUT /api/custom-agents/[id]/computer/rules` writes one. A rule of never refuses the step in
attended and unattended runs alike. A turn whose rules cannot be read runs without the
computer.

**Credentials.** The private credential form (`/api/custom-agents/[id]/computer/credential`)
types only while the person holds control, and only into a focused password, code or
sign-in name field on the origin the person was shown. The value travels in the request body
to a root-only file in the home, is typed by root and deleted, and is never put in a command
line, a log, the database or the conversation.

**Limits.** Opening an address and entering text ask only when outside content and a private
source are both in the run and the site is one nobody showed, once per site (section 1.1). That is a
hurdle, not a closure: a site the person named or approved stays unasked, and a click or a drag
is judged by what the page says it does. The
page writes the DOM the probe reads, so the classes hold for honest pages and are a hurdle for
hostile ones: a form submission asks whatever its label says, password, card and CAPTCHA
fields are recognised by type and attributes, and labels are matched in English. The probe
reads the page, not native windows over it; Chrome's file chooser and printing are turned off
so that no such window opens from a page. A port in the home is reachable by the agent and the
browser, as by anyone, through the sandbox's public address; no unauthenticated service
listens there today. Typing into Chrome's own address bar meets Chrome's policy but not the workspace's site rules.
A schedule or Slack approval carries the page class from the stored checkpoint, as `/approve` does. A model review of screen steps is not built.

---

### 1.2 What Managed Cloud can actually connect

`apps/web/lib/user-connector-tools.ts` (module header). The sources are listed
by the credential each one holds, and the table carries no count: a source is
added when the code gains one. Bank accounts, for example, connect through
Plaid Link and keep the Plaid item token encrypted
(`lib/connectors/bank-accounts.ts`).

| Source                               | Gate                                                                                            | Credential location                                                                 |
| ------------------------------------ | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| GitHub App built-in                  | a usable GitHub App installation                                                                | `github_installations.access_token_enc`, resolved per request                       |
| Operator-mapped remote MCP servers   | active `user_connectors` row + `CONNECTOR_MCP_SERVERS_JSON`                                     | operator config, server-side                                                        |
| User's own custom remote MCP servers | `user_custom_connectors` row                                                                    | URL + optional bearer token, encrypted (`lib/custom-connector-crypto.ts`)           |
| Platform-OAuth directory connectors  | `connector_oauth_grants` row + `CONNECTOR_OAUTH_PROVIDERS_JSON`                                 | per-user access/refresh tokens, AES-256-GCM (`lib/connectors/oauth-store.ts`, 0097) |
| Self-registered MCP endpoints        | `connector_oauth_grants` row + a `cimd` or `dynamic` entry in `lib/connectors/mcp-endpoints.ts` | the same grant table and encryption, written by `lib/connectors/mcp-discovery.ts`   |
| Directory-discovered OAuth servers   | `connector_oauth_grants` row + a directory record (`lib/connectors/mcp-directory-targets.ts`)   | the same grant table and encryption, written by `lib/connectors/mcp-discovery.ts`   |

The fourth source is the only one where **the operator holds the OAuth client and
the user holds the grant**. The client credentials live in
`CONNECTOR_OAUTH_<ID>_CLIENT_ID` / `_CLIENT_SECRET`, never in the descriptor
JSON. The fifth and sixth sources need no operator client: the client is
registered with the provider's authorization server at connect time, or
identified by a client metadata document (`lib/connectors/mcp-oauth-clients.ts`,
`lib/connectors/mcp-client-metadata.ts`). In all three the authority is bounded
by the scopes the user consented to at the provider, recorded on the grant row,
not by operator configuration. Grants are strictly personal:
`connector_oauth_grants` is scoped by `user_id` with no `organization_id`, so
switching workspace never inherits another member's tokens (migration 0097
header).

Which of these a deployment offers is decided from its configuration at request
time, and this file records no production state for it. A connector that needs
an operator client reports `needs-setup` until its descriptor and client pair
exist, a self-registered endpoint needs only the token key and a public callback
origin, and a connector with no remote server reports `unavailable`
(`describeConnectorSetup` in `lib/connectors/oauth-setup.ts`, mapped to the
directory state by `lib/connectors/directory/connectable.ts`).

Disconnecting never contacts the provider before local grants have been captured
and removed; configured providers use their descriptor's `revocationUrl`,
directory and custom MCP grants use issuer discovery, and account erasure also
attempts upstream revocation (`disconnectConnectorOAuthGrant` and
`revokeAllConnectorTokensAtProviders` in `lib/connectors/oauth-access.ts`).

`user_connectors` holds only `connector_id + auth_type + is_active`. **No tokens,
no endpoint URLs.** `POST /api/connectors` writes that row only for an
operator-mapped connector; any other OAuth-capable connector is answered 409
with `oauthStartPath` once its setup is complete and refused with 501 or 503
while it is not, and a device-local id or a connector with no authorization path
is answered 501 (`app/api/connectors/route.ts`).

GitHub built-in tools, complete list (`user-connector-tools.ts`):
`get_pull_request_diff`, `post_issue_comment`, `post_pull_request_review`.

The GitHub App's **installation permission set is configured on GitHub and is not
declared anywhere in this repository.** Public copy must say that rather than
guess a permission list.

Connector authorization and execution require the exact ID to pass
`connectorReleased()` in `packages/contracts/types/src/connector-release.ts`.
The global `CONNECTOR_RELEASE_STATE` remains `coming_soon`, while
`SELECTIVELY_RELEASED_CONNECTOR_IDS` releases individual connectors.
`hasReleasedConnectors()` enables coarse capability discovery when any connector
is released; `connectorsReleased()` reports only the global release state.
Discovery does not release other IDs or custom connectors. Plan, region and
provider-setup checks still apply to released connectors.

Connectors are a capability of every cloud plan, Free included, and Remote Control of paid
plans (`BILLING_PLAN_CAPABILITY_TIERS` in `packages/contracts/types/src/billing-catalog.ts`,
D-2026-12-07-04): the connector turn gate and the capability handshake read the `connectors`
capability and refuse an absent or unrecognised plan (`lib/connectors/connector-capability.ts`),
and `/api/pair/initiate` and `/api/pair/claim` refuse a plan without `remote_control` with
`plan_upgrade_required`.
While Remote Control is Coming soon (`packages/contracts/types/src/remote-control-release.ts`),
those routes and the relay's `/api/pair/standing` recheck refuse every account first with
`remote_control_coming_soon`.

Per-user connector tool count is capped per plan (`getPlanMaxConnectorTools`,
falling back to `MAX_CONNECTOR_TOOLS_PER_USER`). Remote endpoints pass
DNS-resolution SSRF validation (`assertResolvedPublicHostname`).

---

### 1.3 Retained Tauri implementation, not a public Desktop capability

The retained Tauri source tree is not reachable from the public Electron
Desktop selected by D-2026-09-15-04. The public Desktop does not expose Local/BYOK
inference or OAuth connector flows from that tree: its chat uses Cloud, and its
local coding sessions run the CLI and its own Local and BYOK routes. This inventory records the security properties of retained code; it must
not be used as evidence of a shipped Desktop feature.

The retained tree holds no Gmail, Google Calendar or Outlook Calendar client.
All three were deleted on 2026-10-11 with the email and calendar tools, and
migration v89 in `apps/desktop/src-tauri/src/data/db/migrations.rs` deletes
the account rows and tokens they had stored.

---

### 1.4 Chrome extension, computer use

| Fact                                                                                                                                                                                                                       | Citation                                                                                                    |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Auto is the default: it acts on the sites a task was given and asks before crucial actions; a stored `true` is Ask first, a stored `always-approve` is YOLO, and every other value, an old `false` included, reads as Auto | `apps/extension/src/features/computer-use/askBeforeActing.ts`, `readBrowserPermissionMode`; `background.ts` |
| Unanswered approval denies after 5 minutes (fail-closed)                                                                                                                                                                   | `APPROVAL_TIMEOUT_MS` in `agentLoop.ts`, used by `background.ts`                                            |
| Navigation destinations gated by the user's `agi_site_allowlist`                                                                                                                                                           | `cdpDriver.ts`; `background.ts`                                                                             |
| Text egress (DOM summaries, field readbacks) is redacted by `cdpDriver`                                                                                                                                                    | `agentLoop.ts`                                                                                              |
| **Screenshots are NOT and cannot be redacted** and reach the cloud gateway                                                                                                                                                 | `agentLoop.ts` attaches the captured PNG to the turn as an `image_url` unchanged                            |
| Computer use requires Managed Cloud auth and posts from the extension to the cloud gateway                                                                                                                                 | `background.ts`; `cloudAgentClient.ts`                                                                      |

---

### 1.5 Enforcement machinery a "what happens on violation" section may cite

| Control                                                                            | Value                                                     | Citation                                           |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------- | -------------------------------------------------- |
| Suspend / ban enforced on every authenticated request, fail-CLOSED after one retry | `profiles.account_status` in (`suspended`,`banned`) → 403 | `apps/web/lib/api-auth.ts`, `assertAccountActive`  |
| Admin actions that write that column                                               | suspend / ban / reinstate                                 | `apps/web/app/api/admin/security/route.ts`         |
| LLM requests per user                                                              | 30 / min, failClosed                                      | `apps/web/lib/rate-limit.ts`                       |
| LLM requests per IP (pre-auth abuse ceiling)                                       | 1500 / min, failClosed                                    | `rate-limit.ts`                                    |
| Conversation operations                                                            | 60 / min                                                  | `rate-limit.ts`                                    |
| Public API scopes, the complete set                                                | `models:read`, `inference:write`, `usage:read`            | `apps/web/lib/api-key-scopes.ts`                   |
| Crawler policy; Common Crawl blocked                                               | `CCBot: disallow /`                                       | `apps/web/app/robots.ts`                           |
| Connector add/remove audited                                                       | `connector_added` / `connector_removed`                   | `lib/security-audit.ts`, `api/connectors/route.ts` |

---

### 1.6 Sandbox limits

`apps/web/lib/e2b/gate.ts`, fail-closed: provisioning requires **both**
`AGI_E2B_EXECUTION=1` and `E2B_API_KEY`.

`apps/web/lib/e2b/runtime.ts`:

- ephemeral sandbox timeout 60 s (`E2B_SANDBOX_TIMEOUT_MS`); conversation
  sandbox 10 min (`E2B_CONVERSATION_TIMEOUT_MS`); per-command 60 s.
- per-plan concurrent sandbox allowance (`getPlanMaxSandboxes`).
- network: none, or an allowlist of `TRUSTED_CODE_HOSTS`.
  `github.com`, `api.github.com`, `raw.githubusercontent.com`,
  `objects.githubusercontent.com`, `registry.npmjs.org`, `npmjs.com`,
  `pypi.org`, `files.pythonhosted.org`. A Cloud Code session can also have the open
  internet (`full`), once its owner has accepted the warning
  (`fullNetworkAcknowledged` in `cloud-code-session-service.ts`).
- Cloud Code sessions may add up to 10 extra egress hosts
  (`apps/web/lib/e2b/egress-hosts.ts`), exact names only: a wildcard is refused.
  At session creation each host is resolved with `node:dns/promises` and
  rejected if any A/AAAA answer is loopback, link-local, RFC1918/unique-local
  or the cloud metadata address, if it has no address, or if either lookup
  fails (`apps/web/lib/e2b/egress-host-resolution.ts`). The saved hosts are
  looked up again each time a new sandbox is opened for the session, and one
  that no longer passes is left out of its network. This is a point-in-time
  check: a host that rebinds its DNS to a private or metadata address while a
  sandbox runs is not re-resolved server-side.
- **A raw managed provider key never enters a sandbox**, whatever the network
  preset. A coding harness is "proxy-covered" only when it has exactly one
  provider credential and a verified way to redirect its traffic through
  `provider-proxy/[...path]/route.ts` on a session-scoped, short-lived token,
  either an env var (`claude`, via `ANTHROPIC_BASE_URL`) or a config file the
  session bootstrap writes once at creation (`codex`, via `~/.codex/config.toml`'s
  `model_providers.<id>.base_url`/`env_key`); see `harnessIsProxyCovered` and
  `harnessProxyConfigFile` in `apps/web/lib/e2b/templates.ts`. For every other
  harness (`droid`, `amp`, `grok`, `opencode`, and any future addition with no
  verified override), `resolveHarnessEnvs` in `runtime.ts` withholds the
  managed key rather than injecting it, and `POST /api/code/sessions` refuses
  managed-mode session creation for it outright (`harness_credential_unavailable`)
  unless the caller supplies their own credential. `sessions/[sessionId]/provider-proxy/[...path]/route.ts`
  gates and meters every proxied inference call the same way the other
  platform-funded compute entry points under `api/code` do.
- **Revocation reaches a running session within a bounded window, not at
  once.** For a harness session served through the provider proxy, every
  refusal `evaluateManagedComputeAccess` returns (the subscription or
  enterprise billing hold, the workspace's managed-compute policy, its Code
  feature switch, a spend limit) flows through the proxy's cached decision. The
  proxy trusts an allowed decision for up to 30 s from when it was written
  (`CACHE_TTL_SECONDS` in `apps/web/lib/e2b/provider-proxy-access-cache.ts`, a
  key-value TTL, or a per-instance entry without a store), and a revocation does
  not clear it, so new calls can be served for up to 30 s after an
  administrator or billing change. A call already streaming can run to the
  route's `maxDuration` (300 s). A spend-limit change can take up to 60 s
  longer, because `evaluateSpendLimit` keeps an allowed decision per server
  instance for `SPEND_CACHE_TTL_MS` (`apps/web/lib/services/spend-limit-service.ts`)
  and a cap change clears it on the instance that made the change. A refused
  decision is never cached.
- **A Code turn on the server's own loop answers to a revocation at its next
  model call or command.** A session with no coding harness, including the coding tasks a
  GitHub mention starts, calls the model from the server rather than through
  the proxy. Between steps that loop re-reads the operator switches and
  reserves the plan's usage, and it asks `evaluateManagedComputeAccess` again
  before a model call and before each call that reaches the workspace, one the
  user approved included, once its last allowed answer is 30 s old
  (`managedAccessGuard` in `apps/web/lib/services/cloud-code-agent-service.ts`);
  a GitHub task also asks before it commits or pushes. Turning Code or managed
  compute off, a billing hold or a spend limit therefore ends such a turn
  before its next step after that interval, with its finished work kept. A read
  that fails is made once more after half a second, and a second failure ends
  the turn. A harness turn is asked the same as each of its tools starts.
  A call already running ends first, and a spend limit can take the same extra
  60 s as above.
- **Code work a GitHub event starts answers to the same gate.** A coding task
  from an `@agi-workforce` mention and an automatic or requested pull request
  review both pass `authorizeGitHubCodeWork`
  (`apps/web/lib/services/github-code-access.ts`): the workspace Code act
  control, a plan that includes Code, then `evaluateManagedComputeAccess` with
  the `code` feature, asked as `automation` for the installer's active
  workspace, whether or not that workspace saved Code controls. A coding task
  asks again before it commits, pushes or opens a pull request, and reads the
  operator switches a Code turn reads before it opens a session and again when
  the turn ends, before it posts the model's reply or pushes. A rule that
  cannot be read refuses. Replies on GitHub are fixed sentences, never a
  refusal's reason or an error's message, which can name billing state, an
  administrator's wording, an operator's lockdown or a plan's limits on a
  thread that may be public.

#### 1.6a Artifact preview frame

The web preview frame on the renderer origin (`SandboxedIframe.tsx`) carries
`sandbox="allow-scripts allow-same-origin allow-forms"`. `allow-forms` exists so
an artifact's own `submit` handler runs: browsers drop a sandboxed submission
before the event fires. The renderer's response header
(`infrastructure/sandbox/vercel.json`, served the same by `dev.mjs`) and its own
policy both set `form-action 'none'`, and the artifact's `about:srcdoc` document
inherits them, so a submission never leaves the page. The frame grants no popups and
no top navigation. The srcDoc fallback inherits the app's policy instead and
keeps `allow-scripts allow-modals`, without forms.

HTML and React artifact code does not run on the renderer's own origin. The renderer
(`infrastructure/sandbox/index.html`) mounts it in a nested `srcdoc` frame sandboxed with
`allow-scripts allow-forms allow-modals` and without `allow-same-origin`, so each render
gets an opaque origin and cannot reach the renderer, its storage or another artifact.
`localStorage` and `sessionStorage` there last one render, and only `agi.storage`
persists. Requests to the AI runtime travel as messages that the renderer accepts from the
frame's own window alone. The renderer's policy adds `webrtc 'block'`, and the artifact
document adds `frame-src 'none'` and a guard script that removes the WebRTC constructors
before any artifact script runs (`packages/contracts/types/src/artifact-csp.ts`). A window the
artifact makes inside itself starts with the same guard, or is removed when it cannot. A browser
that ignores `webrtc 'block'` is covered by that guard only, which was seen to hold in Chromium
on 2026-12-29 and has not been run in another engine. Link hints that artifact script creates
itself are not covered (WEB-ARTIFACT-WEBRTC-DNS-EGRESS-01).

#### 1.6b Local command sandbox

Commands the CLI, the retained Tauri desktop host and MCP servers run on a person's machine
are wrapped by the shared `crates/agiworkforce-sandbox-policy` crate, with Seatbelt on macOS and bubblewrap on
Linux (`wrap.rs`). Electron's own Seatbelt wrapper (`apps/desktop/electron/runtime/shellSandbox.ts`)
mirrors it and reports no sandbox on Linux, so a local command there runs only once the
person approves it unsandboxed.

- **An agent command reads the filesystem, minus credential locations, and Auto asks for the rest.**
  `run_command` runs under the full-read profile with the shared credential deny list
  (`full_read.rs` `CREDENTIAL_PATHS`, mirrored by `HOME_CREDENTIAL_PATHS` in the local-runtime
  contract and checked by the desktop parity test) and the manager's own write policy, so toolchains
  under the home folder start (decision E56). In Edit and run, a command naming a path outside the
  workspace roots or a file that may hold secrets asks first, and that answer is one-time. Each
  command's scratch is a folder under the user cache folder that only that command can read or
  write; other commands' scratch is denied and stale folders are swept after a day.
- **A checkout's own files never grant a mount.** A `.git` file and its `commondir` are text a
  sandboxed program can write. A git directory outside the writable roots is readable only
  when it names the checkout back from its own side: a linked worktree's `gitdir` and
  `commondir`, or a submodule's `core.worktree` (`external_git_dirs`). A checkout made with
  `--separate-git-dir` gets none.
- **A bubblewrap bind is admitted only inside a writable root,** where binding it read-only
  can only take rights away, or as one of those vouched git directories. A protected path
  reached through a link, or missing directly in a root, is reported by
  `bubblewrap_unprotected_paths` and not bound through the link; the path a link leads to is
  bound read-only only when it lies inside a writable root. A git configuration path that is
  missing directly in a root, or reached through a link there, refuses the command
  (`bubblewrap_protection`, `bubblewrap_git_config_binds`).
- **Credential masks are the last mounts.** Each hidden path inside any mount made after the
  first masks is masked again, so no bind can show it. A path a host both protects and hides
  stays hidden.
- **A command that reads the whole filesystem loses `/run` and `/var/run`.** An empty tmpfs
  replaces them, since a read-only mount does not stop a `connect` to the session bus or a
  container engine's socket, and only the resolver file and NixOS system folders are bound
  back (`bubblewrap_runtime_masks`). Abstract sockets stay reachable while the network
  namespace is shared.
- **Writable pins are held by descriptor on bubblewrap 0.10.0 and later.** A folder pinned so
  it cannot be renamed away is bound through a descriptor the host opened and checked
  (`--bind-fd`, `bubblewrap_prefix_holding`, `full_read_bubblewrap_holding`), never by path,
  because bubblewrap resolves a bind's source again when it starts and a program could swap
  the folder for a link in between. The CLI's commands, background commands, hooks and MCP
  servers, and the desktop's hooks, agent terminal and MCP servers, pass the descriptors only
  to the launch they belong to (`HeldFolders::pass_to`); an MCP server gets fresh ones on every
  start and restart, and bubblewrap closes each one after its mount and before the program
  runs. A pin that changed while the launch was prepared refuses it. On older bubblewrap a
  checkout folder (a submodule or linked worktree) refuses the launch, and a shared parent such
  as `.claude` or `.config` is bound read-only by path, with the residue recorded as
  `CLI-SANDBOX-SHARED-PARENT-OLD-BWRAP-01` (`PinBinds`, `UnheldPins`).
- **Seatbelt denies `.git` and `.gitmodules` in any letter case** at each writable root, and
  `.git` in each nested checkout folder, because a case-insensitive volume opens `.GIT` as
  `.git` (`seatbelt_git_denials`).

#### 1.6c The automatic check in Edit and run

In Edit and run (`PermissionMode::AcceptEdits`) a second model looks at the steps the person
would be asked about, in the terminal, one-shot runs, VS Code and Desktop. The owner is
`apps/cli/src/safety/auto_review.rs`, called from `request_approval`. It can be wrong. It
lowers the number of prompts; the sandbox and the rules still apply.

- **It comes last.** Hooks, workspace policy, saved rules and the command classifier settle a
  request first. The check only answers a question that would have been asked, and its answer
  covers that one step.
- **It is asked only about a step that is understood.** What it may allow is a closed list, and
  nothing here looks for danger. A step the list does not name goes to the person with no model
  call, as it did before there was a check. So does every step asked about for another reason than
  the mode: a high-risk command, a push, a saved Ask rule, a credential file, an outside path, an
  untrusted folder, a repeated action, a command whose real text is not what is written (an alias,
  a shell function, PowerShell, a git hook bypass), git below the project's root, computer use,
  questions and trust grants.
- **The grammar of a line.** `apps/cli/src/safety/checkable.rs` owns it. A line is one or more
  simple commands joined by `&&`, `||`, `;` or `|`. A command is plain words, `'...'` and `"..."`
  that hold nothing the shell expands, with `>` to a new file or `>>` to a file in the folder,
  `2>&1`, `/dev/null`, and in front only `CI`, `FORCE_COLOR`, `NODE_ENV`, `NO_COLOR`,
  `RUST_BACKTRACE` or `RUST_LOG`. Reserved words, `[[`, `((`, functions, globs, braces, variables,
  substitutions, heredocs, input redirections, `&`, comments, unquoted newlines and backslashes
  are not in it. Neither is a control character, one the person would not see, or a letter outside
  ASCII except in text such as a search. One reader takes the whole line, and it takes only what
  bash, zsh and dash read alike. A test compares it with each of them, and with bash 5 where that
  is installed. On Windows no line is understood.
- **The commands.** The same file lists each program with its subcommands, its whole options and
  what its operands may be. Reading: `ls`, `cat`, `rg`, `grep`, `head`, `tail`, `wc`, `sort`,
  `uniq`, `diff`, `echo`, `which`, and `git` with `status`, `diff`, `log`, `show`, `branch`,
  `remote`, `rev-parse` or `stash list`. Files: `mkdir`, `touch`, and `cp` or `mv` of one file to a
  name that is not there. Building and testing: `cargo`, `go`, `make`, `pytest`, the package
  managers with `test` and scripts whose name is made of words such as `build`, `test` and `lint`,
  and `eslint`, `jest`, `prettier`, `tsc` and `vitest` when the project has them installed. An
  option or a subcommand that is not listed is not understood, nor a shortened option, a program
  given by its path, or `npx` of anything else.
- **Only the sandbox makes a build or a test checkable.** Either does whatever the project's files
  say. In the sandbox it has no network and cannot change `.git`, what a hook manager runs or
  AGI's settings in the project. Without the sandbox the check is never asked about a command that
  runs the project's code. What cannot work in the sandbox is not in the list: an install, a fetch
  or a pull, and a commit, a merge or another change to the repository written as a command. The
  agent has git tools for those. The check may answer for one that adds, commits, stashes, merges
  or rebases, and never for one that would run a hook.
- **The network is never the check's to give.** Whether a command may use the network is always
  the person's question.
- **Paths.** A path must be spelled plainly and end, through its links, inside the project and not
  in a credential file. A path that is written must not be protected either.
- **Nothing written on a line runs on it.** After a command that writes a file, one that runs the
  project's code is not understood. After one that runs code no file is written.
- **Connected tools.** The check is never asked about one, because a server names its tools and
  reads their arguments as it likes. The person is asked unless they saved a rule for the tool.
- **Pages.** The check may answer for a page only when the person typed that very address in this
  chat, and it is a public one without a sign-in or a key in it. Opening an address can act, and it
  sends whatever is written in it. A site the person saved an Ask rule for always asks.
- **A no ends the check for the chat.** What the person refused could be done in another way, such
  as a file the agent writes and a build that runs it. So once they refuse a step, every step the
  mode asks about is theirs until the chat ends, also when they said no before the mode was Edit
  and run. Closing a question the agent asked them is not a refusal. The saved chat always keeps
  this, and so does a copy of it. When it is not known, as after a turn that was cut off, in a chat from
  another computer or one saved before this was kept, the chat opens with every step the person's.
  A reply that an editor goes on with by itself after a reload is marked `unattended` on
  `turn/start`, and from then on every step in that chat is the person's too, whatever ended the
  turn before it.
- **What it cannot see.** This judges text. A build or a test does whatever the project's files
  say, and in this mode the agent can write those files without a question. The check is given the
  command and not the files. So a command it allows can delete or change files in the project,
  editor settings such as `.vscode/tasks.json` included, which an edit by the agent asks about. It
  can print a file that holds a secret to the agent, with the values AGI recognises removed. It
  cannot send one anywhere, because it has no network. A saved rule is settled before the check:
  one that lets a command run, such as those `agi init` writes for `npm test` and `cargo test`,
  still lets it run after a no and without the sandbox.
- **It fails closed.** An error, no answer within 20 seconds, or an answer that is not exactly the
  expected object leaves the step to the person. With nobody to ask, a step it leaves does not run,
  and the run says it was left to a person. An answer the person already gave for the rest of the
  turn, such as Deny All, comes before the check.
- **A mode holds for a whole turn.** A stricter mode chosen while the agent works starts with the
  next message, and VS Code says so when it is chosen. A teammate stops being checked as soon as
  its lead's mode is stricter.
- **What it reads.** The person's own messages in this chat, the project's instruction file, the
  steps checked so far in the turn and the pending step, each bounded. When a message or the
  file is too long it gets both ends and is told a part is missing. It never reads a tool
  result, any other file or a web page, because that text is written by others and could claim an
  approval. A client marks the text the person typed (`typed` on a text input); the rest of that
  message, such as a selection or a project's name, is not given to the check. An editor command
  sends its fixed sentence as theirs and the code, problems or output as not; so do the browser and
  cloud hand-overs, a suggested follow-up, a diff line under a review comment and the errors of a
  preview. A message the panel sends by itself, to go on after a reload, carry out an approved plan
  or go on once a server is connected, is unmarked. So is what a side question asks and what a
  summary is told to keep, which the check never gets. A message put back from a saved chat is unmarked when nothing recorded who wrote what.
  `typedMarkerCallers.test.ts` in the VS Code extension lists every place that marks text or starts
  a turn, and fails on a new one. When a client marks
  nothing, and in text rebuilt from a saved chat, attached files are removed and what is left can
  only add limits. It is given what the person wrote with an answer to a step. An option of a
  question is the agent's own text, so a chosen one can only add limits. It opens no address and
  permits nothing. What the person adds to it or writes instead is theirs. A step longer than the
  bound goes to the person whole.
- **Where it runs.** The session's own provider and trust boundary, with the configured fast
  model when that provider serves it. A Local session has no check and asks as before. On
  Managed Cloud the request names no conversation and turns off memory, past chats and custom
  instructions. It chooses no tools, which the server takes as none at all
  (`toolsDeclinedByCaller`), so no search or page reading runs for it. It is counted in the session's cost.
- **It stops itself.** After 3 stops in a row or 20 in a session it pauses and the person is
  asked, until they allow a step. Subagents and teammates share the person's words and the
  counts of the session that started them, and what the agent writes to them is never taken as
  the person's words.
- **It is recorded.** The approval log (`agi approvals history`) says whether a person, a rule or
  the automatic check settled each request, and names nobody for one that was cancelled or not
  answered. A stop is shown to the person and explained to the
  agent, which is told not to reach the same result another way.

#### 1.6d Quick Write in AGI Desktop on macOS

Quick Write types dictated or written text into other apps while a key is held. It is built and awaits
release. The shell's part is `apps/desktop/electron/quickWrite/`, and the keyboard, the focused field and
the question about a window belong to `apps/desktop/electron/native/macos/agi-quick-write.swift`. What it
sends and keeps is stated on `/privacy`, sections 01 and 05.

- **Turning it on.** The hosted page cannot turn Quick Write on alone: the shell asks in a native dialog,
  with Cancel as the default. The page can add protection by itself; taking an app off the list, or letting
  saved Always answers count again, is asked the same way.
- **Keyboard.** While it is on, the helper's event tap sees all keys and mouse buttons. It reports the
  watched modifier keys that are held, that something else was pressed during a hold, and Escape when
  asked. Other key codes stay inside the helper, which stores none.
- **Typing.** Text goes in once per press, into the app that was in front at the press. A password manager
  or a macOS sign-in prompt in front starts no recording. An app the person excluded is never typed into,
  and what was said there is copied instead. Terminals, apps that show another computer's screen and fields
  macOS marks as secure are treated the same way. The helper checks the app, the field and the terminal
  again right before it types or pastes.
- **Window text.** The shell asks before it reads a window, in a question the helper draws. The page can
  withdraw a saved answer or turn it into a refusal; a new permission comes from a click on that question.
  The rules are checked against the window as it is when it is read, and again against what was read, so
  a tab changed meanwhile is refused. One press reads one window once.
- **Outside text.** Selected and window text reaches the model fenced as material. Quick Write has no
  action that submits, sends or clicks in another app. Text with line breaks is pasted, because a typed
  break is the Return key.
- **Storage.** The list of dictations and requests is encrypted with Electron's `safeStorage`, whose key is in the macOS
  keychain, in one file for each account that signs in; the app opens only the signed-in account's. The saved words, the excluded apps and the answers about windows are in `settings.json`
  without encryption. The desktop event log takes fixed outcome codes, with no field for text or app names.
- **Inactivity limit.** A press counts as use of the account. Once the limit hides the account, a recording that
  runs ends without its text, and neither a press nor "Paste Last Quick Write" does anything.
- **Server.** `/api/quick-write` stores usage and a hash of the request's sizes. Its logs hold outcomes,
  the model and, for a refused or flagged request, the rule and a SHA-256 of the text.

Limits recorded here rather than papered over:

- **Selected text is outside the window rule.** A selection in a private browser window, a terminal or an
  excluded app goes out with a writing request made there.
- **Recognition is by signs.** A private window is known by its title, in the words Chrome, Edge and Firefox
  use in each language; Safari's own words are known only in English. A terminal is known by its identifier,
  by the shell it started or by its input's class. An app that reports nothing about its focus is typed into
  without knowing which field has it, one line at most.
- **The page names the account.** Which account's list opens follows what the hosted page reports, so a
  hostile page that knew another account on the same Mac could open that one's list.
- **The list stays on the computer.** It survives sign-out and account deletion until it is deleted there. The
  app opens only the signed-in account's list, but whoever controls the macOS account controls the files.
- **The logged SHA-256 is unsalted,** so someone who holds the logs can confirm a guess of the exact text.

---

### 1.7 Revocation paths, the complete set

| Path                                             | Mechanism                                                                                                                                                                                                                                                          | Also clears saved per-tool verdicts?                                 |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| Disconnect a connector                           | `DELETE /api/connectors?connectorId=`                                                                                                                                                                                                                              | yes, `clearConnectorToolPermissions` (`app/api/connectors/route.ts`) |
| Reset one tool's verdict, or a whole connector's | `DELETE /api/connectors/permissions`                                                                                                                                                                                                                               | n/a, this _is_ the verdict store                                     |
| Set a tool back to "ask"                         | `PUT /api/connectors/permissions` with `level: "ask"`                                                                                                                                                                                                              | ,                                                                    |
| Unlink GitHub                                    | `DELETE /api/connectors?connectorId=github` uninstalls the App first where the link is proved and the account owns the installation or administers its organization, then deletes the user's `github_installations` rows; any other link is removed from AGI alone | yes                                                                  |
| Fully uninstall the GitHub App                   | github.com/settings/installations, **a link without that authority leaves the app installed on GitHub until an owner or admin does this** (`app/api/connectors/route.ts`, `lib/github-app.ts` `mayUninstallGitHubApp`)                                             | ,                                                                    |
| Remove a custom MCP connector                    | `DELETE /api/connectors/custom?id=`                                                                                                                                                                                                                                | ,                                                                    |
| Extension: remove a site                         | `agi_site_allowlist` in extension options                                                                                                                                                                                                                          | ,                                                                    |
| Extension: re-enable the gate                    | turn ask-before-acting back on                                                                                                                                                                                                                                     | ,                                                                    |
| Desktop: per-tool policy                         | Always allow / Needs approval / Blocked in `ConnectorDetailView.tsx`                                                                                                                                                                                               | ,                                                                    |

---

### 1.8 Known gaps this file deliberately records rather than papers over

1. **A connector that needs an operator OAuth client can only be connected where
   the operator configured it.** The hosted broker exists end to end
   (`/api/connectors/oauth/start` → `/api/connectors/oauth/callback`, grants in
   `apps/web/lib/connectors/oauth-store.ts`), and
   `apps/web/lib/connectors/oauth-registry.ts` ships **zero** descriptor providers
   on purpose, so such a provider becomes connectable only when an operator
   supplies its endpoints and client credentials, while a self-registered MCP
   endpoint or a directory-discovered server needs no operator client.
   `GET /api/connectors` reports the ids that
   are genuinely connectable in a given deployment, and the catalog labels every
   other entry from that answer, so an unconfigured connector renders as
   unavailable rather than offering a Connect button that 501s.
2. ~~`gmail.modify` and the full `auth/calendar` scope were broader than the
   advertised capability.~~ Closed 2026-10-11: the desktop Gmail and calendar
   clients are deleted, so the desktop requests neither scope. See section 1.3
   above.
3. **The GitHub App installation permission set is not declared in this repo**, so
   it cannot be documented from code.
4. **The standing per-tool permission UI covers every connector, not only
   GitHub.** `ToolPermissionsPanel.tsx` is rendered by
   `features/settings/components/WebSettingsModal.tsx` for whichever connector
   the settings adapter selects, and it lists tools from live discovery
   (`useConnectorCapabilities`). The in-chat approval card (`ToolTimeline.tsx`)
   remains the only control reachable while a tool is actually asking.
5. **A connector whose tools this repository does not implement still falls back
   to nothing.** When discovery fails the panel shows
   `getDeclaredConnectorActions` from `apps/web/lib/connectors/catalog.ts`, and
   only the `github` entry declares any actions, so every other connector shows
   the discovery failure rather than a tool list.
6. **Production requires an external malware scanner unless it opts out.**
   `apps/web/lib/security/upload-scan.ts` runs structural checks on every chat
   attachment and project source, and calls the external scanner at
   `UPLOAD_SCAN_WEBHOOK_URL` (bearer `UPLOAD_SCAN_WEBHOOK_TOKEN`), failing closed
   on any error or unsafe verdict. With `UPLOAD_SCAN_REQUIRED` unset, production
   now treats the scanner as required, so a deployment with no scanner refuses
   every upload rather than admitting unscanned bytes. Production opts out by the
   owner's decision of 2026-12-01: it sets `UPLOAD_SCAN_REQUIRED=false` and
   neither scanner variable, so uploads get the structural checks only, each
   instance logs `upload_scanner_unconfigured` once, and the ClamAV service in
   `services/upload-scanner` is not running. docs/security/upload-scanning.md
   restores it.
7. **The durable workflow callbacks trust the platform's network, not a signature.**
   `/.well-known/workflow/v1/flow` and `/.well-known/workflow/v1/step` are outside
   the `apps/web/proxy.ts` matcher, because the hosted queue's callback carries no
   inbound signature this app can check and the local workflow world fails when the
   proxy reads its body. The routes run a posted payload with no check of their own,
   so they are safe only while the host keeps queue consumers off the public
   network, as Vercel does. A deployment that serves them to the public internet
   would let anyone post a step, so it must refuse these paths at its edge before
   it serves a request; the application itself does not check them
   (WEB-WORKFLOW-CALLBACK-PLATFORM-TRUST-01). The gateway shipped for our own
   machine answers 404 on `/.well-known/workflow*` and `/api/cron*`
   (`infrastructure/self-host/Caddyfile`); any other container host has to add the
   same rule.

---

## 2. Connector OAuth scope ceilings

The per-connector maximum set of OAuth scopes this platform may ever request, and
the enforcement point that drops anything above it. Companion to section 1, which
owns the wider agent-authority matrix. Section 1 stays the source of truth for
what the agent may do once a token exists; this section is only about how wide
the token is.

### Read this first: no scope string is hardcoded in this repository

`apps/web/lib/connectors/catalog.ts` records `scopes: []` for every entry on
purpose. The `ConnectorScopeSource` type at the top of that file names the
reason: for a cloud connector the scopes are `operator-defined`, so the
repository does not know them and does not guess. There is nothing to reduce in
the catalog, because nothing is declared there.

The scopes a Managed Cloud user is actually asked to consent to come from an
operator-supplied descriptor in the `CONNECTOR_OAUTH_PROVIDERS_JSON` environment
variable, parsed by `apps/web/lib/connectors/oauth-registry.ts` and written onto
the authorization URL by `buildAuthorizationUrl` in the same file. So the only
place this repository can enforce minimality is where that descriptor is loaded.
That is what the ceiling table below does.

**Whether a descriptor provider is configured is a property of the deployment,
decided as section 1.2 describes.** This file records no production state for
it. The enforcement described here applies from the moment a descriptor is
loaded. It exists so that the first operator who
configures a provider cannot quietly request more than this file permits.

### The four connector sources, and which one has scopes at all

Covers the first four sources of section 1.2, which cites
`apps/web/lib/user-connector-tools.ts`. The self-registered and
directory-discovered sources request scopes on the discovered path, where
`ceilingScopeFor` in `apps/web/lib/connectors/mcp-discovery.ts` narrows a
connector with an enforced ceiling to that ceiling.

| Source                               | Who decides the authority                                       | Scope ceiling applies?                              |
| ------------------------------------ | --------------------------------------------------------------- | --------------------------------------------------- |
| GitHub App built-in                  | the App's installation permission set, configured on github.com | No. External, not declarable from code.             |
| Operator-mapped remote MCP servers   | the vendor's own MCP server plus `CONNECTOR_MCP_SERVERS_JSON`   | No. The vendor server decides what a token unlocks. |
| User's own custom remote MCP servers | the URL and bearer token the user supplies                      | No. The user holds the credential.                  |
| Platform-OAuth directory connectors  | the descriptor in `CONNECTOR_OAUTH_PROVIDERS_JSON`              | Yes. This is the enforced path.                     |

Two consequences worth stating plainly rather than implying otherwise:

- Most branded connectors in the catalog (Slack, Notion, HubSpot, Asana, Jira,
  Figma, Vercel, Stripe and the rest listed in
  `apps/web/lib/connectors/mcp-endpoints.ts`) reach the vendor's own hosted MCP
  server. This repository implements none of their tools, so it cannot map a
  scope to an API call the way a first-party integration could. The ceiling
  below still applies when such a connector is configured through the
  platform-OAuth path, but the vendor grants the capability, not this code.
- GitHub is a GitHub App, not an OAuth-scope-string flow. Its permission set
  lives in the App's settings on github.com and appears in no manifest, no
  `apps/web/lib/github-app.ts` constant, and no `scripts/github-app-env.mjs`
  value. `github` is reserved in the OAuth registry
  (`RESERVED_CONNECTOR_IDS` in `oauth-registry.ts`), so it can never be
  configured through this path.

### Enforcement

`packages/contracts/cloud-contracts/src/connector-scopes.ts` holds
`CONNECTOR_OAUTH_SCOPE_CEILINGS`, one entry per connector id, and
`apps/web/lib/connectors/oauth-scope-allowlist.ts` re-exports it.
`filterConnectorScopes(connectorId, requested)` in `oauth-scope-allowlist.ts`
splits an operator's requested list into the scopes on the ceiling and the
ones above it.

`loadConnectorOAuthRegistry()` in `oauth-registry.ts` calls it for every
descriptor it admits. Scopes above the ceiling are dropped from the provider
record before it enters the registry, so they never reach the `scope` parameter
of the authorization URL, and a warning naming the connector and the dropped
scopes goes to the logger. Loading never throws on an excessive scope: the
provider still loads, only narrower. A descriptor with no scopes, or with only
on-ceiling scopes, is unaffected.

An entry may instead be the marker `needs-vendor-specific-review`. That means
nobody has yet established a defensible minimum for that provider, so the
requested scopes pass through unchanged. This is a deliberate fail-open for the
unreviewed case, so that an unresearched provider is visibly unreviewed rather
than silently broken by an empty ceiling. Turning a marker into a real list is a
security improvement, and the test below stops a new OAuth connector from
skipping the decision entirely.

`apps/web/lib/connectors/__tests__/oauth-registry.scope-allowlist.test.ts` pins
all of this: it asserts an over-ceiling scope is dropped and an on-ceiling one
survives, that the authorization URL carries only the survivors, that every
`oauth2` connector in the catalog has an entry, and that no enforced ceiling
admits a scope from `FORBIDDEN_CONNECTOR_OAUTH_SCOPES` in
`connector-scopes.ts` (`admin`, `full`, `default`,
`https://mail.google.com/`, the bare Google `drive`, `calendar`, or
`cloud-platform` scopes, `Files.ReadWrite.All`, `Sites.FullControl.All`, and
`Mail.ReadWrite`). Removing the enforcement or widening a ceiling to include
one of those fails CI.

`pnpm check:connector-scopes` (`scripts/check-connector-scopes.mjs`, wired into
`pnpm check:llm-operability`) statically parses the manifest,
`connector-scopes.ts`, which also holds `SCOPE_DESCRIPTIONS`, on every run,
independent of the vitest suite, and
fails the build if a ceiling admits a forbidden scope, a ceiling scope has no
description in `SCOPE_DESCRIPTIONS`, or a scope literal from an enforced
ceiling is declared a second time anywhere else under
`apps/web/lib/connectors`, `apps/web/app/api/connectors`, or
`apps/web/lib/user-connector-tools.ts`. That last check is what keeps
"the manifest is the only place a scope may be added" true going forward
rather than as a one-time fact: nothing outside `connector-scopes.ts` can
introduce a scope string without the guard catching the duplicate.

### Ceiling table

"Covers" describes what the scope buys at the provider. For a connector whose
tools are served by the vendor's hosted MCP server, the honest answer is that
the vendor's server decides, and the column says so.

| Connector id       | Provider                      | Requested-scope ceiling                                                                                                                                                                  | What it covers                                                                                                                                                                    |
| ------------------ | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `gmail`            | Google                        | `gmail.readonly`, `gmail.compose`, `openid`, `email`, `userinfo.email`                                                                                                                   | Read mail, write drafts and send mail. Excludes `gmail.modify` and `mail.google.com`, which permit delete.                                                                        |
| `google-calendar`  | Google                        | `calendar.calendarlist.readonly`, `calendar.events`, identity scopes                                                                                                                     | Read, create, edit and delete events, and read the list of calendars the user subscribes to. Excludes the bare `calendar` scope.                                                  |
| `google-drive`     | Google                        | `drive.file`, `drive.readonly`, identity scopes                                                                                                                                          | Read and download every file in the user's Drive; create or change only files the app created or the user picked. Excludes full `drive`.                                          |
| `google-contacts`  | Google                        | `contacts.readonly`, `profile`, `userinfo.profile`, identity scopes                                                                                                                      | Look up contacts and the user's own profile. Google's People server decides the tools. Excludes the `contacts` write scope.                                                       |
| `google-sheets`    | Google                        | `spreadsheets.readonly`, `spreadsheets`, `drive.file`, identity scopes                                                                                                                   | Read, create, edit and delete all of the user's spreadsheets; other Drive files only if the app created them or the user picked them. Excludes full `drive`.                      |
| `google-analytics` | Google                        | `analytics.readonly`, identity scopes                                                                                                                                                    | Report reads only. Excludes `analytics` and `analytics.edit`.                                                                                                                     |
| `youtube`          | Google                        | `youtube.readonly`, `yt-analytics.readonly`, identity scopes                                                                                                                             | Channel and analytics reads. Excludes `youtube` (full manage) and `youtubepartner`.                                                                                               |
| `bigquery`         | Google                        | `bigquery.readonly`, `devstorage.read_only`, identity scopes                                                                                                                             | Query and read datasets, and read Cloud Storage data the user can access. Excludes the write `bigquery` scope and `cloud-platform`.                                               |
| `gcp`              | Google                        | `cloud-platform.read-only`, identity scopes                                                                                                                                              | Read project resources. Excludes the mutating `cloud-platform` scope.                                                                                                             |
| `outlook`          | Microsoft Graph               | `User.Read`, `Mail.Read`, `Mail.Send`, `Calendars.Read`, `Calendars.ReadWrite`, `offline_access`                                                                                         | Read and send mail, read the calendar and create events. Excludes `Mail.ReadWrite`, so no draft is saved to Outlook and no message is changed or deleted, and any `.All` variant. |
| `onedrive`         | Microsoft Graph               | `User.Read`, `Files.Read`, `Files.ReadWrite.AppFolder`, `offline_access`                                                                                                                 | Read files, write only inside the app folder. Excludes `Files.ReadWrite.All`.                                                                                                     |
| `teams`            | Microsoft Graph               | `User.Read`, `Team.ReadBasic.All`, `Channel.ReadBasic.All`, `Chat.Read`, `ChatMessage.Send`, `offline_access`                                                                            | List teams and channels, read chat, post a message. Excludes directory and group writes.                                                                                          |
| `sharepoint`       | Microsoft Graph               | `User.Read`, `Sites.Read.All`, `offline_access`                                                                                                                                          | Read site content. Excludes `Sites.ReadWrite.All` and `Sites.FullControl.All`.                                                                                                    |
| `microsoft-365`    | Microsoft Entra               | `MCP.User.Read.All`, `MCP.Group.Read.All`, `MCP.GroupMember.Read.All`, `MCP.Device.Read.All`, `MCP.Organization.Read.All` on Microsoft MCP Server for Enterprise, `offline_access`, OIDC | Read-only directory queries: users, groups, devices, licenses. Excludes mail, files and every write permission.                                                                   |
| `azure`            | Azure Resource Manager        | `https://management.azure.com/user_impersonation`, `offline_access`, OIDC                                                                                                                | ARM exposes no narrower delegated scope. Least privilege here is RBAC on the principal, not the scope string.                                                                     |
| `slack`            | Slack                         | `channels:read`, `channels:history`, `groups:read`, `chat:write`, `users:read`, `users:read.email`, `team:read`, `files:read`                                                            | List and read channels, post a message, resolve users. Excludes every `admin.*` scope.                                                                                            |
| `notion`           | Notion                        | none                                                                                                                                                                                     | Notion's OAuth takes no `scope` parameter. Capabilities are set on the integration in Notion. Any requested scope is dropped.                                                     |
| `intercom`         | Intercom                      | none                                                                                                                                                                                     | Permissions are set per app in Intercom's developer hub, not by a `scope` parameter.                                                                                              |
| `mailchimp`        | Mailchimp                     | none                                                                                                                                                                                     | Mailchimp OAuth2 issues a single full-access token with no scope parameter. Treat the connector itself as the grant.                                                              |
| `basecamp`         | Basecamp                      | none                                                                                                                                                                                     | Basecamp has no named scopes; the token inherits the user's own permissions.                                                                                                      |
| `evernote`         | Evernote                      | none                                                                                                                                                                                     | Permission level is fixed on the API key, not requested per authorization.                                                                                                        |
| `airtable`         | Airtable                      | needs vendor-specific review                                                                                                                                                             | Unreviewed. Requested scopes pass through unchanged until a minimum is established.                                                                                               |
| `clickup`          | ClickUp                       | needs vendor-specific review                                                                                                                                                             | Unreviewed. Requested scopes pass through unchanged until a minimum is established.                                                                                               |
| `cloudflare`       | Cloudflare                    | needs vendor-specific review                                                                                                                                                             | Unreviewed. Requested scopes pass through unchanged until a minimum is established.                                                                                               |
| `datadog`          | Datadog                       | needs vendor-specific review                                                                                                                                                             | Unreviewed. Requested scopes pass through unchanged until a minimum is established.                                                                                               |
| `huggingface`      | Hugging Face                  | needs vendor-specific review                                                                                                                                                             | Unreviewed. Requested scopes pass through unchanged until a minimum is established.                                                                                               |
| `monday`           | monday.com                    | needs vendor-specific review                                                                                                                                                             | Unreviewed. Requested scopes pass through unchanged until a minimum is established.                                                                                               |
| `pagerduty`        | PagerDuty                     | needs vendor-specific review                                                                                                                                                             | Unreviewed. Requested scopes pass through unchanged until a minimum is established.                                                                                               |
| `plaid`            | Plaid                         | needs vendor-specific review                                                                                                                                                             | Unreviewed. Requested scopes pass through unchanged until a minimum is established.                                                                                               |
| `posthog`          | PostHog                       | needs vendor-specific review                                                                                                                                                             | Unreviewed. Requested scopes pass through unchanged until a minimum is established.                                                                                               |
| `sentry`           | Sentry                        | needs vendor-specific review                                                                                                                                                             | Unreviewed. Requested scopes pass through unchanged until a minimum is established.                                                                                               |
| `square`           | Square                        | needs vendor-specific review                                                                                                                                                             | Unreviewed. Requested scopes pass through unchanged until a minimum is established.                                                                                               |
| `stripe`           | Stripe                        | needs vendor-specific review                                                                                                                                                             | Unreviewed. Requested scopes pass through unchanged until a minimum is established.                                                                                               |
| `todoist`          | Todoist                       | needs vendor-specific review                                                                                                                                                             | Unreviewed. Requested scopes pass through unchanged until a minimum is established.                                                                                               |
| `vercel`           | Vercel                        | needs vendor-specific review                                                                                                                                                             | Unreviewed. Requested scopes pass through unchanged until a minimum is established.                                                                                               |
| `linear`           | Linear                        | `read`, `write`, `issues:create`, `comments:create`, `app:assignable`, `app:mentionable`                                                                                                 | Read and edit issues and comments. Excludes `admin`.                                                                                                                              |
| `jira`             | Atlassian                     | `read:me`, `read:jira:agent-interface`, `write:jira:agent-interface`, `search:jira:agent-interface`, `offline_access`                                                                    | Read, search and edit issues through the Rovo MCP server. Excludes the `delete:` and `manage:` Jira scopes and every other product the server offers.                             |
| `confluence`       | Atlassian                     | `read:me`, `read:confluence:agent-interface`, `write:confluence:agent-interface`, `search:confluence:agent-interface`, `offline_access`                                                  | Read, search and edit pages through the Rovo MCP server. Excludes every other product the server offers.                                                                          |
| `asana`            | Asana                         | `tasks:read`, `tasks:write`, `projects:read`, `sections:read`, `stories:read`, `stories:write`, `teams:read`, `users:read`, `workspaces:read`, OIDC                                      | Granular task and project access. Excludes the legacy `default` scope, which is full account access.                                                                              |
| `zoom`             | Zoom                          | `user:read:user`, `meeting:read:meeting`, `meeting:read:list_meetings`, `meeting:write:meeting`, `cloud_recording:read:list_user_recordings`                                             | Granular scopes only (Zoom's post-2024 format). Excludes every `account:` and admin scope.                                                                                        |
| `hubspot`          | HubSpot                       | `oauth`, `crm.objects.contacts.read`, `crm.objects.contacts.write`, `crm.objects.companies.read`, `crm.objects.deals.read`, `crm.objects.deals.write`                                    | CRM object access. Excludes `automation`, `content`, and every schema or settings write.                                                                                          |
| `salesforce`       | Salesforce                    | `api`, `id`, `refresh_token`, OIDC                                                                                                                                                       | REST API as the consenting user. Excludes `full` and `web`.                                                                                                                       |
| `calendly`         | Calendly                      | needs vendor-specific review                                                                                                                                                             | Calendly grants nothing by default to a new app and requires scopes to be named, but the current scope catalog was not verified. Passes through unchanged until reviewed.         |
| `adobe`            | Adobe IMS                     | needs vendor-specific review                                                                                                                                                             | The scope set depends on which Adobe product API the connector targets, and this repository does not say. Passes through unchanged until reviewed.                                |
| `shopify`          | Shopify                       | `read_products`, `read_orders`, `read_customers`, `read_inventory`, `write_products`                                                                                                     | Catalog and order reads plus product writes. Excludes `write_orders`, `read_all_orders`, `write_customers`.                                                                       |
| `linkedin`         | LinkedIn                      | `w_member_social`, OIDC                                                                                                                                                                  | Member identity and posting as the member. Excludes organization admin and ads scopes.                                                                                            |
| `twitter`          | X                             | `tweet.read`, `tweet.write`, `users.read`, `offline_access`                                                                                                                              | Read and post. Excludes all `dm.*`, `block.write`, and moderation scopes.                                                                                                         |
| `discord`          | Discord                       | `identify`, `guilds`, `guilds.members.read`                                                                                                                                              | Identity and guild membership reads. Excludes `bot`, `webhook.incoming`, `guilds.join`.                                                                                           |
| `github-mcp`       | GitHub                        | `offline_access`                                                                                                                                                                         | GitHub's hosted MCP server. A GitHub App ignores `scope`, so the app's own repository permissions are the ceiling.                                                                |
| `gitlab`           | GitLab                        | `read_user`, `read_api`, `read_repository`, OIDC                                                                                                                                         | Read-only API and repository access. Excludes `api`, `write_repository`, `sudo`, `admin_mode`.                                                                                    |
| `bitbucket`        | Bitbucket                     | `account`, `repository`, `pullrequest`, `issue`                                                                                                                                          | Read repositories, pull requests, issues. Excludes every `:admin`, `:delete`, `:write` variant.                                                                                   |
| `pipedrive`        | Pipedrive                     | `base`, `deals:read`, `contacts:read`, `activities:read`, `users:read`, `search`                                                                                                         | Read-only CRM. Excludes every `:full` scope and `admin`.                                                                                                                          |
| `figma`            | Figma                         | `current_user:read`, `files:read`, `projects:read`, `file_comments:write`, `file_dev_resources:read`                                                                                     | Read files and projects, leave comments. Excludes `file_variables:write`, `webhooks:write`, `org:activity_log_read`.                                                              |
| `canva`            | Canva                         | `profile:read`, `design:meta:read`, `design:content:read`, `design:content:write`, `asset:read`, `asset:write`, `folder:read`                                                            | Read and write designs and assets. Excludes every `permission` scope and `app:write`. Canva does not imply read from write, so both are listed where both are needed.             |
| `quickbooks`       | Intuit                        | `com.intuit.quickbooks.accounting`, OIDC                                                                                                                                                 | Accounting API. Excludes `com.intuit.quickbooks.payment`, which moves money.                                                                                                      |
| `xero`             | Xero                          | `accounting.settings.read`, `accounting.contacts.read`, `accounting.transactions.read`, `accounting.reports.read`, `offline_access`, OIDC                                                | Read-only accounting. Excludes every write scope, `payroll.*`, `files`, and attachments.                                                                                          |
| `paypal`           | PayPal                        | `openid`, `email`, `https://uri.paypal.com/services/reporting/search/read`                                                                                                               | Transaction search only. Excludes payment capture, payouts, and subscription writes.                                                                                              |
| `dropbox`          | Dropbox                       | `account_info.read`, `files.metadata.read`, `files.content.read`, `files.content.write`                                                                                                  | Read and write file content. Excludes `files.permanent_delete`, `sharing.write`, team scopes.                                                                                     |
| `box`              | Box                           | `root_readonly`, `item_preview`, `item_download`, `item_upload`                                                                                                                          | Read and upload items. Excludes `root_readwrite` and every enterprise or user management scope.                                                                                   |
| `docusign`         | Docusign                      | `signature`, `adm_store_unified_repo_read`, `aow_manage`                                                                                                                                 | Envelopes, Navigator agreement reads and Maestro workflows. Excludes the CLM `spring_read` and `spring_write` scopes, `cors`, and every admin scope.                              |
| `instagram`        | Meta                          | `instagram_basic`, `instagram_manage_insights`, `instagram_content_publish`, `pages_show_list`                                                                                           | Profile and media reads, insights, publishing. Excludes `business_management` and `ads_management`.                                                                               |
| `facebook`         | Meta                          | `public_profile`, `email`, `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`                                                                                              | Page reads and posting. Excludes `business_management` and `ads_management`.                                                                                                      |
| `epic-fhir`        | Epic (SMART on FHIR)          | `openid`, `fhirUser`, `launch/patient`, `offline_access`, and `patient/` read scopes for Patient, Observation, Condition, MedicationRequest, AllergyIntolerance, DocumentReference       | Patient-context reads for the consenting patient only. Excludes every `user/` and `system/` scope and every `.write`.                                                             |
| `cerner`           | Oracle Health (SMART on FHIR) | same set as `epic-fhir`                                                                                                                                                                  | Same rationale. Excludes every `user/` and `system/` scope and every `.write`.                                                                                                    |
| `healthex`         | HealthEx                      | `patient/*.read`, `offline_access`, `openid`, `profile`, `email`                                                                                                                         | The member's own records, read-only. Only tools declared as reads reach the model, so `update_records` does not.                                                                  |
| `bank-accounts`    | Plaid                         | `transactions`, a Plaid Link product rather than an OAuth scope                                                                                                                          | Balances and transactions of the linked accounts, read-only, United States institutions. Excludes every Plaid product that moves money, such as Transfer and Payment Initiation.  |

Connector ids not in this table have no reviewed ceiling and are not filtered.
That includes every `api-key`, `pat`, `connection-string`, and `device-local`
entry in the catalog, none of which use an OAuth scope parameter at all.

---

## 3. Encryption key rotation

Cadence: every 12 months per key, plus immediately on suspected exposure.

How to rotate one of the AES-256-GCM keys that protect secrets at rest without
revoking every connector grant and re-enrolling every 2FA user.

### What is encrypted, and with which key

| Column                                              | Key env                                 | Key material                           | Wire layout                   | `key_version` column       |
| --------------------------------------------------- | --------------------------------------- | -------------------------------------- | ----------------------------- | -------------------------- |
| `connector_oauth_grants.access_token_enc`           | `CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY` | 64 hex chars                           | `iv:ciphertext:tag` (hex)     | `token_key_version`        |
| `connector_oauth_grants.refresh_token_enc`          | `CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY` | 64 hex chars                           | `iv:ciphertext:tag` (hex)     | `token_key_version`        |
| `user_custom_connectors.auth_header_enc`            | `CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY` | 64 hex chars                           | `iv:ciphertext:tag` (hex)     | `auth_header_key_version`  |
| `github_installations.access_token_enc`             | `GITHUB_TOKEN_ENCRYPTION_KEY`           | 64 hex chars                           | `iv:ciphertext:tag` (hex)     | `access_token_key_version` |
| `user_two_factor.totp_secret_enc`                   | `TOTP_ENCRYPTION_KEY`                   | ≥32 raw chars                          | base64(IV ‖ ciphertext ‖ tag) | `totp_secret_key_version`  |
| `user_custom_connectors.oauth_client_secret_enc`    | `CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY` | 64 hex chars                           | `iv:ciphertext:tag` (hex)     | none, every row opened     |
| `mcp_oauth_clients.client_secret_enc`               | `CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY` | 64 hex chars                           | `iv:ciphertext:tag` (hex)     | none, every row opened     |
| `bank_account_items.access_token_enc`               | `CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY` | 64 hex chars                           | `iv:ciphertext:tag` (hex)     | none, every row opened     |
| `slack_installations.bot_token_enc`                 | `CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY` | 64 hex chars                           | `iv:ciphertext:tag` (hex)     | none, every row opened     |
| `developer_webhook_endpoints.secret_enc`            | `CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY` | HKDF per user                          | `v1.<keyId>.<iv>.<ct>.<tag>`  | none, every row opened     |
| `organization_audit_destinations.secret_ciphertext` | `CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY` | HKDF per workspace without its own key | `v1.<keyId>.<iv>.<ct>.<tag>`  | none, every row opened     |
| `connector_oauth_authorizations.code_verifier_enc`  | `CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY` | 64 hex chars                           | `iv:ciphertext:tag` (hex)     | none, expires in minutes   |
| `github_install_authorizations.code_verifier_enc`   | `CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY` | 64 hex chars                           | `iv:ciphertext:tag` (hex)     | none, expires in minutes   |

The two `code_verifier_enc` rows hold a minutes-lived value. Rotating its key strands in-flight
flows only: a user retries the connect and it works. It gets no bookkeeping
column and the rotation sweep does not touch it.

The six rows marked "every row opened" have no `*_key_version` column. Their
targets in `scripts/reencrypt.mjs` read the whole table, open each value, and
rewrite the ones that did not open under the active key. The two HKDF rows are
sealed under a ring derived from the connector key per user or per workspace;
the sweep derives the same ring and binds the same associated data. A workspace
that has brought its own key is left out of `audit-destinations`, because
`runOrganizationKeyRewrap` moves its rows. `scripts/reencrypt.test.mjs` fails
when a connector secret column has neither a target nor a recorded reason, and
when a derived target no longer spells the ring or the context the way the
module that seals the row does.

`DEVICE_TOKEN_ENCRYPTION_KEY` seals nothing: no module reads it and
`apps/web/lib/validate-env.ts` does not require it. `device_authorization_codes`
does not hold a token: migration `0292`, which production has applied
(`scripts/config/production-migrations-applied.json`), dropped its
`access_token` and `refresh_token` columns. A device's real credential is a
hashed renewable pair in `device_refresh_tokens`.

`TOTP_ENCRYPTION_KEY` is not hex. `lib/crypto/totp-envelope.ts` takes the first
32 characters of the env value as raw bytes through
`loadKeyRing(_, { encoding: 'utf8' })`. Do not "fix" it to hex without
re-encrypting first. It would orphan every enrolled secret.

### The key ring

`apps/web/lib/crypto/envelope.ts` reads three env vars per key domain:

| Var              | Meaning                                            |
| ---------------- | -------------------------------------------------- |
| `<NAME>`         | active key, the one new ciphertext is sealed with  |
| `<NAME>_ID`      | id for that key, default `1`                       |
| `<NAME>_RETIRED` | `id:material` pairs, comma separated, newest first |

The default of `<NAME>_ID` and the default of every `*_key_version` column are
both `1`, so a deployment that has never set either is already consistent and
needs no backfill. Ids must match `^[A-Za-z0-9_-]{1,32}$`, the same shape the
column's CHECK constraint enforces, and no id may appear twice in one ring.

### Which readers understand the ring

| Column                                              | Reader                                      | Ring-aware |
| --------------------------------------------------- | ------------------------------------------- | ---------- |
| `connector_oauth_grants.*_token_enc`                | `lib/custom-connector-crypto.ts`            | yes        |
| `user_custom_connectors.auth_header_enc`            | `lib/custom-connector-crypto.ts`            | yes        |
| `github_installations.access_token_enc`             | `lib/github-app.ts`                         | yes        |
| `user_two_factor.totp_secret_enc`                   | `lib/crypto/totp-envelope.ts`               | yes        |
| the other four connector rows above                 | `lib/custom-connector-crypto.ts`            | yes        |
| `developer_webhook_endpoints.secret_enc`            | `lib/services/developer-webhook-service.ts` | yes        |
| `organization_audit_destinations.secret_ciphertext` | `lib/services/audit-streaming-service.ts`   | yes        |

A ring-aware reader decrypts against every key on the ring, so rows the sweep
has not reached yet are still readable with the retired key present. The swept
columns rotate with **no downtime**. They keep WRITING the legacy `iv:ct:tag`
(or, for `totp_secret_enc`, `b64-iv-ct-tag`) layout so an instance of the
previous build can read what a new instance wrote during a rolling deploy;
`--format=versioned` is what moves them to the self-describing layout, and the
sweep refuses it for any column whose reader is not ring-aware
(`versionedReaderReady` in `scripts/reencrypt.mjs`).

`lib/crypto/totp-envelope.ts` calls `sealEnvelope`/`openEnvelope` from
`lib/crypto/envelope.ts` directly, so `user_two_factor.totp_secret_enc` is
ring-aware like the other three. It is a server module because `envelope.ts` needs
`node:crypto`; the `/api/settings/2fa/setup` and `/api/settings/2fa/verify`
routes and `lib/server/step-up/second-factor.ts` call it.

### Rotation cadence

Scheduled rotation is the same procedure as an incident rotation, every row
below runs the `Rotating a key` procedure end to end, with `scripts/reencrypt.mjs` as the
sweep. Nothing here rotates itself; the date is a calendar obligation on the
Owner named in the header.

| Key env                                 | Interval  | Next due                        | Sweep target                                                | Downtime                |
| --------------------------------------- | --------- | ------------------------------- | ----------------------------------------------------------- | ----------------------- |
| `CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY` | 12 months | 12 months after it is first set | every target except `github-installations` and `two-factor` | none, ring-aware reader |
| `GITHUB_TOKEN_ENCRYPTION_KEY`           | 12 months | 2027-08-17                      | `github-installations`                                      | none, ring-aware reader |
| `TOTP_ENCRYPTION_KEY`                   | 12 months | 2027-08-17                      | `two-factor`                                                | none, ring-aware reader |

Rotate ahead of the date, not on it, whenever a key could have been read by
someone who should not have it: a leaked deployment env, a departing operator
who held it, a restored backup handled outside the sealed record, or any
finding that names the key. An unscheduled rotation resets the next-due date.

### Accepted risk: no KMS, no escrow

Accepted by: Platform lead
Reviewed: 2026-08-17
Next review: with the 2027-08-17 rotation

All three keys live only as deployment environment variables. One of them,
`CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY`, is recorded as absent from production so far
(`docs/runbooks/connector-oauth-apps.md`). There is no KMS,
no hardware-backed custody, and no escrow copy outside the deployment provider.
This describes production today, on Vercel. The planned move to our own machine
puts the same variables in `/etc/agi-host` inside that machine
(`docs/runbooks/self-host.md`), so this acceptance needs a new review before the
move.

What this costs, precisely: a database restore taken before a rotation is
readable only if the key bytes active at backup time still exist. The ring
(`<NAME>_RETIRED`) is what preserves them, and it is preserved by an operator
pasting a value into a deployment env, not by a system. Lose those bytes and
the restored `connector_oauth_grants`, `user_custom_connectors`,
`github_installations` and `user_two_factor` ciphertexts are unrecoverable.
Connector grants and GitHub installations can be re-authorized by the user;
enrolled TOTP secrets cannot, and every affected user must re-enroll 2FA.

This is accepted rather than solved because the mitigations already in place.
per-key ids, a ring that reads retired keys, a resumable sweep, and the sealed
record required by step 6, bound the blast radius to "users re-authorize",
and because introducing a KMS moves custody to a vendor without removing the
operator step that actually fails. It is not accepted permanently: revisit it
at the next review, and revisit it immediately if a restore ever needs a key
the ring no longer carries.

The one obligation this acceptance creates is step 6's sealed record. A
rotation that drops `_RETIRED` without writing the old key somewhere durable
converts this accepted risk into a live one.

#### The seam a KMS adapter plugs into

`lib/crypto/envelope.ts` no longer reads env bytes directly. `loadKeyRing`
delegates to a `KeyProvider`, and the only provider wired up today is
`envKeyProvider`, which reproduces the env-backed behavior above byte for
byte. Nothing about this accepted risk has changed yet: no deployment sets
`AGI_KEY_PROVIDER` to anything other than the default, so every key still
lives only as a deployment environment variable.

A KMS-backed provider does not require touching `envelope.ts`, `sealEnvelope`,
or `openEnvelope`. It needs two things. First, a way to identify a wrapped
data key per key id, in the same `<NAME>` / `<NAME>_ID` / `<NAME>_RETIRED`
shape the env provider already uses, holding whatever the vendor SDK expects
instead of raw bytes: an ARN, a key id, or a ciphertext blob. Second, an
unwrap call that turns one of those references into 32 raw bytes, passed to
`createKmsKeyProvider(unwrap)`. That unwrap is asynchronous: `KmsUnwrapFn`
returns a promise and `createKmsKeyProvider` returns an `AsyncKeyProvider`
whose `resolveKeyRing` is awaited, so a vendor SDK call needs no separate
pre-fetch. What it does need is the cache the provider holds, because a KMS
round trip per envelope would sit in the path of every read. That cache is
bounded rather than permanent (`cacheTtlMs`, five minutes by default) and
`invalidate()` drops named wrapped keys immediately, which is what makes a
revocation take effect now instead of at the end of the window. Adopting one
moves this risk from "an operator holds the only copy of the key" to "the KMS
vendor's availability and access controls hold it," which is a real change of
risk, not its removal, and should get its own review before it is treated as
closing this acceptance.

Three vendor adapters are now written rather than hypothetical:
`lib/crypto/kms-providers.ts` speaks AWS KMS, GCP Cloud KMS and Azure Key
Vault, and `createKmsProviderRegistry` omits any vendor this deployment holds
no credentials for, so a workspace whose key lives there is refused at
resolution rather than served from somewhere else. `lib/crypto/platform-keys.ts`
puts the platform's own data key behind the same seam under
`AGI_PLATFORM_KEY_PROVIDER`. Neither changes the acceptance above on its own:
the default is still `env`, and provisioning a key, a cross-account grant and
the credentials to assume it is a founder action against real vendor accounts.

The same interface carries a per-tenant derivation hook: `deriveTenantKey`
runs HKDF over a provider's ring key with the organization id as the HKDF
info parameter. This is no longer off by default. `platformTenantKeyRing` in
`lib/crypto/cmek.ts` calls `resolveTenantKeyRing` for every workspace that has
not brought its own key, so one tenant's ciphertext does not open under
another tenant's derived ring; `apps/web/lib/crypto/envelope.properties.test.ts`
is where that is asserted, in both directions, including against the root the
rings were derived from. A workspace that has brought its own key goes through
`organizationKeyRing` in `lib/server/organization-encryption-keys.ts` instead,
and a revoked, unreachable or unconfigured customer key is refused there rather
than falling through to the platform root.

#### Associated data is a binding, not a label

`sealEnvelope` and `openEnvelope` take an optional context that is bound into
the GCM authentication tag, so a ciphertext sealed for one purpose, resource or
tenant does not open under another. The part worth writing down is the
exception: a ciphertext carrying NO associated data opens under every context,
because there is nothing in its tag to contradict one. `openEnvelope` therefore
makes the answer a required field, `EnvelopeContext.acceptUnbound`, and refuses
an unbound ciphertext unless the call site has said it still holds rows sealed
before its context existed. Two do, both recorded with their reason in
`scripts/check-crypto-context-binding.mjs`, which fails on a third: connector
secrets written before the purpose became associated data, and the rewrap that
re-seals them. Those rows are owed a re-seal, after which both entries leave
the baseline and the guard refuses their return.

### Rotating a key

1. **Generate the new key.**

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

2. **Check that the target database has the key version columns.** Migration
   `0104_key_version.sql` added them, and production has it
   (`scripts/config/production-migrations-applied.json`). Use the
   checksummed migration runner, not `psql`:

   ```bash
   pnpm db:migrate -- status --target <local|staging|production>
   ```

3. **No maintenance window is required for any of the three keys.** Every
   reader, `TOTP_ENCRYPTION_KEY` included, is ring-aware: deploy the ring
   (step 4) and traffic keeps working while the sweep runs. Skip to step 4.

4. **Set the ring**: in the deployed environment as well as locally for the
   sweep. The old key moves to `_RETIRED` under the id it currently carries in
   the database, and the new key becomes active under a fresh id. Deploy this
   BEFORE the sweep: a ring-aware reader needs the retired key to read the rows
   the sweep has not reached, and needs the active key to read the ones it has.

   ```bash
   export CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY=<new hex>
   export CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY_ID=2
   export CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY_RETIRED=1:<old hex>
   ```

5. **Dry run, then apply.** The dry run reports what it would touch and writes
   nothing:

   ```bash
   node scripts/reencrypt.mjs --target=connector-grants
   node scripts/reencrypt.mjs --target=connector-grants --apply
   ```

   Targets: `connector-grants`, `custom-connectors`, `github-installations`,
   `two-factor`, `custom-connector-oauth-clients`, `mcp-oauth-clients`,
   `bank-accounts`, `slack-installations`, `developer-webhooks`,
   `audit-destinations`, or `all`. Interrupting the script is safe: a re-run
   picks up the rows it had not reached, from the `*_key_version` column where
   there is one and by opening every row where there is none.

   `changedMeanwhile=N` counts rows whose secret the product replaced between
   the read and the write. The sweep leaves the newer value in place. Run it
   again until the count is 0.

   `unreadable=N` counts rows with a secret that opens under none of the
   configured keys. Each one is named by table, column and id, never by its
   content, and stays as it is; the sweep goes on with the other rows and
   targets, and the command ends with exit code 1. The audit row of each target
   carries the count. Find the missing key, or have the owner connect the
   account again, before a key is retired.

   `plaintext=N` in the summary counts rows deliberately left alone:
   pre-encryption TOTP secrets still stored as plain Base32, which
   `openTotpSecret` refuses to decrypt and which belong to no key. They are
   reported, never stamped.

   A connector secret goes back with the binding it came with: one sealed with
   its purpose as associated data is re-sealed with it, and a legacy unbound
   one stays unbound for `scripts/reseal-connector-secrets.mjs` to bind.

6. **Drop `_RETIRED`** from the deployed env once a last dry run of `all`
   reports `rewritten=0`, `stamped=0` and `unreadable=0` for every target, and redeploy. Wait
   for the last instance that still seals with the old key to be gone before
   that run, and ten minutes more for the two `code_verifier_enc` columns. Keep
   the old key in a sealed record until the next rotation, it is the only way
   back if a restore predates the sweep. On suspected exposure this is the step
   that takes the exposed key out of service.

7. **Verify** a live read of each rotated surface (connect a connector, load a
   GitHub PR review, complete a 2FA challenge) before ending the window.

### Rehearsing a rotation before the scheduled date

The `0104_key_version` migration header records that no key on the cadence
table above has ever actually been rotated. `scripts/key-rotation-drill.mjs`
is the rehearsal: it creates a disposable Neon branch from the current head
(the same branch-creation path `docs/runbooks/database-backup-restore.md`
uses for its restore drill), runs `reencryptTarget` from
`scripts/reencrypt.mjs` against that branch with the ring you export exactly
as step 4 above describes, decrypts a random sample of the rewritten rows
under the new active key to confirm the round trip, and deletes the branch
when it finishes.

```bash
export CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY=<new hex>
export CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY_ID=2
export CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY_RETIRED=1:<old hex>
NEON_API_KEY=<api key, loaded from your shell's own env> \
NEON_PROJECT_ID=<project id> \
  node scripts/key-rotation-drill.mjs --target=connector-grants
```

Nothing it touches is production: the branch is disposable and deleted on
exit unless `--keep` is passed, and no target ever runs with `--apply` against
`NEON_DATABASE_URL`/`AGI_DATABASE_URL` itself. A nonzero exit or a `sample=`
count with any failures means the ring is wrong, not that production data is
at risk. Fix the ring and rerun before touching the real rotation in
`Rotating a key`.

Run this rehearsal once ahead of each date in the cadence table, and record
the result:

| Date       | Target(s) | Sample result | Operator |
| ---------- | --------- | ------------- | -------- |
| _unfilled_ |           |               |          |

`BLOCKED_BY_HUMAN`: no rehearsal has been run. It needs the same
`NEON_API_KEY` / `NEON_PROJECT_ID` provisioning gap recorded in
`docs/runbooks/database-backup-restore.md`'s restore-drill log.

### Restoring a database backup

A restore returns rows encrypted under whatever key was active when the backup
was taken. Put that key in `<NAME>_RETIRED` under the id the restored rows
carry in their `*_key_version` column, then run the sweep to bring them
forward. Without the old key bytes those rows are unrecoverable, that is the
accepted risk recorded above, and step 6's sealed record is the only thing
standing between a restore and permanent loss.

### Moving a column to the versioned layout

Once a rotation has settled, `node scripts/reencrypt.mjs --target=<name>
--format=versioned --apply` rewrites the column as `v1.<keyId>.<iv>.<ct>.<tag>`,
which names its key in the bytes instead of relying on trial decryption. Only
run it after the ring-aware reader is fully deployed, no instance of an older
build may still be serving that column. The sweep enforces the ready/not-ready
half of that itself; the "fully deployed" half is yours to confirm.

---

## 4. Tauri updater signing key custody

The minisign key pair behind `plugins.updater.pubkey` in
`apps/desktop/src-tauri/tauri.conf.json` is the highest-blast-radius credential
in this repository. Its public half is compiled into every shipped desktop
binary and is the only thing an installed client checks before applying an
update.

- Losing the private half permanently ends auto-update for every install that
  already pins the current public key. There is no server-side recovery: the
  pin lives in the installed binary.
- Leaking the private half lets anyone sign an archive that every install
  accepts and executes. Apple notarization does not help, the updater
  signature is a separate trust boundary from Developer ID.

### Custody inventory

Every location holding the private half must be listed here. A copy that is not
listed is an untracked liability; a listed location that no longer holds the key
must be removed in the same change that destroys it.

| Location                                               | Role                | Holder     |
| ------------------------------------------------------ | ------------------- | ---------- |
| `~/.tauri/agiworkforce.key` on the founder workstation | working copy        | founder    |
| GitHub Actions secret `TAURI_SIGNING_PRIVATE_KEY`      | quarantined CI copy | CI         |
| _unfilled_, offline escrow                             | recovery authority  | _unfilled_ |

The passphrase is a separate secret and must never be escrowed in the same
container as the key file.

`BLOCKED_BY_HUMAN`: the escrow row is unfilled. Both existing copies are
deployment copies on media the founder controls day to day, so a single lost
machine or a single deleted GitHub secret is still an unrecoverable event.
Until an offline escrow location and a named recovery holder exist, this
document describes the procedure but the key is not escrowed.

### Current quarantine, 2026-10-17

The working updater credential was exposed during an unpublished package build/log incident. Treat it as compromised. The idle `release-desktop.yml` and `build-windows-release.yml` workflows were disabled through GitHub to prevent further CI signing with it. Their secret entries remain in the custody inventory pending replacement; disabling a workflow is not key rotation. Electron release and candidate verification remain enabled because they use a separate signing domain.

The owner deferred replacement and offline escrow on 2026-10-17; Tauri signing is not cleared to resume.

Do not re-enable these Tauri release paths until a replacement is escrowed, the public pin is updated and the migration/reinstall disposition is recorded. The offline holder and separate passphrase storage still require the founder's input. No replacement or transition release has been signed by this task.

### Escrow

1. Export the key file and its passphrase separately. Never print either to a
   terminal that scrolls into a shared log.
2. Place the key file in the offline escrow location and the passphrase in a
   different one, each with a named holder recorded in the table above.
3. Run the restore drill below against the escrowed copy, not against the
   working copy.
4. Record the drill date and the reported key id in this document.

### Restore drill

The drill proves that an escrowed file plus its passphrase reconstruct exactly
the key whose public half is pinned in shipped binaries. It never prints key
material and never contacts the network.

```bash
TAURI_SIGNING_PRIVATE_KEY_PASSWORD='<escrowed passphrase>' \
  pnpm --filter @agiworkforce/desktop verify:updater-key /path/to/escrowed.key
```

The command reads `plugins.updater.pubkey` from the committed Tauri config,
decrypts the escrowed key with the supplied passphrase, and compares both the
key id and the Ed25519 public half. It exits non-zero when the file is the wrong
key, the passphrase is wrong, or the escrowed copy has been corrupted, the
three failure modes that make an escrow copy worthless at the moment it is
needed. It accepts either the raw minisign key file or the base64 form stored in
the GitHub secret.

Run the drill whenever the escrow copy is created, moved, re-encrypted, or
handed to a new holder, and at least once per release train.

### Compromise

Assume compromise if the key file or its passphrase reaches any location not in
the custody inventory, including a chat message, a screenshot, a CI log, or a
backup of the founder workstation restored elsewhere.

1. Treat every published updater artifact signed with that key as
   indistinguishable from an attacker's. Do not assume nothing was signed.
2. Rotate the GitHub Actions secrets first so CI cannot keep signing with the
   exposed key, then generate the replacement pair.
3. Follow Rotation below. There is no revocation list: installed clients keep
   trusting the exposed key until they are running a binary that pins the new
   one.

### Rotation

Tauri's updater pins exactly one public key. A rotated key therefore does not
reach installed clients through the updater it replaces, the release signed
with the new key fails signature verification against the old pinned key, and
those installs stop updating silently.

1. Generate the replacement pair and escrow it before it signs anything.
2. Ship one transition release **signed with the old key** whose bundled
   `tauri.conf.json` already pins the new public key. Installed clients accept
   this release because it is signed with the key they pin, and after installing
   it they pin the new key.
3. Only after the transition release has propagated may a release be signed with
   the new key.
4. Installs that never take the transition release are stranded and must
   reinstall from the download page. Count them before rotating, and publish a
   reinstall notice if the population is material.
5. If the old key is unavailable, lost, or withheld because it is compromised.
   step 2 is impossible and **every** install must reinstall. This is the
   scenario escrow exists to prevent.

Related: `docs/runbooks/desktop-macos-release.md` for the release-time trust
checks, and section 3 for the application encryption keys, which are a
separate key domain.

### CLI release signing key custody

The EC P-256 key pair behind `RELEASE_SIGNING_KEY` in
`apps/web/public/install.sh` signs the `SHA256SUMS` manifest of each CLI
release. The installer verifies that manifest against the public keys pinned
there, and `agi update --install` verifies it against the same pins, which
`agi` compiles in from the same file.

A `v-cli-*` tag stops in `validate-version`, before the build matrix runs,
unless every key pinned there is a readable P-256 public key.

| Location                                                                                      | Role               | Holder     |
| --------------------------------------------------------------------------------------------- | ------------------ | ---------- |
| Login keychain of the owner's Mac, item "AGI downloads store", entry `cli-signing-key`        | signing copy       | founder    |
| Founder's password manager, as `docs/runbooks/cli-release.md` step 4 asks; not confirmed here | working copy       | founder    |
| _unfilled_, offline escrow                                                                    | recovery authority | _unfilled_ |

The pair exists: its public half has been pinned since 2026-11-21 (pull request 616), and it
signed the manifest of `v-cli-0.0.1`. The escrow row is still open.

Rotation pins the new public key beside the old one and ships an `agi` build
carrying both before any release is signed with the new key. An `agi` older
than that build must reinstall with the installer, which the website serves
with the current pins.

A leaked private half lets anyone sign a manifest that every pinned install
accepts, so a compromise unpins the key, deploys the website and replaces the
key in the keychain before anything else.

---

## 5. Data retention, erasure and legal hold

Owner: Legal/compliance and Platform lead. The mechanics and their limits are in
`docs/compliance/legal-hold-and-ediscovery.md`; the operator procedure is in
`docs/runbooks/legal-hold.md`; the per-store table is
`docs/architecture/RETENTION_MATRIX.md`. This section states the posture and the
gaps it deliberately records.

### 5.1 The deletion graph is closed over the schema, not over a list

An erasure that enumerates a hand-written list of tables is complete only as
long as somebody remembers to add to it. `scripts/check-retention-graph.mjs`
reads every live table out of the migrations in `apps/web/db/neon`, subtracts
the ones a migration dropped, and requires each remaining table that holds a
subject reference to be reached by one of three rules: an erasure inventory
names it, a chain of `on delete cascade` foreign keys carries it from a table an
inventory names, or `UNDELETED_USER_TABLES` states in words why it outlives the
subject. A column that names a person is what triggers the requirement, so a new
table with a `user_id`, an `account_id`, an `owner_id` or any `_email` column
fails the guard until somebody decides its disposition. There is no allowlist:
a table that names nobody needs no rule.

The guard is what found five stores that no rule reached: `referrals` kept an
erased account's id and invited address, `cloud_waitlist` kept the address,
`device_installations` kept the account's installed devices, `copyright_notices`
had its retention decided in a migration comment and nowhere the graph could
read, and `release_events` was an audit trail nobody had classified. The first
three are now erased with the account, the last two are retained with their
reasons stated.

### 5.2 Erasure reaches bytes, caches and addresses, not only rows

Account erasure deletes stored media objects before their rows, so a failed
object delete leaves a retryable row rather than an unreachable object; it
sweeps conversation backups, project knowledge objects, avatars, the sandbox
session cache and the connector response cache, whose rows are keyed by a digest
and reachable only by rebuilding the contexts this account cached under; and it
deletes by matching the profile's address in the tables whose identity is the
address rather than the account (`EMAIL_SCOPED_USER_TABLES`). Both account and
workspace erasure report per store, and `resolveDeletionStatus` returns
`complete` only when every attempted store cleared and every object was freed.

### 5.3 A hold is part of every destructive statement

The predicate in `apps/web/lib/services/legal-hold-gate.ts` is rendered inside
the WHERE clause of each statement that destroys, never evaluated into a list of
rows first: a hold placed between a read and a delete has to win, and a
candidate list computed beforehand cannot let it.
`scripts/check-legal-hold-coverage.mjs` judges that per statement, from the
source, and reports 17 of 17 gated with an empty baseline. Account and workspace
erasure refuse the whole operation instead, so a held subject is never partly
erased. A refusal is audited as `deletion_blocked_by_legal_hold` with
`outcome: 'denied'`.

### 5.4 Gaps this section records rather than papers over

- **The soft-delete purge ships off.** It runs only once an operator turns its
  lever on in the staff console, or the deployment sets
  `SOFT_DELETED_RESOURCE_PURGE_ENABLED=true`; an explicit off in that variable
  wins over the console. Neither is set by default, and until one is the recovery
  window for conversations, messages, artifacts and projects does not end on
  schedule.
  `media_assets` and `project_knowledge_files` are purged by
  `cron/purge-deleted-media`, which is always on and removes them 30 days after the owner deleted
  them. Until the switch is turned
  on, the published recovery window is honoured for two stores out of six. A
  project row is never purged while mobile and the CLI learn deletions only
  from its sync tombstone. Its row always loses the customer's text
  past the same window, through `cron/purge-deleted-media`.
- **A hold does not preserve what this product never stored.** A knowledge file
  or media asset row whose storage pointer is null is a reference to content
  held elsewhere. The preservation endpoint and the export manifest count those
  separately as `referenceOnly` rather than claiming them.
- **A hold cannot be amended.** There is no route that edits a live hold's
  custodians or resource types; narrowing or widening a matter means placing a
  new hold and releasing the old one, in that order.
- **A hold beats the temporary chat promise.** Held temporary chats and their
  attachments survive their window and are purged on the first run after the
  hold is released. Published copy that promises temporary chats are not
  retained has to carry that exception.
- **Backups are not reached by an erasure.** Object backup copies are deleted
  alongside the primary objects they track, but a restored database backup
  reintroduces rows an erasure removed. `erasure_tombstones` is the suppression
  list that makes that recoverable rather than silent, and `syncErasureLedger`
  re-arms a tombstone whose row came back. The tombstone table is itself in
  `UNDELETED_USER_TABLES`, because erasing an account must not erase the record
  that it must stay erased.

### 5.5 Google user data (Limited Use)

The privacy policy commits to the Google API Services User Data Policy,
including Limited Use, for data from Google connectors. The routing rule lives
in `apps/web/lib/connectors/google-user-data.ts`. Memory is held to the same
rule, and one residual risk is accepted and recorded here rather than on the
privacy page:

- **Memories.** New memories are not saved from a turn that holds Google data.
  Memory injection leaves out memories whose source conversation holds the
  Google mark, and a memory with no recorded source, written before source
  links existed, is left out for any account that holds a marked conversation.
  Settings still lists such memories so the user can delete them.
- **Copies already synced to devices.** Memory sync stops serving memories from
  marked conversations, but a client that pulled one earlier keeps its local
  copy until the user clears it or the memory is deleted on the server.

---

## 6. Closed reviews

Reviews that reached a verdict and are no longer separate documents. Git history
holds the full text of each.

**CAP-052 artifact runtime bridge, security design review (2026-08-05).** The
proposal gives a rendered artifact a runtime primitive that triggers billed model
inference and reads the answer, inside a sandbox whose current envelope is
`connect-src 'none'`, a cross-origin credential-free renderer, and a same-origin
refusal in `isThisAppsOwnOrigin()`. The review returned GO-WITH-CONDITIONS on
seven conditions: the bridge structurally absent from every anonymous published
surface, per-call consent rendered in parent chrome, server-side call and spend
caps that fail closed, exact origin validation with the capability default off,
the cross-origin invariant preserved, audit logging plus a kill switch, and
subresource integrity on the sandbox CDN loads. An adversarial pass the same day
returned needs-revision and added five items, the worst being that the natural
billing path charges the artifact publisher, which turns the public shared-artifact
surface into a wallet drain aimed at one named user. Verdict as it stands: the
precondition is unmet. The capability row is `CAP-052` in
`audit/registers/capability-gaps.csv`.

The bridge was nevertheless built for signed-in viewers, so the owner scheduled
its redesign on 2026-10-22 and asked for an independent review before release.
The redesign answers the adversarial items in code. Every call bills the
signed-in viewer, never the publisher, and a signed-out visitor reaches no
reservation (RT-1). The bridge listens only to its own frame on the exact
sandbox origin. The shared desktop frame, whose origin can be opaque, and the
extension refuse every runtime request (RT-2). One renderer serves every
surface, so absence cannot be structural. Tests instead pin that the srcDoc
fallback carries no bridge, and that a request from a signed-out visitor, or
from a page with the switch off, never reaches the server (RT-3).
Remembered consent is bound to the exact published code, and nothing is
remembered without it. Each app's calls and spend are attributed to it and
capped per viewer under the reservation lock by migration 0391, at the first
reservation and at every later provider step (RT-4). On a plan with a
concurrency ceiling, every call takes a turn slot that refuses on any limiter
outage; a plan without one has no slot to take, and the per-app caps bound it
(RT-5a). An app's prompt also counts as untrusted content, so a tool that could
send data out never runs unattended beside a private source. A viewer of an app
its publisher bound to connected apps cannot write data the publisher and other
viewers read, and an app not so bound cannot use a viewer's connected apps.
The whole bridge stays behind `AGI_ARTIFACT_AI_ENABLED`, off by default.
This is not a passing verdict: the switch stays off until the independent
review signs off.
