# Staff control plane: product requirements (deliverable A)

Status: Draft
Owner: Product with web platform
Last updated: 2026-12-10

This is the master list of what the staff control plane must do and how each requirement is
checked. Implementation and QA are held to it.

It follows the core model in `control-plane.md`: layers, precedence and glossary. The companion
documents say how each capability is built:

- `entitlements-architecture.md` (D, G): resolver, entities, groups, complimentary plans, APIs and
  propagation.
- `wallet-and-resets.md` (E): balances, ledger, consumption order, resets and banked resets.
- `testers-and-experiments.md` (F): tester groups, release states, targeting and experiments.
- `control-plane-ui.md` (B, H): screens and performance budgets.
- `staff-roles.md` (C): permission matrix, role limits and approval thresholds.

This file alone owns bulk operations, automation, analytics, audit, security and safeguards.

**Conventions**

- **Priorities.**
  - must: needed before the control plane is called done.
  - should: needed for the founder's full scope.
  - later: recorded, not scheduled.
- **Checks** run on a production-equivalent build with seeded accounts.
- **Consequential change:** a write that changes what an account may do, pay or consume, or what
  staff may do.
- **Approval thresholds and role limits** come from the `staff-roles.md` matrix. This file sets
  none of them; its own numbers are operational targets (retries, retention, lag, performance).
- **Citations.**
  - [E§n] is `docs/research/enterprise-plans-2026-11-29.md`.
  - [A§n] is `admin-controls-delta-2026-12-10.md`.
  - [P§n] is `flags-entitlements-credits-patterns-2026-12-10.md`.

  A leader is cited only where the research marks the behaviour as documented.

## 0. Rules for every requirement (CP-GEN)

**CP-GEN-01 One resolver, enforced on the server** · must · `entitlements-architecture.md`
One server-side resolver decides access for every surface. The console reads the same resolver it
configures.

- Behaviour:
  - Layers are evaluated in the core-model order.
  - Seats, Local and BYOK follow `entitlements-architecture.md` §1.5.
  - Nothing moves Local or BYOK traffic to Managed Cloud.
  - Clients display the answer; they never decide it.
- Story: as the CEO, I change a plan option once and all six apps follow without a release.
- Edge: an old client with a bundled catalog asks for a denied model. The server refuses with a
  reason code.
- Accept:
  1. Each of the six surfaces is refused a denied feature.
  2. A guard shows that no client path grants what the resolver denies.
  3. On a sample of 1,000 accounts, the console's view equals the resolver's.

**CP-GEN-02 Change envelope** · must · `staff-roles.md`
Every consequential change needs four things: step-up, a confirmation naming the consequence, a
reason, and an audit record in the same transaction.

- Behaviour: the confirmation names who is affected, what starts or stops, whether it can be undone,
  and the money involved. Each action belongs to one of the matrix classes 0 to 5.
- Story: as Support, I cannot change an account by a mis-click.
- Edge: step-up expires between preview and confirm. The write is refused, and the preview is kept.
- Accept:
  1. A route-enumerating test shows that every mutating route refuses without step-up.
  2. A failed audit insert rolls the write back.
  3. No mutation fires from `onClick` without `useConfirmAction`.

**CP-GEN-03 What customers see** · must · `wallet-and-resets.md`
Staff actions follow the owner's display rules.

- Behaviour:
  - Usage shows as percent used plus reset time.
  - Credits show only when purchased.
  - Free usage screens show only Upgrade.
  - No staff identity is shown.
  - How granted credits appear is decision D5 in `wallet-and-resets.md`.
- Story: as a customer given a reset, my percentage drops and my reset time stays.
- Edge: an account has both purchased and granted credits. Until D5 is decided, only the purchased
  credits show.
- Accept: after every grant, reset, boost or complimentary action, a pass on all six surfaces finds:
  - no subscription credit figure;
  - nothing on Free usage screens but Upgrade;
  - no staff name.

**CP-GEN-04 Kinds kept apart; complimentary is not revenue** · must · `entitlements-architecture.md`
Each of these pairs is kept as separate records:

- paid and complimentary plans;
- purchased and granted credits;
- credits and banked resets;
- entitlement and release.

Behaviour, story, edge and checks:

- Behaviour: complimentary plans, granted credits, boosts and banked resets write no payment,
  invoice, subscription or revenue row. They make no call to the billing provider.
- Story: as Billing, revenue is only money customers paid.
- Edge: a complimentary plan ends on a paying account. The paid plan stays, with no billing event.
- Accept:
  1. The billing tables are unchanged after each action.
  2. A guard stops billing modules from importing complimentary records.

**CP-GEN-05 Staff never see chat content** · must · `staff-roles.md`
Account views show counts and metadata. They never show conversation, file or memory text.

- Behaviour:
  - Workspace content opens only under the approved support-access grant (D-2026-12-08-08).
  - Any change that widens what staff can read updates the public privacy pages first.
- Story: as a customer, I know staff cannot read my chats.
- Edge: a feedback item quotes a chat. Only roles the matrix lets read feedback see its text;
  cohort, flag and model pages show other roles counts and links only (cross-cutting rule 7).
- Accept:
  1. A guard fails the build if an admin route reads a content table.
  2. Every staff read writes a `data_accessed` record.

**CP-GEN-06 Data, not code** · must · `entitlements-architecture.md`
Routine operations need no deploy, no database edit and no separate admin database. New plans,
providers, models, surfaces and features need no console redesign.

- Behaviour:
  - Console lists render from the registries.
  - Prices, `NEXT_PUBLIC_*` values, schema changes and catalog model ids are never console controls.
  - The console shows each of those with the step that changes it.
- Story: as a Model Administrator, I see a provider added to the catalog on every model screen.
- Edge: a catalog entry has no display name. The console shows its id and a warning.
- Accept:
  1. Fixture entries appear in every list with no console code change.
  2. No console route writes a price.

## 1. Accounts (CP-ACC)

**CP-ACC-01 Account directory** · must · `control-plane-ui.md`
A paged, sortable and searchable list of every account.

- Behaviour:
  - Columns:
    - identity: user id, name, email, created;
    - plan: plan, subscription status and expiry, entitlement summary;
    - programmes: groups, tester groups, experimental features;
    - balances: purchased and granted credits (shown apart), banked resets;
    - usage: percent per bucket, limits, next reset;
    - activity: model preference, connected surfaces with app versions, last active.
  - Search works on id, email or name. Any segment can filter the list.
  - The server strips any field the role may not read.
- Story: as Support, I find the account from a ticket in seconds.
- Edge: an account that has never loaded the app is listed as "incomplete".
- Accept:
  1. Every field matches the resolver.
  2. A role without email access receives no email field.
  3. The list meets CP-NFR-04.

**CP-ACC-02 Account page and history** · must · `control-plane-ui.md`
One page per account, showing:

- settings, entitlements, usage, balances and groups;
- the actions available;
- complete history.

Behaviour, story, edge and checks:

- Behaviour:
  - Each effective value shows its explanation chain, inherited or explicit, and its expiry.
  - History merges staff actions, automation runs, bulk operations, billing events, expiries and the
    customer's own changes. It is filterable and paged without a cap.
- Story: as Support, I can explain why a limit changed last week.
- Edge: the account is in 40 groups. The groups are paged, with conflicts flagged (CP-SAF-04).
- Accept:
  1. Every audit record about the account appears.
  2. The ledgers show all rows, not 50.
  3. Each action enforces its API's permission.
  4. No chat content appears.

**CP-ACC-03 Paid plan change** · should · `entitlements-architecture.md`
Staff can upgrade or downgrade a paid subscription through the billing provider, at list price.

- Behaviour:
  - The provider's proration preview is shown first.
  - A downgrade applies at the end of the period.
  - A customer-request reference is required.
  - App-store subscriptions cannot be changed, and the console says so.
- Story: as Billing, I move a customer who emailed from Premium to Max.
- Edge: the provider times out. The change is marked pending until reconciled and is never written
  locally first.
- Accept:
  1. No local row changes before the provider confirms.
  2. The charge equals the list price.
  3. The capability is gated on OD-01.

**CP-ACC-04 Complimentary plan** · must · `entitlements-architecture.md`
Staff can give any account, paying or not, a plan for a fixed period with no payment.

- Behaviour:
  - The effective plan is the higher of the paid plan and every active complimentary plan. A
    complimentary plan therefore never lowers access.
  - Expiry, reason and source are required.
  - At expiry the account falls back to the higher of what remains, with no one acting.
- Story: as the CEO, I give a paying Basic tester Max for 14 days.
- Edges:
  - Premium given to a Max subscriber is a no-op, and the preview says so.
  - Two plans are active: the higher applies, and the earlier-ending one runs out first.
  - Inside a Team or Enterprise workspace, the request resolves to the seat plan, and the
    complimentary plan does not apply.
  - An account's own Local or BYOK plan wins over a complimentary plan, and no traffic moves to
    Managed Cloud.
- Accept:
  1. CP-GEN-03 and CP-GEN-04 pass.
  2. The underlying plan is served within CP-NFR-02 of expiry.
  3. A plan with no expiry is refused.
  4. Only the CEO sets a complimentary plan directly; Billing and the Tester Manager may propose
     one, which takes effect when the CEO approves it (matrix note 4, D-2026-12-10-02).
  5. Complimentary plans are not budget-limited: they end only at expiry or when the CEO revokes
     them, with notice to the account (cross-cutting rule 13).
  6. An account on its own Local or BYOK plan is refused any Managed Cloud grant: no complimentary
     plan, no model or provider grant, no default Managed Cloud model (cross-cutting rule 11).

**CP-ACC-05 Trial extension and expiry change** · should · `wallet-and-resets.md`
Staff can extend a trial or move a subscription's end date.

- Behaviour:
  - Where the provider supports it, this is a provider call.
  - Where it does not, such as the app stores, the extension is a complimentary period of the trial
    plan.
  - The local date is never edited.
- Story: as Billing, I give seven more trial days after an outage.
- Edge: the trial has already converted, so the request is refused with that reason.
- Accept:
  1. Either the provider shows the new date or a complimentary record exists.
  2. No charge is created or brought forward.

