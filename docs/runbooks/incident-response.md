# Incident Response Runbook

Status: Current
Owner: Platform lead
Last updated: 2026-12-26

Until 2026-08-09 nothing in this repository could reach a human when production
broke. `/api/health` was correct and public, and no scheduled job, uptime
monitor, or alert integration ever called it. This runbook describes what now
detects an outage, where the alert lands, what to do when it arrives, and the
detection gaps that are still open.

**Where production runs today:** on Vercel and Neon, read 2026-12-26
(`docs/architecture/infrastructure.md`, "Where production runs today"). The move to
the Mac Studio is prepared and not done. Until that page says it happened, use the
steps marked "Today"; the `live.sh` steps are for after the move.

**Newer than production.** These are implemented on main and wait for the next web
deployment (`docs/architecture/release-architecture.md`, "Current state"): the
Stripe event replay, the search for paid plans, the mails about provider accounts,
billing faults, security alerts and unread service levels, the warning with too few
samples, and holding back an unchanged alert. Until then, look at the security panel
on `/admin#safety` at least once a week, send a lost Stripe event again from the
Stripe dashboard, and expect a mail on each run while a condition stands.

**Who does what.** Whoever sees it first leads until somebody else says "I have
it". The lead decides, keeps the record with times in UTC, and is the only one who
changes the system or names who does. With one operator the founder holds every
role; an agent may read, compare and draft, and changes production only when the
founder says so in that session. Declare an incident as soon as a customer can see
the failure or data may be involved; standing one down costs little. A company we
depend on that is down, or an account there that is empty, has its own page:
`docs/runbooks/provider-outage.md`.

## What detects an outage

| Detector                              | Where                                                          | Cadence                                             | Reaches a human?                                                                                                                                                       |
| ------------------------------------- | -------------------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/cron/health-probe`              | `apps/web/app/api/cron/health-probe/route.ts`                  | every 10 minutes; :00 and :10 in low-power mode     | yes, through the dispatcher below                                                                                                                                      |
| `/api/cron/evaluate-slo-burn`         | `apps/web/app/api/cron/evaluate-slo-burn/route.ts`             | :05 every hour                                      | yes, when an error budget burns, a cost or latency anomaly appears, or a service level cannot be read                                                                  |
| `/api/cron/drain-background-jobs`     | `apps/web/lib/jobs/job-drain.ts`                               | every 5 minutes; :00, :05, :10 in low-power mode    | yes, when a queue is not draining (`apps/web/lib/server/slo/job-health.ts`)                                                                                            |
| `/api/cron/evaluate-model-rollout`    | `apps/web/app/api/cron/evaluate-model-rollout/route.ts`        | :05 every hour                                      | yes, by email and pager, when a model on trial does worse than the one it would replace                                                                                |
| `/api/cron/page-security-anomalies`   | `apps/web/app/api/cron/page-security-anomalies/route.ts`       | every 30 minutes                                    | yes, through the dispatcher, on a triggered security alert; one that reached nobody answers 500 and is tried again on the next run                                     |
| `/api/cron/reconcile-billed-plans`    | `apps/web/app/api/cron/reconcile-billed-plans/route.ts`        | daily, 01:11 UTC                                    | yes, by email only, when too many subscriptions are charged at another price than ours                                                                                 |
| `/api/cron/reconcile-credits`         | `apps/web/app/api/cron/reconcile-credits/route.ts`             | daily, 00:07 UTC                                    | yes: by email only, on abandoned credit settlements or when too many stored subscriptions differ from Stripe; through the dispatcher, on paid plans it could not apply |
| `/api/cron/replay-stripe-events`      | `apps/web/app/api/cron/replay-stripe-events/route.ts`          | daily, 23:05 UTC                                    | yes, through the dispatcher, when a payment event stays unapplied or the list from Stripe cannot be read                                                               |
| `/api/cron/remind-free-quota-renewal` | `apps/web/app/api/cron/remind-free-quota-renewal/route.ts`     | daily at 07:08 UTC                                  | yes, by email and pager, when a free quota gate is about to lapse, has lapsed or is missing                                                                            |
| `/api/cron/recover-reservations`      | `apps/web/app/api/cron/recover-reservations/route.ts`          | hourly                                              | yes, on every incident channel, when a global Free budget line trips; raised again each run until one delivers                                                         |
| Provider account faults               | `apps/web/lib/server/incident/provider-account.ts`             | when a call is refused                              | yes, through the dispatcher, once a day while a model provider has no credit left or refuses our key                                                                   |
| Billing faults                        | `apps/web/lib/services/billing-fault-alert.ts`                 | when a Stripe event or a customer's check meets one | yes, by email only, once for each fault, such as a paid plan that could not be applied for a customer who asked                                                        |
| `/api/health`                         | `apps/web/app/api/health/route.ts`                             | on request                                          | only if something polls it                                                                                                                                             |
| External heartbeat (Better Stack)     | `apps/web/lib/observability/uptime-heartbeat.ts`               | each probe run                                      | yes, from outside the deployment, when `AGI_UPTIME_HEARTBEAT_URL` is set (see External monitoring)                                                                     |
| External page monitor (Better Stack)  | the Better Stack account, no code                              | every few minutes                                   | yes, from outside the deployment, once the founder creates it (see External monitoring)                                                                                |
| Sentry error tracking                 | `apps/web/instrumentation.ts`, `apps/web/lib/sentry-shared.ts` | on each error                                       | yes, by Sentry's own email, once `NEXT_PUBLIC_SENTRY_DSN` is set and an alert rule exists                                                                              |
| `/status` page                        | `apps/web/app/status/page.tsx`                                 | on request                                          | only if a human opens it                                                                                                                                               |

The probe runs the same `runHealthChecks()` the public endpoint and the status
page run. It calls it directly rather than fetching `/api/health` over HTTP:
building a self-request URL from request headers is a Host-header SSRF vector,
and a self-HTTP hop reports the platform unhealthy for reasons of its own.

**Detection latency is up to 20 minutes for an outage**: the probe runs every
ten minutes and holds the page until a second consecutive run misses, so a
single blip does not wake anyone. With `AGI_DB_LOW_POWER=1` the probe runs only
at :00 and :10, and the failure streak expires after 1,800 seconds
(`FAILURE_STREAK_TTL_SECONDS` in `apps/web/app/api/cron/health-probe/route.ts`),
so the :10 miss of an outage that starts just after :00 expires before the next
run; the page then comes at the next hour's :10 run, up to about 70 minutes
after the outage began (`docs/runbooks/capacity-and-load-testing.md`, low-power
mode). Error budget burn is evaluated once an hour, at :05 (`vercel.json`),
against the objectives
in `apps/web/lib/server/slo/catalogue.ts`; a fast burn over the last hour pages,
a slow burn over the last six hours warns. Both windows and the sample floor are in
`apps/web/lib/server/slo/attainment.ts`. Under the floor there is no burn rate, and a
warning comes only when at least `FEW_SAMPLES_MIN` requests all failed, or on any failure of a
level where each one matters. Every target these detectors protect
is indexed in `docs/product/non-functional-requirements.md`.

The cadences in the table above are the pre-launch schedules. Several, the burn
evaluation, reservation recovery and the free quota reminder among them, change
on launch day; `docs/runbooks/pre-launch-cost-posture.md` owns both schedules
and the checklist that updates this table.

## Where the alert lands

`apps/web/lib/server/incident/dispatch.ts` is the path an incident should take to
reach people. The health probe, the error budget evaluation, the job drain, the
security anomaly job, the Stripe event replay, the Free budget stop, provider account
faults, paid plans that could not be applied, support escalations and a feedback
report sorted as a security problem hand it a key, a severity, a subject and a
body, and it does three things with them, then a fourth when none of them lands.

Some detectors do not use it, or not for every alert, so those alerts have no escalation
and no out-of-band fallback. The free quota reminder and the model rollout evaluation post to
the pager and send their own mail. The billed plan reconciler sends mail only, and so
does the credit reconciler for abandoned settlements and for subscriptions that differ
from Stripe (`BILLING-ALERTS-ONE-CHANNEL-01`). Billing faults send mail only too.
The two comparisons with Stripe mail nobody until enough subscriptions were compared
and the share that differs passes the limit (`STRIPE_RECONCILIATION_MIN_SAMPLE` and
`STRIPE_RECONCILIATION_ALERT_RATIO` in
`apps/web/lib/services/stripe-settlement-reconciliation-service.ts`).

**This is the code on `main`, not yet the build that production serves** (that one is of
2026-12-21). There the security anomaly alert goes only to the pager, and without
`PAGER_WEBHOOK_URL` it leaves a log line and the security panel on `/admin#safety`: read
that panel at least once a week until the next release. That build also has no Stripe
event replay and no alert on a provider account.

