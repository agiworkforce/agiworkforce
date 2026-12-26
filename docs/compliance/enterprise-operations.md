# Enterprise operations

Status: Current
Owner: Platform lead
Last updated: 2026-12-26

Who administers what in an enterprise workspace, how a customer is run from
go-live to offboarding, and what this product does not do for them yet. The
commercial route a deal takes is `enterprise-procurement-standard.md`; this file
is everything after the signature.

Nothing here is a commitment to a customer. Where a process exists only as a
human one, the row says so rather than naming a system that does not exist.

**State on 2026-12-26.** There is no Enterprise customer on record, and nothing is
sold before 2027-01-01 (R-07). The controls below are implemented on main. No
evidence record shows an enterprise control working in a running app
(`docs/product/enterprise-readiness.md`, Evidence key). Single sign-on is coming
soon and refused by the server. On this date sections 1, 2, 5, 6, 7 and 8 were
checked against the code; sections 3 and 4 were last read on 2026-10-18.

This page does not own the readiness of each control
(`docs/product/enterprise-readiness.md`), invoices and collection
(`docs/runbooks/enterprise-billing.md`) or support work
(`docs/runbooks/support-operations.md`).

## 1. Administration matrix

Each row is one thing an enterprise customer administers, the surface it is
administered from, who may do it, and what the product enforces. "Workspace
admin" means an `owner` or `admin` role on the customer's own organization;
"platform operator" means an id on `AGI_PLATFORM_ADMIN_USER_IDS`, which is the
vendor, not the customer. The two are not interchangeable, and
`docs/runbooks/admin-surfaces.md` is the authority on the difference.

The path is not the test of which one a route serves. `/api/admin/sso` and
`/api/admin/directory-sync` are customer routes despite their prefix: each
checks the caller's own role in the named workspace and that workspace's plan
(`apps/web/lib/server/sso/sso-route-guard.ts`,
`apps/web/app/api/admin/directory-sync/directory-sync-access.ts`), never the
operator allowlist. The `/admin` pages are the operator console; the customer
reaches the same panels from Settings, Workspace and from the workspace
console's Identity page (`apps/web/app/workspace/identity/page.tsx`).

| Area       | Surface                                                                   | Who                                               | What the product enforces                                                                                                                                                                                    |
| ---------- | ------------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tenant     | `/api/settings/organization`                                              | Workspace admin                                   | Membership, ownership transfer and decommission all run through this route tree                                                                                                                              |
| Domains    | `/api/admin/sso/verify-domain`                                            | Workspace owner, on an Enterprise plan            | `apps/web/lib/server/sso/domain-verification.ts`; a domain is claimed by a DNS TXT record and unique once verified                                                                                           |
| SSO        | `/api/admin/sso`                                                          | Workspace owner writes; an admin may read         | Coming soon: every route answers 403 `sso_coming_soon` (D-2026-12-01-12). Built behind it: connections are linked to Clerk; none activates before its domain is verified; JIT provisioning is per connection |
| SCIM       | `/api/scim/v2`, tokens at `/api/admin/directory-sync/tokens`              | Workspace admin issues the token, the IdP uses it | The full behaviour, including what is deliberately unsupported, is in `docs/compliance/directory-sync.md`                                                                                                    |
| Groups     | `/api/settings/organization/groups`, `/api/scim/v2/Groups`                | Workspace admin, or the IdP                       | A group created by SCIM and one created in the product are the same object                                                                                                                                   |
| Roles      | `/api/settings/organization/roles`                                        | Workspace admin                                   | Every organization-scoped mutating route asks the permission grid, enumerated by `scripts/check-org-permissions.mjs`                                                                                         |
| Policy     | `/api/settings/organization/policy`, `/model-policy`, `/connector-policy` | Workspace admin                                   | Every declared key is enforced by a server decision, except the three below; `node scripts/check-workspace-policy-enforcement.mjs` prints the count                                                          |
| Connectors | `/api/settings/organization/mcp`, `/connector-policy`                     | Workspace admin                                   | A shared server is an organization-scoped row; disconnect revokes upstream on a best-effort basis                                                                                                            |
| Audit      | `/api/settings/organization/audit`, `/audit/export`                       | Workspace admin                                   | Audit events are written by the server on the action, not by the surface that requested it                                                                                                                   |