**CP-ACC-06 Suspend, restrict, reactivate** · must · `entitlements-architecture.md`
Staff can suspend an account, restrict named capabilities, or reactivate it.

- Behaviour:
  - Suspension refuses every request and stops background work.
  - Restriction is a set of account-level denials at layer 7, each with a reason and an optional
    expiry. There is no separate "restricted" status (cross-cutting rule 9).
  - Suspension carries a reason and an optional expiry. Suspension and ban stay statuses.
  - A ban reaches the identity provider and needs approval.
  - Restrict and unrestrict are one matrix capability held by the Super Admin and User Management
    (matrix note 23, cross-cutting rule 12).
- Story: as User Management, I restrict API access on an account under abuse review instead of
  suspending it.
- Edge: a suspended account holds a tester grant. It stays suspended (CP-SAF-06).
- Accept:
  1. All six surfaces refuse within CP-NFR-01.
  2. Background tasks stop at their next step.
  3. Every surface shows the suspended state. Web and desktop do; mobile, VS Code and the CLI
     still show only the sentence (row `account-standing` in the surface map).
  4. No grant written by anyone else, a Tester Manager account or group grant included, supersedes
     a deny whose source is a restriction; only a restrict-capability holder can lift it.

**CP-ACC-07 Usage breakdown for customers** · must · `control-plane-ui.md`
Settings > Usage on all six apps shows where the customer's usage went, by app and by category, as
progress bars, within the percent-only rule.

- Behaviour:
  - Plan usage appears as each app's and category's share of what was used, labelled with a percent
    (for example "Web 52%"). It sits beside the bucket's percent used and reset time.
  - Credit amounts are never shown for plan usage.
  - Purchased credits may show amounts and where they went.
  - Free accounts see only Upgrade, with no breakdown, unless OD-08 changes that.
  - The data comes from the same endpoint and category definition as CP-ANL-07.
  - As far as is known, no leader shows usage by app; Claude shows percent per limit. This is
    unverified until checked, and the feature is an improvement on the leaders.
- Story: as a Premium customer, I see that most of my weekly usage went to Deep Research on desktop.
- Edge: the account has no usage yet in the bucket. The app shows an empty state, not 0% bars.
- Accept:
  1. On all six surfaces, a seeded account shows the same shares.
  2. No surface shows a plan-usage credit figure.
  3. Free shows only Upgrade.
  4. Purchased-credit amounts appear only when credits were bought.

## 2. Groups, segments and bulk operations (CP-GRP, CP-BLK)

**CP-GRP-01 Named groups** · must · `testers-and-experiments.md`
Unlimited named groups, with multi-membership and memberships that can expire.

- Behaviour:
  - Each group has a purpose: internal, private beta, experimental, early access, power users,
    external, feature cohort or system.
  - An organisation-bound group holds staff-set Enterprise values.
  - A paused group grants nothing.
  - Adding an account is checked as if each of the group's grants were given to it: the actor
    must hold every capability those grants need, and their value counts toward the approval
    thresholds. Automations and dynamic-group syncs are checked the same way, with the rule's
    creator as the actor (cross-cutting rule 1).
- Story: as a Tester Manager, I create the tester group "Voice beta wave 2" with 300 accounts.
- Edge: an account leaves a group. Its grants from that group stop at the next evaluation, and its
  own grants stay.
- Accept:
  1. Several memberships resolve by precedence.
  2. Ended memberships are ignored by the database clock, with no job needed.
  3. Adding an account to a group that carries a grant the actor lacks is refused.

**CP-GRP-02 Segments** · must · `control-plane-ui.md`
A nested AND and OR filter, saved as a named segment.

- Behaviour:
  - Fields: plan, created range, days inactive, allowance exhausted, usage above X%, model access,
    experiment, trial expired, group, app version, feature state, surface, country, credits and
    banked resets.
  - A segment is evaluated only when staff use it (bulk selection, reports), never per request.
  - A segment never grants. Flags and grants target groups.
- Story: as the CEO, I save "Premium, inactive 30 days".
- Edge: device class is advisory. It may filter or count but never decides entitlement
  (D-2026-12-08-14).
- Accept:
  1. Every founder filter example can be expressed.
  2. The count equals the rows.
  3. Counting meets CP-NFR-04.

**CP-GRP-03 Dynamic groups and custom targeting** · should · `entitlements-architecture.md`
A dynamic group is a group that a scheduled job keeps in step with a segment. A custom targeting
rule is a segment whose synced group a flag or grant targets.

- Behaviour:
  - Each join and leave is a membership row with the source "segment sync".
  - The sync is an automation owned by a role the matrix lets create automations and change group
    membership (User Management or the Super Admin), and every join is checked as rule 1 says.
  - A dynamic group carries no complimentary plan or credits unless an approved ceiling on its
    member count exists.
- Story: as User Management, I keep "heavy users" equal to "usage above 80% for 3 days".
- Edge: the segment suddenly matches 50,000 accounts. The CP-AUT-07 ceiling pauses the sync.
- Accept:
  1. Membership never trails the segment by more than one sync interval.
  2. A sync whose creator lost a needed capability is refused.

**CP-BLK-01 Selection and freezing** · must · this file
A bulk operation acts on a frozen list of account ids.

- Behaviour:
  - Accounts are selected by segment, filter, pasted ids or CSV.
  - A one-time operation, scheduled or immediate, freezes its list, count and hash when it is
    confirmed, so what was approved is what runs. A recurring automation freezes its list at each
    run and records it on that run (cross-cutting rule 3).
  - Rejected alternative: re-evaluating at run time, which would make the preview untrue. A rule
    that must re-evaluate is an automation, and each run freezes its own list.
- Story: as Billing, I grant to exactly the 1,204 accounts I previewed.
- Edge: an account deleted before the run is reported as "skipped: account gone".
- Accept:
  1. The executed set equals the preview.
  2. The audit hash matches the list.
  3. An account outside the actor's scope refuses the whole operation (matrix).

**CP-BLK-02 Preview** · must · this file
The preview shows what will change before anything runs.

- Behaviour: it shows:
  - the count of accounts affected;
  - exclusions with reasons (staff, suspended, no-op, conflict, limit);
  - before and after for 20 samples and for any account searched;
  - totals of credits, complimentary account-days, banked resets and estimated inference cost;
  - any approval threshold met.
- Story: as the CEO, I see the reach and worst-case cost of a reset before confirming.
- Edge: crossing a threshold turns the operation into an approval request.
- Accept:
  1. With no changes in between, the preview totals equal the executed totals.
  2. Excluded accounts are never touched.
  3. The preview appears within 2 s.

**CP-BLK-03 Dry run** · must · this file
A dry run evaluates every account and writes nothing.

- Behaviour: it produces a downloadable result per account: apply, skip or fail, with a reason.
- Story: as the CEO, I test a model-permission change on all Team accounts first.
- Edge: at 100,000 accounts it runs as a background job with progress shown.
- Accept:
  1. Only the job record is written.
  2. The real run matches the dry run for every account that did not change.

**CP-BLK-04 Execution** · must · this file
Execution is idempotent and transactional per account, observable and cancellable.

- Behaviour:
  - Every per-account effect uses the key `job:<operation id>:<account id>:<action>`
    (cross-cutting rule 5).
  - Each change commits together with its audit record.
  - Each account is checked against the version seen at preview. A changed account is skipped as
    "changed since preview".
  - Processing runs in rate-limited chunks, with progress shown.
  - Cancel stops the remaining accounts. Accounts already processed can be compensated.
- Story: as Billing, I stop a grant that has the wrong amount.
- Edge: a worker crashes mid-chunk. On resume, no account is applied twice.
- Accept:
  1. A fault-injected replay has no second effect.
  2. Two operations on one account are serialised.
  3. Execution meets CP-NFR-05.

**CP-BLK-05 Partial failure and retry** · must · this file
Every operation produces a result per account, and only failures are retried.

- Behaviour:
  - Each account ends as applied, skipped (with a reason), failed (with an error) or cancelled.
  - A retry is a new attempt of the same operation over the failed accounts. It reuses their
    per-account keys, so an account that committed before a timeout is never granted twice.
- Story: as Billing, I retry the 12 accounts that hit a provider timeout.
- Edge: an account fixed by hand is skipped by the version check.
- Accept:
  1. The outcomes add up to the number selected.
  2. A retry never touches an applied account, including one that committed just before a timeout.
  3. The report can be downloaded.

**CP-BLK-06 Scheduling** · must · this file
An operation can run at an exact date, time and time zone.

- Behaviour:
  - A queue shows each operation's owner, time and frozen count.
  - An operation can be edited or cancelled until it starts.
  - Approval must finish before the start; otherwise the run is skipped and the owner told.
  - Recurring work is an automation.
- Story: as the CEO, I schedule a 09:00 New York launch grant.
- Edge: a time inside a daylight-saving gap runs at the next valid instant.
- Accept:
  1. The run starts within 60 s of its time.
  2. A restart or deploy neither skips nor repeats it.

**CP-BLK-07 Compensation and rollback** · must · this file
A finished operation, or any high-impact action in the audit log, can be reversed by a compensating
operation.

- Behaviour:
  - Compensation revokes unspent grants and banked resets, removes added memberships, ends
    complimentary plans, and restores old values where nothing has changed since.
  - Value already consumed is reported, not recovered.
- Story: as Billing, I reverse yesterday's mistaken grant.
- Edge: part of the grant has been spent. Only the remainder is revoked.
- Accept:
  1. Compensation follows CP-BLK-01 to CP-BLK-05.
  2. Its records link to the original operation.

**CP-BLK-08 Bulk action catalogue** · must · `control-plane-ui.md`
The actions available on a selection.

- Behaviour:
  - The actions:
    - reset usage;
    - boost;
    - grant credits or banked resets;
    - grant a complimentary plan;
    - change a paid plan (CP-ACC-03);
    - extend a trial;
    - feature on or off;
    - model permissions and limits;
    - add or remove group membership;
    - suspend, restrict, or revoke sessions.
  - Each action declares its permission, limit, money involved and compensation.
- Story: as the CEO, I turn on a feature for a segment in one operation.
- Edge: an action with no compensation needs a typed phrase.
- Accept: every action passes CP-BLK-01 to CP-BLK-07, with no bypass.