1. **Email** to whoever the rotation says holds the pager, through the Resend
   transport (`apps/web/lib/support/handoff/resend-client.ts`). With no rotation
   configured it addresses `AGI_SUPPORT_FALLBACK_EMAIL`, the mailbox
   `apps/web/lib/support/handoff/config.ts` already requires to be monitored.
2. **Pager** webhook, when `PAGER_WEBHOOK_URL` is set. Best-effort: a pager that
   is down never stops the email.
3. **Incident channel** webhook, when `INCIDENT_CHANNEL_WEBHOOK_URL` is set, so
   the second responder sees the first one's context rather than a second copy
   of the alert.
4. **Out-of-band fallback**, tried only when email, pager and incident channel
   all failed: an out-of-band webhook. An alert of the health probe, and no other,
   then also puts a fixed sentence on the status mirror, if one is set up: a page
   outside this deployment that `/status` links to. A paged out-of-band alert
   counts as delivered.

Delivery of the email requires `RESEND_API_KEY`, and that the sender's domain is verified at Resend. Sender
(`AGI_SUPPORT_FROM_EMAIL`) and recipient (`AGI_SUPPORT_FALLBACK_EMAIL`) both default to
`support@agiworkforce.com`, and no record says that anybody reads that mailbox
(`docs/runbooks/support-operations.md`). The `email` line of `/api/health` checks that the key,
`AGI_NOTIFICATIONS_FROM_EMAIL` and both addresses are set, not that a mail arrives, so only the
drill proves it. When none of the channels, the out-of-band fallback
included, reached anyone the dispatcher logs `no human has been told` and the
probe returns **HTTP 500**, so the failed run is visible in the scheduler's log, the
last signal left once email is gone. Today that is Vercel's cron log; after the move
it is `live.sh logs scheduler`. Check it after any deployment that changes
environment variables.

**No channel is confirmed in production.** The last recorded reading of the
production settings, names only and dated 2026-09-16, found no mail key and no pager
address (F12 in `audit/decisions/founder-actions.md`). On 2026-12-26 the public
`/api/health` still reported `email` as not configured. The build it runs on checks only
the key and the notification sender, so one of those two is missing. Until the setup below is done,
expect a customer to be the first detector.

## External monitoring

The crons, `/api/health` and `/status` run inside the deployment they watch
(INFRA-58), so a deployment that stops serving, a scheduler that stops calling
the probe, or an alert path that reaches nobody is silent. Three pieces whose
alerts leave from outside the deployment close that, and none needs
engineering once the variables exist.

