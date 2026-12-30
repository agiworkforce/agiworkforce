# Enterprise readiness

Status: Current
Owner: Product lead
Last updated: 2026-12-26

What a serious business buyer needs from AGI Workforce, how far the product meets it, what a
first enterprise pilot needs before it starts, what can follow, and how a proof of concept runs.
The requirement items themselves are the capability ledger's: S87.01 to S87.42 in
`knowledge-base/10-requirements/capabilities/087-enterprise-administration-screens.md` and S100.01
to S100.28 in `knowledge-base/10-requirements/capabilities/100-commercial-and-administrative-components.md`.
This file cites them and adds the status summary, the pilot cut, the proof-of-concept process
and the use cases. The status cells are a dated snapshot (section 1 read on 2026-12-04, the
summary table rechecked on 2026-12-05), not a second status record. On 2026-12-26 single
statements on single sign-on, the directory, connector policy, service levels, the DPA, the
billing path and policy keys were corrected against the code; the rest was not read again. Other owners:

- Running an enterprise customer after signature: `docs/compliance/enterprise-operations.md`
  (dated 2026-12-26). This file cites its sections and never restates its matrices; where the
  two disagree, the code wins and the disagreement is named here.
- The deal route and the security pack index: `docs/compliance/enterprise-procurement-standard.md`.
- Contract shapes: `docs/compliance/enterprise-commercial-terms.md`.
- SCIM behaviour: `docs/compliance/directory-sync.md`. Legal hold:
  `docs/compliance/legal-hold-and-ediscovery.md`. Audit stream format and delivery:
  `docs/compliance/siem-event-schema.md`.
- SOC 2 readiness: `audit/flows/soc2-readiness-2026-10-18.md`.
- What the leaders sell, dated: `docs/research/enterprise-plans-2026-11-29.md`.
- Open gaps as work items: the `CAP-` rows of `audit/registers/capability-gaps.csv` and the
  `POLICY-` rows of `audit/registers/known-flaws.md`. A gap here cites its row; it is not a
  second backlog.
- Plan names, capabilities and prices: `packages/contracts/types/src/billing-catalog.ts`. Costs,
  margins and discounts stay out of this repository (D-2026-12-02-18).

Commercial frame: nothing is sold before 2027-01-01 (founder, 2026-11-15, recorded in
`commercial.md`), Enterprise is contract priced (`billing-catalog.ts:220`), and D-2026-11-30-26
says Enterprise is never financially unlimited. A paid pilot therefore starts in 2027 at the
earliest; whether an unpaid pilot may start earlier is open (pilot terms, section 5).

## Evidence key

Every cell carries one tag. **Code** `file:line` was read on 2026-12-04 and is statically
checked only. **Doc** cites a repository document, including the knowledge-base code readings,
which date from 2026-09-26 onwards and can be stale. **Source** cites a dated external page
through the research note. **Inferred** is reasoning from the cited facts. **Unknown** was not
found or not read.

Runtime: no record in `audit/ledger/verification-records.jsonl` covers any enterprise control,
and the web QA run reached workspace administration only as a Free account (S4.42, result
BLOCKED E023 in `knowledge-base/70-qa/results/web/results.csv`). The one runtime result found is
a database-level isolation probe (1.6). Every capability below is otherwise **never verified** in
a running app, whatever its code status.

## Status at a glance

**Implemented** means the code exists and was read; **partial** means part exists or it
contradicts a decision; **missing** means no code was found. No row is seen working in a running
app (Runtime, above).

