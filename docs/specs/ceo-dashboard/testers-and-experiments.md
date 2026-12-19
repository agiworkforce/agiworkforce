# Testers and experimentation (deliverable F)

Status: Draft (requirements phase; nothing here is built unless marked "exists")
Owner: Web platform with product
Last updated: 2026-12-10

This document covers what tester management, feature release and experimentation add on top of the
core model in `control-plane.md`. The resolver, the group and grant tables, complimentary plans and
the account explanation belong to `entitlements-architecture.md` (deliverable D). This file defines
none of those tables; it says what testing needs from them. Each mechanism is labelled:

- **exists**: in code today;
- **partial**: some of it is in code;
- **new**: to be built.

Applied migration state is unknown: the "NOT YET APPLIED" headers on 0439, 0470 and 0471 prove
nothing either way, and the applied-migration record decides.

## 1. Tester groups

A tester group is a **group** in the `control-plane.md` sense: a named static list of accounts. It
is new; no group table exists today. A group does two separate jobs, and the console shows them as
two tabs:

- **Release (layer 3).** Flag rules may name a group, and the evaluator resolves membership when it
  evaluates. Today a rule can only list `userIds`, capped at 500 per rule (exists), which cannot
  carry a cohort that changes.
- **Grants (layer 6).** The group carries features, models, limits and credits through
  deliverable D's group grants. It may also carry a complimentary plan, but only the CEO sets one
  (D-2026-12-10-02); Billing Administrator and Tester Manager propose it for the CEO's approval.

A segment, which is a saved filter, is evaluated only when staff use it (a bulk selection or a
report), never per request, so no flag rule or grant targets a segment. To reach everyone who
matches a filter, staff create a **dynamic group**: a group that a scheduled job keeps in step with
a segment. Flags and grants then target that group like any other.