| Piece                 | What it notices                                                                                            | Data that leaves the deployment                                                                      |
| --------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Page monitor          | DNS, TLS, the host (Vercel today, the tunnel and the Mac after the move) or the app not answering          | none; the vendor fetches a public page                                                               |
| Heartbeat             | the probe going silent (deployment, cron or secret broken), a critical outage, or a probe alert nobody got | none; a GET with no body, to the vendor's URL                                                        |
| Sentry error tracking | unhandled server and browser errors, with release and environment                                          | scrubbed error events (`apps/web/lib/sentry-shared.ts`); browser events only after telemetry consent |

### What the heartbeat means

After each run that reaches a conclusion, `/api/cron/health-probe` sends one
GET to `AGI_UPTIME_HEARTBEAT_URL`: the URL itself for a healthy run or a
delivered warning, and the URL with `/fail` appended when the run paged a
critical outage (`unhealthy` or `probe_failed`) or when no channel delivered
its alert, of any severity. A critical page sends its `/fail` beside the
alert email rather than after it, so a stalled mail provider cannot use up the
probe's 30-second limit first; a warning waits for the email, because its
delivery decides the signal. Three runs send nothing: one skipped for low
power, one refused for a bad cron secret, and a first miss the probe is still
holding. The held miss stays silent on purpose; with low-power mode the
failure streak expires between :10 and the next :00, so reporting it alive
would resolve an open incident every hour of a sustained outage. The
heartbeat never changes the probe's own answer or status code, and its URL is
never logged, because whoever holds it can silence the monitor.

Only the health probe feeds the heartbeat. With it set, a platform outage
reaches the founder through Better Stack even when `RESEND_API_KEY` is missing
or the email vendor is down. Alerts from the other detectors (error budget
burn, queue health, security, unapplied Stripe events, provider accounts, the
Free budget stop, support escalations) still reach people only through the
dispatcher channels above, so they still need the Resend variables.

### Why the page monitor does not poll `/api/health`

`/api/health` serves a 60 second cache and treats a result older than 120
seconds as stale, so any poll slower than that runs the full checks: a
database query and the Stripe catalog calls. The heartbeat already carries what
`/api/health` would say, at the probe's own cadence.

The page monitor therefore polls `https://agiworkforce.com/privacy`. That page
renders on every request (the root layout reads the CSP nonce), so a check
proves the web functions answer, and nothing on its render path queries the
database (static read of `apps/web/app/privacy/page.tsx` and
`apps/web/app/layout.tsx`, 2026-12-04). It is also on the region-exempt list in
`apps/web/lib/region-access.ts`, so a check from a European location gets the
page and not the 451 that the homepage answers there when the EU block is on.

Today, on Neon, polling `/api/health` from outside would keep the database from ever
suspending, which uses up its allowance. After the move the database is always awake
and such a poll is allowed.

### Setup (founder)

Accounts are created with the company login, never a personal one.

1. **Sentry.** Create the organization with data stored in the **United
   States** (the subprocessor page says so), then a project of platform
   Next.js. Choose "Alert me on every new issue", which emails the account
   owner. In the app's settings, set `NEXT_PUBLIC_SENTRY_DSN` to the project's DSN: today in Vercel, Production scope
   only (a preview would spend the same error quota); after the move as in `docs/MAC_STUDIO_SETUP.md`, step 6. Optional,
   for readable stack traces: `SENTRY_AUTH_TOKEN` (an organization token),
   `SENTRY_ORG` and `SENTRY_PROJECT`; without all three the build skips the
   source map upload and runs exactly as before. The DSN is inlined at build
   time, so it takes effect on the next production deployment.
2. **Better Stack heartbeat.** In Better Stack Uptime, create a heartbeat
   named `health-probe` with a grace period of **15 minutes**. The period depends on
   how often the probe runs: **1 hour** today if `AGI_DB_LOW_POWER=1` is set, because
   it then runs only at :00 and :10 of each hour; **10 minutes** if it is not set, and
   after the move. (A held first miss sends nothing, so two runs can pass without a
   ping.) Today, copy the heartbeat URL into Vercel as `AGI_UPTIME_HEARTBEAT_URL` and
   mark it sensitive. After the move, give it to
   `live.sh setting AGI_UPTIME_HEARTBEAT_URL`, and create a second heartbeat,
   `backup`, every 1 day with 6 hours of grace; its URL goes to
   `live.sh setting AGI_BACKUP_HEARTBEAT_URL`. It also rings within the hour
   when the disk of the machine fills up. Each address is opened once when you
   give it. `live.sh check` then says `connected` for both with the time of the
   last answer, `MISSING` for one that is not there, and names one that did not
   answer.
3. **Better Stack page monitor.** Create a monitor of type "URL becomes
   unavailable" on `https://agiworkforce.com/privacy`, at the shortest
   interval the free plan offers, from any regions.
4. **Who is alerted.** In Better Stack, put the founder's monitored address on
   the heartbeat and the monitor (email is the channel the free plan lists;
   install the Better Stack mobile app too if the plan allows its push
   notifications). Use an address that is not on the domain `RESEND_API_KEY`
   sends from, so one mail provider's outage cannot take both paths.
5. **The in-deployment alerts.** Confirm `RESEND_API_KEY`,
   `AGI_SUPPORT_FROM_EMAIL` (on a Resend-verified domain) and
   `AGI_SUPPORT_FALLBACK_EMAIL` are in the app's settings (today
   `vercel env ls production` shows the names). While one of them is
   missing, or `AGI_NOTIFICATIONS_FROM_EMAIL` is, `/api/health` says `not configured`
   under `email`. A line without those words shows settings, not delivery: only the
   drill below shows that a mail arrives. Leave `PAGER_WEBHOOK_URL` unset: its body carries account
   IDs and support ticket summaries, and Better Stack is not in the subprocessor
   record.
