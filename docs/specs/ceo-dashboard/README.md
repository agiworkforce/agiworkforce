# Founder console

Status: Plan approved 2026-11-30; phase 1 in progress, part of phase 2 built early
Owner: Web platform (admin) with security review
Last updated: 2026-11-30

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

- Platform-admin only on page and API (`isPlatformAdmin`, `requirePlatformAdmin`); anyone else
  gets 404. Fail closed. CSRF on every write.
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

| Section            | Lever or view                                     | Source route or table                                                                 | Status                                         |
| ------------------ | ------------------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Today              | KPI row: signups, active accounts, paying by plan | `readOperatorOverview`, `readProductMetrics` (`profiles`, `subscriptions`, analytics) | new view over reused services                  |
| Today              | revenue, credits used, provider cost, margin      | `readEconomicsSummary` (`provider_cost_events`, ledger)                               | new view over reused service                   |
| Today              | tool error rate, queue health, waitlist           | `readServiceHealth`, `readUpgradeWaitlistDemand`                                      | new view over reused services                  |
| Feedback           | inbox with comment, screenshot, account, surface  | `GET /api/operator?view=feedback`, `feedback`, private screenshot read                | reused list; status, filters and audit new     |
| Feedback           | mark read or resolved                             | new `POST /api/operator` action, `feedback.triage_status` (migration 0454)            | new                                            |
| Feedback           | reply: open a ticket in the user's name           | `openTicket` in `lib/support/tickets/service.ts`, `feedback.support_ticket_id`        | new action over reused service                 |
| Support            | live chat queue, claim, reply, presence           | `support/handoff/agent/*`, `SupportHandoffQueuePanel`                                 | reused                                         |
| Support            | tickets: read, reply, move, escalate, recover     | `support/staff/tickets/*`, `SupportTicketQueuePanel`                                  | reused                                         |
| Accounts           | look up by email or id, plan, usage, activity     | new `GET /api/operator?view=account`                                                  | new                                            |
| Accounts           | usage reset, fleet reset, goodwill credits        | `POST /api/operator` (`reset-usage`, `reset-all-usage`, `grant-credits`)              | reused                                         |
| Accounts           | give a banked reset, use one for them             | `usage_limit_promotion_grants` (0390), `applyUsageLimitReset`                         | new actions over reused tables                 |
| Accounts           | suspend, ban, restore                             | `POST /api/admin/security`                                                            | reused route, new place in the account card    |
| Accounts           | upgrade access for one account                    | `admin/upgrade-access`, `admin/upgrade-access/codes`                                  | reused                                         |
| Accounts           | refund                                            | `admin/billing-refunds`, `/admin/refunds`                                             | reused, linked from the account card           |
| Accounts           | support access to a workspace                     | `admin/support-access`                                                                | route reused, control new                      |
| Models and routing | capability, model, route, provider kill switches  | `admin/feature-flags/kill-switches`                                                   | route reused (typed phrase added), control new |
| Models and routing | mandatory inference restrictions                  | `admin/feature-flags/mandatory-restrictions`                                          | route reused (typed phrase added), control new |
| Models and routing | routing health, rollout, free quota attestation   | existing panels and routes                                                            | reused                                         |
| Plans and Free     | upgrade access and waitlist                       | `UpgradeAccessPanel`, `WaitlistPanel`                                                 | reused                                         |
| Plans and Free     | usage promotions (resets, uplifts)                | `admin/usage-promotions`                                                              | route reused, control new                      |
| Plans and Free     | Free program: cohort, size, end, providers        | `free_usage_controls` (0439), no writer today                                         | new audited route and control                  |
| Features           | feature flags and overrides, stale clean-up       | `admin/feature-flags/*`, `FeatureFlagsPanel`                                          | reused; stale clean-up control new             |
| Features           | platform levers (purge, checkout, support agent)  | new `admin/platform-levers`, `feature_flag_definitions`                               | built early, see status                        |
| Safety and trust   | security operations, account controls             | `admin/security`, `SecurityOperationsPanel`                                           | reused                                         |
| Safety and trust   | content reports, copyright notices, takedown      | existing panels and routes                                                            | reused                                         |
| Safety and trust   | privacy requests and erasures                     | `PrivacyRequestsPanel`                                                                | reused                                         |
| Money              | costs, economics, route economics, refunds        | existing panels, `/admin/refunds`                                                     | reused                                         |
| Operations         | background jobs, service health and dashboards    | existing panels                                                                       | reused                                         |
| Operations         | data region completion, product update announce   | `admin/data-region`, `admin/product-updates`                                          | routes reused, controls new                    |

## Env-only levers

| Lever                                 | Plan                                    | Note                                                                       |
| ------------------------------------- | --------------------------------------- | -------------------------------------------------------------------------- |
| `SOFT_DELETED_RESOURCE_PURGE_ENABLED` | runtime lever with typed phrase (built) | env `false` pins it off; an unreadable store keeps it off                  |
| `STRIPE_CHECKOUT_ENABLED` (server)    | runtime lever (built)                   | covers checkout, top-up and auto-reload                                    |
| `SUPPORT_AGENT_ENABLED`               | runtime lever (built)                   |                                                                            |
| `AGI_MANAGED_COMPUTE_PRIVATE_BETA`    | phase 2                                 | 59 synchronous call sites; capability and provider kill switches meanwhile |
| `MOBILE_IAP_ENABLED`                  | phase 2                                 | read synchronously by the catalogue; `in_app_purchase` kill switch exists  |
| `AGI_SUPPORT_LIVE_HANDOFF_ENABLED`    | phase 2                                 | read once into the handoff config                                          |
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

## Status

Built early, committed and tested (phase 2 work, server side only, no page yet): the platform
lever store and `admin/platform-levers` route with audit, last change and rollback; the purge,
checkout and support agent levers wired to their consumers; typed phrases the server checks on
kill switches and on restriction lifts.

Phase 1, in this branch: one console at `/admin` with `/operator` folded in; the feedback inbox
with status, admin-gated screenshots, ticket creation and audited views (migration 0455 adds the
triage columns; 0454 belongs to another branch, so the migration check passes only once that one
merges); staff ticket status changes, escalation and account links from a ticket; account lookup
with usage reset, credits, banked resets (give and use), per-account upgrade access, refunds,
suspend and restore, and support access. The KPI reader is drafted for phase 2 and not committed.