| Kind (founder's list)                                                    | How it is modelled                                                                                                                                                                         |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Internal                                                                 | Group with `internal` purpose; staff accounts may be members (see Membership). It replaces the `AGI_PLATFORM_ADMIN_USER_IDS` allowlist only for release targeting, never for admin rights. |
| Private beta, experimental, early access, power users, selected external | Groups with a purpose label. The label drives defaults (consent text, default expiry) but adds no behaviour of its own.                                                                    |
| Feature-specific cohort                                                  | A group linked to one flag. It is archived when that flag reaches GA.                                                                                                                      |
| Individual allowlist                                                     | An account override on the flag (exists, user and workspace subjects), or a one-member group when grants are needed as well.                                                               |
| Early-access cohort (0439)                                               | Stays the owner of the Free allowance programme. It is exposed read-only as a system group so flags can target it. Its members table is not copied.                                        |
| Test accounts (0470, 0471)                                               | Stay the registry of staff-owned test identities. A test account may join any group.                                                                                                       |

**Lifecycle.** A group moves draft → active → paused → archived. Pausing keeps memberships but
makes the group match nothing and grant nothing, so it acts as a group-wide off switch. An archived
group is read-only; it can be restored within 90 days and is kept in the audit record forever.
Group names are unique, the number of groups is unlimited, and an account may be in any number of
groups.

**Membership.** Each membership row holds the account, the group, its source (staff, invitation,
automation, import), the actor, the reason, a start date and an end date. External groups must have
an end date. The default end date is the group's term, which the owner sets (§8). On the end date
the membership ends, and so does everything it carried (§7).

**Who may change membership.** Adding an account to a group is checked as if each of the group's
grants were given to that account (`control-plane.md` cross-cutting rule 1). The person adding it
must hold every capability those grants need, and the grants' value counts toward approval
thresholds. Automations and dynamic-group syncs are checked the same way, with the rule's creator
as the actor. A dynamic group carries no complimentary plan or credits unless an approved ceiling
on its member count exists. Which roles may do this, and their limits, is the permission matrix in
[`staff-roles.md`](staff-roles.md#control-plane-permission-matrix-deliverable-c).

**Staff in internal groups.** Staff accounts may be members of internal tester groups, so staff
can try internal and alpha features on their own accounts. The matrix's system deny still holds:
nobody adds their own account to a group, and no one acts on a staff account's billing or
security. So a group that carries credits or a complimentary plan cannot add a staff account, while
a group that only releases features or grants feature and model access can.

**Invitation and consent for external testers (new).**

1. Staff invite an account or an email address. The invitation is a single-use code bound to the
   group, modelled on `early_access_codes` (exists). It is never a `beta_invites` code, because that
   kind opens paid checkout.
2. The tester accepts in the product on the surface they use. Acceptance shows four things:
   - the features and models they get, and that these are unfinished and may change or be removed
     without notice;
   - the end date, and that their access returns to their own plan afterwards;
   - that feedback they send is linked to the feature and the group;
   - that usage metrics of the feature are recorded. Chat content is never shown to staff.
3. The consent record stores the version of the text, the time and the surface. If staff change the
   text, existing members are asked to consent again at their next session.
4. **Leaving.** "Leave this programme" sits in Settings on every surface, takes one step, and works
   at once. It is a membership end with source `self`. Staff cannot re-add the tester without a
   new invitation.

Internal staff are covered by employment terms and need no consent step.

## 2. Feature lifecycle

The founder's eight states are named combinations of the existing vocabulary (exists, migration
0271, `packages/contracts/types/src/model-catalog.ts`): `maturity`, `release_channel` and
`availability`. No new field is added. The state is computed from those fields plus the flag's
rules, and the console shows it as one label.

| Founder state   | maturity               | availability                           | widest channel | Rules                                         |
| --------------- | ---------------------- | -------------------------------------- | -------------- | --------------------------------------------- |
| Disabled        | any                    | `unavailable`                          | any            | none, or the kill switch is on                |
| Internal only   | `experimental`         | `internal`                             | `nightly`      | staff or internal group only                  |
| Alpha           | `experimental`         | `waitlist` (needs a change, see below) | `nightly`      | named groups only                             |
| Private beta    | `beta`                 | `waitlist`                             | `beta`         | named groups and allowlists                   |
| Public beta     | `beta`                 | `limited`                              | `beta`         | opt-in group anyone may join, or a percentage |
| Gradual rollout | `general_availability` | `limited`                              | `stable`       | a percentage or ramp below 100                |
| GA              | `general_availability` | `general`                              | `stable`       | catch-all at 100                              |
| Deprecated      | `deprecated`           | `general`, narrowing to `unavailable`  | `stable`       | new accounts excluded                         |

**One conflict with the code.** `maturityAdmitsAvailability` caps `experimental` at `internal`, so
an alpha cannot include external testers today. The proposal is to widen that cap to `waitlist`,
defined as "named accounts admitted one by one, no self-serve". This is a one-line change in the
contracts package, but it does change the vocabulary rule, so it is listed in §8 for the owner.

I rejected labelling external alpha features as `beta`: testers would see the wrong denial reason
(`feature_closed_beta`) and the wrong label.

**Enforcement today.** The fields are validated when a flag is written (exists). Nothing reads them
at request time: `flagDenialReason` has no caller outside `flag-definition.ts`. They are not
editable in the console either. The new work is to make the console set them and to make the
resolver return the denial reason.

**Transitions.** Who may make each transition, and which ones need a second approver, is defined
only by the permission matrix in
[`staff-roles.md`](staff-roles.md#control-plane-permission-matrix-deliverable-c) (`control-plane.md`
cross-cutting rule 6). In its terms: releases and experiments are Feature Release Manager's (note
8), kill switches are Platform Administrator's, and Super Admin holds everything. This file sets
only the conditions each transition must meet.

| From → to                         | Condition                                                                     |
| --------------------------------- | ----------------------------------------------------------------------------- |
| Disabled → Internal               | owner and expiry set                                                          |
| Internal → Alpha or Private beta  | consent text exists for each external group; error guardrail green for 7 days |
| Private → Public beta             | feedback triaged; no open blocker linked to the flag                          |
| Public beta → Gradual rollout     | each step passes its guardrails (§3)                                          |
| Gradual → GA                      | 100% reached; owner confirms docs and help text                               |
| Any → Deprecated                  | replacement named or removal date set                                         |
| Any → Disabled (kill switch)      | always allowed to the matrix's kill-switch holders; reason required           |
| Backwards, except the kill switch | the forward transition's condition; rollback creates a new version (§3)       |

**Feature record.** The founder's per-feature field list maps onto today's records as follows.

