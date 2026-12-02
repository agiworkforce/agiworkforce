# Engineering decisions of 2026-12-02

Status: Current
Owner: Platform lead
Last updated: 2026-12-02

Decisions that agents settled from research or the leaders' practice (AGENTS.md section 10), and
two owner decisions that until now lived only in commit messages and private notes. Models are
described in words; the catalog owns their identifiers.

## E29 Auto asks before anything that reaches past the account

- **Decision.** Under the Auto approval level ("Run actions without asking", `autonomous`), our
  own declared tools below the critical tier keep running unasked: reads, web search, page fetch,
  sandboxed code, and changes inside AGI such as files in the chat's workspace, documents, images
  and memory. These ask: an outward send or post, a declared connector tool that changes
  something, and any third-party tool that declares no risk, which is also how a credential
  change or a deploy reaches us (no declared tool does either). A payment, a delete that cannot be
  recovered, and a send right after untrusted content met a private source keep asking as before.
- **Allowing.** The approval card offers Allow for this conversation and Always allow for a
  connector or MCP tool, so a third-party tool asks once per conversation when the person picks
  the conversation grant (`connector-tool-session-grants`), and never again after Always allow.
  A critical tool is never allowed always. A saved Ask or Block still wins.
- **Unattended runs.** A scheduled or triggered run that reaches a call which asks pauses at an
  approval checkpoint and notifies the person ("Scheduled task needs your approval"); it is never
  dropped silently. An Always allow lets a scheduled routine send without pausing. A run started
  by an event (a Gmail trigger, for example) treats the event as untrusted for calls that act
  outward: a send, post, connector write or fetch of an unshown URL pauses for a fresh approval
  even under Always allow, as it does in a chat after untrusted content, while search, sandbox
  code and connector reads run. It also gets the gated page fetch.
- **Native page fetch.** A provider's own page fetch runs inside the provider's turn, where the
  injection check never sees it. It is offered only while the chat holds no untrusted content (an
  upload, selected connector context, an earlier page fetch or search call of ours, a summarized
  history that held one, a triggering event); otherwise the turn gets the gated page fetch. A
  fetch or search the provider ran in an earlier turn leaves no call record and is not counted. A non-streaming request
  that would need the gated one is refused with 422 `web_fetch_stream_required`. Native web search
  keeps its current rule: Anthropic's web fetch documentation warns against untrusted input beside
  sensitive data and restricts fetches to URLs already in the conversation, its web search
  documentation carries no such warning, and our own gate runs search after untrusted content
  under Auto.
- **Why.** Claude's "Automatically approve" still pauses on unsafe connector use, and ChatGPT
  makes the person acknowledge the risk of a custom MCP server before it acts. ChatGPT's scheduled
  tasks wait for approval of an action that sends a message or changes external data, and Claude's
  scheduled work waits for a permission prompt or uses a per-task allowance; neither drops the
  action.
- **Default.** Auto stays the default for new website accounts, as the founder instructed. This
  supersedes only the default clause of D-2026-09-15-01; its list of consequential actions that
  ask stands and is what Auto now keeps.
- **Sources.** Read 2026-12-02: Claude Platform docs "Web fetch tool" and "Web search tool";
  Claude Code docs "Automate work with scheduled tasks" (a run stops and waits for an answer on
  an ask rule or repeated blocks); Claude Help Center "Get started with Claude Cowork" (a
  scheduled task may wait for an answer, or a tool can be allowed for all scheduled runs). Taken
  from search summaries and not opened, because OpenAI's pages refuse automated reads: OpenAI Help
  Center "Connecting custom MCP servers in ChatGPT" and "Troubleshooting plugins and apps in
  ChatGPT" (a scheduled task waits for approval of an action that sends a message or changes
  external data). Claude's "Automatically approve" pausing on unsafe connector use is taken from
  the lead's brief.
- **Owners.** `policyAutoApprovesTool` in
  `apps/web/app/api/llm/v1/chat/completions/lib/tool-metadata.ts`; the gate in `tool-call-gate.ts`;
  native fetch in `request-processor.ts` and `scheduled-agent-executor.ts`; the published matrix in
  `docs/security/security.md` section 1.1.

## E30 A governed workspace fails closed when its model policy cannot be read

- **Decision.** When the model policy of the selected workspace, the workspace itself or the
  database cannot be read, the turn is refused rather than run as if ungoverned. The refusal is a
  temporary fault: HTTP 503 with `Retry-After: 30` and the routing package's `policy_unavailable`
  reason. An administrator's policy refusal stays 403. Personal scope and workspaces without a
  policy row stay ungoverned.
- **Why.** An administrator who blocked a provider must not have it used during a database fault.
- **Decided by.** The owner (commits 005b13e234 and b58736a74d).

## E31 Remote Control ships as Coming soon

- **Decision.** Remote Control, which drives a session through the relay, ships at launch as
  Coming soon and stays off until the founder turns it on.
- **Decided by.** The founder, 2026-12-01.

## E32 Granting or removing an administrative role needs a fresh step-up

- **Decision.** Changing a workspace member's role asks the person making the change to verify
  again (step-up) when the member's old or new role grants administration, as transferring
  ownership already does. Changing the roles a member holds always asks, since a custom role can
  carry any permission. Editing or deleting a custom role asks only when the role, or the role
  its holders move to, carries administration and someone holds it. A change between
  non-administrative roles does not ask. Workspace API keys cannot
  present a proof and may only assign non-administrative roles.
- **Why.** A hijacked session must not be able to hand itself or another account administrative
  control; the leaders guard their most sensitive account actions behind recent re-verification.
- **Owners.** `apps/web/lib/server/step-up/actions.ts` (`organization.member_role_change`,
  `organization.admin_access_change`) and
  `changeMemberRole`; the web team page, the workspace console and mobile use the step-up dialog.
  The Tauri desktop UI points the person to web settings.
- **Gated paths.** Every route that can grant or remove administration asks. A proof names its
  target: a member's user id for a role change, the invited or added address for an invitation or
  a direct add, and the group or custom role for the bulk paths (`organization.admin_access_change`).
  Role change: `PATCH /api/settings/team/[memberId]`, `PATCH` and role `PUT` under
  `/api/settings/organization/members/[userId]`. Invitation as admin:
  `POST /api/settings/team/invitations` and `POST /api/settings/organization/invitations`. Direct
  add as admin: `POST /api/settings/team`. Groups, when the roles added, removed or held carry
  administration: group roles `PUT` and group members `PUT`. Custom role edit or delete, when a
  member or group holds it and its permissions or its replacement carry administration:
  `PATCH` and `DELETE /api/settings/organization/roles/[roleId]`. Directory group mapping, when the
  old or new mapped role is admin or an administrator sits in the group:
  `PATCH /api/admin/directory-sync/groups`. Minting a directory sync token
  (`POST /api/admin/directory-sync/tokens`, `api_credential.reveal` bound to the workspace), because
  its holder can place people in groups mapped to admin; revoking one asks nothing. Provider SCIM pushes carry a bearer token and cannot
  present a proof; they only place people in groups, and the role a group confers comes from that
  mapping, which the interactive owner confirms with the proof above.