## 3. Plans and entitlements (CP-ENT)

**CP-ENT-01 Entitlement matrix** · must · `entitlements-architecture.md`
One matrix of plans against features, models, providers, limits, buckets and overage rules. It is
kept apart from how plans are presented.

- Behaviour: each cell shows the default and any override. Pricing-page text never decides
  eligibility.
- Story: as the CEO, I see in one screen what Premium includes.
- Edge: a feature with no plan values shows "not set" and resolves to off.
- Accept:
  1. Each cell equals the resolver's answer for a new account on that plan.
  2. No frontend holds an eligibility list (guard).

**CP-ENT-02 Plan overrides** · must · `entitlements-architecture.md`
Only the Super Admin changes plan values (layer 5).

- Behaviour:
  - Overrides turn options on or off and change limits.
  - The preview counts affected accounts and warns where a value departs from the pricing or help
    pages.
  - Giving a whole plan more than its default stays a founder decision (`entitlements-architecture.md`
    §9.1 decision 3). Account and group grants above the plan belong to CP-ENT-03.
- Story: as the CEO, I turn off video generation for Basic during a shortage.
- Edge: a limit lowered below current usage keeps that usage and blocks new use.
- Accept:
  1. The change reaches every account on the plan within CP-NFR-02.
  2. Rollback creates a new version.

**CP-ENT-03 Group and account grants and denials** · must · `entitlements-architecture.md`
Grants and denials on a group (layer 6) or an account (layer 7). They cover features, models, the
default model, limits and quotas.

- Behaviour:
  - Each needs a reason and an actor.
  - A temporary one needs an expiry.
  - A permanent one needs a higher permission and is listed separately.
  - Where two groups set different values for one limit, the lower applies.
  - Grants above the plan default (a model the plan lacks, a higher limit) are allowed early. They
    need an expiry and stay under a cost ceiling that admission charges against (cross-cutting
    rule 2). Only the ceiling's size is a founder decision.
  - Who may grant what follows the matrix.
- Story: as the CEO, I raise one account's upload limit for a week.
- Edge: a grant on a killed feature is saved and marked "no effect while killed".
- Accept:
  1. A combination fixture resolves exactly as the precedence table says.
  2. An expiry takes effect when the grant is read.
  3. An above-plan grant without an expiry is refused; one past its ceiling stops admitting.

**CP-ENT-04 Effective-access explanation and test** · must · `entitlements-architecture.md`
Every effective value shows its chain of layers. A test answers "can X use Y on surface Z, and
why".

- Behaviour:
  - The answer includes denials from layers 1 to 3 and 8.
  - Each value is marked inherited or explicit.
  - ChatGPT Enterprise documents a similar Models "Test" tool [E§4].
- Story: as Support, I answer "why can't I see this model?" without engineering help.
- Edge: a workspace admin has narrowed access. The explanation shows layer 8.
- Accept: on every fixture, the explanation equals the resolver's chain.

**CP-ENT-05 Overage, trials and Enterprise values** · should · `entitlements-architecture.md`
Plan settings for overage and alerts, a read-only trial policy, and Enterprise contract values.

- Behaviour:
  - Alerts and hard limits are separate, as on OpenAI's platform [A§1].
  - Trial length belongs to billing.
  - Enterprise values live on the organisation-bound group.
- Story: as the CEO, I see each plan's overage rule in one place.
- Edge: a contract limit above Max lives on the organisation's group.
- Accept: changing a plan's overage setting changes admission in a test.

## 4. Credits and wallet (CP-CRD)

Semantics, consumption order, locking and reconciliation are in `wallet-and-resets.md`.

**CP-CRD-01 Grant, adjust, revoke** · must · `wallet-and-resets.md`
Credits can be granted, adjusted or revoked without changing the subscription.

- Behaviour:
  - Categories: `promotional`, `tester`, `compensation` and `referral`.
  - Each grant records amount, category, reason, actor, times, expiry, usage categories and
    remaining balance.
  - A grant can be individual, bulk, scheduled or recurring.
  - Revoking takes only the unspent remainder.
  - Expiry defaults are decisions D3 and D4 in `wallet-and-resets.md`.
- Story: as Support, I give $10 compensation for a failed generation.
- Edges:
  - A grant over the role's limit becomes an approval request.
  - Revoking a fully spent grant reports zero.
- Accept:
  1. CP-GEN-03 and CP-GEN-04 pass.
  2. Every field is in the ledger.
  3. No lot goes negative.

**CP-CRD-02 Ledger and no double spending** · must · `wallet-and-resets.md`
An append-only ledger. Every consumption names the lot it drew from.

- Behaviour:
  - Expiry, revocation, adjustment and refund are new entries, never edits [P§2].
  - The ledger balance and the available balance are shown separately.
  - No balance goes below zero.
- Story: as Billing, I trace a $50 balance to its grants and uses.
- Edge: 100 parallel requests hit a small balance. Nothing is lost, doubled or negative.
- Accept:
  1. No connection updates or deletes an entry.
  2. A nightly check confirms the sums match.
  3. The parallel test passes.

**CP-CRD-03 Credit programmes** · should · `wallet-and-resets.md`
Promotional, referral and tester programmes grant credits by rule under a budget ceiling.

- Behaviour: each grant is committed against the ceiling at the moment it is made.
- Story: as the CEO, I run "$5 per referral, at most $2,000 this month".
- Edge: at the ceiling, the remaining accounts are skipped as "budget exhausted".
- Accept: under concurrency, the committed total never exceeds the ceiling.

## 5. Resets and allowances (CP-RST)

Buckets are `session`, `weekly`, `weeklyFlagship` and `period`. Policies, the scheduler and banked
resets are defined in `wallet-and-resets.md`.

**CP-RST-01 Manual resets** · must · `wallet-and-resets.md`
Reset chosen buckets for one account, in bulk, or in an emergency.

- Behaviour:
  - On a rolling bucket, a reset stops earlier usage from counting; it does not erase it
    (migration 0396).
  - A reset never moves the next scheduled reset.
  - An emergency reset is the Super Admin's alone (CP-SAF-09).
- Story: as Support, I reset a weekly bucket that an incident used up.
- Edge: two staff reset at once. One reset is recorded; the other gets "already reset".
- Accept:
  1. The percentage drops and the reset time is unchanged.
  2. Editing a limit never resets counted usage [A§1].

**CP-RST-02 Reset policies** · must · `wallet-and-resets.md`
Scheduled, recurring, custom-interval, subscription-cycle and calendar resets.

- Behaviour:
  - A policy targets an account, group, plan list or frozen segment, in an IANA time zone.
  - Examples: Premium every 30 days; testers every 7 days; a group every Monday; eligible accounts
    only.
- Story: as a Tester Manager, I reset testers every Monday at 09:00.
  - Per account and bucket, at most one recurring policy is effective. The most specific wins:
    account, then group, then plan. A tie between two groups is refused at save as a conflict.
  - One-off resets, boosts and grants add to the schedule and never displace it.
  - A reset policy is a kind of automation and runs on the one scheduler (CP-AUT-03).
- Edge: an account has a plan policy and a group policy for the weekly bucket. Only the group policy
  runs, and the console shows the plan policy as overridden.
- Accept:
  1. With the clock advanced, each schedule type fires once per occurrence.
  2. An account never receives two recurring resets for one bucket from different policies.

**CP-RST-03 Allowance boosts** · must · `wallet-and-resets.md`
One-time, promotional, tester and threshold-triggered extra allowance, applied as a boost that does
not move the schedule.

- Behaviour: a boost raises a bucket's ceiling for a stated period. It is neither a reset nor a
  credit.
- Story: as the CEO, I boost accounts at 100% by 20% until Sunday.
- Edge: the bucket resets during a boost. E defines the outcome, and the preview shows it.
- Accept: the next-reset time is unchanged.

**CP-RST-04 Banked resets and interactions** · must · `wallet-and-resets.md`
A separate ledger of countable resets, with one rule for how it interacts with subscription resets,
policies, boosts and credits.

- Behaviour:
  - Banked resets are granted or accrue from unused scheduled resets.
  - Each category has its own cap and expiry.
  - Use is manual, or automatic if the account opts in. History is kept.
  - Credits and banked resets live in separate tables with separate units; no table holds both
    (cross-cutting rule 4). Banked resets are never shown as credits.
  - No vendor read documents an equivalent [P§3], and the leaders' carry-over of unused allowance
    is unknown [A§1]; this is our design.
- Story: as Support, I explain what happens to banked resets on a downgrade.
- Edge: a reset is used at the instant it expires. Whichever commits first wins.
- Accept:
  1. No table is shared with credits.
  2. Cap and expiry hold under concurrency.
  3. A table-driven test covers every pair of mechanisms.
  4. Defaults follow decisions D1, D2, D6 and D8 in `wallet-and-resets.md`.

## 6. Testers (CP-TST)

**CP-TST-01 Tester programmes** · must · `testers-and-experiments.md`
Tester groups are groups. External testers join by invitation with consent and leave in one step.

- Behaviour: one experimental feature never implies another.
- Story: as a Tester Manager, I run separate voice and agents cohorts.
- Edge: an account in both cohorts gets both sets, nothing more.
- Accept:
  1. Membership alone grants nothing.
  2. Leaving works on every surface.

**CP-TST-02 Tester packages** · must · `testers-and-experiments.md`
A group can carry a self-reverting package: a complimentary plan, credits, raised limits and preview
models.

- Behaviour:
  - The plan follows the higher-of rule in CP-ACC-04.
  - Each part ends with the membership or the package.
  - Limits and models above the plan are allowed with an expiry and under the cost ceiling that
    admission charges against (cross-cutting rule 2). Only the ceiling's size is a founder decision
    (`testers-and-experiments.md`, owner decision 3).
- Story: as the CEO, I give 50 external testers Max, $20 and a preview model for 14 days.
- Edge: a paying Max member gets no plan change. The other parts still apply.
- Accept:
  1. Every part reverts within CP-NFR-02.
  2. CP-GEN-04 passes.
  3. Tester Manager grants follow matrix note 5.

