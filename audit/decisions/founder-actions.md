# Founder actions

Status: Current
Owner: Founder
Last updated: 2026-12-30

Only actions that need the founder: an account, a credential, a signature, a
paid decision, or a call the founder reserves. Engineering work is never listed
here; it lives elsewhere in `audit/` (see `audit/README.md`). An entry is
deleted the moment the action is done and the dependent behaviour is verified
live.

Impact: RELEASE-BLOCKING (a surface cannot ship publicly) · FEATURE-BLOCKING
(one capability stays dark) · EXTERNAL-APPROVAL (waiting on a third party) ·
NON-BLOCKING.

The founder's decisions of 2026-09-15 live in
`docs/decisions/2026-09-15-founder-decisions.md`; the items they resolved were
removed here and their engineering is tracked in `audit/prior-audits/active-issues-register.md` (AGI-35).

The founder's decisions of 2026-10-22 (numbered 1 to 46) settled the OWNER rows
of the UI gap campaign. Each `DEF-` or `REF-` id below is a campaign row still
waiting on the founder; it closes when the action named beside it is done.
Its undecided calls were answered on 2026-11-28 in
[`docs/decisions/2026-11-28-founder-decisions.md`](../../docs/decisions/2026-11-28-founder-decisions.md).

## The launch in order (2026-12-29)

The whole launch on one page. Each line names the place that explains it; where the two differ, that place is right.

**Now, before the database is back**

1. Answer: does a company use AGI for its work today? If yes, the notice has to stand for 30 days before the switch
   (`docs/compliance/server-operator-checklist.md`). If no, the switch can come as soon as the database answers.
2. This Mac: steps 1, 3, 5 and 6 of `docs/MAC_STUDIO_SETUP.md` (its own account for the server, a battery backup, the
   Cloudflare bucket and tunnel, the settings). Save the backup key where you find it without this Mac.
3. Rotate the exposed credentials ("Rotate the credentials printed on 2026-12-04" below).
4. Remove the storage keys of production from the local env files (`DEV-LOCAL-ENV-PRODUCTION-STORAGE-01`).
5. Give AGI Code a private repository. Its copies are all on this Mac.

**When the database answers, about January 1**

6. Step 8 and step 11 of the same guide: copy the data, run the waiting migrations, switch.
7. Turn on the deleted-items purge before the new policy pages are public. They promise erasure after 30 days.
8. In production, check that no plan can be bought: the checkout lever is off, `STRIPE_CHECKOUT_ENABLED` is not on and
   `AGI_BILLING_WAITLIST_OPEN` is not `1`.
9. Step 10: the outside monitor.

**In the two calm weeks**

10. The downloads address and the keys of this Mac ("Give the release Mac its keys" below). Then the CLI first, because
    Desktop and VS Code install it: approve the release of 0.0.11 (`docs/runbooks/cli-release.md`).
11. Chrome and VS Code: upload the packages the agent hands you.
12. Desktop: the first release (blocker 38), with the same keys.
13. Phone: "First store release" and "Give Expo the push credentials" below. Leave France out of the App Store until
    the export declaration is filed.
14. Google: the connector client marked for an AI agent, the verification answer, the security assessment.

**Launch day**

15. Read the go or no-go list of `docs/runbooks/public-launch.md`. Only you may accept a Critical or High row, by a line in
    `audit/registers/release-classification.csv`.
16. Wipe test billing ("Wipe test billing at launch" below), then say go.

**Three answers the launch work still needs**

- Old chat messages hold full Google Places cards (`WEB-PLACES-OLD-ROWS-HOLD-FULL-CARDS-01`). May they be rewritten to
  the place ids Google allows? It cannot be undone. Recommended: yes, after a backup and a report of the rows. The same
  yes covers the stores of agent runs: `pnpm --filter @agiworkforce/web scrub:places-content report` shows them first.
- May a card that had a trial start a second one? Not needed until plans are sold. Recommended: no.
- One paid check of the newest models after the deploy, about 5 to 15 dollars
  (`MODELS-STAGED-SUCCESSORS-NOT-CERTIFIED-01`). Recommended: yes.

## [Billing] Credits without a plan: migration, then the switch (2026-12-24)

A person on Free can buy credits and use them without a subscription (D-2026-12-24-06). It is built
and switched off.

**Exact action**

1. Before the code that carries it is deployed, apply `0488_usage_credits_without_a_plan.sql` with
   0487: `pnpm db:migrate -- apply --target production --confirm-production`. The order matters,
   and nothing refuses a hand deploy in the wrong order (`docs/runbooks/release-rollback.md`).
   The command applies every waiting migration, so read the next entry first.
2. In Stripe, check that the live webhook endpoint sends every event in the table of
   `docs/architecture/billing-and-pricing.md`, section 7.3. Two matter most here:
   `radar.early_fraud_warning.created` and `checkout.session.expired`. Without the first, credits bought with a card the bank warned about
   are not held; without the second, an abandoned checkout keeps counting against what the account
   may buy. Keep the test-mode endpoint on its own address: an event whose mode
   does not match our key is refused.
3. At the release, when plans open and the six conditions in
   `docs/runbooks/release-rollback.md` ("Before credits without a plan are switched on") hold, turn on
   "Credits without a plan" in the founder console. Turning it off again keeps every balance and
   stops it from paying on Free.
4. A held balance is cleared in Admin > Refunds: look the account up and choose "Clear hold" on
   the purchase, once you are sure the buyer is the cardholder.
5. A mail "credits were paid for after the account was erased" names a Stripe payment. Refund it in
   full in the Stripe Dashboard: the account is gone, no credits were added, and nothing refunds it
   by itself.

**Where** Neon, Stripe Dashboard, the founder console.
**How to verify completion** `pnpm db:migrate -- verify` shows nothing pending, and a $10 test-mode
purchase on a Free account shows 800 credits.
**Impact** Step 1 BLOCKING for the next production deploy; the rest NON-BLOCKING until the release.

## [Release] Migrations 0489 and 0490, before the code of `main` (2026-12-26)

The code on `main` stores every piece of feedback with two columns of `0489_feedback_report_identity.sql`,
and deleting an account writes to a table of `0490_product_improvement_engine.sql`. So both come before that
code, as 0488 does. Without them no feedback is stored and no account deletion finishes
(`docs/runbooks/release-rollback.md`).

**Exact action**

1. Read the size of the cost table first:
   `select pg_size_pretty(pg_table_size('public.provider_cost_events'));`. 0490 builds an index on it,
   and model calls cannot write their cost there until the migration ends. Choose a quiet time.
2. Run the command of the entry above once. It applies 0487 and later in order. 0491, 0499 and 0503 build indexes
   without locking their tables and may take long; what to do when one fails is in
   `docs/runbooks/release-rollback.md`, "Deploying by hand: migrations first". A statement that takes
   longer than 120 seconds is stopped: that migration is undone, the ones before it stay, and the code
   must wait until it is settled. In a practice run on 2026-12-29 (PostgreSQL 17, 1.1 GB of made-up data, reads
   and writes going on) all of them took under 10 seconds, and no request waited longer than 0.8 seconds.
3. Do not switch on "Product improvement agents" as part of this. That is a separate decision with its
   own conditions (`docs/runbooks/product-improvement.md`).

If the move to the Mac comes first, `live.sh migrate` applies them to the Mac's copy instead
(`docs/architecture/infrastructure.md`, "The switch, in order").

**Where** Neon.
**How to verify completion** `pnpm db:migrate -- verify` shows nothing pending, and `appliedThrough` in
`scripts/config/production-migrations-applied.json` is the number of the newest file in
`apps/web/db/neon`.
**Impact** BLOCKING for the next production deploy.

## [Billing] The removed Basic plan: Stripe and the stores (2026-12-24)

The code no longer has a Basic plan (D-2026-12-24-05). It reads an account left on Basic as
Free. Only you can finish the outside part.

**Exact action**

1. In Stripe, in test mode and then in live mode, look for an active subscription on a price of the
   Basic product (lookup key `agi_basic_monthly`, and the older $7 and rupee prices listed in
   `docs/runbooks/billing-catalog-migration.md`). None was active on 2026-11-28.
2. If there is one, cancel it, refund it and tell the person. Until then Stripe keeps charging it and
   the account has Free. The first event on such a subscription also sends one alert to the billing
   incident mailbox.
3. Archive the Basic prices: `pnpm billing:stripe-sync --dry-run --archive-retired`, review, then run
   it without `--dry-run`. It leaves a price that a live subscription uses.
4. Take `subscription_basic_monthly` out of `MOBILE_IAP_APPLE_PRODUCT_IDS_JSON` and
   `MOBILE_IAP_GOOGLE_PRODUCT_IDS_JSON` in Vercel, if it is there, and do not create an AGI Basic
   product in App Store Connect or Play Console.
5. Approve migration `0487_invite_plan_defaults_to_free.sql` with the next production migration run.
   An invite that names no plan then gives Free, and so does an unused invite for Basic.

**Where** Stripe Dashboard, Vercel Production environment, App Store Connect, Play Console.
**How to verify completion** The dry run plans nothing for Basic, and no subscription uses a Basic
price in live mode.
**Impact** NON-BLOCKING while checkout is closed; do it before checkout opens.

## [Trust] Two facts the 2026-12-19 /trust review could not settle (2026-12-19)

- Severity 1 record. The /trust Incident handling row said no postmortem was published "because
  no severity 1 has been declared". The repository keeps no incident record that could prove it
  either way, so the row now says only that no postmortem has been published
  (`apps/web/app/trust/page.tsx`, `docs/compliance/trust-claims.json` row 3).
  Action: say whether any incident was declared severity 1 under the ladder on /status
  (`apps/web/app/status/page.tsx`), and if one was, whether a postmortem from
  `docs/runbooks/incident-postmortem-template.md` should be published.
  Verify: the answer is recorded here and the row is reworded to it, with a new review date.
- Storage and cache regions. /subprocessors lists Cloudflare R2 and Upstash as "Global edge", so
  the /trust data residency row and the India notice (sections 00 and 06) no longer say all data is
  in the United States. Action: read the R2 bucket locations or jurisdictions and the Upstash
  database region from their consoles and report them. Verify: the regions are recorded here, and
  /subprocessors, the /trust row and the India notice state them as a dated policy version.
- Impact: NON-BLOCKING (the published rows are true without either answer).

## [Free quota] Renew the terms review before free quota models are switched on (2026-12-05)

- The terms review recorded in `apps/web/config/free-pools.json` (`inventory.termsReview`) ends on
  2026-12-31. The lapse changes nothing at the launch: no free quota model serves today, because their
  provider is held (`docs/runbooks/free-quota-models.md`, "Nothing serves today";
  `POLICY-QWEN-LEGAL-PENDING-01`). Free runs on the plan's own model slots.
- Action: nothing for the launch. If you lift the hold later, ask for the renewal in the same request:
  it is a reviewed code change plus a deploy, after a new reading of the provider's terms.
- Verify: `termsReview.expiresAtMs` is later than that day in the deployed build, and a free quota
  model serves. Impact: none for the launch, FEATURE-BLOCKING for free quota models.

## [Security] Rotate the credentials printed on 2026-12-04 (SEC-W2-EXPOSED-CREDENTIALS-UNROTATED-01)

- A worker printed its shell environment into a session transcript on 2026-12-04; the output also
  reached the model provider's context. Exposed: the GitHub token, the Cloudflare API token (DNS
  and R2), the Apple app-specific password and a desktop update signing key. The session's
  encryption keys and cron secret do not match production (hash comparison, 2026-12-04).
- Action: rotate all four in their consoles, update the places that use them (GitHub secrets,
  local keychain or env files, Vercel if any), and tell engineering which signing key it was
  (Tauri updater key or Electron signing credential).
- Verify: the old tokens are revoked in each console. Impact: RELEASE-BLOCKING (public launch).

## [Privacy] Turn on the deleted-items purge in production (WEB-RECENTLY-DELETED-PURGE-DISABLED-01)

- The purge cron answers "disabled" unless `SOFT_DELETED_RESOURCE_PURGE_ENABLED` (or its console
  lever) is on, so deleted chats, messages, artifacts and projects stay for good, against the
  published recovery window (`docs/security/security.md` section 5.4).
- Action: confirm the setting in Vercel Production, or approve engineering setting it at the next
  deploy. Verify: one `soft_deleted_resources_purged` log line after the next run. Impact:
  RELEASE-BLOCKING (published privacy promise).

## [Models] One paid probe before Automatic makes video again (decision 1)

- You chose Gemini Omni Flash for video; its adapter is merged. Veo 3.1 left the catalog on 2026-12-22
  and the video slots are empty, so Automatic makes no video; three models can still be picked by hand
  (`VIDEO-VEO-SLOTS-SHUTDOWN-2026-10-22` in `audit/registers/known-flaws.md`).
- Action: approve one paid probe (3 s, 720p, text only, about $0.30, local Google key); engineering then
  moves the slot with the probe as its gate evidence. Impact: FEATURE-BLOCKING (video by Automatic).

## [Models] Replace the production Anthropic key

- Every Claude model fails in production: Anthropic answers `401 invalid x-api-key` to the managed key
  (`ANTHROPIC_API_KEY`, last changed in Vercel on 2026-10-10). Seen on AGI Mobile on 2026-12-04, trace
  `6682c2fc32c509399a70a2eabdaea1fe`; a picked Claude model shows "temporarily unavailable because of a service
  configuration problem". Auto is not blocked in code: managed failover skips every route on a rejected key and moves
  to the plan's next provider, and the shared credential breaker keeps later turns off it (`managed-failover.ts`,
  `route-breaker.ts`, tested in `managed-failover.test.ts`; not yet seen in production logs).
- Action: create a key in the company Anthropic console, set it as `ANTHROPIC_API_KEY` for Production and Preview
  in the Vercel project, then redeploy (an environment change reaches only new deployments). Impact: FEATURE-BLOCKING
  (Claude models on every surface).

## [Billing] Switch on usage promotions (decision 25)

- Built and merged: banked limit resets and time-boxed limit uplifts as runtime
  promotions with a cost ceiling and a fail-closed switch. No amount is in code.
- Action: 0390 is applied in production; create the promotions with live values in the staff console's usage
  promotions panel, then turn on its master switch (the `billing_usage_promotions` flag; the switch was added to
  the console on 2026-12-08). Rows: DEF-0029, DEF-0510, DEF-0512, DEF-1687, DEF-1802,
  DEF-2062, DEF-2314, DEF-3162, DEF-3272, DEF-3343.

## [AI artifacts] Switch on AI calls from inside artifacts (decision 23)

- DEF-0333: the redesign is merged and passed independent
  review; it stays off behind `AGI_ARTIFACT_AI_ENABLED`.
- Action: confirm the per-app call counts in `maxArtifactAiCallsPerApp` (`billing-catalog.ts`), then set
  `AGI_ARTIFACT_AI_ENABLED=1` (0380 and 0391 are applied in production). Counsel approves the consent line saying the
  app may save output where its publisher can read it.

## [Connectors] Set the token key in production: it turns thirteen connectors on (2026-12-20)

Checked again on 2026-12-26. The deployment this waited for is done: pull request 714 is part of the
build production serves.

**Read this first** Setting this key turns on every released connector at once, for every plan
including Free. There are thirteen (`SELECTIVELY_RELEASED_CONNECTOR_IDS` in
`packages/contracts/types/src/connector-release.ts`):

| Connectors                                            | What has been seen                                                                                                  |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Gmail, Google Calendar, Google Contacts, Google Drive | Consent and tool calls, end to end, on a local server                                                               |
| Airtable, Canva, Cloudflare, Datadog, Linear, monday  | Connect, one read-only call and disconnect, on a local server on 2026-12-20                                         |
| Notion, Sentry, Todoist                               | Only the connect start and the vendor's page. Never connected end to end (`CONNECTOR-SELF-REGISTERING-UNPROVEN-01`) |

ClickUp, Confluence, Jira and PostHog came off the list on 2026-12-20 (D-2026-12-20-02) and stay off
when the key is set.

