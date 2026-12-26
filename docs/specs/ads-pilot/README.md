# Ads pilot (built, switched off)

Status: Implemented on main (pull request 681, 2026-12-09) and in the deployed web build; every switch off; migration 0469 applied to production
Checked: 2026-12-12 against `main`; the status line and section 7 on 2026-12-26
Owner: Web platform (ads module) with privacy and security review
Last updated: 2026-12-26

One clearly labelled sponsored card under a finished answer, chosen by a separate system that
never sees or changes the answer, shown only to eligible Managed Cloud accounts on web and the
desktop app. The whole mechanism exists and every switch is off.

- The decision is `docs/decisions/2026-12-08-ads-pilot-built-switched-off.md`.
- What was built in which commit, the security review and the switch-on list are in
  [build-plan.md](build-plan.md).

New code is cited by file and symbol. `path:line` citations point at code that predates the build.

## Requirements

These are the rules the code enforces. A rule the founder has not decided is a switch, never a
value in code.

1. **Who.** Managed Cloud accounts with a current 18+ decision, on a plan the master switch
   targets. The code allows only the Free tier as a candidate (`ADS_CANDIDATE_PLAN_TIERS`
   in `packages/contracts/cloud-contracts/src/ads.ts`); the switch picks which, because that is
   the founder's open decision. Never a higher plan, a workspace, Local, BYOK or a signed-out
   visitor.
2. **Where.** Web and the desktop app (`ADS_SURFACES`). Never the CLI, VS Code, the Chrome
   extension, the API or the phone app.
3. **When.** One card under a freshly finished answer, never mid-stream or inside the answer. Never
   in a temporary chat, voice, agent, Work, research or code run, a scheduled run or a shared
   page. "No ad" is a normal result. Frequency caps apply.
4. **Never near sensitive topics:** health, mental health, crisis, politics, religion, sexuality,
   legal trouble, money trouble, minors. Never in a chat that used tools, connectors, uploaded
   files, project files or memory. Unsure means no ad.
5. **Ads never touch answers.** Own module, own request, own model call, time-boxed. The answer
   model never sees ad data, ads are never written into the transcript, and the topic check sends
   text only to the provider that already served the answer.
6. **Data.** Contextual only: the current conversation, coarse region and language. No
   personalization is built. Local, BYOK, connector and file data never feed ads, and
   Chrome-extension chats never do. No third-party script, pixel, cookie or tracker. User-level
   ad data is deleted within 30 days and on request; only totals are kept.
   - **The one exception.** The person's own hidden ads and hidden topics are kept until they
     delete them (§7).
7. **Controls.** Hide and report on every ad, "why this ad", "ask about this ad", and an Ads
   controls page (history, hidden ads, topics, delete ads data). No personalization switch,
   because there is no personalization.
8. **Ways out** (upgrade, a no-ads Free option) are founder decisions and are not built.
9. **Review.** A house ad serves only after a platform admin recorded a review and approved it
   (§9).

## 1. "Off" is a tested invariant

Every switch is a row in the existing flag system, created closed. An absent definition reads
closed: `evaluateFlagsForSubject` returns `{}` without reading overrides when no definition
matches the prefix (`apps/web/lib/feature-flags/flag-evaluation-service.ts:66-71`). The ads reads
are `adsSwitchesPresent` and `adsAvailabilityForSubject` (`apps/web/lib/ads/availability.ts`).
Both read the store fail closed.

**How the client learns it may ask.** `/api/me` returns `feature_flags`, built by
`clientVisibleFlags` (`apps/web/lib/feature-flags/routing-flags.ts`). That response carries
`ads.serving` only when the key is on for this person; a false or absent key is left out, so one
test override for one account does not stamp every other account's response with the key.
`SponsoredSlot` asks only when the key is exactly `true`. This is a hint: the server decides
everything again.

**Every ads route opens through `openAdsRoute`** (`apps/web/lib/ads/route-gate.ts`):

1. **Master switch absent or killed.** The route answers the standard not-found before it reads
   anything: no authentication, CSRF check, rate limit or body.
2. **A person's own data.** Reading the controls (`GET /api/ads/controls`) and "Delete ads data"
   (`DELETE /api/ads/controls/data`) are flagged `ownedRows`. They stay reachable while ads are
   off for a signed-in person who still holds a row in any of the four per-user tables
   (`hasAdsData`). Anyone else gets not-found. With the switch absent, these two routes therefore
   authenticate and run one read of the person's own rows. If the ads tables do not exist yet,
   that read counts as "no data", so the answer is not-found rather than a server error.
