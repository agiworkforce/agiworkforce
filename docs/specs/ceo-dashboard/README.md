# Founder console

Status: Plan approved 2026-11-30; phase 1 implemented on main and deployed, phase 2 partly built (see Status); phase 3 planned
Owner: Web platform (admin) with security review
Last updated: 2026-12-26

Checked 2026-12-26 against main: phase 1 is on main (migration
`apps/web/db/neon/0457_feedback_triage.sql` and the staff console merge, PR 682, 2026-12-11) and
production serves a later merge, so the split into spec, plan and tasks that this plan waits for is
due. No recorded run used the console in production. Phase 2 items listed under "Not built in
phase 2" are still open and have no `known-flaws.md` row. What every control does today is in
`docs/architecture/administration.md`; this file is the plan.

The other files here: `staff-roles.md` is built up to its permission matrix; `runtime-routing.md` is
built for the route override; `control-plane.md` and its three companions, `entitlements-architecture.md`,
`wallet-and-resets.md` and `testers-and-experiments.md` are plans of the product-wide control plane,
written 2026-12-10, and nothing in them is built except what they mark as existing.

The founder runs AGI Workforce alone and asked for one place that shows how the business is doing
and lets him operate every lever: "i need ceo dashboard where i can actually control things", then
"it should not be read only", then that he should see what users send in feedback, answer the Help
and Support chat and tickets, and give banked resets, resets and more from the same place. This
README is the plan: spec, phases, acceptance checks and status, until phase 1 merges.

## Decisions

- **One console, at `/admin`.** `OperatorDashboardPage` (today `/operator`) becomes the founder
  console and `/admin` renders it. `/operator` redirects to `/admin`, and its old tab hashes
  (`#jobs`, `#quota`, `#content` and the rest) land on the section that now holds them. The old
  "Admin readiness" page retires: its two live panels (security operations with account
  controls, the content report queue) move into Safety and trust; its static policy tiles were
  not controls. Rejected: a third dashboard beside the two that exist.
- **Reuse every panel and route that exists; build only what is missing.** Nothing below is
  rebuilt when a working panel or route already does the job.
- **Runtime levers live in the feature flag store.** The store already holds env-plus-runtime
  levers (`billing.upgrades_open` under `AGI_BILLING_WAITLIST_OPEN`, `billing.usage_promotions`,
  store test purchases), is versioned and audited. A lever that was env-only becomes a
  `platform.*` flag definition read through one precedence helper
  (`apps/web/lib/feature-flags/platform-levers.ts`). Rejected: a second settings table, which
  would be a second owner of "is this switched on" (AGENTS.md section 3).
- **One precedence rule for every env lever.** An env value that says off is the break-glass and
  pins the lever off; otherwise the runtime value decides; with no runtime value the env value is
  the bootstrap default; with neither, the lever's own default. When the store cannot be read,
  each lever takes its declared safe side (the purge stays off; checkout keeps its env value). The
  console shows when env pins a lever and the exact step to release it.

## Required properties of every control

- Platform-admin only on page and API (`isPlatformAdmin`, `requirePlatformAdmin`), or a staff role
  whose capability the route names (`staff-roles.md`, added later); anyone else gets 404. Fail closed. CSRF on every write.
- An audit event on every mutation carrying the actor, the old value and the new value.
- The current value, with who changed it last and when (`lib/server/audit-last-change.ts` reads
  the newest audit record per resource).
- A rollback where one exists.
- A `useConfirmAction` confirmation that names the consequence for anything users would feel.
- A typed phrase that the server checks, for the most dangerous levers: the purge of soft-deleted
  data, kill switches, restriction lifts and overrides, refunds and fleet-wide resets.
- Reading user content (a feedback item, its screenshot, a ticket, an account) is staff access to
  user data and records a `data_accessed` audit event.

## Sections, levers and their sources

Reused means the route and the panel both exist today; new means this plan builds it.

