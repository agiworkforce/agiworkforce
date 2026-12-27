# Success metrics

Status: Current
Owner: Product manager
Last updated: 2026-12-26

What we measure, what each measure means exactly, and what it cannot tell you. Read this before you quote a number, design an experiment or say that a feature works.

It does not own these subjects:

- events, consent, storage and dashboards: [data-and-analytics.md](../architecture/data-and-analytics.md);
- how cost, revenue and margin are computed: [cost-accounting.md](../architecture/cost-accounting.md);
- service targets: [non-functional-requirements.md](non-functional-requirements.md);
- what a plan costs and contains: [commercial.md](commercial.md).

This page holds definitions only. The repository is public, so no result, user count or money figure belongs here (D-2026-12-02-18). Results go to the private place the founder names.

## Rules for every number

1. **Name the metric, the period, the group and the source.** "Active accounts, last 30 days, Free, from the staff console" is a number. "Users" is not.
2. **Know the population.** Staff, test accounts and platform admins are left out of the statistics below, by `countedAccount` in `apps/web/features/admin/services/stats-population.ts`. Four groups count everybody, staff and tests included: Service health, the service objectives, the support numbers and the improvement numbers.
3. **Know who is missing.** A metric marked **consented** counts only accounts that agreed to product analytics. No screen shows what share agreed. Never call such a number "all users".
4. **Empty is not zero.** A rate with nothing in its denominator has no value. The console says "nothing to measure", and "could not be read" when a read failed.
5. **Local use is invisible.** Local chats and chats on a person's own key are not meant to be counted. One leak exists: Stop and Regenerate in a local chat inside the Desktop window still send an event, see [data-and-analytics.md](../architecture/data-and-analytics.md).
6. **Small groups can point to a person.** Do not report a group so small that somebody could be recognised. No minimum size is recorded; it is listed under "Decisions the founder must make".

7. **Everything before launch is test data.** On launch day the founder deletes the billing, usage and cost rows (`scripts/ops/wipe-test-billing.mjs`). Product events, daily metrics, accounts and messages stay, so start every series on that day and leave out older dates.

**Status words in the tables**

| Word             | Meaning                                                                                                                                                                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Computed today   | Code on main computes it, and a staff screen or route returns it                                                                                                                                                                                              |
| Computable       | The rows exist, and nobody has written the query. You cannot run one yourself, because there is no reporting account: ask data-engineer for the query and the founder for the export ([data-and-analytics.md](../architecture/data-and-analytics.md), Access) |
| Not possible yet | An event or a column is missing                                                                                                                                                                                                                               |

"Computed today" does not mean a result exists. The production database is recorded as paused until about 2027-01-01, and this page records no result.

Unless a row names another file, the formula is in `apps/web/features/admin/services/product-metrics.ts` and the answer is at `/api/admin/product-metrics`. Names in code style are the keys in `PRODUCT_METRIC_KEYS`.

## What counts as active

An account is active in a period when at least one of these has its id: a product event, a message it sent, or a cost row (`activityUserIds`). This is the only definition for product metrics; do not write a second one. The monthly cost job divides by its own count, described in [cost-accounting.md](../architecture/cost-accounting.md), "Shared cost".

Two limits follow. A cost row is also written when the system acts for a person: a push notification, an email, a scheduled run, a share of a monthly bill. Such an account counts as active although nobody opened the app (`ANALYTICS-ACTIVE-ACCOUNTS-SYSTEM-ROWS-01`). Shared-cost rows carry the date of the 1st of the billed month, so once the job has run on the 5th, a day or window that contains a 1st also counts every account the job found active in that month. And one person with two accounts counts twice.

## Adoption

Owner: product manager. Question: do people find us and start?

| Metric                 | Formula                                                       | Source                                               | Split by     | Limits                                                                                                                                                | Status           |
| ---------------------- | ------------------------------------------------------------- | ---------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Accounts               | Count of accounts that exist now                              | `profiles`, through `/api/admin/overview`            | Free or paid | Deleted accounts leave the count                                                                                                                      | Computed today   |
| New accounts           | Accounts created in the period                                | `profiles.created_at`, `/api/operator?view=overview` | Day          | The route gives the last 7 and 30 days only; another period needs a query. Use this, not the `signup` event, which is missed when consent comes later | Computed today   |
| Visits to the website  | Page views                                                    | Google Analytics, consented visitors                 | Page         | It is not joined to accounts, so visit to sign-up cannot be followed                                                                                  | Computable       |
| Where people come from | New accounts by first source                                  | None                                                 |              | Only referrals are recorded (`referrals`). A sign-up keeps no source (`WEB-SIGNUP-SOURCE-MISSING-01`)                                                 | Not possible yet |
| Feature adoption       | Accounts that used the feature ÷ active accounts, same period | Events, or cost and feature tables                   | Plan, app    | Several events are never written; see "How each feature is judged"                                                                                    | Computable       |
| Interest in paid plans | Addresses and people on the upgrade waitlist                  | `readUpgradeWaitlistDemand`, on the Today screen     | Plan         | Interest, not a promise to buy                                                                                                                        | Computed today   |