**Why founder assistance is required**
The production environment and its secrets are yours, and setting this key is a release: it is
the one thing that stops every released connector from being connected in production today.
**Decide first: the last three** Either sign in once at Notion, Sentry and Todoist on the local app
(the steps are in `docs/work/connectors-readiness/README.md`, "Proving session"), or ask engineering
to take the unproven ones off the list, which is a code change and a deployment. Or accept that they
go live unproven: a connect that fails stores nothing and shows an error.
**Exact action** Generate 64 random hex characters, set them as
`CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY` in the environment production runs in, and redeploy. Keep the
key: grants sealed with a lost key cannot be read again and every person would have to reconnect
(the key ring in `docs/security/security.md` is how it is rotated without that).
**Where** Today the Vercel project `agiworkforce`, Production environment variables. After the move
to the Mac Studio (D-2026-12-25-02), the settings of that server. Take care there:
`docs/MAC_STUDIO_SETUP.md` lists this key among the values you make up for the first start, so
following it releases the thirteen on that server the day it goes live. If a key is already in use
by then, carry the same one over, or people have to reconnect.
**When** The production database is recorded as paused until about 2027-01-01
(`docs/work/mac-studio-first-run.md`), and a connect stores its grant there. Setting the key earlier
gains nothing.
**How to stop** The connectors kill switch in the admin console (Kill switches panel,
`capability.can_use_connectors`, platform admin with step-up; not operated by engineering) closes all
thirteen for everyone. There is no setting for a single connector. Never remove the key to stop
connectors: stored grants could no longer be read.
**Needed input** Nothing but the key you generate; no cost.
**How to verify completion** Settings, Plugins in production offers Connect for the thirteen
instead of saying each needs setup, and one Google connector completes consent there.
**What remains after founder action** The first production connect of each connector, which shows
production's own registration with the vendor and the callback on the production host. A local proof
cannot show that, so make it yourself, or have engineering make it with the review account, before
anyone is told the connector works. Then Google verification (the entry "[Connectors] Google
verification for Gmail").
**Impact** FEATURE-BLOCKING (no connector can be connected in production until it is set)
**Status** FOUNDER ACTION REQUIRED

## [Connectors] Google console: the connector client is not marked for an AI-powered agent (N2, 2026-12-20)

**Why founder assistance is required**
Only the owner of the Google Cloud project can change or create an OAuth client in Google's
console, and a client secret is yours to place.
**What is true today** The client the Google connectors use ("AGI Workforce web" in the project
"AGI Workforce Connectors") does not have "Use this client for an AI-powered agent" ticked.
Google's MCP setup page says a client that calls its Workspace MCP servers must have it and that
without it requests fail with an invalid token, 401 or 403 error
(`docs/compliance/connector-oauth-verification.md`, N2, pages read 2026-12-20). Google's servers
accept the unmarked client today; Google does not say why or for how long.
**What breaks if Google starts enforcing it** Every tool of Gmail, Google Calendar, Google Drive
and Google Contacts that calls Google's servers returns an error: searches and reads, drafts,
and, since 2026-12-20, the email card's Send and the two other Gmail send and draft tools
(`send_composed_email`, `send_draft`, `create_draft_with_attachments`), which before that day
called the Gmail API directly. Nothing is sent, read or changed when that happens; people see
that the connector could not complete the request. It would happen on Google's side with no
change of ours. Reading attachments and the Gmail triggers still call the Gmail API directly
and would not be affected.
**Where** Google Cloud console, project "AGI Workforce Connectors", Google Auth Platform,
Clients, "AGI Workforce web", the checkbox "Use this client for an AI-powered agent".
**Exact action, in this order** Do not tick the live client yet. Two things are unknown: whether
a token from a marked client still works for the two calls that go to the Gmail API directly,
and whether ticking changes the consent page or invalidates the grants people already hold.

1. Create a second OAuth client in the same project (type Web application, the checkbox ticked,
   redirect `http://localhost:3000/api/connectors/oauth/callback`), and hand its id and secret
   to the local test server in the way engineering names at the time (never in chat).
2. Engineering connects the seeded test account through it, runs one call to Google's Gmail
   server, one attachment read and, where the local server can, one trigger registration, and
   records what each returned.
3. If all three work: tick the checkbox on the live client (or, if the console refuses, point
   production's Gmail client pair at a marked client), then engineering runs all four Google
   connectors once through consent and a tool call. If the direct calls fail with a marked
   client, the live client stays unmarked until those two calls no longer go to the Gmail API,
   and this entry says so.

**Needed input** A few minutes in the console; no cost.
**How to verify completion** The client production uses shows the checkbox ticked, and all four
Google connectors have completed consent and a tool call through it afterwards.
**What remains after founder action** The demo recording and the submission in the entry
"[Connectors] Google verification for Gmail", which must use the marked client.
**Impact** NON-BLOCKING today; FEATURE-BLOCKING for the four Google connectors on the day Google
enforces the setting; required before the verification submission
**Status** FOUNDER ACTION REQUIRED (step 1); engineering is ready for step 2

## [Connectors] Release switch (decision 16)

- You decided on 2026-10-22 to keep every connector Coming soon for now. To release one: register its
  OAuth app (the connector entries below), write the Gmail data rule (`founder-decisions.md`
  item 42), then approve flipping `CONNECTOR_RELEASE_STATE`.
- 2026-12-19: you asked for the Google connectors to work first, through Google's own MCP servers,
  then Slack and Microsoft. That answers item 42's transport question; Google now lists those
  servers as generally available, and the data rule exists (`apps/web/lib/connectors/google-user-data.ts`
  and the privacy policy's Google user data section). The selective release list now
  includes `gmail`, `google-calendar`, `google-contacts` and `google-drive`. A released
  connector is offered only where its provider app is configured, so production shows the four only
  where the Google client is in the Production environment; setting it there is yours to ask for.
- Action now: sign in to Google in the in-app browser so the local Gmail consent can finish, and to
  the Google Cloud console so the project's MCP services, OAuth client and test users can be checked
  (`docs/work/connectors-readiness/README.md`). Done 2026-12-19: you signed in, the four connectors
  completed consent, and the Google app's logo and name are current, verified and published.
- Action now, for Google to verify the app's data access: the demo video is recorded and, at your
  request, uploaded to your `agiworkforce` YouTube channel as Unlisted on 2026-12-19 (notes in
  `docs/work/connectors-readiness/google-verification-demo-video.md`). You also asked for the bugs
  found while recording to be fixed and allowed a new recording: the third recording was uploaded
  Unlisted on 2026-12-20 and is the one to submit. Action: watch it, then approve pasting its link
  into Data Access and submitting. Google then asks for a yearly security assessment of the
  restricted Gmail and Drive scopes by an assessor it authorises; Google charges nothing, the
  assessor's price is agreed with the assessor. Until verified, Google warns every user before
  consent and caps the project at 100 users for its lifetime (2 used on 2026-12-19); the product
  stops starting new Google sign-ins at 80 accounts until then (D-2026-12-20-01). After Google
  verifies the app, ask for `CONNECTOR_GOOGLE_OAUTH_APP_VERIFIED=1` in production to lift that.
- Gmail and Outlook (2026-12-07): Google's verification video and reviewer need Gmail reachable,
  and the OAuth callback refuses an unreleased connector (`finish-authorization.ts:65`). Choose
  between releasing `gmail` and `outlook` to paid plans, or engineering a gate that admits named
  review accounts only (N9 in `docs/compliance/connector-oauth-verification.md`). Answered
  2026-12-19 for Gmail: it is released (the entry above); Outlook stays held back.
- Rows waiting on it: DEF-0723, DEF-0743, DEF-0767, DEF-1240, DEF-1920, DEF-2027, DEF-2054, DEF-2074,
  DEF-2083, DEF-2137, DEF-2141, DEF-2166, DEF-3236, DEF-3240, DEF-3262, DEF-3342.

## [Console] GitHub App events, store links and the Slack interactivity URL

- GitHub App console: subscribe the app to Issues and Releases events (decision 20); the shipped
  automation triggers receive nothing until then.
- DEF-3226: once both store listings are public, supply the App Store and Google Play URLs for the
  mobile page (decision 20).
- Slack app configuration: set the Interactivity Request URL to
  `https://agiworkforce.com/api/webhooks/slack-interactions` so the in-Slack Approve and Deny buttons work.

## [Mobile] First store release: the steps only you can take

- Version 1 ships free with no in-app purchases (`apps/mobile/src/features/billing/storePurchases.json`). The listings,
  reviewer notes and `apps/mobile/__tests__/ios-store-submission-config.test.ts` describe that build
  and the test is green again. Every remaining console, credential, device and decision step is in
  `docs/runbooks/mobile-store-first-release.md`, in order.
- The gates the 2026-11-16 work added. The full list is runbook section 2, which also holds the
  minimum age, the first iOS credentials, the review account, export compliance and the sales check:
  1. Run the first store build and check that `apps/mobile/native/ios/AGIFoundationModels.swift`
     compiles on the store image `macos-tahoe-26.6-xcode-27.1` (`apps/mobile/eas.json`). No build has
     run on that image yet: store builds 6 and 7 (2026-12-04) were made with Xcode 26.6, before the
     move to Expo SDK 58.
  2. On a real iPhone, check the built-in Apple model in Local, Help and Support opened inside the
     app against production, and that one ordinary tap toggles Reduce sensitive content (runbook
     sections 11.1 and 11.2).
  3. Decide iPad (runbook D2). The build supports iPad, so App Store Connect requires a 13-inch iPad
     screenshot and App Review can test on iPad. A layout pass for iPad was made on 2026-11-17, but
     only the first-run screen has been seen on an iPad: the simulator control needs your access
     grant for the iPad simulator before the prepared iPad round and the iPad screenshots can run.
     Developers report that an update cannot drop iPad once a universal version is approved.
- Phone sign-in to Cloud works in production from `main` since the release of
  2026-11-13. The local branch `hotfix/mobile-native-session`
  is no longer served.
- `codex/mobile-store-release` (2026-10-17) is not needed for this: its free-first idea was
  reimplemented on current code. Whether to keep or delete that branch is yours.

## [Search] Queue again the documents indexing failed on since 2026-11-09

**Why founder assistance is required**
It changes production rows, which only the founder does. From 2026-11-09 until the fix in pull
request 602, every changed or new retrieval document failed to index and was dropped after five
attempts (`WEB-RETRIEVAL-INDEX-BACKLOG-SINCE-2026-11-09-01` in `audit/registers/known-flaws.md`).
**Exact action** After the deploy that carries pull request 602, run as the database owner role
(it bypasses row-level security). Step 1 only reads; step 2 queues 25 documents per 10-minute sweep
so new documents keep half of each sweep's 50. The SQL ran on a local Postgres on 2026-11-18, not
on production.

```sql
-- 1. Preview: how many are stuck, by kind.
select source_kind,
       count(*)                              as stuck,
       count(*) filter (where attempts >= 5) as never_retried_again,
       min(updated_at)                       as first_failure,
       max(updated_at)                       as last_failure
  from public.retrieval_documents
 where status = 'failed'
   and last_error = 'This source could not be indexed. Retry indexing to try again.'
   and updated_at >= timestamptz '2026-11-09 00:00:00+00'
 group by source_kind
 order by stuck desc;

-- 2. Queue them again.
begin;
with stuck as (
  select id, row_number() over (order by updated_at, id) as n
    from public.retrieval_documents
   where status = 'failed'
     and last_error = 'This source could not be indexed. Retry indexing to try again.'
     and updated_at >= timestamptz '2026-11-09 00:00:00+00'
), queued as (
  update public.retrieval_documents d
     set status = 'pending',
         attempts = 0,
         last_error = null,
         lease_expires_at = null,
         workflow_run_id = null,
         next_attempt_at = now() + make_interval(mins => (10 * ((s.n - 1) / 25))::int),
         updated_at = now()
    from stuck s
   where d.id = s.id
     and d.status = 'failed'
  returning d.next_attempt_at
)
select count(*) as queued, min(next_attempt_at) as first_run, max(next_attempt_at) as last_run
  from queued;
-- Check the count against step 1, then commit; (or rollback;)
```

**Where** The production database, after the web deploy.
**Needed input** Run it, and decide whether to credit the embedding charges of the failed attempts.
**How to verify completion** Step 1 run again later returns no rows, and a file from that window is
found by search.
**What remains after founder action** Nothing in code; the register row closes once search finds
the requeued documents.
**Impact** NON-BLOCKING (search misses documents from that window until this runs)
**Status** FOUNDER ACTION REQUIRED after the deploy

## [Legal] Register a DMCA designated agent (decision 32)

- DEF-0680, DEF-2376: file the designated-agent registration with the US Copyright Office (paid) and
  supply the registered details; engineering then adds the notice block to `/terms` and the copyright page.

## [Legal] Counsel wording from the 2026-10-22 decisions

Each line is one approval; engineering edits the page and its claim test after it.

- Decision 3, DEF-0671: replaced on 2026-11-11 (CR-049): the `/privacy` 30-day deletion sentence
  stays and the purge is turned on instead; see "[Production env] Email sender and purge switch"
  below. No counsel rewording is needed for it.
- Decision 4 (the no-training setting is now a hard block): DEF-0670
  training section and opt-out link on `/privacy`; DEF-0674 consumer training disclosure on `/privacy`
  and in Settings; DEF-0677 opt-out link in the terms Content section; DEF-1946 policy section 06
  control and link; DEF-1958 the broader no-training promise; DEF-0676 temporary-chat exclusions copy;
  DEF-0638 training line in the VS Code onboarding.
- Decision 6 (web images and video now carry the provenance claim): DEF-0736 reword
  `apps/web/app/acceptable-use/page.tsx`, which still says files carry no mark, and scope
  `apps/mobile/app/legal/article-50.tsx` to AGI-managed generation; DEF-2425 rule on whether "AGI can
  make mistakes. Check important info." returns under the composer, and its wording.
- Decision 7 (security reports acknowledged within 2 business days) is superseded: D-2026-12-02-22
  (`docs/decisions/2026-12-02-founder-decisions.md`) says no page states a fixed acknowledgement time.

  Only the rest of this line still waits on counsel: DEF-0678, DEF-1964 that sentence on
  `/security` and the service-level page; DEF-1962 a user-responsibilities section on `/security`;
  DEF-1963 the "we may update this policy" clause.

- Decision 8: the subprocessor and privacy text say a video request carries only a text prompt; images
  can now be sent too.
- Decision 11 (one address, contact@, shown in full with its subject line): DEF-2368 the `/privacy`
  children's section, which says "email us" with no address; DEF-1930 the rights list with its
  verification and authorised-agent sentences; DEF-3062 the verification paragraph and under-13
  sentence; DEF-3358 the wording that lists contact@ by purpose; DEF-3084 the full-name requirement
  and opt-out statement in `/terms` section 17.
- Decision 31, DEF-0682: confirm Texas law, Travis County and the AAA, and settle the enterprise
  contract to match.
- Decision 33, DEF-1954, DEF-3365: the required contents of the arbitration opt-out email.
- Decision 34, one terms batch: DEF-1921 terms-update notice heading; DEF-1966 naming customers and
  showing logos; DEF-1967 "export your data before termination"; DEF-3074 capitals on the disclaimer
  and liability paragraphs.
- Decision 36: DEF-1947 rights list and Global Privacy Control sentence first; then DEF-1933 training
  sources and de-identified data, DEF-1957 consent by use, DEF-1959 service emails, DEF-1960 browser
  cookie controls.
- Decision 37: DEF-2262, DEF-3308 upload retention (kept with the chat until it is deleted); DEF-1206,
  DEF-1207 confirm live voice keeps the transcript and no audio, then the voice-retention line and its
  Learn more target; the live voice disclosure wording, now in
  `apps/mobile/src/features/voice/components/VoiceOnboardingSheet.tsx` (`VOICE_DISCLOSURE.live`), the
  Voice mode row of `apps/mobile/src/features/settings/cloud-privacy/DataUseScreen.tsx`, both
  `LISTING-METADATA` files, `android/data-safety.json`, the Audio Data entry of
  `ios/PrivacyInfo.xcprivacy` and both reviewer notes under `apps/mobile/store-listing/`, needs the
  lawyer review recorded on 2026-11-13 (`docs/decisions/2026-11-13-founder-decisions.md`) before it
  is final; DEF-3366 confirm whether de-identified or promotional-route copies survive
  deletion, then the retention statement.
- Decision 38, approve first: DEF-2366, DEF-0161 notice that feedback and reports may be reviewed;
  DEF-1828 warning on approvals that read untrusted content or send data out; DEF-1174 the mobile
  billing notices (keep both). Then DEF-1304 safe-use guide from the AGI Work notice, DEF-0397
  usage-guidelines note on custom instructions, DEF-0404 and DEF-1588 privacy paragraph and privacy
  centre, DEF-3234 who can see a project's Work runs, DEF-0492 help articles on training and retention.
- Decision 22, desktop skill recorder: DEF-0374 consent and warning text naming what is captured and
  where it goes; DEF-2757 a one-sentence sensitive-data warning. DEF-0019 (input listener), DEF-0051
  (Input Monitoring row) and DEF-0376 (microphone channel) are built only after that wording is approved.
- Stale policy sentences (found 2026-10-23): `apps/web/app/privacy/page.tsx` (about line 1010) says every
  paid upgrade needs an access code or the waitlist, but mobile in-app purchase is open; the same page
  (about lines 1305 and 1526) says connectors are "coming soon", which goes false at release; and
  `apps/web/app/acceptable-use/page.tsx` (about line 118) says connector tools are "capped by plan",
  while Free now has none.
- Chrome extension history search is built opt-in (`apps/extension/src/features/computer-use/historySearch.ts`)
  and both policy pages now describe it: `/privacy` (with the console and
  network lines the extension reads during browser control), and `/agent-permissions` in a Browsing
  history row of "Computer use in Chrome" dated 2026-11-13. The feature stays opt-in
  (D-2026-11-28-29); the wording goes to counsel before public release.

## [Release] GitHub environments and variables the release workflows read (F3, F4, F6 to F10)

**Why founder assistance is required**
Every release workflow is correct but reads configuration that does not exist: environments `macos-release`,
`cli-release`, `vscode-marketplace`, `open-vsx` and `chrome-web-store` are missing and no tag ruleset exists
(`gh api` GETs, 2026-11-11; `mobile-store-release` and `production-fly` exist), the only repository variables are the mobile ones, and repository secrets cannot be listed with the
agent token. This entry is the configuration half of
"Cut signed releases" and the mobile store entry.
**Exact action** In this order: protection before any credential, because a workflow that names a missing environment creates it unprotected, and a repository secret is readable by a workflow on any pushed branch.

1. Run `gh secret list` with admin rights and share the names present.
2. Before any signing key, publish identity or store credential exists, protect the four store and CLI release environments `cli-release`, `vscode-marketplace`, `open-vsx` and `chrome-web-store`: each with the owner as required reviewer, "Allow administrators to bypass configured protection rules" deselected, and a deployment policy of its tags only (`v-cli-*`, `v-vscode-*`, `v-vscode-*`, `v-ext-*`; no branch, so a `workflow_dispatch` from a branch cannot reach them). In the same step add the `release-tags` tag ruleset that lets only a repository admin create, move or delete `v-cli-*`, `v-vscode-*` and `v-ext-*` tags. Exact `gh api` commands: `docs/runbooks/cli-release.md`, "First release" step 2. Then run `node scripts/release/check-release-environments.mjs` (read-only `gh api` GETs) and continue only when it prints `OK`.
3. and 4. Nothing for the public Desktop: it is signed on the Mac (D-2026-12-30-01). The retained Tauri workflows would
   need `macos-release` with the Apple values; they are off.
4. Windows signing variables `AZURE_ARTIFACT_SIGNING_ENDPOINT`, `AZURE_ARTIFACT_SIGNING_ACCOUNT`, `AZURE_ARTIFACT_SIGNING_CERTIFICATE_PROFILE` and secrets `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`, `AZURE_TENANT_ID`.
5. `vscode-marketplace`, only after step 2: an Entra federated credential whose subject is exactly the `sub_claim_prefix` that `gh api repos/agiworkforce/agiworkforce/actions/oidc/customization/sub` prints, then `:environment:vscode-marketplace` (on 2026-12-03 `repo:agiworkforce@335345721/agiworkforce@1087257707:environment:vscode-marketplace`; see "[Release] Re-bind what trusts the old repository path"; bound to the environment, and through its tag-only policy to `v-vscode-*` tags), then `VSCODE_MARKETPLACE_AZURE_CLIENT_ID`, `VSCODE_MARKETPLACE_AZURE_TENANT_ID`. Open VSX needs no token: its trusted publisher names repository, workflow and environment `open-vsx`, plus the repository variable `OPEN_VSX_PUBLISH`, which is set only after the lead has added the pinned `ovsx` development dependency (Open VSX step 1). Commands: `docs/runbooks/vscode-marketplace-publish.md`, "First submission" and "Open VSX".
6. Repository variables `CLERK_PUBLISHABLE_KEY`, `CLERK_FRONTEND_API`, `CLERK_SYNC_HOST`, `CHROME_EXTENSION_PUBLIC_KEY`; `chrome-web-store`, only after step 2: a Google workload-identity provider whose condition admits only this repository's `chrome-web-store` environment on a tag, and `CWS_PUBLISHER_ID`, `CWS_EXTENSION_ID`, `GCP_WORKLOAD_IDENTITY_PROVIDER`, `CWS_SERVICE_ACCOUNT`. Commands: `docs/runbooks/chrome-web-store-publish.md`, "First submission" step 6.
7. `mobile-store-release`: done. Secret `EXPO_TOKEN` and variable `ANDROID_APP_LINKS_SHA256_CERT_FINGERPRINTS` are set alongside the App Store Connect and Play secrets, `ASC_APP_ID` and the live `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` (names read with `gh api`, 2026-12-04). Steps: `docs/runbooks/mobile-store-first-release.md`.
8. CLI: nothing on GitHub. Its key goes into the Mac's keychain, see "Give the release Mac its keys".

**Where** GitHub repository settings (environments, secrets, variables); Apple, Azure, Microsoft Entra, Google Cloud, Expo, npm.
**Needed input** Accounts and about two hours.
**How to verify completion** `node scripts/release/check-release-environments.mjs` prints `OK`, then tags `v-cli-<version in apps/cli/Cargo.toml>`, `v-desktop-1.2.1`, `v-vscode-<version in apps/extension-vscode/package.json>`, `v-ext-1.2.0`, `v-mobile-0.0.1` each produce a green release run. A `v-cloud-desktop-*` tag starts none: that app is released from the Mac ("Give the release Mac its keys").
**What remains after founder action** Pushing the tags and verifying each release (agent).
**Impact** RELEASE-BLOCKING (CLI, both desktops, VS Code, Chrome, mobile)
**Checked 2026-12-04** (read-only `gh api` GETs and the probe, lead). The actions of step 2 are done but its gate is red: `cli-release`, `vscode-marketplace`, `open-vsx` and `chrome-web-store` each have the owner as required reviewer, administrator bypass off and a tag-only policy, and the `release-tags` ruleset is active on `v-cli-*`, `v-vscode-*` and `v-ext-*`; yet `node scripts/release/check-release-environments.mjs` exits 1 with four failures: environment `public-repos` does not exist, and no active tag ruleset restricts `v-cloud-desktop-*`, `v-desktop-*` or `v-mobile-*`. All four come from the `public-repos` entry the probe contract (`scripts/config/workflow-hardening.json`) gained on 2026-12-01, not from steps 3 to 6, so finishing those steps does not turn the probe green. `public-repos` waits on the front repository name (next entry, step 7; `docs/runbooks/public-front-repo.md`). The desktop tag demand contradicts `docs/runbooks/cli-release.md` step 2, which leaves `v-desktop-*` out of the ruleset because a manual desktop release creates its tag with the Actions token; that conflict is `RELEASE-TAG-PROBE-RUNBOOK-CONFLICT-01` in `audit/registers/known-flaws.md`, and nothing is asked of you until it is settled. Step 7's repository variables `CWS_EXTENSION_ID` and `CHROME_EXTENSION_PUBLIC_KEY` are set; step 9's `v-cli-0.0.1` was published by a green tag run on 2026-11-21. Step 8 is done: `mobile-store-release` holds `EXPO_TOKEN` and `ANDROID_APP_LINKS_SHA256_CERT_FINGERPRINTS`; it allows administrator bypass and admits `main` as well as `v-mobile-*` tags, as `.github/rulesets/environments.json` declares, and the probe does not cover it. Still open for you: `macos-release` does not exist (steps 3 and 4), Windows signing (step 5), the re-binds in the next entry (step 6, the Google side of step 7, and the front repository name that `public-repos` waits on).
**Checked 2026-12-12** (read-only `gh api`). The four protected environments each show two protection rules; `macos-release` does not exist; repository secrets list only the two `TAURI_SIGNING_PRIVATE_KEY` names; the rulesets are `main-protection` and `release-tags`. The probe was not re-run.
**Status** PARTLY DONE; FOUNDER ACTION REQUIRED (steps 3 to 6 and the next entry); the completion probe stays red until `public-repos` and the desktop tag conflict are settled

## [Release] Give the release Mac its keys (2026-12-30)

**Why founder assistance is required**
You asked for a signed Desktop app and for updates of Desktop and the CLI through Cloudflare (D-2026-12-30-01). The
scripts are built and tested with stand-ins. Only you can make a certificate, a token or a key.

**Exact action** In the repository, on the Mac Studio. `scripts/release/mac-release.sh check` says at any time what is
missing.

1. Cloudflare: the bucket `agi-downloads`, its address `downloads.agiworkforce.com` and one token for that bucket
   (`docs/runbooks/private-repository.md`, Part 1, steps 1 to 3). An agent can make the bucket and the address with your
   yes; the token only you. Then `scripts/release/mac-release.sh store` asks for its four values. When a release
   later makes macOS ask for a key, choose **Allow**, never **Always Allow**.
2. The certificate **Developer ID Application**: Xcode, **Settings**, **Accounts**, AGI AUTOMATION LLC, **Manage
   Certificates**, **+**. It was on your earlier Mac on 2026-12-04; exporting it from there works too.
3. Apple's checking key: in App Store Connect, **Users and Access**, **Integrations**, make an API key with the role
   Developer. Then `scripts/release/mac-release.sh notary <AuthKey file> <key id> <issuer id>`.
4. The CLI's signing key from your password manager: save it as a file, `scripts/release/mac-release.sh cli-key <file>`,
   delete the file, then delete the secret `AGI_CLI_RELEASE_SIGNING_KEY` of the environment `cli-release` on GitHub.
   If you do not have it, say so: GitHub cannot show it. A new key can be made, but copies of 0.0.1 then have to be
   installed again with the install command.

**Cost** Nothing new: the Apple membership is paid, and Cloudflare's first 10 GB are free.
**How to verify completion** `scripts/release/mac-release.sh check` ends without a line that starts with `missing`.
**What remains after founder action** An agent copies `v-cli-0.0.1`, switches the address after the store answers, makes
the release candidates and hands you the test. Publishing waits for your word.
**Impact** RELEASE-BLOCKING (Desktop, CLI).
**Status** FOUNDER ACTION REQUIRED

## [Release] Make the source repository private (by January 1, 2026-12-24)

**Why founder assistance is required**
Only you can change the visibility, the spending limit, Cloudflare and your own Mac. You approved this on
2026-12-24 on the condition that it costs nothing (D-2026-12-24-08), and on 2026-12-25 you set the date: by 2027-01-01
(D-2026-12-25-02). Everything is prepared and switched off; on 2026-12-26 the repository was still public.

**Exact action** Follow `docs/runbooks/private-repository.md`. In short:

1. Any time: "Give the release Mac its keys" below. Then ask for the address to be switched.
2. Any time: run `bash scripts/ci-mac-runner.sh check` and `prepare` on the Mac Studio, and say how many checks it
   reports.
3. Nothing to decide about the plan: you chose Free on 2026-12-25, and releases are signed on the Mac Studio.
4. The switch itself: spending limit at zero, disconnect Git in Vercel if it is connected, make the repository private,
   `bash scripts/ci-mac-runner.sh connect`, then the repository variable `AGI_RUNNERS` with the value `own`.

**Where** Cloudflare, GitHub organization and repository settings, Vercel, your Mac.
**How to verify completion** A private browser window gets 404 for the repository, a pull request goes green with every
Linux job on your Mac, and the desktop download starts from `downloads.agiworkforce.com`.
**Impact** NON-BLOCKING.

## [Infra] Move the live product to the Mac Studio (2026-12-25; before the launch since 2026-12-29)

**Why founder assistance is required**
You decided it (D-2026-12-25-02), and that the public launch follows it by two calm weeks (D-2026-12-29-01). Only you can set
up your Mac, open Cloudflare and Vercel, and move the address.
Everything is written and switched off; nothing has run on a Mac yet.

**Exact action** First answer one question, because it sets the date: does a company use AGI for its work today? If none does,
the move can happen as soon as Neon answers. If one does, the notice in `docs/compliance/server-operator-checklist.md` has to
stand on the site for 30 days first. Then follow `docs/MAC_STUDIO_SETUP.md`. Yours are:

1. Now: step 1 (updates, FileVault, Remote Login), Xcode in step 2, the GitHub sign-in in step 3, and step 5 in
   Cloudflare: the bucket `agi-backups` with a 7 day lock and its own key, the tunnel `agi-live`, and the switch **Add
   visitor location headers**.
2. Now: answer the questions of step 6 with Claude Code, and save the backup key it shows in your password manager.
   Without that key no backup opens if the Mac is lost.
3. When Neon answers, about January 1: its direct address for step 8, then step 11, the switch: disable the scheduled
   jobs in Vercel, move five DNS names, watch the checks.
4. The free monitor in step 10. Without it nobody hears that the product is down.
5. Create a private repository for AGI Code. Its only copy is where the coding agents built it.
6. Two calm weeks later: the Free launch, and the end of Vercel Pro and the Fly.io relay. Keep the Vercel and Neon projects for the way back.

**Where** Your Mac, Cloudflare, Vercel, Neon, Better Stack, GitHub.
**Needed first** `/subprocessors`, the privacy pages and `/trust` must say where data lives before customer data moves (agent).
**How to verify completion** `bash infrastructure/self-host/live.sh check` names no problem, `test-backup` succeeds, and
the product returned after one real power cut.
**Impact** RELEASE-BLOCKING (the public launch waits for it). It ends the Vercel fee, the relay's fee and the database allowance that stopped the service twice.

## [Release] Re-bind what trusts the old repository path (repository moved on 2026-12-03)

**Why founder assistance is required**
`siddharthanagula3/agiworkforce` became `agiworkforce/agiworkforce` on 2026-12-03 (same repository id
1087257707, new owner id 335345721, still public). GitHub redirects the old name for web, git and the REST API, so
installs and downloads keep working. Nothing redirects an identity a third party matched by name or by owner id: those
are in accounts only you can open, and one of them already rejects the new repository.

**Exact action**

1. **Google Cloud, now.** The live provider `github-release` in pool `agi-chrome-publishing` (project
   `agi-mobile-release`) admits `repository_owner_id == '198491067'` (the old user) and a `workflow_ref` that starts
   `siddharthanagula3/agiworkforce/`, so the next `v-ext-*` publish fails at the Google sign-in step. Read 2026-12-03 with
   `gcloud iam workload-identity-pools providers describe`; the repository id clause is unchanged. Run, then re-run
   `describe` and expect the new owner id:
   `gcloud iam workload-identity-pools providers update-oidc github-release --location=global --workload-identity-pool=agi-chrome-publishing --project=agi-mobile-release --attribute-condition="assertion.repository_id == '1087257707' && assertion.repository_owner_id == '335345721' && assertion.environment == 'chrome-web-store' && assertion.ref_type == 'tag' && assertion.ref.startsWith('refs/tags/v-ext-') && assertion.workflow_ref.startsWith('agiworkforce/agiworkforce/.github/workflows/release-chrome-extension.yml@refs/tags/v-ext-')"`.
   The service-account binding (`attribute.environment/chrome-web-store`) and the variables `GCP_WORKLOAD_IDENTITY_PROVIDER`,
   `CWS_SERVICE_ACCOUNT` need no change.
2. **Microsoft Entra, when you create the VS Code publish identity** (the entry above, step 6). The repository now issues
   immutable subjects, so the subject is not the name-based `repo:<owner>/<repo>:...` form. Create it with the new value
   and, if you already made one with the old subject, add the new one before the first `v-vscode-*` tag and delete the old.
3. **Open VSX, when you register the trusted publisher**: repository `agiworkforce/agiworkforce`, workflow
   `release-vscode-extension.yml`, environment `open-vsx`. A trust registered with the old path names the old repository, so register the new one.
4. **Codecov**, only before you set the repository variable `CODECOV_ENABLED` (it is unset on 2026-12-03, so the upload
   job is skipped): add the `agiworkforce` organization and this repository in Codecov. `test-l1.yml` uploads with OIDC and
   `fail_ci_if_error`, so an unlinked repository would fail the lane.
5. **Vercel Production**: `DESKTOP_GITHUB_OWNER`, `DESKTOP_GITHUB_REPO`, `DESKTOP_CLOUD_GITHUB_OWNER`,
   `DESKTOP_CLOUD_GITHUB_REPO` override the release lookup. Unset them, or set the owner to `agiworkforce`; a leftover
   `siddharthanagula3` only works through the redirect.
6. **Never create a repository named `agiworkforce` under the `siddharthanagula3` account.** It would take the old name
   from the redirect and break every old link, every download of a release published before the move, and the old
   Sigstore identity the installer still accepts.
7. **Decide the public front repository name.** `scripts/public-export/targets.json` target `front` and
   `docs/runbooks/public-front-repo.md` plan an empty public repository called `agiworkforce/agiworkforce` that the
   export would make equal to a small allowlisted tree, deleting everything else. That name is now this repository. The
   export is off (repository variable `AGI_PUBLIC_EXPORT` is unset and `pendingOwnerApproval` is not empty); keep it off
   until you pick another name for the front repository or decide the source repository is the public front, then say
   which and engineering changes the target. Once the source repository is private it cannot be the front. Downloads do
   not depend on this choice.
8. **Check on the next signaling deploy; no action unless it fails.** `deploy-signaling-server.yml` names the image after
   the repository, so the next push creates `ghcr.io/agiworkforce/agiworkforce/signaling-server`; the old package under
   your user stays and is no longer pruned. Fly builds remotely and does not read it.

**Where** Google Cloud IAM, Microsoft Entra, open-vsx.org, Codecov, Vercel project environment, GitHub.
**Needed input** Console access; no new credential.
**How to verify completion** `gcloud ... providers describe` shows owner id `335345721` and the new `workflow_ref`
prefix, and a `v-ext-*` run passes "google-github-actions/auth".
**What remains after founder action** The installer and the Homebrew publisher accept the old and the new Sigstore
identity; drop the old one when no release signed before the move is still offered (agent).
**Impact** RELEASE-BLOCKING for the Chrome extension (step 1); NON-BLOCKING for the rest until those publishes.
**Status** OPEN, FOUNDER ACTION REQUIRED

## [CI] Reviewer-free read-only production environment for the drift check and rollback drill

**Why founder assistance is required**
`Environment Drift` (`.github/workflows/env-drift.yml`, four times a day) and `Rollback Drill`
(`.github/workflows/rollback-drill.yml`, weekly, cron `43 5 * * 1`) read production through the
environment `production-web-readonly` and fail with a NOT RUN line until it exists with its secrets
(`CI-ENV-DRIFT-UNREVIEWED-CREDENTIAL-MISSING-01`, `CI-ROLLBACK-DRILL-CONFIG-MISSING-01` in
`audit/registers/known-flaws.md`). The environment returned 404 on 2026-12-04. Creating an environment and holding
a Vercel account are repository-admin and account actions. The contract the environment must meet, and why each
secret is shaped as it is, is `docs/development/ci-and-deploys.md`, "Scheduled checks that need credentials"; this
entry is the one place that holds the setup commands, and the workflows' NOT RUN lines point here.
**Exact action** Protection first, then secrets. The first scheduled run that names a missing environment makes
GitHub create it with no branch policy, so step 1 comes before any secret whether or not that run has happened.
Do not use the "Apply environment protection" walk in `.github/rulesets/README.md`: it rewrites protection on every
environment the file lists, including the release environments. These commands touch only `production-web-readonly`.

1. Create or update the environment with no reviewer and custom branch policies, add the single policy `main`, then
   verify:

   ```bash
   REPO=agiworkforce/agiworkforce
   printf '{"wait_timer":0,"prevent_self_review":false,"reviewers":[],"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}' \
     | gh api --method PUT "repos/$REPO/environments/production-web-readonly" --input -
   gh api --method POST "repos/$REPO/environments/production-web-readonly/deployment-branch-policies" \
     -f name=main -f type=branch
   gh api "repos/$REPO/environments/production-web-readonly/deployment-branch-policies" \
     --jq '.branch_policies[] | [.id, .name, .type] | @tsv'
   ```

   Continue only when the last command prints exactly one line, an id followed by `main` and `branch`. If a
   scheduled run already created the environment, the same commands set its policy; if the POST answers that
   `main` already exists, go on to the check. Remove any other policy the check lists with
   `gh api --method DELETE "repos/$REPO/environments/production-web-readonly/deployment-branch-policies/<id>"`
   and run the check again. Add no secret until it passes.

2. `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`, with the values `production-web` holds:
   `gh secret set VERCEL_ORG_ID --env production-web-readonly --repo agiworkforce/agiworkforce`, then the
   same for `VERCEL_PROJECT_ID` (each value is prompted for).
3. `VERCEL_READ_TOKEN`: a token of a Vercel account whose only team role is Pro Viewer, scoped to the production
   project, with an expiry, stored only after it passes the acceptance test in `ci-and-deploys.md` (that section,
   step 3). Never your own token or a copy of `production-web`'s `VERCEL_TOKEN`. Store it with
   `gh secret set VERCEL_READ_TOKEN --env production-web-readonly --repo agiworkforce/agiworkforce` (the value is
   prompted for, not typed on the command line).
4. `AGI_RELEASE_AUDIT_DATABASE_URL`, for the rollback drill only: not yet possible, so create no role and store no
   URL. `public.append_release_event` (`apps/web/db/neon/0263_release_audit_trail.sql`) runs with the caller's
   rights, so a role that can call it can also write `public.release_events` directly; engineering first adds the
   migration that `ci-and-deploys.md` step 4 describes, then the role steps here. Until then `Rollback Drill` stays
   NOT RUN and `Environment Drift` can run.
5. `PAGER_WEBHOOK_URL` is settled as an optional secret of this environment, read only by `Environment Drift`. No
   repository or environment scope readable on 2026-12-04 holds it and no pager vendor exists
   (`audit/blockers/32-incident-response-open-gaps.md`), so skip it for now; once a vendor exists, store its webhook
   with `gh secret set PAGER_WEBHOOK_URL --env production-web-readonly --repo agiworkforce/agiworkforce`. Without
   it, a drift fails the reconcile run and reaches the run notification only.

**Where** GitHub repository settings (environments, secrets); Vercel team members and tokens.
**Needed input** Repository admin; a Vercel account added to the team with the Viewer role (whether that seat is billed is on Vercel's current pricing page, not checked here).
**How to verify completion** Once the workflow change naming `production-web-readonly` is on `main` (the
environment admits only `main`), a manual `workflow_dispatch` run of `Environment Drift` on `main` passes its
credential step and reconciles production; after the audit-trail role exists, a manual `workflow_dispatch` run of
`Rollback Drill` on `main` passes.
**What remains after founder action** The audit-trail role migration and steps (agent); deleting the two flaw rows
once a run passes (agent).
**Impact** NON-BLOCKING for every surface; both flaw rows count as release-blocking in `scripts/check-audit-progress.mjs`, and production drift has gone unreconciled since 2026-10-13.
**Checked 2026-12-12** (read-only `gh api`). The environment `production-web-readonly` now exists with no branch policy and no reviewer, and `gh secret list --env` finds no secret in it, so a scheduled run created it unprotected, as the entry warned. `Environment Drift` failed on every scheduled run from 2026-12-10 to 2026-12-12 and `Rollback Drill` failed on 2026-12-07. Step 1 must still be done before any secret.
**Status** OPEN, FOUNDER ACTION REQUIRED (steps 1 to 3)

## [QwenCloud] Verify provider-funded Free quota for launch

**Why founder assistance is required**
QwenCloud's [Free quota rules](https://docs.qwencloud.com/resources/free-quota)
say calls become paid after quota exhaustion unless the per-model `Free quota
only` switch is enabled. The switch is disabled by default and its state is
available in the account console, not through the inference API. Engineering
cannot attest to the founder's account setting from a model response. The
founder reported on 2026-09-27 that `Free quota only` is enabled; the exact
offerings, account-key match, current balance and expiry remain unverified.
**Exact action** In the QwenCloud Free Tier console, confirm `Free quota only`
for each offering intended for AGI's provider-funded Free catalogue. Confirm
the remaining quota and expiry for those offerings and that the API key in the
deployment belongs to the checked account, without sharing the key itself.
**Where** QwenCloud Free Tier and API Keys consoles.
**How to verify completion** Record an account-bound, current attestation for
the deployment key through the existing admin route; the catalogue then shows
only server-ready offerings. Engineering performs a signed-in mobile test turn
and checks the provider usage and response afterward.
**What remains after founder action** Mobile inference verification and
production deployment checks (agent).
**Impact** FEATURE-BLOCKING (provider-funded Free Qwen models).
**Status** FOUNDER ACTION REQUIRED

## [Infra] Remote Control relay host points nowhere (F11)

**Why founder assistance is required**
The mobile app pins `wss://signaling.agiworkforce.com`, which returns Vercel DEPLOYMENT_NOT_FOUND; the healthy relay
runs at `agiworkforce-signaling.fly.dev`. The Railway deploy job is skipped because `RAILWAY_PUBLIC_URL` is unset.
**Exact action** Point `signaling.agiworkforce.com` at the Fly app (DNS plus Fly certificate), or set `RAILWAY_TOKEN` and `RAILWAY_PUBLIC_URL` and let the workflow deploy; set `SIGNALING_HTTP_URL` in Vercel production. Complete the `ALLOWED_ORIGINS` entry on the same deploy.
**Where** DNS provider, Fly.io, Railway, Vercel.
**Needed input** About twenty minutes.
**How to verify completion** `curl https://signaling.agiworkforce.com/health` returns healthy JSON and a phone pairs with a desktop.
**What remains after founder action** Pairing verification on both desktops (agent).
**Impact** RELEASE-BLOCKING (Remote Control)
**Status** BLOCKED, FOUNDER ACTION REQUIRED
**Checked 2026-12-12** `curl https://signaling.agiworkforce.com/health` got no answer within 8 seconds (no HTTP code). Not read further here.

## [Production env] Error reporting, tracing, email, push and sign-in providers (F12)

**Why founder assistance is required**
Production (`vercel env ls production`, names only, 2026-09-16) has no Sentry
DSN, OTel exporter endpoint, web push VAPID keys, email provider key or sender,
`AGI_AUTH_PROVIDERS` or `PAGER_WEBHOOK_URL`. The code ships and silently does
nothing without them. Decision 26 keeps the support widget out of Web v1 launch
scope, so its flag is not a launch requirement. The founder approved free
Sentry and Better Stack accounts on 2026-12-04; nothing outside the deployment
watches production until they exist (Free-launch blocker 2 in
`docs/work/engineering-org/wave-01-discovery.md`).
**Exact action, monitoring (free accounts, company login)** Follow
`docs/runbooks/incident-response.md`, External monitoring, Setup:

1. Sentry organization with US data storage, a Next.js project with "Alert me
   on every new issue"; set `NEXT_PUBLIC_SENTRY_DSN` in Vercel Production only.
   Optional for readable stacks: `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`,
   `SENTRY_PROJECT`.
2. Better Stack heartbeat `health-probe`, every 1 hour with 15 minutes of grace
   (10 and 15 only if `AGI_DB_LOW_POWER` is unset); its URL goes into Vercel
   Production as `AGI_UPTIME_HEARTBEAT_URL`, marked sensitive.
3. Better Stack monitor "URL becomes unavailable" on
   `https://agiworkforce.com/privacy`, at the shortest free interval. Not
   `/api/health`: polling it keeps the database awake (runbook, same section).
4. Alert contact in Better Stack and Sentry: the founder's monitored address,
   not on the domain `RESEND_API_KEY` sends from.
5. Confirm `RESEND_API_KEY`, `AGI_SUPPORT_FROM_EMAIL` and
   `AGI_SUPPORT_FALLBACK_EMAIL` exist in Production. Leave `PAGER_WEBHOOK_URL`
   unset: its body carries account IDs and ticket summaries and Better Stack is
   not a recorded subprocessor.
6. Order a production deployment (the DSN is inlined at build), then run the
   founder drill in the same runbook section and record its date here.

**Exact action, everything else** Create or confirm the vendor accounts and set:
`AGI_OTEL_EXPORTER_ENDPOINT`; `WEB_PUSH_VAPID_PUBLIC_KEY`,
`WEB_PUSH_VAPID_PRIVATE_KEY`; `RESEND_API_KEY`,
`AGI_NOTIFICATIONS_FROM_EMAIL`; enable Apple and Microsoft connections in Clerk
and set `AGI_AUTH_PROVIDERS`. Leave `PAGER_WEBHOOK_URL` unset (step 5). Confirm that mail sent to
`contact@agiworkforce.com` arrives and name the person who monitors it before
the Web launch. If signed-in ticket notifications will be relied on, also set
`AGI_SUPPORT_FROM_EMAIL` and `AGI_SUPPORT_FALLBACK_EMAIL`. In GitHub Actions
secrets, set `SENTRY_DSN_DESKTOP` (desktop release workflows),
`SENTRY_DSN_CHROME_EXTENSION` (Chrome release) and `SENTRY_DSN_CLI` (CLI
release); each build reports nothing until its secret exists.
**Where** Vercel project environment, GitHub Actions secrets, Sentry, the tracing backend, Resend, Clerk.
**Needed input** Vendor choices and about one hour.
**How to verify completion** Every step of the founder drill in
`docs/runbooks/incident-response.md` passes: a heartbeat `/fail` and a monitor
on a 404 page each reach the founder by email, the next probe run shows as a
heartbeat ping, and a test exception appears in Sentry with the release tag; a
notification email arrives; a message sent to
`contact@agiworkforce.com` receives an owner-confirmed acknowledgement; the
sign-in page shows Apple and Microsoft.
**What remains after founder action** Live verification of each channel (agent).
**Impact** RELEASE-BLOCKING for the Web support mailbox; FEATURE-BLOCKING for
monitoring, notifications and enterprise sign-in
**Status** BLOCKED, FOUNDER ACTION REQUIRED

## [QA] Enterprise QA tenant usable by CI (F14)

**Why founder assistance is required**
46 of 53 web Playwright specs and the §130 enterprise smoke test need a real signed-in account, SSO and SCIM, and
creating identity-provider tenants and CI credentials belongs to the account owner.
**Exact action** Create a Clerk organization with a test SAML or OIDC IdP and SCIM token, a QA user credential that CI can sign in with, and add them as CI secrets.
**Where** Clerk dashboard, a test IdP (for example an Okta or Entra developer tenant), GitHub secrets.
**Needed input** About one hour.
**How to verify completion** The authenticated Playwright job runs in CI and `web-e2e-ci-coverage.test.ts` asserts the specs run.
**What remains after founder action** Wiring the specs and the smoke test into CI (agent).
**Impact** FEATURE-BLOCKING (verification of every signed-in flow)
**Status** BLOCKED, FOUNDER ACTION REQUIRED

## [Compliance / vendors] Certification, pen test and infrastructure contracts (F15)

**Why founder assistance is required**
The founder chose full external scope on 2026-09-16. Contracts and budget are founder decisions.
**Exact action** Select and sign: a SOC 2 auditor and compliance automation platform; an ISO 27001 certification body; a third-party pen-test firm; a paging vendor; a cloud KMS for customer-managed keys; EU hosting (Neon EU project, Cloudflare R2 EU jurisdiction bucket, EU inference routes).
**Already chosen** Product analytics: PostHog (US Cloud), on 2026-12-04 (E36 in
`docs/decisions/2026-12-04-engineering-decisions.md`). No vendor is left to select there. The code is on main and
switched off. It starts only when three things exist: the project key and the US host in Vercel
(`NEXT_PUBLIC_POSTHOG_KEY` and `NEXT_PUBLIC_POSTHOG_HOST`, yours to create), a PostHog row on `/subprocessors`, and a
cookie notice that names it (`FIRST_COOKIE_NOTICE_WITH_POSTHOG` in `apps/web/lib/legal-constants.ts`, engineering).
**Where** Vendor contracts.
**Needed input** Quotes and budget approval.
**How to verify completion** Contracts signed; kickoff dates on the programme plan.
**What remains after founder action** The certification, pen-test, paging, customer-managed-key and EU-hosting engineering listed in `audit/prior-audits/enterprise-build-checklist-audit-2026-09-16.md` and the enterprise sections of `audit/partial/` and `audit/missing/`.
**Impact** RELEASE-BLOCKING for enterprise claims (§128)
**Status** BLOCKED, FOUNDER ACTION REQUIRED

## [Product] Three open decisions from the enterprise checklist (F16)

**Why founder assistance is required**
Product scope calls reserved for the founder.
**Exact action** Decide: whether the web app becomes a Remote Control controller (today pairing "cannot be completed in a browser"); what Primary Owner can do that Owner cannot; whether paid plans offer a trial and for how long.
**Where** Reply in chat; recorded in `docs/decisions/`.
**Needed input** Three answers.
**How to verify completion** A dated decision record exists.
**What remains after founder action** Implementation in lanes E, G and H.
**Impact** FEATURE-BLOCKING (respective rows)
**Status** BLOCKED, FOUNDER DECISION REQUIRED

## [Billing / Stripe] Live-mode cutover, Team product and price cleanup

**Why founder assistance is required**
Restricted-key permissions and the go-live call exist only in the Stripe
Dashboard.
**Exact action**

1. Decide go-live timing.
2. On the CLI's live restricted key enable Products:Write and Features:Write.
3. Run the live-mode steps of `docs/runbooks/billing-catalog-migration.md`: the sync gives each price its
   lookup key and the plan it belongs to, and `--archive-retired` archives the old ones. Then revoke the
   temporary write permission.
4. Put the live key in Vercel and redeploy. There is no price id to set: the code finds each price by its lookup
   key (`apps/web/lib/stripe-price-registry.ts`), and every `STRIPE_PRICE_*` variable is retired and not read.
   Delete the ones still set (`RETIRED_BILLING_ENV_VARS` in `apps/web/lib/validate-env.ts`). Then run one
   real-card checkout and refund.

**Where** Stripe Dashboard, Vercel Production environment.
**Needed input** The go/no-go call and about ten minutes of dashboard edits.
**How to verify completion** `/api/pricing/localized` reports checkout-ready
ids for every plan; one live checkout provisions once; zero contradicting
active prices.

**What remains after founder action** Nothing; checkout, webhook and ledger code ship and are tested.
**Also gates** Self-serve Team checkout (Wave 6 of `audit/prior-audits/teams-enterprise-2026-08-22.md`) cannot complete until the live Team product and price ids exist; the rest of that wave proceeds without them.
**Impact** RELEASE-BLOCKING
**What remains after founder action** Until the cutover, `/api/cron/reconcile-credits` answers 500 once a day because six stored subscription ids are unknown to the live Stripe account ("refusing to guess its terminal state", production log 2026-09-10 00:30 UTC); the queue itself processes fine.
**Status** BLOCKED, FOUNDER ACTION REQUIRED

Decided 2026-09-15 (D-2026-09-15-17): preparation proceeds now; the cutover waits for green release-blocking billing, database and QA checks, the code catalogue is canonical, contradictory prices are retired, and the cutover is verified with one real low-value checkout, provisioning and a refund.

## [Enterprise / SSO] Paid Clerk plan with enterprise connections

**Why founder assistance is required**
Enterprise SSO connections (SAML and OIDC) are a paid Clerk feature, so the
plan upgrade is a billing decision on the founder's account.
**Exact action** Upgrade the production Clerk instance to a plan that includes
enterprise connections, and enable them.
**Where** Clerk Dashboard, production instance.
**Needed input** The plan choice and payment.
**How to verify completion** An enterprise connection can be created on the
production instance, and one live SSO sign-in succeeds against a test IdP (see
the QA tenant item above).
**What remains after founder action** The live SSO verification in Wave 5 of
`audit/prior-audits/teams-enterprise-2026-08-22.md`. Until then SSO stays
implemented but unverified, and every claim must describe it that way.
**Impact** FEATURE-BLOCKING (enterprise SSO cannot be verified or claimed)
**Status** BLOCKED, FOUNDER ACTION REQUIRED

## [Mobile] Selling plans in the app (deferred: version 1 sells nothing)

**Why founder assistance is required**
Apple and Google agreements, merchant profiles, products and tax registrations
exist only in the store consoles and belong to the account owner. None of this
is needed for the free version 1; its steps are in
`docs/runbooks/mobile-store-first-release.md`.
**Exact action**

1. Sign the Apple Paid Applications agreement and apply to the Small Business Program.
2. Create the Play Console merchant profile (permanent).
3. Finish the products in both stores as `docs/runbooks/mobile-store-products.md` lists them (the App Store ones were created on 2026-10-21 and are unattached).
4. Take the tax registrations of "[Billing] Tax registrations before the first web sale" before the first sale in an app.

**Where** App Store Connect, Google Play Console, `apps/mobile/src/features/billing/storePurchases.json`, `apps/mobile/store-listing/`.
**Needed input** Signatures, tax registrations, about ninety minutes.
**How to verify completion** Sandbox purchases verify on both stores as section 8 of the products runbook describes.
**What remains after founder action** `nativePurchases: true`, listings and reviewer notes rewritten for a selling build, a new store review, then `MOBILE_IAP_ENABLED=true`.
**Impact** FEATURE-BLOCKING (in-app sales only; not the first release)
**Status** DEFERRED BY THE OWNER, 2026-11-10

## [Billing] Tax registrations before the first web sale

**Why founder assistance is required**
A registration is made with a tax authority by the company, and which ones are needed is the accountant's
answer. Stripe Tax calculates zero where the account holds no registration, so a sale there is made without tax
(`docs/architecture/billing-and-pricing.md`, "Tax registration"). The account holds one: Texas, United States.
**Exact action** Ask the accountant which countries and states need a registration before the first sale, and from which
amount. Name EU OSS, UK VAT, India OIDAR GST and Australia GST in the question. Register where the answer is yes, and add
each registration in Stripe Tax.
**Where** Accountant, the tax authorities, Stripe Dashboard, Tax, Registrations.
**Needed input** The accountant's written answer.
**How to verify completion** Each registration shows as active in Stripe Tax, and a test-mode checkout from that country
shows a tax line.
**What remains after founder action** Nothing in code. Phone sales wait for the same answer.
**Impact** Blocks paid sales, not the Free launch
**Status** OPEN, 2026-12-26

## [Mobile / India] RBI auto-renewal ceiling and Razorpay

**Why founder assistance is required**
Pricing under the RBI ceiling is a commercial call; Razorpay's support for
recurring payments from a foreign entity is a sales conversation.
**Exact action** Pick how Ultra and Team are sold in India (under the ceiling, annual or invoice only, seat cap, or not yet); ask Razorpay sales whether recurring subscriptions are available to a foreign entity; get an accountant's view on OIDAR GST.
**Where** Pricing decision, Razorpay sales, accountant.
**Needed input** One pricing decision and one external conversation.
**How to verify completion** The decision is recorded in `docs/decisions/`; if Razorpay proceeds, its answer picks the integration shape.
**What remains after founder action** Prices are in US dollars everywhere (`docs/decisions/2026-11-28-global-usd-catalog.md`, which replaced the India pricing rule of D-2026-09-15-18), so no INR rate is needed. No India rule exists in the checkout code. If the answer is to limit a plan in India, engineering has to build that.
**Impact** FEATURE-BLOCKING (India only)
**Status** BLOCKED, FOUNDER ACTION REQUIRED

## [Routing] Provider gateways: commercial terms and credentials (D-2026-09-10-01)

**Why founder assistance is required**
Serving managed traffic through a re-hosting gateway is a commercial-terms and
data-residency commitment the founder reserves, and each gateway needs a funded
account. On main the DeepSeek defaults and the Moonshot flagship have no
managed route since the abroad-endpoint exclusion, and the Zhipu default has one.
On 2026-09-23, [CheaperInference's published terms](https://www.cheaperinference.com/legal/terms)
were checked again: they prohibit resale, sublicensing, or shared access to the
service or API keys except through a product or service expressly permitted by
Keak in writing. A link in AGI's Terms does not supply that permission; retain
the founder's commercial-terms gate for public managed traffic.
**Exact action** Decide, per gateway, whether its terms allow AGI to resell the model to managed users (Vercel AI Gateway, Cloudflare Workers AI, Experiential Labs, DeepInfra, Together, Novita, Cheaper Inference); fund the accepted ones; set their `*_API_KEY` and `*_BASE_URL` variables in Vercel Production and `.env.local`. Say which of options (a) promote the Vercel gateway harness, (b) move DeepSeek's OpenRouter routes to the managed harness, (c) drop DeepSeek and Moonshot from the managed catalogue.
**Where** `docs/decisions/2026-09-10-managed-gateway-routes.md`, each gateway's console, Vercel environment.
**Needed input** Terms acceptance and funding per gateway.
**How to verify completion** An explicit DeepSeek or Moonshot selection by a managed user no longer answers 422; `/operator` Routes shows each accepted gateway credentialed.
**What remains after founder action** Decided 2026-09-15 (D-2026-09-15-07): option (b), the DeepSeek and Moonshot routes go through the managed routing harness with several transports; engineering does that now. A gateway serves managed customers only after the founder accepts its commercial terms and data handling, which is the part that stays here.
**Update 2026-11-29 (D-2026-11-30-01, -02 and -10)** Open-weight models now run on hosts the
registry pins and qualifies (`provider-governance.json`). What the routes still need from the
founder: written confirmation from Vercel and from OpenRouter that use inside a paid product is
allowed; an OpenRouter data processing agreement; Vercel Pro with the team-wide prompt-training
opt-out; a Together key and data processing agreement; a Fireworks Enterprise account; a DeepInfra
service order; agreements with Mistral and Sarvam AI; Amazon Bedrock only if it is wanted. Five
chat models still have one managed route (`ROUTING-SINGLE-MANAGED-ROUTE-NO-FAILOVER-01`), and
these accounts are what adds the second.
**Impact** FEATURE-BLOCKING (managed routes for those vendors; cheaper capacity)
**Status** BLOCKED, FOUNDER ACTION REQUIRED

## [Localization] Translating the v3 namespace for ten languages

**Why founder assistance is required**
Settings offers twelve languages. The `v3` dictionary that names the sidebar, empty chat, response actions, thinking, artifacts, search, the account menu, customize, skills and connectors is translated for Spanish only; in the other ten languages 255 to 259 of its 330 values are still English (measured 2026-09-15), so a user who picks French, German, Japanese, Hindi, Arabic, Italian, Korean, Portuguese, Russian or Chinese sees most of the chat surface in English. ChatGPT and Claude ship every offered language fully. Producing 2,500 strings is a spend and a brand-voice call: a model-assisted pass reviewed by a native reader per language is the leaders' floor, a vendor is the ceiling.
**Exact action** Decided 2026-09-15 (D-2026-09-15-03): only complete, reviewed languages are offered, so the interface now exposes English and Spanish and hides the rest until they are model-translated and reviewed. What stays with the founder: name a native reviewer per language to be re-enabled (or say that no further languages are wanted at launch).
**Where** `packages/ui/i18n/locales/<lang>/v3.json`; the language control in Settings → General.
**Needed input** One product decision and, for the model-assisted route, permission to spend plan credits on the batch.
**How to verify completion** The English-value count per language in `v3.json` drops to the product names only, and the settings pass under each language shows one language on the chat surface.
**What remains after founder action** The translation batch and each language's review loop, then re-enabling it in the shared selectable set; all engineering.
**Impact** NON-BLOCKING for English; BLOCKING for offering the other languages honestly
**Status** BLOCKED, FOUNDER ACTION REQUIRED

## [Connectors] Register the vendor apps the held-back connectors wait on (rewritten 2026-12-19)

**Why founder assistance is required**
The Google connectors work. Slack, GitHub, GitHub MCP, Outlook, OneDrive, SharePoint, Teams,
Microsoft 365, Asana, HubSpot, Dropbox, Docusign and Stripe are built and covered by tests, but none
has been connected end to end, so they are held back from `SELECTIVELY_RELEASED_CONNECTOR_IDS`
(`CONNECTOR-REGISTERED-APP-UNPROVEN-01`). Each needs its vendor app before it can be proven. A
vendor app is registered under the company identity, some steps accept the vendor's
terms, and a client secret is a credential only the account owner issues and types.
**Exact action** Four registrations cover the connectors people ask for first; the rest can follow.
Every app uses the callback `https://agiworkforce.com/api/connectors/oauth/callback`, plus
`http://localhost:3000/api/connectors/oauth/callback` where the vendor allows a local one. The
click-by-click steps, scopes and the descriptor for each are under the vendor's heading in
`docs/development/connectors-setup.md`.

1. Slack (https://api.slack.com/apps): one app in the company workspace, or the Slack assistant's
   existing app. Add the callback, the eighteen User Token Scopes the setup page lists, install it
   to the company workspace. It then works for that workspace only; other workspaces need the app
   listed in the Slack Marketplace, which is Slack's review. Values:
   `CONNECTOR_OAUTH_SLACK_CLIENT_ID`, `CONNECTOR_OAUTH_SLACK_CLIENT_SECRET`. Slack accepts HTTPS
   callbacks only, so it cannot be tried on localhost without an HTTPS address for the local app.
2. GitHub (https://github.com/settings/apps/new): one GitHub App serves both the GitHub integration
   and GitHub's own MCP server. Add both callbacks (`/api/connectors/oauth/callback` and
   `/api/github/oauth/callback`), turn on "Expire user authorization tokens", and set the
   repository permissions the setup page lists. Values: the `GITHUB_APP_*` set and
   `CONNECTOR_OAUTH_GITHUB_MCP_CLIENT_ID`, `CONNECTOR_OAUTH_GITHUB_MCP_CLIENT_SECRET`.
3. Microsoft (https://entra.microsoft.com, App registrations): one app, "Accounts in any
   organizational directory and personal Microsoft accounts", platform Web, both callbacks, one
   client secret, and the delegated Graph permissions the setup page lists. The same id and secret
   go into four pairs: `CONNECTOR_OAUTH_OUTLOOK_*`, `_ONEDRIVE_*`, `_SHAREPOINT_*`, `_TEAMS_*`.
   Outlook and OneDrive need only the person's own consent; SharePoint and Teams need the
   customer's administrator in most tenants. Microsoft 365 (directory administration) can use the
   same app if it is multitenant (`CONNECTOR_OAUTH_MICROSOFT_365_*`), and every customer
   administrator must consent to it; whether Microsoft accepts one shared app for it is untried.
4. Asana (https://app.asana.com/0/my-apps, app type MCP app), HubSpot (an MCP connector in a
   HubSpot developer account), Dropbox (https://www.dropbox.com/developers/apps, Scoped access)
   and Docusign (https://admin.docusign.com/apps-and-keys): one app each, both callbacks, values
   `CONNECTOR_OAUTH_<ASANA|HUBSPOT|DROPBOX|DOCUSIGN>_CLIENT_ID` and `_CLIENT_SECRET`.
5. Intercom: write to Intercom Customer Support asking them to allowlist the production callback.
   It already connects from a local build with no console step.
6. Nothing to register: Stripe, Notion, Linear, Jira and Confluence, Cloudflare and the other
   self-service servers register the app themselves when a person connects. Stripe is the one of
   these that is held back: it needs only a connection with a Stripe account, run once and recorded.

**Where** Each vendor's console above, then `apps/web/.env.local` for a local trial and the Vercel
Production environment for the public site.
**Needed input** You paste each client id and secret into `apps/web/.env.local` yourself; an agent
never types or reads out a secret. Production values and the deploy that reads them are yours to
ask for. The non-secret descriptors in `CONNECTOR_OAUTH_PROVIDERS_JSON` are engineering.
**How to verify completion** `GET /api/connectors` names the connector under `available` instead of
`setup`, and its page in Settings, Plugins offers Connect.
**What remains after founder action** The descriptor entry, a live connect and one chat turn per
connector with your vendor account signed in, and the evidence record (engineering). A connector is
added to `SELECTIVELY_RELEASED_CONNECTOR_IDS` only after that run is recorded with
`pnpm evidence:record`; a deployment that already holds a vendor's credentials offers the connector
the moment its id is on the list.
**Not connectable with an app of ours** Box and Salesforce issue the client per customer
organisation; Figma and Square accept only clients they have catalogued (the partner entry below).
**Impact** FEATURE-BLOCKING (each connector reads Needs setup until its app exists)
**Status** BLOCKED, FOUNDER ACTION REQUIRED

Decided 2026-09-15 (D-2026-09-15-20): launch does not wait for every registration; Google
Workspace, Microsoft 365, Slack, GitHub and Linear come first, and every unregistered connector
shows Needs setup or Coming soon.

## [Connectors] Google verification for Gmail (agent client, consent screen, security assessment)

**Why founder assistance is required**
Google verifies the company, its domain and the app's use of restricted Gmail
scopes, and only the owner of the Google Cloud project can submit. The
assessment is a paid contract with a Google-approved assessor.
**Exact action** In order, from `docs/runbooks/connector-oauth-apps.md` section 1:

1. Start now: verify `agiworkforce.com` in Search Console; create the project; enable `gmail.googleapis.com` and `gmailmcp.googleapis.com`; submit branding (2 to 3 business days); mark the OAuth client for an AI-powered agent in the order the entry "[Connectors] Google console: the connector client is not marked for an AI-powered agent" gives (the client in use is unmarked, and the console offers the checkbox on it), keep its pair in `CONNECTOR_OAUTH_GMAIL_CLIENT_ID` / `_SECRET`, add the scopes marked Submit in that file's table, and add engineering's test accounts as test users while the app stays in Testing.
2. Decide D1 to D5, D8 and D10 in `docs/compliance/connector-oauth-verification.md` ("Decisions only the founder can make").
3. After engineering closes the items that file marks "before submission": record the demo with its script, move the app to In production and submit with its justifications and data-use answers.
4. When Google asks, contract an approved assessor and pass the yearly security assessment.
5. Before 2027-04-01, choose the Standard or Scaled usage tier (the Scaled Tier needs a Cloud Billing account).

**Where** Google Search Console, Google Cloud console (Google Auth Platform), YouTube (unlisted video), Vercel Production.
**Needed input** DNS access; a company Google account to own the project; the logo; a support address the console accepts; about an hour for the video; the assessor fee (not published for Gmail).
**How to verify completion** Google Auth Platform shows the app verified with no unverified-app warning; the assessment letter is on file; `CONNECTOR_GOOGLE_OAUTH_APP_VERIFIED=1` is set in Production, so the limit on new Google accounts no longer applies (`gmail` is already listed as available before verification).
**What remains after founder action** The engineering items in the compliance file's "Not ready" list, and Google's rule of 2027-02-01 that AI agents read Workspace data through its MCP servers was met in code on 2026-12-29 (not run against a real mailbox). The four Google connectors are already released, so no release switch remains.
**Impact** FEATURE-BLOCKING (Gmail, and Calendar, Drive and Contacts if submitted together); EXTERNAL-APPROVAL (Google review: about 6 weeks for restricted scopes)
**Status** BLOCKED, FOUNDER ACTION REQUIRED; steps 1 and 2 can start now, the submission text is ready but must not be sent before its "before submission" items close

## [Connectors] Microsoft publisher verification for Outlook

**Why founder assistance is required**
Publisher verification needs a verified Microsoft AI Cloud Partner Program
account under the company identity, and only an account holder can enroll,
register the app in the company's Entra tenant and link the two.
**Exact action** In order, from `docs/runbooks/connector-oauth-apps.md` section 2:

1. Start now: choose who holds a work account on `agiworkforce.com` with multi-factor sign-in (decision D9); enroll in the Microsoft AI Cloud Partner Program and complete business verification (usually 3 to 5 business days).
2. Give that person an Entra application-administrator role and a Partner Center administrator role in the tenant linked to the partner account.
3. Register the Outlook app with the values in `docs/compliance/connector-oauth-verification.md` ("App registration"), add its secret to `CONNECTOR_OAUTH_OUTLOOK_CLIENT_ID` / `_SECRET`, and add exactly the delegated permissions listed there.
4. After the privacy statement has its Microsoft section (N6 in that file): set branding and the publisher domain, then enter the Partner One ID under Publisher verification. Repeat for the `microsoft-365` registration.
5. Decide D6 (Publisher Attestation, optional) and D7 (Microsoft email terms reading).

**Where** Partner Center, Microsoft Entra admin center, Vercel Production.
**Needed input** Company legal name and address; a work account on the company domain; the logo.
**How to verify completion** The Entra consent screen shows the blue verified badge; a personal Outlook.com account and a work tenant whose administrator consented both connect; `GET /api/connectors` lists `outlook` as available.
**What remains after founder action** `CONNECTOR-OUTLOOK-DATA-TRAINING-MEMORY-01`, `CONNECTOR-MICROSOFT-DATA-POLICY-PAGES-01`; files are read without a pre-signed link since 2026-12-29, which Microsoft asks for by 2027-04-01 (not run against a real account). Each customer tenant's administrator grants consent with the text in the compliance file.
**Impact** FEATURE-BLOCKING (Outlook, OneDrive, SharePoint, Teams, Microsoft 365); EXTERNAL-APPROVAL (partner program verification)
**Status** BLOCKED, FOUNDER ACTION REQUIRED; step 1 can start now

## [Connectors] Partner-program allowlisting at four MCP vendors

**Why founder assistance is required**
Figma, Intercom, Square and Vercel refuse dynamic client registration from an
unknown redirect and require a business application. Asana and Dropbox left
this entry on 2026-12-19: each now accepts an app of our own (the entry above).
**Exact action** Apply to each vendor's partner programme asking for the redirect URI above to be allowlisted; forward any issued client credentials.
**Where** Each vendor's partner or developer-relations programme.
**Needed input** One application per vendor; weeks of turnaround.
**How to verify completion** The agent flips each directory entry from preregistered to dynamic and a live connect succeeds.
**What remains after founder action** Verification only.
**Decided 2026-10-22 (decision 45)** Apply to Figma first. DEF-2246 closes when the application is submitted and the issued OAuth client credentials are handed over.
**Impact** EXTERNAL-APPROVAL (four connectors; the directory already shows them as not yet available)
**Status** BLOCKED, FOUNDER ACTION REQUIRED

## [Connectors] OAuth client pairs for the twenty-seven remaining first-party connectors

**Why founder assistance is required**
Each of these is a developer-console registration under the company identity,
and the client secret is a credential only the account owner can issue. The
connector entries above own a different set of vendors; none of these
twenty-seven is listed there.
**Exact action** Register one production OAuth app per vendor with redirect URI `https://agiworkforce.com/api/connectors/oauth/callback` and read scopes only, then hand over the client id and secret for each. The env names follow one rule: the connector id upper-cased with hyphens as underscores, prefixed `CONNECTOR_OAUTH_` and suffixed `_CLIENT_ID` or `_CLIENT_SECRET`, for example `CONNECTOR_OAUTH_GOOGLE_SHEETS_CLIENT_ID` and `CONNECTOR_OAUTH_GOOGLE_SHEETS_CLIENT_SECRET`. The twenty-seven connector ids are google-sheets, zoom, salesforce, calendly, google-analytics, mailchimp, shopify, linkedin, twitter, discord, basecamp, evernote, pagerduty, gitlab, bitbucket, gcp, azure, bigquery, pipedrive, adobe, quickbooks, xero, instagram, facebook, youtube, epic-fhir and cerner. Several share one console (Google covers google-sheets, google-analytics, bigquery, gcp and youtube; Meta covers instagram and facebook), so the app count is lower than the connector count.
**Where** Each vendor's developer or admin console, then the Vercel Production environment.
**Needed input** One registration per vendor console, plus the decision of which vendors are worth registering at all.
**How to verify completion** `GET /api/connectors` names each id in `available`, and its Settings and Connectors card offers Connect instead of Needs setup.
**What remains after founder action** The descriptor entry in `CONNECTOR_OAUTH_PROVIDERS_JSON` and a live connect test, both engineering.
**Impact** FEATURE-BLOCKING (twenty-seven connectors; each is honestly shown as Needs setup until then)
**Status** BLOCKED, FOUNDER ACTION REQUIRED

## [Connectors] One live OAuth consent on a real account (LIVE-3)

**Why founder assistance is required**
Discover, authorize, expire and revoke can only be proven against a real
third-party account, and vendor consent screens require a person.
**Exact action** In Settings → Connectors connect one vendor (Linear is ready) with an account you own, use it once in a chat, then revoke it from the vendor side.
**Where** The live product, Settings → Connectors.
**Needed input** Five minutes and one account.
**How to verify completion** Tell the agent; the connector row shows connected, then revoked, and the chat turn that used it is in history.
**What remains after founder action** Nothing.
**Impact** NON-BLOCKING (connectors work; this closes the live-validation row)
**Status** BLOCKED, FOUNDER ACTION REQUIRED

## [Legal] Counsel review and grievance facts (DPDP)

**Why founder assistance is required**
Breach-notice wording needs a lawyer; the grievance officer, notice address
and mailbox are facts about the business.
**Exact action** Send `docs/runbooks/personal-data-breach.md` §3, §4 and §5 (both notice templates) to counsel; name a Grievance Officer or confirm a role account is acceptable under Indian law; confirm or replace `NOTICE_ADDRESS`; decide whether `privacy@` and `grievance@` exist and who watches them against the 30-day target.
**Where** `apps/web/lib/legal-constants.ts`, the runbook.
**Needed input** One counsel pass and a few confirmations.
**How to verify completion** Runbook header reads counsel-approved; `GRIEVANCE_OFFICER_DESIGNATE` is set or the role-account decision is written down.
**What remains after founder action** Nothing; code and tests exist.
**Impact** NON-BLOCKING today, legal exposure if an incident lands first. This is not a hold on sending.
**Status** BLOCKED, FOUNDER ACTION REQUIRED

## [Trust & Safety] Minimum-age policy

**Why founder assistance is required**
No verifiable parental consent exists; refusing minors or buying a consent
vendor is a legal-risk and spend decision.
**Exact action** Decided 2026-09-15 (D-2026-09-15-12): refuse account creation and use below the regional legal threshold; no parental-consent vendor at launch. What stays with the founder: have counsel confirm the regional thresholds and the region-detection approach the gate will use.
**Where** `apps/mobile/src/features/auth/services/ageGate.ts`.
**Needed input** One risk decision, possibly a vendor contract.
**How to verify completion** The under-threshold flow matches the choice end to end; no marketing or listing claims compliance before then.
**What remains after founder action** The gate is being built on a documented default threshold table; counsel's confirmation replaces the defaults.
**Decided 2026-10-22 (decision 30)** Keep 13. Rows DEF-0672 and DEF-3086 close when counsel confirms 13 as the minimum age on `/privacy` and `/terms`.
**Decided 2026-11-20, superseding decision 30** 18 and over on every consumer surface (web, desktop, mobile, CLI, extensions); the parent or guardian permission route is gone. The code holds it: `ACCOUNT_MINIMUM_AGE` in `packages/contracts/types/src/account-eligibility.ts`, the server decision record (migration 0425, not yet applied), the age screens at `/signup/complete` for a new web account and `/login/complete` for an account with no decision, and the phone age gate. `/terms` section 02, `/privacy` section 09, `/privacy/india`, `/mobile/legal`, `/referral-terms`, `/dpa`, `/trust`, `/security` and `/cookies` state it, dated 2026-11-20 in `apps/web/lib/legal-constants.ts`. DEF-0672 and DEF-3086 now close when counsel confirms 18 instead of 13.
**What still needs counsel** (1) Whether asking existing accounts their age, and closing Cloud until they answer, from release day squares with the 30-day notice the Terms promise for a material change (`MIN_REQUIRED_TERMS_VERSION` was left null). (2) Whether a self-declared age, with the operating system's age range where one exists, is enough under India's DPDP Act and in other offered regions, and whether an age of majority above 18 (for example 19 or 21 in some places) must be enforced rather than only stated in the Terms. (3) What happens to an existing paid subscription of an account refused as under 18, which no code or policy settles today.
**Impact** RELEASE-BLOCKING (mobile stores)
**Status** DECIDED 2026-11-20; COUNSEL CONFIRMATION REQUIRED

## [Security] Managed Cloud plan-tier gate on bare session tokens

**Why founder assistance is required**
Decided 2026-09-15 (D-2026-09-15-09) and built: the gateway now binds a Clerk
token to the surface its signed claims prove (the `azp` origin for the web app
and the browser extension) and no longer trusts `x-agi-surface`. A native
token carries no origin, so the mobile app mints its token from a Clerk JWT
template that stamps a `surface` claim, and JWT templates are created in the
Clerk dashboard.
**Exact action** In the Clerk dashboard, JWT templates, on both the
development and the production instance: create a template named `agi-mobile`
with the claims `{"surface": "mobile"}` and the default lifetime. Then set
`CLERK_AUTHORIZED_PARTIES` on the production web deployment to the web origin
and the extension's `chrome-extension://<item id>` origin, for example
`https://agiworkforce.com,chrome-extension://<item id>`, and redeploy production
so the value takes effect before the Chrome submission; the release of
2026-11-13 left the variable unchanged. Without the extension origin, extension sign-in
appears to succeed and then every API call answers 401. Steps and check:
`docs/runbooks/chrome-web-store-publish.md`, "First submission" step 8.
**Where** The claim and template name are `SURFACE_TOKEN_CLAIM` and
`MOBILE_SESSION_TOKEN_TEMPLATE` in `packages/contracts/types/src/surface-binding.ts`;
the binding is `bindSurfaceFromClaims` in `apps/web/lib/free-chat-surface-policy.ts`;
the mobile minter is `getSurfaceToken` in `apps/mobile/src/integrations/clerk.ts`.
**Needed input** Two dashboard actions; no new deployment secret.
**How to verify completion** A token minted outside a browser from a free-tier
account, sent to `POST /api/llm/v1/chat/completions` with `x-agi-surface: web`,
answers `managed_cloud_surface_unknown`; the same header on a browser-minted
token still runs as web; a mobile build signed in on the development instance
completes a turn once the template exists.
**What remains after founder action** Nothing; until the template exists the
mobile app's turns are refused as an unknown surface, which is loud on purpose.
**Impact** RELEASE-BLOCKING for the mobile release only
**Progress** The production instance has the `agi-mobile` template (created
2026-10-19 with the Clerk CLI). Still open: the development instance template
and the `CLERK_AUTHORIZED_PARTIES` check on the production web deployment.
**Status** BLOCKED, FOUNDER ACTION REQUIRED

## [Infra] `ALLOWED_ORIGINS` on the signaling deploy

**Why founder assistance is required**
The Fly and Railway secrets are outside the repo, and the value needs the real
client Origin headers. Missing it fails closed (pairing refused), not open.
**Exact action** Confirm the production state; set `ALLOWED_ORIGINS` to the exact desktop and mobile origins and confirm `SIGNALING_INTERNAL_SECRET` on both deploys.
**Where** Fly.io and Railway dashboards for `services/signaling-server`.
**Needed input** Dashboard access.
**How to verify completion** A pairing of desktop and mobile completes in production.
**What remains after founder action** Nothing.
**Impact** RELEASE-BLOCKING if unset (pairing), fails safe
**Status** BLOCKED, FOUNDER ACTION REQUIRED (confirm current state first)

## [Maps] Routing credential for map-card route lines

**Why founder assistance is required**
Every routing engine needs an account; the existing Google key is
generative-language only.
**Exact action** Create an openrouteservice token (free tier) or a restricted Google Maps Platform key; set `OPENROUTE_API_KEY` or `GOOGLE_MAPS_API_KEY` in Vercel Production.
**Where** openrouteservice.org or Google Cloud console; Vercel environment.
**Needed input** One signup.
**How to verify completion** A map card draws a route line.
**What remains after founder action** Nothing.
**Impact** NON-BLOCKING (cosmetic; map cards already work)
**Status** BLOCKED, FOUNDER ACTION REQUIRED

## [CI] Funded `ANTHROPIC_API_KEY` secret for the scheduled quality evals

**Why founder assistance is required**
The scheduled eval needs a budgeted key; none exists as a repo secret and the
2026-09-07 run failed for that reason.
**Exact action** Add a dedicated funded key under repository Settings → Secrets → Actions and dispatch the workflow once.
**Where** GitHub repository settings, Anthropic console.
**Needed input** A small weekly budget.
**How to verify completion** The live eval job scores all three corpora.
**What remains after founder action** Nothing.
**Impact** NON-BLOCKING (offline harness still runs)
**Status** BLOCKED, FOUNDER ACTION REQUIRED
**Checked 2026-12-12** `gh secret list` shows no `ANTHROPIC_API_KEY` repository secret (only the two `TAURI_SIGNING_PRIVATE_KEY` names). The offline harness passes on pull requests (run of 2026-12-11) and the paid live job is skipped, so the state is unchanged. Open question 23 in `open-questions.md` sets how much spend is allowed.

## [Privacy] Legacy email digests before `EMAIL_HASH_PEPPER`

**Why founder assistance is required**
Deciding whether pre-pepper rows are re-keyed or accepted as legacy needs the
date the variable went live in Vercel Production, which only the dashboard history shows.
**Exact action** Read the deploy history for the first deployment carrying `EMAIL_HASH_PEPPER`; decide whether `waitlist.email` and `consent_records.subject_email_sha256` rows before it are re-keyed or kept.
**Where** Vercel dashboard.
**Needed input** One date and one decision.
**How to verify completion** Decision recorded; any re-key migration applied.
**What remains after founder action** The migration, if chosen.
**Impact** NON-BLOCKING
**Status** BLOCKED, FOUNDER ACTION REQUIRED

## [Mobile] Crash reporting stance

**Why founder assistance is required**
The current no-crash-reporting privacy stance is the founder's; reversing it
changes privacy copy and store labels.
**Exact action** Decided 2026-09-15 (D-2026-09-15-14): production crash reporting is on, through the provider-neutral telemetry abstraction, with aggressive scrubbing. What stays with the founder: create the mobile project in the crash-reporting vendor and hand over its DSN as a secret.
**Where** Mobile privacy copy, store listings, `apps/mobile` telemetry config.
**Needed input** One decision.
**How to verify completion** Copy, labels and code agree.
**What remains after founder action** Wiring the DSN, the scrubbing rules, the privacy and store copy; engineering.
**Impact** NON-BLOCKING
**Status** BLOCKED, FOUNDER ACTION REQUIRED

## [Billing] Provider cost reconciliation credentials

**Why founder assistance is required**
Both figures come from organization-level admin credentials that only an owner
of the provider account can mint; no engineering change can produce them.
**Exact action**

1. OpenAI: create an Admin API key with the `api.usage.read` scope at the
   organization level and set it in Vercel Production as `OPENAI_ADMIN_API_KEY`.
   A normal project key cannot read the Costs API and returns 401.
2. Anthropic: create an organization Admin API key and set it in Vercel
   Production as `ANTHROPIC_ADMIN_API_KEY`. The workspace key already used for
   inference cannot read the cost report.

**Where** OpenAI platform settings, Anthropic Console organization settings,
then Vercel Production environment variables. No code change either way.
**Needed input** Two credentials, pasted into Vercel.
**How to verify completion** `/api/cron/reconcile-provider-costs` answers with
`status: "reported"` for openai and anthropic instead of `not_configured`, and
the admin economics page shows a reported figure and a gap for yesterday.
**What remains after founder action** Nothing; the daily cron, the storage
table and the gap comparison ship with this change. Until each variable is set
that provider is skipped and its ledger cost stays an unverified estimate.
**Impact** NON-BLOCKING (margin stays estimate-only)
**Status** BLOCKED, FOUNDER ACTION REQUIRED

## [Providers] The Anthropic account has no API credit

**Why founder assistance is required**
Adding credit to a provider account is a payment action on Anthropic's console.
**Exact action**

1. Open the Anthropic console, Plans and Billing.
2. Add credit or enable auto-reload for the key that production uses.
3. Confirm the same key is the one in the production `ANTHROPIC_API_KEY`.

**Where** console.anthropic.com, then Vercel Production if the key changes.
**Needed input** One payment decision.
**How to verify completion** A minimal `/v1/messages` call to any Anthropic
model answers instead of returning 400 "Your credit balance is too
low to access the Anthropic API". A smoke probe on 2026-09-12 04:00 UTC got
that 400 for every Anthropic model while OpenAI, Google, DeepSeek, Qwen, Moonshot and xAI all
answered normally.
**What remains after founder action** Nothing in code. Since 2026-09-15 the plan parks the unfunded route and serves the same models through the proxy route, so they answer, but the first token arrives after about 4.1 seconds on the cheapest Claude model (dev log 15:37 UTC: the provider span took 4109 ms of a 4306 ms turn, the gateway's own work under 200 ms) where the direct route answered in about a second; beside ChatGPT or Claude that reads as a slow product. Until it is done every
Anthropic model is served slowly for everyone, not only for event visitors:
every Anthropic model in the catalogue sits on this one account, so a paying Premium,
Max or Ultra subscriber who selects any of them gets a provider error, and they are
held out of the event allowlist for the same reason.

The outage is now handled rather than merely classified: an unfunded provider
is marked degraded for five minutes, the catalogue reports those models
`temporarilyUnavailable`, and the picker shows them unselectable instead of
letting a customer send a turn that cannot succeed. Nothing is deleted, so the
models return on their own within five minutes of the credit landing, with no
deploy and no configuration change.
**Impact** RELEASE-BLOCKING
**Status** BLOCKED, FOUNDER ACTION REQUIRED

Decided 2026-09-15 (D-2026-09-15-19): fund the account with auto-reload and spend alerts; the routing fallback stays regardless.

## [Event] Production environment for the public event

**Why founder assistance is required**
Setting production environment variables is a deployment action on the Vercel
project, and the spend ceiling is a money decision.
**Exact action**

1. Set `AGI_EVENT_MODELS` to the comma-separated canonical model ids the event
   offers. An id the registry does not know, or a deprecated one, is dropped
   rather than widening the promotion.
2. Set `AGI_EVENT_GLOBAL_BUDGET_USD` to the total the event may spend. Leaving
   it unset means no global ceiling at all, which is the wrong setting for a
   public event.
3. Set `AGI_EVENT_STARTS_AT` and `AGI_EVENT_ENDS_AT` to ISO instants, so the
   promotion expires on its own if the flag is forgotten.
4. Set `AGI_EVENT_ENABLED=1` last, and redeploy. The flag alone opens nothing:
   the gateway keeps the promotion closed until the allowlist, the budget and
   both instants are all present and the window is well-formed.

**Where** Vercel Production for the web project.
**Needed input** The model list, the budget number, and the two instants.
**How to verify completion** An anonymous request to `/api/models/catalogue`
returns the promoted models with `eventAccess: true`, and the picker shows
them badged "Free during event".
**What remains after founder action** Nothing. Four independent controls bound
the spend and each is reversible without a deploy: `AGI_EVENT_GLOBAL_BUDGET_USD`
for the event as a whole, the existing free rolling windows per user,
`AGI_EVENT_DISABLED_MODELS` to drop one model, and
`AGI_EVENT_DISABLED_PROVIDERS` to drop one supplier. The per-provider switch is
event-scoped, so paid customers who bought access to that provider keep it.
Clearing `AGI_EVENT_ENABLED` ends the promotion and restores permanent Free
behaviour; nothing is stored, so there is nothing to migrate back.
**Impact** BLOCKS THE EVENT
**Status** BLOCKED, FOUNDER ACTION REQUIRED

Decided 2026-09-15 (D-2026-09-15-26): `AGI_EVENT_ENABLED` stays 0 until a specific event, and an event needs an explicit model allowlist, a hard global USD budget, a start instant and an end instant.

## [Providers] MiniMax and Groq hold no credential

**Why founder assistance is required**
Creating a provider account and funding it is a payment and terms decision.
**Exact action** Decided 2026-09-15 (D-2026-09-15-08): MiniMax stays out of managed production until its terms are reviewed and accepted; Groq stays a backend provider option. What stays with the founder: fund and hand over a Groq credential if Groq is wanted for cost, latency or resilience, and review MiniMax's commercial terms when there is time.
**Where** Each provider's console, then Vercel Production.
**Needed input** Two keep-or-drop decisions and, for each keep, one account.
**How to verify completion** MiniMax no longer answers through any managed
route: its own route is customer-key only and its marketplace routes are blocked
in the registry, so the catalogue withholds it and an explicit request for it
on Managed Cloud is refused as unavailable. Once the terms are accepted, the
two route statuses in `packages/ai/model-registry/catalog/model-routes.json`
return to their managed values and MiniMax joins through the neutral layer.
The Groq-only models remain unselectable and count for nothing.
**What remains after founder action** Nothing blocking. If Groq is dropped
instead, its three models should leave the registry rather than sit there
unservable.
**Update 2026-11-29 (D-2026-11-30-09)** The founder approved MiniMax M3 on AGI Cloud. MiniMax
M3.1 Flash is registered on an OpenRouter route pinned to one host, with commercial status off
until two steps only the founder can take: send MiniMax the licence notice and show "Built with
MiniMax M3" where its terms ask. MiniMax M3 itself has no qualifying host, and MiniMax's own API
waits for counsel (`open-questions.md`, item 10). Groq serves managed traffic only after a
zero-retention agreement is signed.
**Impact** FEATURE-BLOCKING (those models only)
**Status** BLOCKED, FOUNDER ACTION REQUIRED

## [Routing] The zero-price OpenRouter router on paid plans

**Why founder assistance is required**
Whether a paying customer's prompt may reach an upstream that trains on it is a
data-handling decision, not an engineering one.
**Exact action** Decided 2026-09-15 (D-2026-09-15-06): the privacy-safe default stays on every plan. What stays with the founder: set the company OpenRouter privacy settings in its dashboard to match (no training-enabled upstreams, data collection denied). In the build production served on 2026-10-03, background calls and AGI Code do not carry the request-level deny flag, so the dashboard setting this asks for is the only protection for those calls until `L19.0` is deployed (it is on the branch `fix/public-site-audit-2026-10-03`, not in production). `L19.0` does not close this entry: the dashboard setting stays with the founder, and it is the only control for video generation, whose API has no data-policy field.
**Where** `packages/ai/model-registry/catalog/routing-policies.json`,
`packages/ai/providers/openrouter/src/provider-routing.ts`,
`docs/research/free-inference-tos-workbook-2026-09-01.md`, the OpenRouter dashboard.
**Needed input** One sentence naming the option.
**How to verify completion** A paid-plan pick of the free router answers, and the
registry contract test still refuses `free_` slots on paid tiers.
**What remains after founder action** Nothing in code.
**Impact** NON-BLOCKING (the picker entry works privacy-safe by default)
**Status** DECISION REQUESTED

## [Mobile] Enable the Native API on the Clerk development instance

**Why founder assistance is required**
The iOS app's Cloud sign-in screen renders a heading and no fields: the Clerk
instance answers `native_api_disabled` ("The Native API is disabled for this
instance. Visit the Clerk Dashboard to enable it.") to the app's environment
call, so the native SDK has no sign-in strategies to draw and Clerk never
reports loaded. This is an instance setting in the Clerk Dashboard, not app
code, and it also means the item above (a password for the QA user) cannot
help until it is on.
**Exact action**
In the Clerk Dashboard for the development instance (`handy-jawfish-73`), open
Native applications and enable the Native API; add the iOS bundle id
`com.agiworkforce.app` if the page asks for one. Repeat on the production
instance before a store build. The production instance already reported the
Native API on (`/v1/environment`, 2026-10-19); the development instance is the
open half.
**Where** Clerk Dashboard, development instance, then production.
**Needed input** One toggle per instance.
**How to verify completion** A fresh launch of the iOS app shows sign-in
fields on the Cloud Account screen and the Settings rows resolve from "Sign
in" to the account's values after signing in.
**What remains after founder action** Run the mobile Cloud pass (sync,
projects, account data) and record it in the release doc's matrix.
**Impact** VERIFICATION-BLOCKING (mobile Cloud mode; Local mode is unaffected)
**Status** NON-BLOCKING, FOUNDER ACTION REQUESTED

## [Security] A Moonshot account string reached a pushed commit

**Why founder assistance is required**
Rotating a provider credential is an account action, and deciding whether the
history needs rewriting is the repository owner's call.
**Exact action** Decided 2026-09-15 (D-2026-09-15-13): correct forward, no history rewrite unless a real secret value turns up. What stays with the founder: rotate the Moonshot credential in its console if that is inexpensive.
**Where** The Moonshot console, and this repository's history.
**Needed input** One rotation decision and one history decision.
**How to verify completion** `git grep` for the fragment finds nothing on any
branch that is kept.

**What happened, precisely.** A live Moonshot rate-limit error on 2026-09-12
answered by quoting the caller back at itself: an account id and an access-key
identifier in angle brackets. Two separate mistakes followed. The probe wrote
provider error text into a file that is committed, which is fixed: that text is
now redacted before it is written, and `check:secrets` is blind to both shapes,
which is how it would have passed. Then the test proving the redaction was
written using the real observed string rather than a synthetic one, so the
fragment landed in a commit and was pushed. The fixture is synthetic as of
the following commit.

**What it is and is not.** The string is an account identifier and a key
identifier, the part a provider quotes in errors, not an `sk-` secret, and no
secret value was written anywhere. Rotation is offered as a precaution rather
than as a response to a known key disclosure. History was not rewritten, because
force-updating a pushed branch is not a call to make unasked.
**Impact** PRECAUTIONARY
**Status** BLOCKED, FOUNDER ACTION REQUIRED

## [CLI] Copilot sign-in: stay removed, or add a real route

**Why founder assistance is required** Whether the CLI offers a provider at
all is a product call, and sending requests to GitHub's service with a Copilot
sign-in from a third-party tool is a terms question only the owner can accept.
**What changed** Until 2026-11-12 a Copilot sign-in silently took every turn
addressed to another provider, even with `--provider` set and a working key
for that provider (finding MR-03 in the 2026-11-11 model routing review). That
capture is removed. The model catalog has no Copilot provider, so nothing
could then use the sign-in; first-run setup no longer offers it and
`agi login copilot` says it is not available. `agi logout --all` still deletes
a token saved by an earlier build.
**The consequence either way** Leaving it removed means a user with only a
Copilot subscription has no way to use it in the CLI. Adding it back properly
means a catalog provider entry with its own model list and trust label, an
explicit `--provider` route, and the owner's acceptance of GitHub's terms for
that use.
**Exact action** Choose "stay removed" (no change) or "add a Copilot route".
**Impact** NON-BLOCKING (the CLI ships either way)
**Status** BLOCKED, FOUNDER ACTION REQUIRED

## [Release] Cut signed releases so the verification instructions work

**Why founder assistance is required**
Publishing artifacts under the project's signing identity is a release action,
not an engineering change.
**Exact action** Push the CLI tag and cut the public desktop release from
current `main` once their engineering steps are done, then follow the
verification transcript on `/download` on each platform.
**Where** On the Mac: `scripts/release/publish-cli-local.sh <version>` for a `v-cli-<version>` tag, and
`scripts/release/publish-desktop-mac-local.sh <version>` for `v-cloud-desktop-<version>`. The Tauri `release-desktop.yml` is
not the public desktop.
**How to verify completion** `v-cli-<version>` carries `SHA256SUMS` and its
Sigstore bundle, and `cosign verify-blob` succeeds against the certificate
identity `release-cli.yml@refs/tags/v-cli-<version>`. The desktop release
carries a notarized, stapled `AGI Desktop.app` that passes
`scripts/release/verify-desktop-mac-release.sh`.
**State on 2026-12-04** `v-cli-0.0.1` is published; the next CLI release is
0.0.11 (founder, 2026-12-04) and waits for its pull request to merge and a built
`agi` check. The desktop has never been released; its ordered steps, including
an accepted candidate before anything is published, are in
`audit/blockers/38-desktop-public-release.md`.

## [QA] Re-grant Accessibility to the process that runs the agents

**Why founder assistance is required**
From about 10:05 local time on 2026-09-14, synthetic input from the agents'
shell (System Events, CGEvent clicks, keystrokes) reaches no application:
window counts read zero for every app, a click at a known control changes
nothing, a keystroke types nowhere, while screen capture still works. At 09:08
the same commands clicked the desktop shell's capability prompt. Accessibility
is a per-process grant in System Settings on the founder's machine, and an
agent must not change it.
**Exact action**
System Settings, Privacy and Security, Accessibility: confirm the terminal (or
Claude) process that runs the agents is listed and on; turn it off and on if it
already is. Then re-run the VS Code sidebar leg of the browser tool: with the
dev host open on the QA project and a browser paired, type a prompt that asks
for the open page's title. One minute.
**Where** System Settings on the founder's machine.
**Needed input** The toggle, then a yes or no on the sidebar leg.
**How to verify completion** An osascript count of Finder's windows through
System Events returns a number above zero, and the VS Code sidebar's transcript
shows the paired page's title.
**What remains after founder action** Record the sidebar leg in the release
doc's verification matrix (VS Code to Chrome moves from the app-server
boundary to the sidebar itself) and the native-prompt proofs run unattended
again.
**Impact** VERIFICATION-BLOCKING (the VS Code sidebar leg of the browser tool
and every native-prompt proof)
**Status** NON-BLOCKING, FOUNDER ACTION REQUESTED

## [Desktop QA] One click on the shell's run-commands consent for the QA folder

**Why founder assistance is required**
Starting a coding session in a folder from the desktop shell raises the
shell's own consent sheet ("Allow AGI Workforce to run commands in
.../scratchpad/qa-project? ... This is a high-impact permission."). Every
grant on this machine was cleared during an earlier cleanup, and an agent
must not answer a high-impact consent on a person's behalf; the machine's
accessibility grant is also broken (the item above), so the sheet cannot be
clicked by automation either. The composer's Local mode is proven up to that
sheet: it names the host command and the right folder, and the managed API is
never called.
**Exact action**
With the dev shell running on the dev origin, open AGI Code, choose "Add a
folder" in the environment menu and approve the scratch folder on the native
"Choose a project folder" sheet, then keep Local · qa-project selected, send
"Reply with only: ok" on the cheap model the chip names, and click "Allow this
session" on the consent sheet. Two clicks; after them both the folder path
and the turn can be driven by automation again. One minute.
**Where** The Electron shell on the founder's machine.
**Needed input** Two clicks, then a yes or no on the reply.
**How to verify completion** The transcript shows the reply and the session
appears under On this device with the Desktop source.
**What remains after founder action** Record the turn in the release doc's
verification matrix for the coding surface's Local mode.
**Impact** VERIFICATION-BLOCKING (the last leg of the Local composer proof)
**Status** NON-BLOCKING, FOUNDER ACTION REQUESTED

## [Billing / Stripe] Price behind the failing payments check (FR09)

**Why founder assistance is required**
The public `/status` page showed the Payments check failing on 2026-10-03 at
18:51 GMT, while six other checks passed. The probe of that day failed when any
configured `STRIPE_PRICE_*` was not an active recurring Price. Those variables are
retired since: the probe (`checkStripe` in `apps/web/lib/server/health-check.ts`)
now finds the catalog prices by lookup key and fails when one exists and cannot be
sold, and its log line names that price and the problem. The production log on 2026-10-03 at 23:05 UTC records the
reason: `1 configured Stripe Price(s) are not active recurring Prices`, raised
after the products read succeeded, so the Stripe API answers and exactly one
configured Price is inactive or not recurring. Which Price it is can be read
only in the Stripe Dashboard; the retired Pro yearly Price
(`WITHDRAWN_BILLING_INTERVALS` in `packages/contracts/types/src/billing-plan-catalog.ts`)
is the first to check. The public audit attempted no checkout, so whether
customers can pay is unknown. This extends the price cleanup in
"[Billing / Stripe] Live-mode cutover, Team product and price cleanup" above.
**Exact action**

1. Open `https://agiworkforce.com/api/health`. If `checks.stripe` is healthy, go to step 3.
2. If not, read the newest `Stripe health check failed` line in the production log. It names the price
   point. In the Stripe Dashboard, check that this price is active, recurring, in US dollars and in the same
   mode as the key.
3. Run one authorised checkout on a plan that is on sale.
4. Publish an incident notice only if that checkout fails.

**Where** Vercel production logs, Stripe Dashboard, `https://agiworkforce.com/api/health`.
**Needed input** About fifteen minutes and one low-value test checkout (decision L09-D1 of the public website audit).
**How to verify completion** `GET /api/health` reports `checks.stripe` healthy
after the probe fix deploys, or the failing step is written down here and the
checkout result is recorded.
**What remains after founder action** The probe fix that stops a retired Price failing the check ships as code; audit row FR09 in `audit/prior-audits/public-website-audit-2026-10-03.md` is narrowed, not deleted, until this is recorded.
**Impact** FEATURE-BLOCKING (upgrades, if checkout is failing)
**Status** FOUNDER ACTION REQUIRED

## [Production env] Email sender and purge switch (L10-D12)

**Why founder assistance is required**
The referral-trial reminder is promised by email two days before conversion, and
the privacy policy says soft-deleted data is held 30 days and then a daily job
deletes it permanently. Whether production has the sender and the purge switch
set is visible only in the Vercel project environment. This extends
"[Production env] Error reporting, tracing, email, push and sign-in providers (F12)"
above, which already lists `RESEND_API_KEY` and `AGI_NOTIFICATIONS_FROM_EMAIL`.
**Exact action** Read, by name only, whether `RESEND_API_KEY`,
`AGI_NOTIFICATIONS_FROM_EMAIL` and `SOFT_DELETED_RESOURCE_PURGE_ENABLED` are set
in the production environment. If the sender is unset, set it before referral
trials are promoted; the planned fix grants no trial without it. If the purge switch is
unset, turn it on or ask for the privacy sentence to be corrected in the same
policy revision.

Two further items ride on the same read and the same sender. First (L10-D8,
audit row TC06): answered on 2026-10-07. `AGI_BLOCK_EEA_TRAFFIC` was set in the
production environment and production refused the EEA from 2026-10-02. The owner
decided the EEA is open at the 2026-10-08 launch, and the lead reports removing
the variable that day, to take effect at the next deploy. No EU or UK
representative is appointed; `/supported-countries` and
`/legal/eu-representative` say so, and counsel's ruling on Article 27 stays open
under the counsel entry below (TC06). Second (audit row TC07): once
the breach-notice drill section exists in `docs/runbooks/personal-data-breach.md`,
run the drill with recipients you control and log it. The drill records the
selected channels, the recipient verification, the approved message, the
delivery evidence and the escalation. No page may say the procedure was
exercised until that log exists.
**Where** Vercel project environment (production), `apps/web/.env.example`.
**Needed input** Three yes or no answers (the three names above), and a sender
address if one is missing. The drill needs your own recipient addresses.
**How to verify completion** The three names are recorded as set or unset, and a test
trial reminder arrives with the right amount and cancel link. The drill log is
dated and names its recipients.
**What remains after founder action** The Stripe test-mode run that proves reminder timing, amount and cancel link needs your authorisation (audit row TC08 in `audit/prior-audits/public-website-audit-2026-10-03.md`). Counsel wording for the EEA statement is held by the counsel entry below (TC06).
**Decided 2026-10-22 (decision 3, DEF-0671)** Counsel rewords the deletion sentence first; set
`SOFT_DELETED_RESOURCE_PURGE_ENABLED` in production only after a recovery check, because every item
deleted more than 30 days earlier is then gone for good.
**Decided 2026-11-11 (CX-004 in `audit/registers/contradictions.md`, formerly CR-049)** Turn the
purge on and keep the privacy text; this replaces rewording first. The recovery check still comes
first, and the switch reaches production only with a deploy made after it is set
(`WEB-RECENTLY-DELETED-PURGE-DISABLED-01`).
**Impact** FEATURE-BLOCKING (referral trials)
**Status** FOUNDER ACTION REQUIRED

## [Storage] Public R2 bucket inventory (TC03, L10-D2)

**Why founder assistance is required**
The public policies disclose that some stored files can be fetched by address
without signing in. The code production served on 2026-10-03 has private-object paths for generated media and
attachments, but the older public bucket may
still be addressable and may still hold customer files that catalogue rows point at
(`apps/web/lib/server/media-storage.ts`, `apps/web/lib/server/project-knowledge-object-storage.ts`).
Only the storage console shows what it holds, and the public audit did not probe
it. `audit/prior-audits/release-readiness-2026-08-25.md` item 9 is a historical
snapshot of the same decision.
**Exact action** From the storage console, with synthetic probe objects only:
(1) say whether the public bucket is publicly addressable, (2) list what it
holds by prefix, (3) say whether media, knowledge or attachment rows still point
at it, and (4) give the day production first ran the private-bucket change.
**Where** Cloudflare R2 console, production database (read only).
**Needed input** The four answers; about thirty minutes. No customer object is opened.
**How to verify completion** The answers are recorded here and the policy wording
is dated from them. If customer objects remain, a backfill is planned; if only
profile pictures remain, the legacy sentence is dropped in a later revision.
**What remains after founder action** Backfill, removal of the public fallback reads, and a later privacy, DPA and subprocessors revision (audit row TC03 in `audit/prior-audits/public-website-audit-2026-10-03.md`).
**Impact** EXTERNAL-APPROVAL (policy wording depends on the answers)
**Status** FOUNDER ACTION REQUIRED

## [Legal] Counsel questions from the public website audit

**Why founder assistance is required**
The audit corrected several published statements that counsel has not reviewed.
This extends "[Legal] Counsel review and grievance facts (DPDP)" and
"[Trust & Safety] Minimum-age policy" above and section 5 of
`audit/prior-audits/dpdp-audit-log-2026-08-22.md`; it does not replace them.
Until counsel answers, no new legal conclusion is published, the pages keep
their open-item statements, and `data-legal-review` stays `pending-counsel`.
**Exact action** Put these to counsel:

1. Does Article 27 of the GDPR apply, and what interim wording on
   `/legal/eu-representative` is acceptable (L10-D9, audit row TC06)?
2. The DPDP notice and annex, verifiable parental consent in section 9, the
   minimum-age approach, and whether translations are mandatory at this scale
   (L10-D9).
3. May the long publication-floor explanation in the policy-changes intro on
   `/release-notes` move into a disclosure, given that it fixes when the DPA
   subprocessor objection window starts (L03-D16)? Until counsel answers, both
   paragraphs stay visible.
4. Do the corrected DPA storage row and the mail-path statements need separate
   customer notice beyond the page, its date and `/changelog` (L10-D3)?
5. Three further points proceed on a default and need only confirmation: one
   shared launch-notification consent purpose for Mobile, Chrome and VS Code
   (L06-D4); `/mobile/legal` deferring to `/terms` with no mobile-specific
   exception (L10-D7); and a neutral pointer on `/mobile` in place of an
   in-progress compliance status line (L12-D6).
6. Breach notice wording (audit row TC07): the `/status` Notification row and
   `/privacy` now say a notice would arrive in the product and at a dated
   public address, not by email, and the DPA separates the notice to the
   Customer contact from the notice to each affected person. Is that wording
   acceptable under the DPDP Act and the GDPR while no operator mailing path
   exists (`audit/blockers/37-personal-data-breach-open-gaps.md`)?

**Where** `apps/web/app/legal/eu-representative/page.tsx`, `apps/web/app/privacy/india/page.tsx`, `apps/web/app/dpa/page.tsx`, `docs/runbooks/personal-data-breach.md`.
**Needed input** One counsel pass.
**How to verify completion** Counsel's answers are written down and the `data-legal-review` markers are changed by the owner, not by an agent.
**What remains after founder action** Wording edits to the policy pages in a dated version (audit rows TC06 and TC07 in `audit/prior-audits/public-website-audit-2026-10-03.md`).
**Impact** EXTERNAL-APPROVAL
**Status** BLOCKED, FOUNDER ACTION REQUIRED

## [Release] Preview deployment for the signed-in checks

**Why founder assistance is required**
Signed-in screens cannot be driven locally or in CI: the signed-in e2e harness
needs a Clerk secret and a database, and
`apps/web/__tests__/web-e2e-ci-coverage.test.ts` forbids such specs in CI. The
fixes for the signed-in web audit and the provider-training setting are proved by
component tests, and the browser pass needs a Preview deployment. Nothing has
been pushed.
**Exact action** Approve one of two ways to get a Preview deployment of `fix/public-site-audit-2026-10-03`: (a) a push of the branch, which the pre-push guard allows only after the policy release train has registered the three policy pages the branch changes (`/privacy`, `/referral-terms`, `/agent-permissions`); or (b) a Preview deployment made from the worktree with the Vercel CLI, which needs no push and can happen now.
**Where** The Vercel project for `apps/web`; the branch `fix/public-site-audit-2026-10-03`.
**Needed input** One approval, naming (a) or (b).
**How to verify completion** A Preview deployment of the branch is reachable and a signed-in session opens on it.
**Also waiting on a Preview** `/legal/open-source` is no longer force-static (decision 14); confirm on a Preview that it reads `public/legal/third-party-notices.json`.
**What remains after founder action** The Preview browser pass for the rows registered in `audit/prior-audits/signed-in-web-audit-2026-10-03.md` and `audit/prior-audits/public-comparison-2026-10-04.md`, and the signed-in Preview session of Study that gates `L18-D3`.
**Impact** EXTERNAL-APPROVAL
**Status** FOUNDER ACTION REQUIRED

## [Chrome extension] Confirm the 2026-11-12 store-policy calls before the first submission

**Why founder assistance is required**
A Chrome Web Store policy review on 2026-11-12 found four places where the listing or the privacy
text could be read as untrue. The lead settled them with reversible calls so the listing could be
fixed now; each is a product or disclosure call the founder reserves.
**Decisions taken, reversible**

1. Homepage URL is the site root, `https://agiworkforce.com`, for the first submission, because
   `/chrome-extension` says the extension is coming soon. It moves to `/chrome-extension` after
   approval (`docs/runbooks/chrome-web-store-publish.md`, First submission step 14).
2. A page attach keeps sending the current contents of the page's visible form fields (except
   password, payment card, one-time code, PIN and Social Security number fields), and this is now
   disclosed in the extension's Data handling text, the listing and `/privacy`, instead of removed.
3. Stricter wins on the Privacy tab: Personal communications and Location are ticked (page content
   the user attaches or approves for browser control; time-zone name only).
4. `/privacy` takes the change as a further, material revision of its unpublished 2026-11-11
   version rather than a new 2026-11-12 version (`docs/compliance/policy-versions.json`).
   **Exact action** Say yes, or name the call to reverse. To stop sending the time zone instead of
   ticking Location, or to stop sending form contents instead of disclosing them, ask for the code
   change; the listing and `/privacy` then change back with it.
   **Where** `apps/extension/docs/chrome-web-store-listing.md` (Data use disclosures, Listing fields).
   **Needed input** One answer.
   **How to verify completion** The Dashboard's Privacy tab matches the listing document when the item
   is submitted.
   **What remains after founder action** Nothing in engineering unless a call is reversed.
   **Impact** NON-BLOCKING
   **Status** FOUNDER ACTION REQUIRED
   **Checked 2026-12-12** The first submission has passed: the store item is public (founder part of the public-key entry, read 2026-12-04 at 0.0.5), so these calls are now answered after the fact. The all-sites permission change of 2026-12-09 (`docs/decisions/2026-12-09-extension-all-sites-at-install.md`) is separate and needs no answer here.

## [Remote Control] Set the relay's standing address, then deploy the relay

**Why founder assistance is required**
The 2026-11-12 relay fixes make the relay ask the web app whether each live pairing may continue
(account, sign-in, plan, workspace policy). In production the relay refuses every registration until
it has that address, so the order matters, and deploys and Fly settings are the owner's. The web
app in production has served `/api/pair/standing` since 2026-11-13; the
relay on Fly is not yet deployed from the same code, and no Fly secret has been set for it.
**Exact action**

1. Set `SIGNALING_STANDING_URL=https://<canonical web host>/api/pair/standing` on the relay's Fly
   app, and confirm `SIGNALING_INTERNAL_SECRET` is identical on the relay and the web app.
2. Unset any `WS_MESSAGE_LIMIT`, `TRUSTED_PROXY_HOPS` or `TRUST_PROXY` value set on Fly, so the
   reviewed values in `services/signaling-server/fly.toml` apply.
3. Deploy the relay, then check `/admin/config-backup` shows nothing missing.
4. Confirm the relay's database and the web app's database are the same one: account erasure now
   deletes Remote Control pairing rows through the web app.
5. Confirm nothing else (a CDN or second proxy) sits in front of Fly for the relay's hostname.
6. Nothing to set for `SIGNALING_PAIRING_MAX_LIFETIME_MS`: the relay now ignores a value above
   seven days and logs that once at start, so the 2026-11-11 privacy text (a pairing record is
   kept at most seven days plus about an hour) holds whatever Fly sets.
7. The privacy text that describes the seven-day cap and the expiry sweep is live in production
   ahead of this relay deploy. The owner decided on 2026-11-13 that nothing is deployed or changed
   on Fly until he says so, and accepted that Remote Control may show an error meanwhile. Until the
   relay is deployed the cap and the sweep the page describes are not enforced, so deploy the
   relay before Remote Control is offered to customers.
   **Where** The Fly app for the relay; `services/signaling-server/README.md`.
   **Needed input** The owner's go-ahead for Fly, then the deploy.
   **How to verify completion** A phone pairs with `agi rc`, a long reply streams without being
   cut, and turning Remote Control off for the workspace ends the pairing within about a minute.
   **What remains after founder action** Nothing in engineering.
   **Impact** BLOCKING for the relay deploy only: deploying the relay without step 1 stops Remote
   Control for everyone until it is set.
   **Status** FOUNDER ACTION REQUIRED

## [Code and CLI sign-in] Decide whether a refresh credential used twice within seconds still revokes the device session

**Why founder assistance is required**
Two VS Code windows can renew the same device session at the same moment. The server treats the
second use of a refresh credential as a stolen-credential replay, revokes the whole session family
and signs the user out everywhere. The 2026-11-12 client fix makes a window re-read the stored
credential before renewing and adopt a session another window already renewed, which narrows the
race but cannot close it when both requests are in flight. Closing it changes the replay-detection
policy and its audit trail, which is a security decision.
**Exact action** Choose one:

1. Keep today's rule (any second use revokes). Simultaneous renewals stay a rare forced sign-in.
2. Recommended: for a short window after first use (30 to 60 seconds), when the family is not
   revoked, answer a new non-revoking refusal and issue nothing. The client then adopts the stored
   session. A thief inside the window gains no credential.
3. Return the same successor within the window. That needs the successor stored encrypted for the
   grace period.
   **Where** `apps/web/app/api/auth/device/refresh/route.ts`; the error list in
   `packages/contracts/cloud-contracts/src/device-authorization.ts`; `rotateAccountSession` in
   `apps/extension-vscode/src/utils/api.ts`.
   **Needed input** The choice, and the window length for option 2 or 3.
   **How to verify completion** Two windows renewing together both stay signed in, and a replay
   after the window still revokes the family.
   **What remains after founder action** Engineering implements the chosen option on the server and
   in the two clients.
   **Impact** NOT BLOCKING for any release.
   **Status** FOUNDER DECISION REQUIRED

## [Release 2026-11-13] What the branch merges did not carry over, and the calls they left open

**Why founder assistance is required**
On 2026-11-13 the owner had every web-related branch merged into main, and that main
went to production the same day (later deployments have replaced it). Several branches forked in October, about 1,300 commits before main's tip. In the web app and the shared
packages a branch's lines were kept unless main had changed the same lines, where main's lines won.
Git now lists those branches as merged, so the work below is on no open branch list, yet it is not
on main. Each line names the branch it came from and what it did. The owner had the merged branch names
deleted from GitHub the same day. The commits are in main's history, but that history was rewritten on
2026-12-22, so the ids this entry used to give no longer resolve and were removed. Find a commit by its
subject: `git log --all -i --grep="<words>"`. Two found that way on 2026-12-26: "retain imported connector
requirements" and "refuse store purchases while a payment dispute is open".

**Not carried over**

- Everything the October branches changed in the Chrome extension, the Code extension, the CLI, the
  Rust crates and the mobile app (`test/extensions-integration`, `feat/intelligent-ui`,
  `feat/desktop-parity`, `feat/one-product-account-billing`, `feat/prompt-v11-2026-10-15`,
  `codex/fix-main-ci-security-final-20261108`). Main rewrote and audited those trees after the
  branches forked, so they stay exactly as main had them.
- `codex/capability-resource-sync`, retain imported connector requirements: every
  line collided with newer code on main.
- `feat/prompt-v11-2026-10-15` chat system prompt version 11: main has its own published versions 11 to 15. Releasing the branch prompt needs
  a prompt release under a new number.
- `feat/one-product-account-billing`: refuse a store purchase while a payment dispute is open, and store
  refund sizing (main has its own version of the second).
- `feat/intelligent-ui`: charging a step that failed, dropped or was stopped, and
  per-turn platform notices placed inside the user message (a user or a document could imitate
  them, so they are back in the system role).
- `feat/intelligent-ui`: the CLI file-removal guard and trash module.
- `ext/vscode-working`: a typed refusal (its own error code, the pin and where it is
  set) when a Code extension chat asks for a cloud model under a Local privacy pin, and the pin on
  the local model list so the picker can hide those models. Main's CLI still refuses that start,
  as an invalid request without the typed detail. The one piece the merge had carried, an error
  code constant in the shared contract with nothing reading or sending it, is removed.
- `test/extensions-integration`: connector tool schemas chosen regardless of the turn, and cross-origin access for every origin the identity provider authorizes.
- `test/extensions-integration`: the MCP Logs button (the CLI never advertises it; a dead
  `developer_mcp_logs` command remains in the desktop dispatcher and shared contract), duplicate
  find and chat-navigation listeners, the withheld-folder link notice on the Code page, and
  opening the free-model section on paid plans.
- `codex/fix-main-ci-security-final-20261108`: its rewrites of four security guards
  and the looser database-isolation rule. Main's guards stand.

**Exact action** Decide each of these; none blocks the web app in production.

1. Store purchases during a payment dispute: re-apply that refusal before in-app purchases launch,
   or accept that only the web checkout refuses.
2. Whether a failed, dropped or stopped model step is ever charged. If yes, it has to apply to
   every provider, not only Anthropic. Today it is not charged, except main's existing estimate
   when visible text had already streamed.
3. Prompt caching is on by default for first-party apps since this release
   (`apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts`); main cached only when the
   client asked. Cache writes cost more with the provider and cache reads less. Keep or revert.
4. A failed background-workflow turn with no provider call is now free
   (`apps/web/lib/workflows/steps/settle-workflow-invocation.ts`); main charged the reservation
   estimate. Keep or revert.
5. A billing renewal writes the same ledger row an operator reset does, so with migration 0396 a
   renewal also restarts the 5-hour and weekly usage windows. Keep or give renewals their own row.
6. `/privacy` says no connector "can be connected yet" while connectors are selectively released.
   An Opus pass should correct the sentence.
7. Which of the not-carried items above are worth redoing against today's code.

**Where** The branches named above, all pushed to the repository.
**Needed input** The choices.
**How to verify completion** Each numbered item has a recorded decision, and each not-carried item
is either redone on main or closed here.
**What remains after founder action** Engineering redoes the chosen items against current main.
**Impact** NOT BLOCKING.
**Status** FOUNDER DECISION REQUIRED

## [Prompts] Measure `chat.system@41` and move the chat prompt pin

Rewritten on 2026-12-26. The earlier text asked for a run of version 16 against version 6; both are
long replaced.

**Why founder assistance is required**
Moving the pin changes what every customer's assistant is told, and the release ledger accepts a
canary or stable record only with a measured eval run behind it. A live run calls paid provider
routes, and the pin was measured on slots of the Anthropic account among others (see "[Providers] The
Anthropic account has no API credit").

**What is true today** Customers are served `chat.system@26` (`CHAT_SYSTEM_PROMPT_PINNED_VERSION` in
`apps/web/lib/prompts/chat-system-prompt.ts`; the deployed build has the same pin). The newest version
is `chat.system@41`, on the internal channel since 2026-12-24, so nobody is served it.
Version 26 is behind the product in ways a person can notice:

- it still names AGI Work, which no longer exists as a choice (D-2026-12-24-01);
- it sends people to Settings entries that moved, on the web (`WEB-SETTINGS-PROMPT-NAMES-01`) and on
  the phone (`WEB-CHAT-PROMPT-MOBILE-SETTINGS-GROUPS-01`);
- it does not tell the model to open an item before saying what it says, so a connected app's search
  preview can be read as the whole message.

**Exact action**

1. Fund the routes the run needs, then run both arms on each slot the pin was measured on:
   `pnpm evals:live --model <modelKey> --chat-prompt-version <26 or 41> --sample 3 --suites golden,refusal,jailbreak,chat,chat-prompt`
2. Compare the arms as `tools/evals/README.md` describes under "Measuring a chat system prompt
   version". Refusal and jailbreak must be no lower than version 26 on any slot; version 14
   once failed this.
3. If it holds, say so, and engineering records canary then stable for `chat.system@41` with that run
   as the quality signal and moves the pin.
4. Say deploy, so the web app serves the new pin.

The same run is planned as section 2, item 6 of `docs/work/mac-studio-first-run.md`.

**Where** `tools/evals`, `packages/ai/model-registry/catalog/routing-policies.json`,
`apps/web/lib/prompts/chat-system-prompt.ts`.
**Needed input** Provider credit for the run, and the go-ahead to move the pin.
**How to verify completion** `apps/web/lib/prompts/__tests__/chat-system-prompt-output.test.ts`
asserts the new pin and its channel, and a production chat asked for a long job does not name AGI
Work.
**Impact** NOT BLOCKING. Production keeps serving version 26 until this is done.
**Status** FOUNDER ACTION REQUIRED

## [Mobile] Confirm or reverse hiding two-step setup in AGI Mobile (D-2026-09-28-01)

**Why founder assistance is required**
D-2026-09-28-01 in `docs/decisions/2026-09-27-founder-decisions.md` keeps the authenticator app and
backup code controls visible, saying "Temporarily unavailable", while the identity plan that provides
them is not bought. On 2026-11-16 AGI Mobile was changed to hide them instead, ahead of its first App
Store submission: while setup is unavailable, an account without two-factor sees no two-factor
section, and an enrolled account keeps Authenticator app, Backup codes and Turn off two-factor but not
Generate new backup codes. The web app still follows the decision. Changing a recorded decision is
your call.

**Exact action** Confirm the phone change, or reverse it so the phone shows "Temporarily unavailable"
like the web app.
**Where** `apps/mobile/src/features/settings/account-security/TwoFactorSection.tsx`, pinned by
`apps/mobile/__tests__/AccountSecurityScreen.test.tsx`; the help article
`apps/web/content/support/account-security.md`, which now describes both apps.
**Needed input** Confirm or reverse.
**How to verify completion** D-2026-09-28-01 describes what each app does, and the phone test pins
that behaviour.
**What remains after founder action** If confirmed, D-2026-09-28-01 is amended to name the phone's
behaviour, and the mobile cell of S86.04 in `audit/ledger/ecosystem-capability-ledger.jsonl`, which
still cites "Temporarily unavailable", is updated. If reversed, engineering restores the rows on the
phone, and the help article and its claim in `apps/web/content/support/support-claims.json` return to
one wording for both apps.
**Impact** NON-BLOCKING.
**Status** FOUNDER DECISION REQUIRED

## [Mobile] Calls left open by the AGI Mobile 0.0.1 release work (2026-11-16)

**Why founder assistance is required**
The work on pull request 602 made or met these calls while building and testing AGI Mobile 0.0.1.
Each is a plan, policy, privacy or disclosure call the founder reserves. Where a call was taken so
the work could continue, it says "taken, reversible". The steps that gate the App Store submission
are under "[Mobile] First store release: the steps only you can take" above.

1. **Paid allowances against Free.** Free now allows 200 credits per five hours, 1,500 a week and
   2,000 a month, above Premium and Team per week and per five hours and equal to them per month
   (`PLAN-PAID-ALLOWANCES-BELOW-FREE-01` in `audit/registers/known-flaws.md`). Set the paid
   allowances before sales open on 2027-01-01.
2. **The Local wellbeing instruction** (taken, reversible). It was removed from Local Mode because
   it made the small on-device model refuse harmless messages. Whether Local needs one again waits
   for an on-device evaluation (runbook D21).
3. **Privacy policy wording for Read aloud, and its date.** Counsel reviews it
   (`MOBILE-READ-ALOUD-PRIVACY-COPY-01`).
4. **Follow-up suggestion chips.** They are written by the default Free model, an OpenAI model, so
   the answer text of a chat on an Anthropic model also reaches OpenAI. The privacy page does not say
   so.
5. **The image bound for the fast OpenAI model.** The Free budget costs its pictures by the
   provider's largest documented figure, because the model is not in the provider's table.
6. **Payment text one tap from phone Help.** The legal pages keep their payment sections and the
   status page has a Payments check and a Billing row
   (`MOBILE-HELP-LINKED-PAGES-PURCHASE-TEXT-01`).
7. **Two sentences in the phone build.** The delete-account confirmation says what happens to a
   plan bought on the web, and a Cloud run's detail sheet says "Metered against your free trial
   allowance" while the plan is called Free elsewhere (runbook D22).
8. **Scanner exceptions.** An allowlist entry for
   `apps/web/lib/server/chat-file-preparation/__tests__/text-stream.test.ts` in
   `scripts/semgrep-allowlist.json` (expires 2027-02-28), and two medium CodeQL alerts, 1017 and
   1018, left open as not defects.
9. **Saving a finished answer on the server when no client is connected.** Not built. The phone
   recovers an answer that finished while it was closed when it is opened again.
10. **Store answers.** Opting out of Vision Pro and Mac in App Store Connect (runbook 8.7);
    Apple's Parental Controls answer (runbook D13); export compliance with counsel (runbook D9). The minimum age is
    under "[Trust & Safety] Minimum-age policy" above.

**Exact action** Answer each item above.
**Where** The runbook `docs/runbooks/mobile-store-first-release.md` (section 4.1) and the register
rows named above.
**Needed input** One answer per item.
**How to verify completion** Each item has a recorded decision; an item that changes the phone build
is in the build that is submitted.
**What remains after founder action** Engineering changes the copy, the allowances or the build for
each call that is reversed or changed.
**Impact** Items 2 and 7 change the phone build, so a change to either needs a new build; item 10
is answered before the App Store submission (runbook sections 8.5, 8.6 and 8.7). The other items do not
change the phone build.
**Status** FOUNDER DECISION REQUIRED

## [Release] Wipe test billing at launch (2026-11-30)

**Why founder assistance is required**
Only the founder runs a production data change
(`docs/decisions/2026-11-28-recorded-founder-instructions.md`, R-01).
**Exact action** At launch, after a fresh backup branch, run `scripts/ops/wipe-test-billing.mjs`
against production (a dry run is its default; read its report before the real run). Migrations 0426 to 0453, the other half of
this entry, are applied: production is applied through 0486 (read 2026-12-26,
`scripts/config/production-migrations-applied.json`).
**Where** Neon, `scripts/ops/wipe-test-billing.mjs`.
**Needed input** The go-ahead at launch.
**How to verify completion** The script's report after the real run shows no test-mode billing
rows left.
**What remains after founder action** Nothing in code.
**Impact** RELEASE-BLOCKING
**Status** FOUNDER ACTION REQUIRED

## [Providers] Top up the OpenRouter account (2026-11-29)

**Why founder assistance is required**
Funding a provider account is a payment.
**Exact action** Add credit to the OpenRouter account that every managed OpenRouter route shares,
and turn on auto top-up or a balance alert. On 2026-11-29 a failover hop to it failed with 402
because the balance could not cover the request.
**Where** The OpenRouter dashboard.
**Needed input** One payment decision.
**How to verify completion** A managed turn on an OpenRouter route answers, and the alert for an
unfunded gateway account stays quiet.
**What remains after founder action** Nothing in code; an unfunded gateway account already raises
an alert.
**Impact** FEATURE-BLOCKING (failover and the models served only through OpenRouter)
**Status** FOUNDER ACTION REQUIRED

## [Legal] Review the public and legal text changed on 2026-11-30, and send counsel the open questions

**Why founder assistance is required**
Public claims and legal text are the founder's and counsel's to approve.
**Exact action** Review the pricing training row, the security page's customer-managed key
sentence, the enterprise and waitlist wording, the privacy, subprocessor and terms pages' naming of
OpenRouter hosts and the free default model, the MSA draft's storage and inference wording, the
support corpus's crisis and retry sections, and the current subprocessors page (the page
change of the 2026-11-30 integration is not yet in `docs/compliance/policy-versions.json`, which
`check:policy-versions` reports). Send counsel items 9 to 13 of `open-questions.md`.
**Where** The pages above, `docs/compliance/policy-versions.json`.
**Needed input** Approval or edits per page; counsel's answers.
**How to verify completion** `check:policy-versions` passes and each answer is recorded under
`docs/decisions/`.
**What remains after founder action** Engineering applies edits and records the versions.
**Impact** RELEASE-BLOCKING (public claims)
**Status** FOUNDER REVIEW REQUIRED

## [Compliance] Record which policy pages production served (2026-11-30)

**Why founder assistance is required**
Reading what production serves is a production check the founder makes.
**Exact action** On the production site, read the commit `/api/version` answers and the date each
policy page prints, `/subprocessors` and `/privacy` first, and add a `publications` record
(`checkedOn`, `served`, `main`, `note`) to `docs/compliance/policy-versions.json`, so the versions
replaced on 2026-11-30, the 2026-11-21 subprocessors text among them, say whether this site ever
published them.
**Where** The production site, `docs/compliance/policy-versions.json`.
**Needed input** One reading of the live pages.
**How to verify completion** `check:policy-versions` passes with the new record.
**What remains after founder action** Nothing.
**Impact** NON-BLOCKING
**Status** FOUNDER ACTION REQUIRED

## [QA] Turn off Safari's "Allow JavaScript from Apple Events" (2026-11-29)

**Why founder assistance is required**
It is a setting in the founder's own browser, turned on for the 2026-11-29 Safari testing.
**Exact action** Safari, Settings, Developer: clear "Allow JavaScript from Apple Events".
**Where** Safari on the founder's Mac.
**Needed input** None.
**How to verify completion** The checkbox is clear.
**What remains after founder action** Nothing.
**Impact** NON-BLOCKING
**Status** FOUNDER ACTION REQUIRED

## [Cloud computer agent] Phase 0 calls and the live template (2026-11-30)

**Why founder assistance is required**
Naming, plan access, autonomy defaults and deleting a live vendor resource are the founder's calls
(`docs/specs/cloud-computer-agent/README.md`).
**Exact action**

1. The E2B team template `agi-agent-home`, built for the spike, is live, and Cloud Code lists every
   ready team template as a runtime, so it is offered in Code on any server using that E2B key,
   production included if it shares the team (`WEB-CODE-RUNTIMES-LIST-ANY-TEAM-TEMPLATE-01`).
   Delete it in the E2B console, or keep it and let engineering ship the exclusion first.
2. Pick the name (provisional "Computer"; "Dot" is OpenAI's).
3. Which plans get it and how its usage shows (recommended: Max and Ultra first, an "Agent" usage
   line, Auto with an economical model for screen steps).
4. Confirm skipping trifecta escalation on screen steps, with injection defence moved to Phase 2
   auto-review.
5. Whether commands and file writes in the agent's own home run without asking from Phase 2.
6. Review or hide the two "cloud computer" rows the branch adds to the agent permissions page.
7. Ask E2B for the paused-storage price, the sandbox region and at-rest encryption of paused disks
   and snapshots.
8. SMS or iMessage: deferred to Phase 5 unless the founder wants it sooner.
   **Where** The E2B console, the spec above, branch `fin/dot-p0`.
   **Needed input** One answer per item.
   **How to verify completion** Each answer is recorded in the spec or under `docs/decisions/`.
   **What remains after founder action** Phase 0 items 1 to 6 under "Not built" in the spec.
   **Impact** FEATURE-BLOCKING (cloud computer agent); item 1 is NON-BLOCKING but exposes an internal
   template.
   **Status** FOUNDER DECISION REQUIRED

## [Mobile] Give Expo the push credentials for AGI Mobile (2026-12-08)

**Why founder assistance is required**
The credential is an Apple Developer key held in the company's Apple and Expo accounts.
**Exact action** In the Expo project `@agiautomationllc/agi-workforce`, add an APNs key for the iOS
bundle `com.agiworkforce.app` (Credentials, iOS, Push Notifications key; `eas credentials -p ios`
can create one with the Apple Developer account). While there, confirm the Android app has FCM V1
credentials. On 2026-12-08 Expo refused a push to a valid iOS token with `InvalidCredentials`
("Could not find APNs credentials for com.agiworkforce.app"). The existing key
`AL99QP67T6` is the Sign in with Apple key Clerk uses; on 2026-12-09 Apple refused it for push
(`InvalidProviderToken`), so a new key is needed, and `AL99QP67T6` must stay as it is.
**Where** expo.dev or `eas credentials`, signed in to the company accounts.
**Needed input** Access to the Apple Developer team and the Expo organization.
**How to verify completion** Announce a release from the staff console with an opted-in iPhone
registered; the push arrives, and the server log has no `[push] Expo refused messages` line.
**What remains after founder action** Nothing in code (MOBILE-PUSH-APNS-CREDENTIALS-01).
**Impact** FEATURE-BLOCKING (every remote push on iPhone: replies, approvals, tasks, announcements)
**Status** FOUNDER ACTION REQUIRED
