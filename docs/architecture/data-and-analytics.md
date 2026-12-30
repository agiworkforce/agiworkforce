# Data and analytics

Status: Current
Owner: Data engineer
Last updated: 2026-12-26

How AGI Workforce learns how the product is used and how well it runs: which events exist, how an event travels from an app to a table, what consent it needs, how long it is kept, which screens read it, and how to add a new event or dashboard.

It does not own these subjects:

- what each metric means and how to judge a feature: [success-metrics.md](../product/success-metrics.md);
- cost, revenue and margin: [cost-accounting.md](cost-accounting.md);
- who may open which staff screen: [administration.md](administration.md);
- service targets and alerts: [non-functional-requirements.md](../product/non-functional-requirements.md) and [incident-response.md](../runbooks/incident-response.md);
- business events in the audit trail: [domain-events.md](../standards/domain-events.md). They have dotted names and are a different system.

## State on 2026-12-26

Everything described here is implemented on main unless a line says otherwise. That is a statement about code: no run that checked this pipeline in production is recorded. The production database is recorded as paused until about 2027-01-01 (`docs/work/mac-studio-first-run.md`). While it is paused no event can be stored and no nightly job can finish. Expect a gap in every series, and do not read it as a fall in use.

Everything before launch is test data. On launch day the founder deletes subscriptions, credits,
usage rows, cost rows and adjustments (`scripts/ops/wipe-test-billing.mjs`, `docs/runbooks/billing-catalog-migration.md`, section 7).
Vendor bills stay, because they are real. `product_analytics_events` and `product_metric_days` are not deleted either: leave out
every date before launch yourself. Active accounts and retention read the cost rows too, so start every series on that day and
recompute nothing older.

## What we decided

| Decision                                                                                                                                | Record                                                                                   |
| --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Consent comes first. Nothing loads and nothing is sent before a person agrees. There is no anonymous capture before that                | E36 in [engineering decisions](../decisions/2026-12-04-engineering-decisions.md)         |
| Only product events are sent to an outside analytics service, never chat content. Session replay is off                                 | The same record                                                                          |
| Our own database is the record for every business number. PostHog is for exploration and never the source of a number the console shows | D-2026-12-10-08 in [staff console roles](../decisions/2026-12-08-staff-console-roles.md) |
| Staff statistics count customers only and never show chat content                                                                       | D-2026-12-08-08 in the same record, and CP-ANL-03 in the control plane requirements      |
| Device class and operating system are stored as coarse labels, for counting only                                                        | D-2026-12-08-14 in the same record                                                       |

Not decided: one main measure of success for the company, and a target for any metric. Both are founder decisions, listed in [success-metrics.md](../product/success-metrics.md).

## Where the data comes from

Product events are one source of several. Most of the numbers on the staff console come from the others, which record every account.

| Source                                                    | What it holds                                                                                                              | Covers                                         |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `product_analytics_events`                                | What a person did: an event name, an app, an outcome and a few fixed labels                                                | Only accounts that agreed                      |
| `product_metric_days`                                     | One value per metric per day, with no person in it                                                                         | All customers                                  |
| `provider_cost_events`                                    | One row for each priced use of a model, tool, sandbox or shared service                                                    | All accounts                                   |
| `routing_decision_traces`                                 | For each routed turn: model, provider, route, first-token time, duration, outcome and cost                                 | All accounts, for a short time                 |
| `security_audit_logs`                                     | Tool, browser and computer actions, and account changes. Service health and the `tool-execution` service objective read it | All accounts                                   |
| `profiles`, `subscriptions`, `web_messages`               | Sign-ups, the current plan, messages sent                                                                                  | All accounts                                   |
| `support_tickets`, `support_handoff_sessions`, `feedback` | Support work, reports with their app and version, and answer ratings                                                       | Everyone who wrote to us                       |
| The `improvement_*` tables                                | What reports were sorted into, and the work on them. Nothing new while the engine is off                                   | Everyone who reported something                |
| OpenTelemetry metrics and traces                          | Speed and failures of the running service                                                                                  | Needs a metrics backend, see "Dashboards"      |
| Google Analytics                                          | Page views on the website, with the route pattern instead of the real address                                              | Visitors who agreed, when a tracking id is set |