| Area                      | Status      | What shows it                                                                                                                                                                                                                                                                                                                                                                       | Detail     |
| ------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| SSO                       | partial     | Built and gated to Enterprise (`apps/web/lib/server/sso/sso-access.ts:20-22`, `billing-catalog.ts:355`), labelled Coming soon, and switching a connection on is refused by the server, as D-2026-12-01-12 requires (`apps/web/app/enterprise/page.tsx`, `apps/web/lib/server/sso/sso-route-guard.ts`; CX-012); mandatory SSO missing (CAP-098)                                      | 1.1        |
| SCIM                      | partial     | A new workspace verifies its domain and its directory then adds people, tested on a local database (`apps/web/app/api/admin/sso/__tests__/domain-for-directory.live.test.ts`), not with a real directory. Built: SCIM 2.0 Users and Groups with deprovisioning (`apps/web/app/api/scim/v2/Users/route.ts:23,44`, `Users/[userId]/route.ts:59`; `docs/compliance/directory-sync.md`) | 1.1        |
| Admin controls            | partial     | Roles, permission grid, policy overrides, IP allow-list, scoped admin keys in code (`packages/contracts/types/src/enterprise/permissions.ts:9-43`, `apps/web/lib/ip-allow-list-gate.ts:14-66`, `admin-api-keys/route.ts:113-126`); route policy misses CLI and desktop BYOK (POLICY-CLIENT-ROUTE-POLICY-01); per-group and per-user spend limits missing (CAP-099)                  | 1.2, 1.3   |
| Audit logs                | implemented | Audit read, JSONL export and signed streaming (`apps/web/app/api/settings/organization/audit/destination/route.ts`; `docs/compliance/siem-event-schema.md`); no compliance API or named SIEM integrations                                                                                                                                                                           | 1.4        |
| Data residency            | partial     | US only on a region-neutral design (`docs/decisions/2026-09-04-region-neutral-data-residency.md`); region move route (`apps/web/app/api/settings/organization/data-region/route.ts`); no second region (CAP-012)                                                                                                                                                                    | 1.7        |
| Retention and legal hold  | partial     | Retention windows and legal hold in code (`apps/web/app/api/settings/organization/retention/route.ts:43`; `docs/compliance/legal-hold-and-ediscovery.md`); the 30 day purge of D-2026-12-02-16 runs only behind a switch whose production state is unknown                                                                                                                          | 1.8        |
| DPA                       | partial     | Published DPA, effective without signature on Terms acceptance, countersigned copy on request (`apps/web/app/dpa/page.tsx`), EU SCCs Module Two and UK Addendum; SSO and directory sync outside its scope (same page, "Authentication and session handling"); CM-14 requires external review before any contract and leaves the controller and processor split open                 | 1.10       |
| Security review readiness | partial     | `/trust` states no SOC 2, ISO 27001, HIPAA or third-party penetration test (`apps/web/app/trust/page.tsx:84-111`); no questionnaire answer set; SOC 2 readiness rated not ready (`audit/flows/soc2-readiness-2026-10-18.md`)                                                                                                                                                        | 1.6, 1.10  |
| SLAs                      | partial     | No uptime figure, no service credits, no recovery objectives (`NOT_YET` in `apps/web/app/sla/page.tsx`)                                                                                                                                                                                                                                                                             | 1.11       |
| Support                   | partial     | Response commitments per plan as current policy (`RESPONSE` in `apps/web/app/sla/page.tsx`); one case queue answered by hand, first response measured inside but not published, no round-the-clock coverage; no support-access approval screen (S87.35)                                                                                                                             | 1.11       |
| Billing                   | partial     | Enterprise contract priced (`billing-catalog.ts:218-220`); operator-created Enterprise subscription path run once in Stripe test mode on 2026-09-04, never live (`docs/runbooks/enterprise-billing.md` section 10) (`apps/web/lib/services/enterprise-billing-service.ts:89-97`); no self-serve seats (CAP-061)                                                                     | 1.13, 1.14 |
| Procurement               | partial     | Order Form, MSA draft, commercial terms and procurement standard in `docs/compliance/`; the MSA header still says it awaits counsel, against D-2026-12-02-24; no route calls `recordSignedOrder` (only `apps/web/lib/services/enterprise-contracts/` and its tests)                                                                                                                 | 1.12       |

## 1. Capability assessment

Effort: S is days, M is one to three weeks, L is longer or needs a purchase or a third party.
"Architecture" says whether the current design carries the capability without a redesign.

### 1.1 Identity: SSO, SCIM, domains, sign-in policy

- **Implemented.** SAML and OIDC connections per workspace through the identity provider, DNS TXT
  domain verification, JIT provisioning on a verified domain, owner-only writes (Doc
  `enterprise-operations.md` section 5; Code `apps/web/lib/server/sso/sso-access.ts:20-22` gates
  on `enterprise_controls`, `billing-catalog.ts:355` grants it to Enterprise only). First-party
  SCIM 2.0 Users and Groups with deprovisioning, group role mapping and Argon2id tokens (Doc
  `directory-sync.md`). A workspace can require two-factor sign-in, and the save is refused if it
  would lock out the admin making it (Code
  `apps/web/app/api/settings/organization/policy/route.ts:145-165`).