Three limits on that table that a reviewer will ask about:

**Domains and SSO are designed to be customer-administered, by the owner.** None of
it can be used yet: `ENTERPRISE_SSO_RELEASE_STATE` in
`packages/contracts/types/src/sso-release.ts` is `coming_soon`, and
`apps/web/lib/server/sso/sso-route-guard.ts` refuses every read and change before
anything else. Once the state is released, the workspace owner creates the connection, publishes the DNS challenge, verifies the domain
and activates the connection; section 5 is the procedure. What the customer
cannot do alone is require it: there is no switch that forces every member
through SSO (CAP-098), and a request that tries to set one is refused as not
available (`UNSUPPORTED_PATCH_FIELDS` in
`apps/web/app/api/settings/organization/route.ts`).

**Three policy keys are published to our apps, not enforced by the server.**
`feature:hooks`, `code:allowMcpServers` and `code:allowedMcpServers` govern
programs on the member's own machine, so the server has no call to refuse. It
publishes the switch and the CLI, and VS Code through the CLI, refuse locally. That
binds the apps we ship, not a person who controls the machine.
`scripts/config/workspace-policy-enforcement-baseline.json` records each with its
reason, and the guard refuses any growth in that set.

**Customer-managed keys have a screen and are not proven.** The console's Data page
(`apps/web/features/workspace-console/components/WorkspaceEncryptionKey.tsx`)
calls `/api/settings/organization/keys`, which provisions, rotates and replaces a
workspace key on an Enterprise plan; only the primary owner may revoke one
(`apps/web/app/api/settings/organization/keys/keys-access.ts`). Provisioning
refuses with `CmekProviderUnconfiguredError` (`apps/web/lib/crypto/cmek.ts`) when
the deployment has no credentials for the customer's key provider. Whether
production has any is unknown. Until a customer key has been provisioned and
rotated on the production deployment and that run is recorded, do not answer a
questionnaire as though a customer can rotate their own keys.

## 2. Operations matrix

| Area                   | What exists                                                                                                                                                            | Where                                                                       |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Support contacts       | The billing and procurement contacts on the signed agreement; no named CSM model in code                                                                               | `organization_billing_contracts.billing_contact_*`, `procurement_contact_*` |
| Support channels       | Help centre, the support assistant, email, and a person on request. A request opens a case in the support desk; there is no live chat queue                            | `docs/runbooks/support-operations.md`                                       |
| Support severity       | Four ticket priorities, `urgent`, `high`, `normal`, `low`, read as severities `p0` to `p3`                                                                             | `severityForPriority` in `apps/web/lib/support/tickets/types.ts`            |
| Status reporting       | One public status page, the same one for every customer; no per-tenant status feed                                                                                     | `apps/web/app/status/page.tsx`                                              |
| Incident notifications | Paths to our own responders, and an automatic banner in the app for everyone (`apps/web/lib/server/service-notices.ts`). No notice is sent to one customer or by email | `docs/runbooks/incident-communication.md`                                   |
| Escalation             | Three levels, `primary`, `secondary`, `everyone`, driven by elapsed minutes                                                                                            | `ESCALATION_LEVELS` in `apps/web/lib/server/incident/on-call.ts`            |
| Release notices        | Public release notes and a changelog; a push about a release to people who turned that on; no advance notice for one customer                                          | `apps/web/app/release-notes/`, `apps/web/lib/changelog-entries.ts`          |

The escalation ladder is configuration, not a staffed rotation.
`AGI_ONCALL_ROTATION` is a comma-separated list of responders, the shift
defaults to 168 hours and escalation defaults to 15 minutes
(`DEFAULT_SHIFT_HOURS`, `DEFAULT_ESCALATE_AFTER_MINUTES`). With the variable
unset there is no responder and `responderAt` returns null. What `/status`
publishes about response being best effort during working hours is the true
statement; this ladder is the mechanism that would carry a rotation if one were
staffed.

Three notification paths are unconfigured until their environment variables are
set: `PAGER_WEBHOOK_URL`, `INCIDENT_CHANNEL_WEBHOOK_URL` and
`INCIDENT_OUT_OF_BAND_WEBHOOK_URL`. Each reports `unconfigured` rather than
failing, so a deployment without them dispatches nothing and says so.

## 3. Customer lifecycle