| Section            | Lever or view                                                                  | Source route or table                                                                   | Status                                         |
| ------------------ | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Today              | KPI row: signups, active accounts, paying by plan                              | `readOperatorOverview`, `readProductMetrics` (`profiles`, `subscriptions`, analytics)   | new view over reused services                  |
| Today              | revenue, credits used, provider cost, margin                                   | `readEconomicsSummary` (`provider_cost_events`, ledger)                                 | new view over reused service                   |
| Today              | tool error rate, queue health, waitlist                                        | `readServiceHealth`, `readUpgradeWaitlistDemand`                                        | new view over reused services                  |
| Feedback           | reports and ratings with comment, screenshot, account, app, version and device | `GET /api/operator?view=feedback` (filters, counts, cursor), private screenshot read    | shared with the support desk                   |
| Feedback           | mark read or resolved                                                          | new `POST /api/operator` action, `feedback.triage_status` (migration 0457)              | new                                            |
| Feedback           | reply: open one case in the user's name; it then owns the status               | `openCaseFromIntakeIn` in `lib/support/tickets/intake.ts`, `feedback.support_ticket_id` | reused service                                 |
| Support            | support desk: inbox, cases, replies, refunds                                   | `/admin/support`, `features/support-desk/*`, `api/support/staff/*`                      | reused                                         |
| Support            | tickets: read, reply, move, escalate, recover                                  | `support/staff/tickets/*`, `SupportTicketQueuePanel`                                    | reused                                         |
| Accounts           | look up by email or id, plan, usage, activity                                  | new `GET /api/operator?view=account`                                                    | new                                            |
| Accounts           | usage reset, fleet reset, goodwill credits                                     | `POST /api/operator` (`reset-usage`, `reset-all-usage`, `grant-credits`)                | reused                                         |
| Accounts           | give a banked reset, use one for them                                          | `usage_limit_promotion_grants` (0390), `applyUsageLimitReset`                           | new actions over reused tables                 |
| Accounts           | suspend, ban, restore                                                          | `POST /api/admin/security`                                                              | reused route, new place in the account card    |
| Accounts           | upgrade access for one account                                                 | `admin/upgrade-access`, `admin/upgrade-access/codes`                                    | reused                                         |
| Accounts           | refund                                                                         | `admin/billing-refunds`, `/admin/refunds`                                               | reused, linked from the account card           |
| Accounts           | support access to a workspace                                                  | `admin/support-access`                                                                  | route reused, control new                      |
| Models and routing | capability, model, route, provider kill switches                               | `admin/feature-flags/kill-switches`                                                     | route reused (typed phrase added), control new |
| Models and routing | mandatory inference restrictions                                               | `admin/feature-flags/mandatory-restrictions`                                            | route reused (typed phrase added), control new |
| Models and routing | routing health, rollout, free quota attestation                                | existing panels and routes                                                              | reused                                         |
| Plans and Free     | upgrade access and waitlist                                                    | `UpgradeAccessPanel`, `WaitlistPanel`                                                   | reused                                         |
| Plans and Free     | usage promotions (resets, uplifts)                                             | `admin/usage-promotions`                                                                | built: `UsagePromotionsPanel`                  |
| Plans and Free     | Free program: cohort, size, end, providers                                     | `free_usage_controls` (0439), `admin/free-program`                                      | built: `FreeProgramPanel`                      |
| Features           | feature flags and overrides, stale clean-up                                    | `admin/feature-flags/*`, `FeatureFlagsPanel`                                            | reused; stale clean-up control new             |
| Features           | platform levers (purge, checkout, support agent)                               | new `admin/platform-levers`, `feature_flag_definitions`                                 | built early, see status                        |
| Safety and trust   | security operations, account controls                                          | `admin/security`, `SecurityOperationsPanel`                                             | reused                                         |
| Safety and trust   | content reports, copyright notices, takedown                                   | existing panels and routes                                                              | reused                                         |
| Safety and trust   | privacy requests and erasures                                                  | `PrivacyRequestsPanel`                                                                  | reused                                         |
| Money              | costs, economics, route economics, refunds                                     | existing panels, `/admin/refunds`                                                       | reused                                         |
| Operations         | background jobs, service health and dashboards                                 | existing panels                                                                         | reused                                         |
| Operations         | data region completion, product update announce                                | `admin/data-region`, `admin/product-updates`                                            | routes reused, controls new                    |

## Env-only levers

| Lever                                 | Plan                                    | Note                                                                       |
| ------------------------------------- | --------------------------------------- | -------------------------------------------------------------------------- |
| `SOFT_DELETED_RESOURCE_PURGE_ENABLED` | runtime lever with typed phrase (built) | env `false` pins it off; an unreadable store keeps it off                  |
| `STRIPE_CHECKOUT_ENABLED` (server)    | runtime lever (built)                   | covers checkout, top-up and auto-reload                                    |
| `SUPPORT_AGENT_ENABLED`               | runtime lever (built)                   |                                                                            |
| `AGI_MANAGED_COMPUTE_PRIVATE_BETA`    | phase 2, not built                      | 59 synchronous call sites; capability and provider kill switches meanwhile |
| `MOBILE_IAP_ENABLED`                  | phase 2, not built                      | read synchronously by the catalogue; `in_app_purchase` kill switch exists  |
| `AGI_BILLING_WAITLIST_OPEN`           | already runtime through upgrade access  |                                                                            |