- **Intended.** S87.09, S87.10, S87.11. D-2026-12-01-12: Enterprise SSO on a paid identity tier
  is labelled Coming soon on every surface and refused by the server; a domain may be verified
  meanwhile.
- **Gap.** (a) SSO now has a release state (`ENTERPRISE_SSO_RELEASE_STATE`, `coming_soon`; Code
  `packages/contracts/types/src/sso-release.ts`), the Coming soon label on `/enterprise`
  (Code `apps/web/app/enterprise/page.tsx`; `/business` redirects to `/teams`) and a
  403 `sso_coming_soon` refusal to switch a connection on, before the provider is called (Code
  `apps/web/lib/server/sso/sso-route-guard.ts`); recorded as CX-012 in
  `audit/registers/contradictions.md`. The console's panel offers
  domain verification and says that sign-in through the provider is coming soon. Once the state is turned on, the refusal that remains is the identity provider's own: a 402
  or 403 from the provider becomes `not_entitled` with a message that enterprise connections need
  the provider's paid tier (Code `apps/web/lib/server/sso/clerk-enterprise-connections.ts:138-143`,
  reached from `provisionConnection` at `:195-206`), returned as 503 by the connection routes (Code
  `apps/web/app/api/admin/sso/[id]/route.ts:108-111`). The code therefore assumes the paid-tier
  dependency the decision names; the provider's current terms and whether production refuses
  today are Unknown. The decision stands. (b) Requiring SSO
  for every member is absent: the organization route refuses settings patches (Code
  `apps/web/app/api/settings/organization/route.ts:77-82,375-383`; CAP-098). (c) Domain capture
  of unmanaged accounts is absent (CAP-054). (d) The directory creates people only on a
  verified domain (Code `apps/web/lib/server/scim/scim-provisioning-service.ts`,
  `assertProvisionableEmail`), and verifying one asks for a SAML or OIDC connection that stays off,
  so the owner needs the metadata address or client id of an identity provider for it.
- **Architecture.** Supports all three; Remote Control's release state
  (`packages/contracts/types/src/remote-control-release.ts`) is the pattern for (a). **Effort.**
  (a) S, (b) M, (c) M.

### 1.2 Roles and permissions

- **Implemented.** Four built-in roles (Code `packages/contracts/types/src/enterprise/index.ts:28`),
  a view and manage permission grid over thirteen admin areas (Code
  `packages/contracts/types/src/enterprise/permissions.ts:9-43`), and custom roles created from
  that grid with an escalation check (Code
  `apps/web/lib/services/organization-role-service.ts:126`,
  `apps/web/app/api/settings/organization/roles/route.ts:86`). Roles can be set on a directory
  group, so every member of the group gains or loses them, with a fresh identity check when the
  change touches administration (Code
  `apps/web/app/api/settings/organization/groups/[groupId]/roles/route.ts:37-60`).
- **Intended.** S87.04, S87.05, S87.06.
- **Gap.** No recorded run shows a custom role allowed and refused at each area it names (CAP-064).
  CAP-057 reads "no permission model consumes a group"; the code above probably contradicts it
  (Inferred: whether a group-granted role takes effect at every permission check was not traced), so
  that row needs a recheck.
- **Architecture.** Supports. **Effort.** S for the recorded run and the CAP-057 recheck.

### 1.3 Admin controls and policy