| Field                                                     | Where it comes from                                                                                               |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Name, id, description, owner                              | flag `key`, `description`, `owner` (exists)                                                                       |
| Development and production status, experimental or stable | the state above                                                                                                   |
| Supported surfaces                                        | the `surfaces` condition (exists), plus a declared list on the feature (new)                                      |
| Version compatibility                                     | the `clientVersion` condition (exists)                                                                            |
| Eligible tiers                                            | the feature's plan requirement in deliverable D. A tier is never a release condition for an experimental feature. |
| Allowed groups, allowlists and denylists                  | group rules (new) and overrides (exists)                                                                          |
| Percentage, schedule, expiry                              | §3                                                                                                                |
| Dependencies                                              | §3                                                                                                                |
| Change history                                            | the version history in §3                                                                                         |

The feature areas the founder lists (chat, models, agents, browser automation, connectors, code
execution, desktop, mobile, UI, memory, workflows) each get a key namespace (new). Flags that
another control owns, such as route overrides and platform levers, stay with that control
(`flag-ownership.ts`, exists).

## 3. Targeting and rollout

**Rule order (exists, extended).** The evaluator checks these in order and stops at the first one
that decides:

1. the kill switch;
2. flag expiry;
3. prerequisites (new);
4. user override, then workspace override;
5. group override (new, see below);
6. ordered rules, first match;
7. the default.

Rules gain one condition, `groups: [groupId…]` (new), with membership resolved at evaluation.

A group override is a flag-level override whose subject is a group. When an account is in several
groups with conflicting overrides, `off` wins, following `control-plane.md`'s "deny wins at the
same level".

Release is still only layer 3. Layers 1 and 2 (global restrictions, account state) run before it
in the resolver, so no flag outcome reopens them.

**Everyone except.** This needs no negation operator. Put a rule that serves `off` to the excluded
groups first, followed by a catch-all rule that serves `on`. The console offers "everyone except…"
as one control that writes both rules. Because the rule names a group, it can only be evaluated
when memberships can be read. If they cannot, the flag is unverifiable and is served as `off`,
never `on` (`control-plane.md` rule 10). An outage of the membership store therefore turns an
"everyone except" feature off for everyone, not on for the excluded testers.

**Percentage and stable bucketing (exists).** The bucket is `sha256(flagKey:ruleId:subject)`, by
user or by workspace. Because the rule id is part of the seed, a promotion or ramp must change the
percentage on the same rule and never replace that rule. Otherwise everyone is bucketed again and
testers lose access mid-test. The console prevents re-keying a rule that has a rollout.

**Schedules and expiry.**

| Mechanism                                       | Status                                                                                                       |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Timed ramp (`fromPercentage` to `toPercentage`) | exists                                                                                                       |
| `expiresAt` on flags and overrides              | exists                                                                                                       |
| Scheduled edit ("apply version N at time T")    | new. A dated record a job applies, cancellable until it fires, audited as the staff member who scheduled it. |
| Membership end dates                            | new (§1)                                                                                                     |

**Immediate revoke.** A kill switch, an override removal or a membership end takes effect on the
server within one flag-cache TTL, 30 seconds by default (`flag-store.ts`). A client that is
stale is refused by the server, not served. Display can lag longer: the CLI caches its tier for 300
seconds, and mid-session refresh on the desktop, mobile and extension surfaces is unverified. The
console states that delay rather than promising "instant".

**Dependencies (new).** A flag may declare prerequisite flags, each requiring a given variant. A
prerequisite is evaluated for the same account first, and a child stays off while its parent is
off. Cycles are refused when the flag is written. A flag cannot be archived while other flags
depend on it.

**Targeting preview (new).** Before any save, the console runs the draft against current data and
shows:

- the number of accounts affected, split by plan, group and surface;
- up to 50 sample accounts (identifier and plan only);
- the accounts whose result changes, in both directions;
- any account that would be served while suspended or under a mandatory restriction. That number
  must be 0, because layers 1 and 2 hold.

Percentage results are counted exactly, because the hash is deterministic.

**Promotion to GA.** Promotion raises the percentage on the existing rule in steps; the proposed
default is 5, 25, 50 and 100. Each step waits until its guardrails (§4) pass on a minimum exposed
count. At 100%, the state becomes GA, the feature-specific cohort is archived, and the flag is put
on the stale list (`stale-flags.ts`, exists) so the code path can be removed.

**Kill switch and rollback.** The per-flag kill switch exists, as do the global and inference kill
switches (`kill-switches.ts`, `inference-kill-switches.ts`). Emergency disable is the kill switch
with no approval step.