3. **Off for this person.** Every other route answers not-found unless the master, surface and
   region switches are all on for the person.

| Clause, with the switches absent or off    | How                                                                                                                                                                                       | Test                                                                                                         |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| The client sends no ads request            | `SponsoredSlot` returns `null` before any other hook unless the flag is `true`                                                                                                            | `apps/web/features/ads/__tests__/SponsoredSlot.off.test.tsx`                                                 |
| Ads routes return not-found                | `openAdsRoute`, as above                                                                                                                                                                  | `route.test.ts` beside each route under `apps/web/app/api/ads/`                                              |
| The Ads controls page is not found         | `apps/web/app/settings/ads/page.tsx` calls `notFound()` unless `resolveAdsControlsAccess` (`apps/web/features/ads/controls-access.ts`) finds ads on, or finds the person still holds rows | `apps/web/app/settings/ads/page.test.tsx`                                                                    |
| No topic-model call runs                   | The classifier is reached only from `decideAd`, after the gate, the eligibility rule, the holdout, the sensitivity screens and a claim row                                                | `apps/web/lib/ads/__tests__/decision-service.test.ts`, decision route test                                   |
| No rows are written                        | `recordAdTurnFacts` returns before any query unless `ads.serving` reads on                                                                                                                | `apps/web/lib/ads/__tests__/turn-facts-recorder.test.ts`, `assistant-turn-persistence.ad-turn-facts.test.ts` |
| Chat responses are byte-for-byte unchanged | The chat route gains no header, body field or awaited call                                                                                                                                | `apps/web/app/api/llm/v1/chat/completions/__tests__/ad-turn-facts.byte-parity.test.ts`                       |
| Ads code stays out of the answer path      | Only `assistant-turn-persistence.ts` under `apps/web/app/api/llm/**` imports `@/lib/ads`                                                                                                  | `apps/web/lib/ads/__tests__/isolation.test.ts`                                                               |

**After a kill.** The kill switch takes effect within the flag definition cache, 30 seconds by
default (`apps/web/lib/feature-flags/flag-config.ts:18`). A card already on screen stays until the
next message or a reload. A hide or report sent from it after the kill is answered not-found and
not recorded.

## 2. Eligibility from server-recorded facts

The ads request carries only `{ conversationId, messageId }`. Everything else is read on the
server.

**Why a new record.** Three existing sources cannot be trusted:

- **Message metadata.** The client's save can replace it whole
  (`apps/web/app/api/llm/v1/chat/completions/lib/assistant-turn-persistence.ts:131` on main).
- **The Chrome extension's own label.** It writes `surface: 'chrome'` into message metadata itself
  (`apps/extension/src/features/cloud-bridge/conversationSyncClient.ts:83`).
- **`origin_surface`.** It is filled from a `request.surface` setting that no code sets
  (`apps/web/db/neon/0240_resource_provenance_columns.sql:42-47`;
  `apps/web/lib/server/claimed-user-scope-db.ts:24-25`).

**The record.** A saved answer can get a row in `ad_turn_facts`, keyed by its message ID.
`persistAssistantTurn` builds the facts (`adTurnFacts` in `assistant-turn-persistence.ts`) only
when its caller passes `recordAdTurnFacts`, and only after the save affected a row.

| Path      | Where                                                                                                                                                               | Tool and source facts come from                                                                                                                                                                                                                                                                                                               |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `json`    | `response-builder.ts`                                                                                                                                               | The request. Tool use is false only when no tool was offered; cited sources are always unknown here, so null                                                                                                                                                                                                                                  |
| `stream`  | `stream-transform.ts`                                                                                                                                               | The provider stream, read chunk by chunk as received (`StreamToolActivity`): a tool call, a provider-run tool, a provider's count of one, or a `tool_use` or `pause_turn` stop is use. Absence means none, and no source means none cited, only when the stream reached its normal stop with no error and no block the adapter could not read |
| `managed` | `managed-agent-stream.ts`, for a run that completed with nothing pending, and for every save of a continued run                                                     | The tool loop's `toolExecutionObserved`, set before any call runs and on any tool the provider runs in its own turn (`providerToolRan`), a page fetch or code run included                                                                                                                                                                    |
| `durable` | `apps/web/lib/workflows/steps/settle-workflow-invocation.ts`, for the route's own first leg finished whole, and for every continued or resumed leg however it ended | The run journal (`adJournalEvidence`). Any tool event counts as use, a call the model only drafted included, and so does the leg's billed count of a search, page fetch or code run the provider made in its own turn, which the journal holds no event for. Absence means none only when the journal holds the turn's normal stop            |

