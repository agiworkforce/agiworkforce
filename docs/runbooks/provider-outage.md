# Provider outage

Status: Current
Owner: Platform lead
Last updated: 2026-12-26

What to do when a company or a service we depend on stops answering, or stops answering us: a model
provider, a gateway, sign-in, the database, the key-value store, files, code sandboxes, mail, web search,
payments or Cloudflare. It also covers the case that looks like an outage and is not: our account there is
empty.

This page owns recognising, containing and ending a vendor outage. It does not own:

- Alerts, on-call, severity and the postmortem: `docs/runbooks/incident-response.md`.
- How a message reaches customers: `docs/runbooks/incident-communication.md`.
- Bringing data back: `docs/runbooks/database-backup-restore.md`.
- Moving away from a vendor for good: `docs/runbooks/vendor-migration.md`.
- A model that is bad and not down, and switching one off for good: `docs/runbooks/model-lifecycle.md`.
- One row of facts for each dependency: `docs/runbooks/business-continuity.md`, "Recovery by dependency".

**Where production runs today:** on Vercel and Neon (`docs/architecture/infrastructure.md`, "Where production
runs today"). Steps for our own machine are marked "after the move".

**Not proven:** no vendor outage has been rehearsed. The switches below were read in the code on 2026-12-26 and
each has tests, but nobody has recorded using one in a real outage.

**Newer than production:** points marked **new** are implemented on main and wait for the next web deployment
(`docs/architecture/release-architecture.md`, "Current state"). Until then they do not happen in production.

## The first ten minutes

1. **Write down the time and what you saw.** The first person who sees it leads until somebody else says "I
   have it".
2. **Is it one vendor?** Open `/status` or `GET /api/health`. If the database or the key-value store fails, start
   there: most other checks fail with them, but not Stripe, whose check asks only Stripe.
3. **Is it them or us?** Use the table in the next section. An empty account, a rejected key and a bad release
   all look like an outage from outside.
4. **Contain.** Take the smallest switch that stops people from meeting the failure ("The switches").
5. **Tell people** when they can see it ("Tell customers").
6. **Watch it come back, then undo every switch** ("Back to normal").

Restore service before you look for the cause. That is the usual order in incident work
([Google SRE book, Managing incidents](https://sre.google/sre-book/managing-incidents/), read 2026-12-26).

## How you notice

| Signal                                                                                                                             | What it covers                                                                                                                                                     | What it misses                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mail from `/api/cron/health-probe`, subject `[AGI CRITICAL]` or `[AGI WARNING]`                                                    | Database, key-value store, sign-in, Stripe, retrieval, job queues, the default chat and voice routes                                                               | Files, sandboxes, web search, mail and push have no standing check (`liveProbeGap` in `apps/web/lib/config/dependency-readiness.ts` says why)                                                                                                                                                                                                      |
| The probe's line `chat: unhealthy (every route degraded)`                                                                          | Every provider that serves the default chat model was marked as failing                                                                                            | A picked model with only one route. It never calls a provider; it reads what real turns recorded                                                                                                                                                                                                                                                   |
| Mail from `/api/cron/evaluate-slo-burn`                                                                                            | More failed or slow turns than the objective allows. It names the objective, not the provider or the model. **New:** it also says when an objective cannot be read | Quiet hours: below the sample floor in `apps/web/lib/server/slo/attainment.ts` it says nothing. **New:** there it warns when at least `FEW_SAMPLES_MIN` events of one objective were counted and none worked, or when one payment event or settlement failed. It says nothing there about slow turns. With no traffic every one of these is silent |
| **New:** mail that starts with `[AGI WARNING]` and says that our account with a provider "has no credit left" or "refuses our key" | Our own account with one model provider or gateway. The refused call sends it, then it repeats once a day (`apps/web/lib/server/incident/provider-account.ts`)     | Everything before the first refused call: no balance is watched. Web search, voice, sandboxes, the database and the key-value store are not covered. A refused key is seen in chat only, not in image jobs                                                                                                                                         |
| `/admin#models`, Routing health                                                                                                    | Each provider's breaker, its key's state, and "unfunded"                                                                                                           | It is a page: you have to look                                                                                                                                                                                                                                                                                                                     |
| `/admin#operations`, service health                                                                                                | Every dependency: configured, answering, failing or not observed                                                                                                   | The same                                                                                                                                                                                                                                                                                                                                           |
| The log line with `operationsAlert: managed_account_unfunded`                                                                      | A provider refused a turn because our account is empty                                                                                                             | It is only a log line. Without the mail above it tells nobody                                                                                                                                                                                                                                                                                      |
| A customer or a support case                                                                                                       | Everything the others miss                                                                                                                                         | It is late                                                                                                                                                                                                                                                                                                                                         |

No alert mail leaves until mail is configured, and on 2026-12-26 `/api/health` reported it as not configured in
production. Nothing outside our own deployment watches it either (`INFRA-58`). So today the likeliest first signal
is a person telling us.

## Them or us?

| What you see                                                                                 | Most likely                               | Check                                                                                                                                                                                                |
| -------------------------------------------------------------------------------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Server errors or time-outs from one provider, on several models                              | Their outage                              | Their status page (list at the end)                                                                                                                                                                  |
| "Unfunded" in Routing health, the mail "has no credit left" (**new**), or the log line above | Our account is empty                      | Their billing page. See "An empty account"                                                                                                                                                           |
| Every call refused as not authorised, or the mail "refuses our key" (**new**)                | Our key was removed, expired or changed   | Compare with the last change of settings. A new deployment that lacks one variable does the same. A replaced key goes into the production settings and needs a new deployment, on the founder's word |
| Too many requests                                                                            | Our limit there, or a burst               | Their usage page. The router slows that key down by itself                                                                                                                                           |
| Only one model fails and its neighbours answer                                               | The model was retired or renamed          | Their model list; then `docs/runbooks/model-lifecycle.md`                                                                                                                                            |
| It began within minutes of a deploy or a switch change                                       | Us                                        | `/admin/releases`, and the recent changes in Kill switches. Then `docs/runbooks/release-rollback.md`                                                                                                 |
| Everything fails, and the database check too                                                 | The database, or its allowance            | "The database"                                                                                                                                                                                       |
| Free quota models vanish together                                                            | A gate lapsed, or the provider is on hold | `docs/runbooks/free-quota-models.md`. It is not an outage                                                                                                                                            |

## What the product does by itself

Do not switch anything off before you know what already happened.

- **It tries again, then takes another route.** A failed route is left for the next one before the first word
  reaches the person. A picked model may change provider, never model. Auto may change model.
  (`apps/web/app/api/llm/v1/chat/completions/lib/managed-failover.ts`)
- **On Free it does this for Auto only, and that is new.** When no route of Free's everyday model answers, Auto on
  Free moves to a second model family from another provider (`tierFallbackSlots` in
  `packages/ai/model-registry/catalog/routing-policies.json`), and the server reports which model answered. It stays
  where it is when that call could cost more than the turn may spend, or when an operator paused that provider for
  Free. A Free turn that names its model has no other route while the Free lane is off (`AGI_FREE_LANE_MODE`, off by
  default; `docs/architecture/provider-routing.md`). A phone or browser that kept the model's id from an earlier
  version can name it when nobody picked it. So some Free answers fail when that provider fails, and in production today
  all that use its model do. If the model has a second healthy route, override the route at once
  (`docs/architecture/provider-routing.md`, "Changing the route at run time"), and say so in the notice.
- **It remembers.** A provider that keeps failing is skipped for a while, then tried again. The thresholds and
  times are `DEFAULT_BREAKER_PROFILES` in `packages/ai/routing/src/breaker-profiles.ts`.
- **It never shops around** after a safety refusal, and never leaves a route the person pinned.
- **It never crosses a boundary.** A Local or own-key chat is not moved to our cloud to survive an outage, and you
  must not do it either (`docs/architecture/trust-boundaries.md`).
- **It says so.** The sentences are in `apps/web/lib/server/slo/degradation.ts` and
  `apps/web/app/api/llm/v1/chat/completions/lib/upstream-error-copy.ts`.

**The weak point is a model with one route.** It has nowhere to go, so a turn that picked it fails until that
route is back (`ROUTING-SINGLE-MANAGED-ROUTE-NO-FAILOVER-01`). To see which models have a second route, open
`/admin#models`, routing control: only models with a choice are listed there. A closed model is served by its
creator first (D-2026-12-22-01), so an outage at the creator hits it hardest.

## The switches

All of them are in the staff console, need a fresh proof that it is you, and are written to the audit trail. A
change reaches every running copy of the app within the flag cache time, about half a minute by default
(`FEATURE_FLAG_DEFINITION_CACHE_TTL_MS`).

`/admin` and its tabs, such as `/admin#models`, open for an operator only. A person with a staff role finds the same
panels on the page of that role, `/admin/staff/operations` or `/admin/staff/engineering`.

| Switch                                                 | Use it when                                                                       | Who                               | Where                                                         |
| ------------------------------------------------------ | --------------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------- |
| Kill switch on a **route**                             | One provider of one model is bad and others are good                              | Operator, Operations, Engineering | `/admin#models`, Kill switches                                |
| Kill switch on a **model**                             | The model fails everywhere, or answers wrongly                                    | The same                          | The same                                                      |
| Kill switch on a **provider**                          | Everything from one provider is bad. It takes all its models' routes              | The same                          | The same                                                      |
| Kill switch on a **capability**                        | One feature must stop: web search, cloud execution, images, tasks                 | The same                          | The same. Not every one is refused by the server: see "Files" |
| **Route override** for a model with two or more routes | You want another provider to go first, for staff, a share of accounts or everyone | Operator. Engineering may propose | `/admin#models`, routing control                              |
| **Mandatory restriction**                              | Legal, privacy or security says stop. A rollback cannot reopen it                 | Operator only                     | `/admin#models`. Not for an ordinary outage                   |
| **Checkout and top-ups** off                           | Payments misbehave                                                                | Operator, Operations, Engineering | `/admin#features`, platform levers                            |
| **Automated support answers** off                      | The support agent's model is down and people should reach a person at once        | The same                          | The same                                                      |

Rules for all of them:

- Take the smallest one. Closing a gateway closes every model that only it serves.
- Before you switch off a model or a provider, check what is left: a model whose last route you close is refused for
  everyone who picked it.
- Write each switch and its time in the incident record. A forgotten switch is the next incident.
- The switches live in the database. When it is down you cannot change them, and a copy of the app that starts while
  it is down refuses cloud answers, because it cannot tell what is switched off
  (`apps/web/lib/feature-flags/inference-kill-switches.ts`). **New:** checkout then counts as off
  (`apps/web/lib/feature-flags/platform-levers.ts`).
- The console needs sign-in, so during a sign-in outage expect to lose it.

Changing a setting instead (`AGI_...`) needs a deployment, and a deployment needs the founder's word. On Vercel today that
means deploying again the version that production already serves: a production build of `main` stops
(`docs/architecture/release-architecture.md`, section 12).

## By vendor

### A model provider or a gateway

1. Routing health: is one provider open, or several? Several at once usually means a gateway they share, or our own
   network.
2. If other routes exist, do nothing yet: the router has moved. Check that turns succeed.
3. If people still meet errors, close the bad route, or put a healthy provider first with a route override.
4. If a model has no other route, say so in the notice and name the models that work. Do not swap the model
   behind a name somebody picked.
5. A gateway outage takes every model that has only that gateway. Expect the longest list here.

### An empty account

It is our fault and only money fixes it, so it is a case of its own. Every call to that provider is refused until
somebody pays or raises the limit. Waiting does not help, and the vendor's status page stays green.

- **What people see:** a picked model moves to another route of the same model if it has one, but not on Free. Auto may
  change model once. Otherwise the turn fails with "This model is unavailable right now because of a problem on our side".
- **What you see:** "unfunded" for that provider in Routing health, and the log line
  `managed_account_unfunded` with the provider and whether a gateway stands between. **New:** a warning mail names the
  provider and the next step. It goes through the alert dispatcher, so it reaches the same people as the other alerts.
- **What to do:**
  1. Ask the founder to add credit or raise the limit. It spends money, so no agent and no other role may do it.
  2. A prepaid gateway balance is shared by every model behind it. Treat it as a provider outage meanwhile.
  3. Check the other accounts too. They are filled by the same person on the same day.
  4. After the payment the mark clears by itself when its window has passed. Nothing has to be switched back.
     The mail forgets the fault when the account serves a turn an hour or more after its last refusal, so the next empty
     balance is told again.
- **What is missing:** nobody is warned before the balance is empty, because the mail follows the first refused call. In
  production today no alert names this at all: at most you get the probe's `chat` warning if that account serves every
  route of the default model, or the error budget mail if enough turns fail. So read Routing health and each account's
  balance once a week, and daily when people pay (`docs/runbooks/post-launch-maintenance.md`, Calendar).

The same thing happens with a used-up allowance at the database, the key-value store or the sandbox vendor. The
first two have already stopped the product.

### Sign-in (Clerk)

- **People:** new sign-ins fail. An open browser session is renewed with Clerk about every minute
  ([Clerk, How Clerk works](https://clerk.com/docs/guides/how-clerk-works/overview), read 2026-12-26), so expect
  signed-in people to be affected soon after, although the product's own sentence says an open session is not. Apps
  that hold one of our own device tokens do not depend on that renewal.
- **Health:** the `identity` check, a warning and not a page.
- **Do:** wait for the vendor. There is no second provider and no switch. Never relax a check to let people in.
- **Say:** "Sign-in is not working. Your chats are not affected."
- Local and own-key use on a device goes on.

### The database (Neon today)

- **People:** everything that needs an account fails. Public pages answer. In production today an appeal or a recovery
  request that a signed-out person sends meanwhile can be lost, so support looks for people who wrote by mail. **New:** it
  is stored before the answer, and a form whose request could not be stored says that it was not sent
  (`apps/web/app/api/support/appeal/route.ts`, `apps/web/app/api/support/recovery/route.ts`). The error screens of log-in
  and sign-up say that we have a problem when they can read the incident notice, and give our address.
- **Health:** the `database` check, critical.
- **Do, today:** open the Neon console. A suspended compute, a used-up allowance and a region incident look the same
  from here and need different answers. Then check that `AGI_DATABASE_URL` is still set in Vercel. An allowance ends
  with the month, or with a bigger plan, which is the founder's decision.
- **Do not** restore because of an outage. The data is not damaged; a restore loses the newest part of it.
- **After the move:** `live.sh check`, then `docs/runbooks/incident-response.md`, `database: unhealthy`.

The production database is recorded as paused until about 2027-01-01, so this state is known and not a new incident.

### The key-value store (Upstash today)

- **Down:** the limits on cloud answers fail closed, so turns refuse. Critical.
- **Allowance used up:** milder. The app counts requests per running copy, answers carry the header
  `X-RateLimit-Degraded: shared-store-quota`, and most turns go on. The health check still fails, so it pages.
- **Do:** read the log line `Cache health check failed`; it says which of the two. For the allowance, the console and
  the founder. For a real outage, wait, or move to any Redis server: `AGI_KV_PROVIDER=redis` and `AGI_KV_REDIS_URL`,
  then deploy. The store holds counters and short copies, so an empty one is a safe start.
- **Never** set `AGI_RATE_LIMIT_REDIS_OUTAGE_POLICY=fail-open` to get chat back without the founder: it takes the
  limits away for everyone, and a production deployment that has it refuses to start (`apps/web/lib/validate-env.ts`).

### Files (Cloudflare R2)

- **People:** uploads and downloads fail. Chat without files works.
- **Health:** no standing check. You learn it from errors.
- **Do:** wait, and tell people. The capability switch for uploads only tells the apps to stop offering them
  (`apps/web/lib/services/capability-handshake-service.ts`); no upload route on the server reads it, so an app that
  did not refresh still tries. No copy of the files exists until the backup bucket is configured
  (`audit/blockers/31-database-backup-restore-open-gaps.md`).
- After the move the nightly database backup goes to the same vendor. Look at `live.sh status` the next morning.

### Code sandboxes (E2B)

- **People:** running code, cloud coding sessions and tasks that need a sandbox fail. The answer says that the
  code was not run, and that it is not a limit of the account.
- **Do:** check whether we reached the number of sandboxes our plan allows; that is ours to free or to buy. If the
  vendor is down, close cloud execution with its capability switch: a new coding session is then refused at the
  start, and a chat turn does not try to run code.
- Files inside a sandbox that ended are gone. Tell a person who asks; do not promise to bring them back.

### Mail (Resend)

- **People:** no invitations, codes, notices or replies from support. Mail that is a job (task results, "your export
  is ready") waits and is tried again for hours. Support mail is tried up to five times (`MAX_ATTEMPTS` in
  `apps/web/lib/support/notifications/dispatch.ts`). Other mail is tried twice and then not sent.
- **It also silences us:** alerts leave by the same vendor. The channels that do not are in
  `docs/runbooks/incident-communication.md`. The settlement and billed plan reports have no other channel
  (`BILLING-ALERTS-ONE-CHANNEL-01`).
- **Do:** when it is back, open `/admin#operations`, background jobs, and retry the dead mail jobs. Tell support
  which hours are affected, so they can write to people who waited. The build in production never sends a support mail
  that was held back because no sender was configured. **New:** it goes out once mail works, if it is not older than
  `BLOCKED_SEND_DAYS` in the same file, seven days.

### Web search

- **People:** an answer that wanted the web says that it did not use it. Research finishes with fewer sources.
- **Do:** if it answers slowly or with rubbish, close web search with its capability switch: a clear "not
  available" is better than a slow failure. Our own search provider list is
  `apps/web/lib/web-search/web-search-providers.json` and has one entry. Some models bring their own search and are
  not touched by its outage.

### Payments (Stripe)

- **People:** no checkout, no top-up, no change of card. Plans and credits that people have go on.
- **Health:** the `stripe` check, a warning.
- **Do:** first rule out our own catalog (`docs/runbooks/incident-response.md`, `stripe: unhealthy`). Then switch
  Checkout and top-ups off, so that nobody pays twice. Stripe sends its events again when we or they are back, and
  stops after three days.
- **After:** run `reconcile-credits` and `reconcile-billed-plans`, and look for people who paid and did not
  receive (`docs/runbooks/billing-support-and-refunds.md`). **New:** `replay-stripe-events` applies the events Stripe
  could not deliver, and `reconcile-credits` also looks for paid plans that no account here holds. What they cannot apply is
  mailed to us. Neither has run against Stripe's test mode (`BILLING-STRIPE-EVENT-MISSED-01`), and bought credits without any
  event are not found (`BILLING-CREDIT-PURCHASE-NO-EVENT-01`).

### Cloudflare

- **Today** it carries the names and the files, so an outage can hide the website although Vercel answers. We have no
  second DNS.
- **After the move** it also carries every visitor through the tunnel, so its outage is a full outage. There is no
  second way in by design. Do not open a port of the machine.
- **Do:** their status page, then the outside address of the status mirror if one is set.

### Vercel, the host today

- The whole product is away, and so are its own alerts. Nothing we run can tell you.
- **Do:** wait, and speak through a channel outside (`docs/runbooks/incident-communication.md`). Moving homes during an
  outage is not a plan: the prepared one has never run.

## Tell customers

Use the severity on `/status`: 1 when nobody can use the product, 2 when a major part is away for many, 3 when
there is a way around. `docs/runbooks/incident-communication.md` says who approves a text and where it goes.

- `/status` shows the live checks. It has no place for written posts.
- Say what does not work and what does, in the product's words. Name the vendor only when it is confirmed and helps
  the person, for example "answers from this model".
- Be honest about whose fault it was. If our account was empty, the cause was on our side: say that, and never blame
  the vendor for it. The name of the account and its balance stay internal.
- Never promise a time the vendor did not give, never call it resolved before the failed check has passed, and say
  "your chats are safe" only when the database check passes.
- Give support one sentence they can use, and tell them when it changes.

Sample, to change to the facts: "Since 14:05 UTC some models do not answer. Other models work, and you can
choose one in the model menu. Your chats are safe. Next update at 15:00 UTC."

## Back to normal

1. The vendor says it is over **and** our own check passes: a real turn, a real upload, a real sign-in.
2. Undo every switch you wrote down, one at a time, and look at Routing health after each.
3. Retry dead background jobs whose cause is gone.
4. If money, usage or stored data could have been touched, run the reconcilers in
   `docs/runbooks/incident-response.md`, "Data integrity", before you call it resolved.
5. Write the closing notice.

## Afterwards

Severity 1 and 2 get a postmortem (`docs/runbooks/incident-postmortem-template.md`), also when the cause was a
vendor: how late we noticed and how people met it are ours. Ask four things:

- Did a detector fire, or did a person tell us? If a person did, which signal would have?
- Which model or feature had no second way? Is one worth having?
- Did the product say the truth in that moment? If not, change the sentence at its owner.
- Would an account have lasted longer with a warning at a lower balance?

A defect becomes a row in `audit/registers/known-flaws.md`; a gap in answering incidents goes to
`audit/blockers/32-incident-response-open-gaps.md`.

## How it is tested

| What                                                                   | Test                                                                                                                                                  |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Which failures change route, and which never do                        | `apps/web/app/api/llm/v1/chat/completions/lib/managed-failover.test.ts` and the `managed-failover.*.test.ts` files beside it                          |
| Breaker thresholds, the unfunded mark                                  | `packages/ai/routing/src/__tests__/breaker-profiles.test.ts`                                                                                          |
| An empty account or a refused key tells a person once, then once a day | `apps/web/lib/server/incident/__tests__/provider-account.test.ts`                                                                                     |
| Auto on Free moves to its second model, and a picked model does not    | `apps/web/app/api/llm/v1/chat/completions/__tests__/route.free-auto-fallback.test.ts`; `packages/ai/routing/src/__tests__/free-auto-fallback.test.ts` |
| A kill switch is read where the feature runs                           | `pnpm check:kill-switch-readers`                                                                                                                      |
| The health checks and the probe's mail                                 | `apps/web/app/api/cron/health-probe/route.test.ts`                                                                                                    |
| Every capability has a declared behaviour when it degrades             | `apps/web/lib/server/slo/__tests__/degradation.test.ts`                                                                                               |
| Every dependency has a recovery row                                    | `pnpm check:dr-recovery-table`                                                                                                                        |

To rehearse on a local server, remove one provider's key and send a message with a model that has a second
route, then with one that has none. Do it on local data only. Record the run with `pnpm evidence:record`.

## Known gaps

- Nobody is told that a balance runs low. The mail about an empty account or a refused key follows the first refused call,
  and it is not deployed yet.
- A phone or browser that kept the id of Free's everyday model from an earlier version still sends it, and that
  turn has no second model.
- Files, sandboxes and web search have no standing check. The `email` check says only whether mail is set up, never
  whether it is delivered, and it never pages.
- No test has shown any of this against a real outage, and no drill is recorded.
- There is one search provider of our own, one mail provider, one sign-in provider and one sandbox provider.

## Status pages

Opened on 2026-12-26. A green page does not prove that they serve us.

| Vendor                      | Page                                                                                                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Vercel, Cloudflare          | <https://www.vercel-status.com>, <https://www.cloudflarestatus.com>                                                                                          |
| Neon, Upstash               | <https://neonstatus.com>, <https://status.upstash.com>                                                                                                       |
| Clerk, Stripe, Resend, E2B  | <https://status.clerk.com>, <https://status.stripe.com>, <https://resend-status.com>, <https://status.e2b.dev>                                               |
| Models, gateways and search | <https://status.openai.com>, <https://status.claude.com>, <https://status.cloud.google.com>, <https://status.openrouter.ai>, <https://status.perplexity.com> |