Versioned configuration is partial: flags already carry an optimistic `version`, and the audit log
records which fields changed. The new work:

- keep a full snapshot of each version;
- show a diff between any two versions;
- make "restore version N" write a new version, never an edit in place, following the patterns
  already used by `platform-lever-admin.ts` and `route-override-admin.ts`;
- allow restoring an archived flag, which the console cannot do today.

## 4. Experiments

**Definition in data (new; today it is partial and in code).** `experiment-registry.ts` defines the
shape: hypothesis, owner, domain, population, exclusions, variants (control first), assignment key,
exposure event, primary metric, guardrails, start and end, result, decision. The registry is empty
today, splits arms evenly and cannot add conditions.

The proposal is to move these definitions into a data table edited from the console, with three
changes:

- arm weights;
- an eligibility rule that reuses the flag conditions and groups;
- a holdout percentage.

These rules carry over unchanged:

- An experiment is still one `experiment.<id>` flag with a split, so the evaluator is the only
  thing that assigns.
- `EXPERIMENT_FORBIDDEN_DOMAINS` still refuses billing, entitlements, usage, safety, abuse,
  approvals and policy. A free upgrade, a credit grant or a limit is therefore never an experiment
  arm. Those are grants (§7).
- Once an experiment has started, its arms, weights and eligibility are frozen. Changing them
  means ending it and starting a new one.

**Assignment, exposure and holdouts.**