**CP-TST-03 Cohort monitoring and feedback** · should · `testers-and-experiments.md`
Per cohort: features, active testers, adoption, usage, errors, feedback, bugs, app versions,
experiment participation and expiry.

- Behaviour: feedback sent while a flag is on records the flag and the group.
- Story: as a Tester Manager, I see that 40% never opened the feature.
- Edge: a tester without analytics consent is counted in usage but not in consented events.
- Accept:
  1. Every metric states its source and freshness.
  2. Feedback shows its feature and cohort.

## 7. Feature flags and releases (CP-FLG)

**CP-FLG-01 Feature registry** · must · `testers-and-experiments.md`
Every feature has one registry entry.

- Behaviour:
  - Each entry holds:
    - name, id, description and owner;
    - development and production status;
    - whether it is experimental or stable;
    - surfaces, eligible plans and allowed groups;
    - allow and deny lists;
    - percentage, schedule and expiry;
    - dependencies, version compatibility and history.
  - The registry covers chat, models, agents, browser automation, connectors, code execution,
    desktop, mobile, UI, memory and workflows.
- Story: as a Release Manager, I see every feature's state in one table.
- Edge: a flag with dependants cannot be deleted, as in LaunchDarkly [P§1].
- Accept: every feature a surface checks is registered (guard).

**CP-FLG-02 Release states** · must · `testers-and-experiments.md`
The states are disabled, internal only, alpha, private beta, public beta, gradual rollout, GA and
deprecated.

- Behaviour: each state is computed from the existing maturity, availability and channel fields.
- Story: as a Release Manager, I move a feature from private to public beta.
- Edge: an external alpha needs the vocabulary change that `testers-and-experiments.md` asks the founder for.
- Accept: an illegal transition is refused, and the allowed next states are listed.

**CP-FLG-03 Targeting and preview** · must · `testers-and-experiments.md`
Release to accounts, groups, plans, surfaces, app versions and a stable percentage, with allow and
deny lists, a schedule and an expiry. A segment is reached only through a synced group.

- Behaviour:
  - "Off except testers" is a standard shape.
  - A premium plan never implies a release.
  - A Basic tester can receive an "any plan" feature.
  - A preview shows who gains and who loses access.
- Story: as a Release Manager, I release to "power users" and 5% of Premium.
- Edge: raising the percentage keeps buckets sticky.
- Accept:
  1. Moving from 5% to 10% keeps the first 5%.
  2. An untargeted premium account gets nothing.
  3. The preview equals post-save evaluation.

**CP-FLG-04 Kill switches** · must · `testers-and-experiments.md`
Kill switches per feature, model, provider and capability, at layer 1.

- Behaviour: typed phrase and step-up, with no approval wait. Each use is reviewed afterwards, as
  Unleash logs its bypass [P§1].
- Story: as a Platform Administrator, I kill browser automation during an incident.
- Edge: a tester's grant does not survive the kill.
- Accept: the kill holds on every surface within CP-NFR-01.

**CP-FLG-05 Versions, schedules, rollback, change requests** · must · `testers-and-experiments.md`
Every flag edit is a version that can be scheduled, reviewed and rolled back.

- Behaviour:
  - Rollback creates a new version.
  - LaunchDarkly keeps 30 days [P§1]; we keep every version.
  - The author cannot approve their own change, as in GrowthBook [P§1].
- Story: as a Release Manager, I roll back last night's change.
- Edge: of two simultaneous saves, the second is refused and shown a diff.
- Accept:
  1. History lists every version with its actor and diff.
  2. Scheduled edits apply within 60 s.

**CP-FLG-06 Experiments and exposure** · should · `testers-and-experiments.md`
Console-created experiments with assignment, exposure and results.

- Behaviour:
  - Exposure is recorded when the account meets the thing being tested (the registry's exposure
    event), never on evaluation or assignment, deduplicated per account and arm per day.
    LaunchDarkly counts at evaluation [P§1]; we do not, so unseen accounts do not dilute results.
  - Override, staff and test accounts are excluded, as Statsig excludes override lists [P§1].
- Story: as the CEO, I compare two default models for new Free accounts.
- Edge: an account that is assigned but never served has no exposure.
- Accept: each served variant writes exactly one exposure row.

## 8. Models and providers (CP-MOD)

**CP-MOD-01 Registry view** · must · `entitlements-architecture.md`
Providers, models, versions and previews come from the catalog, which stays the ceiling.

- Behaviour:
  - Each model shows its provider, routes and status.
  - No console control adds a model id.
- Story: as a Model Administrator, I review every model and its routes.
- Edge: a catalogued model with no route shows "unroutable".
- Accept: CP-GEN-06 check 1 passes.

**CP-MOD-02 Model access and defaults** · must · `entitlements-architecture.md`
Staff can:

- turn a model on or off globally;
- allow it per plan, group or account;
- restrict it per account;
- set picker visibility and experiment availability;
- set a default per plan, group or account.

Behaviour, story, edge and checks:

- Behaviour:
  - The account override is shown beside the plan result. Neither leader offers per-user overrides
    [A§5].
  - Account and group grants above the plan are allowed with an expiry and under the cost ceiling
    (cross-cutting rule 2); only the ceiling's size is a founder decision.
  - Plan-level changes are the Super Admin's; staging is the Model Administrator's (matrix note 9).
  - A user's own default wins where users choose.
- Story: as the CEO, I give a Basic tester a preview model for 14 days.
- Edge: if the model is released only to another cohort, the grant shows "no effect until released".
- Accept:
  1. The six pickers match the resolver within CP-NFR-03.
  2. New chats open on the resolved default.
  3. A Local or BYOK account is refused any Managed Cloud model, provider or default grant
     (cross-cutting rule 11).

**CP-MOD-03 Model quotas, rate limits, effort** · must · `entitlements-architecture.md`
Per-model quotas and rate limits per plan, group and account, plus a maximum effort or reasoning
level.

- Behaviour: both leaders document per-model limits and effort caps [E§4][A§1].
- Story: as the CEO, I cap the flagship model at medium effort on Basic.
- Edge: an account quota above the plan's is allowed with an expiry and under the cost ceiling
  (cross-cutting rule 2).
- Accept: going over the quota refuses only that model and names the reset time.

**CP-MOD-04 Fallbacks and cohort tests** · should · `testers-and-experiments.md`
Fallback models, and cohorts that test different models.

- Behaviour: routing to everyone or promoting a family slot needs approval (matrix note 9).
- Story: as a Model Administrator, I stage a model to the staff cohort.
- Edge: if the fallback is also down, the request is refused with a reason. It never moves silently
  to a third model.
- Accept: a forced failure serves the fallback and records that it did.

**CP-MOD-05 Effective model access** · must · `entitlements-architecture.md`
For any account, each model is shown allowed or denied, with its reason: plan, group, tester grant,
override, release or kill switch.

- Behaviour: when several reasons apply, they are listed in precedence order.
- Story: as Support, I see that a group denial hides a model.
- Edge: a model killed after the page loaded shows the kill on refresh.
- Accept: the list matches the resolver on every fixture.

**CP-MOD-06 Provider, gateway, region, local** · should · `entitlements-architecture.md`
Access can be restricted by provider, gateway, region and local inference, not only by model.

- Behaviour: the trust boundaries in AGENTS.md §6 hold.
- Story: as the CEO, I block one gateway for every plan.
- Edge: a model served only by the blocked provider is denied.
- Accept: a provider denial removes every model that depends on that provider alone.

## 9. Admin roles and approvals (CP-ROL)

**CP-ROL-01 Role catalogue and permissions** · must · `staff-roles.md`
Ten built-in roles:

- Super Admin;
- Platform Administrator;
- User Management Administrator;
- Billing Administrator;
- Tester Manager;
- Feature Release Manager;
- Model Administrator;
- Support Administrator;
- Analytics Viewer;
- Read-only Auditor.

Behaviour, story, edge and checks:

- Behaviour:
  - Permissions are per resource and action: view, create, modify, grant, revoke, reset, upgrade,
    export and delete.
  - Limits apply where money or usage moves.
  - Today's six roles map into the ten.
- Story: as the CEO, I give an engineer Feature Release Manager only.
- Edge: today's `engineering` holders keep their powers through a bundle role.
- Accept: a route test covers every role against every route. A missing permission returns 404.

**CP-ROL-02 Custom roles, assignments, deny, scope** · should · `staff-roles.md`
Custom roles, several assignments per person, inheritance, staff groups, deny, scopes and expiry, as
the matrix defines them.

- Behaviour:
  - Deny wins. In ChatGPT a granting role wins instead [A§5].
  - The staff page shows each permission as granted directly, inherited (from which role or
    group) or denied.
  - The console warns when a role can edit roles, as Claude advises [A§2].
- Story: as the CEO, I scope Support to EU Team accounts.
- Edge: an action outside scope returns 404.
- Accept:
  1. Scope and deny fixtures match the matrix.
  2. A revoked or expired assignment is refused on the next request.

**CP-ROL-03 Approvals** · must · `staff-roles.md`
A second-approver request for the actions and thresholds in the matrix's approvals table.

- Behaviour:
  - An approval is bound to the payload hash.
  - The requester cannot approve their own request.
  - Requests expire after 24 or 72 hours, per the matrix.
  - A request is refused if its target has changed.
  - Emergency stops never wait.
  - When the CEO acts alone, the record is marked `sole_approver`, and bulk or global actions get a
    10-minute hold.
  - Neither leader documents approval of role changes [A§2].
- Story: as Billing, I request a $2,000 grant and the CEO approves it.
- Edge: the approver narrows the amount. The requester confirms the new payload.
- Accept: nothing that needs approval runs without either another person's approval or a
  `sole_approver` record.

**CP-ROL-04 Staff access review** · should · `staff-roles.md`
A quarterly list of staff, their roles and when each role was last used.

- Behaviour: every role grant and revocation is audited and appears in the review.
- Story: as the CEO, I see who has not used Billing powers in 90 days.
- Edge: an assignment that expires mid-session is refused on the next request.
- Accept: the review shows every assignment and its last use.

## 10. Analytics (CP-ANL)

**CP-ANL-01 Metric catalogue** · must · this file
The metrics:

- accounts, and active users (daily, weekly, monthly);
- plan distribution;
- consumption by user, model, provider and surface;
- credit distribution and use;
- reset use and banked-reset balances;
- tester participation and experimental adoption;
- model failures and fallback frequency;
- estimated inference cost;
- subscription revenue;
- complimentary entitlements;
- accounts near their limits.

Behaviour, story, edge and checks:

- Behaviour: each metric has a definition, a source and an owner.
- Story: as the CEO, I compare this week with last week on one screen.
- Edge: if a source is down, the metric shows "unavailable" with the time of its last good value,
  never zero.
- Accept: each metric shows its definition and reconciles to its source on seeded data.

**CP-ANL-02 Dimensions, comparisons, saved views** · must · this file
Cut any metric by account, group, segment, plan, surface, country, app version, model, provider and date, and drill down to rows. Compare periods,
chart the results and save views.

- Behaviour: buckets are in UTC and labelled. OpenAI offers minute, hour and day buckets [A§3].
- Story: as an Analytics Viewer, I save "Free usage by surface, last 8 weeks".
- Edge: past 50 values, the rest are grouped as "other".
- Accept: any dimension sums to the total.

**CP-ANL-03 Money apart; staff and tests excluded** · must · this file
Paid usage, promotional credits, complimentary access and actual revenue are separate series. Staff,
test and internal accounts are excluded by default.

- Behaviour:
  - Revenue is what billing records show was charged. It is never price times subscribers, which
    closes STAFF-CONSOLE-MONEY-MISMATCH-01.
  - Complimentary access is reported as cost and account-days.
  - A toggle includes staff and test accounts.
- Story: as Billing, I see the inference testers received this month.
- Edge: a refund reduces revenue in the month it is made.
- Accept:
  1. Overview revenue equals revenue on the money screen.
  2. A seeded staff account appears only when the toggle is on.

**CP-ANL-04 Freshness and privacy** · must · this file
Every view shows its refresh time and lag. No view contains chat content.

- Behaviour:
  - Operational data lags 15 minutes at most; money lags 24 hours at most (Claude publishes up to 24
    hours for cost [A§3]).
  - Metrics built from consented analytics are labelled.
- Story: as an Analytics Viewer, I know whether today's figure is final.
- Edge: a failed refresh keeps the old data and shows a warning.
- Accept:
  1. Every view shows "refreshed at".
  2. A guard confirms no analytics query reads content tables.

**CP-ANL-05 Reports and export** · should · this file
Download any view, and schedule reports to staff.

- Behaviour: exports that include email follow matrix note 2 and are audited.
- Story: as Billing, I get the complimentary-cost report on the 1st of each month.
- Edge: an export over the row limit is split or refused, with the reason given.
- Accept: the export equals the rows on screen.

**CP-ANL-06 Accounts that cost more than they pay** · must · this file
For every account, the console compares revenue received with provider cost over the calendar month
and the trailing 30 days. It flags each loss or thin margin.

- Behaviour:
  - Revenue is the amount actually charged, minus refunds:
    - yearly plans count one twelfth per month;
    - store purchases count net of the store's fee where known;
    - purchased credits count when they are charged;
    - complimentary plans earn nothing.
  - Cost comes from `provider_cost_events`: inference, search, media, sandbox and voice. It uses the
    reported cost where present, otherwise the estimate, and labels which one it used.
  - An account is flagged when cost exceeds revenue, or when margin falls below the margin threshold
    (OD-06).
  - A Free account is flagged above the monthly Free cost ceiling (OD-07). Both values are settings in
    the registry.
  - An account on a complimentary plan appears as "complimentary cost", never as a loss.
  - Staff and test accounts are excluded.
  - Home shows a needs-attention item with the count.
  - Revenue and costs shows "Accounts costing more than they pay", with these columns: account, plan,
    paid, cost, margin, top model, top app, trend, and a link to the account.
  - An optional daily digest goes to the CEO. It is a setting, and it goes to staff only.
  - No penalty is automatic. Staff act through the normal controls, and an automation acts only if
    the owner creates one.
- Depends on STAFF-CONSOLE-MONEY-MISMATCH-01 (revenue basis). Until that is fixed, the list is labelled
  provisional.
- Story: as the CEO, I see each morning which accounts lost us money yesterday, and why.
- Edge cases:
  - A mid-period upgrade or downgrade prorates revenue by the days on each plan.
  - Refunds and disputes reduce revenue in the month they occur. An open dispute is marked.
  - Unused purchased credits count as revenue when charged. Their later use adds cost.
  - When estimated and reported cost both exist, the reported one wins and the row says so.
  - Currencies convert at the charge-date rate recorded by billing.
  - A seated Team member is credited with one seat's share of the workspace revenue.
- Accept:
  1. On seeded accounts, paid, cost and margin each reconcile to billing records and to
     `provider_cost_events`.
  2. A seeded loss-making account appears in the list and in the Home count. A complimentary
     account appears only as complimentary cost.
  3. Changing the threshold setting changes the list within one refresh.
  4. The digest goes only to staff and only while the setting is on.

**CP-ANL-07 Usage by app and category (staff view)** · must · this file
The account page's Usage tab breaks usage down by app and by category, shown as progress bars.

- Behaviour:
  - Apps: web, desktop, mobile, Chrome, VS Code, CLI and API.
  - Categories: chat by model or model class, images, video, search, code and sandbox, voice, Deep
    Research, agents and Work, and background or scheduled runs.
  - The breakdown is shown per bucket (`session`, `weekly`, `period`) and for any date range.
  - Each bar shows the amount, provider cost and share of the total, and drills down to the day.
  - One server endpoint and one shared category definition serve this view and CP-ACC-07.
  - Data health: every cost event must carry `surface` and `feature`. The console reports the share
    of events missing either, and the writers that leave them empty are defects.
- Story: as Support, I see that a customer's weekly bucket went 70% to video on mobile.
- Edge: events with no surface or feature appear as an "Unattributed" bar, never dropped. Their share
  counts in the data-health number.
- Accept:
  1. Bar totals equal the bucket's total for the same range.
  2. Drill-down sums match the parent bar.
  3. A seeded event without a surface appears under "Unattributed" and raises the data-health share.

**CP-ANL-08 Business overview** · must · this file
One view of accounts, active and paying accounts, revenue, provider and infrastructure cost,
margin, conversion, retention, churn, and the count from CP-ANL-06.

- Behaviour: every figure follows CP-ANL-03 and CP-ANL-17; margin uses revenue received, not plan
  price.
- Story: as the CEO, I see this month's margin and churn beside last month's.
- Edge: infrastructure cost not yet imported (CP-ANL-13) makes margin "provider cost only",
  labelled as such.
- Accept: each figure reconciles to its source on seeded data, and conversion and churn match a
  hand count on a fixture cohort.

**CP-ANL-09 Feature adoption and quality** · must · this file
Per feature: adoption, engagement, a funnel, retention, and errors. The features are chat,
projects, files, memory, artifacts, AGI Code, agents and Work, Deep Research, images, video, voice,
search, connectors, skills, plugins, scheduled tasks, and browser and computer use.

- Behaviour: each feature view splits by plan, app, country, version and cohort. Feature usage
  comes from `product_analytics_events` (consented, labelled), and volume from cost events.
- Story: as a Feature Release Manager, I see that voice is adopted on mobile but not on desktop.
- Edge: a feature with no consented events shows its volume from cost events and "adoption
  unavailable", never zero.
- Accept: every feature in the registry (CP-FLG-01) has a view, and its funnel steps sum
  consistently on seeded events.

**CP-ANL-10 Per-app health and versions** · must · this file
Per app (web, desktop, mobile, Chrome, VS Code, CLI, API): daily, weekly and monthly active,
sessions, app versions in use, the share on outdated versions, crash-free rate and error rate.

- Behaviour: "outdated" means below the minimum or recommended version in CP-OPS-02. Crash and error
  rates come from the crash and error reports each app already sends, under its consent rules.
- Story: as a Platform Administrator, I see that 18% of desktop users run a version below the minimum.
- Edge: an app with no crash reporter shows crash-free rate as unavailable for that app.
- Accept: per-app active counts sum to the product total without double counting multi-app accounts,
  shown separately as "used more than one app".

**CP-ANL-11 Model quality and latency** · must · this file
Per model and provider: error rate, time to first token, total latency, fallbacks, refusals,
regenerate rate, thumbs up and down, and cost per turn; and Auto's decisions with their quality
checks.

- Behaviour: latency shows p50, p95 and p99; thumbs and regenerations are counts, never message text.
- Story: as a Model Administrator, I see a provider's time to first token double after a route change.
- Edge: a model with fewer than 100 turns in the range shows its figures marked "low volume".
- Accept: on seeded turns, every figure reconciles to the turn and cost records.

**CP-ANL-12 Reliability and SLOs** · must · this file
API error rate per route, SLOs with error budgets, incidents, background job and cron health, and
queue depth.

- Behaviour: SLO targets are settings. A budget burning faster than its alert rate raises a
  CP-ANL-16 alert. Job health reads `apps/web/lib/jobs`.
- Story: as a Platform Administrator, I see the chat route's error budget half spent by mid-month.
- Edge: a route with no traffic in the window shows "no data", not 100%.
- Accept: an injected failing route and a stuck job each appear within 5 minutes.

**CP-ANL-13 Infrastructure cost import** · should · this file
Hosting, database, storage, bandwidth, sandbox, and search and media API costs are imported from
each vendor's billing. This is a data-source gap today.

- Behaviour:
  - One importer per vendor, run daily on the job system.
  - Each import records its source, period and import time.
  - Read-only vendor billing access only; no vendor secret is ever shown.
- Story: as Billing, I see total cost, not only inference, for the month.
- Edge: a vendor's import fails. The figure shows the last import date and a warning, never zero.
- Accept: each imported monthly total equals the vendor's invoice for that month.

**CP-ANL-14 Support and trust** · should · this file
Tickets, first-response and resolution times, satisfaction, abuse reports, privacy requests and
security events.

- Behaviour: these are counts and times only. Ticket and feedback text stays with the roles that
  read it (cross-cutting rule 7).
