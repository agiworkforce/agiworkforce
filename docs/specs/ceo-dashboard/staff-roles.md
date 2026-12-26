# Staff roles and dashboards

Status: Access model to Status: implemented on main (PR 682) and deployed with the merge of PR 732; seen working on a local compiled build, no recorded run in production. Control-plane permission matrix: planned, not built
Owner: Web platform (admin) with security review
Last updated: 2026-12-26

Extends `README.md` (the founder console). Decisions: `docs/decisions/2026-12-08-staff-console-roles.md`.
What exists today, control by control, is in `docs/architecture/administration.md`; this file holds
the design, the record of what was tried, and the plan for the larger permission matrix. Checked
against the code on 2026-12-26: the access model, the deployment and migration statements, the lists
of what is built, and what is not. The plan in the second half was last read on 2026-12-10.

## Access model

- **One guard.** `requireStaffCapability(request, capability)` in `apps/web/lib/auth-guards.ts`
  (implementation in `apps/web/lib/server/staff-access.ts`). A platform admin passes every
  capability. Anyone else needs an identity record read for the session's own subject (never for a
  stored account id) with two-factor sign-in on and `primaryEmailVerification === 'verified'`, an
  ASCII domain in `AGI_STAFF_EMAIL_DOMAINS`, an active `staff_roles` row, and an active account.
  Every failure is a 404, except that a signed-out caller gets 401
  (`WEB-SUPPORT-STAFF-SIGNED-OUT-401-01`). Roles are read on each request, and a failure fails closed. Only the
  identity read (two-factor sign-in, email verification and the address) is reused, for up to 60
  seconds per account in one server process (`STAFF_IDENTITY_CACHE_TTL_MS`), so a dashboard that
  fetches a dozen routes at once makes one identity-provider call instead of one each and does
  not meet the provider's rate limit, which fails closed for a legitimate staff member. The role
  row, the account status, the platform-admin check and the domain list are read on every call,
  so a revoked role, a suspended account or a changed domain list is refused on the next request.
  A failed, timed-out or missing identity read is never kept. The price: turning two-factor off,
  or changing or unverifying the email, can take up to 60 seconds to be noticed.
- **One capability registry** (`apps/web/features/admin/lib/staff-capabilities.ts`): capability to
  roles, and for every `app/api/admin/**` route and every `/api/operator` view and action, the
  capability it needs. Unmapped means platform-admin only. A test fails on an unmapped route, and
  on a route that calls a different guard or capability than its entries name.
- **Pages.** `/admin` stays the CEO console. Each role gets `/admin/staff/<role>`; a role sees only
  its own page, everything else is `notFound()`. The org-admin directory-sync path that shares the
  layout is unchanged.
- **Status of a denied page.** `/admin` and `/admin/staff*` answer HTTP 200, carrying the real
  not-found page, to someone who may not see them, while an unknown page and every
  `/api/admin/*` route answer 404. Cause, read from the code and Next's streaming documentation:
  `/admin` is a product path, so the root layout's `BrowserIdentityBoundary` wraps the whole tree
  in a client `Suspense` around a lazily loaded identity provider, and the shell, with its 200,
  is sent before the admin layout's `notFound()` runs; a page-level gate also sits under
  `admin/loading.tsx`. The body is the same not-found page an unknown address gets (seen: the
  not-found text, no console content), so a denied person learns only that the route family
  exists, which the public repository already shows. Not fixed, on purpose: a gate in the root
  layout cannot render the not-found page (a `notFound()` thrown there renders Next's default
  page, a different body); a gate in `proxy.ts` would run the staff lookup (database and
  identity read) on every admin request ahead of the CSP and session handling, and needs a
  running-app check and a security review before it ships; taking the identity provider out of
  the `Suspense` would load it for every route or need a second root layout. Open until the proxy
  gate is built.
- **Field filtering.** `/api/operator` is one multiplexed route; the server returns each view only
  to roles holding its capability and strips fields the role may not read (Finance receives no
  feedback or screenshots).

## Role matrix

| Capability                                     | CEO | Support       | Finance        | Operations | Engineering     | Analyst |
| ---------------------------------------------- | --- | ------------- | -------------- | ---------- | --------------- | ------- |
| Overview statistics (aggregate)                | all | queue only    | money          | health     | health, routing | all     |
| Account lookup (metadata, usage, no chat text) | yes | yes           | billing only   | no         | no              | no      |
| Reset one account's usage                      | yes | 20 a day      | no             | no         | no              | no      |
| Reset all usage                                | yes | no            | no             | no         | no              | no      |
| Grant credits                                  | yes | up to $50     | up to $500     | no         | no              | no      |
| Refunds                                        | yes | no            | up to $100     | no         | no              | no      |
| Revenue, margin, provider cost                 | yes | no            | yes            | no         | cost only       | yes     |
| Free programme, upgrade gate, promotions       | yes | no            | read           | no         | no              | no      |
| Per-account upgrade codes                      | yes | no            | up to 20 a day | no         | no              | no      |
| Waitlist (lists email addresses)               | yes | no            | no             | no         | no              | no      |
| Kill switches, platform levers                 | yes | no            | no             | yes        | yes             | no      |
| Flags, experiments, overrides                  | yes | no            | no             | no         | yes             | read    |
| Family slot promote or rollback                | yes | no            | no             | no         | propose         | no      |
| Test accounts: register, remove, read          | yes | no            | no             | no         | yes (test only) | no      |
| Test account plan override (ends, 30 days)     | yes | no            | no             | no         | no              | no      |
| Feedback, tickets, privacy requests            | yes | feedback, tix | no             | no         | no              | no      |
| Grant roles, read the full audit log           | yes | no            | no             | no         | no              | no      |

Amounts above a role's limit need the CEO. The limits are one row in `staff_limits`, changed only
by the CEO, each change audited in the same transaction with the old and new value. The one limit
that is not an amount or a daily count is `test_account_override_days` (default 30, 1 to 365): how
long a plan override on a test account lasts. Beside the
per-action amounts, each money role has a daily total across everything it pays out (Support $100,
Finance $1,000 by default; every number is a column default the CEO can change), and Finance has a
daily count of upgrade-code changes (20). The account-wide controls (the Free programme, the
upgrade gate and usage promotions) are the CEO's to change; Finance reads them. A staff member cannot
aim a grant, a usage reset or a refund at their own account or at
an account holding a staff role, cannot register their own account as a test account, and cannot
reach a flag another control owns (the billing gates, platform levers, routing and rollout, the
kill switches) through the generic flag routes, which would step around that control's capability,
limit or typed phrase; the CEO is not limited.

## Data

Migration `0470`: `staff_roles` (user id, role, granted by, granted at, revoked at),
`test_accounts` (user id, reason, created by, removed at; migration `0471` adds the plan override), `staff_limits` and
`staff_limit_usage`, the counters the per-day limits need. A route proposal has no table: it is an
`admin_action` audit row (`apps/web/app/api/admin/routing/proposals/route.ts`). All writes also go to
`security_audit_logs`. New user-keyed
tables are registered with the deletion manifest, the retention matrix and the RLS guard.

## Controls added to close the inventory gaps

Per-plan usage, usage by model, provider and surface, a free-versus-paid split and a credit ledger
in the overview; a UI for usage promotions and cost operations; the test-account registry with
plan and model overrides through the entitlement owner; routing proposals and the CEO's decision;
step-up on every consequential admin mutation (`admin.*` actions in `step-up/actions.ts`,
`withStepUp` through `staff-admin-request.ts`); a confirmation that names the consequence on every mutation
that lacked one.