6. Put the settings in service: today a production deployment, which the founder
   orders. After the move `live.sh setting <NAME>` takes each one over at once; one that
   begins with `NEXT_PUBLIC_` also needs `live.sh update` with the running commit. Then run
   the drill below.

Vendor facts read on 2026-12-04 at betterstack.com/pricing and
sentry.io/pricing: Better Stack's free tier lists 10 monitors and heartbeats
together, 1 status page, and Slack and email alerts; Sentry's Developer plan
lists one user, 5k errors, email alerts and a 30-day lookback, with no spend
setting. Not stated for the free tiers, so unknown until the founder sees the
console: Better Stack's shortest check interval, push or phone alerts, and
incoming webhooks.

Browser reports go straight to the DSN's ingest host, so the
Content-Security-Policy built in `apps/web/proxy.ts` adds that one origin to
`connect-src` whenever `NEXT_PUBLIC_SENTRY_DSN` is set
(`apps/web/lib/observability/sentry-ingest-origin.ts` derives it;
`apps/web/__tests__/proxy-csp-sentry.test.ts` covers it). With the DSN unset,
no Sentry origin is allowed.

### Founder drill after setup

Run it once after setup and after any change to these variables. Nothing in
it touches production data.

1. **Heartbeat to founder.** On a laptop, `curl -fsS "<heartbeat URL>/fail"`.
   Expect a Better Stack incident and an email within minutes. Then
   `curl -fsS "<heartbeat URL>"`. That a success ping resolves the incident is
   how the code expects the vendor to behave, not something seen yet; if it
   stays open, record that here, because the probe relies on it.
2. **Probe to heartbeat.** Wait for the next scheduled probe run (:00 or :10
   with low-power mode; every ten minutes without it). The heartbeat's page in Better Stack shows the ping
   arriving. No ping within the period means the probe is not running or
   `AGI_UPTIME_HEARTBEAT_URL` did not reach the deployment.
3. **Page monitor to founder.** Add a second monitor on
   `https://agiworkforce.com/privacy-monitor-drill`, which should answer the
   not-found page with HTTP 404 (open it in a browser first; a redirect to a
   page that answers 200 would make the drill pass without testing anything).
   Expect an incident and an email, then delete that monitor.
4. **Sentry to founder.** In Sentry, open the "every new issue" alert rule and
   use "Send Test Notification"; expect the email. Then, in a browser signed in
   to an account that allowed telemetry in Settings, Privacy, open the
   developer console on agiworkforce.com and run:

   ```js
   setTimeout(() => {
     throw new Error('sentry drill');
   });
   ```

   Expect a new issue tagged with the production release within a few
   minutes. Not seen yet: a browser envelope passing the production CSP, and
   an error thrown from the console reaching Sentry's global handler. No step proves
   a server error reaches Sentry: no safe production trigger exists, so the
   first real server error is the first proof, and a protected drill trigger
   is open engineering work.

5. Record the date and result of each step in the founder-actions entry.

## On-call rotation

The rotation is configuration, never a name in the source tree
(`apps/web/lib/server/incident/on-call.ts`):

| Variable                            | Meaning                                                   | Default |
| ----------------------------------- | --------------------------------------------------------- | ------- |
| `AGI_ONCALL_ROTATION`               | Ordered `handle:email` pairs, comma separated             | empty   |
| `AGI_ONCALL_ROTATION_START`         | ISO timestamp the first shift began                       | epoch   |
| `AGI_ONCALL_SHIFT_HOURS`            | Length of one shift                                       | 168     |
| `AGI_ONCALL_ESCALATE_AFTER_MINUTES` | How long one level holds before the next one is pulled in | 15      |

Who holds the pager at an instant is `floor((now - start) / shift)` modulo the
number of responders, so a handover is a date, not a calendar invitation
somebody has to remember. An entry that is not an address is dropped rather
than paged: an alert addressed to a person who does not exist reaches nobody.

**An empty rotation is honest, not broken.** With nothing configured every
alert goes to the monitored mailbox, exactly as it did before, and the
`Escalation level` line in the body says `support mailbox` rather than a name.

## Escalation

Without a pager vendor there is no acknowledgement signal, so the dispatcher
uses the only one it has: whether the condition is still true on the next
evaluation.

| Level | Reached when                                           | Who is notified                     |
| ----- | ------------------------------------------------------ | ----------------------------------- |
| 1     | first dispatch for this incident key                   | the responder on call               |
| 2     | still firing after `AGI_ONCALL_ESCALATE_AFTER_MINUTES` | that responder and the next in turn |
| 3     | still firing after twice that                          | everyone in the rotation            |

The level is held in the key-value store under `agi-incident:<key>` for six
hours and is cleared the moment the condition clears, so the next incident of
the same kind starts at level 1 again. Some are not cleared at once: an unread
service level expires instead, and a provider account must first go an hour
without a refusal. With no key-value store configured every dispatch is level 1:
escalation degrades to the old behaviour rather than failing the alert.

An unchanged condition does not send a mail on every run. A warning is sent
again after a day. A critical alert is sent again after about an hour, then about
two, four, eight and fifteen hours after the one before, and once a day after
that. A new or worse condition is sent at once, and so is an alert that now
reaches somebody else. The timing is `repeatAfterMs` in
`apps/web/lib/server/incident/dispatch.ts`. The record of what was sent is kept
for the same six hours, so a job that runs once a day mails on each run while its
condition stands. With no key-value store every run mails.

An unchanged condition does not send a mail on every run. A warning is sent
again after a day; a critical alert after about an hour, then two, four and
eight hours, and at most once a day after that. A condition that gets worse is
sent at once. The timing is in `apps/web/lib/server/incident/dispatch.ts`.

