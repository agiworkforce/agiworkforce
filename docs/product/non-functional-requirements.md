# Non-functional requirements

Status: Current
Owner: Platform lead
Last updated: 2026-12-26

What the product must achieve besides its features: how fast, how available, how
much load, how long data lives and how quickly it comes back. This page names the
owner of each target and copies no number that can drift. A target is true only
in its owner; where no owner exists the row says **gap**.

Evidence levels follow `AGENTS.md` section 13. No load run is recorded in
`docs/research/` or `audit/ledger/verification-records.jsonl` (read 2026-12-26), so no
capacity or concurrency figure on this page is measured.

These are our own targets. None is a promise to a customer: the uptime target was
withdrawn from the public pages, and `/sla` states no figure. What we may promise, and
where, belongs to `docs/product/commercial.md` and the public pages. Which numbers show
that the product is used and useful is `docs/product/success-metrics.md`.

## Targets and their owners

| Requirement                   | Owner of the target                                                                                                                                                                                                                             | Evidence level                                                                                                                                                                                                                                                                                                                             |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Availability per domain       | `SLO_CATALOGUE` in `apps/web/lib/server/slo/catalogue.ts`. `/status` shows what was measured and `/sla` what is measured; neither prints the objective                                                                                          | Implemented; measured from production tables named in each entry. `authentication`, `search` and `notifications` have no instrument yet (`missingInstrument`), and `/status` and `/sla` on `main` say "Not measured" for them. Four entries count only accounts that allowed product analytics. With little traffic the figures say little |
| Latency (first token, finish) | the `first-token` and `completion` entries of the same catalogue (`thresholdMs`)                                                                                                                                                                | Implemented; router-timed turns only                                                                                                                                                                                                                                                                                                       |
| Error budgets and alerting    | budget = 1 minus each `objective`; burn windows `BURN_RATE_THRESHOLDS` and sample floor `BURN_RATE_MIN_SAMPLES` in `apps/web/lib/server/slo/attainment.ts`; below the floor, `FEW_SAMPLES_MIN` there and `everyFailureMatters` in the catalogue | Implemented; alert path in `docs/runbooks/incident-response.md`. What happens when a budget is spent is not decided, see below                                                                                                                                                                                                             |
| Outage detection time         | health probe cadence in `vercel.json` and the two-miss hold described in `docs/runbooks/incident-response.md`                                                                                                                                   | Implemented; external monitor not yet configured (INFRA-58)                                                                                                                                                                                                                                                                                |
| Throughput                    | **gap**: no target. `docs/runbooks/capacity-and-load-testing.md` lists concurrent streaming turns and durable run throughput as "to be established by a run"                                                                                    | Unmeasured                                                                                                                                                                                                                                                                                                                                 |
| Scale design target           | `AGENTS.md` section 8 (concurrency design target and what a scale claim must cite)                                                                                                                                                              | Design target only; no run has met it                                                                                                                                                                                                                                                                                                      |
| Concurrent turns per account  | `maxConcurrentTurns` per plan in `packages/contracts/types/src/billing-catalog.ts`, enforced by `acquireManagedTurnSlot` in `apps/web/lib/rate-limit.ts`                                                                                        | Implemented                                                                                                                                                                                                                                                                                                                                |
| Rate limits                   | `rateLimitConfigs` and `resolveTierRateLimit` in `apps/web/lib/rate-limit.ts`; the published developer contract `docs/standards/api-rate-limits.md`                                                                                             | Implemented; the developer table is pinned by a contract test named in that file                                                                                                                                                                                                                                                           |
| Request size                  | `packages/contracts/cloud-contracts/src/chat-attachment-policy.json`                                                                                                                                                                            | Enforced; unmeasured under load                                                                                                                                                                                                                                                                                                            |
| Request duration              | each route's `maxDuration` export under `apps/web/app`; database timeouts in `apps/web/lib/server/db-pool-tuning.ts`                                                                                                                            | Implemented                                                                                                                                                                                                                                                                                                                                |
| Database connections          | pool sizes in `apps/web/lib/server/db-pool-tuning.ts`                                                                                                                                                                                           | Implemented; not alerted                                                                                                                                                                                                                                                                                                                   |
| Data retention and erasure    | `docs/architecture/RETENTION_MATRIX.md`, rendered from `apps/web/lib/services/deletion-manifest.ts`; audit classes `AUDIT_RETENTION_RULES` in `packages/contracts/types/src/audit.ts`                                                           | Implemented; the matrix test fails when code and table disagree                                                                                                                                                                                                                                                                            |
| Recovery point and time       | **gap**: no target. The RPO and RTO table in `docs/runbooks/business-continuity.md` says what the code supports today and after the move                                                                                                        | Restore path drilled; the CI logical drill is timed on a container-sized database (`docs/runbooks/database-backup-restore.md`), no timed production restore. Open work: `audit/blockers/31-database-backup-restore-open-gaps.md`, `audit/blockers/34-business-continuity-open-gaps.md`                                                     |
| Incident response time        | **gap**: `/status` states best-effort response in working hours, with no 24/7 rotation                                                                                                                                                          | Open work: `audit/blockers/32-incident-response-open-gaps.md`                                                                                                                                                                                                                                                                              |
| Web page performance          | **gap**: no Core Web Vitals or bundle budget is owned anywhere                                                                                                                                                                                  | Unmeasured                                                                                                                                                                                                                                                                                                                                 |
| Accessibility                 | WCAG 2.1 AA target on `apps/web/app/accessibility/page.tsx`; gates and obligations in docs index row 17                                                                                                                                         | Partial: automated audits gate some routes only                                                                                                                                                                                                                                                                                            |
| Security and privacy          | `docs/security/security.md`; `docs/architecture/trust-boundaries.md`                                                                                                                                                                            | Guarded by `pnpm check:security-claims` and `pnpm check:privacy-claims`                                                                                                                                                                                                                                                                    |
| Native surfaces               | **gap**: the catalogue measures server-side domains; desktop, mobile, extension and CLI have no own latency or crash-rate target; the Mobile crash-free QA threshold is recorded as unknown in `docs/product/requirements.md` (section 10.14)   | Unmeasured                                                                                                                                                                                                                                                                                                                                 |

