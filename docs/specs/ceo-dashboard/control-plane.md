# Staff control plane: vision and core model

Status: Draft (requirements phase; nothing here is built unless the gap analysis says so)
Owner: Web platform (admin) with billing, harness and security review
Last updated: 2026-12-10

The founder asked on 2026-12-10 for one control panel: open any account or group, see its whole
configuration, and change its plan, models, features, credits, resets, experimental access and
permissions without a database edit or a deploy, with every change reaching all six apps.
Later the same day the founder widened it: it is the analytics and control system for the whole
product. Every feature, app, model, cost and quality signal is visible here, and every product
control is steerable here, not only account administration. Requirements come first;
implementation waits until this specification is complete.

This file is the shared core every other document in the set follows. When a document disagrees
with it, this file wins until it is changed here.

## Document set

| Deliverable                                        | File                                                                                                                                      |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Vision, core model, glossary, open decisions       | this file                                                                                                                                 |
| A. Product requirements                            | `control-plane-prd.md`                                                                                                                    |
| B. Information architecture, H. UI and UX          | `control-plane-ui.md` and the design canvas                                                                                               |
| C. Permission matrix                               | `staff-roles.md` (role matrix section)                                                                                                    |
| D. Entitlements and overrides, G. data and backend | `entitlements-architecture.md`                                                                                                            |
| E. Credits, wallets, resets, banked resets         | `wallet-and-resets.md`                                                                                                                    |
| F. Testers and experimentation                     | `testers-and-experiments.md`                                                                                                              |
| I. Gap analysis, J. roadmap, K. acceptance and QA  | `control-plane-delivery.md`                                                                                                               |
| Research                                           | `docs/research/enterprise-plans-2026-11-29.md`, `admin-controls-delta-2026-12-10.md`, `flags-entitlements-credits-patterns-2026-12-10.md` |

The design canvas "CEO dashboard plan" holds the true-scale screen mockups. The earlier
per-plan grid draft now lives in `entitlements-architecture.md`.

## Principles

1. **One resolver.** One server-side function answers "what may this account do, and why" for
   every surface and every request. The answer covers features, models, providers, limits and
   balances. No surface, route or component decides it alone, and the console reads the same
   resolver it configures.
2. **Configuration over code.** Code holds defaults and the vocabulary (which options exist).
   Routine changes are data, so they need no deploy: plan values, grants, groups, flags, limits,
   schedules.
3. **The server enforces, clients reflect.** Every rule is enforced where the request is served.
   Clients only display the effective answer, which they fetch, so a stale client is refused,
   never served.
4. **Kinds are never mixed.** Each pair below is kept apart:
   - a paid subscription and a complimentary upgrade;
   - purchased credits and granted credits, which are separate lot kinds in one credit ledger,
     never mixed in a lot and always reported apart;
   - credits and banked resets, which are separate ledgers (rule 4);
   - an entitlement (may use) and a release (has been shipped to).

   Revenue is counted when it is charged, never when credits are used.

5. **Every change is a record.** Each change carries an actor, a reason, a before and an after.
   Temporary changes carry an expiry. Every change can be undone, or compensated where an exact
   undo is impossible.
6. **Nothing reopens a safety control.** No grant, tester status or plan reopens a suspension, a
   global kill switch or a mandatory restriction.
7. **Staff never see chat content.** Account views show counts and metadata only.

## The entitlement layers

The resolver evaluates an account in this order. A later layer can only act inside what earlier
layers allow.

| #   | Layer                                                                              | Can it add? | Can it remove?   | Source                                         |
| --- | ---------------------------------------------------------------------------------- | ----------- | ---------------- | ---------------------------------------------- |
| 1   | Global restrictions: mandatory restrictions, kill switches, region and legal rules | no          | yes, always wins | flags and mandatory restrictions               |
| 2   | Account state: suspended, banned, restricted                                       | no          | yes              | profiles and admin account actions             |
| 3   | Release gate: is the feature or model released to this account                     | no          | yes              | feature flags (targeting, cohorts, percentage) |
| 4   | Base plan: the effective plan's defaults                                           | yes         | no               | code catalogs                                  |
| 5   | Plan overrides: per-plan runtime changes to layer 4                                | yes         | yes              | plan option store                              |
| 6   | Group grants and denials: tester cohorts and groups the account is in              | yes         | yes              | group entitlements                             |
| 7   | Account overrides: grants and denials on this one account                          | yes         | yes              | account entitlements                           |
| 8   | Workspace policy: Team and Enterprise admins narrowing their members               | no          | yes              | organization policy                            |