## Activation

Owner: product manager. Question: do new people reach the point where the product is useful?

The code defines three moments in one place, `recordAccountMilestones` in `apps/web/lib/server/product-analytics.ts`. **First chat** is the first response of any outcome. **First useful response** is the first one that finished. **Activation** is the first moment an account has both a finished response and one use beyond chat, such as a project, a file, a connector or a research run.

| Metric                | Formula                                                                             | Source                     | Limits                                                                                                           | Status           |
| --------------------- | ----------------------------------------------------------------------------------- | -------------------------- | ---------------------------------------------------------------------------------------------------------------- | ---------------- |
| First message rate    | New accounts that sent a message within 7 days ÷ new accounts whose 7 days are over | `profiles`, `web_messages` | Counts asking, not a good answer. Covers every account                                                           | Computable       |
| Time to first message | Median time from account creation to the first message                              | The same                   | Leaves out accounts that never wrote; always give it with the rate above                                         | Computable       |
| Activation rate       | Accounts with an `activation` event within 7 days ÷ new accounts that agreed        | Events, consented          | Turns paid from the Free allowance write no `assistant_response` event, so most Free accounts can never reach it | Not possible yet |

The 7 days are this page's convention for a comparable number. Until the Free gap is closed, use the first message rate.

## Engagement

Owner: product manager. Question: how often and how deeply is it used?

| Metric                      | Formula                                                             | Source                                      | Split by                            | Limits                                                                                                                            | Status           |
| --------------------------- | ------------------------------------------------------------------- | ------------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `dau`, `wau`, `mau`         | Active accounts in the last 1, 7 and 30 days before the period ends | "What counts as active"                     | Free or paid, in the staff overview | They count back from the end, whatever start you choose. The panel text says "produced an event", which is narrower than the code | Computed today   |
| Stickiness                  | `dau` ÷ `mau`                                                       | The same                                    |                                     | Compare whole weeks; a single day says little                                                                                     | Computable       |
| Requests                    | Cost rows, without shared monthly cost                              | `usage-breakdown.ts`, `/api/admin/overview` | Plan, model, provider, app          | One question can make several requests                                                                                            | Computed today   |
| Messages per active account | Messages sent ÷ active accounts                                     | `web_messages`                              | Plan                                | More is not always better: a bad answer also causes a second message                                                              | Computable       |
| Device and system           | Accounts by device class and operating system                       | Event labels, consented                     |                                     | Only events an app sent; the rest is unknown                                                                                      | Computed today   |
| Session length              | None                                                                | None                                        |                                     | No event marks the start and end of a visit                                                                                       | Not possible yet |

## Retention

Owner: product manager. Question: do people come back?

| Metric                                          | Formula                                                                                                             | Limits                                                                                                              | Status         |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | -------------- |
| `retention_d1`, `retention_d7`, `retention_d30` | Of the accounts created on one day, the share active on exactly the 1st, 7th or 30th day after                      | One day of sign-ups is a small group and jumps a lot. An account active on day 6 and day 8 is not counted for day 7 | Computed today |
| Retention by plan                               | The same, split by the plan held now (`readRetentionByPlan` in `usage-breakdown.ts`, through `/api/admin/overview`) | Somebody who upgraded later counts as paid for the whole time, which makes paid look better                         | Computed today |
| Weekly cohorts                                  | Of the accounts created in one week, the share active in each later week                                            | Steadier than one day. Prefer it for a decision                                                                     | Computable     |

## Subscriptions and revenue

Owner: founder for the results, billing engineer for the code. Definitions only. All amounts come from plan prices in code, not from what Stripe collected (STAFF-CONSOLE-MONEY-MISMATCH-01 in `audit/registers/known-flaws.md`). [cost-accounting.md](../architecture/cost-accounting.md) explains the calculation.

An **entitled** subscription has a status in `ACTIVE_SUBSCRIPTION_STATUSES` and a plan other than Free.