## Customer notice

What to write, when, and who approves it: `docs/runbooks/incident-communication.md`.

Publish nothing until the impact can be described accurately, then:

1. Check that `/status` shows the failure. It shows live checks only and cannot be edited. It is
   readable without signing in, and it already states the severity ladder and the notification commitment.
   Signed-in people also get an automatic banner while a check that blocks chat fails
   (`apps/web/lib/server/service-notices.ts`).
2. For a confirmed security incident involving personal data, follow
   `docs/runbooks/personal-data-breach.md`, which owns the regulator and data
   subject clocks. Do not improvise a parallel notice.
3. For an availability incident, the live checks on `/status` are the notice
   while it runs; the page carries no written incident posts. Once the impact
   window is known, publish a dated account at a public address and point to it
   with an in-product message, the channels the privacy policy and `/status`
   name for a personal data incident. Neither exists as a built feature, so both
   are put up by hand during the incident. Do not email a set of affected
   account holders: no operator tool or exercised procedure sends to a list
   (`docs/compliance/README.md`, rule 3). Direct email goes only where the
   account holds the address and a person sends it by hand. Use the template below for the public account and
   for any email sent that way, and keep it to what is known:

   > **Subject:** AGI service disruption on \<date\>, \<impact in five words\>
   >
   > Between \<start\> and \<end\> UTC, \<what did not work\> for \<who was
   > affected\>. \<What we did\>. The service has been \<restored / degraded
   > with a workaround\> since \<time\>.
   >
   > What we know about the cause: \<one paragraph, no speculation\>.
   > What we are changing: \<the follow-ups and their dates\>.
   > If you are still affected, write to \<the contact address\>.

   Never claim a cause that has not been confirmed, never quote an availability
   number that is not measured, and never promise a date the follow-up list
   does not already carry.

## Severity

| Probe severity | Overall status | What is broken                                             | Response                                                                        |
| -------------- | -------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `CRITICAL`     | `unhealthy`    | database unreachable, or no database address configured    | Page now. The platform cannot serve requests.                                   |
| `CRITICAL`     | `unhealthy`    | the key-value store did not answer one read                | Page now. Rate limiting and cached reads fail closed, so turns refuse.          |
| `CRITICAL`     | `probe_failed` | the harness threw, or a dependency hung past the 8s budget | Page now. Health is unknown, which is not the same as healthy.                  |
| `WARNING`      | `degraded`     | Stripe unreachable; chat keeps working                     | Billing only. Handle in business hours unless a launch or renewal is in flight. |
| `WARNING`      | `degraded`     | retrieval index or embedding index absent                  | Search over your own content is blind. Conversations are unaffected.            |

The `degraded` split is deliberate and is asserted by a test: a Stripe outage
must not page as a whole-platform outage, and a retrieval outage must not
either. The cache sits on the other side of that line for the opposite reason:
the product's answer to losing it is to fail closed, so a turn cannot be served
without it.

The probe knows two words, `CRITICAL` and `WARNING`. Customers and postmortems use the
three levels on `/status`. The person who leads chooses the level by what people meet,
not by the mail:

| Level on `/status` | Usually comes from                                                                  | Who acts                                                   |
| ------------------ | ----------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| 1                  | A `CRITICAL` mail that `/status` confirms, or any confirmed access to customer data | At once. For data, `docs/runbooks/personal-data-breach.md` |
| 2                  | A `WARNING` on sign-in or chat, or one big part away for many people                | The same day                                               |
| 3                  | A `WARNING` on payments or search, a failure with a way around, or few people       | In working hours                                           |

There is no round-the-clock cover, and `/status` says so. Do not promise a response time.

## When the bad thing is the release itself

If production broke because of what was deployed rather than a dependency,
revert first and diagnose after.

**Today, on Vercel:** run `node scripts/release/rollback.mjs --reason "..."` from a
laptop. The other way, dispatching **Deploy Production Surfaces** with `rollback`
set, needs that workflow enabled first: it is disabled by hand on GitHub (read
2026-12-26). `/admin/releases` shows what production is serving, what it
last rolled back to, and when the rollback path was last drilled. Full procedure
and limits: `docs/runbooks/release-rollback.md`.

**After the move:** `live.sh update` with the commit that ran before. It keeps the
last three versions, so this takes about a minute, and it goes back by itself when a
new version is not well at the start.

A rollback does not revert the database. If a destructive migration shipped with
the build, go to `docs/runbooks/database-backup-restore.md` instead.

## Triage

First see which address answers 503. If pages answer it with `Authentication is unavailable: no authorized-party
allowlist is configured`, neither `CLERK_AUTHORIZED_PARTIES` nor a valid `NEXT_PUBLIC_APP_URL` reached this
deployment: restore the setting and redeploy, or roll back. If only one API route answers it, read the error in its
body: often that feature is switched off or something it depends on is away. For `/api/health`, read on.

`/api/health` answers 503 when the database, the environment or the cache failed, or when its result is stale
(`"stale": true`). It answers 200 with `degraded` for any other failed check. Start with the database: `work`,
`search` and `vector` read it and fail with it. What was already failing on 2026-12-26 is in
`docs/architecture/infrastructure.md`, "Where production runs today"; do not open an incident for it again.

### `database: unhealthy`

`select 1` against the database failed.

**Today, on Neon**, in order:

1. Open the Neon dashboard for the project. Look for a suspended compute, a used-up
   allowance, an exhausted connection pool or a region incident. The allowance has
   ended the service before; it is recorded as used up until about 2027-01-01.
2. Confirm that `DATABASE_URL` or `AGI_DATABASE_URL` is still set on the Vercel
   project. A rotated or dropped variable looks the same as a dead database.