Local chats and chats that use a person's own key should not create product events. The Chrome, VS Code, mobile and CLI emitters check this before they send. The web emitter does not: in the Desktop window, Stop and Regenerate in a local chat still send the event name, without any chat text, when the person agreed to analytics. That is a gap to close, not a decision.

## How an event travels

```mermaid
flowchart LR
    A["App emitter<br/>web, mobile, Chrome, VS Code, CLI"] --> B["POST /api/analytics/events"]
    C["Server code<br/>upload, project, research, work"] --> D
    E["Cost meter"] --> D
    F["Audit trail"] --> D
    B --> D{"Consent recorded for the current notice<br/>and every workspace allows it?"}
    D -- "no, or cannot be read" --> X["Nothing is stored"]
    D -- yes --> G["product_analytics_events"]
    G --> H["Milestones: first chat, first useful response, activation"]
    H --> G
    G --> I["Nightly roll-up"]
    J["Accounts, plans, messages, cost"] --> I
    I --> K["product_metric_days"]
    G --> L["Staff console"]
    J --> L
    B -. "web only, switched off" .-> M["PostHog"]
```

**Three ways an event starts:**

1. **An app reports it.** Used only for what the server cannot see, such as a person pressing Stop. Each app wraps the shared emitter in the contract file and supplies its own way to send. The CLI is written in Rust and reads its names from the same TypeScript file when it is built.
2. **Server code reports it** with `trackProductAnalyticsEvent`, at the place where the thing happened.
3. **The server derives it** from a record that already exists: the cost meter (`trackMeteredCapability`), the audit trail (`trackAuditedProductEvent`), or the account's own history (the three milestones).

**The gate.** `isProductAnalyticsAllowed` in `apps/web/lib/server/product-analytics.ts` runs for every write, whichever way the event started. An app cannot skip it. If the consent record or the workspace policy cannot be read, nothing is stored.

**Sending is best effort.** An event is never retried, and a failed event never breaks the action it describes. Lost events are lost. The ingest route answers with how many it accepted and rejected.

**The nightly roll-up** (`/api/cron/roll-up-product-metrics`, time in `vercel.json`) computes every metric for the UTC day that ended, stores it, keeps a snapshot of how many accounts pay, then deletes old events. A night that does not run is not filled in later (`INFRA-SCHEDULED-JOB-FAILURE-UNSEEN-01`).

## The event contract

One file owns the names, apps, outcomes, labels and limits: `packages/contracts/types/src/product-analytics.ts`. `normalizeProductAnalyticsEvent` drops an unknown event, an unknown app, a bad date, and any label that is not in `PRODUCT_ANALYTICS_PROPERTY_KEYS`. An event in `PRODUCT_ANALYTICS_OUTCOME_EVENTS` without an outcome is refused, because it would change the total and not the result.

The tables below give the state of each declared event on main. **Never written** means the name exists and nothing in our code sends it today.

### Account and first steps

| Event                   | Means                                                             | Written by                               | Know this                                                                                                                     |
| ----------------------- | ----------------------------------------------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `signup`                | A new account accepted the terms on the sign-up page              | `apps/web/app/api/terms/accept/route.ts` | Stored only if consent is already on record at that moment, so it misses most new accounts. Count sign-ups from `profiles`    |
| `first_chat`            | The first assistant response of any outcome                       | Derived                                  | Follows `assistant_response`, and shares its gap                                                                              |
| `first_useful_response` | The first response that finished                                  | Derived                                  | The same                                                                                                                      |
| `activation`            | The first moment with a finished response and one use beyond chat | Derived                                  | The same. The list of uses is `CAPABILITY_MILESTONE_EVENTS`                                                                   |
| `plan_changed`          | A plan, seat or billing change                                    | Audit trail                              | Many billing actions share this name, also refused and scheduled ones. Only some carry both `planTier` and `previousPlanTier` |

