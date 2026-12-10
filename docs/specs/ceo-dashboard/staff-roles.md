# Staff roles and dashboards

Status: Built and tested; seen working locally on a compiled build with the limits listed under Status; not deployed
Owner: Web platform (admin) with security review
Last updated: 2026-12-08

Extends `README.md` (the founder console). Decisions: `docs/decisions/2026-12-08-staff-console-roles.md`.

## Access model

- **One guard.** `requireStaffCapability(request, capability)` in `apps/web/lib/auth-guards.ts`
  (implementation in `apps/web/lib/server/staff-access.ts`). A platform admin passes every
  capability. Anyone else needs an identity record read for the session's own subject (never for a
  stored account id) with two-factor sign-in on and `primaryEmailVerification === 'verified'`, an
  ASCII domain in `AGI_STAFF_EMAIL_DOMAINS`, an active `staff_roles` row, and an active account.
  Every failure is a 404. Roles are read on each request, and a failure fails closed. Only the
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

Migration `0470` (take the next free number at merge): `staff_roles` (user id, role, granted by,
granted at, revoked at), `test_accounts` (user id, plan and model override, created by, reason),
`routing_proposals` (family slot, proposed model, proposer, state, decider, evidence), and the
counters the per-day limits need. All writes also go to `security_audit_logs`. New user-keyed
tables are registered with the deletion manifest, the retention matrix and the RLS guard.

## Controls added to close the inventory gaps

Per-plan usage, usage by model, provider and surface, a free-versus-paid split and a credit ledger
in the overview; a UI for usage promotions and cost operations; the test-account registry with
plan and model overrides through the entitlement owner; routing proposals and the CEO's decision;
step-up on every consequential admin mutation (`admin.*` actions in `step-up/actions.ts`,
`withStepUp` through `staff-admin-request.ts`); a confirmation that names the consequence on every mutation
that lacked one.

## Runtime routing, targeting and the configuration registry (decisions 09 to 12)

Added 2026-12-08 after the founder widened the console to "overall controlling system". Design
work for the routing override (registry seam, resolver agreement between TypeScript and Rust,
rollout stages, health gates, rollback) is a separate wave led by the model-registry owner and
recorded here when settled. Targeting dimensions: country, region, surface, device class, operating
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
  ingesting request: `client_device_class` and `client_os` (migration `0473`, unapplied, closed
  lists, null when not established). The same consent as the rest of the row; erased with the
  account and purged by the existing retention rollup. The published privacy page says analytics
  events carry "fixed labels such as your plan or the model provider" and does not mention device
  or operating system, so its wording, and possibly the analytics notice revision, must be updated
  before the columns are written in production; this spec does not change legal text.

### The configuration registry (decision 15)

- **Definitions.** `apps/web/features/admin/lib/settings-definitions.ts`: each setting has a key
  (the deployment variable's name when there is one, the column name for a staff limit), a label,
  a description, an area, a type, a unit, bounds, a default, `manageCapability`, `viewCapability`,
  `stepUp`, an `auditLabel`, a store and what reads it (`consumer`, null while nothing does).
  `validateSettingValue` is the one check, run on every write and every read; nothing is rounded,
  clamped or coerced. A test keeps the keys inside the audit scrubber's limits and the defaults
  inside their own bounds.
- **Store.** Staff limits stay in `staff_limits`; every other setting is a row in
  `platform_settings` (migration 0472, unapplied; no row means no override). Resolution order:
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
statically checked (typecheck, lint, the repository guards). Not deployed, and no migration of
this work is applied to any shared or production database.

Seen on 2026-12-08 on a compiled web build (`next start`, localhost) at commit `eaa3df2b48`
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
in place, unapplied, so a database that took the earlier text needs the two columns added), the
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
their copy now says what happens. How a suspended person sees that notice on the web is
WEB-SUSPENDED-ACCOUNT-HOME-01. The same pass switched a model off and
on and saw a turn pinned to it refused, then served, and the model leave and return to the picker. What it left
open is in `audit/registers/known-flaws.md` (STAFF-CONSOLE-NOTICE-COVERS-01, STAFF-CONSOLE-RAW-IDS-01,
STAFF-CONSOLE-MONEY-MISMATCH-01).

Built:

- Migration `0470_staff_roles.sql` (unapplied, edited in place):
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

- No real two-factor identity record has been read and no real TOTP step-up driven: the identity
  port's `twoFactorEnabled` is read as the multi-factor gate reads it, and the run simulated it.
- Routing proposals and the CEO's decision, a per-account model allowlist on test accounts (models
  follow the override plan; no single server owner can narrow models per account yet), the ads
  panel (`ads.view`, `ads.manage` are reserved), and the runtime routing, targeting and
  configuration registry.
- The test-account plan override (migration `0471`, unapplied): `PATCH /api/admin/test-accounts`,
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