- **Implemented.** Workspace policy with role, group and user overrides where the most
  restrictive value wins; every key is enforced by a server decision except three that govern
  programs on the member's own machine (Doc `enterprise-operations.md` sections 1 and 7). Model policy, connector policy, organization spend
  ceiling with 80% and 100% alerts (D-2026-12-02-09), usage analytics with export (CAP-014 Done),
  service principals and scoped admin API keys that cannot exceed the issuer (Code
  `apps/web/app/api/settings/organization/admin-api-keys/route.ts:113-126`). An IP allow-list is
  saved per workspace and enforced on every authenticated request with a 403 `ip_not_allowed`
  and an audit event (Code `apps/web/lib/ip-allow-list-gate.ts:14-66`, called from
  `apps/web/lib/api-auth.ts:454,479,526`; saved at `policy/route.ts:81,296`, with a lock-out check
  at `:167-176`). Removing a member revokes what the workspace issued: provider sessions when the
  member's active workspace was this one, device refresh families, mobile intent tokens and API
  keys for that workspace, and connectors they shared into it (Code
  `apps/web/app/api/settings/organization/members/[userId]/route.ts:152`;
  `apps/web/lib/services/deprovision-service.ts:176-264`).
- **Intended.** D-2026-11-30-05 and -06: developer, operator, gateway, processing and storage
  location as separate restrictions, applied to every attempt on all six apps. S87.13 to S87.22,
  S87.26, S87.31 to S87.33, S87.39, S87.40; S87.41 awaits a founder review.
- **Gap.** Route restrictions do not reach BYOK on the CLI and desktop
  (POLICY-CLIENT-ROUTE-POLICY-01); no console control for them (POLICY-INFERENCE-NO-CONSOLE-01);
  location data is incomplete (POLICY-QUALIFICATION-DEFAULTS-01); spend limits per group and per
  user (CAP-099, S87.31, S87.32); broader network access control beyond the allow-list (CAP-065);
  organization instructions (CAP-056); admin approval of member requests (CAP-101); signing a
  member out without removing them (Unknown: no route found). The IP allow-list has
  no recorded run in a running app (CAP-004). The connector policy gate fails closed when the policy cannot be read (Code
  `apps/web/lib/services/connector-policy-gate.ts`, `evaluateWorkspacePolicy`); an earlier version of
  this page said it fails open.
- **Architecture.** Supports; the policy layer and admission seam exist. **Effort.** M each; S to
  correct CAP-004.

### 1.4 Audit logs and SIEM export

- **Implemented.** Server-written audit events, admin read with filters, JSONL export, and
  streaming to one https endpoint per workspace in signed batches; private addresses refused
  (Code `apps/web/app/api/settings/organization/audit/destination/route.ts:34-46,115-127,145-149`).
  Delivery is at least once: the cursor holds on any failure, a backlog is reported by
  `auditStreamContinuity` with an alert after 60 minutes, and a destination is skipped for a run
  after 20 consecutive failures, never disabled (Doc `siem-event-schema.md`, Delivery semantics).
- **Intended.** S87.28, S87.29, S100.28; S87.42 (gateway telemetry relay) awaits a founder review.
- **Gap.** No named SIEM integrations or compliance API with content access (leaders: Source
  `enterprise-plans-2026-11-29.md` section 8). Whether the customer admin, not only the operator,
  sees a delivery backlog is Unknown. No run of a stream into a real collector.
- **Architecture.** Supports. **Effort.** S to verify end to end; L for a compliance API.

### 1.5 Organization and workspace management

- **Implemented.** Membership, invitations with seat reservation, ownership transfer with a fresh
  identity check, groups, decommission with a 14 day cooling window and legal-hold refusal (Doc
  `enterprise-operations.md` sections 1 and 3).
- **Intended.** S87.01, S87.02, S87.03, S87.07, S87.08; S100.21.
- **Gap.** One workspace per account and no real multi-organization switcher (CAP-034); no rule
  stopping members creating workspaces outside governance (CAP-055). An invitation is
  accepted by the settings screen whether or not it was emailed (Code
  `TeamInvitationCredentialResultSchema` in
  `apps/web/features/settings/hooks/use-settings-queries.ts`), but the short message still says to copy
  the private link even after an email, while the panel below it says one was sent; never verified in a running app.
- **Architecture.** Supports, except multi-workspace membership (Inferred: request propagation
  work, CAP-034). **Effort.** M each.

### 1.6 Tenant isolation

- **Implemented.** Row-level security for user and admin paths, guarded by `check:rls-boundary`
  and `check:db-isolation` (Doc AGENTS.md section 6); SCIM isolation is application-enforced and
  covered by tests (Doc `directory-sync.md`, Tenant isolation). A database-level probe switched to
  the application role without bypass and found 33 tables isolating two ephemeral tenant fixtures
  and rejecting cross-tenant writes (Doc `docs/work/QA_LEDGER.md:1227`). Its limits: database
  level only, run against a private clone, no record in the evidence ledger.