### Use of a feature

| Event                                                        | Written by                                          | Know this                                                                                                           |
| ------------------------------------------------------------ | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `file_uploaded`                                              | `apps/web/lib/server/chat-attachment-completion.ts` | Files attached to a chat. It carries no outcome                                                                     |
| `project_created`                                            | `apps/web/app/api/projects/route.ts`                |                                                                                                                     |
| `library_item_opened`                                        | `apps/web/app/api/files/[id]/route.ts`              | Written each time a stored file is fetched, so one look can count more than once                                    |
| `research_started`                                           | `apps/web/lib/services/research-report-service.ts`  | Always says `web`, whichever app asked                                                                              |
| `connector_connected`, `skill_installed`, `plugin_installed` | Audit trail                                         |                                                                                                                     |
| `remote_session_started`                                     | Audit trail, when pairing begins                    | Remote Control is switched off (`REMOTE_CONTROL_RELEASE_STATE`), so expect none                                     |
| `work_started`, `browser_session_started`                    | **Never written**                                   | They wait for cost categories that the cost meter does not have                                                     |
| `code_session_started`, `voice_session_started`              | **Never written**                                   | The sandbox and transcription cost rows do not say which app they came from, and an event without an app is dropped |

### Quality of the result

| Event                                               | Written by                                            | Know this                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `assistant_response`                                | Cost meter                                            | **Missing for AGI Code turns**: their cost rows carry no app. A turn paid from the Free allowance carries its app in code since 2026-12-29, not deployed. A live voice session gives one event for each backend model that answered in it, usually one, and never one for each turn. Two background calls for one question can add an event of their own when they are switched on: the shadow copy of a model rollout, and the check that picks the response size |
| `response_regenerated`                              | Web, mobile, Chrome, VS Code                          | The CLI does not send it                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `generation_stopped`                                | Web, mobile, Chrome, VS Code, CLI                     |                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `tool_call`                                         | Cost meter                                            | Only paid searches reach it (web, image and places), not every tool                                                                                                                                                                                                                                                                                                                                                                                                |
| `citation_rendered`                                 | Web, on a research report                             | One event each time a report is shown, not per citation. It fails when a citation number has no source in the list. A report without citation numbers sends none                                                                                                                                                                                                                                                                                                   |
| `file_processed`                                    | The upload code                                       | A failure means the file check refused the file                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `code_suggestion_resolved`                          | VS Code inline commands                               | Accepted or dismissed                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `work_run_finished`, `research_run_finished`        | `apps/web/lib/services/agent-notification-service.ts` | Always say `web`. The first one counts every run of the cloud agent runtime, so also ordinary chat replies and research that run there. A cancelled run is not counted                                                                                                                                                                                                                                                                                             |
| `browser_action_finished`, `remote_action_finished` | Audit trail                                           | The second one counts computer use. A hosted chat writes one event for each action; automation on the person's own device writes one for each run                                                                                                                                                                                                                                                                                                                  |

The public Desktop app shows the hosted web app. Events that the page itself reports from that window say `web`. A chat turn sent from it is marked `desktop` in the request, so `assistant_response` and `tool_call` say `desktop`. The two sides of `regenerate_rate` and `stop_rate` therefore cannot be compared by app.

### Labels

`properties` may hold only the allowed keys, with a short value. Values come from code, not from a person: never put typed text, a file name, an address or an id in one. `attempt` is allowed, but no code sets it (`OBS-TOOL-RETRY-RATE-EMPTY-01`). The server adds the device class and operating system from the request, and leaves them empty when it cannot tell or when the event came from the server itself.

## Names for a new event

The existing list follows most of this and has older exceptions (`signup`, `activation`, `tool_call`, `assistant_response`, the `first_` names). Do not rename them: old rows keep their names.