| Metric                  | Question                            | Our formula                                                                                | Limits                                                                                                                                                                                 | Status           |
| ----------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `paid_subscribers`      | How many pay?                       | Entitled subscriptions at the moment of the nightly job                                    | Trials are included, and one subscription can hold many seats. Kept as a nightly snapshot for churn; the Today screen shows the live count                                             | Computed today   |
| Plan mix                | On which plans?                     | Entitled subscriptions by plan, now (`founder-kpis.ts`, through `/api/operator?view=kpis`) | No history                                                                                                                                                                             | Computed today   |
| `paid_conversion`       | Do new people buy?                  | Of the accounts created in the period, the share that holds an entitled subscription now   | Choose a period that is long enough. The stored nightly value uses a one-day period, so it shows same-day purchases only: do not read that series as a funnel                          | Computed today   |
| `churn`                 | Do paying people leave?             | Subscriptions whose cancellation date is in the period ÷ paid subscribers at its start     | Stripe dates a cancellation at period end on the day it was asked for, not the day the plan ends. The numerator does not check the plan. If the starting snapshot is missing, no value | Computed today   |
| `expansion`             | Do people move up?                  | Monthly price added by upgrades in the period ÷ current monthly total                      | Consented accounts only above the line, all accounts below it, so it reads low. Downgrades are not subtracted                                                                          | Computed today   |
| `arr_microusd`          | What is a year worth at this rate?  | Monthly catalog price × entitled subscriptions × 12                                        | An estimate. It ignores yearly discounts, coupons, seats and credit purchases                                                                                                          | Computed today   |
| `arpu_microusd`         | What does one active account bring? | (Derived subscription revenue in the period + credit purchases in the period) ÷ `mau`      | See below                                                                                                                                                                              | Computed today   |
| `gross_margin`          | What is left after direct cost?     | (That revenue − direct cost) ÷ that revenue                                                | No payment fees. Another number than the margin on Today and Money                                                                                                                     | Computed today   |
| `support_cost_microusd` | What does support cost?             | Adjustments of kind `support_adjustment` in the period                                     | Nothing in the product writes that kind by itself, so expect zero                                                                                                                      | Computed today   |
| Net revenue retention   | Do existing customers grow?         | None in code                                                                               | Needs monthly revenue for each customer                                                                                                                                                | Not possible yet |
| Payment success         | Do payments go through?             | Paid invoices ÷ invoices due                                                               | No table keeps each invoice of a person's plan                                                                                                                                         | Not possible yet |

**Our ARPU is not the usual one.** Ours is the derived revenue of the period divided by the accounts active in the 30 days before the period ends, and Free accounts are in the divisor. Stripe divides monthly recurring revenue by paying subscribers only. Ours is therefore much lower for the same business. Call it "revenue per active account", never compare it with another company's, and use a 30-day period, because the top follows the period you choose and the bottom is always 30 days. The nightly stored value divides one day of revenue by 30 days of accounts, so it is about a thirtieth of the monthly figure.

Churn, conversion and yearly run rate also differ from the usual definitions. Say "ours" when you quote them outside the team.

## Usage and cost

Owner: founder for the results, billing engineer for the code. Definitions only.

| Metric                       | Question                        | Definition                                                                                       | Where                      | Status           |
| ---------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------ | -------------------------- | ---------------- |
| Credits used                 | How much value did people use?  | Customer charge of the cost rows, in credits                                                     | `/api/operator?view=kpis`  | Computed today   |
| Provider cost                | What did we pay?                | Reported cost where a provider reports it, otherwise our estimate                                | `/api/admin/economics`     | Computed today   |
| Cost by model, provider, app | Where does it go?               | Provider cost grouped                                                                            | The same route, `group_by` | Computed today   |
| Cost per finished task       | What does one good result cost? | Defined in [cost-accounting.md](../architecture/cost-accounting.md), "Margin and unit economics" | Money                      | Computed today   |
| Cost per active account      | What does one person cost?      | Defined in the same section. Its "active" means at least one cost row                            | Money                      | Computed today   |
| Accounts that hit a limit    | Is an allowance too small?      | Accounts refused for a plan limit ÷ active accounts                                              | No event for it            | Not possible yet |

## Quality and reliability

Owner: product manager for the answer rates, site reliability engineer for the service. The rates below are **consented**, and each is one event count divided by another (`QUALITY_RATES`).