- Story: as the CEO, I see median first-response time by week.
- Edge: a privacy request is counted, but its subject is never shown outside the privacy queue.
- Accept: the counts match the queues, and no text field is returned to an analytics role.

**CP-ANL-15 Growth** · should · this file
Acquisition sources, campaigns, store installs from the App Store Connect and Play Console APIs, and
referrals.

- Behaviour: store figures carry their source and lag; referrals come from the referral ledger.
- Story: as an Analytics Viewer, I compare installs with sign-ups per week.
- Edge: a store API is unreachable. The view shows the last good pull and its date.
- Accept: imported install counts equal the store consoles for a sampled week.

**CP-ANL-16 Metric alerts** · must · this file
A threshold on any metric, shown on Home and in the digest. CP-ANL-06 is one instance.

- Behaviour:
  - An alert has a metric, filters, comparison, threshold, window, owner and recipients (staff
    only).
  - Each alert is a setting, audited, and visible only to roles that may read its metric.
- Story: as the CEO, I am alerted when Free cost per active account rises 20% week on week.
- Edge: a metric source is unavailable. The alert reports "no data", never a false clear.
- Accept: a seeded breach shows on Home within one refresh and in the next digest, once.

**CP-ANL-17 Data ownership** · must · this file
Our database is the system of record for business numbers. `product_analytics_events` holds feature
usage, with the 0473 client dimensions. Cost events hold cost.

- Behaviour: PostHog is for deep exploration only. The console shows core metrics from our own data
  and links to PostHog. It never rebuilds PostHog and never takes a business number from it.
- Story: as Billing, I know revenue on the console cannot come from a sampled analytics tool.
- Edge: PostHog is down or not integrated. Every console metric still works, and only the links
  fail.
- Accept: a guard finds no business metric reading the PostHog API.

## 11. Audit (CP-AUD)

**CP-AUD-01 Structured record** · must · this file
Each record holds:

- id and database time;
- actor: staff id with role and scope, automation rule and version, or system job;
- action;
- target kind and id;
- old and new values;
- reason;
- result: applied, refused or failed;
- request, step-up and approval ids;
- bulk operation or automation run.

Behaviour, story, edge and checks:

- Behaviour: refusals are recorded too.
- Story: as an Auditor, I can answer who gave this account Max, when, why, and who approved it.
- Edge: a system expiry is recorded with a system actor.
- Accept: a write missing a required field is rejected.

**CP-AUD-02 Coverage** · must · this file
Every consequential change writes a record. This covers changes to:

- subscriptions and complimentary plans;
- credits;
- resets, boosts and banked resets;
- groups and testers;
- feature and model access;
- restrictions and suspensions;
- sessions;
- staff roles and limits;
- settings and flags;
- automations and bulk operations.

Staff reads of account data are recorded too.

- Behaviour: the record is written in the change's transaction.
- Story: as an Auditor, I know no account changes without a trace.
- Edge: read-only access to account data still writes `data_accessed`.
- Accept: a route test fails any mutating route that writes no audit record.

**CP-AUD-03 Immutability and retention** · must · this file
No connection can alter or delete a record within the retention window, and tampering can be
detected.

- Behaviour:
  - Records are append-only for every role, including the owner. This closes
    STAFF-AUDIT-OWNER-MUTABLE-01.
  - Each record holds the previous record's hash, and the chain is verified daily.
  - Retention is at least 400 days (OD-03). Today it is 90 days; Claude Enterprise exports 180 days
    [E§8].
  - An erased customer's records keep a pseudonymous subject.
- Story: as the founder, I can prove the log was not edited.
- Edge: the purge removes only records outside the window.
- Accept:
  1. Updates and deletes fail from every connection.
  2. Altering a row in a test copy breaks the chain.

**CP-AUD-04 Search and export** · must · this file
Search by actor, target, action, date, result, job and free text. Export to CSV or JSON.

- Behaviour: results page by cursor, and every export is audited.
- Story: as an Auditor, I export last quarter's Billing actions.
- Edge: a million matches page without timing out.
- Accept: across 10 million records, the first page returns in under 2 s.

## 12. Automation (CP-AUT)

**CP-AUT-01 Rule model** · must · this file
A rule is a trigger, conditions, actions, an expiry and a rollback policy, with an owner and
versions.

- Behaviour:
  - A rule is in one of four states: draft, active, paused or ended.
  - Every edit creates a version.
  - Example: "group X members get feature F, a model allowlist and $20, all ending after 14 days".
- Story: as the CEO, I define the onboarding package once; a Tester Manager's rule may carry only
  what the matrix lets that role grant.
- Edge: a run in progress finishes on the version it started with.
- Accept: every run records its rule version.

**CP-AUT-02 Triggers** · must · this file
Triggers are events, times, conditions or recurrences.

- Behaviour:
  - Events: account created, plan changed, trial started or ending, group joined or left, usage
    threshold crossed, allowance exhausted, flag changed.
  - Times: once at a date and time zone, daily, weekly, monthly, every N days, or cron.
  - Conditions: entering or leaving a segment, detected by the scheduled evaluation behind dynamic
    groups and never per request.
- Story: as the CEO, I boost accounts that exhaust their weekly bucket three weeks running.
- Edge: runs missed in an outage are caught up once, for the latest missed occurrence, never replayed one by one; the log
  records the miss.
- Accept: with the clock advanced, each trigger fires once per occurrence.

**CP-AUT-03 Actions run as bulk operations** · must · this file
Actions come from CP-BLK-08. Each run is a bulk operation over a frozen list.

- Behaviour:
  - An event runs for one account.
  - Every automation, reset policy, scheduled grant and bulk operation runs as a job on the one
    scheduler, `apps/web/lib/jobs` (cross-cutting rule 3).
  - A segment is frozen at each run, and the frozen list is recorded on that run.
  - Each run checks the creator's current roles (matrix note 11).
- Story: as Billing, each monthly grant run shows as a bulk operation.
- Edge: if the creator has lost the role, the run is refused and the owner told.
- Accept:
  1. Idempotency holds per CP-BLK-04.
  2. No run passes a role limit.
  3. A guard finds no cron or timer outside the job system running these kinds.

**CP-AUT-04 Expiry and rollback of grants** · must · this file
Every grant a rule makes names the rule and carries an expiry. When the rule ends, staff choose to
keep or revoke those grants.

- Behaviour:
  - An expired rule runs no more.
  - A grant's expiry takes effect on read.
  - Revoking uses CP-BLK-07.
- Story: as a Tester Manager, ending a programme removes everything it granted.
- Edge: the same grant given by hand stays.
- Accept: after a revoke, no account holds a grant from that rule.

**CP-AUT-05 Execution log and notifications** · must · this file
Each run logs its trigger, version, matched count, per-account results, duration and errors.

- Behaviour:
  - Owners and named staff hear of failures, pauses and ceilings.
  - Customer notices stay in-product unless OD-02 allows email.
- Story: as Operations, I see why last night's run skipped 40 accounts.
- Edge: one failure across 5,000 accounts sends one notification.
- Accept:
  1. The log is searchable and links to the audit records.
  2. Each run sends at most one notification.

**CP-AUT-06 Failures, retries, loops** · must · this file
Failed accounts retry with backoff up to a limit, then go to a failure queue.

- Behaviour:
  - A rule cannot trigger itself.
  - Chains stop at depth 3.
  - A run with more than 10% failures pauses the rule.
- Story: as Operations, I rely on a broken rule stopping before it harms thousands of accounts.
- Edge: when two rules conflict, CP-SAF-04 flags the conflict as the second is enabled.
- Accept: an injected self-triggering rule stops at depth 3 and pauses.

**CP-AUT-07 Ceilings, approval, simulation** · must · this file
Each rule has a per-run account ceiling and a money budget. A rule that gives complimentary plans
still needs the CEO's approval (matrix note 4); complimentary plans carry no budget (rule 13).

- Behaviour:
  - A rule over an approval threshold is approved once, when it is created (matrix note 11).
  - "Simulate" shows who matches now and who matched in the last 7 days.
- Story: as the CEO, I see before enabling a rule that it would have granted $3,000 last week.
- Edge: a run that would exceed the ceiling stops before its first write and notifies.
- Accept: no run's committed total exceeds its budget.

## 13. Security and access (CP-SEC)

**CP-SEC-01 Customer sessions and API keys** · must · this file
Staff can list an account's sessions and devices by surface, and its API keys with name, created
date, last use and scope. Any one, or all, can be revoked. Secrets are never shown.

- Behaviour:
  - Revoking all ends sessions and refresh tokens on six surfaces.
  - It also stops scheduled and background tasks. Claude's "sign out everywhere" leaves scheduled
    Code routines running [E§13].
- Story: as User Management, I end every session on a compromised account.
- Edge: an offline desktop is refused on its next request and signs out.
- Accept:
  1. Every surface is signed out within CP-NFR-01.
  2. Revoked keys are refused.
  3. No scheduled task runs afterwards.

**CP-SEC-02 Sign-in and access history** · must · this file
Each account shows sign-ins and failures with IP country, surface and app version, and every staff
access.

- Behaviour: fields are filtered by role.
- Story: as User Management, I confirm a sign-in the customer did not make.
- Edge: a role without IP access sees only the country.
- Accept: a seeded sign-in shows every field the role may read.

**CP-SEC-03 Staff authentication and restrictions** · must · `staff-roles.md`
Staff need a verified company email, two-factor and step-up.

- Behaviour:
  - Session length and step-up freshness are settings.
  - Privileged roles can be held to IP and device allowlists.
  - The console can only tighten security.
- Story: as the CEO, I require a known device for Billing.
- Edge: a staff member who turns off two-factor is refused within the identity cache window.
- Accept: without two-factor, every admin route returns 404.

**CP-SEC-04 Security event monitoring** · should · this file
The console alerts on staff anomalies: repeated step-up failures, refusals, unusual grant volume,
out-of-hours mass actions and exports.

- Behaviour: alerts go to the Super Admin and appear in Security and Access.
- Story: as the CEO, I learn at once when someone probes permissions.
- Edge: one burst produces one alert that names every rule it tripped.
- Accept: 20 seeded refusals raise one alert.