3. When the data itself is damaged, not merely away, do not repair it by hand:
   `docs/runbooks/database-backup-restore.md`, "Today, on Neon".

**After the move**, on the Mac:

1. `live.sh check`. It names a stopped program, how full the disk is, a tunnel that is
   off, and a restore that is not finished ("SHUT").
2. `live.sh logs postgres`. A full disk and a killed process both say so there.
   For a full disk: free the Mac's own first if that is the full one (stop the
   check machines, delete old builds), else `live.sh enlarge 200`.
   Docker starts it again by itself; `live.sh start` does it at once and leaves
   the rest running. If the virtual machine itself does not answer, `start` restarts it, about two minutes.
3. When the data itself is damaged, do not repair it by hand:
   `docs/runbooks/database-backup-restore.md`, "On the Mac Studio".

`/status` renders the same checks with a timeout, and is the fastest
confirmation that the failure is real and not the probe's own network.

### `cache: unhealthy`

The probe read one constant key and the store did not answer within a second.
The message is always `unavailable`, deliberately: this is a public payload, so
no host, key name or vendor error text appears in it. The reason is on the log
line, under `Cache health check failed`.

Read that line first, because the two causes need opposite responses:

- A quota or rate-limit refusal. The store accepted the connection and rejected
  the command. Today check the Upstash dashboard first, because that account has run
  out before. The limiter then counts in each running copy of the app, and most turns
  go on without a recorded slot (`isSharedStoreQuotaExhausted` in
  `apps/web/lib/rate-limit.ts`); the check still pages. Our own Redis has no such limit.
- A connection or timeout failure. Today confirm `UPSTASH_REDIS_REST_URL` and
  `UPSTASH_REDIS_REST_TOKEN` (or the `KV_REST_API_*` pair) in Vercel, then check the
  vendor's status. After the move: `live.sh logs redis`, then `live.sh start`.

An absent key is not a fault. The probe asks whether the store answers, so an
empty read is a pass and nothing writes the key.

This pages as `unhealthy` on purpose. Rate limiting and cached reads fail closed,
so while it does not answer a turn refuses rather than serving unmetered. Chat is
affected even though the `chat` check can still read healthy: that check resolves
a route, it does not serve a turn.

If the store is not configured at all, `environment` reports the missing core
dependency and the probe issues no command; `key_value` then reads `unconfigured`
rather than `failing`, which is a deploy configuration failure, not an outage.

### `search: unhealthy` and `vector: unhealthy`

One catalogue query answers for both and they fail apart.

- `index schema missing`: `retrieval_documents` or `retrieval_chunks` is absent.
  The retrieval migration has not run against this database. Both checks report
  it, because neither half exists.
- `full text index missing`: the tables are there and the weighted `tsvector`
  index is not, so keyword retrieval falls back to a sequential scan.
- `extension missing`: the `vector` extension is not installed, so every semantic
  query returns nothing. Full text keeps working, which is why this degrades
  rather than pages.
- `embedding index missing`: the extension is present and the cosine index is
  not. Semantic queries still answer and get slower as the table grows.

None of these blocks a conversation. Confirm against the database, then run the
retrieval index migration through the normal migration path rather than creating
an index by hand, so the next environment is not missing it too.

### `work: unhealthy`

A background queue is not draining, or the database did not answer. Fix the database first when it fails too.
Otherwise open the background jobs panel of the staff console, `/admin#operations` (platform administrator only), and follow
`docs/architecture/background-work-and-events.md`, "When something did not run".

### `environment: unhealthy`

Neither `DATABASE_URL` nor `AGI_DATABASE_URL` is set. This is a deploy
configuration failure, not an outage: the last deployment shipped without a
database URL. Restore the variable and redeploy. The check reports only a count,
never names, do not expect the alert to tell you which variable is missing.

### `stripe: unhealthy`

`STRIPE_SECRET_KEY` is unset, `stripe.products.list` or `stripe.prices.list`
failed, or a catalog price that exists under its `agi_*` lookup key cannot be
sold: wrong amount, not tax-exclusive, not USD, a hand-set currency, a wrong
cadence or missing `agi_plan` / `agi_interval` metadata. A catalog point with no
price at all is not configured yet and does not fail the check; checkout stays
closed for it. The public payload stays `unavailable`; the `Stripe health check
failed` log line carries a `step` field (`client`, `products.list`,
`prices.list` or `price.usable`) and, for `price.usable`, each failing key with
its problems. Chat, sign-in and every non-billing surface keep working. Check
status.stripe.com first; if Stripe is up, run
`node scripts/billing/stripe-catalog-sync.mjs --dry-run` with the same key: it
prints what differs from the catalog without changing anything.

### `probe_failed`

The probe could not measure the platform, so the `database` / `stripe` /
`environment` lines in that alert read `not measured` and mean nothing. The
`Failing checks:` line says which one it was: `checks threw` (the harness itself
is broken) or `timed out after 8000ms` (a dependency accepted the connection and
never answered, the usual database or Stripe stall). Treat a timeout as an outage
until `/status`, which races the same checks, says otherwise. The probe pages on
this path whether or not the mail is delivered, and always returns HTTP 500.

### `credit settlement drift`

Subject `[AGI WARNING] <env> credit settlement drift · N terminal`. This is not
an outage: it comes from `/api/cron/reconcile-credits`, and it means `N` durable
credit settlements were abandoned permanently in that run, the provider call
was served, and the reservation delta will never be debited. Balances for those
accounts are now higher than the usage behind them.