- **Intended.** AGENTS.md section 6: security behaviour fails closed, validates at trust
  boundaries and applies least privilege, enforced in part by `check:rls-boundary` and
  `check:db-isolation`.
- **Gap.** No application-level two-tenant run through the routes. No independent test (no
  penetration test, Code `apps/web/app/trust/page.tsx:108-110`).
- **Architecture.** Supports. **Effort.** S for a recorded application-level run; L for a
  third-party test (a purchase).

### 1.7 Data protection, residency and training

- **Implemented.** Local, BYOK and Managed Cloud as separate trust boundaries (Doc AGENTS.md
  section 6). A data-region route that moves a workspace only to a provisioned region on
  Enterprise (Code `apps/web/app/api/settings/organization/data-region/route.ts:49-52,95-99,125-131`).
  A customer-managed key screen on the workspace Data page calls the key API (Code
  `apps/web/app/workspace/data/page.tsx:6,25`;
  `apps/web/features/workspace-console/hooks/use-encryption-key.ts:11-12`); it refuses without a
  key-provider client (Doc `enterprise-operations.md` section 1). Secret handling in warn, redact
  or block modes with the strictest of workspace and personal winning (Code
  `packages/contracts/types/src/enterprise/index.ts:34-57`), applied by an outbound secret-pattern
  scanner (Code `apps/web/lib/security/outbound-content-inspection.ts:28-61`). Encryption at rest
  and in transit: Unknown in this read (owner `docs/security/security.md`).
- **Intended.** US only today on a region-neutral design; a second region only for a signed
  customer (Doc `docs/decisions/2026-09-04-region-neutral-data-residency.md`). Team and
  Enterprise do not train (D-2026-11-28-25). S87.24 (owner decision open), S87.25.
- **Gap.** No-training enforcement through routing (CAP-091); zero-retention workspaces lose
  media routes (POLICY-FIXED-MODEL-NARROWING-01); no second region (CAP-012); customer keys never
  shown working in production (CAP-001); no
  zero-data-retention mode (CAP-063).
- **Architecture.** Supports; each region is a second database project by decision. **Effort.**
  M for CAP-091; L for a region or a production key-provider setup.

### 1.8 Retention, legal hold and deletion

- **Implemented.** Per-domain retention windows within fixed bounds, enforced only when the owner
  turns enforcement on (Code `apps/web/app/api/settings/organization/retention/route.ts:43`;
  `apps/web/app/enterprise/page.tsx:142`). Legal holds with preservation reads and a hashed,
  chain-of-custody export per hold (Doc `legal-hold-and-ediscovery.md`). A soft-deleted resource
  purge job that runs only when an operator turns on the founder-console lever or the deployment
  sets `SOFT_DELETED_RESOURCE_PURGE_ENABLED`; an explicit false wins and an unreadable lever reads
  off (Code `apps/web/app/api/cron/purge-soft-deleted-resources/route.ts:21-27`).
- **Intended.** Deleted chats purge after 30 days (D-2026-12-02-16). S87.23, S87.36, S87.37.
- **Gap.** Whether production has the purge lever or variable on is Unknown, so the 30 day purge
  is not known to run. Contract-derived retention ceilings are not enforced (Doc
  `enterprise-procurement-standard.md` section 4). Holds are not amendable. S87.36 (whole-workspace
  content export) is marked done for Web and Desktop, but the only content export found is the
  per-hold export (Doc `knowledge-base/20-features/087-enterprise-administration-screens/F087-12-billing-compliance-legal-holds-and-support-access.md`,
  section 3); Inferred that the item was marked on that basis, returned for recheck.
- **Architecture.** Supports. **Effort.** S to confirm the purge switch; M for contract-bound
  controls or a workspace content export.

### 1.9 Integrations and managed deployment