| Item                   | Rule                                                                                                                                                                                                                                                                |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Assignment             | Stable bucket, by user or workspace, as in §3.                                                                                                                                                                                                                      |
| Exposure               | New. An append-only event recorded when the account meets the thing being tested (the registry's `exposureEvent`), never on evaluation. It records the experiment, arm, account, surface, app version and time, and it is deduplicated per account and arm per day. |
| Holdout                | A percentage kept on control for every experiment in a domain, so a pile-up of experiments can be measured. Proposed default: 5%.                                                                                                                                   |
| Excluded from analysis | Accounts placed in an arm by an override or by group targeting, test accounts and staff. They may use the arm but are not counted. Statsig does the same with override lists.                                                                                       |

**Metrics and guardrails.**

- The primary metric is declared before the start and is never changed afterwards.
- These guardrails apply to every experiment:
  - error rate of the feature's requests;
  - inference cost per active account;
  - p95 latency;
  - 7-day return rate;
  - opt-out and leave rate;
  - linked bug reports.
- Guardrails are read per arm against control.

**When results can be trusted.** Our numbers are small (the early-access cohort is seeded at 20
accounts). The thresholds below are proposals, not policy.

| Exposed accounts per arm | What may be concluded                                                                                                                        |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| under 100                | Qualitative only: feedback, bugs and guardrail breaches. A win or loss is not declared.                                                      |
| 100 to 1,000             | Guardrails, plus large effects in the primary metric (a 95% interval that excludes zero), after at least 7 days so every weekday is covered. |
| over 1,000               | Normal two-sided tests. The sample size is fixed in advance, with no early peeking unless a sequential method is declared.                   |

A result is also untrusted if the arm sizes differ from the declared weights by more than a
chi-square test allows at p < 0.001 (a sample-ratio mismatch). That usually means exposure is
being logged in only one arm.

**Stopping rules.**

- An experiment ends at `endAt`.
- It ends early on any of these:
  - a guardrail breach with an interval that excludes zero;
  - error rate above twice control;
  - a kill switch;
  - a sample-ratio mismatch.
- On a stop, every account returns to control, because the kill switch serves `off`, which maps to
  control. The decision field (`ship`, `revert`, `extend`, `abandon`) must be filled in before the
  flag can be archived.

## 5. Model experiments

The tester parts of the founder's section 8 split into what can be built now and what is blocked.

| Need                                                               | Mechanism                                                                                                                                                                                                                                                                                         | Status                              |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Give one tester, or a group, a model their plan lacks              | A model grant at layer 6 or 7 (deliverable D), above the plan default, allowed under `control-plane.md` rule 2: it must have an expiry and is charged at admission against the group's cost ceiling (§7). The model must also be released to them (layer 3), and the catalogue stays the ceiling. | new                                 |
| Mark a model available for experiments, or show it in the selector | Model release state reuses the maturity vocabulary (`modelStatusMaturity`, exists). Selector visibility is a property of the grant.                                                                                                                                                               | partial                             |
| Same model, different provider per cohort                          | Route override stages off, cohort, percent and all, with a health gate and rollback (`route-overrides.ts`, `runtime-routing.md`)                                                                                                                                                                  | exists                              |
| A/B test between routes of one model                               | Route override at a percentage, read as an experiment with domain `routing`                                                                                                                                                                                                                       | new wiring on an existing mechanism |
| A/B test between two different models with the same cohort         | An experiment whose arms map in data to catalogue model keys, served as a per-account default model for the arm. Flag variants cannot hold a model key (dots), so the arm name is mapped and not encoded in the variant.                                                                          | new                                 |
| Swap a family slot's generation for one cohort                     | Blocked. Each family slot compiles one member (D-2026-12-08-06), and `README.md` records it as an owner decision.                                                                                                                                                                                 | blocked                             |
| Effective model access preview with reasons                        | The resolver's explanation chain (deliverable D), filtered to models                                                                                                                                                                                                                              | new                                 |

None of these touches the whole user base. A model grant applies only to members; a route override
stage `cohort` reaches only named accounts and staff; a model A/B reaches only its eligible
population minus the holdout. A model arm must not differ in price to the user, because usage is a
forbidden domain. If the two models cost us different amounts, that shows up in the cost guardrail.

## 6. Monitoring and feedback

**Per-cohort dashboard (new).** Each group page shows the following:

| Panel                                                | Source                                           |
| ---------------------------------------------------- | ------------------------------------------------ |
| Assigned features and models, with state and expiry  | flags and group grants                           |
| Active testers (7 and 30 days), and members who left | memberships, last-active                         |
| Adoption (exposed divided by members) per feature    | exposure events                                  |
| Usage and cost per feature and model                 | usage ledger, aggregated                         |
| Errors per feature                                   | request error metrics labelled with the flag key |
| Feedback and bugs                                    | linked feedback (below)                          |
| App versions and surfaces in use                     | the client version on `/api/me` requests         |
| Experiment participation per arm                     | assignments and exposures                        |
| Expiring memberships and grants within 7 days        | memberships, grants                              |

Feedback text is shown only to roles the permission matrix lets read feedback (today Super Admin
and Support Administrator), because it can quote a chat (`control-plane.md` cross-cutting rule 7).
Every other role sees counts per feature, group and arm, with links that open the inbox only if
their role allows it. No chat content appears anywhere, as principle 7 requires.

**Linking feedback.** `FeedbackRow` (exists) already carries surface, version and server release,
but no feature or cohort. The fix is for the server to stamp, at submission time:

- the flags the account had on at that moment, with their variants;
- the account's groups;
- its experiment arms.

It is server-stamped so a client cannot mislabel a report. The inbox gains filters by feature,
group and arm. A bug created from a report keeps the same links, and an open blocker linked to a
flag holds that flag's promotion (§2).

**Expiry alerts.** Staff get a digest 7 days and 1 day before a group's term, a flag's
`expiresAt`, an experiment's `endAt`, or a complimentary upgrade ends. A flag past expiry with
code still referencing it goes to the stale list (exists).

## 7. Safety

- **No bypass.** Layers 1 and 2 run before any tester layer: suspension, bans, global and
  per-flag kill switches, mandatory restrictions, region and legal rules. The targeting preview
  checks this, and the resolver test suite must include a suspended tester, a killed flag and a
  restricted region.
- **Workspace policy still narrows.** A tester in a Team workspace whose admin has blocked a model
  does not get that model from a group grant (layer 8).
- **Temporary versus permanent.** Every tester grant and complimentary plan must have an end date.
  Permanent admin entitlements are a separate grant kind in deliverable D, and a tester group can
  never carry one.
- **Complimentary upgrades are not payments.** They create no Stripe object, invoice, revenue
  row or subscription row, as 0471 already does for test accounts. Analytics report them as
  "complimentary tester access", apart from revenue.
- **Grants above the plan, and their cost cap.** Tester and group grants above the plan default
  (a model the plan lacks, a higher limit) are allowed, under `control-plane.md` rule 2. Each one
  must have an expiry and stays under a cost ceiling. The ceiling works like the usage-promotion
  `committed_microusd` counter (`usage-limit-promotion-service.ts`, exists): each request that
  uses an above-plan model or limit commits its worst-case cost against the group's ceiling at
  admission, so the ceiling fills before the real cost does. A per-member ceiling sits inside the
  group's. Staff are alerted at 80%. At 100% admission stops serving the above-plan value until
  the next period: the member falls back to their own plan, and the console and the member are
  told. The ceiling sizes are the founder's (§8).
- **Complimentary plans are separate.** A Tester Manager cannot grant one alone: only the CEO sets
  a complimentary plan (D-2026-12-10-02), and Billing Administrator and Tester Manager propose it
  for the CEO's approval. Complimentary plans are not budget-limited (`control-plane.md` rule 13).
  They end only at their expiry or when the CEO revokes them, with notice to the account. Giving a
  whole plan more than its default stays a founder decision.
- **Expiry and revert with notice.** Members get a notice in the product 3 days and 1 day before
  their access ends. At expiry the job ends the membership, grants and complimentary plan in one
  transaction. Running requests finish; new requests resolve to the account's own plan. Data
  created with an experimental feature stays readable and exportable but cannot be extended. The
  job is idempotent and audited, and if it misses a run the resolver still refuses anything past
  its end date when read.
- **Audit.** Every membership, consent, grant, transition, rollout step, restore and experiment
  decision carries an actor, a reason, the before and after values, and a version.

## 8. Edge cases

| Case                                                                     | Behaviour                                                                                                              |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| A paying Max subscriber is in a group that carries complimentary Premium | Max stays in effect: the higher of the paid and complimentary plans applies (`control-plane.md`).                      |
| An account is in two groups granting different complimentary plans       | The higher plan applies; when it ends, the other takes over until its own end. Deliverable D owns the rule.            |
| A seated Team member is in a group that carries a complimentary plan     | Workspace requests use the seat plan, narrowed by layer 8; the complimentary plan applies only outside the workspace.  |
| One group enables a flag and another group's override says `off`         | `off` wins (deny wins).                                                                                                |
| A tester's account is suspended mid-test                                 | They lose everything at once (layer 2), and the membership is kept.                                                    |
| A tester leaves, then is re-invited                                      | A new membership and new consent; earlier experiment data stays attributed to the old one.                             |
| A tester's paid plan lapses during a complimentary upgrade               | The complimentary plan continues to its end, then they revert to Free.                                                 |
| A tester switches surface or app version mid-test                        | Assignment is per account, so the arm is unchanged. A version outside `clientVersion` gets `off` on that surface only. |
| A tester uses an old client that does not know the feature               | The server refuses the call, and the feature is hidden by the capability handshake.                                    |
| A rule is deleted and re-created during a ramp                           | Refused (§3).                                                                                                          |
| A parent flag is killed                                                  | Every child flag is off, and children show the reason "prerequisite off".                                              |
| An experiment's population is smaller than 100 per arm at `endAt`        | The result is recorded as `inconclusive`, with only qualitative notes.                                                 |
| The expiry job fails                                                     | The resolver still refuses expired entries, and an alert fires.                                                        |
| A workspace admin blocks an experimental feature                         | Workspace policy wins (layer 8). The experiment's `policy` field (exists) refuses those workspaces at assignment.      |

## Notes on `control-plane.md`

1. **Effective plan.** This file follows `control-plane.md`: the higher of the paid plan and any
   active complimentary plan applies, and a complimentary plan does not apply inside a workspace
   request. An earlier draft disagreed with "complimentary, otherwise paid"; the core now says
   "higher of", so that disagreement is closed.
2. **Today's override cannot do it.** The 0471 override applies only to free test accounts with no
   payment record. "Basic to Premium for a paying tester" therefore needs deliverable D's complimentary
   plan, not 0471.

## Owner decisions needed

1. Widen `experimental` to admit `waitlist`, so that external alpha testers are possible (§2).
2. Default membership term for external groups (proposed: 30 days, 90 at most), and whether
   internal groups may have no end date.
3. Cost ceiling sizes for above-plan tester grants, per group and per member (rule 2 allows the
   grants; the sizes are the founder's). Complimentary plans are the CEO's alone
   (D-2026-12-10-02) and carry no ceiling (rule 13).
4. The default steps for promotion to GA, and the holdout percentage.
5. The trust thresholds in §4.
6. Whether model A/B between generations is worth keeping a previous model compiled per family
   (`README.md`, family slots).
7. The consent text for external testers, written by Opus from the leaders' published beta terms.