## What cannot be a dashboard control, and why

These need a code deploy or a database migration, so the console shows them with the step to take
and has no button for them:

- **Plan prices.** Contracts in `packages/contracts/types`, mirrored to Stripe and the app stores,
  so a price change is a deploy plus the store and Stripe updates.
- **`CONNECTOR_RELEASE_STATE`.** A contract constant shared with the CLI and desktop builds.
- **Every `NEXT_PUBLIC_*` value**, including `NEXT_PUBLIC_CHECKOUT_ENABLED`: baked into the client
  bundle at build.
- **Schema changes**, including applying migrations to production.

These are security controls, so a runtime control may only tighten them (phase 2), never loosen:
`AGI_PLATFORM_ADMIN_USER_IDS` (who may use this console), `ACCOUNT_STATUS_FAIL_OPEN`,
`UPLOAD_SCAN_REQUIRED`, `AGI_BOT_PROTECTION`, `AGI_BOT_CHALLENGE_ENFORCED` and
`AGI_ARTIFACT_AI_ENABLED` (held off until its security review).

## Phases and acceptance checks

**Phase 1: feedback inbox, support chat and tickets, account actions.**

- `/admin` renders the one console; `/operator` and its old hashes redirect into it.
- Feedback: every item shows comment, screenshot (admin-gated private read), account, surface,
  version, date and status; mark read or resolved; open a ticket from it.
- Support: the handoff chat queue and the ticket queue in the console, replying as support.
- Accounts: look up by email or id; usage reset, goodwill credits, give and use a banked reset,
  usage promotions, upgrade access, refund, suspend and restore, support access.
- Acceptance: on a local platform-admin account against the local database, each action is
  operated end to end and its effect and its audit row (actor, old value, new value) are
  confirmed; each view of a feedback item, ticket or account writes a `data_accessed` row; a
  non-admin gets 404 from page and API; every behaviour change has a test that failed first;
  the route-account-gate, security-control-reachability, audit-coverage, mock-exports,
  test-hygiene, db-isolation, css-tokens, ui-typography, route-loading-boundaries and boundaries
  guards pass; screenshots at desktop width in both themes.

**Phase 2: the KPI row and every remaining lever.**