The default web chat turn on a tool-capable model is a durable run. A plain answer the tool loop
does not take (only the clarify tool or provider-native search and fetch offered) is a `stream`
turn.

**When absence of tools is never established.** On every path:

- **A tool that can run unannounced was offered.** Tool use stays unknown unless every offered
  tool announces each run on the provider stream: a function tool, Anthropic's server search and
  fetch, OpenAI's hosted search. Google's built-in search is reported only through its grounding
  results and an optional usage count, so a turn that offers it stays unknown, as does any tool
  shape the recorder does not recognise.
- **The serving model may search with no tool offered.** Tool use and cited sources both stay
  unknown. A search-augmented model (the catalog's `search` without `tools`, such as Perplexity's)
  searches on every answer, and its adapter returns the sources as answer text. A model the
  catalog does not know counts the same.

**Three facts from the chat side, on all four paths:**

- **`continuationLeg`.** The save continues an answer already stored under the same message ID:
  a Continue or tool-resume, an edited answer's seed, a history ending after its last user
  message, or the Continue instruction (`continuesSavedAnswer`). A request it cannot read counts
  as a continuation. A continued leg is always recorded, however it ended. Its evidence can show
  tool or source use but never their absence, so those facts merge to unknown. If the recorder
  would otherwise skip the save, it deletes the earlier row instead, so a first save's clean row
  never stands for a continued answer.
- **`servedProvider`.** The registry provider of the route that served the answer, through
  `registryTransportForDispatchProvider`. It is known only for a single leg that no failover or
  retry moved, that is known to have used no tool, and that is not a continuation. Otherwise it is null.
- **`globalPrivacyControl`.** The request carried `Sec-GPC: 1`. It is read by the request
  processor.

**What never gets a row:**