Rules inside the layers:

- **Effective plan.** The plan that layer 4 reads is the higher of the paid plan and any active
  complimentary plan, so a complimentary plan never lowers what an account has. A complimentary
  plan never creates a payment, invoice or revenue record, and it ends on its expiry date. It
  applies to any account, paying or not. Today's test-account override (0471) only reaches
  unpaid test accounts, so that override is the seed of complimentary plans, not their final
  form.
- **Deny wins at the same level.** At equal specificity a denial beats a grant. An account-level
  grant or denial beats a group-level one; a group's beats a plan override's.
- **Limits.** Within layers 4 to 7 the most specific stated value wins. When two groups at the
  same level set different values, the lower value applies. Layer 8 can only lower a limit.
- **Seats, Local and BYOK.** A workspace request uses the seat plan, which layer 8 narrows. A
  complimentary plan applies to a seated member only outside a workspace. An account's own Local
  or BYOK plan wins over any complimentary plan, and no plan or grant moves Local or BYOK traffic
  to Managed Cloud. Details: `entitlements-architecture.md` section 1.5.
- **Experimental features.** These need layer 3, a release to this account, plus any plan or
  grant the feature declares. A feature can declare "any plan", which is how a Basic tester gets
  one experimental feature without an upgrade. A premium plan never implies a release.
