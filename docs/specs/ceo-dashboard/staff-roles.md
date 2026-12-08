# Staff roles and dashboards

Status: Plan approved 2026-12-08; nothing built yet (see Status)
Owner: Web platform (admin) with security review
Last updated: 2026-12-08

Extends `README.md` (the founder console). Decisions: `docs/decisions/2026-12-08-staff-console-roles.md`.

## Access model

- **One guard.** `requireStaffCapability(request, capability)` in `apps/web/lib/auth-guards.ts`
  (implementation in `apps/web/lib/server/staff-access.ts`). A platform admin passes every
  capability. Anyone else needs `primaryEmailVerification === 'verified'`, a domain in
  `AGI_STAFF_EMAIL_DOMAINS`, an active `staff_roles` row, and an active account. Every failure is a 404. Roles are read on each request.
- **One capability registry** (`apps/web/features/admin/lib/staff-capabilities.ts`): capability to
  roles, and for every `app/api/admin/**` route and every `/api/operator` view and action, the
  capability it needs. Unmapped means platform-admin only. A test fails on an unmapped route.
- **Pages.** `/admin` stays the CEO console. Each role gets `/admin/staff/<role>`; a role sees only
  its own page, everything else is `notFound()`. The org-admin directory-sync path that shares the
  layout is unchanged.
- **Field filtering.** `/api/operator` is one multiplexed route; the server returns each view only
  to roles holding its capability and strips fields the role may not read (Finance receives no
  feedback or screenshots).

## Role matrix

| Capability                                     | CEO | Support       | Finance      | Operations | Engineering     | Analyst |
| ---------------------------------------------- | --- | ------------- | ------------ | ---------- | --------------- | ------- |
| Overview statistics (aggregate)                | all | queue only    | money        | health     | health, routing | all     |
| Account lookup (metadata, usage, no chat text) | yes | yes           | billing only | no         | no              | no      |
| Reset one account's usage                      | yes | 20 a day      | no           | no         | no              | no      |
| Reset all usage                                | yes | no            | no           | no         | no              | no      |
| Grant credits                                  | yes | up to $50     | up to $500   | no         | no              | no      |
| Refunds                                        | yes | no            | up to $100   | no         | no              | no      |
| Revenue, margin, provider cost                 | yes | no            | yes          | no         | cost only       | yes     |
| Free programme, upgrade gate, promotions       | yes | no            | yes          | no         | no              | no      |
| Kill switches, platform levers                 | yes | no            | no           | yes        | yes             | no      |
| Flags, experiments, overrides                  | yes | no            | no           | no         | yes             | read    |
| Family slot promote or rollback                | yes | no            | no           | no         | propose         | no      |
| Test accounts and their plan or model          | yes | no            | no           | no         | yes (test only) | no      |
| Feedback, tickets, privacy requests            | yes | feedback, tix | no           | no         | no              | no      |
| Grant roles, read the full audit log           | yes | no            | no           | no         | no              | no      |

Amounts above a role's limit need the CEO. The limits are settings (`staff.limits.*`), audited.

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
`withStepUp` in `admin-mutate.ts`); a confirmation that names the consequence on every mutation
that lacked one.

## Runtime routing, targeting and the configuration registry (decisions 09 to 12)

Added 2026-12-08 after the founder widened the console to "overall controlling system". Design
work for the routing override (registry seam, resolver agreement between TypeScript and Rust,
rollout stages, health gates, rollback) is a separate wave led by the model-registry owner and
recorded here when settled. Targeting dimensions: country, region, surface, device class, operating
system, app version, plan, cohort, percentage; only those the flag conditions lack are added.

## Status

Not built. Inventory and the open points are in the session notes; the evidence level reached so
far is "read".