1. Object first, then a past-tense verb, in lower snake case: `artifact_published`, not `publishArtifact`.
2. The name never contains a value. `connector_connected` with a label, not one event per connector.
3. Reuse a verb already in the list before you add one: `started`, `finished`, `created`, `opened`, `uploaded`, `installed`, `connected`, `changed`, `resolved`.
4. Use `_finished` with an outcome for something that can fail. Do not add a separate `_failed` event.
5. One question, one event. If no metric or decision will read it, do not add it.

The two guides listed below agree on one casing and on fixed names without values, and differ on the tense. We keep the past tense, because our events state facts that are done.

## Consent, privacy and retention

- **Consent.** The purpose is `product_analytics` in `apps/web/lib/consent-purposes.ts`. The account's latest answer must be yes, and it must be for the current notice (`PRODUCT_ANALYTICS_NOTICE_VERSION`). On the web the cookie banner and the setting in Settings, Privacy write the same record. On main, a yes that is stored on one account does not pass to the next person who signs in to the same browser: their own account's answer counts, or they are asked (`reconcileCookieConsentWithAccount`). A yes given while nobody is signed in goes to the account that signs in next, unless that account has said no or answered later. In a browser that sends Global Privacy Control the page reports nothing. Events that the server writes still follow the account's recorded answer.
- **Consent text.** The notice names each kind of event (`apps/web/lib/consent-purposes.ts`). When the list grows, the text and `PRODUCT_ANALYTICS_NOTICE_VERSION` change with it, so everybody is asked again before an app event is recorded. The current revision is in code since 2026-12-29 and not deployed.
- **Workspace.** An administrator can switch it off for every member (`allowProductAnalytics`). They cannot switch it on for a member. On main, a signed-in member's browser follows the same switch, so Google Analytics stays off there too (`withheldByWorkspace` in `apps/web/shared/lib/cookie-consent.ts`). One gap is open: `WEB-COOKIE-BANNER-UNREAD-WORKSPACE-GRANT-01`.
- **Local switches.** VS Code also follows the editor's telemetry setting. The CLI follows `telemetry.product_analytics`, `DISABLE_TELEMETRY` and `DO_NOT_TRACK`.
- **Outside services.** Google Analytics loads only after the visitor agrees and sends page views with route patterns. PostHog code is on main and off: it needs a key, the US host, and a cookie notice that names it (`FIRST_COOKIE_NOTICE_WITH_POSTHOG` in `apps/web/lib/legal-constants.ts` is empty). It can only forward events that our own server has already stored. What each vendor receives is in [vendor-register.md](../compliance/vendor-register.md).
- **How long.** Events are deleted after the period in the setting `AGI_PRODUCT_ANALYTICS_RETENTION_DAYS`; default and limits are in `apps/web/features/admin/lib/settings-definitions.ts`. If the setting cannot be read, nothing is deleted that night. Daily totals stay. Routing traces have their own shorter period (`AGI_ROUTING_TRACE_RETENTION_DAYS`). [RETENTION_MATRIX.md](RETENTION_MATRIX.md) lists every store.
- **Erasure and export.** Deleting an account deletes its events. Deleting a workspace removes only the workspace reference. The personal data export contains a person's newest events, up to a limit, with the two device labels (`apps/web/lib/server/restricted-user-export-reader.ts`).

What the public notice promises is on the privacy page (`apps/web/app/privacy/page.tsx`). If you collect a new kind of thing, that text changes first, through the Legal/compliance role.

## Model use and provider reliability