**Go-live.** Billing should not start before an executed agreement. Nothing in
code blocks it: the order is agreement authored and signed, then activation,
then the first invoice, which is issued from the Stripe dashboard and checked
against the agreement when its webhook arrives, flagged rather than refused.

**Expansion.** A change of seats or terms is a new version of the commercial
agreement, recorded as an amendment or a renewal through
`authorCommercialAgreementVersion`. An existing agreement is superseded, never
edited, so the version that was in force on any past date stays readable. There
is no self-serve seat purchase for an Enterprise workspace.

**Offboarding.** This is planned before onboarding, so it is stated here in
full rather than assembled during a wind-down:

1. The customer exports what they want to keep. The organization-scoped exports
   that exist are audit events
   (`/api/settings/organization/audit/export`), usage analytics
   (`/api/settings/organization/usage-analytics/export`) and a legal hold's
   contents (`/api/settings/organization/legal-holds/[holdId]/export`). There is
   no single "export the whole workspace" endpoint; conversation content is
   exported per account through `/api/user/export`.
2. The workspace owner requests decommission. A 14 day cooling period applies
   (`ORGANIZATION_DELETION_COOLING_PERIOD_DAYS` in
   `apps/web/lib/server/organization-deletion.ts`), during which
   `/api/settings/organization/deletion/cancel` reverses it.
3. After the window, `GET /api/cron/purge-deleted-organizations` calls
   `eraseOrganizationData`, which sweeps the tables in
   `ORGANIZATION_SCOPED_TABLES` and deletes the workspace's media objects. Two
   records outlive it on purpose: the usage ledger is anonymised and the
   enterprise audit trail is kept with its workspace reference set to null
   (`apps/web/lib/server/organization-erasure.test.ts`). An offboarding letter
   that says "every record is erased" is therefore wrong.
4. An active legal hold stops all of it. `isOrganizationUnderActiveLegalHold`
   fails closed: if the hold set cannot be read at all it reports held, because
   erasing under a hold destroys evidence that cannot be recovered. The report
   comes back `blockedByLegalHold: true` and nothing was erased.
5. The contract ends separately from the data. Ending a contract stops it
   writing its terms; it does not delete anything.

## 4. Pilots

**Data ownership.** A pilot is an ordinary workspace under the same terms as any
other. The customer owns what they put in it, and the Order Form and MSA drafts
in `docs/compliance/` are the documents that say so. There is no separate pilot
tenancy, no separate store and no separate retention rule, so a pilot inherits
whatever retention the workspace is configured with.

**Cleanup.** Pilot cleanup is workspace decommission, section 3 above, with the
same 14 day window and the same legal-hold refusal. There is no shorter path and
no "delete the pilot immediately" control, so a pilot that must be gone by a date
has to be requested at least 14 days before it.

**Scope exclusions.** These are out of scope for a pilot because the product
does not do them, not because they were deferred:

- Customer-managed encryption key rotation.
- Single sign-on, until it is released, and requiring it for every member after
  that.
- A per-tenant status page or a per-customer incident notification feed.
- Any availability commitment. `/sla` gives no uptime figure, no recovery objective
  and no service credits.
- SOC 2, ISO 27001 and HIPAA. None exists; `/trust` carries the dated status.

## 5. Single sign-on and directory setup

Steps 1 to 4 describe what is built and cannot be used yet: single sign-on is
coming soon and every one of these routes refuses. Lifting that needs the paid
identity plan (`audit/decisions/founder-actions.md`, "[Enterprise / SSO]") and one
live sign-in against a test identity provider.

**Step 5, the directory, is blocked by the same switch for a new workspace.** The
directory may only create people whose address is on a domain the workspace has
verified (`assertProvisionableEmail` in
`apps/web/lib/server/scim/scim-provisioning-service.ts`), and the only route that
verifies a domain is one of the refused ones
(`apps/web/app/api/admin/sso/verify-domain/route.ts`). Registering the directory and
minting a token still work. Until that is changed, bring members in by invitation.

Every step asks for a workspace on the Enterprise plan. The plan is the
workspace's, not the plan of the person who clicks (`getSSOAdminAccess` in
`apps/web/lib/server/sso/sso-access.ts`, and the same check in
`directory-sync-access.ts`).

