# Background work and events

Status: Current
Owner: Platform lead
Last updated: 2026-12-26

This page explains everything the product does outside a person's request: scheduled jobs, the job queue,
durable workflows, events, webhooks in and out, and the rules for trying again without doing something
twice. Read it before you add any of these, and when something that should have run did not.

It does not own these facts, and links to them instead:

- Which services exist and how they call each other:
  [`services-and-dependencies.md`](services-and-dependencies.md).
- The schedule to restore on launch day: `docs/runbooks/pre-launch-cost-posture.md`.
- The catalogue of domain events: `docs/standards/domain-events.md`.
- Paging and incident steps: `docs/runbooks/incident-response.md`.
- The chat turn itself: [`chat-turn-pipeline.md`](chat-turn-pipeline.md).

All of it runs inside the web application, `apps/web`. There is no worker service and no message broker.
The improvement runner is a tool for our own engineering and stands outside: it asks the web application for
its tasks and is switched off ([`services-and-dependencies.md`](services-and-dependencies.md)).
Everything below is implemented on main. Production database access is recorded as paused until about
2027-01-01, so jobs that need the database cannot do their work there now
(`docs/work/mac-studio-first-run.md`).

## Which mechanism to use

| You need                                                            | Use                    | Why                                                                                                      |
| ------------------------------------------------------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------- |
| The answer now                                                      | The request itself     | Simplest. Nothing to recover                                                                             |
| A small extra that may be lost                                      | `after()` from Next.js | Runs once the answer is sent. If the process dies, the work is gone unless something else finds it later |
| One action that must happen, and may be tried again                 | A background job       | Stored in Postgres, taken under a lease, tried again, and kept for review when it gives up               |
| Work that runs for minutes, waits, or must continue after a restart | A durable workflow     | Its steps are recorded, so another process can go on from the last one                                   |
| Something at a fixed time, or a sweep over many accounts            | A scheduled job        | One route, called by a timer. Large work should put jobs in the queue rather than do it all              |

## Scheduled jobs

A scheduled job is a `GET` route under `apps/web/app/api/cron/<name>/route.ts`. The schedule is the
`crons` list in `vercel.json`, in UTC, and is the only copy.

| Fact about a job                                                                    | Where it is                                                 |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| When it runs                                                                        | `vercel.json`, `crons`                                      |
| Its role, version, queues, and what happens to its work when a deploy interrupts it | `apps/web/app/api/cron/deployable-components.json`          |
| Allowed run time, and jobs that may overlap                                         | `scripts/config/cron-contract.json`                         |
| A readable table of times                                                           | `knowledge-base/40-systems/observability-and-operations.md` |

What the jobs cover, by the role the registry gives them (the registry has the full list):

| Role             | What it covers                                                                                                             | For example                                                                  |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `billing`        | Resetting, expiring and settling credits; applying lost Stripe events; comparing plans and costs with Stripe and providers | `reset-credits`, `reconcile-credits`, `recover-reservations`                 |
| `cleanup`        | Deleting what is due under the retention rules; ending runs whose process died                                             | `purge-deleted-accounts`, `enforce-domain-retention`, `reap-agent-runs`      |
| `queue-drain`    | Running queued jobs; queueing audit events for customers                                                                   | `drain-background-jobs`, `drain-audit-streams`                               |
| `observability`  | Watching health, error budgets, security events and free quotas, and alerting us                                           | `health-probe`, `evaluate-slo-burn`                                          |
| `connector-sync` | Renewing mail watches; refreshing directories and live artifacts                                                           | `renew-gmail-watches`, `refresh-connector-directory`                         |
| `scheduler`      | Starting the scheduled tasks people created                                                                                | `run-schedules`                                                              |
| One job each     | Search index, unused sandboxes, file backups, daily metrics, model rollout                                                 | `index-retrieval-documents`, `reclaim-sandboxes`, `replicate-object-backups` |

### Who calls them