| Question                                          | Read                                                                                                               | Limit                                                                                        |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| Which models, providers, plans and apps are used? | `apps/web/features/admin/services/usage-breakdown.ts`, from `provider_cost_events`                                 | Rows without an app show as unknown. The window has a maximum (`MAX_STATISTICS_WINDOW_DAYS`) |
| Is a provider or key failing now?                 | `/api/admin/routing-health`                                                                                        | The current state only. It lives in the key-value store and keeps no history                 |
| How did a provider, model or region do over time? | The `chat`, `first-token` and `completion` objectives, split by segment, in `apps/web/lib/server/slo/catalogue.ts` | Only as far back as the traces are kept                                                      |
| Is cost or speed unusual today?                   | `apps/web/lib/server/slo/anomaly.ts`: the last hour against the usual level                                        | Silent when there are too few turns                                                          |
| Is a new model better than the old one?           | `model_rollout_benchmarks`, shown in Models and routing                                                            | [model-lifecycle.md](../runbooks/model-lifecycle.md)                                         |
| What does one workspace use?                      | `/workspace/usage`, for that workspace's administrators, from `managed_usage_requests`                             | Members, models and days. Never what somebody asked                                          |

Nothing records provider reliability for longer than the trace period. To compare two quarters, a daily total by provider would have to be added.

## Dashboards

Only a platform admin can open `/admin`. A staff member opens `/admin/staff/<role>`, which holds the panels listed for that role in `ROLE_PANELS` (`apps/web/features/admin/lib/staff-role-panels.ts`).

| Where                                   | Shows                                                                                                           | Data comes from                                         | Staff roles with the same panel                  |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------ |
| `/admin#today`                          | What waits for the founder, the daily numbers, people, use, what is broken                                      | `/api/operator?view=kpis`, `/api/admin/overview`        | All, each with its own part of the overview      |
| `/admin#improvement`                    | Reports, problems and fixes of the last day, and a link to `/admin/improvement`                                 | `/api/admin/improvement`                                | Support, Operations, Engineering                 |
| `/admin#operations`, Product metrics    | The keys in `PRODUCT_METRIC_KEYS`, for a chosen window. `paid_subscribers` is stored nightly and not shown here | `/api/admin/product-metrics`                            | Analyst                                          |
| `/admin#operations`, Service health     | Tools, browser, remote devices, files and queues, last day                                                      | `/api/admin/service-health`                             | Operations, Engineering                          |
| `/admin#operations`, Service dashboards | Definitions of service charts, as queries                                                                       | `/api/admin/service-dashboards`                         | Operations                                       |
| `/admin#models`                         | Routing health and model rollout                                                                                | `/api/admin/routing-health`, `/api/admin/model-rollout` | Engineering; Operations sees routing health only |
| `/admin#money`                          | Cost and derived revenue                                                                                        | [cost-accounting.md](cost-accounting.md)                | Finance, Analyst, Engineering by part            |
| `/admin/support`, metrics               | Cases, times, satisfaction                                                                                      | `/api/support/staff/metrics`                            | Support, on this same page                       |

What waits for the founder also comes from `/api/admin/improvement`: decisions of the product improvement engine, support cases that are overdue or unassigned, support mails that never went out, and chats the assistant could not help in. The engine is implemented on main, switched off and not deployed ([its specification](../specs/product-improvement-engine/README.md)).

Service dashboards are text until a metrics backend is connected; the answer says so in `metricsBackendConfigured`. Connecting one is an open founder action in `audit/decisions/founder-actions.md`. `product_metric_days` has no chart: the stored history is used only as the starting count for churn.

**Access.** Both analytics tables are closed to the customer database role. They are read by server code after a capability check, never by a browser. There is no reporting account and no export of these numbers. An export from production needs the founder.

## How to add an event

1. Write the question it answers, and check that no source above already answers it for every account.
2. Add the name to `PRODUCT_ANALYTICS_EVENT_NAMES`, and to the outcome list if it can fail. Keep each list a plain list of strings: the CLI reads this file as text.
3. Raise it once, on the server, where the thing happens. Use an app emitter only for what the server cannot see. Pass the real app.
4. If the notice does not cover it, change the notice and its revision first.
5. For a metric, add its key to `PRODUCT_METRIC_KEYS` in the contract file, its formula in `apps/web/features/admin/services/product-metrics.ts`, its label and group in `apps/web/features/admin/components/ProductMetricsPanel.tsx`, and its row in [success-metrics.md](../product/success-metrics.md). Without the label the panel lists it as not grouped yet.
6. Test with a local account that agreed and one that did not. The first gets one row without typed text, the second gets none.
7. Add the event to the table above, and to its feature in `docs/agent-context/feature-documents.json`; then run `pnpm generate:doc-matrices`.