| Metric                     | Formula                                                                          | Read it with care because                                                                                                                                                                                                                                       |
| -------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `regenerate_rate`          | Answers asked for again ÷ assistant responses                                    | Clicks on answers paid from the Free allowance are on top, those answers are missing below, so it reads too high. Extra background events can push it the other way; see `assistant_response` in [data-and-analytics.md](../architecture/data-and-analytics.md) |
| `stop_rate`                | Answers stopped ÷ assistant responses                                            | The same. A stop is not always a complaint                                                                                                                                                                                                                      |
| `tool_failure_rate`        | Failed tool calls ÷ tool calls                                                   | Holds paid searches only (web, image, places). For all tools use Service health or the `tool-execution` service objective, which read the audit trail for everybody. The objective leaves out calls that were blocked or handed on                              |
| `tool_retry_rate`          | Second or later attempts ÷ tool calls                                            | **Not measured.** No code records the attempt number, so it is zero or empty (`OBS-TOOL-RETRY-RATE-EMPTY-01`)                                                                                                                                                   |
| `citation_failure_rate`    | Reports with a citation number that has no source ÷ reports shown with citations | Counts each time a report is shown on the web, not single citations. It does not test whether the link opens                                                                                                                                                    |
| `file_failure_rate`        | Files refused by the check ÷ files processed                                     | A refused file is often the check doing its work, and text that could not be read is not counted here                                                                                                                                                           |
| `code_acceptance_rate`     | Accepted edits ÷ edits decided                                                   | VS Code inline commands only                                                                                                                                                                                                                                    |
| `work_completion_rate`     | Finished runs ÷ runs that ended                                                  | It counts every run of the cloud agent runtime, so also chat replies and research that run there, not only Work tasks. Runs a person cancelled are left out                                                                                                     |
| `research_completion_rate` | Finished reports ÷ reports that ended                                            | The `research` service objective measures the same for every account; prefer it                                                                                                                                                                                 |
| `browser_success_rate`     | Browser actions that worked ÷ all                                                | An action refused by a rule or a person counts against it. Automation on the person's own device counts once for each run, a hosted chat once for each action                                                                                                   |
| `remote_success_rate`      | Computer-use actions that worked ÷ all                                           | The same                                                                                                                                                                                                                                                        |

All of them are computed today. Two more measures cover every account:

- **Answer rating.** Thumbs down ÷ all ratings, from `feedback` rows whose metadata has `feedback_context` `response_rating`. Computed on main as two counts for the last 30 days (`readAnswers` in `apps/web/lib/improvement/console/overview.ts`), shown in `/admin/improvement`, not deployed. Few people rate, and mostly when they are unhappy, so follow the change and not the level.
- **Service objectives.** Good events ÷ all events over the window in `SLO_CATALOGUE` (`apps/web/lib/server/slo/catalogue.ts`), for chat, first token, completion, tools, Work, research, billing and more. Computed today when there is traffic. Four of them read events and are consented. `authentication`, `search` and `notifications` have no source, so they give no number. These objectives, and the support reply deadlines below, are the only measures here that have a target.

## Support

Owner: support lead. The formulas are in `apps/web/lib/support/analytics/metrics.ts` and the numbers are in `/admin/support`. They count every case, staff and test accounts included. All but the last row are computed today.

| Metric                      | Formula                                                                                                        |
| --------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Conversations, cases        | Support chats started; cases opened                                                                            |
| Solved by the assistant     | Chats where the person confirmed the answer and no case was opened. Silence does not count as solved           |
| Escalated                   | Cases opened from a chat                                                                                       |
| First response time         | Median, and the time within which 9 of 10 were answered                                                        |
| Resolution time             | The same, until the case was resolved                                                                          |
| Answered in time            | Deadlines met ÷ deadlines met or missed, for every answer due. The deadlines are in `apps/web/lib/support/sla` |
| Satisfaction                | Average and spread of the 1 to 5 rating after a case                                                           |
| Questions without an answer | Replies where the assistant found no source. This is the list of articles to write                             |
| Contact rate                | Cases opened ÷ `mau`. Computable                                                                               |

On main, answered in time counts the first reply and each later one the customer waited for. The deployed build counts first replies only, so the numbers before and after that release do not compare.

## Problems people report

Owner: founder. The formulas are in `readOverview` in `apps/web/lib/improvement/console/overview.ts`, and the numbers are in `/admin/improvement`: reports, new problems, problems that came back, fixes merged and problems fixed in the last 24 hours, and the average cost of one report, one investigation and one fixed problem over `ECONOMICS_WINDOW_DAYS`. "Fixed" means that a build with the fix was seen live in every app it is for and the watch after it has ended, not that a change was merged. The product improvement engine that writes these rows is implemented on main, switched off and not deployed, so there is nothing to read yet ([its specification](../specs/product-improvement-engine/README.md)).

