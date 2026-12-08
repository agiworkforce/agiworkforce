# Staff roles and dashboards

Status: Plan approved 2026-12-08; built and tested, not yet seen working (see Status)
Owner: Web platform (admin) with security review
Last updated: 2026-12-08

Extends `README.md` (the founder console). Decisions: `docs/decisions/2026-12-08-staff-console-roles.md`.

## Access model

- **One guard.** `requireStaffCapability(request, capability)` in `apps/web/lib/auth-guards.ts`
  (implementation in `apps/web/lib/server/staff-access.ts`). A platform admin passes every
  capability. Anyone else needs an identity record read for the session's own subject (never for a
  stored account id) with two-factor sign-in on and `primaryEmailVerification === 'verified'`, an
  ASCII domain in `AGI_STAFF_EMAIL_DOMAINS`, an active `staff_roles` row, and an active account.
  Every failure is a 404. Roles are read on each request, and a failure fails closed.
- **One capability registry** (`apps/web/features/admin/lib/staff-capabilities.ts`): capability to
  roles, and for every `app/api/admin/**` route and every `/api/operator` view and action, the
  capability it needs. Unmapped means platform-admin only. A test fails on an unmapped route, and
  on a route that calls a different guard or capability than its entries name.
- **Pages.** `/admin` stays the CEO console. Each role gets `/admin/staff/<role>`; a role sees only
  its own page, everything else is `notFound()`. The org-admin directory-sync path that shares the
  layout is unchanged.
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
| Test accounts and their plan or model          | yes | no            | no             | no         | yes (test only) | no      |
| Feedback, tickets, privacy requests            | yes | feedback, tix | no             | no         | no              | no      |
| Grant roles, read the full audit log           | yes | no            | no             | no         | no              | no      |

Amounts above a role's limit need the CEO. The limits are one row in `staff_limits`, changed only
by the CEO, each change audited in the same transaction with the old and new value. Beside the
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

## Status

Evidence level: tested (unit and route tests with the real capability registry and guard, a fake
database), statically checked (typecheck, lint, the repository guards). Nothing has been run
against a running app or a real database, and migration 0470 is not applied to any database, so
none of it has been seen working.

Built:

- Migration `0470_staff_roles.sql` (0469 is held by another branch; unapplied, edited in place):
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

- Nothing has been driven in a browser with a seeded Staff account, and no real two-factor identity
  record has been read: the identity port's `twoFactorEnabled` is read as the multi-factor gate
  reads it.
- Routing proposals and the CEO's decision, a per-account model allowlist on test accounts (models
  follow the override plan; no single server owner can narrow models per account yet), the ads
  panel (`ads.view`, `ads.manage` are reserved), and the runtime routing, targeting and
  configuration registry.
- The test-account plan override (migration `0471`, unapplied): `PATCH /api/admin/test-accounts`
  sets or clears one of the catalog's self-serve individual plans, and `resolveEntitlementBundle`
  serves a registered account with no billing of its own as that plan, read on the service
  connection on every resolution, never over a paid row, a provider record, a seat or a purchase.
  No subscriptions row or credit ledger is written, so the monthly ledger cap and meter do not
  apply to it (the five-hour and weekly windows do), and billing pages that read the own row show
  Free. Tested with a fake database only.
- Reserving a refund or a plan change commits before the write, so a crash between the two leaves
  the amount counted until the day rolls over; that errs toward refusing.
- The security page wording on admin roles is not written (legal-policy writer, after review).