| Question               | On Vercel, production today                           | On our own machine, prepared                                                          |
| ---------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------- |
| The timer              | Vercel cron                                           | `infrastructure/self-host/scheduler.mjs`, which reads the release's own `vercel.json` |
| A run that failed      | Not tried again. The next one runs at its normal time | Tried again only when the application was not reached at all                          |
| A run that was missed  | Lost                                                  | Made up once, if it is less than 26 hours old                                         |
| A run still going      | A second one can start beside it                      | The new one is skipped, and the log says so                                           |
| The same run twice     | Possible                                              | The last run time is on disk, so a restart does not repeat it                         |
| Reachable from outside | Yes, and refused without the secret                   | No. The gateway answers 404                                                           |

The Vercel column follows its own description of delivery as best effort
(<https://vercel.com/docs/cron-jobs/manage-cron-jobs>, read 2026-12-26). So every job must be safe to miss and
safe to run twice: it looks for work that is due, and never assumes the last run happened.

Each call carries `Authorization: Bearer` with `CRON_SECRET`. `verifyCronRequest` in
`apps/web/lib/server/cron-auth.ts` compares it, slows down a caller that guesses, and refuses everyone when
the secret is missing, on a developer's laptop too.

**Low-power mode.** With `AGI_DB_LOW_POWER=1`, almost every job that runs more than once an hour answers
`{"skipped":"db_low_power"}` after the first 5 minutes of each hour, so the database can sleep
(`apps/web/lib/server/cron-low-power.ts`). A skipped run is not a fault. The mode was seen working in Production on
2027-01-01. Three jobs still run outside those minutes when a note in the key-value store says there is work:
`drain-background-jobs` when a queued job is due, `drain-audit-streams` when a workspace streams, and `health-probe` to
confirm a first miss. `docs/runbooks/pre-launch-cost-posture.md` says how long the database is awake and how to check it.
`docs/runbooks/capacity-and-load-testing.md` says what users notice.

### Add a scheduled job

1. Create `apps/web/app/api/cron/<name>/route.ts`. Call `verifyCronRequest(request)` first and answer 401 when
   it refuses. Declare `runtime` and `maxDuration`, limit every loop with a named constant the code reads, and
   write one log line for each run.
2. Make it safe to run twice and to stop halfway: take rows that are due, in batches, and commit each batch.
3. Add it to `crons` in `vercel.json` with five fields. Give it a minute from 0 to 3, so that a late call is still inside the window and low-power mode never
   starves it, and a time no other long job uses. If it runs more than once an hour, call
   `lowPowerCronSkip()`. Housekeeping runs once a day or less. A job that runs more often than once a day must also be
   added to `PRODUCT_CADENCE_CRONS` (a promise to customers) or `MONITORING_CRONS` (never more often than the interval
   set there) in `apps/web/__tests__/cron-schedule-coverage.test.ts`, with the reason in the comment above the lists.
4. Add an entry to `apps/web/app/api/cron/deployable-components.json`: role, version with a changelog line,
   queues it writes to or reads from, and what a deploy does to its work.
5. Declare the route under `machine` in `packages/contracts/types/src/route-authentication.json`.
6. Run `pnpm check:cron-contract`, `pnpm check:route-account-gate`, and through `scripts/dev/light-job.sh` the
   tests `cron-registration.test.ts` and `deployable-components.test.ts` in `apps/web/app/api/cron`, and
   `cron-low-power-window.test.ts` and `cron-schedule-coverage.test.ts` in `apps/web/__tests__`.
7. Add its time to the table in `knowledge-base/40-systems/observability-and-operations.md`.

The self-hosted scheduler needs nothing more: it reads the new entry at the next release.

## The job queue

One Postgres table, `background_jobs` (`apps/web/db/neon/0208_background_jobs.sql`), holds every job.
`apps/web/lib/jobs/job-queues.ts` owns the queues, the job kinds, and each queue's limits: how many at once, how
many attempts, how long to wait, how long a lease lasts, how long finished and dead jobs are kept. Read the
numbers there.

| Queue              | What its jobs do                                                                                                                                                                                      |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `notifications`    | Scheduled-task results, delayed device notifications, product updates, telling members that their workspace will be deleted                                                                           |
| `email`            | Scheduled-task mail, "your export is ready" mail, telling our reviewers about reported content                                                                                                        |
| `webhooks`         | Developer webhooks, audit events to a workspace's log system, device revocation at the relay, account status at the identity provider                                                                 |
| `data-deletion`    | Account erasure that is due, project files that were removed                                                                                                                                          |
| `file-processing`  | Deleting refused or abandoned uploads                                                                                                                                                                 |
| `research`         | Settling the cost of a research report                                                                                                                                                                |
| `event-triggers`   | Starting a person's task because an outside event arrived                                                                                                                                             |
| `media-generation` | Moving an image generation forward                                                                                                                                                                    |
| `data-export`      | Building and expiring export archives                                                                                                                                                                 |
| `mcp-tasks`        | Asking a remote tool server whether its long task is done; one job is one question                                                                                                                    |
| `improvement`      | Reading one report about the product and matching it to known problems; telling one person that a fix for what they reported is out. Switched off (`docs/specs/product-improvement-engine/README.md`) |
| `voice`            | Ending a live voice session when its paid time is over, and settling it                                                                                                                               |

The engineering tasks of the improvement engine are not jobs. They are rows of `improvement_tasks` with a lease of
their own, and only the improvement runner takes them (`claimTask` in `apps/web/lib/improvement/tasks/claim.ts`).

### The life of a job

```mermaid
stateDiagram-v2
  [*] --> queued: enqueueJob
  queued --> running: claimed under a lease
  running --> succeeded: the handler finished
  running --> queued: failed, attempts left, wait longer
  running --> queued: lease ran out, worker died
  running --> dead: permanent failure or no attempts left
  queued --> cancelled: cancellation requested
  running --> cancelled: the worker saw the request and stopped
  dead --> queued: staff press retry
  succeeded --> [*]: deleted after its keep time
  cancelled --> [*]: deleted after its keep time
  dead --> [*]: deleted after its review time
```

- **Adding.** `enqueueJob` in `apps/web/lib/jobs/job-service.ts` needs an idempotency key. The same key in the same
  queue returns the first job. Pass the transaction you are in, so that the job and the change that caused it are
  saved together or not at all.
- **The key works only while the row exists.** A finished job is deleted after its queue's keep time, and after that
  the same key makes a new job. Work that must never repeat needs its own lasting record.
- **Running.** `drain-background-jobs` calls `drainBackgroundJobs` in `apps/web/lib/jobs/job-drain.ts`. It returns jobs
  whose lease ran out, claims work with `for update skip locked`, shares turns between customers, and starts only
  what fits in its remaining time.
- **In low-power mode.** `enqueueJob`, a failed attempt and a retry by staff note when the job falls due
  (`apps/web/lib/jobs/due-marks.ts`, in the key-value store). The drain reads those notes every five minutes and opens
  the database outside the hourly window only when one is due. A note that is lost costs a wait until the next hour.
- **Before the drain.** The same route also runs one tick of the improvement engine (`advanceImprovement` in
  `apps/web/lib/improvement/advance.ts`): it queues reports, tasks and notices, ends expired work and closes finished
  watches. Switched off, it only ends expired work and tells running tasks to stop.
- **Failing.** Any error means another attempt after a longer, slightly random wait. A handler that knows trying again
  is useless throws `PermanentJobError`, and the job is dead at once.
- **Finishing late.** A worker can only finish a job it still holds. If the lease passed to another worker, its result
  is ignored.
- **Cancelling.** `requestJobCancellation` in `apps/web/lib/jobs/cancellation.ts` stops a waiting job at once and asks a
  running one to stop. No route or screen calls it today, so staff can retry a job but not cancel one.
- **Region.** A job keeps the data region of its workspace, and the drain claims only its own region.

A job can therefore run more than once: a worker may do the work and die before it reports. The handler must accept
that.

### Add a job kind

Add the kind to `JOB_KINDS`, write its handler and register it in `BACKGROUND_JOB_HANDLERS`
(`apps/web/lib/jobs/job-handlers.ts`), and choose a key that comes from the cause (`trigger-event:<event id>`), never
from the attempt. A new queue also goes in the `consumes` list of `drain-background-jobs` in the registry.

## Durable workflows

Long work uses the `workflow` library. The functions live in `apps/web/lib/workflows` and open with
`'use workflow'`; everything that reads the network or the database is a step.

| Workflow                                                         | What it carries                                                | Started from                                                |
| ---------------------------------------------------------------- | -------------------------------------------------------------- | ----------------------------------------------------------- |
| `cloudAgentWorkflow`                                             | Agent and research turns in chat, including waits for a person | `apps/web/lib/workflows/start-cloud-agent-workflow.ts`      |
| `cloudCodeTurnWorkflow`                                          | One turn of a cloud Code session                               | `apps/web/lib/workflows/start-cloud-code-turn-workflow.ts`  |
| `videoGenerationWorkflow`, `videoProviderTaskAttachmentWorkflow` | A video job at its provider until it ends                      | `apps/web/lib/workflows/start-video-generation-workflow.ts` |
| `chatFileIntakeWorkflow`                                         | Checking and preparing a large chat file                       | `apps/web/lib/workflows/start-chat-file-intake-workflow.ts` |
| `retrievalIndexWorkflow`                                         | Indexing one document for search                               | `apps/web/lib/workflows/start-retrieval-index-workflow.ts`  |
| `usageResetReminderWorkflow`                                     | Sleeping until a usage limit resets, then telling the person   | `apps/web/app/api/usage/reset-reminder/route.ts`            |

- On Vercel the runs live in Vercel Workflow. On our own machine `WORKFLOW_TARGET_WORLD=local` keeps them in files on a
  volume, and `resumeLocalWorkflows` in `apps/web/lib/server/local-workflow-recovery.ts` queues unfinished ones again
  at start.
- An agent turn falls back to a normal request when the workflow cannot start or gives no first event in time. Such a
  turn does not survive a restart. `AGI_DURABLE_INITIAL_TURNS=off` forces this.
- A function that lacks the directive is refused at run time, which looks like a workflow that never works.
  `pnpm check:durable-directives` catches it.

## Events

Four different things are called events here. Do not mix them up.

| Kind            | Where it is written                             | Who reads it                                                            |
| --------------- | ----------------------------------------------- | ----------------------------------------------------------------------- |
| Domain event    | As fields on an audit record                    | The audit trail and, for a workspace that set it up, its own log system |
| Trigger event   | `event_trigger_events`                          | The person's scheduled task that asked to run when it happens           |
| Notification    | `apps/web/lib/services/notification-service.ts` | The person, in the application and by mail or device                    |
| Developer event | `developer_webhook_deliveries`                  | A developer's own server                                                |

**Domain events are a contract that is only partly in use.** The catalogue `DOMAIN_EVENTS` in
`packages/contracts/cloud-contracts/src/domain-events.ts` names more events than the product raises. One module mints
them, `apps/web/lib/audit-domain-events.ts`, and only when an audit record of a matching type is written. No queue or
topic carries them, so nothing can subscribe to one today.

| Raised today                                                                                           | Declared only                                                           |
| ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| `identity.session.started`, `identity.session.completed`, `identity.data.exported`                     | All of `chat.*`, `project.*`, `memory.*`, `schedule.*` and `artifact.*` |
| `workspace.member.granted`, `workspace.member.revoked`, `workspace.policy.changed`                     | `billing.reservation.resolved`                                          |
| `billing.subscription.changed`, `billing.credits.exceeded`                                             | `trust.egress.approved`                                                 |
| `connector.grant.granted`, `connector.grant.revoked`, `skill.install.completed`, `trust.egress.denied` |                                                                         |

`RECORDED_GAPS` in `scripts/check-domain-event-emitters.mjs` lists each declared-only event with its reason. The check
fails when one starts being raised and stays on that list, or the other way round.

**Trigger events** are how an outside event starts a person's task. `ingestTriggerEvent` in
`apps/web/lib/triggers/trigger-ingest.ts` finds the matching triggers whose owner may still act, stores the delivery
once, checks the conditions, the pause between runs and the hourly and daily caps, and adds one `event-triggers.fire`
job in the same transaction. The stored row says what became of each delivery: filtered, held back, queued, fired,
failed or dead.

## Webhooks received

Every receiver proves the sender before it acts, and keeps something that tells a repeat from a new message.

| Route under `apps/web/app/api`    | Sender proof                                                                       | Stopping a replay or repeat                                                                                            | When we cannot finish                                                                                                  | Will the sender try again                                                  |
| --------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `stripe-webhook`                  | Stripe signature, at most 60 seconds old, and test or live mode must match our key | Event id in `processed_stripe_events`                                                                                  | 503 while another delivery works on it; 500 after a failure                                                            | Yes, for up to three days in live mode [1]. We also fetch it daily (below) |
| `github/webhook`                  | HMAC signature                                                                     | Delivery id in `github_webhook_deliveries`. If that table cannot be reached, the event goes on without this protection | 500, and the delivery id is released, when a trigger or an uninstall fails. Reviews and coding tasks run after the 200 | No. Someone must press redeliver at GitHub [2]                             |
| `webhooks/slack`                  | Slack signature, at most 5 minutes old                                             | Event id for each trigger; `slack_assistant_runs` for the assistant                                                    | 503 with `Retry-After` when a trigger could not be queued. The assistant works after the answer                        | Yes, up to three times, and it expects an answer within three seconds [3]  |
| `webhooks/slack-interactions`     | Slack signature, at most 5 minutes old                                             | An approval counts once, and only from the linked Slack user                                                           | It answers at once and works afterwards                                                                                | Not relied on. The person can press again                                  |
| `webhooks/gmail`                  | Google identity token for our audience and service account                         | Each mail's message id, and the last history id reached                                                                | 503                                                                                                                    | Yes, until we accept it or it expires [4]                                  |
| `webhooks/google-calendar`        | A token derived for that one channel                                               | Channel and message number                                                                                             | 503 with `Retry-After`                                                                                                 | Yes, on 500, 502, 503 and 504 [5]                                          |
| `webhooks/connectors/[triggerId]` | HMAC with that trigger's own secret, at most 5 minutes old                         | The `id` in the body                                                                                                   | 503 with `Retry-After`                                                                                                 | Up to the sender. The interface shows the address and secret to the person |
| `mobile/iap/apple-notifications`  | Apple's signed payload                                                             | Notification id in the purchase ledger                                                                                 | An error status                                                                                                        | Apple's page on this was not readable here; check it before relying on it  |
| `mobile/iap/google-notifications` | Google identity token, and our package name                                        | Message id in the purchase ledger                                                                                      | An error status                                                                                                        | Yes, as for Gmail [4]                                                      |
| `media/video/openrouter-webhook`  | HMAC signature, at most 5 minutes old                                              | Event key on the video job. The message only wakes the job; the job asks the provider itself                           | 503                                                                                                                    | Not known. The workflow finds the result without it                        |

Sources for the last column, all read 2026-12-26:

- [1] <https://docs.stripe.com/webhooks>
- [2] <https://docs.github.com/en/webhooks/using-webhooks/handling-failed-webhook-deliveries>
- [3] <https://docs.slack.dev/apis/events-api/>
- [4] <https://docs.cloud.google.com/pubsub/docs/push>
- [5] <https://developers.google.com/workspace/calendar/api/guides/push>

Points a newcomer misses:

- A Stripe event we can never handle, such as one for an unknown price, is tried for at least an hour and three
  attempts, then recorded as unprocessable and answered 200. One that only a person can settle is recorded and answered 200 at
  once (`apps/web/app/api/stripe-webhook/lib/unprocessable-event.ts`).
- Stripe does not promise order. A subscription change older than the last one applied is ignored. The comparison uses the
  event's time in whole seconds, and Stripe says two events can share one.
- `replay-stripe-events` asks Stripe once a day for the events it could not deliver, as far back as
  `REPLAY_WINDOW_SECONDS`, so it also covers an outage longer than Stripe tries. It applies them through the webhook's
  own path, plans and bought credits alike (`apps/web/app/api/stripe-webhook/lib/replay-events.ts`). The event id keeps
  one from being applied twice. A late checkout or subscription is read again at Stripe first, so what applies is what
  is true now.
- `reconcile-credits` then compares the subscriptions we hold with Stripe and repairs differences. It also applies a paid
  subscription that no account holds, when it can prove whose it is
  (`apps/web/lib/services/paid-subscription-recovery-service.ts`). What neither job can apply is mailed to us.
- The replay and the search for unheld subscriptions are on main and not deployed. Until they are, a missed one-time
  purchase needs its event sent again from the Stripe dashboard.
- The mobile store routes have nothing to receive yet: the current mobile build sells nothing
  (`apps/mobile/src/features/billing/storePurchases.json`).
- There is no receiver for Clerk webhooks in the code (`docs/compliance/directory-sync.md`).

### Add a receiver

1. Verify the signature over the raw body before parsing, with an age limit. Refuse with 503 when the secret is not set.
2. Limit the body size and the request rate.
3. Store the sender's delivery id under a unique constraint before acting. Do not look first and insert later.
4. Answer 2xx only when the work is saved. Put slow work in the queue. Answer 503 with `Retry-After` when it could not be
   saved, so the sender tries again.
5. Declare the route under `machine` in `route-authentication.json`, and its table in
   `packages/contracts/types/src/idempotency-contract.json`. The guard knows a machine route by its verifier. If yours is
   not in `apps/web/lib/triggers/trigger-signatures.ts` or another module of `MACHINE_PRINCIPALS` in
   `scripts/check-route-account-gate.mjs`, add its module and symbol there. Then run `pnpm check:route-account-gate`. A new
   table needs a migration: `knowledge-base/60-engineering/migrations.md`.

## Webhooks sent

**Developer webhooks** tell a developer's server about their keys, projects and task runs. The event list and the limits
are in `apps/web/lib/developer-api/webhook-events.ts`; the public guide is `/api-docs#webhooks`.

- The signature follows Standard Webhooks (<https://www.standardwebhooks.com>, read 2026-12-26): headers `webhook-id`,
  `webhook-timestamp` and `webhook-signature` (`apps/web/lib/developer-api/webhook-signature.ts`).
- Each endpoint gets its own stored delivery and its own job, `webhooks.developer-delivery`. For key and
  project events the first attempt is made right after the request that caused them; task run events wait for the next
  drain.
- Only a 2xx answer counts as delivered. Redirects are not followed, the address must be `https`, and it must resolve
  to a public address at each attempt.
- A receiver may get the same event twice, and order is not promised. It should remember `webhook-id`.
- An endpoint that is switched off gets nothing new, and a waiting delivery to it is marked failed. Nothing switches an
  endpoint off by itself. The console lists deliveries and can send one again.
- If storing the delivery fails, the event is logged and lost: `WEB-DEVELOPER-WEBHOOK-QUEUE-ATOMICITY-01`.

**Audit events to a workspace's log system.** `drain-audit-streams` adds one job for each workspace that set up a
destination. A failed delivery keeps its place, so nothing is skipped and the receiver may see repeats. Events are sent
in the order of their `stream_position` (0512), up to the highest one that is certainly committed, so an event whose
write finished late is still sent. The format is in `docs/compliance/siem-event-schema.md`.

**Alerts to us.** `notifyIncident` in `apps/web/lib/server/incident/dispatch.ts` sends mail, pager and channel messages.
`docs/runbooks/incident-communication.md` owns those paths. A job may call it on every run: an alert that has not changed is
held back, and `docs/runbooks/incident-response.md`, "Escalation", says for how long.

## Trying again without doing it twice

A call can succeed, fail, or end without an answer. The third case is the dangerous one: the work may have been done.

1. **Classify first.** `classifyRetryError` in `packages/platform/utils/src/retryPolicy.ts` sorts an error into try
   again, try again only if repeating is safe, or stop. A refused connection was never sent. A connection lost halfway
   may have been applied.
2. **Bound every retry** with a count, a growing random wait and a limit on how long a server may ask us to wait.
   `packages/contracts/types/src/retry-contract.json` holds the minimum rules.
3. **Take the key from the cause**, such as the order, the event or the turn. The same cause gives the same key.
4. **Let the database decide.** Insert under a unique constraint and act only if the row is new.
   `packages/contracts/types/src/idempotency-contract.json` lists each kind of work that must not repeat, with its
   table and its code.
5. **Record before you call out.** A usage hold is marked as started before the provider is called, so a crash leaves
   something to clean up.

| Situation                                       | What protects it                                                                                                                                          |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A client repeats a paid or irreversible request | The route demands an `Idempotency-Key` header (`idempotencyKey: 'required'` in `apps/web/lib/api-gateway-policy.ts`)                                      |
| A workspace administrator's write is repeated   | `withIdempotentWrite` in `apps/web/lib/server/idempotency.ts`: the same request gets the stored answer, a different one with the same key gets a conflict |
| A chat turn is repeated                         | The turn's key and a fingerprint of the request on its usage hold                                                                                         |
| A tool that changes something is called twice   | `apps/web/app/api/llm/v1/chat/completions/lib/tool-idempotency.ts`, and the recorded steps of a durable run                                               |
| A webhook, job or trigger arrives twice         | The unique keys described above                                                                                                                           |

## Recovery

These jobs exist because a process can die at any moment. Each one finds work nobody finished.

| Left behind                                                                    | Found by                             | What it does                                                     |
| ------------------------------------------------------------------------------ | ------------------------------------ | ---------------------------------------------------------------- |
| A usage hold of a turn that died                                               | `recover-reservations`               | Gives the held allowance back                                    |
| An agent run or Code turn that never ended                                     | `reap-agent-runs`, `reap-code-turns` | Ends it, so the person sees a failure and not an endless wait    |
| A large file whose check stopped                                               | `sweep-chat-file-intakes`            | Starts it again, or cancels and removes it                       |
| A job whose worker died                                                        | `drain-background-jobs`              | Queues it again, or marks it dead on the last attempt            |
| An engineering task or a deployment whose improvement runner stopped answering | `drain-background-jobs`              | Ends it. A task counts its whole budget as spent                 |
| A sandbox nobody uses                                                          | `reclaim-sandboxes`                  | Deletes it                                                       |
| Credit work left unsettled, or a subscription that differs from Stripe         | `reconcile-credits`                  | Settles it, or repairs it from Stripe, and warns us              |
| A Stripe event that never arrived                                              | `replay-stripe-events`               | Applies it, and warns us about what it could not apply           |
| A paid subscription that no account holds                                      | `reconcile-credits`                  | Applies it when it can prove whose it is, and warns us otherwise |
| A plan charged at another price than ours                                      | `reconcile-billed-plans`             | Warns us and repairs nothing: a price is a decision              |

## When something did not run

1. **Is the timer calling?** On Vercel, open the project's scheduled jobs and their logs. On our own machine,
   `bash infrastructure/self-host/live.sh logs scheduler`. No call at all, for every job, means the timer or the secret.
2. **What did the route answer?** 401: `CRON_SECRET` is missing or differs. `skipped` with `db_low_power`: low-power mode,
   and nothing was known to be due; wait for the next hour. 500 or 503: read the log line; the database may be paused.
3. **Is it one queue?** The staff console has a background jobs panel at `/admin#operations`, fed by `/api/admin/background-jobs`. It shows
   waiting, running and dead jobs for each queue, the reason a job died, and a retry button. Fix the cause before you
   retry. Only the platform administrator can open it ([`administration.md`](administration.md)). With the Engineering
   role, ask the founder to read or retry the job.
4. **Is a queue stuck?** The drain itself raises an alert when the oldest due job waits too long or leases run out. The
   limits are `JOB_HEALTH_THRESHOLDS` in `apps/web/lib/server/slo/job-health.ts`. If the timer itself stops, this alert and
   `health-probe` stop with it, and only an outside heartbeat can notice
   (`docs/runbooks/incident-response.md`).
5. **Is it a webhook?** Look at the sender's delivery log first, then our row: `processed_stripe_events`,
   `github_webhook_deliveries`, `event_trigger_events` or `developer_webhook_deliveries`. Stripe goes on listing an event
   as undelivered after `replay-stripe-events` applied it, so there our row is the answer.
6. **Can you run it by hand?** Yes, once you know it is safe: the same `GET` with the secret, or on our own machine
   `live.sh scheduled <name>`. Locally set `CRON_SECRET` and use a local database. Against production this is an outward action that needs the founder's word.

## Tests and guards

| Area                | Where                                                                                                                                                                                     |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scheduled jobs      | `pnpm check:cron-contract`; `apps/web/app/api/cron/cron-registration.test.ts`; `apps/web/app/api/cron/deployable-components.test.ts`; `apps/web/__tests__/cron-schedule-coverage.test.ts` |
| The scheduler       | `infrastructure/self-host/scheduler.test.mjs`                                                                                                                                             |
| The queue           | `apps/web/lib/jobs/__tests__`; `apps/web/db/neon/background-jobs-migration.test.ts`                                                                                                       |
| Workflows           | `pnpm check:durable-directives`; `apps/web/lib/workflows/__tests__`; `apps/web/lib/server/__tests__/local-workflow-recovery.test.ts`                                                      |
| Triggers            | `apps/web/lib/triggers/__tests__`                                                                                                                                                         |
| Webhooks received   | `apps/web/app/api/stripe-webhook/lib/__tests__`; `apps/web/app/api/github/webhook/delivery-dedup.test.ts`; the `route.test.ts` beside the Slack, Gmail, Calendar and connector receivers  |
| Lost Stripe events  | `apps/web/app/api/cron/replay-stripe-events/route.test.ts`; `apps/web/lib/services/__tests__/lost-stripe-event-recovery.live.test.ts`, which needs a local database                       |
| Webhooks sent       | `apps/web/lib/services/__tests__/developer-webhook-queue-transaction.test.ts` and its neighbours                                                                                          |
| Repeats and retries | `pnpm check:idempotency`, `pnpm check:retry-semantics`, `pnpm check:unsafe-retry`                                                                                                         |
| Domain events       | `pnpm check:domain-event-emitters`; `packages/contracts/cloud-contracts/src/__tests__/domain-events.test.ts`                                                                              |

## Known gaps

- `drain-background-jobs` reads every queue, but its registry entry leaves out `data-export` and `voice`. The work runs;
  the record is incomplete, and the test does not notice a missing queue.
- A review or coding task that GitHub asks for runs in `after()`, once the delivery id is stored. If the process dies then,
  the work is lost, and GitHub's redelivery is taken for a repeat. The person has to ask again.
- An answer by the Slack assistant also runs in `after()`, once Slack has its 200, so Slack does not send the message again
  if the process dies then. The person has to ask again.
- `WEB-IMPROVEMENT-PULL-REQUEST-UNKNOWN-AFTER-CRASH-01`: when the improvement runner dies right after it opened a
  pull request, nobody follows that pull request. `WEB-IMPROVEMENT-WATCH-HELD-BY-UNREAD-01`: unread reports can hold
  a fix in "monitoring" for longer than the time set.
- `INFRA-SCHEDULED-JOB-FAILURE-UNSEEN-01`: a scheduled job that fails waits for its next time, and nobody is told.
- `BILLING-STRIPE-EVENT-MISSED-01`: the repairs for lost Stripe events are not deployed and have not run in Stripe test mode.
- `BILLING-CREDIT-PURCHASE-NO-EVENT-01`: bought credits for which Stripe never made an event are not found.
- `WEB-PR-REVIEW-DEBOUNCE-RACE-01`: two deliveries for one pull request at the same moment can start two reviews.
- No code opens the Google Calendar watch channel that a calendar trigger waits for, so that trigger cannot fire until
  somebody registers the channel.
- The state of each webhook at its sender was not read. The sender's settings page settles it.
- The checks above read source text and have known blind spots: `AUDIT-CRON-ROUTE-TEXT-CREDIT-01`,
  `AUDIT-CRON-SCHEDULE-VALIDATION-GAP-01`, `AUDIT-RETRY-REGISTRY-EMPTY-OBLIGATIONS-01`,
  `AUDIT-UNSAFE-RETRY-CALL-ARGUMENT-BINDING-01` and `AUDIT-IDEMPOTENCY-FENCE-NOOP-CREDIT-01`. A green check is not a
  proof that a handler is safe to repeat.

## Related documents

- `docs/development/ci-and-deploys.md`, "Background components": what a deploy does to running jobs.
- `docs/runbooks/billing-support-and-refunds.md`: helping a customer whose payment event was lost.
- `docs/architecture/RETENTION_MATRIX.md`: how long the tables that hold user or workspace data keep their rows.
- `docs/product/requirements.md`: what scheduled tasks and triggers must do for a person.