## Runtime routing, targeting and the configuration registry (decisions 09 to 12)

Added 2026-12-08 after the founder widened the console to "overall controlling system". The routing
override (registry seam, rollout stages, health gates, rollback) is built; its design and what is
left are in `runtime-routing.md`. Targeting dimensions: country, region, surface, device class, operating
system, app version, plan, cohort, percentage; only those the flag conditions lack are added.

### Targeting: device class and operating system (decision 14)

- **What a rule can name.** `deviceClasses` (desktop, mobile, tablet) and `operatingSystems`
  (windows, macos, linux, ios, android, chromeos) next to `countries`, `plans`, `surfaces` and the
  rollout in a flag rule's conditions (`apps/web/lib/feature-flags/flag-definition.ts`). `unknown`
  cannot be named, so a request whose device could not be told matches no rule that names one. The
  flag editor lists the two keys and their values and says they are advisory.
- **Where the values come from.** `deriveAdvisoryRequestDimensions`
  (`apps/web/lib/server/request-context-dimensions.ts`) reads `Sec-CH-UA-Platform` and
  `Sec-CH-UA-Mobile`, then a User-Agent bounded to 512 characters, and answers a family and a class
  with its source (`client_hint`, `user_agent` or `unknown`). Automated clients answer unknown. No
  version, model, language or identifier is read or kept. `buildFlagSubject` puts the two values
  on the subject; a subject built without a request (a scheduled run, a cloud code run) has none.
- **Advisory, enforced.** The caller sets those headers, so the values only steer rollouts and
  statistics. The evaluator withholds them from every flag another control owns and the flag
  service refuses to save such a condition on one (`advisory-flag-scope.ts`); a test lists every
  source file that may mention them, so no billing, entitlement, credit, auth or routing path can
  use them. Known limit: an iPad that asks for the desktop site sends a Mac User-Agent and reads
  as macOS on a desktop.
- **Statistics.** The overview's usage section shows people and events by device class and by
  operating system to the CEO and the Analyst (the roles that read all statistics), from
  `product_analytics_events`, so it counts consented accounts only and only events raised by a
  request (client-reported events); server-raised events and rows from before migration `0473`
  read as Unknown. Aggregate counts only, "Nothing to measure" when empty.
- **What is stored.** Two nullable labels per analytics event, written at ingestion from the
  ingesting request: `client_device_class` and `client_os` (migration `0473`, applied, closed
  lists, null when not established). The same consent as the rest of the row; erased with the
  account and purged by the existing retention rollup. The privacy page names the kind of device
  and the operating system family (`apps/web/app/privacy/page.tsx`).

### The configuration registry (decision 15)