1. **Create the connection.** The owner opens the SSO panel (Settings,
   Workspace, or the console's Identity page) and adds a SAML connection, by
   metadata URL or metadata XML, or an OIDC connection, by discovery URL and
   client id. A public mailbox domain is refused, and so is metadata that is
   oversized, carries entity declarations or is not SAML metadata
   (`apps/web/lib/server/sso/idp-metadata.ts`). The connection starts dormant.
2. **Prove the domain.** The panel shows a DNS TXT record for the domain. The
   owner publishes it and asks for verification. A missing record is refused as
   missing, and a resolver outage is reported as retryable rather than as a
   missing record.
3. **Activate.** Activation is refused while the domain is unverified. Once it
   succeeds, the panel shows the service provider values the identity provider
   needs, and the owner enters them there.
4. **Decide who joins on first sign-in.** A connection can provision people on
   their first sign-in through it: an active connection on a verified domain,
   with provisioning switched on, adds a person whose address is on that domain
   as `member` or `viewer`, and adds nobody once the seats are used
   (`apps/web/lib/server/sso/jit-provisioning.ts`).
5. **Connect the directory.** An owner or admin registers directory sync and
   mints a SCIM token; the identity provider then creates, updates and removes
   users and groups. `docs/compliance/directory-sync.md` is the full behaviour,
   including that an owner is never created or removed by the directory and
   that a token stops working when the admin who minted it is no longer an owner
   or admin.

An admin who is not the owner sees the connections and none of the controls
that change them. Requiring SSO for every member is not available, as section 1
says. Tests: `apps/web/app/api/admin/sso/__tests__/route.roundtrip.test.ts`,
`route.hostile-metadata.test.ts`, and
`apps/web/features/settings/sections/team/SSOPanel.test.tsx`.

## 6. Customer onboarding and implementation

How a new enterprise customer gets from a signature to daily use. The order is
fixed, because each step checks something the one before it set. No customer has
been through it. The founder holds every customer relationship, so "we" below is
the founder with the named specialist until somebody else has that job.

```mermaid
flowchart LR
  a["1. Agreement"] --> b["2. Plan and workspace"] --> c["3. Directory"] --> d["4. Members"]
  d --> e["5. Policy"] --> f["6. Audit"] --> g["7. Acceptance"] --> h["Go-live"]
```

| Step                  | Who does it                                                    | What it needs                                                                                                                                                                        | Done when                                                                                           |
| --------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| 0. Kick-off           | We and the customer's owner                                    | One use case, three to five success criteria, seats, a spend ceiling, names for owner, billing and security                                                                          | The criteria are written down. The method is `docs/product/enterprise-readiness.md` section 3       |
| 1. Agreement          | Founder                                                        | The Order Form (`docs/compliance/enterprise-procurement-standard.md`)                                                                                                                | The agreement is executed and recorded                                                              |
| 2. Plan and workspace | We create the subscription; the customer creates the workspace | The owner's account; `docs/runbooks/enterprise-billing.md` section 3                                                                                                                 | The workspace shows the Enterprise plan. An account owns one workspace at most                      |
| 3. Directory          | The customer's IT admin                                        | Section 5, step 5, and `docs/compliance/directory-sync.md`. Skip it while single sign-on is coming soon: a new workspace cannot verify a domain, so its people come in by invitation | A test user created in the identity provider appears as pending, and one removed there loses access |
| 4. Members            | The customer's owner or admin                                  | A list of addresses and roles                                                                                                                                                        | Everybody in the first group has signed in                                                          |
| 5. Policy             | The customer's admin, with us                                  | Allowed models, features, connectors, sites, retention, spend limit (sections 7 and 8)                                                                                               | A thing that should be refused is refused when a member tries it                                    |
| 6. Audit              | The customer's security team                                   | The Audit page; an https address if events are streamed (`docs/compliance/siem-event-schema.md`)                                                                                     | An export opens, and a streamed event arrives with a valid signature                                |
| 7. Acceptance         | The customer's owner                                           | The criteria from step 0                                                                                                                                                             | Each criterion has a yes or no in writing. A no is fixed, or the date moves                         |

Details that surprise people:

- **Members.** With a transactional email provider configured (`RESEND_API_KEY`
  and `AGI_NOTIFICATIONS_FROM_EMAIL`) the invitation is emailed; without one, the
  inviter gets the link to send
  (`apps/web/app/api/settings/team/invitations/invitation-email.ts`). A pending
  invitation reserves a seat, and revoking it frees the seat at once. The settings
  screen accepts both answers. The panel under the form says whether an email was
  sent, but the short message says to copy the private link either way. Trust the
  panel, and look at the invitation list before inviting somebody again.
- **A directory cannot create an account.** A person exists in the product after the
  first sign-in, so a user pushed by the directory waits as pending until then.
- **Retention deletes nothing until the owner turns enforcement on.** Do that on
  purpose, after the legal team has read the windows.
- **Billing without an agreement is flagged, not stopped** (section 3, Go-live).
- **Nothing sends a welcome or a reminder.** The product mails one account at a time
  (the Resend row of `apps/web/app/subprocessors/page.tsx` is the list). Every
  onboarding message comes from a person.

**If acceptance fails.** Stop adding people. Write down the criterion, reproduce it on
a seeded workspace, and record the defect. The customer chooses to wait, to go on
without that part in writing, or to leave under section 3, Offboarding.

### Customer success after go-live

This is a proposed routine, not a practice: nobody has run it, and there is no
account manager role, no health score and no automatic report in the product.

| When                         | What we do                                                                                                                 |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| First two weeks              | Speak twice a week with the owner. Fix or record every blocker the same day                                                |
| Every month                  | The owner shares the usage view; we compare it with the criteria and agree one thing to improve                            |
| Every quarter                | Review policy, connectors, seats and open defects. Tell the customer what changed and what did not get done                |
| 90 days before the term ends | The founder opens the renewal; a change is a new agreement version (section 3, Expansion)                                  |
| Any time                     | A case follows the support runbook. A Team or Enterprise case opened by the assistant may need its priority raised by hand |

The signals below exist today. The customer's admin sees the first four in their own
console. We do not read a customer's content to judge their health; that needs an
approved support grant (`docs/runbooks/break-glass-production-access.md`).

| Signal                                     | Where                                                                                                                                                                                                                                                                                                     | Look closer when                                                                                   |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Active members against seats in use        | Console, Usage (`OrganizationUsage.members` in `apps/web/lib/services/organization-usage-service.ts`)                                                                                                                                                                                                     | It falls for two months, or people were invited and never came                                     |
| Use by member, model, project and day      | The same page and its export                                                                                                                                                                                                                                                                              | One person makes all the use, or it stops on a given day                                           |
| Coding sessions and accepted tool requests | The same route, `activity`                                                                                                                                                                                                                                                                                | Most requests are declined                                                                         |
| Posture and its recommendations            | Console overview (`apps/web/lib/services/workspace-posture-service.ts`). Its signals show one owner only, audit delivery behind or directory errors. Its recommendations to verify a domain, connect an identity provider and set up the directory cannot be followed while single sign-on is coming soon | A recommendation the customer can act on, or a signal that needs attention, stays open for a month |
| Support cases                              | The desk                                                                                                                                                                                                                                                                                                  | The same subject comes twice                                                                       |
| Invoices                                   | `docs/runbooks/enterprise-billing.md` section 5                                                                                                                                                                                                                                                           | An invoice is overdue                                                                              |

No threshold here is measured. Replace each one with a real one after the first
customers.

### Not offered yet

- Single sign-on, and requiring it. Until it is released, a new workspace cannot use
  a directory to add people either.
- A second region, zero data retention, HIPAA work, SOC 2 or ISO 27001 reports.
- Spend limits for one group or one person (CAP-099).
- One export of the whole workspace, or an import from it.
- A named success manager, onboarding services, training or a private channel.
- Round-the-clock support, or status messages for one customer.

The full list with its reasons is `docs/product/enterprise-readiness.md` section 2.

## 7. Policy reference

The declared policy is `packages/contracts/types/src/enterprise/workspace-controls.ts`;
the list below is that file read on 2026-12-26, and the file wins where they
differ. A workspace with no policy row restricts nothing. Once a policy is saved,
every default is the permissive one except fast mode, which stays off until the
workspace turns it on (`OPT_IN_WORKSPACE_FEATURES`).

| Key                     | What it governs                                                                                                                                                      | Default                      |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| `featureAccess`         | Tasks, Code, Research, Skills, Plugins, Hooks, Browser, Computer use, Remote Control, Schedules, Event triggers, Projects, connectors inside artifacts, Fast mode    | On, except Fast mode         |
| `defaultModelId`        | The model members start on                                                                                                                                           | None set                     |
| `maxReasoningEffort`    | The highest reasoning level, from `none` to `max`                                                                                                                    | No ceiling                   |
| `allowedCountries`      | Where work may run                                                                                                                                                   | Empty, which is unrestricted |
| `allowedSurfaces`       | Which surfaces the workspace permits                                                                                                                                 | Unset, which is every one    |
| `inference`             | Which model developers, operators and gateways may be used, and where work is processed and stored. No console screen sets it yet (`POLICY-INFERENCE-NO-CONSOLE-01`) | None set                     |
| `allowDesktopCloudSync` | The desktop app syncing Code sessions to the cloud                                                                                                                   | On                           |
| `allowGithubConnection` | Connecting GitHub or installing the GitHub app                                                                                                                       | On                           |
| `allowMcpServers`       | Code sessions reaching MCP servers at all                                                                                                                            | On                           |
| `allowAutomatedReview`  | The GitHub app reviewing pull requests on its own                                                                                                                    | On                           |
| `allowedMcpServers`     | Which MCP servers a Code session may reach                                                                                                                           | Empty, which is unrestricted |
| `allowedEgressHosts`    | Which network hosts a Code session may reach                                                                                                                         | Empty, which is unrestricted |
| `sessionRetentionDays`  | How long Code sessions are kept                                                                                                                                      | The workspace retention      |

An override may be set for a role, a directory group, a project, a device or a
single user (`WORKSPACE_POLICY_OVERRIDE_SUBJECTS`), and where several apply the most restrictive value wins, so an exception can narrow
access but never widen it past the workspace. Three keys are not refused by the
server, for the reasons section 1 gives: `allowMcpServers`,
`allowedMcpServers` and the Hooks feature. `scripts/check-workspace-policy-enforcement.mjs` fails when any
other key loses its server decision.

## 8. Connector governance

Connector policy is separate from workspace policy and lives at
`/api/settings/organization/connector-policy`. It holds an allowlist and a
blocklist of catalog connectors, a switch for custom connectors, an allowlist
and a blocklist of plugins, an allowlist of MCP hosts, and an allowlist and a
blocklist of websites for web search and page fetching. Any member may read
it, so a member can see why an integration is missing; only a role with the
policy permission may change it, and every change is audited with the lists it
touched.

How it decides (`apps/web/lib/services/__tests__/connector-policy-evaluator.test.ts`):

- With no policy row, everything is allowed. An empty allowlist is unrestricted,
  not deny-all.
- A named block always wins over an allow.
- A non-empty allowlist refuses whatever it does not name.
- Switching custom connectors off refuses every custom connector, and naming
  one in the allowlist does not escape the switch.
- An MCP host list, when not empty, refuses unlisted hosts and any URL that
  cannot be parsed; `*.example.com` matches subdomains only.
- A website entry covers the domain and its subdomains. The lists are applied
  server-side to every member's web search and url_fetch in chat, Deep Research,
  scheduled tasks, Slack and voice: search results outside them are dropped, a
  fetch is refused before it starts and at every redirect, and provider-hosted
  search and fetch are swapped for the product's own tools, which can apply
  them. Voice has no such tool, so hosted search is off in voice while a site
  rule is set. Sites a member picks for Deep Research narrow the workspace
  list; picking only sites it excludes is refused.
- A personal account is never governed by a workspace's connector policy.

The refusal happens before any credential exchange, so a blocked connector
never reaches its provider. When the policy or the workspace cannot be read, the
gate **fails closed**: the connection is refused with "Workspace connector policy is
unavailable", and the log records it (`evaluateWorkspacePolicy` in
`apps/web/lib/services/connector-policy-gate.ts`).

Shared connectors are organization-scoped rows. A member who leaves has the
connectors they shared unshared, and removing a connector revokes every
connected account upstream; `apps/web/content/support/connectors-and-mcp.md`
states that to members.

## 9. What a reader should do instead of guessing

If a question about running an enterprise customer is not answered above, the
answer is not somewhere else in this repository: it has not been decided. Record
the decision in `docs/decisions/` and then add the row here.
