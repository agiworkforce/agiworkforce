# Flags, entitlements and credits: how mature platforms model them

Status: Current research snapshot
Owner: Product research
Last updated: 2026-12-10
Verified: 2026-12-10
Coverage: vendor documentation read on 2026-12-10 for the staff control panel design

**Labels.** **D** documented (page read says it); **U** unknown (no page read speaks to it);
**Inferred** (our judgment). No page showed a date: every source is "none shown; read 2026-12-10".
Wording is paraphrase. Tables cite sources by number.

## Sources

1. LaunchDarkly hierarchy: https://launchdarkly.com/docs/guides/flags/flag-hierarchy
2. LaunchDarkly prerequisites: https://launchdarkly.com/docs/home/flags/prereqs
3. LaunchDarkly status: https://launchdarkly.com/docs/home/flags/flag-status
4. LaunchDarkly new flag: https://launchdarkly.com/docs/home/flags/new
5. LaunchDarkly scheduled: https://launchdarkly.com/docs/home/releases/scheduled-changes
6. LaunchDarkly approvals: https://launchdarkly.com/docs/home/releases/approvals
7. LaunchDarkly restore: https://launchdarkly.com/docs/home/releases/version-restore
8. LaunchDarkly segments: https://launchdarkly.com/docs/home/flags/segments
9. LaunchDarkly allocation: https://launchdarkly.com/docs/home/experimentation/allocation
10. Statsig conditions: https://docs.statsig.com/feature-flags/conditions
11. Statsig overview: https://docs.statsig.com/feature-flags/overview
12. Statsig lifecycle: https://docs.statsig.com/feature-flags/feature-flags-lifecycle
13. Statsig ID lists: https://docs.statsig.com/segments/id-lists
14. Unleash flags: https://docs.getunleash.io/reference/feature-toggles
15. Unleash strategies: https://docs.getunleash.io/reference/activation-strategies
16. Unleash segments: https://docs.getunleash.io/reference/segments
17. Unleash change requests: https://docs.getunleash.io/concepts/change-requests
18. Unleash impressions: https://docs.getunleash.io/concepts/impression-data
19. GrowthBook rules: https://docs.growthbook.io/features/rules
20. GrowthBook prerequisites: https://docs.growthbook.io/features/prerequisites
21. GrowthBook approvals: https://docs.growthbook.io/features/publishing-and-approval-flows
22. GrowthBook saved groups: https://docs.growthbook.io/features/targeting
23. Stripe Entitlements: https://docs.stripe.com/billing/entitlements.md?dashboard-or-api=api
24. Stripe credits: https://docs.stripe.com/billing/subscriptions/usage-based/billing-credits
25. Stripe grant object: https://docs.stripe.com/api/billing/credit-grant/object
26. Stripe idempotency: https://docs.stripe.com/api/idempotent_requests
27. Stripe meter events: https://docs.stripe.com/api/billing/meter-event/create
28. Orb credits: https://docs.withorb.com/product-catalog/prepurchase
29. Orb allocations: https://docs.withorb.com/product-catalog/license-allocations.md
30. Orb idempotency: https://docs.withorb.com/reference/idempotency
31. Metronome priority: https://docs.metronome.com/pricing-packaging/apply-credits-commits/prioritization-rules/
32. Lago wallets: https://getlago.com/docs/guide/wallet-and-prepaid-credits/overview
33. Schematic overrides: https://docs.schematichq.com/feature-management/overrides
34. Schematic burndown: https://docs.schematichq.com/billing/credit-burndown
35. Stigg calculation: https://docs.stigg.io/documentation/managing-customers-and-subscriptions/entitlements/entitlement-calculation.md
36. Stigg reset: https://docs.stigg.io/documentation/managing-customers-and-subscriptions/entitlements/usage-reset.md
37. Autumn rollovers: https://docs.useautumn.com/documentation/modelling-pricing/rollovers
38. ElevenLabs rollover: https://elevenlabs.io/docs/help-center/account/general/how-does-credit-rollover-work

## 1. Flags and experiments

**Lifecycle.** No vendor read models alpha, beta or GA; a release-stage field would be our own (Inferred).