**CP-SEC-05 Recovery workflows** · should · this file
Customer account recovery (email change, lost two-factor) and staff break-glass.

- Behaviour: each step needs the customer's verification or a second approver. Staff never set
  passwords.
- Story: as User Management, I recover a lost authenticator after verifying the customer.
- Edge: a request from a new device in a new country needs a second approver.
- Accept: no step completes without verification or approval.

**CP-SEC-06 Separation of duties** · must · `staff-roles.md`
Support, Billing and privileged administration stay apart, per the matrix's separation table.

- Behaviour: every boundary is enforced on the server, not only in the interface.
- Story: as the CEO, I know Support cannot refund and Billing cannot change roles.
- Edge: a custom role that mixes tickets and refunds needs a recorded reason.
- Accept: a test enforces every row.

## 14. Settings and console (CP-SET, CP-NAV)

**CP-SET-01 Governed settings, privacy and retention** · must · `control-plane-ui.md`
Every runtime value sits in the settings registry with its type, bounds, owner and full history.
This includes retention, privacy and compliance values within `docs/compliance/`.

- Behaviour:
  - Rollback can go to any version; today it goes back only one step.
  - The console shows environment pins.
  - Deploy-only values are listed with the step that changes them.
- Story: as the CEO, I restore last month's route health thresholds.
- Edge: a version outside today's bounds cannot be restored.
- Accept:
  1. Rolling back to any of the last 20 versions works and is audited.
  2. Every pin shows how to release it.

**CP-NAV-01 Sections and working surfaces** · must · `control-plane-ui.md`
The sections:

- Command Center;
- Users and Accounts;
- Groups and Segments;
- Subscriptions and Plans;
- Entitlements and Permissions;
- Credits and Wallets;
- Resets and Allowances;
- Tester Management;
- Experiments and Feature Flags;
- Models and Providers;
- Usage Analytics;
- Billing and Revenue;
- Automations and Scheduled Jobs;
- Audit Logs;
- Security and Access;
- Global Platform Settings.

Behaviour, story, edge and checks:

- Behaviour: dense, searchable tables, actions in context, and deep links to any account, group,
  flag or job.
- Story: as Support, a ticket link opens the account.
- Edge: a link to a section the role cannot see returns 404 from the server.
- Accept: every section can be reached by keyboard and by deep link.

## 15. Product controls (CP-OPS)

Each control goes through the existing seams (resolver, flags, settings registry, kill switches).
Each is gated by the matrix and step-up, audited, can be undone, and reaches all six apps through
server enforcement. The Operations and Settings rows of the matrix name who holds them.

**CP-OPS-01 Maintenance and read-only mode** · must · `control-plane-ui.md`
Put one app, one region, or the whole product into maintenance or read-only mode.

- Behaviour:
  - Read-only refuses writes and keeps reads.
  - Maintenance refuses everything except status and sign-in, with a message and an expected end.
  - Both have a scheduled start and end.
- Story: as a Platform Administrator, I set web to read-only during a database migration window.
- Edge: background jobs in a read-only region pause and resume afterwards, never failing silently.
- Accept: all six surfaces show the message and refuse the blocked requests within CP-NFR-01.

**CP-OPS-02 Minimum app versions** · must · `control-plane-ui.md`
A minimum supported and a recommended version per app, with an update prompt or a forced update.

- Behaviour: the server refuses below-minimum clients with an update reason the client shows. A
  version below the recommended one gets a dismissible prompt.
- Story: as a Platform Administrator, I force desktop clients below a security fix to update.
- Edge: a store release is still in review. The console warns if the minimum is above the newest
  version available in that store.
- Accept:
  1. A seeded old client on each surface is refused or prompted as configured.
  2. When a minimum is set, a native client (desktop, mobile, Chrome, VS Code, CLI) that sends no
     version is refused (cross-cutting rule 10).

**CP-OPS-03 Announcements and banners** · should · `control-plane-ui.md`
In-product announcements and banners, targeted by group, plan or app, with a schedule and expiry.

- Behaviour: text is staff-written, follows the one-line notice rule, and is previewed per surface.
  Targeting uses groups, never segments.
- Story: as a Platform Administrator, I announce scheduled maintenance to desktop users only.
- Edge: Free accounts get no usage meters through a banner; the Free display rule holds.
- Accept: a targeted banner reaches only the targeted accounts on every surface.

**CP-OPS-04 Catalog controls** · should · `entitlements-architecture.md`
Enable, disable, feature in the directory, and set defaults for models (visibility and defaults),
tools, connectors, skills and plugins.

- Behaviour: entries come from their registries, which stay the ceiling. Plugin moderation stays the
  Super Admin's (matrix note 17).
- Story: as a Model Administrator, I hide a deprecated model from the picker.
- Edge: a disabled connector in use by a scheduled task makes that task fail with a visible reason.
- Accept: a disabled entry disappears from every surface's directory and is refused by the server.

**CP-OPS-05 Rate limits as configuration** · must · `entitlements-architecture.md`
Rate limits per route, plan and model are settings, not constants.

- Behaviour: changes take effect within CP-NFR-02. A refusal names the limit and the retry time.
- Story: as a Platform Administrator, I halve the image route's rate during an abuse spike.
- Edge: a limit set to zero blocks the route but never in-flight requests.
- Accept: a seeded burst is refused at the configured rate on every instance.

**CP-OPS-06 Region and data-residency switches** · should · `entitlements-architecture.md`
Region and data-residency settings, within `docs/compliance/` and the region decision record.

- Behaviour: a data-region move needs approval (matrix note 16). No switch moves Local or BYOK data
  to Managed Cloud.
- Story: as the CEO, I route EU accounts' inference to EU regions only.
- Edge: a model with no host in the chosen region becomes unavailable to those accounts, with the
  reason shown.
- Accept: after the switch, a seeded EU request is served only from the allowed region.

**CP-OPS-07 Provider credential health** · should · `control-plane-ui.md`
Per provider: credential status (valid, expiring, failing) and last check time, never the secret.

- Behaviour: failing credentials raise a CP-ANL-16 alert.
- Story: as a Model Administrator, I see that a gateway key expires in 5 days.
- Edge: a check cannot run. The status shows "unknown", never "valid".
- Accept: no response from this view contains a secret (guard), and an expired test key shows
  "failing".

## 16. Safeguards (CP-SAF)

**CP-SAF-01 Permission check on every admin API** · must · `staff-roles.md`
Every admin route and action checks its permission on the server.

- Behaviour: an unmapped route is open to the Super Admin only.
- Story: as the CEO, I know no route ships unguarded.
- Edge: a new route with no mapping fails CI.
- Accept: the enumerating test fails on any unmapped or mismatched route.

**CP-SAF-02 Impact preview and typed phrase** · must · `control-plane-ui.md`
A high-impact change shows who is affected, the money at stake and whether it can be reversed. The
riskiest changes need a typed phrase.

- Behaviour: the server, not the client, checks the phrase.
- Story: as the CEO, I cannot reset everyone by accident.
- Edge: a phrase in the wrong case is refused.
- Accept: the server refuses a request that lacks the phrase.

**CP-SAF-03 Expiry and scheduled rollback** · must · `entitlements-architecture.md`
Temporary overrides expire when read, and any change can carry a scheduled rollback.

- Behaviour: the resolver checks expiry against the database clock.
- Story: as a Tester Manager, a grant I forget ends on its own.
- Edge: if the cleanup job is down, the expired grant still has no effect.
- Accept: an expired override has no effect even when cleanup never runs.

**CP-SAF-04 Conflict detection** · must · `entitlements-architecture.md`
Conflicts are detected on save:

- a grant and a denial on the same target;
- a grant that a kill switch or release gate blocks;
- two groups setting one limit (the lower wins);
- overlapping automations.

Behaviour, story, edge and checks:

- Behaviour: each conflict names which rule wins and why.
- Story: as a Release Manager, I learn before saving that a release gate blocks my grant.
- Edge: a conflict that appears later, when an account joins a second group, is flagged on the
  account page.
- Accept: every conflict type in the fixture is reported before save.

**CP-SAF-05 Global emergency kill switch** · must · `testers-and-experiments.md`
One control turns off a critical capability platform-wide: all inference, a provider, agents,
browser automation, code execution, connectors or sign-ups.

- Behaviour:
  - Held by the Super Admin and the Platform Administrator.
  - Needs a typed phrase, with no approval wait.
  - Re-enabling follows the normal rules.
- Story: as a Platform Administrator, I stop code execution during a sandbox incident.
- Edge: testers and accounts with grants stop too.
- Accept: CP-NFR-01 holds on all six surfaces.

**CP-SAF-06 Safety controls come first** · must · `entitlements-architecture.md`
No grant, group, tester status, plan or automation reopens a suspension, kill switch or mandatory
restriction.

- Behaviour: layers 1 and 2 are evaluated before any grant.
- Story: as the CEO, I know a tester package cannot undo a safety hold.
- Edge: an automation grant to a suspended account is recorded but has no effect.
- Accept: for every grant kind against every safety control, the safety control wins.

**CP-SAF-07 No self or staff targeting** · must · `staff-roles.md`
No grant, reset, plan change or refund may target the actor's own account or another staff account.

- Behaviour: these are fixed system denies in the matrix and cannot be configured.
- Story: as the CEO, I know no one can grant themselves credits.
- Edge: a staff account in a bulk selection is excluded, with the reason.
- Accept: every attempt is refused and recorded.

**CP-SAF-08 Concurrent edits** · must · `entitlements-architecture.md`
Every configuration has a version. A stale save is refused and shown a diff.

- Behaviour: a save sends the version it read. On a mismatch, nothing is written.
- Story: as a Release Manager, I never overwrite a colleague's edit unseen.
- Edge: the second save is refused even when it touches different fields.
- Accept: of two simultaneous saves, one succeeds and one is refused.

**CP-SAF-09 Emergency actions** · must · `staff-roles.md`
An emergency policy is limited to the Super Admin and to resets.