- **Implemented.** Connectors and MCP under connector policy; shared connectors as organization
  rows (Doc `enterprise-operations.md` section 8). The CLI reads an administrator-pinned managed
  policy layer above user and repository config (Code `apps/cli/src/platform/policy/managed.rs:1-32`),
  and the Chrome extension reads an organization site policy from the browser's managed storage
  channel first (Code `apps/extension/src/features/site-policy/store.ts:15-19`). S87.27 marks
  device management done on those two only (Doc).
- **Intended.** S87.16, S87.17, S87.18, S87.27.
- **Gap.** Shared connectors may run on the sharer's credential (CAP-103, not rechecked; a
  departing sharer's shares are removed, Code `deprovision-service.ts:247-264`); enterprise search
  across sources (CAP-100); managed deployment on Web, Desktop and Mobile (CAP-058, whose "no
  surface" text needs a recheck against the CLI and Chrome readers above); cloud marketplace
  listing (CAP-062).
- **Architecture.** Supports. **Effort.** M for CAP-103; L for the rest.

### 1.10 Security evidence, DPA and questionnaires

- **Implemented.** `/trust` states no SOC 2, ISO 27001, HIPAA or third-party penetration test
  (Code `apps/web/app/trust/page.tsx:84-111`). `/security`, `/dpa` and `/subprocessors` pages
  exist. The security pack index is `enterprise-procurement-standard.md` section 6. A SOC 2
  readiness assessment dated 2026-10-18 rates Type 1 not ready with 14 steps to close (Doc
  `audit/flows/soc2-readiness-2026-10-18.md`, Verdict); a control catalogue file exists
  (`docs/compliance/soc2-controls.json`, contents not reviewed here). The DPA at `/dpa` is
  effective without signature once the Terms are accepted, with a countersigned copy on request
  (Code `apps/web/app/dpa/page.tsx`); it incorporates the EU Standard Contractual Clauses,
  Module Two, and the UK Addendum (same page), and allocates roles per trust
  boundary (Doc `docs/compliance/compliance-matrix.md`, CM-14).
- **Intended.** `enterprise-procurement-standard.md` section 6.
- **Gap.** No prepared answer set for a standard security questionnaire (Unknown in the
  repository: no file found). The DPA puts SSO and directory sync outside its scope (same page, "Authentication and session handling"), which an enterprise buyer will ask about. CM-14 rates enterprise contracts "gap identified; requires
  external professional review before any contract is signed" and leaves open whether the DPA's
  controller and processor split is right for each trust boundary. No attestation, no external test; the readiness assessment is
  seven weeks old and not rechecked. HIPAA and a BAA are not offered (CAP-053).
- **Architecture.** Not an architecture question. **Effort.** M for a questionnaire answer set
  built from the cited documents; L for SOC 2 or a penetration test (purchases, section 5).

### 1.11 SLAs and support

- **Implemented.** Support response commitments by plan as current policy, no uptime
  figure, no service credits, no round-the-clock coverage (Code
  `apps/web/app/sla/page.tsx`). Escalation ladder is configuration with no staffed rotation
  (Doc `enterprise-operations.md` section 2). Operator support access needs a second operator's
  approval, lasts at most 8 hours and is logged in a hash chain (Doc F087-12, section 3).
- **Intended.** S87.35, S100.27.
- **Gap.** First response is measured per case inside the support desk and not published (Code
  `apps/web/lib/support/analytics/metrics.ts`); no recovery point or
  recovery time objective and no restore evidence (Code `apps/web/app/sla/page.tsx`, `NOT_YET`); no per-tenant
  status or incident notice; no admin screen to approve or review support access (S87.35).
- **Architecture.** Supports. **Effort.** S to publish response attainment; M for the support
  access screen; M for a restore drill with recorded objectives.

### 1.12 Procurement documents

- **Implemented.** Order Form template, MSA draft, commercial terms and procurement standard in
  `docs/compliance/`; agreement versions, drift detection and invoice audit in code (Doc
  `enterprise-procurement-standard.md` section 1).
- **Intended.** S100.25.
- **Gap.** The MSA header still says it awaits counsel, while D-2026-12-02-24 records that no
  counsel is retained; the text needs the legal-compliance-reviewer pass against the leaders' published
  business terms. No route calls `recordSignedOrder` (Inferred from search; only tests call it);
  no e-signature; discount approval authority is undecided (Doc
  `enterprise-procurement-standard.md` section 4).
- **Architecture.** Supports. **Effort.** M (legal text), S (signed-order route).

### 1.13 Pricing structure

- **Implemented.** Team per seat and Enterprise by contract in the catalog; six contract shapes
  from seats only to hybrid (Doc `enterprise-commercial-terms.md` section 1); invoice terms and
  PO checks (Doc `enterprise-procurement-standard.md` section 2). A payment-method policy of
  invoice with ACH and wire, plus card, or card only, with bank transfers settled by a reported
  then reconciled offline payment record (Doc `enterprise-commercial-terms.md` section 6; Code
  `apps/web/db/neon/0288_enterprise_offline_payment_records.sql`, whose header still reads "not
  yet applied"; applied state Unknown).
- **Intended.** S100.18, S100.21, S100.25; D-2026-11-30-26.
- **Gap.** No self-serve seats (CAP-061). Numbers stay in code and the private archive.
- **Architecture.** Supports. **Effort.** M for CAP-061.

### 1.14 Onboarding and the pilot plan

- **Implemented.** A written sequence: agreement, workspace, identity, members, policy, audit (Doc
  `enterprise-operations.md` section 6). The workspace plan is read from a subscription row (Code
  `apps/web/lib/services/org-entitlements.ts:70-116`), and an operator-created subscription on the
  Enterprise product resolves to the Enterprise tier (Code
  `apps/web/lib/services/enterprise-billing-service.ts:89-97`). That is the designed path for a
  pilot or contract workspace (Doc `enterprise-operations.md` section 3).
- **Intended.** S100.03, S100.25.
- **Gap.** The subscription and collection path ran in Stripe test mode on 2026-09-04 (Doc
  `docs/runbooks/enterprise-billing.md` section 10). It has never run in live mode, and no whole
  onboarding has been done. No route grants the Enterprise
  plan from a signed agreement without a subscription (Inferred from a search of
  `apps/web/app/api/admin`); it is needed only if a pilot is unpaid (section 5). No automated
  onboarding mail.
- **Architecture.** Supports: the agreement store exists and could feed the entitlement.
  **Effort.** S to run the whole onboarding once on a seeded workspace; M for an agreement grant.

### 1.15 Proof-of-concept process

- **Implemented.** Pilot data ownership and cleanup rules (Doc `enterprise-operations.md`
  section 4).
- **Intended.** Section 3 below.
- **Gap.** Scoping, success criteria and exit were undefined before section 3; no pilot has run.
- **Architecture.** Not an architecture question. **Effort.** S, once the pilot terms are
  settled.

## 2. What a first pilot needs, and what can follow

**Before the first pilot (all S or M):**

1. SSO matches D-2026-12-01-12 in the console too: the release state, the label on `/enterprise`
   and the server refusal before the provider is called exist; lift the
   state when the identity tier is bought (1.1). Until then people join by invitation or through
   the directory, on a domain the owner has verified.
2. The Enterprise plan on the pilot workspace through the operator-created Enterprise
   subscription, run once with the whole onboarding on a seeded workspace and recorded; an agreement grant only if
   the pilot is unpaid (1.14).
3. No-training enforcement for business plans, CAP-091.
4. One recorded application-level run, on a local seeded two-tenant setup, of: SCIM create and
   deprovision, custom role, IP allow-list refusal, policy refusal on Web, Desktop and Mobile,
   audit export and a signed stream received, retention enforcement, legal hold and export,
   member removal revoking access, decommission with cancel. Each result goes to the evidence
   records.
5. A security questionnaire answer set drawn only from the cited documents, with an honest
   exclusions list (no attestation, US only, SSO Coming soon and directory provisioning with it, BYOK on
   devices not held by organization route policy, no recovery objectives).
6. The MSA and Order Form through legal-compliance-reviewer; confirm both the purge lever and the
   deployment variable (1.8).

**Before converting a pilot to a production contract:** SSO live on the paid identity tier,
mandatory SSO (CAP-098), per-group and per-user spend limits (CAP-099), route policy on CLI and
desktop BYOK (POLICY-CLIENT-ROUTE-POLICY-01) and its console (POLICY-INFERENCE-NO-CONSOLE-01),
shared connector credentials (CAP-103), the signed-order route, published first response, the
support access screen (S87.35).

**Later, each on a signed customer's requirement:** network access control beyond the
allow-list (CAP-065), customer keys proven in production (CAP-001), a second region (CAP-012),
zero data retention (CAP-063), HIPAA (CAP-053), SOC 2 and a penetration test, compliance API and
named SIEM integrations, enterprise search (CAP-100), approval workflow (CAP-101), managed
configuration on Web, Desktop and Mobile (CAP-058), marketplace (CAP-062), branded workspace
(CAP-059), a whole-workspace content export (S87.36), a restore drill with published objectives.

## 3. Proof-of-concept process

1. **Qualify.** Match the buyer to one use case in section 4. Refuse a pilot whose success
   depends on a "Later" capability, and say which one.
2. **Write success criteria** with the buyer before access: three to five measurable checks
   taken from the use case's evidence column, an end date, a seat count and a spend ceiling.
3. **Provision** a production workspace on the Enterprise plan (1.14), under the standard Order
   Form and the data rules of `enterprise-operations.md` section 4.
4. **Run** with the buyer's owner on the onboarding sequence. Weekly check against the criteria;
   defects become `known-flaws.md` rows.
5. **Close** with a written result per criterion, then a contract, an extension with a reason, or
   decommission requested at least 14 days before the end date.

## 4. Enterprise use cases

Inferred from what the product does; no customer, pipeline or market figure is implied.

| Use case                                      | Buyer                            | Problem                                                                         | Required capabilities                                                                  | Proof-of-concept evidence                                                                                                                           |
| --------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Governed coding agent for a regulated team    | Head of engineering, CISO        | Wants an AI coding agent while code reaches only approved hosts and models      | Code sessions on Managed Cloud, egress host and model policy, audit                    | A blocked host and a blocked model refused in a Managed Cloud Code session; audit export shows both. CLI on BYOK excluded (Unknown)                 |
| Multi-provider assistant for knowledge staff  | CIO, IT director                 | Wants several leading models under one policy instead of separate subscriptions | SCIM, model and connector policy, usage analytics, spend ceiling                       | A disallowed model refused on Web, Desktop and Mobile; analytics export matches usage; ceiling alert at 80%                                         |
| Legal hold over AI conversations              | General counsel, compliance      | Litigation requires preserving and producing AI-assisted work                   | Legal hold, preservation read, hashed export with custody log, retention               | A held custodian deletes a chat; preservation still reports it; export manifest digests verify                                                      |
| AI activity in the security operations centre | CISO, SOC lead                   | AI use is invisible to existing monitoring                                      | Audit streaming with signed batches, audit export, admin events                        | Collector receives signed batches; signature verifies; a policy change appears within the agreed window                                             |
| Connector and agent tool governance           | Platform or security team        | Agents and connectors could reach systems or sites they should not              | Connector allow and block lists, MCP host list, website list, feature access           | A blocked connector refused before credential exchange; an excluded site dropped from search. The refusal also holds when the policy cannot be read |
| Cost-controlled departmental rollout          | Finance partner, department head | Needs AI for a team with a hard budget and visible usage                        | Seat contract, organization spend ceiling, usage analytics, roles                      | Ceiling stops managed usage at the limit; alerts at 80% and 100%; usage analytics exported                                                          |
| Private assistant on company devices          | IT security, privacy officer     | Sensitive work must not leave the device                                        | Local models on Desktop, CLI and Mobile, Local trust boundary, no silent move to Cloud | Local session with network blocked completes; no Cloud request observed; a Local to BYOK move asks for consent                                      |

## 5. Questions for the founder

Two purchases this assessment depends on are already open founder actions and are not repeated
here: the paid identity plan with enterprise connections that SSO needs
(`audit/decisions/founder-actions.md`, "[Enterprise / SSO] Paid Clerk plan with enterprise
connections"), and the SOC 2 auditor and third-party penetration test firm, whose full external
scope the founder chose on 2026-09-16 (same file, "[Compliance / vendors] Certification, pen test
and infrastructure contracts (F15)"). One question is new and proposed for
`audit/decisions/open-questions.md`, not decided here: whether a pilot is paid, unpaid or
credited against a contract, and who approves it.