## How to add a dashboard

- **A staff panel:** write a reader in `apps/web/features/admin/services`, count people through `countedAccount` in `stats-population.ts`, map the route in `ROUTE_CAPABILITIES` (`apps/web/features/admin/lib/staff-capabilities.ts`), and add the panel to `staff-role-panels.ts`. Show "nothing to measure" and "could not be read" as different states, and never show a failed read as zero.
- **A service chart:** add it to `apps/web/lib/observability/dashboards.ts` over an instrument that product code records. `pnpm check:dashboard-producers` fails when nothing records it.

## Checks on the data

| Check                                                                                   | Protects                                                                                                                   |
| --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `packages/contracts/types/src/__tests__/product-analytics.test.ts`                      | The contract: names, labels, consent reading, batching                                                                     |
| `apps/web/lib/server/product-analytics.test.ts`                                         | The gate and the derived events                                                                                            |
| `apps/web/lib/server/__tests__/product-analytics-coverage.test.ts`                      | Every declared event has code that names it. It cannot see that the code never runs                                        |
| `apps/web/features/admin/services/stats-population.test.ts`                             | No product or money statistic counts staff or test accounts. Service health and support numbers count everyone, on purpose |
| `apps/web/features/admin/services/__tests__/product-metrics.live.test.ts`               | Active accounts and retention against a real local database                                                                |
| `apps/web/shared/lib/__tests__/posthog-analytics.test.ts`, `posthog-disclosure.test.ts` | PostHog stays off without consent and without a notice                                                                     |
| `apps/web/lib/server/slo/__tests__/catalogue.test.ts`                                   | Every service objective that has a source reads a table and columns that our code writes                                   |
| `pnpm check:dashboard-producers`                                                        | Each service chart has a producer. AUDIT-DASHBOARD-PRODUCER-NAME-TEXT-CREDIT-01 limits it                                  |

Nobody checks yet that events arrive in the expected numbers, or how many cost rows lack an app. The control plane plan asks for that share as its first measurement (`docs/specs/ceo-dashboard/control-plane-delivery.md`, section I.10).

## Known gaps

- AGI Code, voice, sandbox and Work starts are missing from events, as the tables say. Read these from cost rows until fixed.
- The `file-upload` service objective counts only events that carry an outcome, and `file_uploaded` carries none, so it has no sample.
- The `authentication`, `search` and `notifications` service objectives have no source. No sign-in is recorded with its
  outcome, search history does not say whether a search failed, and a notification row does not say whether it was
  delivered. On main, `/status` and `/sla` say "Not measured" for them.
- Apart from a referral, a new account keeps no record of where it came from: `WEB-SIGNUP-SOURCE-MISSING-01`.
- `product_analytics_events` cannot say what share of people agreed, and the console does not show it.
- No event exists for images, video, artifacts, memory, sharing, scheduled tasks, removing a feature, onboarding steps or session length.
- The plan for a wider system is CP-ANL-01 to CP-ANL-17 in `docs/specs/ceo-dashboard/control-plane-prd.md`. It is a plan, not a description of today.

## External references

Read 2026-12-26. They support the practice, not a claim about our product.

- [Segment: tracking plan best practices](https://www.twilio.com/docs/segment/protocols/tracking-plan/best-practices)
- [PostHog: product analytics best practices](https://posthog.com/docs/product-analytics/best-practices)
- [Google SRE workbook: implementing SLOs](https://sre.google/workbook/implementing-slos/)
- [OpenTelemetry conventions for generative AI](https://github.com/open-telemetry/semantic-conventions-genai), still in development: capture of prompts and answers is off unless switched on