| Product      | States                                                                                                                                | Src    |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| LaunchDarkly | Computed per environment: New, Active, Launched, Inactive (7-day windows). Temporary or permanent; kill switch template is permanent. | D 3, 4 |
| Statsig      | Manual: In Progress, Launched (always true), Disabled (always false), Archived.                                                       | D 12   |
| Unleash      | Computed: Define, Develop, Production, Cleanup, Archived. Types with lifetimes; kill switch and permission are permanent.             | D 14   |
| GrowthBook   | U                                                                                                                                     | U      |

**Targeting.**

| Product      | Order                                                                                                                | Segments                                                                         | Src          |
| ------------ | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------ |
| LaunchDarkly | Off, prerequisites, individual targets, rules top to bottom, default. No cycles; no deleting a flag with dependents. | Rule-based, list, synced, file; per environment.                                 | D 1, 2, 8    |
| Statsig      | Rules top to bottom, first match; pass percentage; override lists; gate-dependency conditions.                       | Conditional or ID list (10 million IDs per project). Dynamic versus snapshot: U. | D 10, 13     |
| Unleash      | Strategies OR; constraints AND; sticky hash. One-level parent and child (Enterprise).                                | Rule-based, reusable; 1,000 values, 5 per strategy.                              | D 15, 14, 16 |
| GrowthBook   | Ordered rules, first match; top-level prerequisite acts as a kill switch.                                            | Condition groups or ID lists (1 MB); list edits are drafts.                      | D 19, 20, 22 |

**Change control.**

| Product      | Schedule                       | Approval                                                          | Rollback                                  | Src       |
| ------------ | ------------------------------ | ----------------------------------------------------------------- | ----------------------------------------- | --------- |
| LaunchDarkly | Dated changes, select plans.   | Optional; required per environment on Enterprise.                 | Restore within 30 days, as a new version. | D 5, 6, 7 |
| Unleash      | Approved requests schedule.    | Up to 10; edit revokes; logged skip permission for emergency off. | U                                         | D 17      |
| GrowthBook   | Rule on/off times.             | Enterprise; author cannot approve; bypass permission.             | Drafts lock on publish; revert.           | D 19, 21  |
| Statsig      | Scheduled rollouts named only. | U                                                                 | U                                         | D 11      |

**Exposure.** LaunchDarkly counts a context when its evaluation event arrives and warns that filtering
in app code skews allocation (S9). Unleash impression events are opt-in per flag (S18). GrowthBook
fires a tracking callback on assignment (S19). Statsig excludes override-list users from analysis
(S10). All D.

## 2. Entitlements and credits

| Question                  | Finding                                                                                                                                                                                                                                                                                  | Src                  |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| Features apart from price | Stripe: a feature with a unique key attaches to products; a webhook signals grant or revoke; persist locally. Page shows access only; numeric limits and per-customer overrides: U.                                                                                                      | D 23                 |
| Overrides                 | Schematic: per-company, can expire, most generous of plan and override wins, so it cannot lower. Stigg: maximum across plan, add-ons, trials and promotions; credits sum.                                                                                                                | D 33, 35             |
| Grant model               | Stripe: paid or promotional, effective and expiry times, priority 0 to 100, states Pending, Granted, Depleted, Expired, Voided.                                                                                                                                                          | D 24, 25             |
| Consumption               | Stripe: priority, expiry, promotional, effective, created. Orb: allocation, scoped, soonest expiry, zero cost basis, oldest. Metronome: rollover, prepaid, post-paid; priority within a type. Lago: priority 1 to 50, expiry, created. Schematic: adjustments, rollover, soonest expiry. | D 24, 28, 31, 32, 34 |
| Ledger                    | Stripe: append-only, immutable. Orb: append-only, committed after a grace period; expiry is an entry. Lago, Schematic: U.                                                                                                                                                                | D 24, 28             |
| Idempotency               | Stripe: 255 characters, about 24 hours, mismatch errors. Orb: 64 characters, 48 hours, 409 on mismatch or concurrent retry. Metronome, Lago, Schematic: U.                                                                                                                               | D 26, 30             |
| Concurrency               | Stripe: credits apply at invoice finalization; order across invoices not guaranteed. Others: U.                                                                                                                                                                                          | D 24                 |
| Caps and void             | Stripe: 100 unused grants per customer; invoice void reinstates, credit note does not. Lago: 6 wallets; terminating voids the rest.                                                                                                                                                      | D 24, 32             |
| Reset                     | Stigg: yearly to hourly, plan change resets, anchor U. Orb: aligned to billing period. Schematic anchor choice: search summary, not read.                                                                                                                                                | D 36, 29             |

