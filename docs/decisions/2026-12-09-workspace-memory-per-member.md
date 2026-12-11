# A workspace with no policy restricts nothing, and memory starts off for each member

Status: Current
Owner: Engineering
Last updated: 2026-12-09

Supersedes the sentence in migration 0164 (`apps/web/db/neon/0164_memory_policy_and_context_compaction.sql`)
that keeps workspace memory "off until the owner turns it on", and the code comment citing "D9" that
closed memory for a workspace with no policy row. Neither was an approved decision record.

Compared (read 2026-12-09 from the two help centres, documented only, nothing seen signed in; the
claims and their sources are in `docs/research/workspace-memory-defaults-2026-12-09.md`): Claude
turns the organization's memory setting on by default and owners cannot turn memory on for a
member. In most organizations created on or after 2026-10-31 each member's memory starts on; in
older organizations it is off for each member until they turn it on. ChatGPT Enterprise turns
memory on by default for eligible workspaces unless an admin opts out; a member's starting value is
not documented. Both keep personal and workspace memory apart. This record applies Claude's rule
for older organizations to every workspace. Starting members on in workspaces created after this
ships, as Claude does for new organizations, is open: `WEB-WORKSPACE-MEMORY-NEW-ORG-DEFAULT-01`.

## Decisions

- **D-2026-12-09-02 An unconfigured workspace restricts nothing.** An organization that has never
  saved a policy has Cloud compute, every privacy mode, every app surface, memory, Fast mode and every
  other control in force, on every surface and in every enforcement path. The policy the admin form
  shows for that state equals what is in force (`DEFAULT_ENTERPRISE_ADMIN_POLICY` in
  `packages/contracts/types/src/enterprise/index.ts`), so a first save changes only what the owner
  changed. That first save stores Fast mode on, because it was in force; only a saved row that names
  no features starts Fast mode off (`DEFAULT_WORKSPACE_FEATURE_ACCESS`).
- **D-2026-12-09-03 The member's memory switch is per workspace and starts off.** The organization's
  switch (`allow_memory`) is on by default and an owner or admin can turn it off. Each member's own
  memory switches (Persistent memory, Save memories from chats, Search past chats, sensitive topics,
  tool-assisted generation) are stored per workspace in `user_settings.settings.workspace_memory[organizationId]`
  and are off until that member turns them on in that workspace. Consent given in a personal account
  does not carry into a workspace, and the other way round. A member sees "Memory in this workspace is
  off until you turn it on." beside the switch. No migration: the switches live in the existing
  settings document. The server owns this for every client, whatever it sends: both routes that read
  or write `capabilities` (`/api/settings/preferences` and `/api/settings/sync`) show a workspace its
  own five switches, always all five with the values the server applies, and write a change made in a
  workspace to that workspace's record only (`apps/web/lib/services/workspace-memory-switches.ts`).
  AGI Mobile also stops sending the memory switches through settings sync and stops applying them
  from a pull, because it saves them through the preferences route. The workspace policy page says
  the same thing to the owner: members turn memory on for the workspace in their own settings.
- **D-2026-12-09-04 A member who is not in the workspace reads it closed, on every handle.** The
  workspace memory and context policies are read in one statement that requires the user to be an
  active member of the organization (`readOrganizationMemoryPolicy` and
  `readOrganizationContextPolicy` in `apps/web/lib/services/managed-memory-context-service.ts` take
  the user). A member removed mid-run reads closed on the service handle, which sees every row,
  exactly as on their own handle, where row-level security hides the organization; an active member of
  an organization with no policy row reads open. The member's stored switches for the workspace are
  also deleted when the membership ends, so a member added again starts with memory off:
  `deprovisionMember` clears them for every removal, leave and directory or SCIM revocation, and
  workspace erasure clears them for every member
  (`apps/web/lib/services/workspace-memory-switch-clears.ts`).