- Behaviour:
  - It skips the second approver but still needs step-up, a typed phrase and an audit record, and
    it appears in the next digest.
  - Nothing that gives value away (credits, boosts, banked resets, plans) is ever an emergency
    action (cross-cutting rule 8).
  - Stopping actions (kill switches, model stops, suspensions) never wait for approval, as the
    matrix says.
- Story: as the CEO, I reset every account's session bucket after an outage without waiting for a
  second approver.
- Edge: an emergency policy that tries to grant credits is refused at save.
- Accept: an emergency action by any role but the Super Admin is refused, and every one appears in
  the next digest.

## 17. Non-functional requirements (CP-NFR)

A target counts as met only after a load or timing run (AGENTS.md §8).

| Id        | Requirement                                              | Target and check                                                                                                                                                                                                                                                                                                                                                                                                                                   | Priority |
| --------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| CP-NFR-01 | Restrictive changes enforced on the server               | Kill-switch and mandatory-restriction definitions are cached, pinned to at most 30 s (rule 10), so a kill holds within 30 s plus one read on every instance, and a held definition older than its cap refuses. Suspensions, denials, and session and key revocations reach every instance within 30 s at p99. A release removed through the flag cache takes up to 60 s. For comparison, ChatGPT documents up to 5 minutes for role changes [E§3]. | must     |
| CP-NFR-02 | Grants, plan changes and expiries enforced on the server | Within 60 s on every instance, the bound in `entitlements-architecture.md` §7.                                                                                                                                                                                                                                                                                                                                                                     | must     |
| CP-NFR-03 | Display on the six surfaces                              | Clients refresh on launch, on focus, and at least every 5 minutes. A refusal carries a reason and triggers a refresh. The CLI's 300 s cache is the slowest allowed. Bundled catalogs never decide access. Background tasks re-check at each step, at most every 60 s.                                                                                                                                                                              | must     |
| CP-NFR-04 | List and filter at scale                                 | At 100,000 or more accounts, the budgets in `control-plane-ui.md` §5.2 hold: 100 rows in 300 ms p95; a filter change in 500 ms p95, with slow counts shown as "Counting…"; a preview in 2 s. A headroom run at 1,000,000 accounts is required.                                                                                                                                                                                                     | must     |
| CP-NFR-05 | Bulk throughput                                          | At least 50 accounts/s per operation, so 100,000 accounts take 45 minutes or less. Customer API p95 regresses by 10% or less during a run.                                                                                                                                                                                                                                                                                                         | must     |
| CP-NFR-06 | Job reliability                                          | Jobs survive restarts and deploys. Each occurrence takes effect once: delivery is at-least-once, and the effect is idempotent. Leases carry heartbeats. A stuck job is detected within 5 minutes. Time zones and daylight saving are handled.                                                                                                                                                                                                      | must     |
| CP-NFR-07 | Idempotency                                              | Every mutating admin API takes a key; job effects use `job:<operation id>:<account id>:<action>`. A replay returns the first result. The same key with a different body returns 409. Keys live as long as the record, longer than Stripe's 24 h and Orb's 48 h [P§2].                                                                                                                                                                              | must     |
| CP-NFR-08 | Concurrency                                              | The per-account lock and reservations in `wallet-and-resets.md`; nothing below zero. No configuration loses an update.                                                                                                                                                                                                                                                                                                                             | must     |
| CP-NFR-09 | Accessibility                                            | WCAG 2.2 AA, per `control-plane-ui.md` §5.1: full keyboard use, table headers, never colour alone, managed focus.                                                                                                                                                                                                                                                                                                                                  | must     |
| CP-NFR-10 | Isolation and failure                                    | Staff read through filtered server services only. RLS on user-keyed tables, and residency holds. A console outage never affects customers. Failed reads fall to their declared side (`entitlements-architecture.md` §1.3). A denied item never opens.                                                                                                                                                                                              | must     |

## 18. Founder coverage

| Founder section                                              | Requirement ids                                                                                                                                                                                            |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 Philosophy                                                 | CP-GEN-01, CP-ACC-01 to CP-ACC-07, CP-ANL-06, CP-ANL-07, CP-ENT-03, CP-MOD-02, CP-MOD-03, CP-RST-01 to CP-RST-04, CP-CRD-01, CP-GRP-01 to CP-GRP-03, CP-TST-01, CP-FLG-03, CP-FLG-06, CP-ANL-01, CP-BLK-08 |
| 2 Account management                                         | CP-ACC-01 to CP-ACC-07, CP-ANL-07, CP-ENT-03, CP-MOD-02, CP-MOD-03, CP-CRD-01, CP-RST-01, CP-RST-04, CP-TST-01, CP-GRP-01, CP-FLG-03, CP-SEC-01                                                            |
| 3 Filtering and bulk                                         | CP-GRP-01 to CP-GRP-03, CP-BLK-01 to CP-BLK-08                                                                                                                                                             |
| 4 Resets                                                     | CP-RST-01 to CP-RST-04, CP-AUT-02                                                                                                                                                                          |
| 5 Credits and wallet                                         | CP-CRD-01 to CP-CRD-03, CP-GEN-03, CP-NFR-07, CP-NFR-08                                                                                                                                                    |
| 6 Testers                                                    | CP-TST-01 to CP-TST-03, CP-GRP-01, CP-FLG-03, CP-ACC-04, CP-ENT-03, CP-GEN-04                                                                                                                              |
| 7 Feature flags                                              | CP-FLG-01 to CP-FLG-06, CP-SAF-05                                                                                                                                                                          |
| 8 Models and providers                                       | CP-MOD-01 to CP-MOD-06, CP-ENT-04                                                                                                                                                                          |
| 9 Subscriptions and entitlements                             | CP-ENT-01 to CP-ENT-05, CP-ACC-03, CP-ACC-04, CP-ACC-05, CP-RST-02, CP-CRD-01, CP-TST-02                                                                                                                   |
| 10 Admin roles                                               | CP-ROL-01 to CP-ROL-04, CP-GEN-02, CP-SAF-01, CP-AUD-04                                                                                                                                                    |
| 11 Analytics                                                 | CP-ANL-01 to CP-ANL-17, CP-ACC-07, CP-TST-03                                                                                                                                                               |
| 12 Audit                                                     | CP-AUD-01 to CP-AUD-04, CP-BLK-07, CP-ACC-02                                                                                                                                                               |
| 13 Automation                                                | CP-AUT-01 to CP-AUT-07, CP-BLK-06                                                                                                                                                                          |
| 14 Security                                                  | CP-SEC-01 to CP-SEC-06, CP-SET-01, CP-ACC-06, CP-ROL-03, CP-GEN-05                                                                                                                                         |
| 15 Navigation                                                | CP-NAV-01, CP-ACC-02                                                                                                                                                                                       |
| 16 Architecture                                              | CP-GEN-01, CP-GEN-04, CP-GEN-06, CP-CRD-02, CP-AUD-03, CP-BLK-04, CP-FLG-05, CP-NFR-01 to CP-NFR-10                                                                                                        |
| 17 Safeguards                                                | CP-SAF-01 to CP-SAF-09, CP-GEN-02, CP-BLK-02, CP-BLK-03, CP-BLK-05, CP-BLK-07, CP-ENT-04, CP-ROL-02                                                                                                        |
| Addition 1 (2026-12-10): accounts costing more than they pay | CP-ANL-06, CP-ANL-16                                                                                                                                                                                       |
| Addition 2: usage by app and category, staff and customer    | CP-ANL-07, CP-ACC-07                                                                                                                                                                                       |
| Addition 3: analytics for the whole product                  | CP-ANL-08 to CP-ANL-17, CP-ANL-02, CP-ANL-05                                                                                                                                                               |
| Addition 3: controls for the whole product                   | CP-OPS-01 to CP-OPS-07, CP-ENT-02, CP-MOD-02, CP-FLG-04, CP-SET-01                                                                                                                                         |
| 18 Research                                                  | Citations throughout; sources listed in `control-plane.md`                                                                                                                                                 |
| 19 Deliverables                                              | This file is A; B to K follow the map in `control-plane.md`                                                                                                                                                |

## 19. Recorded decisions this file follows

| Decision                                         | Conflict                                                                                                                                                                                                                              | Affected                        |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| D-2026-12-08-07 and D-2026-12-08-13              | They limit plan and model overrides to registered test accounts and to the CEO. Superseded by D-2026-12-10-02 (complimentary plans on any account, set by the CEO) and D-2026-12-10-03 (above-plan grants with expiry and a ceiling). | CP-ACC-04, CP-TST-02, CP-MOD-02 |
| D-2026-12-08-01                                  | It set five roles. Replaced by D-2026-12-10-05: the matrix's ten roles.                                                                                                                                                               | CP-ROL-01, CP-ROL-02            |
| D-2026-12-08-04                                  | It says "anything larger needs the CEO". The matrix proposes an approval request instead.                                                                                                                                             | CP-ROL-03                       |
| `entitlements-architecture.md` option vocabulary | It says trials are never a console control. CP-ACC-05 extends one account's trial; trial policy stays with billing.                                                                                                                   | CP-ACC-05                       |

## 20. Owner decisions needed

The companion documents list their own decisions, which are not repeated here: decisions D1 to D9 in `wallet-and-resets.md`, the owner decisions in
`testers-and-experiments.md`, `entitlements-architecture.md` §9.1, and the founder decisions in `staff-roles.md`. This file adds:

| Id    | Decision                                                             | Proposed default                                                                               |
| ----- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| OD-01 | May staff start a charged plan change (CP-ACC-03)?                   | Only on the customer's written request, by Billing or the Super Admin                          |
| OD-02 | May automations email customers (CP-AUT-05)?                         | No; in-product notices only                                                                    |
| OD-03 | How long are audit records kept (CP-AUD-03)?                         | At least 400 days, longer if compliance requires it                                            |
| OD-06 | Margin threshold below which a paying account is flagged (CP-ANL-06) | Flag at margin below 0%, meaning cost exceeds revenue; the founder sets any positive threshold |
| OD-07 | Monthly Free cost ceiling per account (CP-ANL-06)                    | Set by the founder; no default proposed, because it is a cost decision                         |
| OD-08 | Whether Free accounts see the usage breakdown (CP-ACC-07)            | No; Free keeps Upgrade only, per the standing owner decision                                   |