## How the service levels work

An entry of the catalogue is one share: good events over all events that count, in a rolling window. `source`
names the table and the rows, `objective` the share we want, and `coverage` who is counted. The error budget is what
is left: one minus the objective. A second kind of entry measures speed: the share of turns that made a deadline.

Two readings use it. The burn alerts ask how fast the budget is going right now and mail us. Below a number of samples
a burn rate means nothing, so there an entry about speed says nothing, and any other entry warns in two cases only: at
least `FEW_SAMPLES_MIN` events counted and none was good, or one event failed in an entry marked `everyFailureMatters`,
because each of those is somebody's money. An entry that cannot be read is mailed too: nobody is watching it then.
`/status` shows the share that was measured.

A proposal to add, drop or move an objective says who measured what for how long, and is agreed by the platform lead
and the founder, because it decides what wakes somebody up.

## Error budget policy: not decided

We alert when a budget burns. **Nobody has decided what stops when it is spent**, so today a spent budget changes
nothing. Do not write as if a freeze existed.

It needs the founder's yes, because it can hold back a release. A proposal has to settle eight things:

| Question                          | What to settle                                                                                                                                           |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Which objectives carry it?        | All of the catalogue, or only sign-in, chat, first token and billing. Sign-in cannot carry one before something measures it                              |
| Over which window?                | The catalogue's window, or another. The workbook below uses four weeks                                                                                   |
| How much traffic makes it valid?  | A number of samples below which a spent budget means nothing. Before launch almost every entry is below it                                               |
| What stops?                       | Feature deployments, model promotions, switching things on, or all of them                                                                               |
| What goes on?                     | Security fixes, fixes for data loss, the fix for the incident itself, and legal duties                                                                   |
| Whose fault counts?               | Whether a vendor's outage or an empty account spends the budget. For the person it is the same failure; for us the answer is another route, not a freeze |
| When does one incident need work? | The share of the budget after which a postmortem must bring one change that is done before features go on                                                |
| Who decides and who lifts it?     | Who declares the freeze, who may make an exception and writes it down, who ends it, and when the policy is read again                                    |

The reference is Google's example, which also says that the policy is not a punishment: over budget in the last four
weeks stops all changes except the most urgent ones and security fixes, and one incident that takes more than a fifth
of the budget needs a postmortem with an urgent action
([Error budget policy](https://sre.google/workbook/error-budget-policy/) and
[Implementing SLOs](https://sre.google/workbook/implementing-slos/), read 2026-12-26). It was written for a company
with many teams; with one operator, fewer rules that are kept are worth more.

When it is decided, record it in `docs/decisions/`, replace this section with the rule, and add the stop to
`docs/runbooks/release-rollback.md` where a release starts.

## Rules for changing a target

- Change the number in its owner, never here. The burn-rate alerts and the tests
  read the catalogue, so a new objective is one edit. The public pages take from it
  only the name of the domain, what is measured and the result.
- A capacity or throughput target comes from a recorded load run, as
  `docs/runbooks/capacity-and-load-testing.md` describes, and is then promoted
  into the catalogue.
- Closing a **gap** row means naming its owner in code or a runbook and updating
  this table to point at it.