## 3. Rollover and carry-over

| Product    | Cap                                                         | Expiry                                        | Order against regular allowance         | Src  |
| ---------- | ----------------------------------------------------------- | --------------------------------------------- | --------------------------------------- | ---- |
| Autumn     | Optional maximum, oldest trimmed first.                     | Forever or set months.                        | Rollover first, soonest-expiring first. | D 37 |
| Schematic  | Percentage 0 to 100 per reset.                              | One period only.                              | Rollover before others.                 | D 34 |
| ElevenLabs | Twice the quota, total at most three times; free tier none. | Lost on cancel or downgrade; rolled expiry U. | U                                       | D 38 |
| Metronome  | U                                                           | U                                             | Rollover first.                         | D 31 |
| Lago       | None                                                        | None unless set.                              | Wallet priority.                        | D 32 |
| Orb        | U (optional setting only)                                   | U                                             | U                                       | U    |

## Patterns AGI should adopt

**Keep three things apart (Inferred).** Flags control rollout, entitlements control what an account
may use, credits and banked resets are ledgers. Unleash types permission apart from release (S14).
A surface opens only when the flag and the entitlement both allow it.

**Evaluation order for layered entitlements (Inferred).**

1. Global kill switch. Reason: one write must win everywhere during an incident (S4, S14, S20).
2. Account deny or suspension. Reason: Schematic and Stigg resolve by maximum, so they cannot
   restrict; staff must be able to (S33, S35).
3. Prerequisites. Reason: LaunchDarkly checks them before targets; no child opens under a closed
   parent (S1, S2).
4. Per-account override, either direction, with reason, actor and expiry. Reason: individual targets
   beat rules in LaunchDarkly and Statsig (S1, S10).
5. Tester cohorts and experiments: ordered rules, first match, sticky hash, exposure logged. Reason:
   predictable and testable (S10, S19).
6. Plan entitlement; add-ons and promotions merge by maximum, credits by sum (S35).
7. Default.

Overrides therefore use explicit precedence, not most-generous: a deliberate departure from Schematic.
On expiry, keep current use but block growth (S33).

**Credit consumption order (Inferred, matching S24, S28, S31, S34, S37).**

1. Staff-set priority, lower first. Reason: Stripe, Metronome and Lago all expose it.
2. Rollover or banked units, then the current allowance, soonest-expiring first. Reason: Autumn,
   Metronome and Schematic burn rollover first so it is not wasted.
3. Promotional before purchased. Reason: Stripe, Orb and Metronome spend free value first.
4. Oldest created. Reason: a deterministic final tiebreak.

**Ledger rules.** Append-only rows; balance is their sum; expiry, void and refund are rows, never edits
(S24, S28). Every mutation carries a unique key, enforced by a database uniqueness rule and kept for the
life of the entry, longer than the vendors' 24 to 48 hours (S26, S30). Serialise consumption per
account, since Stripe cannot order concurrent consumers (S24). Show ledger and available balance
separately (S24).

**Banked resets (Inferred; no vendor documents an equivalent).** One grant row each, in a ledger apart
from credits: quantity, source, effective and expiry time, a count cap with oldest trimmed first (S37),
and an expiry (only Lago and Autumn allow none). Decide whether one spends automatically at exhaustion
or on user action.

**Change control.** Draft, review, publish with the author barred from approving; revert as a new
version; logged emergency bypass (S7, S17, S21); scheduled changes as dated records (S5). Segments:
capped static lists plus rule-based groups (S13, S16, S22).

## Not verified

Statsig approvals, versioning, exposure and snapshot behaviour; GrowthBook lifecycle and scheduled
publish; Unleash versioning; idempotency for Metronome, Lago and Schematic; Lago and Schematic ledger
immutability; Stripe per-customer overrides; Orb rollover; concurrency beyond Stripe; Schematic reset
anchor.
