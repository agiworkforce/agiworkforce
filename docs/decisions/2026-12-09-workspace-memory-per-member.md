# A workspace with no policy restricts nothing, and memory starts off for each member

Status: Current
Owner: Engineering
Last updated: 2026-12-09

Supersedes the sentence in migration 0164 (`apps/web/db/neon/0164_memory_policy_and_context_compaction.sql`)
that keeps workspace memory "off until the owner turns it on", and the code comment citing "D9" that
closed memory for a workspace with no policy row. Neither was an approved decision record.

Compared: ChatGPT Enterprise and Claude (Team and Enterprise). Their published admin pages were not
re-read for this record, so the comparison is unverified: it comes from the 2026-12-09 security and
privacy review. Both are understood to leave a new workspace unrestricted until an admin restricts
it, with memory available behind an admin switch. Claude is reported to start each member's own
memory setting off only in organizations created before 2026-10-31. The decisions below rest on the
product's own rules (every other policy reader treats no saved policy as unrestricted, and consent
given in one account does not carry into another), not on the comparison. Read the two published
pages before relying on it, and change this record if they differ.

## Decisions

- **D-2026-12-09-01 An unconfigured workspace restricts nothing.** An organization that has never
  saved a policy has Cloud compute, every privacy mode, every app surface, memory, Fast mode and every
  other control in force, on every surface and in every enforcement path. The policy the admin form
  shows for that state equals what is in force (`DEFAULT_ENTERPRISE_ADMIN_POLICY` in
  `packages/contracts/types/src/enterprise/index.ts`), so a first save changes only what the owner
  changed. That first save stores Fast mode on, because it was in force; only a saved row that names
  no features starts Fast mode off (`DEFAULT_WORKSPACE_FEATURE_ACCESS`).
- **D-2026-12-09-02 The member's memory switch is per workspace and starts off.** The organization's
  switch (`allow_memory`) is on by default and an owner or admin can turn it off. Each member's own
  memory switches (Persistent memory, Save memories from chats, Search past chats, sensitive topics,
  tool-assisted generation) are stored per workspace in `user_settings.settings.workspace_memory[organizationId]`
  and are off until that member turns them on in that workspace. Consent given in a personal account
  does not carry into a workspace, and the other way round. A member sees "Memory in this workspace is
  off until you turn it on." beside the switch. No migration: the switches live in the existing
  settings document.
- **D-2026-12-09-03 A workspace the handle cannot see is closed.** The workspace policy is read
  joined to the organization row, so a member removed mid-turn (row-level security hides both) reads
  as closed, while a visible organization with no policy row reads as never configured and open.