It is edge-triggered: `process_credit_settlement_queue()` scans `pending` rows
only, so each job is reported in the single run that flips it to `terminal` and
never again. One mail per invocation at most, so a repeat next day means new
drift, not the same jobs. The error budget evaluation can warn about the same
settlement, as `Entitlement activation` (`apps/web/lib/server/slo/catalogue.ts`).

```sql
select id, user_id, amount_cents, last_error_code, last_error, completed_at
  from credit_settlement_jobs
 where status = 'terminal'
 order by completed_at desc limit 50;
```

`last_error_code` says which failure it was: `RETRY_EXHAUSTED` (12 attempts of a
retryable fault, look for a database fault in that window), `SQLSTATE_*` (a
non-retryable database error, usually a schema or constraint change), or a
`deduct_credits()` rejection code (the ledger refused the debit; the account
state is the thing to inspect, not the queue). The mail carries counts only.
user ids and amounts stay in the database.

Like the health probe, an undelivered alert returns **HTTP 500** so the failed
run is visible in the scheduler's log (Vercel's cron log today, `live.sh logs scheduler` after the move). The settlement work itself has
already committed and is idempotent, so that 500 never double-charges anyone.

### `Stripe events not applied` and `paid plans not applied`

Neither is an outage, but a customer may have paid and be without the plan or
the credits. Stripe stops sending an event again after three days; these two jobs
repair what an outage longer than that left behind.

- `[AGI CRITICAL] <env> Stripe events not applied · N` comes from
  `/api/cron/replay-stripe-events`. It asks Stripe for the events it could not
  deliver, for as long back as `REPLAY_WINDOW_SECONDS` in
  `apps/web/app/api/stripe-webhook/lib/replay-events.ts`, and applies them through
  the webhook's own path. The mail lists the events that failed again or were
  refused, and counts those left over by the limit of one run. Events that failed
  are tried on the next run. Refused ones are not: a person decides. The query in
  the mail shows the reason of each.
- `undelivered Stripe events could not be read` means that this run applied
  nothing. Check that the Stripe key may read events and prices, and that the
  database answers.
- `[AGI WARNING] <env> paid plans not applied · N · <subscription>` comes from
  `/api/cron/reconcile-credits`. It also looks for paid subscriptions that no
  account here holds, applies those it can prove, and mails the rest with the
  reason. Open each one in the Stripe dashboard and compare its customer with the
  account.

Bought credits for which Stripe never made an event are found by neither
(`BILLING-CREDIT-PURCHASE-NO-EVENT-01`). Neither repair has run in Stripe test mode
yet (`BILLING-STRIPE-EVENT-MISSED-01`). Helping the customer:
`docs/runbooks/billing-support-and-refunds.md`.

### `service levels could not be read`

`/api/cron/evaluate-slo-burn` could not read the objectives, or the cost and latency
series, that the mail names, so nothing watches them. The reason is in the log of
that run. If the database check fails too, start there. No mail says that they can
be read again, and the same names failing again within six hours may send none. The
answer of the job tells: `failedObjectives` and `failedSeries` are gone.

### `security anomaly`

The mail names each rule that tripped, its count and its window. The rules are
`DEFAULT_THRESHOLDS` in `apps/web/lib/services/security-monitoring-service.ts`, and
the events are in the security panel on `/admin#safety`. When customer data may be
involved, follow `docs/runbooks/personal-data-breach.md`. A run that cannot read a
rule answers **HTTP 500** and the next run checks again, but no mail says so.

### `identity`, `chat` or `voice` unhealthy, and any other vendor

`identity` means the sign-in provider did not answer twice. `chat` and `voice` are read
from the catalogue and from what real turns recorded: `every route degraded` means each
provider that serves the default model was marked as failing. Files, sandboxes, web
search and mail have no check at all. For all of them, and for a mail that our account
at a provider `has no credit left` or `refuses our key`, follow
`docs/runbooks/provider-outage.md`.

## Data integrity: reconcile before calling it resolved

An outage ends when the product answers again. A data integrity incident ends
when the records agree with each other and with the systems outside this
repository that hold the other half of them, which is a later moment and is
never assumed. Before an incident that touched stored state is marked
resolved, run every reconciler whose records it could have touched, against
the deployment that now serves traffic, and read what each one reports:

| Reconciler                           | What it compares                                                                                                                                        | What it repairs on its own                                                                                                                                                                                |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/cron/replay-stripe-events`     | The events Stripe could not deliver against the events applied here                                                                                     | Applies them. It reports one that failed again or that a person has to settle                                                                                                                             |
| `/api/cron/reconcile-credits`        | Stored subscription state against the payment provider, and the paid plans there against the accounts here; settles the durable credit settlement queue | Settlements, a subscription whose status, period or cancellation differs from Stripe, and a paid plan that no account held. It reports one that Stripe does not know or that it could not repair or apply |
| `/api/cron/reconcile-billed-plans`   | The plan each subscription is stored on against the price the payment provider is charging                                                              | Nothing: a price difference is a decision, not a fault                                                                                                                                                    |
| `/api/cron/replay-stripe-events`     | The payment events Stripe could not deliver; after a restore every one since the copy, with `?since=<its time>`                                         | Applies each missing payment, refund and dispute once                                                                                                                                                     |
| `/api/cron/recover-reservations`     | Usage reservations whose turn is gone against the quota they still hold                                                                                 | Returns the held quota                                                                                                                                                                                    |
| `/api/cron/reconcile-provider-costs` | The settled usage ledger against what each provider reports it charged for the same day                                                                 | Fetches a recent day a provider has no report for                                                                                                                                                         |
| `/api/cron/purge-deleted-accounts`   | The erasure tombstones in the database against the erasure ledger kept outside it                                                                       | Re-arms a tombstone a restore rolled back, then erases                                                                                                                                                    |
| `/api/cron/replicate-object-backups` | Tracked backup copies against the primary bucket and the files the product lists                                                                        | Deletes a copy no listed file uses; a lost file answers 500                                                                                                                                               |
| `/api/cron/drain-background-jobs`    | Job leases against the clock                                                                                                                            | Re-queues a job whose worker died, or dead-letters its last try                                                                                                                                           |

Each is the scheduled route, so running one by hand is the same authenticated
call the scheduler makes:

```sh
curl -i -H "Authorization: Bearer $CRON_SECRET" \
  https://agiworkforce.com/api/cron/reconcile-billed-plans