- **Definitions.** `apps/web/features/admin/lib/settings-definitions.ts`: each setting has a key
  (the deployment variable's name when there is one, the column name for a staff limit), a label,
  a description, an area, a type, a unit, bounds, a default, `manageCapability`, `viewCapability`,
  `stepUp`, an `auditLabel`, a store and what reads it (`consumer`, null while nothing does).
  `validateSettingValue` is the one check, run on every write and every read; nothing is rounded,
  clamped or coerced. A test keeps the keys inside the audit scrubber's limits and the defaults
  inside their own bounds.
- **Store.** Staff limits stay in `staff_limits`; every other setting is a row in
  `platform_settings` (migration 0472, applied; no row means no override). Resolution order:
  stored value, deployment variable (`ENV_READERS`, read by name for the config key guard), default.
- **Reading.** `readSetting(key)` for server code (stored settings only, typed per key). Staff
  limits are read by their checks inside the write they guard, never through the registry's
  fallback.
- **API.** `GET /api/admin/settings` lists what the role may read with value, default, source,
  last change, rollback and `editable`; `POST` takes `{ action: 'set', key, value, confirm? }` or
  `{ action: 'rollback', key, expected, confirm? }`. Capability `settings.view` opens the route
  (Finance, Operations, Engineering; the CEO always); each setting then decides read and change.
  Step-up action `admin.settings_change`, bound to `setting|key|set|value` or
  `setting|key|rollback|value-or-default`. 404 when the role may not read the setting, 403 when it
  may read but not change it (before any proof is asked for).
- **Panel.** `SettingsRegistryPanel`, in the CEO console's Operations tab and on the Finance,
  Operations and Engineering pages, grouped by area, with source, default, bounds, deployment
  variable, reader, last change and rollback; a confirmation names the effect, a typed phrase is
  asked where the definition marks the change irreversible.
- **Consumers wired.** The route health gate (`route-override-admin.ts`), product analytics
  retention (`product-metrics.ts`), the staff access cache window (`staff-access.ts`), the
  test-account and staff-role list sizes. The ads caps are definitions only.

## Status

Evidence level: seen working locally, partly (a compiled build driven against a local database);
tested (unit and route tests with the real capability registry and guard, a fake database);
statically checked (typecheck, lint, the repository guards). Merged by PR 682 on 2026-12-11 and
deployed since: production serves the merge of PR 732 and is recorded through migration 0486
(`scripts/config/production-migrations-applied.json`). No recorded run used the console in
production.

Seen on 2026-12-08 on a compiled web build (`next start`, localhost) before the merge
(record `test:apps/web/lib/server/staff-access.test.ts`, outcome `partial`, evidence kept in the
private archive): the CEO, the five roles, a plain account and an account with no role against 12
pages and 45 API routes, with no route reachable that should not be; the role pages and the
overview per role; role grants, grants of credits, refunds against the limits (including at the
cap), flags and their overrides, the kill switch, routing set and rollback, the test-account plan
override (Free to Max and back); step-up refusals for the wrong action and the wrong target with
no side effect; field filtering of feedback and screenshots; a role without two-factor denied;
audit rows written. Latest result per check: 130 pass, 21 informational, 2 failing, both faults
of the harness (it expected the CEO not to reach the directory-sync and workspace-deletion
pages, which a platform operator may open; and it compared two `/api/me` bodies where the plan
check that follows it passed).

Limits of that run: the database was a clone of the staging-test database with migrations 0468,
0470 and 0471 applied directly, not through the migrator; the identity provider and two-factor
were simulated through a local identity proxy, so no real TOTP step-up was driven; a metered
request under a plan override was not run. `/admin` answered HTTP 200 with the not-found page to
people who may not see it (see the status of a denied page above). The service connection can
still update and delete audit rows (`STAFF-AUDIT-OWNER-MUTABLE-01`; migration 0123 admits the
table owner so the retention and erasure purges run, and the staff audit relies on that table).

Changed after that run, tested but not driven again: the 60-second identity read reuse, the CEO-only
and expiring plan override with its new column in `0471` and limit column in `0470` (both edited
in place before they were applied, so a local database that took the earlier text needs the two
columns added), the
routing step-up proof bound to model, provider and stage, and the audit of a cohort account list
with a rollback that restores it.

CEO run of 2026-12-08 afternoon (local compiled build, local clone with 0470 to 0473, seeded dev
accounts; record `CEO-CONSOLE-CONTROLS-2026-12-08`): every control below was driven in the console as
the CEO and checked from the customer's side. Usage reset and reset-all; credit grant; banked resets
and the customer using one; paid upgrades open and closed and per-account upgrade access; the checkout
lever; a model kill switch (the customer's chat 200, then 422, then 200); a staff role grant, a staff
limit enforced at one; the test-account plan override; suspend and restore (`/api/me` 200, 403, 200);
a support-ticket reply; the analytics retention setting with its purge and roll back; a staff-cohort
routing override served by the chosen provider while customers stayed on the compiled route; the
overview numbers against the database. Found and fixed in that run: the usage-promotions master switch
(`billing.usage_promotions`) had no console control, so banked resets were granted but invisible to
customers (now on Plans and Free, CEO only, step-up and audited); chat cost rows carried no surface, so
the overview's usage by surface read `unknown` (the request surface is now recorded); the Accounts
table showed raw plan ids; the suspend confirmation named the account by id. A second pass drove the
rest the same way: an access code redeemed by a free account, the Free features switch (chat refused
with "Cloud chat is paused on the Free plan for now", then back), a public share taken down (link 200
then 404), the data-rights queue and erasure of a subject with no account, a data-region move marked
complete, feedback triage, support presence (needs `AGI_SUPPORT_LIVE_HANDOFF_ENABLED`), a feature flag
reaching only the Free plan through `/api/me`, and a content report decided. A third pass drove a
rights notice filed anonymously and unpublished from the queue (link 200, then 404), the Free provider
switch (chat on a paused provider answered 429, then 200), and the early-access cohort switch (an
enrolled member's turns funded `public_free` while paused and `early_access` while on; paused members
fall back to the provisional Free allowance rather than being refused). An announcement reached the
in-app notifications of an account opted into product updates and not of one without the opt-in (a
placeholder device token kept the push itself local). With the owner's approval, authenticator-app
multi-factor was turned on in the Clerk development instance (not required, production untouched) and
the Support test account enrolled a real TOTP factor: it signs in with its code, and once its
verification is older than the 300-second window a usage reset asks "Confirm it is you" for the
authenticator code; a wrong code changes nothing, the right one resets and writes the audit record.
A final pass covered the rest of the console: mandatory restrictions (chat refused while held), the
free-quota console check, store test purchases, flag overrides with the flag kill switch and archive,
a banked reset used on a customer's behalf, support access (a workspace's job content hidden, shown
only after a second operator approves, hidden again after revoke; self-approval refused), revoking a
role, rolling back limits, removing a test account, an Engineering proposal and a roll back to the
compiled route, disabling an access code, the promotion form, replying to feedback with a ticket, the
content-report claim, and the Money views. That pass also found and fixed two controls that changed
access or held inference without a step-up: support-access request and approval now need
`admin.support_access`, and mandatory restrictions the `admin.kill_switch` step-up, each bound to what
it opens or holds. The control-by-control table is `coverage.md` in the run's archive folder. The
phone leg ran on AGI Mobile in the iOS Simulator against the local build: an announcement from the
console reached the phone's in-app notifications. It also found that every install registered the
raw APNs token in place of its Expo token, so the server never sent a push (fixed in the mobile push
token listener). With that fixed, Expo refused the push itself: the Expo project has no APNs key
(MOBILE-PUSH-APNS-CREDENTIALS-01, a founder action), so the banner was seen only by injecting the
same payload into the simulator. A push arriving on a physical phone is not yet seen. A hand pass on 2026-12-09, driving the console as the
CEO in a browser and checking each effect as the customer, found five defects and fixed them: the
upgrade-waitlist tile counted no person for an entry joined without an account; a staff reply to a
ticket said it was emailed when email was off (the reply now reports whether it left); the account
card showed the raw plan id; the flag list called the routing control's own per-model route flags
misconfigured; and suspend, ban and restore needed no step-up (they now need `admin.account_status`,
bound to the action and the account). A rebuilt console showed all five fixed: suspend asked
"Confirm it is you", cancelling it changed nothing, and the code suspended the account with the
proof, the use and the reason in the security audit log. Within five minutes of that code, a
restore and a second suspend from the account card each took their own grant without asking; after
five minutes the account card asked again. While suspended, the customer could still sign in (only
Ban reaches the identity provider), and every request was refused with the appeal notice; after
restore they were served again. The suspend dialogs promised a sign-out that suspend does not do;
their copy now says what happens. On the web that notice now replaces the product, with the
appeal form and a sign-out (`apps/web/features/auth/AccountStandingGate.tsx`). The same pass switched a model off and
on and saw a turn pinned to it refused, then served, and the model leave and return to the picker. What it left
open is in `audit/registers/known-flaws.md` (STAFF-CONSOLE-NOTICE-COVERS-01, STAFF-CONSOLE-RAW-IDS-01,
STAFF-CONSOLE-MONEY-MISMATCH-01).

Built:

- Migration `0470_staff_roles.sql` (applied):
  `staff_roles`, `test_accounts`, `staff_limits` (one row, the declared defaults as column
  defaults) and `staff_limit_usage` (a bigint count of actions or micro-dollars per actor, limit and
  UTC day). Service connection only; `app_rls` holds nothing.
- Access: `resolveStaffContext`, `requireStaffCapability`, the capability registry and route map,
  the email-domain helper (ASCII only), CEO-only grant and revoke of roles
  (`/api/admin/staff-roles`, `lib/server/staff-roles-admin.ts`) and of limits
  (`/api/admin/staff-roles/limits`) with rollback restoring only a record the console wrote.
- Limits: `checkLimit` counts an amount against the per-action maximum and the role's daily money
  total, or a count against a daily limit, on the handle of the write it limits
  (`runCountedWrite`), or reserves first and gives back on failure for a write that cannot share a
  transaction (`runReservedWrite`: refunds, plan changes). Refusals are user-safe and name the CEO.
- Wired: every `/api/admin/**` route that maps to a capability and every `/api/operator` view and
  action, with a fresh step-up proof (`admin.*` actions) after the capability check and before the
  write, the audit record naming the actor role, target, before and after, and field filtering in
  the operator views. The per-account and per-tenant observability rows and the request explanation
  are the CEO's; the per-flag kill switch checks its typed phrase on the server. A proof is bound
  to its consequence: a flag override to the flag, the kind of subject and who it names; a credit
  grant to the account and the amount; the banked-reset actions each to their own action; an
  upgrade code to the code or to what it will allow. A change and its audit record commit in one
  transaction wherever the console owns the write (limits, roles, test accounts, usage resets and
  grants, the fleet reset, usage promotions); a write to a service outside it (a Stripe refund)
  has a required record of the request before it and the outcome after, and a flag, Free
  programme or upgrade-gate write, which its own service performs, fails the request when its
  record cannot be written but cannot be rolled back with it. The staff routes run their guard
  before the CSRF and rate-limit checks, so a caller who is not staff gets the same 404.
- Pages: `/admin/staff` (the CEO's roles, limits and test accounts) and `/admin/staff/<role>`;
  `/admin/refunds` stays open to Finance; the directory-sync and workspace-deletion pages gate
  themselves for the platform operator or an organisation admin now that the layout admits staff.
- Panels: confirmation naming the consequence on every mutation, one step-up sender
  (`staff-admin-request.ts`), the test-account registry, usage promotions and cost operations.
- Statistics: `GET /api/admin/overview` (`overview.view`, every role) returns aggregate
  statistics only, as counts, rates and provider names, never an account. What a role is sent is
  planned from its capabilities before anything is queried (`overview-stats-plan.ts`): who uses it
  (free and paid accounts, active accounts, retention by the plan an account holds now, on the
  same cohorts as the headline retention), what they use (distinct accounts and requests by plan,
  model, provider and surface from `provider_cost_events`, without infrastructure allocation
  rows), what it earns and costs (revenue and margin need `economics.read`, provider cost needs
  `economics.provider_cost`), and what is broken (tool failure rate, service and queue health,
  routing breakers, failed background jobs, unread feedback and unresolved tickets; security
  counts are the CEO's alone). A population of zero reads "Nothing to measure", a failed read
  "Could not be read", and naming a section the role holds nothing for answers 404.
- Role pages: `/admin/staff/<role>` is built from `staff-role-panels.ts`, which lists each
  panel's required capabilities and the routes it reads; a test checks that every role holds the
  capability each of its routes needs. The CEO console shows the overview beneath its key numbers.
  Support's ticket queue now runs on `tickets.manage` (`/api/support/staff/tickets`, audited with
  the actor's role); escalation and access recovery stay the CEO's. Finance reads the Free
  programme, the upgrade gate and usage promotions in a read-only form and manages upgrade codes.
  Operations sees failed and stuck background jobs as counts in the overview, not the dead-job
  list, which carries tenant content and stays the CEO's.

Not built or not verified:

- Two-factor sign-in and step-up were driven with a real authenticator app on the identity
  provider's development instance only (record step `STAFF-REAL-TOTP-STEP-UP-2026-12-08`), not in
  production.
- A per-account model allowlist on test accounts is not built: models follow the override plan, and
  no single server owner can narrow models per account yet. A runtime change of model generation
  inside a family is not built either (`runtime-routing.md`).
- Built since the first version of this list: route proposals and the route control
  (`apps/web/app/api/admin/routing/route.ts`), device and operating-system targeting, the
  configuration registry (`apps/web/lib/server/settings-registry.ts`) and the ads panel. The ads
  routes are the CEO's alone; `ads.manage` governs only the ads settings so far, and nothing checks
  `ads.view` yet.
- The test-account plan override (migration `0471`, applied): `PATCH /api/admin/test-accounts`,
  the CEO's alone (D-2026-12-08-13; Engineering registers, removes and reads test accounts but
  gets a 404 on this route), sets or clears one of the catalog's self-serve individual plans for
  the stored `test_account_override_days`, recording the expiry in the audit entry with the old
  one; setting the same plan again renews it. The panel shows when each override ends, and
  offers the plan control to the CEO only. `resolveEntitlementBundle` serves a registered
  account with no billing of its own as that plan while the override has an expiry that has not
  passed (the database clock), read on the service connection on every resolution, never over a
  paid row, a provider record, a seat or a purchase.
  No subscriptions row or credit ledger is written, so the monthly ledger cap and meter do not
  apply to it (the five-hour and weekly windows do), and billing pages that read the own row show
  Free. The plan switch itself was seen working locally (Free to Max and back); the expiry and the
  CEO-only rule are tested with a fake database only.
- Reserving a refund or a plan change commits before the write, so a crash between the two leaves
  the amount counted until the day rolls over; that errs toward refusing.
- The security page wording on admin roles is not written (legal-policy writer, after review).

## Control-plane permission matrix (deliverable C)

Status: Draft, requirements phase (2026-12-10). Nothing in this section is built unless the gaps
table says so. It answers section 10 of the founder's control-plane requirements and the
boundaries of section 14, on the core model in `control-plane.md`. Items marked **Proposed change
to D-xx** amend a binding decision and stand only once recorded in
`docs/decisions/2026-12-08-staff-console-roles.md`.

### Roles

The access model does not change: a verified primary email on a domain in
`AGI_STAFF_EMAIL_DOMAINS`, two-factor sign-in, an active role the CEO granted, default deny, and
404 for anything the person may not reach (D-02, D-03). The founder's ten roles map onto the five
built roles and the CEO as follows. Role ids stay stable where the duty is the same, so audit
history keeps one name per duty; only the label changes.

| Founder's role                | Today                                         | Change                      | Reason                                                                                                            |
| ----------------------------- | --------------------------------------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Super Admin                   | CEO (platform admin)                          | Keep, label only            | Same person and gate (D-01); the only holder of `staff.grant_roles`, plan overrides and final approvals           |
| Platform Administrator        | `operations`                                  | Rename the label            | Same duty: health, kill switches, platform levers, jobs and platform settings                                     |
| User Management Administrator | none (suspend and restore are the CEO's)      | Add `user_admin`            | Account status, sessions, groups and segments are a duty of their own and must sit apart from billing and support |
| Billing Administrator         | `finance`                                     | Rename the label            | Same duty: refunds, credits, upgrade codes, revenue                                                               |
| Tester Manager                | part of `engineering` (`test_account.manage`) | Split out `tester_manager`  | Managing testers needs no flag, routing or health power; it is the first scoped role                              |
| Feature Release Manager       | part of `engineering` (`flags.*`)             | Split out `release_manager` | Releases and experiments without model routing, test accounts or platform levers (levers stay with PA)            |
| Model Administrator           | part of `engineering` (`model_routing.*`)     | Split out `model_admin`     | Models and providers carry the highest cost and quality risk; a role of their own                                 |
| Support Administrator         | `support`                                     | Rename the label            | Same duty and limits                                                                                              |
| Analytics Viewer              | `analyst`                                     | Rename the label            | Same duty: aggregate statistics, no account rows                                                                  |
| Read-only Auditor             | none (`audit.read_full` is held by nobody)    | Add `auditor`               | Separation of duties needs someone who reads everything and changes nothing                                       |

`engineering` stays as a built-in bundle that inherits Tester Manager, Feature Release Manager,
Model Administrator and `health.read`, so today's holders lose nothing on the day the split ships.
The CEO may retire it once each holder has the narrower roles.

**Settled by D-2026-12-10-05** (replaces D-01's list): ten built-in roles in place of five, plus custom roles. **Proposed
change to the `staff_roles` schema:** today one role per account under a check constraint; the
matrix needs several role assignments per person, each with its own scope and expiry.

### Resources and actions

Actions: **V** view, **C** create, **M** modify, **G** grant, **Rv** revoke, **Rs** reset, **U**
upgrade, **X** export, **D** delete. Roles: **SA** Super Admin, **PA** Platform Administrator,
**UM** User Management, **BA** Billing, **TM** Tester Manager, **FR** Feature Release, **MA** Model
Administrator, **SU** Support, **AV** Analytics Viewer, **AU** Auditor. A blank cell is a 404.
SA holds every action; its column shows only what needs a typed phrase (†) or an approval (‡).
Superscripts point to the limits table.

| Resource                                                                            | SA                                                 | PA         | UM                               | BA                                                 | TM                                            | FR             | MA        | SU           | AV   | AU  |
| ----------------------------------------------------------------------------------- | -------------------------------------------------- | ---------- | -------------------------------- | -------------------------------------------------- | --------------------------------------------- | -------------- | --------- | ------------ | ---- | --- |
| Accounts (metadata, no chat)                                                        | all; D‡; restrict²³                                | V¹         | V M X² D‡; restrict²³            | V¹                                                 | V³                                            |                |           | V            |      | V   |
| Groups and segments                                                                 | all                                                | V          | V C M G¹⁹ Rv D; dynamic groups²⁰ | V                                                  | V C G¹⁹ Rv³ (static tester groups)            | V C (segments) | V         | V            | V¹   | V   |
| Plans and entitlements                                                              | all; plan values†; complimentary plans; restrict²³ |            | V; restrict²³                    | V U⁴ (codes; complimentary plans by proposal) G Rv | V G²¹ Rv³ ⁵; complimentary plans by proposal⁴ | V              | V         | V            | V¹   | V   |
| Credits                                                                             | all                                                |            | V                                | V G⁶ Rv X                                          |                                               |                |           | V G⁶         | V¹   | V   |
| Resets and banked resets                                                            | all; Rs all†                                       |            | V                                | V G⁷                                               | Rs³ ⁷                                         |                |           | V Rs⁷ G⁷     | V¹   | V   |
| Testers                                                                             | all; plan override                                 |            | V                                |                                                    | V C M G Rv D³                                 | V              | V         |              | V¹   | V   |
| Flags and experiments                                                               | all                                                | V M⁸       |                                  |                                                    | G Rv³                                         | V C M D⁸ ²²    | V         |              | V    | V   |
| Models and providers                                                                | all; global‡                                       | V M⁸       |                                  | V (cost)                                           |                                               |                | V C M⁹    |              | V¹   | V   |
| Analytics (per view, see Whole-product analytics)                                   | all                                                | V          | V¹                               | V X                                                | V¹                                            | V¹             | V¹        | V            | V X¹ | V X |
| Billing and refunds                                                                 | all                                                |            |                                  | V M¹⁰ X                                            |                                               |                |           | V (status)   | V¹   | V   |
| Ads (inside Billing and revenue)                                                    | all                                                |            |                                  |                                                    |                                               |                |           |              | V    | V   |
| Automations and jobs                                                                | all                                                | V C M D    | V C¹¹                            | V C¹¹                                              | V C¹¹ ³                                       |                |           |              |      | V   |
| Approvals (requests)                                                                | all; decide‡; rules M                              | V C (own)  | V C (own)                        | V C (own); decide¹⁴                                | V C (own)                                     | V C (own)      | V C (own) | V C (own)    |      | V   |
| Support (live chat, tickets)                                                        | all                                                |            |                                  |                                                    |                                               |                |           | V C M¹⁵      |      | V¹⁵ |
| Feedback                                                                            | all                                                |            |                                  |                                                    |                                               |                |           | V M¹⁵        |      | V¹⁵ |
| Operations (health, dashboards, releases, regions, announcements)                   | all; region move‡                                  | V C M¹⁶    |                                  |                                                    |                                               |                |           |              |      | V   |
| Safety and privacy (reports, notices, takedowns, privacy requests, plugins)         | all¹⁷                                              | V (events) | V (events)                       |                                                    |                                               |                |           |              |      | V¹⁵ |
| Audit                                                                               | V X                                                | own        | own                              | own                                                | own                                           | own            | own       | own          |      | V X |
| Security and sessions (sessions, staff sign-ins, account security policy, API keys) | all                                                | V (events) | V M¹² Rv¹⁸                       |                                                    |                                               |                |           | V (sessions) |      | V   |
| Settings and platform levers                                                        | all                                                | V M⁸ ¹³    |                                  | V¹³                                                |                                               | V¹³            | V¹³       |              |      | V   |
| Staff and roles                                                                     | all                                                | own        | own                              | own                                                | own                                           | own            | own       | own          | own  | V   |

Limits and notes (every number is a column of `staff_limits` the CEO changes, audited, as today):

| #   | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Aggregate or metadata only: counts, plan, status, usage totals; no account list with email                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 2   | Export of account rows with email: step-up, at most 10,000 rows per file and 5 files a day, the filter and row count in the audit record                                                                                                                                                                                                                                                                                                                                                                                     |
| 3   | Scoped: only accounts in tester groups this person manages (see scopes)                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 4   | Upgrade codes: 20 a day (today). Complimentary plans (D-2026-12-10-02): only SA sets one directly, on any account, with an expiry; BA and TM (TM within its scope) may propose one, which takes effect only when SA approves it. Test-account plan overrides stay SA's (D-13)                                                                                                                                                                                                                                                |
| 5   | Features that declare "any plan" or "experimental", and above-plan grants under note 21; never a plan (D-13)                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 6   | Credits: SU $50 an action, $100 a day; BA $500 an action, $1,000 a day (D-04); above that an approval                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 7   | Resets: SU and TM 20 single-account resets a day each; banked resets at most 3 per account per action and 50 a day. A reset restores a window; it never raises a limit, an allowance, a plan value or a reset policy, which SU cannot change                                                                                                                                                                                                                                                                                 |
| 8   | Only flags and levers no other control owns (today's rule); PA keeps kill switches and levers, FR keeps release flags and experiments                                                                                                                                                                                                                                                                                                                                                                                        |
| 9   | MA proposes, stages to the staff cohort, test groups and up to 10 percent; everyone (100 percent), a family slot promotion or a model removal is an approval. MA may stop one model or one route for everyone (a stopping action, never gated, step-up and audited); a whole-provider stop stays with PA and SA; resuming for everyone follows this note                                                                                                                                                                     |
| 10  | Refunds: $100 an action (D-04); above that an approval                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 11  | An automation may run only actions its creator holds, checked at every run against the creator's current roles; a run whose effect passes an approval threshold needs the approval once, at creation. Runs are jobs with one idempotency key per account effect (D-2026-12-10-06)                                                                                                                                                                                                                                            |
| 12  | Suspend and restore one account; a ban (it reaches the identity provider) is an approval                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 13  | Each setting names the capability that changes it (D-15); a role reads only settings its capabilities name                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 14  | BA decides Support's credit requests up to $500; every other request goes to SA. Every role raises requests only for actions it holds, and sees its own                                                                                                                                                                                                                                                                                                                                                                      |
| 15  | SU reads and answers tickets and live chat and triages feedback, as today (D-08 allows the roles that answer them). AU sees queue metadata only (state, assignee, times, decision), never message text, screenshots or a privacy subject's data                                                                                                                                                                                                                                                                              |
| 16  | PA reads health and dashboards, records releases and sends announcements (step-up `admin.platform_lever`); a data-region move is an approval                                                                                                                                                                                                                                                                                                                                                                                 |
| 17  | Content reports, copyright notices, takedowns, privacy requests and plugin moderation stay SA's (CEO only today); each mutation gets the step-up named in the gaps table                                                                                                                                                                                                                                                                                                                                                     |
| 18  | Revoke one account's sessions and user API keys; the account security policy is a setting SA changes; staff sign-ins are SA's and AU's                                                                                                                                                                                                                                                                                                                                                                                       |
| 19  | Adding a member to a group is checked as if each of the group's grants were given to that account (cross-cutting rule 1, D-2026-12-10-04): the person must hold every capability those grants need (adding to a group that carries credits needs `credits.grant`), and the grants' value counts toward the person's limits and the approval thresholds. Automations and dynamic syncs run the same check as their creator                                                                                                    |
| 20  | Dynamic groups (membership from a segment rule) are created and edited by UM and SA only, because a rule can reach any account; the sync runs as an automation under its creator. A dynamic group carries no complimentary plan or credits unless SA approved a ceiling on its member count. TM manages static tester groups only                                                                                                                                                                                            |
| 21  | Above-plan grants (a model the plan lacks, a higher limit; cross-cutting rule 2, D-2026-12-10-03): TM to accounts and static groups in its scope, with an expiry of at most 30 days, charged against the founder's cost ceiling; anywhere else, or more than 25 accounts, an SA approval. MA, which sets catalog and routes, and BA, which handles money, do not grant them, so the person who configures a model or a price is not the one who gives it away. Giving a whole plan more than its default stays the founder's |
| 22  | Feature lifecycle, below                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 23  | Restrict and unrestrict (`accounts.restrict`, cross-cutting rule 12): create, replace or lift a restriction, which is a set of account-level denials at layer 7 with a reason and an optional expiry. SA and UM only, with step-up `admin.account_status` bound to the account and the denials. A grant written by anyone else, a TM account or group grant included, never supersedes a deny whose source is a restriction                                                                                                  |

**Proposed change to D-04:** "anything larger needs the CEO" becomes "anything larger is an
approval request", so the CEO approves rather than re-enters the action.

### Console sections against this matrix

Checked against section 2.3 of `control-plane-ui.md` (2026-12-10). Where they differ, this matrix
wins and the UI document is corrected.

| UI section            | Matrix row                             | Who sees it, per this matrix                                                                   | Mismatch with the UI document                                                                                                               |
| --------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Home, Analytics       | Analytics                              | every role, to its Analytics cell                                                              | none                                                                                                                                        |
| Approvals             | Approvals                              | SA, AU; every other role except AV its own requests; BA also Support's credit requests         | UI has it as proposed; AV is absent                                                                                                         |
| Accounts              | Accounts                               | SA, UM, SU, AU; PA, BA note 1; TM note 3                                                       | none                                                                                                                                        |
| Groups and segments   | Groups and segments                    | all ten; AV note 1; TM note 3                                                                  | none                                                                                                                                        |
| Testers               | Testers                                | SA, UM, TM, FR, MA, AU; AV note 1                                                              | none                                                                                                                                        |
| Support               | Support                                | SA, SU; AU metadata (note 15)                                                                  | none                                                                                                                                        |
| Feedback              | Feedback                               | SA, SU; AU metadata (note 15)                                                                  | none                                                                                                                                        |
| Plans, Entitlements   | Plans and entitlements                 | SA, UM, BA, TM, FR, MA, SU, AU; AV note 1                                                      | the Access codes and waitlist tab: waitlist rows (email addresses) are SA's alone, access codes SA and BA; the others must not see that tab |
| Models and providers  | Models and providers                   | SA, PA, MA, AU; BA cost; AV note 1                                                             | none (MA's single-model stop, note 9, puts the Kill switches tab in MA's view)                                                              |
| Flags and experiments | Flags and experiments                  | SA, PA, TM, FR, MA, AV, AU                                                                     | none                                                                                                                                        |
| Credits and wallets   | Credits                                | SA, UM, BA, SU, AU; AV note 1                                                                  | none                                                                                                                                        |
| Resets and allowances | Resets and banked resets               | SA, UM, BA, TM, SU, AU; AV note 1                                                              | none                                                                                                                                        |
| Billing and revenue   | Billing and refunds; Ads               | SA, BA, AU; SU status; AV note 1; Ads tab SA, AV, AU (D-12)                                    | UI has Ads as proposed; BA does not see the Ads tab                                                                                         |
| Automations and jobs  | Automations and jobs                   | SA, PA, UM, BA, TM, AU                                                                         | none                                                                                                                                        |
| Operations            | Operations                             | SA, PA, AU                                                                                     | none                                                                                                                                        |
| Safety and privacy    | Safety and privacy                     | SA; AU metadata; PA and UM the Security events tab                                             | none                                                                                                                                        |
| Audit log             | Audit                                  | SA, AU; others their own records                                                               | AV has no own records, so the section is absent for AV                                                                                      |
| Security and access   | Security and sessions; Staff and roles | SA, AU; UM sessions, API keys, events; SU sessions; PA events; everyone their own staff record | Staff sign-ins and Approval rules tabs are SA and AU only (SA edits Approval rules)                                                         |
| Platform settings     | Settings and platform levers           | SA, PA, BA, FR, MA, AU, each to the settings it names; Platform levers tab SA, PA, AU          | the Platform levers tab is not for BA, FR or MA                                                                                             |

### Kill switches and feature lifecycle

| Kill switch                                         | Stop                                  | Resume                         |
| --------------------------------------------------- | ------------------------------------- | ------------------------------ |
| Capability, whole provider, global emergency switch | SA, PA                                | SA, PA (class 3, typed phrase) |
| One model or one route                              | SA, PA, MA (granted, note 9; audited) | SA, PA; MA as note 9           |
| One release flag                                    | SA, PA, FR (its own flags)            | SA, FR                         |
| Maintenance or read-only mode                       | SA, PA                                | SA, PA                         |

| Lifecycle step                           | Who                    | Gate                                                                  |
| ---------------------------------------- | ---------------------- | --------------------------------------------------------------------- |
| Draft to internal (staff cohort)         | FR                     | class 1                                                               |
| Internal to testers (named groups)       | FR; TM adds its groups | class 1; group membership under note 19                               |
| Testers to beta (percentage, at most 50) | FR                     | class 3, preview of reach                                             |
| Beta to GA (everyone it targets)         | FR                     | class 3, typed phrase; SA approval only when the approvals table says |
| GA to deprecated (no new users, banner)  | FR                     | class 3                                                               |
| Deprecated to removed or flag deleted    | FR requests            | SA approval (deletion)                                                |

### Whole-product controls

Each control goes through the existing seams (resolver, flags, settings registry, kill switches),
is audited, can be undone, and is enforced on the server for all six apps.

| Control                                                                | SA                        | PA              | UM  | BA              | TM  | FR                     | MA               | SU  | AV      | AU  |
| ---------------------------------------------------------------------- | ------------------------- | --------------- | --- | --------------- | --- | ---------------------- | ---------------- | --- | ------- | --- |
| Maintenance or read-only mode per app or region                        | all                       | V M             |     |                 |     | V                      |                  | V   |         | V   |
| Minimum app version, update prompt                                     | all                       | V M             |     |                 |     | V M                    |                  | V   | V¹      | V   |
| Minimum app version, forced update                                     | all‡                      | request         |     |                 |     | request                |                  |     |         | V   |
| Announcements and banners (targeted)                                   | all                       | V C M D         |     |                 |     | V C M D (feature news) |                  | V   |         | V   |
| Announcement or banner to everyone                                     | all                       | C, typed phrase |     |                 |     | C, typed phrase        |                  |     |         | V   |
| Catalog: model visibility                                              | all                       | V               |     |                 |     |                        | V M              |     | V¹      | V   |
| Catalog: default model for a plan or everyone                          | all‡                      |                 |     |                 |     |                        | request          |     |         | V   |
| Catalog: tools, connectors, skills, plugins (enable, disable, feature) | all                       | V, disable      |     |                 |     | V M                    |                  |     | V¹      | V   |
| Plugin moderation                                                      | all                       |                 |     |                 |     | V (view only)          |                  |     |         | V   |
| Rate limits (settings registry)                                        | all; raise‡               | V, lower        |     |                 |     |                        | V                |     |         | V   |
| Region and data-residency switches                                     | all‡ (sole approver hold) | V               |     |                 |     |                        |                  |     |         | V   |
| Provider credential health (status, never secrets)                     | V                         | V               |     |                 |     |                        | V                |     |         | V   |
| Metric alert rules, shared (Home, digest)                              | all                       | V C M D         |     | V C M D (money) |     |                        | V C M D (models) |     | V C M D | V   |
| Metric alert rules, personal                                           | all                       | C               | C   | C               | C   | C                      | C                | C   | C       | C   |

An alert rule may name only metrics its creator may view, and its notification shows only what the
recipient may view.

### Whole-product analytics views

V is view and X export; aggregate only unless noted. Every number comes from our own database, usage from `product_analytics_events`, cost from the cost events; PostHog is never the source (D-2026-12-10-08). Personal-data exports follow note 2.

| View                                                                                                       | SA  | PA           | UM           | BA                | TM  | FR  | MA  | SU  | AV         | AU  |
| ---------------------------------------------------------------------------------------------------------- | --- | ------------ | ------------ | ----------------- | --- | --- | --- | --- | ---------- | --- |
| Business (accounts, paying, revenue, cost, margin, conversion, churn, accounts costing more than they pay) | V X |              | V (counts)   | V X               |     |     |     |     | V X        | V   |
| Product usage by feature (adoption, funnel, retention, splits)                                             | V X | V            | V            |                   | V³  | V X | V   |     | V X        | V   |
| Apps (active, versions, outdated share, crash-free, errors)                                                | V X | V X          |              |                   |     | V X |     | V   | V X        | V   |
| Models and quality (errors, latency, fallbacks, refusals, ratings, Auto decisions)                         | V X | V            |              | V (cost per turn) |     |     | V X |     | V X        | V   |
| Reliability (route errors, SLOs, incidents, jobs, queues)                                                  | V X | V X          |              |                   |     | V   | V   |     | V          | V   |
| Cost: inference                                                                                            | V X |              |              | V X               |     |     | V X |     | V X        | V   |
| Cost: infrastructure (vendor billing import)                                                               | V X | V            |              | V X               |     |     |     |     | V X        | V   |
| Support and trust (tickets, response times, satisfaction, abuse, privacy, security events)                 | V X | V (security) | V (security) |                   |     |     |     | V   | V (counts) | V   |
| Growth (sources, campaigns, store installs, referrals)                                                     | V X |              |              | V                 |     | V   |     |     | V X        | V   |
| Testers and experiments                                                                                    | V X |              |              |                   | V³  | V X | V   |     | V X        | V   |

### Custom roles, inheritance, explicit deny and scopes

| Element                    | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Capability catalog         | Custom roles are built only from capabilities in `staff-capabilities.ts`; a new action means a new capability and its route mapping, as today                                                                                                                                                                                                                                                                                                                                                                               |
| Custom role                | Created, changed and retired by SA only, with step-up `admin.staff_access_change`. It cannot include `staff.grant_roles`, `approvals.decide_final`, `audit.delete` (which no one holds) or any capability marked `super_admin_only`                                                                                                                                                                                                                                                                                         |
| Inheritance                | A role may extend built-in or custom roles, at most two levels deep; a cycle is refused at save. Effective permissions = union of granted capabilities minus every deny. A parent change takes effect on the next request, since roles are read per request                                                                                                                                                                                                                                                                 |
| Group-based administration | A staff group (for example "EU support") holds role assignments; a member inherits them while in the group. A person's own assignments and their groups' are combined the same way                                                                                                                                                                                                                                                                                                                                          |
| Explicit deny              | A deny entry (capability, optionally a resource or scope) on a role, assignment or staff group. In staff permissions a deny beats every grant from any source, at any level. This is not the entitlement rule for customers, where a deny wins only at equal specificity and an account grant beats a group denial (`control-plane.md`, layers); the two are separate evaluators                                                                                                                                            |
| System denies              | Not editable and listed in the console as inherited: a billing, money or security action on one's own account or on an account holding a staff role (credits, refunds, plans, resets, banked resets, status, sessions, roles); approving one's own request; editing one's own roles; reading conversation text. Staff may be members of internal tester groups and receive their feature and model grants, added by someone else; value grants (credits, banked resets, complimentary plans) to staff accounts stay refused |
| Visibility                 | The staff page shows each permission as granted directly, inherited (from which role or group) or denied, as section 17 of the requirements asks                                                                                                                                                                                                                                                                                                                                                                            |
| Expiry                     | Every assignment may carry an expiry; a role granted for a project ends without anyone acting                                                                                                                                                                                                                                                                                                                                                                                                                               |

Scopes restrict a role assignment to targets:

| Scope kind                                 | Example                                       | Resolved from                                     |
| ------------------------------------------ | --------------------------------------------- | ------------------------------------------------- |
| All (default for built-in roles except TM) | Support across all accounts                   | none                                              |
| Groups                                     | TM over tester groups it manages              | `group_managers` rows naming the person           |
| Segment                                    | Support over accounts on Team plans in the EU | saved segment, evaluated at the time of the write |
| Plan                                       | BA over self-serve plans only                 | the effective plan from the resolver              |
| Resource set                               | FR over flags tagged `web-release`            | tag on the flag definition                        |

Server enforcement: `requireStaffCapability(request, capability, target)` gains a target. It
resolves the target's group membership, segment match or plan inside the same transaction as the
write, on the service connection, and refuses with 404 when the target is outside every scope
that grants the capability. Lists are filtered in SQL by the scope, never in the client. A bulk
operation checks every account in its frozen list at preview; one account out of scope refuses the
whole operation and names the count, so a partial bulk never runs silently. The audit record holds
the scope that admitted the action.

### Approvals

One generic `admin_approval_requests` record (proposed; today only routing proposals and the
support-access grant have one): requester, action, a canonical payload and its hash, threshold met,
eligible approvers, state, expiry, decider, decision time. The approver's step-up proof is bound to
the request id and payload hash, so an approval cannot be reused for a changed request. Execution
runs once, idempotently, as the requester's action under the approver's decision, and both appear in
the audit record.

| Action                                                                                                                 | Needs a second approver when                                                                                                                              | Who may approve                                                                                   | Expires after                                                     |
| ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Credit grant                                                                                                           | above the requester's per-action or daily limit; any bulk grant totalling more than $1,000                                                                | BA for SU requests up to $500; SA above $500                                                      | 72 hours                                                          |
| Refund                                                                                                                 | above $100                                                                                                                                                | SA                                                                                                | 72 hours                                                          |
| Complimentary plan (D-2026-12-10-02)                                                                                   | always, when BA or TM proposes it; SA setting one acts alone                                                                                              | SA                                                                                                | 72 hours                                                          |
| Bulk upgrade                                                                                                           | more than 1 account                                                                                                                                       | SA                                                                                                | 72 hours                                                          |
| Group membership (rule 1)                                                                                              | the members added carry grants whose total crosses any threshold in this table (credits, complimentary plans, above-plan grants to more than 25 accounts) | the approver of that threshold                                                                    | 72 hours                                                          |
| Above-plan grant                                                                                                       | outside TM's scope, more than 25 accounts, or longer than 30 days                                                                                         | SA                                                                                                | 72 hours                                                          |
| Feature to GA                                                                                                          | the release also changes an entitlement (a paid feature reaching a lower plan) or carries a cost the ceiling does not cover; a plain GA needs none        | SA                                                                                                | 72 hours                                                          |
| Catalog default model for a plan or everyone; forced app update; raising a rate limit above its default; region switch | always                                                                                                                                                    | SA                                                                                                | 24 hours                                                          |
| Bulk reset or banked-reset grant                                                                                       | more than 100 accounts                                                                                                                                    | SA, or BA for banked resets                                                                       | 24 hours                                                          |
| Global model change                                                                                                    | route to 100 percent, family slot promotion (D-06), model removal for a plan or everyone                                                                  | SA                                                                                                | 24 hours                                                          |
| Plan values (layer 5)                                                                                                  | any change                                                                                                                                                | SA only (they are SA's to make)                                                                   | n/a                                                               |
| Deletion                                                                                                               | account erasure requested by staff, group deletion with live grants, flag deletion (not archive), automation deletion with scheduled runs                 | SA; erasure that a data-rights request requires is a duty, so it needs confirmation, not approval | 72 hours; erasure is never left to expire past its legal deadline |
| Ban                                                                                                                    | always                                                                                                                                                    | SA                                                                                                | 24 hours                                                          |
| Role grant or custom role                                                                                              | always (SA acts alone, see below)                                                                                                                         | SA                                                                                                | n/a                                                               |

Rules:

- An expired request is closed with no effect and must be raised again; a request whose target
  changed since it was raised (plan, balance, route state) is refused at execution and must be
  raised again.
- The requester may withdraw until decided. The approver may approve, reject with a reason, or
  narrow the amount; narrowing creates a new payload the requester confirms.
- **No approver but the CEO, or the CEO as requester.** The CEO acts alone, as today, under the
  break-glass pattern: step-up, the typed phrase that names the consequence, a reason, and a record
  marked `sole_approver`. For bulk upgrades, bulk credits above $1,000 and global model changes the
  action is scheduled with a 10-minute hold the CEO can cancel, so a mistaken bulk action can be
  stopped. A weekly digest lists every `sole_approver` action.
- **Stopping actions** (a kill switch, a model stop, maintenance mode, a takedown, a suspension)
  never wait for an approval: they run on step-up and are reviewed after the fact in the same
  digest. Starting again follows the normal rules. These are distinct from an emergency policy
  (cross-cutting rule 8, D-2026-12-10-07), which only SA holds, only for resets, and which still needs step-up, a
  typed phrase and an audit record. Nothing that gives value away is ever either.
- Existing patterns kept: routing proposals (Engineering, now MA, proposes; SA decides) and the
  support-access grant (a second operator approves; self-approval refused) become two kinds of the
  generic request.

### Step-up and confirmation per action class

| Class                               | Examples                                                                   | Confirmation                                                     | Step-up                                                                   |
| ----------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------- |
| 0 Read                              | views, aggregate analytics                                                 | none                                                             | none beyond the staff gate                                                |
| 1 Reversible, one target            | group membership, flag override for one account, feature grant with expiry | `useConfirmAction` naming the account and effect                 | fresh proof within 300 seconds, bound to action and target                |
| 2 Money or not undoable, one target | credit grant, refund, reset, suspend, session revoke                       | confirmation naming amount, account and that it cannot be undone | proof bound to action, target and amount; never reused for another target |
| 3 Bulk or global                    | bulk grant or upgrade, flag to everyone, route stage, lever, setting       | preview of affected accounts, dry run, typed phrase              | proof bound to the frozen list hash or the global key and value           |
| 4 Needs approval                    | rows of the approvals table                                                | requester confirms; approver sees the payload and the diff       | requester and approver each prove separately                              |
| 5 Access and audit                  | role grants, custom roles, scopes, exports with personal data              | typed phrase for grants that add approve or export power         | `admin.staff_access_change`, or a new `admin.data_export`                 |

### Separation of duties

| Rule                                                              | How it is enforced on the server                                                                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Nobody approves their own request                                 | The approval route refuses when decider equals requester or acts for the requester's account; the support-access self-approval refusal is the pattern. A system deny, not configurable                                                                                                                                                                                                     |
| Support cannot change billing                                     | SU holds no `billing.*`, `plans.manage` or `upgrade_codes.*` capability; a custom role extending SU with a deny on billing cannot be overridden by a grant, and SA's custom-role builder refuses to combine `tickets.manage` with `billing.refund` without a recorded reason. Goodwill credits up to $50 stay with SU (D-04): a credit is a balance, not a subscription, payment or refund |
| Billing cannot change roles                                       | `staff.grant_roles` is SA's alone and `super_admin_only`, so no custom role can carry it; BA cannot change its own limits (`admin.limits_change` is SA's)                                                                                                                                                                                                                                  |
| Auditors are read-only                                            | AU holds only `*.read` capabilities, `audit.read_full` and `audit.export`; the route map refuses any non-GET from AU, and a test enumerates AU against every mutating route                                                                                                                                                                                                                |
| Staff never see chat content                                      | No capability returns conversation text (D-08); the field filter strips it; workspace content only under the approved support-access grant, every read written to that workspace's audit                                                                                                                                                                                                   |
| Nobody acts on their own or a staff account's billing or security | Existing rule for grants, resets, refunds and test accounts, extended to every billing, money and security action; internal tester-group membership is allowed (system denies)                                                                                                                                                                                                             |
| Feedback text has few readers                                     | Only SA and SU read feedback and ticket text (cross-cutting rule 7, D-2026-12-10-07; note 15). TM, FR, MA and AV see counts and links on cohort, flag and model pages; AU sees metadata                                                                                                                                                                                                    |

### Gaps against today

| Gap                 | Today                                                                                                                  | Target                                                                                                                                |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Takedown            | `app/api/admin/takedown/route.ts` checks `requirePlatformAdmin` only, no step-up                                       | New step-up `admin.content_takedown` bound to the share or content id; emergency class, no approval                                   |
| Erasure             | `app/api/admin/privacy/erasures/route.ts` checks `requirePlatformAdmin` only                                           | New step-up `admin.privacy_erasure` bound to the subject; typed phrase naming what is lost; approval only for staff-initiated erasure |
| Ads                 | the panel is on main and the CEO's alone; no step-up; `ads.manage` reserved (D-12)                                     | Step-up `admin.ads_change`, class 3 for caps                                                                                          |
| Waitlist            | no step-up; lists email addresses                                                                                      | Read stays SA; export and invite under `admin.data_export`, export limits of note 2                                                   |
| Content reports     | no step-up on decisions                                                                                                | Step-up `admin.content_decision` bound to the report and outcome                                                                      |
| Plugins             | no step-up (inventory)                                                                                                 | Same treatment once its owner names the action                                                                                        |
| Roles               | closed list of five, one role per account                                                                              | Ten built-in roles, several assignments with scope and expiry, custom roles, deny                                                     |
| Approvals           | only routing proposals and support access                                                                              | Generic approval request, as above                                                                                                    |
| Audit read          | `audit.read_full` held by nobody; no search or export; owner connection can mutate rows (STAFF-AUDIT-OWNER-MUTABLE-01) | AU and SA read and export; structured actor, role, scope, target, approval id; immutability is deliverable G's                        |
| Sessions            | no console tool                                                                                                        | UM views and revokes one account's sessions (`account_sessions`, `revoked_jwts`)                                                      |
| Suspend and restore | SA only                                                                                                                | UM, with `admin.account_status`; ban an approval (**Proposed change**: delegates a CEO power)                                         |
| Model apply         | SA only (D-09)                                                                                                         | MA stages up to 10 percent; everyone is an approval (**Proposed change to D-09**)                                                     |

### Decisions for the founder

1. Whether to name a second Super Admin or a backup approver, or accept the CEO acting alone with
   the 10-minute hold and weekly digest.
2. The thresholds above (credits $1,000 bulk, refunds $100, banked resets 100 accounts, model stage 10 percent); they are defaults he may change.
3. Whether the Model Administrator may stage routes without him (Proposed change to D-09) and whether
   User Management may suspend and restore.
4. The cost ceiling for above-plan grants (cross-cutting rule 2), which note 21 charges against.