## How each feature is judged

One main measure for each group, and one that must not get worse. "Service" means the measure covers all accounts.

| Feature group                  | Success means                                      | Main measure                                                                             | Must not get worse                          | State                                                                                                                              |
| ------------------------------ | -------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Chat                           | A complete answer, fast, that need not be repeated | `chat` objective (service)                                                               | First token; answer rating                  | Computed; the rating as two counts, on main only                                                                                   |
| Research                       | A finished report with working sources             | `research` objective (service)                                                           | `citation_failure_rate`                     | Computed                                                                                                                           |
| Work and agents                | The task ends with a result                        | Finished Work runs ÷ runs that ended, from `cloud_agent_runs` with `work_mode` `agiwork` | Cost per finished task                      | Computable (service). `work_completion_rate` is near it but mixes in chat replies, and the `work` objective counts background jobs |
| AGI Code                       | The change is kept                                 | Accepted edits ÷ decided                                                                 | Cost per finished task                      | VS Code inline only. Cloud and Desktop sessions: not possible yet                                                                  |
| Files and projects             | The file is readable and used again                | Project files with text ÷ project files added in the last day, in Service health         | `file_failure_rate`                         | Computed for project files; chat attachments are not in it                                                                         |
| Images and video               | A picture or clip is delivered                     | Finished jobs ÷ jobs that ended, `image_generation_jobs` and `video_generation_jobs`     | Cost for each delivered result              | Computable (service). Whether people keep it is unknown                                                                            |
| Voice                          | A conversation or dictation works                  | Accounts that use voice, from cost rows                                                  | Answer rating                               | Computable. Quality of the talk: not possible yet                                                                                  |
| Connectors, skills and plugins | People connect one and then use it                 | Accounts with a successful connector call ÷ accounts that connected                      | Failed calls ÷ all, `connector_call_events` | Computable for connectors. For skills and plugins only the installation is known                                                   |
| Scheduled tasks                | The run succeeds without the person                | Runs with status `success` ÷ runs that ended, `scheduled_task_runs`                      | Cost per finished task                      | Computable (service)                                                                                                               |
| Browser and computer use       | The action reaches its goal                        | `browser_success_rate`, `remote_success_rate`                                            | Refused actions                             | Computed, consented                                                                                                                |
| Memory and artifacts           | Not defined                                        | None                                                                                     | None                                        | Counts exist in their tables. What a good result is has to be decided first                                                        |

A new feature needs its row, its main measure and its source before it is built; the brief in [docs/specs/README.md](../specs/README.md) asks for them.

## Decisions the founder must make

**No numeric target is recorded for any metric on this page except the service objectives and the support reply deadlines.** Nothing here may be reported as good, bad, on track or behind until one is.

| Decision                                                                | Why it matters                                                                                                                                |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| The one main measure for the company                                    | Without it, each team picks its own. Candidates that cover all accounts: weekly active accounts, or accounts with a finished answer each week |
| Targets for activation, retention, conversion and churn                 | Set them after a first month of real data, so that they start from a fact                                                                     |
| Whether to keep our ARPU or use the usual one                           | The name invites a wrong comparison                                                                                                           |
| Smallest group that may be reported                                     | Protects people when there are few accounts                                                                                                   |
| What happens when a service objective is missed                         | Alerts exist, a rule for stopping other work does not                                                                                         |
| The margin that is too thin for one account, and the most Free may cost | OD-06 and OD-07 in `docs/specs/ceo-dashboard/control-plane-prd.md`                                                                            |

## Changing a definition

Change the code, its test and this page together. The tests are `apps/web/features/admin/services/__tests__/product-metrics.test.ts` and `product-metrics.live.test.ts` for the metrics, `usage-breakdown.test.ts` and `economics-summary.test.ts` beside their files, and `apps/web/lib/support/analytics/__tests__/metrics.live.test.ts`. A changed formula makes old and new values different numbers: give the metric a new key, or say from which day the series changed. An experiment names one metric from this page as its measure in `packages/contracts/types/src/experiment-registry.json`, which is empty today.

## External references

Read 2026-12-26, for the usual definitions only.

- [Stripe: subscription analytics](https://docs.stripe.com/billing/subscriptions/analytics), for recurring revenue, revenue per user and churn
- [Stripe: the subscription object](https://docs.stripe.com/api/subscriptions/object), for the meaning of the cancellation date
- [Google SRE workbook: implementing SLOs](https://sre.google/workbook/implementing-slos/), for good events divided by all events