```

Use the public address: a `*.vercel.app` address asks for Vercel's login first.

A reconciler that answers **HTTP 500** did not finish, and its silence is not a
clean result. The incident stays open until every reconciler that applies has
run clean or its findings are each owned as a follow-up.

## Postmortem

Every severity 1 and severity 2 incident gets a written postmortem within five
working days, from `docs/runbooks/incident-postmortem-template.md`. It is
blameless: the subject is the system that let the failure through, never the
person who typed the command.

A postmortem is finished when each follow-up in it exists as a row in
`audit/prior-audits/active-issues-register.md` with a named owner and a date, or as a defect row in
`audit/registers/known-flaws.md` when it is a known behaviour rather than
work in flight. A follow-up that lives only in the postmortem is a follow-up
nobody owns, which is the failure mode this rule exists for.

### When the same cause comes back

The template's "Has this happened before" section is answered from the earlier
postmortems before anything else is written. When an earlier incident failed
through the same mechanism, the second postmortem is not finished by its
follow-ups, because the first one's follow-ups are what did not hold. It is
finished by an architectural review: a decision record under `docs/decisions/`
that either changes the design that let the same cause through twice, or
states that the risk is accepted, by whom, and what would reopen it. The
postmortem cites that record. A third occurrence of a cause whose record
accepted the risk reopens the record rather than restating it.

## Open gaps

What this response path cannot yet do is tracked as open work, not restated
here. Delete a link when its file is deleted.

- Detection, paging and rotation: `audit/blockers/32-incident-response-open-gaps.md`
  and INFRA-58 in `audit/registers/known-flaws.md`.
- A scheduled job that fails before it can alert anyone:
  `INFRA-SCHEDULED-JOB-FAILURE-UNSEEN-01` in the same register.
- Restoring data: `audit/blockers/31-database-backup-restore-open-gaps.md`.
- Rolling back a release: `audit/blockers/33-release-rollback-open-gaps.md`.
- Recovery objectives and continuity: `audit/blockers/34-business-continuity-open-gaps.md`.
- Personal data breaches: `audit/blockers/37-personal-data-breach-open-gaps.md`.

What good looks like, for comparison: Google's SRE book on
[managing incidents](https://sre.google/sre-book/managing-incidents/) (separate roles, one
live record, an explicit handover; read 2026-12-26).

## Reading these runbooks when everything is down

Every runbook is a Markdown file in this repository, so every clone carries
all of them, and none of them needs the product, the repository host or a
wiki to be read. What each step needs to be carried out is named in the step:
a console, a credential or a command. Keep a clone on the machine an incident
is handled from and pull it after each release, because a runbook that changed
with the release it is recovering from is only current in the new copy.
`docs/runbooks/release-rollback.md` has the rollback path for the case where
the CI system is the thing that is down.

## Verifying the alert path (drill)

Run this after any change to the probe, the health checks, the dispatcher, or
the email configuration. It is the only way to know the path still works,
because a path that is never exercised is indistinguishable from one that is
broken.

1. Deploy a preview build.
2. In that preview's environment set `AGI_ALLOW_INVALID_ENV=1`, because without a
   database address the app refuses to start, and `AGI_ALLOW_NON_PRODUCTION_EMAIL=1`,
   because a Vercel preview otherwise sends no mail and the drill always ends
   undeliverable. Then remove `DATABASE_URL` and `AGI_DATABASE_URL`.
   Both `environment` and `database` then report unhealthy, so overall status is
   `unhealthy`: the same state a real outage produces.
3. Invoke the probe twice with the deployment's cron secret. The first miss is
   held deliberately; the second one dispatches:

   ```sh
   curl -i -H "Authorization: Bearer $CRON_SECRET" \
     -H "x-vercel-protection-bypass: $VERCEL_AUTOMATION_BYPASS_SECRET" \
     https://<preview-deployment>/api/cron/health-probe
   ```

4. Expect `HTTP 200` and a body carrying
   `"alerted":true,"delivery":"delivered","severity":"critical"` with an
   `escalationLevel`, and expect the mail within a minute at whichever address
   the rotation resolves to.
   - `delivery: "undeliverable"` with `HTTP 500` means the probe worked and no
     channel reached anyone. Fix `RESEND_API_KEY` / `AGI_SUPPORT_FROM_EMAIL`.
   - A further call soon after answers `"delivery":"delivered"` without a new mail,
     because the alert is unchanged ("Escalation"). One healthy run clears it.
   - `HTTP 401` with the JSON body `{"error":"Unauthorized"}` means `CRON_SECRET` does not match. `HTTP 401`
     with a Vercel page means the bypass header is missing or wrong. The route is fail-closed and
     will also 401 when no secret is configured at all.
5. Restore the environment variables, remove the two you set in step 2, and redeploy
   the preview.

Step 2 was corrected from the code on 2026-12-26; no run of this drill is recorded.

Local equivalent:
`pnpm --filter @agiworkforce/web exec vitest run app/api/cron/health-probe lib/server/incident`
covers the decision logic (severity split, undeliverable-is-a-failure,
harness-threw, hung-dependency, rotation and escalation) but not real delivery.
It is not a substitute for the drill.