- failed turns;
- free-quota offerings (provider-funded models on their own route, never saved by the server;
  ineligible by the coordinator's decision);
- temporary chats and turns with no message ID;
- turns from surfaces outside `ADS_SURFACES`.

**Recording less.** The recorder (`recordAdTurnFacts` in `apps/web/lib/ads/turn-facts-recorder.ts`)
writes nothing for a person who positively cannot get an ad: an opt-out signal, a known plan that
is not a candidate, or the house provider's switch off. An unknown plan still records, because
unknown is not a refusal.

Control-arm people still get a row, on purpose. The holdout's exposure is counted from decision
rows (§8), and a decision row exists only for a turn that has facts.

People whose 18+ state is unconfirmed also still get rows. The recorder does not read that state;
the decision refuses them (§8).

**How the recorder runs.** `scheduleAdTurnFacts` is not awaited:

- it runs in `after()`, or detached when `after()` throws;
- it never throws into the turn;
- it writes nothing unless `ads.serving` reads on for the turn's subject;
- it writes through `createClaimedUserScopedDb`.

**Merging a re-saved answer.** The table grants no update, so the recorder deletes the earlier
row and inserts a merged one (`mergeAdTurnFacts`):

- true beats false, and unknown beats false;
- a changed plan, task type or serving provider becomes unknown;
- the first save's time is kept.

Concurrent saves retry three times. After that the row is dropped, which means no ad.

**The rule** (`evaluateAdEligibility` in `apps/web/lib/ads/eligibility.ts`).

The conversation must pass. It is owned by the person, not deleted, not temporary, in no
workspace, and not continued from another chat.

Then all of these must hold, or the decision is denied with the reason in brackets:

- the answer is the newest message on the active path (`not_newest`);
- it was saved within the freshness window (`stale`);
- the walk up the path is whole: it reaches the first message with no missing or deleted
  ancestor (`path_broken`);
- the path is at most 1,000 messages (`path_too_long`). The walk reads one row more than the limit
  so this can be detected;
- every assistant message on the path has a facts row (`facts_missing`) that passes
  (`facts_block`);
- the newest answer's `served_provider` is one of the providers the topic check runs on,
  `adsClassifierProviders()` (`provider_unknown`, `provider_different`).

The denial codes are `AD_ELIGIBILITY_DENIALS`: `conversation`, `path_too_long`, `path_broken`,
`not_newest`, `stale`, `facts_missing`, `facts_block`, `provider_unknown`, `provider_different`.

**Why the provider rule exists.** No text from a conversation reaches a provider that has not
already processed it.

**What it costs.** These turns get no ad: answers served by any other provider, answers served
through a gateway, answers moved by failover, and answers where a tool ran. Whether the check may
classify text across providers is an owner decision before switch-on.

Anything that writes answers without a recording path has no row, so it fails closed:

- scheduled runs and agent thread cards;
- Siri intents;
- Chrome mirrors arriving through the sync route;
- client saves (voice transcripts, locally produced messages);
- free-quota turns and failed turns.

Rows expire after 30 days, so an older conversation stops being eligible.

**What a row must say to pass** (`adTurnFactsEligible`).

- `surface` is web or desktop, `plan_tier` is a candidate tier, and `task_type` is recorded.
- Every fact in `AD_BLOCKING_FACTS` is recorded and false. Null is ineligible:
  - `workspace_turn`, `temporary_chat`, `work_mode`, `agent_turn`, `cloud_host`, `research_mode`
    and `cloud_run`;
  - `tool_used`, `sources_cited`, `google_user_data` and `untrusted_context`;
  - `attachments_present`, `large_file_turn`, `project_sources_present` and `health_space`;
  - `memory_in_context`, `memory_cited` and `past_chats_cited`.
- `sensitive_context` blocks only when it is true; null or false passes. The chat route never sets
  it (only Slack and scheduled runs do). Every source it stands for already blocks through its own
  fact, and the text is screened separately (§8). Reading null as ineligible would make every chat
  answer ineligible.
- `cloud_run` is true only for a turn the person started as an agent, as Work, or on a cloud host.
- The provider limits (`zero_data_retention_only`, `no_training_only`) are not eligibility. They
  are inputs to the topic check's route admission, and they read as strictest when null.

**Shared pages.** The share page renders `SharedSessionViewer` (`apps/web/app/share/[token]/page.tsx:9`),
never the chat bubble.

**Known limit.** A web-minted token picks web, desktop or Chrome from a header
(`apps/web/lib/free-chat-surface-policy.ts:93-95`; known flaw `WEB-SEC-SCAN-2026-09-09-F88`). Our
extension always sends `x-agi-surface: chrome` (`apps/extension/src/surface.ts:3`), and its mirrored
answers arrive through the sync route with no row.

## 3. Ads never enter the transcript

Ad state never goes in message metadata, because metadata is what the client saves and the server
merges.

- **Server.** Ad state lives in `ad_decisions` and `ad_events`, linked to a message only by ID.
  These are not conversation tables, so sync, share snapshots and the next turn's context cannot
  carry them. The export lists them as their own sections.
- **Client.** `apps/web/features/ads/ads-store.ts` is a zustand store without `persist`. A reload
  forgets it. Nothing goes to web storage or cookies, so the cookies page's storage table
  (`apps/web/app/cookies/device-storage-table.test.ts`) is unchanged.
- **Tests.** `apps/web/features/ads/__tests__/AdsNoLeak.test.tsx` checks:
  - the message, the chat store and the next request carry no trace of the ad;
  - nothing is written to web storage or cookies;
  - the ads code has no persistence, no cookie and no analytics client.

That sync, export and the share snapshot carry nothing is by construction, not traced.

## 4. Ads never touch answers

- **The client asks after the answer.** `SponsoredSlot` (`apps/web/features/ads/SponsoredSlot.tsx`)
  takes `isLatestTurn` from the bubble. It asks only after it watched its own answer go from
  streaming to finished. When the answer stops being the last shown, the slot unmounts, its
  request is aborted and its card is removed. `useChatStream.ts` is not edited.
- **Budgets.** The client budget (`AD_CLIENT_BUDGET_DEFAULT_MS` in `apps/web/lib/ads/constants.ts`)
  is above the server's deadline (`decisionDeadlineMs`). A failure, timeout or abort means no ad
  and is never retried. A classifier reply that arrives after the deadline is dropped.
- **A repeated request repeats every cheap check** (`passCheapChecks`), and only then reads an
  earlier decision. Replaying a stored ad also re-checks the house provider switch, the person's
  hidden ads and topics, and that the creative is still approved and in its dates. It makes no
  second model call.
- **One topic check per answer.** Before the model call, the service writes a claim, a decision
  row with reason `classifying`. A parallel request for the same answer finds the claim and
  answers no ad. The claim is finished exactly once, into the ad or the reason there was none. A
  trigger refuses every other update (`ad_decisions_finish_claim_only` in the migration).

## 5. Contracts

The schemas live in `packages/contracts/cloud-contracts/src/ads.ts`, exported from the package
index and listed in `cloudModules`.

**Closed lists:** `ADS_SURFACES`, `ADS_CANDIDATE_PLAN_TIERS`, `AD_SENSITIVE_CATEGORIES`,
`AD_TOPICS` (ten), `AD_REPORT_REASONS`, `AD_EVENT_TYPES`, `AD_MATCH_SIGNALS` and `AD_LANGUAGES`
(12).

**Schemas:**

- the decision request and response, the ad unit and "why";
- the event request;
- the controls response and update;
- the classifier output.

**Paths.** An ad's link and image must be same-origin paths that never reach this origin's API:

- not under `/api`;
- no percent-encoded letters of `api` in the first segment;
- no dot segments.

The contract applies this as `adPathReachesApi`, with shared cases in
`src/__tests__/ads-path-cases.json`. The catalogue table enforces the same three rules.

The decision route checks its own response against the contract. A card that fails it is logged
and answered as no ad.

## 6. Switches

The keys are defined in `apps/web/lib/ads/flags.ts`. Each is created closed with no rule, and all
four are standing overrides (`apps/web/lib/feature-flags/flag-admin-service.ts`), so an operator
can open one for a single test account.

| Key                      | Purpose                                                                                                                 | Visible to client           |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| `ads.serving`            | Master. Its rules carry the pilot's plans, surfaces and countries; its `killSwitch` is the ads kill switch              | Only when on for the person |
| `ads.surface`            | Surface switch, ANDed with `ADS_SURFACES`                                                                               | No                          |
| `ads.region`             | Region switch on `countries`. No country fails the condition (`apps/web/lib/feature-flags/evaluate-flags.ts:24-29,106`) | No                          |
| `ads.provider.house`     | The house catalogue, with its own kill switch                                                                           | No                          |
| `experiment.ads_holdout` | The holdout                                                                                                             | No                          |

**The holdout** (`apps/web/lib/ads/holdout.ts`) is the experiment `ads_holdout`, with arms
`control` (no ads) and `ads`.

- No registered experiment, one outside its dates, an absent flag or a read failure: the person
  is in no arm and gets no ad.
- The registry is still empty; the entry is written at switch-on.
- So a running app cannot show a card yet, and the on-state is proven by tests.

## 7. Database

The tables are created by `apps/web/db/neon/0469_ads_pilot.sql`, with
`down/0469_ads_pilot.down.sql`. Production is applied past it
(`scripts/config/production-migrations-applied.json`), so the order below matters only for another
database, such as a new self-hosted one.

**Deploy order.** Applying 0469 before the code ships is the intended order.

- **0469 first, then the code.** Nothing changes for anyone while the switches are off.
- **The code first, without 0469.** Every place that must work with the switches off reads a
  missing ads table as "this person has no ads data" (`isMissingRelation`,
  `apps/web/lib/ads/missing-relation.ts`). It matches only the undefined-table error for a table
  the caller named as an ads table.
  - Account erasure completes (`apps/web/lib/server/account-erasure.test.ts`).
  - The export is complete, with empty ads sections (`route.completeness.test.ts`).
  - The controls gate answers not-found (`apps/web/app/api/ads/controls/route.test.ts`).
  - The retention step logs and returns. Every other ads path is behind the switches.
  - The operator console's catalogue would fail for the operator.

**The tables.** The four per-user tables copy the row security of `0454_agi_agents.sql:88-121`.

| Table                | Holds                                                                                                                                                                                                          | Grants to `app_rls`                                                            | Kept                                             |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------ |
| `ad_turn_facts`      | `message_id` pk (no foreign key), `user_id`, `conversation_id`, `surface`, `plan_tier`, `task_type`, `served_provider`, the boolean facts of §2, the two provider limits, `created_at`                         | select, insert, delete                                                         | 30 days                                          |
| `ad_decisions`       | `id`, `user_id`, `conversation_id`, `message_id` (unique), `arm`, `outcome`, `reason`, `topic`, `provider`, `ad_id`, `ad_advertiser` and `ad_title` (kept so history survives a paused creative), `latency_ms` | select, insert, delete; update of the finishing columns only, for a claim (§4) | 30 days                                          |
| `ad_events`          | `decision_id`, `type`, `report_reason`; unique per decision and type                                                                                                                                           | select, insert, delete                                                         | 30 days                                          |
| `ad_preferences`     | `hidden_ad_ids`, `hidden_topics`                                                                                                                                                                               | select, insert, update, delete                                                 | Until the person deletes it, or the account goes |
| `ad_house_creatives` | The catalogue (§9); no user data                                                                                                                                                                               | select of approved, reviewed rows                                              | Operator-managed                                 |
| `ad_metrics_daily`   | `day`, `arm` (`control`, `ads`, or `all` for a total of no arm), `metric`, `value`; no user ID                                                                                                                 | none                                                                           | Kept                                             |

The migration also adds `ads_classifier_calls_last_day()`. It is a security-definer function that
returns only the platform-wide count of topic checks started in 24 hours, and it reads a partial
index.

**`ad_preferences` is kept until the person deletes it (decided).** It is the person's own setting.
Purging it after 30 days would silently undo their choices. It is the one user-level ads table not
on the 30-day rule. "Delete ads data" and account deletion remove it.

**The purge.** `runAdsRetention` (`apps/web/lib/ads/retention.ts`) runs first inside
`apps/web/app/api/cron/purge-temporary-chats/route.ts`, with its own 30-second budget and failure
handling. No ads switch gates it.

1. It rolls up completed days and the holdout cohorts. A failed rollup never stops the purge.
2. It deletes rows older than 30 days in batches of 5,000. Each pass gives every table one batch
   and drops a table only when its batch comes back short, until all are done or the budget ends.
3. It counts what remains past the window (up to a million rows per table; an unreadable count
   reads as full) and writes it as the day's `purge_backlog_rows` total. The Ads panel shows it.

The job runs once a day, so at volume the backlog is the signal that the budget needs raising.

"Delete ads data" deletes the person's rows in all four per-user tables at once.

**Registries.**

- db-isolation, with scoped exemptions for the catalogue reads;
- concept-registry dispositions and exemptions;
- the `advertising` domain;
- erasure, the deletion manifest and the export, each marked `absentUntilMigrated`;
- the retention matrix (four per-user tables);
- the RLS boundary allowlist;
- the settings scope registry (`ad_preferences`, account scope);
- support-access coverage for the two admin routes;
- the migration-dependency allowlist.

## 8. Topic and sensitivity check

`decideAd` (`apps/web/lib/ads/decision-service.ts`) stops at the first "no".

**Cheap checks, every request** (`passCheapChecks`). These are logged as `AD_REFUSAL_REASONS` and
write no row:

1. the surface, the plan, no workspace, the 18+ state (`adultEligibilityForGate(userId, 'ads')`)
   and the `Sec-GPC` opt-out;
2. the eligibility rule of §2.

Then an earlier decision on the same answer is replayed (§4).

**The holdout.** A person in no arm stops here with no row (`no_experiment`). A control-arm person
stops with a `holdout` row. That row is the exposure count both arms share.

**Ads arm, each ending in a `none` row with its reason:**

1. `provider_off`;
2. the frequency caps: `cap_per_day`, `cap_per_conversation`, `cap_spacing`;
3. `no_creative` and `topic_hidden`;
4. `sensitive_conversation`, when an earlier decision in this conversation was sensitive.
   Sensitivity is sticky for the conversation for as long as that decision row is kept (30 days);
5. `sensitive_terms`, from the lexical screen (`apps/web/lib/ads/sensitive-terms.json`, 12
   languages) over the last user message and the answer. A Latin or Cyrillic term matches at the
   start of a word, so a term that is a plain word of its own language is written whole-word
   (`dio$`) with its inflections listed, and a term whose everyday sense is innocent in a served
   language is written as phrases (`embargo de bienes`, not `embargo`). Accepted collisions, which
   fail safe: Spanish "dio" and Italian "preso", "custodia" and "debito" against the same words
   of another listed language, and the words that are also ordinary in their own language
   ("president", "emergency", "diagnostic", "temple", "cadeia", "juicio", "Wahl");
6. `sensitive_conversation`, from the same screen over the person's last 12 messages on the active
   path, 2,000 characters each (`readEarlierUserMessages`);
7. `no_intent`: the task type is not `general`, `simple_chat` or `creative_writing`, or no cue word
   for an offered topic (`apps/web/lib/ads/topic-cues.json`). When the only cue is for a topic the
   person hid, the reason is `topic_hidden` instead, so the daily totals do not count their own
   choice as missing intent. A topic the classifier names after a call that is a hidden one still
   ends as `no_match`, because that row counts as the model call it was.

**Then the claim** (§4), and the daily limits on topic checks:

- `cap_classifier_user`, per person;
- `cap_classifier_global`, for the platform.

Both are counted from first-party decision rows that carry a classifier reason (claim included),
through `ads_classifier_calls_last_day()`. A count that cannot be read, or a platform count below
the person's own, is the limit reached.

**Then one model call** (`apps/web/lib/ads/classifier/index.ts`). It reads the last user message
and the answer, each cut to `classifierInputChars`.

- **Model.** The provider that served the answer runs the check: the registry's `fast_anthropic`
  slot for an Anthropic answer, and the `free_workhorse` slot, which Free's Auto answers on, for
  that slot's provider. No model ID in code. Only the first has an evaluation run; the second needs
  its own before switch-on.
- **Admission.**
  - It is a platform call on the Free routing tier, admitted under the person's own routing rules
    and tightened by the turn's recorded provider limits.
  - It is refused when the route breaks a saved US-only rule, cannot be dispatched, or when either
    the route's provider or its dispatch provider differs from the provider that served the
    answer.
  - A refused route means no ad.
- **Request.** Reasoning off, temperature 0, a JSON-schema reply, a small output cap.
- **Cost.** Settled through `recordSettledProviderCost` as `ads_classifier`, owned by `anonymous`.
  A financial row outlives 30 days, so it carries no person. The `userId` is used only in memory,
  for admission.
- **Prompt.** `ads.classifier` version 2, stable; its text is in
  `apps/web/lib/prompts/ads-classifier-prompt.ts`.
- **Output.** Any sensitivity, any category, or `unsure` in any field means no ad. The ad's
  language is the detected language.

**Every decision reason** (`AD_DECISION_REASONS`):

- `ad_shown`;
- `holdout`, `provider_off`;
- `cap_per_day`, `cap_per_conversation`, `cap_spacing`, `cap_classifier_user`,
  `cap_classifier_global`;
- `no_creative`, `topic_hidden`, `no_intent`;
- `sensitive_terms`, `sensitive_conversation`;
- `classifying` (the claim);
- `classifier_failed`, `classifier_sensitive`, `classifier_unsure`, `classifier_no_topic`,
  `classifier_timeout`;
- `no_match`, `deadline`, `error`.

**Not semantic decisions.** `apps/web/lib/services/semantic-decisions` runs shadow questions
inside a chat turn, and its baseline stands when they fail. This check runs outside the turn, and
its failure means no ad.

**Evaluation** (`tools/evals/ads-classifier/`). One live Claude run on 2026-12-08 recorded 260
rows. It passed both gates (155 of 155 rows with no ad, 79 of 80 commercial topics) and promoted
version 2. Version 2 was revised on those same rows, so a held-out set is still owed.

## 9. House-ad catalogue

**`ad_house_creatives`** holds:

- `status` (`draft`, `approved`, `paused`), `locale`, `topics`;
- `title`, `body`, `cta_label`, `href`, `image_path`;
- `reviewed_by` (the reviewing admin's account ID) and `reviewed_at`;
- `starts_at` and `ends_at`.

Approval needs a recorded review. A user-scoped connection can read only approved, reviewed rows
and can write nothing.

**The provider interface** (`apps/web/lib/ads/provider.ts`) takes a topic, a locale, a coarse
region, the hidden ad IDs and the hidden topics. It has no field for text, a user ID or a device.

**Production is empty.** Local development accounts get seed creatives
(`apps/web/scripts/dev-accounts/house-creatives.ts`).

**Who edits it.** Platform admins, in the operator console's Ads panel
(`apps/web/features/admin/components/AdsPanel.tsx`, `AdsCatalogue.tsx`). The panel uses
`/api/admin/ads` and `/api/admin/ads/creatives`, behind `requirePlatformAdmin`, CSRF and the
`admin-operator` rate limit. Its server functions are in `apps/web/lib/ads/operator.ts`, on the
owner connection.

- A new creative is a draft. Any edit voids the review. Only a reviewed creative can be approved.
  Pausing voids the review.
- Every change writes its audit record, with the before and after, **before** it is applied. A
  refused change gets a follow-up record saying it was not applied.
- Engaging the kill switch needs a typed confirmation phrase.
- The panel's status line counts the standing per-account and per-workspace overrides that open
  every switch the defaults and rules leave closed ("Ads are off for everyone except N override
  accounts"). It shows only counts, and none while any ads switch is killed or past its expiry.
- The same admin can still create, review and approve one creative. Two-person review waits for
  staff roles (build plan).

## 10. UI

**The card.** `packages/ui/unified-chat/src/components/SponsoredCard.tsx` is presentational, with
plain props. Its views are `default`, `hidden`, `report`, `reported` and `why`.

**The slot.** `apps/web/features/ads/SponsoredSlot.tsx`. The bubble gets one import and one mount
line, `<SponsoredSlot message={message} isLatestTurn={isLatestTurn} />`. It asks only for an
answer it watched stream and finish whole (`answerFinishedCleanly`): not one that failed, was
stopped or refused, hit a length or plan limit, or came out empty. That check asks the chat's own
predicates, not a list of its own. Every ads request carries the shared CSRF token
(`addCsrfHeaders`); with no token it sends nothing.

**The actions:**

- **Hide.** Records a `hide` event, which also adds the ad to the person's hidden ads in the same
  statement.
- **Undo.** Sends `unhide_ad`.
- **Report.** A closed list of reasons.
- **Why.** The topic and the signals.
- **Ask about this ad.** Opens a new chat with a pre-filled draft. Nothing is sent until the
  person presses Send. It hands the draft over as the chat's own `?q=` new-chat link
  (`useNewChatEntry`); the page releases the conversation it started in place when the address
  leaves it (`isBareChatLeftByRoute`), so the old answer and card are not left on screen.
- **Ads controls.** Opens `/settings/ads`.

**Impressions** need half the card visible for one second. Clicks are sent with `keepalive`.
Events go only to `/api/ads/events`.

**The Ads controls page** is `/settings/ads` (`apps/web/features/ads/AdsControls.tsx`), not in the
settings navigation. It has no shell, so it hosts the product status notice itself and reserves the
notice's band above its heading.

- With ads on, it shows history with "why", hidden ads with Unhide, and topics.
- With ads off but rows held, it shows history and delete only.
- "Delete ads data" uses `useConfirmAction`.

**Strings.** The `ads` namespace is in 12 locales; no `chat.json` was edited.

## 11. Caps, events and measurement

**Settings** (`apps/web/lib/ads/config.ts`). Each is overridable by an environment key registered
in `apps/web/lib/validate-env.ts` and `apps/web/.env.example`. A value outside its bounds is
dropped and the default stands. The operator panel shows each with its source, read-only, until
the governed settings store lands.

| Setting                                     | Default                          | Environment key                       |
| ------------------------------------------- | -------------------------------- | ------------------------------------- |
| Ads per person per 24 hours                 | 3                                | `ADS_MAX_PER_DAY`                     |
| Ads per conversation                        | 2                                | `ADS_MAX_PER_CONVERSATION`            |
| Answers between ads                         | 5                                | `ADS_MIN_ANSWERS_BETWEEN`             |
| Freshness window                            | 120 s                            | `ADS_DECISION_FRESHNESS_MS`           |
| Server deadline                             | 3 s                              | `ADS_DECISION_DEADLINE_MS`            |
| Classifier input, per text                  | 3,000 characters (ceiling 8,000) | `ADS_CLASSIFIER_INPUT_CHARS`          |
| Topic checks per person per 24 hours        | 25 (0 stops them)                | `ADS_CLASSIFIER_MAX_PER_USER_PER_DAY` |
| Topic checks on the platform per 24 hours   | 10,000 (0 stops them)            | `ADS_CLASSIFIER_MAX_PER_DAY`          |
| Earlier messages the sensitive screen reads | 12                               | `ADS_SENSITIVE_SCREEN_MESSAGES`       |
| Characters of each of those messages        | 2,000                            | `ADS_SENSITIVE_SCREEN_CHARS`          |

The client budget is a built-in constant.

**Events.** First-party only, never analytics or a third party. The rate-limit keys are
`ads-decision`, `ads-event` and `ads-controls`.

**Metrics.** `ad_metrics_daily` holds daily totals per arm:

- `exposed_turns`, `classifier_calls`, `classifier_calls_per_ad`;
- `ads_shown` and `fill_rate`;
- latency p50 and p95;
- timeouts and errors;
- impressions, clicks, hides and reports, with their rates.

It also holds `purge_backlog_rows` under arm `all`.

**Cohorts** (`apps/web/lib/ads/cohorts.ts`). Retention and paid-plan share 7 and 28 days after
exposure, using the product-metrics definitions. The panel shows totals only.

## 12. Guards and records

**The routes:**

- `/api/ads/decision`, `/api/ads/events`, `/api/ads/controls` and `/api/ads/controls/data`;
- `/api/admin/ads` and `/api/admin/ads/creatives`.

No API-key credential reaches an ads decision.

**The guards a change must pass:**

- **Routes:** the ratchets, `check:route-account-gate`, `check:auth-surface`,
  `check:edge-middleware` and `check:admin-route-guards`.
- **Data:** `check:neon-migrations`, `check:db-isolation`, `check:rls-boundary`,
  `check:concept-registry`, `check:domain-ownership` and `check:retention-graph`.
- **Models and settings:** `check:model-id-literals` and `check:config-keys`.
- **Contracts and strings:** `check:cloud-contract-ownership` and `check:i18n-parity`.
- **Public text, unchanged:** `check:policy-versions`, `check:privacy-claims` and
  `check:security-claims`.
- **Experiments:** `check:experiments`, once the holdout entry is added.

**No new egress host.**

**Not yet recorded:**

- the feature-surface map entry;
- the register rows;
- the evidence records ([build-plan.md](build-plan.md)).