- **Explanations.** Every decision returns its explanation, the chain of layers that produced it
  (for example "Premium includes it; switched off for Premium by a plan override on 10 Dec by the
  CEO"). The console shows that chain beside each effective value.

## Cross-cutting rules

These settle questions that more than one document touches. The documents follow them.

1. **Joining a group counts as receiving its grants.** Adding an account to a group is checked
   as if each of the group's grants were given to that account:
   - The person adding it must hold every capability those grants need.
   - The value of the grants counts toward the approval thresholds.
   - Automations and dynamic-group syncs are held to the same check, with the rule's creator as
     the actor.
   - A dynamic group carries no complimentary plan or credits unless an approved ceiling on its
     member count exists.
2. **Testers can get more than their plan.** Account and group grants above the plan default
   (a model the plan lacks, a higher limit) are allowed in an early wave. They must have an
   expiry, and they stay under a cost ceiling that admission charges against, like the existing
   usage-promotion `committed` counter. The ceiling's size is the founder's decision; allowing
   the grants is not, because the founder asked for them. Giving a whole plan more than its
   default stays a founder decision.
3. **One scheduler.** Reset policies, scheduled credit grants, bulk operations and automations
   all run as jobs on the existing job system (`apps/web/lib/jobs`). A reset policy is a kind of
   automation.
   - A recurring automation freezes its segment at each run, and records the frozen list on that
     run.
   - A one-time operation, scheduled or immediate, freezes its list when it is confirmed, so what
     was approved is what runs.
   - Missed runs are caught up once, for the latest missed occurrence, never replayed one by one.
   - A run is keyed by `(automation id, occurrence time)`. The rule's version is not part of that
     key, so an edit cannot make one occurrence fire twice.
4. **Separate ledgers.** Credits and banked resets live in separate tables with separate units.
   No table holds both.
5. **One idempotency key.** Every per-account effect of a job uses
   `job:<operation id>:<account id>:<action>`. A retry keeps the operation id and reuses those
   keys, so an account that committed before a timeout is never granted twice. A new operation id
   is only for a compensation (an undo), never for a retry. The same key with a different body is
   refused with 409. A grant a group carries is keyed by `(group, grant version, account)`, so
   removing and re-adding a member, or a dynamic group that flaps, never grants twice under the
   same grant version.
6. **Reads that cannot be completed refuse.** In each case the request is refused, or the
   feature served as off:
   - a flag whose rule names a group, when memberships cannot be read;
   - any held rule or flag set older than its cap (45 seconds for the rule store; the
     kill-switch definitions are pinned to at most 30 seconds, the flag cache's default);
   - a native client (desktop, mobile, Chrome, VS Code, CLI) that sends no version, when a
     minimum version is set.
7. **Local and BYOK stay theirs.** An account on its own Local or BYOK plan cannot receive any
   Managed Cloud grant: no complimentary plan, no model or provider grant, no default Managed
   Cloud model.
8. **Restrictions have an owner.** Only holders of the restrict capability (matrix) can create,
   replace or lift a restriction. A grant written by anyone else never supersedes a deny whose
   source is a restriction.
9. **Complimentary plans are not budget-limited.** They end only at their expiry or when the CEO
   revokes them, with notice to the account. Cost ceilings apply to above-plan model and limit
   grants (rule 2), not to complimentary plans.
10. **The permission matrix owns "who".** Which role may do what, and which actions need a second
    approver, is defined only in the matrix in `staff-roles.md`. Other documents name its roles and
    link to it instead of restating them.
11. **Feedback text is restricted.** Feedback and ticket text can quote a chat, so only roles the
    matrix lets read feedback see it. Cohort, flag and model pages show other roles counts and
    links only.
12. **Emergency actions.** An emergency policy is limited to the Super Admin and to resets. It
    skips the second approver but still needs step-up, a typed phrase and an audit record, and it
    appears in the next digest. Nothing that gives value away (credits, boosts, banked resets,
    plans) is ever an emergency action.
13. **Restrictions are account denials.** Restricting one account means account-level denials at
    layer 7, each with a reason and an optional expiry. There is no separate "restricted" status.
    Suspension and ban stay statuses.

## Glossary

- **Plan.** A billing tier (Free, Basic, Premium, Max, Ultra, Team, Team Premium, Enterprise).
- **Subscription.** A paid plan the billing system holds.
- **Complimentary plan.** A temporary effective plan granted by staff, kept apart from any
  subscription.
- **Entitlement.** Permission to use a feature or model, or the value of a limit.
- **Release.** A feature or model being shipped to an account, decided by a flag.
- **Grant, denial.** An entitlement added or removed at layer 6 or 7. Each has a source, a
  reason, an actor and an optional expiry.
- **Group.** A named static list of accounts (a tester cohort is a group). An account may be in
  many groups, and each membership can expire.
- **Segment.** A saved filter, evaluated when staff use it (to select accounts for a bulk
  operation or a report), never on every request. It never grants anything by itself.
- **Dynamic group.** A group whose membership a scheduled job keeps in step with a segment.
  Flags and grants target groups, static or dynamic, never segments directly, so every grant
  traces to a membership row.
- **Allowance.** A plan's usage buckets, named as the code names them: `session` (the 5-hour
  window), `weekly`, `weeklyFlagship` and `period` (`packages/contracts/types/src/managed-usage-balance.ts`).
  `session` and `weekly` are rolling windows; `period` follows the billing cycle. Customers see
  them only as percent used.
- **Reset.** Making an allowance bucket count as unused from now on. On a rolling bucket, a reset
  stops usage before it from counting (migration 0396); it does not erase the usage.
- **Allowance boost.** A one-time increase to a bucket's ceiling for a stated period. It is
  neither a reset nor a credit.
- **Banked reset.** A countable right to one reset, held in its own ledger. It is never a credit.
- **Credit.** Money-valued balance in a ledger, either purchased or granted; granted credits are
  categorised.
- **Bulk operation.** One action over a frozen list of accounts. It has a preview, a dry run, a
  result per account, idempotency and retry.
- **Automation.** A rule that runs bulk operations on a time, event or threshold trigger.
- **Audit record.** The immutable record of a change.

## Decisions the founder must make

Each document lists its own business choices. They are collected here as the set is written:

- how far plan values may move from what the pricing page promises;
- whether staff may give a whole plan more than its default;
- the cost ceiling for grants above a plan to testers and groups;
- the default banked-reset policy (accrual, cap, expiry);
- default expiry for granted credits;
- the margin threshold and the Free cost ceiling for the "costs more than it pays" alert;
- whether Free accounts see the usage-by-app breakdown.

Settled under the founder's standing instruction to apply best practice to security and access
(decisions D-2026-12-10-01 to 08): who may grant complimentary plans (the CEO, or another role
with the CEO's approval), which actions need a second approver (the matrix), and the safety
limits.