- KPI row as in the table above; a number with no population says "nothing to measure".
- Owner-accepted on 2026-11-30: model family promote and rollback, and plan limits, become
  runtime controls. An override names only a model already registered in the compiled catalog
  (and for a family slot, one of that family's members), is audited with the old and new value,
  and rolls back to the compiled value. The compiled catalog stays the default and the ceiling of
  what can be chosen; a new model still arrives by `pnpm sync:models` and a deploy.
- Controls for kill switches, mandatory restrictions, platform levers, the Free program, stale
  flag clean-up, data region completion and product update announcements; the remaining env
  levers above made runtime; tighten-only controls for the security levers.
- Acceptance: each KPI matches a direct SQL count on the local database; at least three levers
  operated end to end, including one kill switch and the purge lever, each with its audit row,
  its last-changed line and a working rollback; a pinned lever shows the env pin and refuses.

**Phase 3: alerts, a daily digest and a phone-friendly layout.**

- Alerts when a KPI or health number crosses a threshold the owner sets in the console; a daily
  digest of the KPI row and what changed; the console usable at 390 and 320 pixels wide.
- Acceptance: a threshold crossed on local data raises an alert once; the digest arrives with the
  numbers the KPI row shows; the console has no horizontal scroll at 320 and every control has a
  44 pixel target on a touch screen.

## Runtime model family and plan limit overrides (owner-accepted, not built)

The read path this needs, and why it is not built yet:

- **Read path.** One validated in-process overlay owned by the registry seam, fed by `apps/web`
  from the store on a bounded refresh (a TTL off the request path, at most one read in flight).
  The routing and limit readers stay synchronous and read the snapshot. Every override is
  re-validated on read against the compiled catalog: an unknown model, a model outside the
  family, or an unreadable store resolves to the compiled value, so the compiled catalog stays the
  default and the ceiling. The console states the propagation delay (one TTL).
- **Blocked on the catalog (owner decision).** The compiled catalog keeps one model per family:
  for all 28 family slots the only member is the active model, and no `previousModelKey` is in the
  catalog (checked 2026-11-30 by family name and by `apiModelIdPattern`). A promote or rollback
  that may only name a compiled member therefore has nothing to choose. Either the catalog keeps
  the previous generation of a family compiled, or this control is dropped.
- **Family store shape (owner decision).** Flag variants cannot hold a model key (dots) and flag
  keys cannot hold a family slot (`/`), so a family override in `feature_flag_definitions` needs
  an encoding around its own validation; a separate table is a second owner of runtime
  configuration, which this plan rejected.
- **Plan limits: not built, the work outgrew this phase.** A whole-number limit fits a flag
  variant, so the store is not the obstacle. Open: whether an override may only lower a limit
  (the compiled value as ceiling) or may also raise one, which spends money; whether a change
  reaches the current usage period or only the next, which depends on where each period's
  allowance is materialised; and keeping the enforced and displayed limits the same on every
  surface (`audit/ledger/feature-surface-map.json`).

## Status

Phase 1, committed: one console at `/admin` with `/operator` folded in; the feedback inbox with
status, admin-gated screenshots, ticket creation and audited views (migration 0457, after the AGI Agents
migrations 0454-0456); staff
ticket status, escalation and account links; account lookup with usage reset, credits, banked
resets, per-account upgrade access, refunds, suspend and restore, and support access.

Phase 2, committed and seen working on the local build against the local database:

- The KPI row on Today: accounts, active accounts, paid plans by plan, the upgrade waitlist,
  revenue and margin, provider cost and credits used, tool error rate and queued jobs. Each
  number is a value, "nothing to measure" or "could not be read"; accounts, active accounts, paid
  plans, the waitlist, provider cost, credits used, the tool calls and failures and the 7 and 30
  day breakdowns matched a direct SQL query over seeded rows that separate in-window from
  out-of-window, a null account and a repeated account. Revenue and queued jobs were not
  checked against an independent query.
- Controls: platform levers (with the env pin, last change and rollback; the purge behind its
  phrase), kill switches (behind the phrase naming the subject, with last change and rollback of
  a recent change), mandatory restrictions (lift behind its phrase), stale flag clean-up, data
  region completion, release note announcements and the Free program (cohort, size, end,
  disabled providers and features; a change that refuses Free requests, such as pausing the
  cohort for every member, needs a typed phrase; the provisional allowance and outside-cohort
  mode stay unwritten, pending the owner). Operated end to end: the purge lever, the support agent lever,
  a capability kill switch and the Free program cohort size, each with its audit row, its
  last-changed line and a working rollback; checkout pinned by `STRIPE_CHECKOUT_ENABLED=false`
  shows the pin and the server refuses with 409.
- Platform levers are written only through their own route: the generic flag writes and the
  stale clean-up refuse them, and client flag evaluation does not expose them.
- The workspace spend limit carries micro-dollars (migration 0458, the expand step, with a
  trigger that copies a cents write from an older release; dropping `monthly_cap_cents` is a
  later contract migration). The spend alert log (0194) still records its snapshot in cents.

Added since, on main: the control that changes which provider serves a model
(`RoutingControlPanel`), usage promotions (`UsagePromotionsPanel`), the ads switch and house ads
(`AdsPanel`), the governed settings (`SettingsRegistryPanel`), cost operations
(`CostOperationsPanel`) and a fourth platform lever, `platform.pay_per_use`
(`apps/web/lib/feature-flags/platform-levers.ts`).

Not built in phase 2:

- Model family promote and rollback and plan limit overrides: blocked on the two owner decisions
  above.
- `AGI_MANAGED_COMPUTE_PRIVATE_BETA` and `MOBILE_IAP_ENABLED` as runtime levers: their readers
  are synchronous and need the snapshot read path above. `AGI_SUPPORT_LIVE_HANDOFF_ENABLED` is
  retired with the live handoff (decision D-2026-12-13-04): a request for a person now opens a case
  in the support desk, so there is no live-handoff switch to turn into a lever.
- A user request refused by a kill switch was not exercised in this phase. It was on 2026-12-08, on a
  local build: a customer's chat was refused while the model was off (`staff-roles.md`, Status).
- Tighten-only security levers. `ACCOUNT_STATUS_FAIL_OPEN` is read only after the account-status
  database read failed, when the store is unreachable too, so a stored tightening cannot be read
  at the moment it matters; bot protection is partly a `NEXT_PUBLIC_*` value fixed at build; the
  rest need a declared tight side per lever and, for the admin list, a refusal to remove the
  actor or the last admin.
