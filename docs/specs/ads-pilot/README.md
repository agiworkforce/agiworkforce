# Ads pilot (built, switched off)

Status: Built on the unpushed branch `feat/sponsored-cards-off`; every switch off; migration 0469 not applied anywhere but local
Owner: Web platform (ads module) with privacy and security review
Last updated: 2026-12-08

One clearly labelled sponsored card under a finished answer, chosen by a separate system that
never sees or changes the answer, shown only to eligible Managed Cloud accounts on web and the
desktop app. The whole mechanism exists and every switch is off. The decision is
`docs/decisions/2026-12-08-ads-pilot-built-switched-off.md`; what was built in which commit, and
what stays to do before switching on, is in [build-plan.md](build-plan.md).

This page describes the code at the branch head. New code is cited by file and symbol, because two
people are still editing it; `path:line` citations point at code that predates the build.

## Requirements

These are the rules the code enforces. A rule the founder has not decided is a switch, never a
value in code.

1. **Who.** Managed Cloud accounts with a current 18+ decision, on a plan the master switch
   targets. The code allows only the Free and Basic tiers as candidates (`ADS_CANDIDATE_PLAN_TIERS`
   in `packages/contracts/cloud-contracts/src/ads.ts`); the switch picks which, because that is
   the founder's open decision. Never a higher plan, a workspace, Local, BYOK or a signed-out
   visitor.
2. **Where.** Web and the desktop app (`ADS_SURFACES`). Never the CLI, VS Code, the Chrome
   extension, the API or the phone app.
3. **When.** One card under a freshly finished answer, never mid-stream or inside the answer. Never
   in a temporary chat, voice, agent, Work, research or code run, a scheduled run or a shared
   page. "No ad" is a normal result. Frequency caps apply.
4. **Never near sensitive topics:** health, mental health, crisis, politics, religion, sexuality,
   legal trouble, money trouble, minors; and never in a chat that used tools, connectors, uploaded
   files, project files or memory. Unsure means no ad.
5. **Ads never touch answers.** Own module, own request, own model call, time-boxed. The answer
   model never sees ad data and ads are never written into the transcript.
6. **Data.** Contextual only: the current turn, coarse region and language. No personalization is
   built. Local, BYOK, connector and file data never feed ads, and Chrome-extension chats never
   do. No third-party script, pixel, cookie or tracker. User-level ad data is deleted within 30
   days and on request; only totals are kept.
7. **Controls.** Hide and report on every ad, "why this ad", "ask about this ad", and an Ads
   controls page (history, hidden ads, topics, delete ads data). No personalization switch,
   because there is no personalization.
8. **Ways out** (upgrade, a no-ads Free option) are founder decisions and are not built.
9. **Review.** A house ad serves only after an operator recorded a review and approved it (§9).

## 1. "Off" is a tested invariant

Every switch is a row in the existing flag system, created closed. An absent definition reads
closed: `evaluateFlagsForSubject` returns `{}` without reading overrides when no definition
matches the prefix (`apps/web/lib/feature-flags/flag-evaluation-service.ts:66-71`). The ads reads
are in `apps/web/lib/ads/availability.ts` (`adsSwitchesPresent`, `adsAvailabilityForSubject`).
Both read the store fail closed, and both read an unreadable store as off.

**How the client learns it may ask.** `/api/me` returns `feature_flags`, built by
`clientVisibleFlags` (`apps/web/app/api/me/route.ts:252,275-281`). The web auth store keeps it,
and its `FeatureFlags` type now names `'ads.serving'` (`apps/web/shared/stores/web-auth-store.ts`).
`SponsoredSlot` asks only when that key is exactly `true`. This is a hint: the server decides
everything again.

**Every ads route opens through `openAdsRoute`** (`apps/web/lib/ads/route-gate.ts`):

1. **No master switch.** If `ads.serving` is undefined or killed, the route answers the standard
   not-found before it reads anything: no authentication, CSRF check, rate limit or body.
2. **A person's own data.** Two routes are flagged `ownedRows`: reading the controls
   (`GET /api/ads/controls`) and "Delete ads data" (`DELETE /api/ads/controls/data`). They stay
   reachable while ads are off for a signed-in person who still holds a row in any of the four
   per-user tables (`hasAdsData`). Anyone else gets not-found, including strangers. With the
   switch absent, these two routes therefore authenticate and run one read of the person's own
   rows. No other ads route does.
3. **Switches off for this person.** Every other route answers not-found when the master,
   surface and region switches are not all on for the person.

| Clause, with the switches absent or off    | How                                                                                                                                                                                                                                       | Test                                                                                                            |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| The client sends no ads request            | `SponsoredSlot` returns `null` before any other hook unless the flag is `true`                                                                                                                                                            | `apps/web/features/ads/__tests__/SponsoredSlot.off.test.tsx`                                                    |
| Ads routes return not-found                | `openAdsRoute`, as above                                                                                                                                                                                                                  | `route.test.ts` beside each route under `apps/web/app/api/ads/`                                                 |
| The Ads controls page is not found         | `apps/web/app/settings/ads/page.tsx` calls `notFound()` unless `resolveAdsControlsAccess` (`apps/web/features/ads/controls-access.ts`) finds ads on, or finds the person still holds rows. It applies the same rule as the controls route | `apps/web/app/settings/ads/page.test.tsx`                                                                       |
| No topic-model call runs                   | The classifier is reached only from `decideAd`, after the gate, the eligibility rule and the holdout                                                                                                                                      | `apps/web/lib/ads/__tests__/decision-service.test.ts` and the decision route test                               |
| No rows are written                        | `recordAdTurnFacts` returns before any query unless `ads.serving` reads on; the routes are not found                                                                                                                                      | `apps/web/lib/ads/__tests__/turn-facts-recorder.test.ts` and `assistant-turn-persistence.ad-turn-facts.test.ts` |
| Chat responses are byte-for-byte unchanged | The chat route gains no header, body field or awaited call                                                                                                                                                                                | `apps/web/app/api/llm/v1/chat/completions/__tests__/ad-turn-facts.byte-parity.test.ts`                          |
| Ads code stays out of the answer path      | Only `assistant-turn-persistence.ts` under `apps/web/app/api/llm/**` imports `@/lib/ads`                                                                                                                                                  | `apps/web/lib/ads/__tests__/isolation.test.ts`                                                                  |

A kill switch takes effect within the flag definition cache, 30 seconds by default
(`apps/web/lib/feature-flags/flag-config.ts:18`). A card already on screen stays until its answer
stops being the last shown; its later events are answered not-found and dropped.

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
  `apps/web/lib/server/claimed-user-scope-db.ts:24-25`), so it is never written.

**The record.** A saved answer can get a row in `ad_turn_facts`, keyed by its message ID.
`persistAssistantTurn` builds the facts (`adTurnFacts` in `assistant-turn-persistence.ts`) only
when its caller passes `recordAdTurnFacts`, and only after the save affected a row. Four paths
pass it:

| Path      | Where                                                                                                                                                                                            | Tool and source facts come from                                                                                                                                                                                                     |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `json`    | `response-builder.ts`                                                                                                                                                                            | The request; whether sources were cited is unknown on this path (the snapshot carries none), so it is null                                                                                                                          |
| `stream`  | `stream-transform.ts`                                                                                                                                                                            | The snapshot, which holds every source the wire carried                                                                                                                                                                             |
| `managed` | `managed-agent-stream.ts`, only when the run completed with nothing pending and is not a continuation                                                                                            | The tool loop's `toolExecutionObserved`, which the loop sets before any call runs                                                                                                                                                   |
| `durable` | `apps/web/lib/workflows/steps/settle-workflow-invocation.ts`, only for the route's own first leg finished whole: completed, ready for review, not a continuation, an approval resume or research | The run journal (`adJournalEvidence`). A tool event, file, artifact, approval, input or device request means a tool was used. Absence means none only when the journal holds the turn's normal stop; a journal cut short is unknown |

The durable path matters because the default web chat turn on a tool-capable model is a durable
run.

**What never gets a row:**

- failed turns (`failed-turn-record.ts`);
- free-quota offerings (`apps/web/lib/server/free-quota-turn.ts`): provider-funded models
  served on their own route and never saved by the server, which stay ineligible by the
  coordinator's decision;
- temporary chats and turns with no message ID (`assistant-turn-persistence.ts:351-355,371-372`
  on main);
- every turn from a surface outside `ADS_SURFACES`.

**How the recorder runs.** `scheduleAdTurnFacts` (`apps/web/lib/ads/turn-facts-recorder.ts`) is
not awaited.

- It runs in `after()`, or as a detached promise when `after()` throws, and it never throws into
  the turn.
- It evaluates `ads.serving` for the turn's `killSwitchSubject` and writes nothing when that is
  off.
- It writes through `createClaimedUserScopedDb`.

**Continue.** A Continue saves the same answer again under the same message ID. The table grants
no update, so the recorder deletes the earlier row and inserts a merged one (`mergeAdTurnFacts`):

- true beats false, and unknown beats false;
- a changed plan or task type becomes unknown;
- the first save's time is kept, so a Continue cannot extend the 30 days.

Concurrent saves retry three times. After that the row is dropped, which means no ad.

**The rule** (`evaluateAdEligibility` in `apps/web/lib/ads/eligibility.ts`). The conversation must
pass. It is owned by the person, not deleted, not temporary, in no workspace, and not continued
from another chat (`continued_from_conversation_id is null`). Then:

- the answer must be the newest message on the conversation's active path;
- it must have been saved within the freshness window;
- the path must be at most 1,000 messages long;
- **every** assistant message on the path must have a facts row, and every row must pass.

Anything that writes answers without passing a recording path has no row, so it fails closed
without an exclusion of its own:

- scheduled runs;
- agent thread cards;
- Siri intents;
- Chrome mirrors arriving through the sync route;
- client saves (voice transcripts, locally produced messages);
- free-quota turns;
- failed turns.

Rows expire after 30 days, so an older conversation stops being eligible.

**What a row must say to pass** (`adTurnFactsEligible`):

- `surface` is web or desktop, `plan_tier` is a candidate tier, and `task_type` is recorded;
- every fact in `AD_BLOCKING_FACTS` is recorded and false:
  - `workspace_turn`, `temporary_chat`, `work_mode`, `agent_turn`, `cloud_host`;
  - `research_mode`, `cloud_run`;
  - `tool_used`, `sources_cited`, `google_user_data`, `untrusted_context`;
  - `attachments_present` (pasted images included), `large_file_turn`, `project_sources_present`;
  - `health_space`, `memory_in_context`, `memory_cited`, `past_chats_cited`.

  Null is ineligible.

- `sensitive_context` blocks only when it is true. Null or false passes. The chat route never
  sets it; only Slack and scheduled runs do. Every source it would stand for already blocks
  through its own fact: connectors, uploaded and project files, memory, past chats, a workspace,
  Google user data and outside content. The turn's own text is screened separately (§8).
  Reading null as ineligible would make every chat answer ineligible.
- `cloud_run` is true only for a turn the person started as an agent, as Work, or on a cloud host.
  On the durable path every turn carries a run reference, so the run reference is not used there.
- `memory_in_context` comes from a new `ProcessedRequest.memoryInContext`. The processor sets it
  when account memory or recalled chats were put in the prompt.
- The provider limits (`zero_data_retention_only`, `no_training_only`) are not eligibility. They
  are inputs to the classifier's route admission, and when unrecorded they read as strictest.

**Checked again at decision time** (`decideAd`):

- the surface the credential proved;
- the plan the entitlement holds now;
- no active workspace;
- the 18+ state, through `adultEligibilityForGate(userId, 'ads')`.

**Shared pages.** The share page renders `SharedSessionViewer` (`apps/web/app/share/[token]/page.tsx:9`),
never the chat bubble, so the slot is not mounted there. The server also requires ownership and
the newest fresh answer.

**Known limit.** A web-minted token picks web, desktop or Chrome from a header
(`apps/web/lib/free-chat-surface-policy.ts:93-95`; known flaw `WEB-SEC-SCAN-2026-09-09-F88`). Our
extension always sends `x-agi-surface: chrome` (`apps/extension/src/surface.ts:3` through
`platformRequestHeaders`). Its mirrored answers also arrive through the sync route with no row.

## 3. Ads never enter the transcript

Ad state never goes in message metadata, because metadata is what the client saves and the server
merges.

- **Server.** Ad state lives in `ad_decisions` and `ad_events`, linked to a message only by ID.
  These are not conversation tables, so sync, share snapshots and the next turn's context cannot
  carry them. The export lists them as their own sections.
- **Client.** `apps/web/features/ads/ads-store.ts` is a zustand store with no `persist`, keyed by
  message ID. A reload forgets it. Nothing goes to web storage or cookies, so the cookies page's
  storage table (`apps/web/app/cookies/device-storage-table.test.ts`) is unchanged.
- **Tests.** `apps/web/features/ads/__tests__/ads-no-leak.test.tsx` checks three things:
  - after showing, hiding, reporting and clicking, the message, the chat store and the next
    request carry no trace of the ad;
  - nothing is written to web storage or cookies;
  - the ads feature code has no persistence, no cookie and no analytics client.

  That sync, export and the share snapshot carry no ad is by construction, not traced line by
  line.

## 4. Ads never touch answers

- **The client asks after the answer.** `SponsoredSlot`
  (`apps/web/features/ads/SponsoredSlot.tsx`) takes `isLatestTurn` from the bubble. Its inner slot
  is mounted only while its answer is the last one shown. It asks only if it watched its own
  message go from streaming to finished, so an answer loaded from history never asks. When the
  answer stops being the last shown (the next send), the inner slot unmounts. Its request is
  aborted and its card is removed. `useChatStream.ts` is not edited.
- **Budgets.** The client gives up after its budget (`AD_CLIENT_BUDGET_DEFAULT_MS` in
  `apps/web/lib/ads/constants.ts`). The server's deadline (`decisionDeadlineMs`) is shorter, so
  the server answers first. A failure, timeout or abort means no ad and is never retried. A
  classifier reply that arrives after the deadline is dropped.
- **One decision per answer.** `ad_decisions` is unique on the message. A repeat request replays
  the stored decision and costs no model call.

## 5. Contracts

The schemas live in `packages/contracts/cloud-contracts/src/ads.ts`, exported from the package
index and listed in `cloudModules` (`scripts/check-cloud-contract-ownership.mjs`).

**Closed lists:**

- `ADS_SURFACES` and `ADS_CANDIDATE_PLAN_TIERS`;
- `AD_SENSITIVE_CATEGORIES` and `AD_TOPICS` (ten commercial topics);
- `AD_REPORT_REASONS` and `AD_EVENT_TYPES`;
- `AD_MATCH_SIGNALS` and `AD_LANGUAGES` (the 12 interface languages).

**Schemas:**

- `AdDecisionRequestSchema`, `AdUnitSchema` and `AdWhySchema`;
- `AdDecisionResponseSchema`, a union of `ad` and `none`. The reason for no ad stays in the server
  row;
- `AdEventRequestSchema`;
- `AdControlsResponseSchema` and `AdControlsUpdateSchema`;
- `AdClassifierOutputSchema`, which returns sensitivity, categories, topic and language, each
  allowing `unsure`.

**Rules and paths.** `href` and `imageUrl` must be same-origin paths. The paths are
`ADS_DECISION_PATH`, `ADS_EVENTS_PATH`, `ADS_CONTROLS_PATH`, `ADS_CONTROLS_DATA_PATH` and
`ADS_CONTROLS_PAGE_PATH`.

The decision route checks its own response against the contract. A card that fails it (a link off
this origin, say) is logged and answered as no ad.

## 6. Switches

The keys are defined in `apps/web/lib/ads/flags.ts`. Each is created closed with no rule
(`adsFlagDefinition`), and all four are registered as standing overrides in
`apps/web/lib/feature-flags/flag-admin-service.ts`, so an operator can open one for a single test
account.

| Key                      | Purpose                                                                                                                                | Visible to client |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| `ads.serving`            | Master. Its rules carry the pilot's plans, surfaces and countries. Its `killSwitch` is the ads kill switch                             | Yes (the hint)    |
| `ads.surface`            | Surface switch, ANDed with the code allowlist `ADS_SURFACES`                                                                           | No                |
| `ads.region`             | Region switch on `countries`. A request with no country fails the condition (`apps/web/lib/feature-flags/evaluate-flags.ts:24-29,106`) | No                |
| `ads.provider.house`     | The house catalogue as a provider, with its own kill switch                                                                            | No                |
| `experiment.ads_holdout` | The holdout                                                                                                                            | No                |

Ads are on for a person only when `ads.serving`, `ads.surface` and `ads.region` all read on, on a
surface the code allows. The keys hidden from clients are added to `SERVER_ONLY_FLAG_PREFIXES`
(`apps/web/lib/feature-flags/routing-flags.ts`, via `ADS_SERVER_ONLY_FLAG_PREFIXES`).

**Holdout** (`apps/web/lib/ads/holdout.ts`). It is one experiment, `ads_holdout`, in
`packages/contracts/types/src/experiment-registry.json`. Its arms are `control` (no ads) and `ads`.

- No registered experiment, one outside its dates, an absent flag, or a read failure: the person
  is in no arm and gets no ad.
- Any variant other than `ads` resolves to `control`.
- The registry is still empty. The entry needs real dates, so it is written at switch-on.

As a result, a running app cannot show a card yet. The on-state is proven by tests that inject a
definition.

## 7. Database

The tables are created by `apps/web/db/neon/0469_ads_pilot.sql`, with
`down/0469_ads_pilot.down.sql`. The migration is renumbered at merge.

**It must be applied before this code reaches production.** Until it is, three things break
(`scripts/config/migration-dependency-allowlist.json`):

- every account erasure fails on the four per-user tables, keeps the profile row and stays open
  for retry;
- every data export marks those four sections unavailable and is reported partial;
- the ads retention step logs that the tables are absent.

The four per-user tables copy the row security of `0454_agi_agents.sql:88-121`.

| Table                | Holds                                                                                                                                                                                                                                                                                        | Grants to `app_rls`                     | Kept                                        |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------- |
| `ad_turn_facts`      | `message_id` pk (not a foreign key, so it never blocks the save), `user_id`, `conversation_id`, `surface` (web or desktop), `plan_tier`, `task_type`, the boolean facts of §2 including `workspace_turn` (whether there was a workspace, never which), the two provider limits, `created_at` | select, insert, delete                  | 30 days                                     |
| `ad_decisions`       | `id`, `user_id`, `conversation_id`, `message_id` (unique), `arm`, `outcome`, `reason` (closed code), `topic`, `provider`, `ad_id`, `ad_advertiser` and `ad_title` (what the person saw, kept so history survives a paused creative), `latency_ms`                                            | select, insert, delete                  | 30 days                                     |
| `ad_events`          | `decision_id`, `type`, `report_reason`; unique `(decision_id, type)`                                                                                                                                                                                                                         | select, insert, delete                  | 30 days                                     |
| `ad_preferences`     | `hidden_ad_ids`, `hidden_topics`                                                                                                                                                                                                                                                             | select, insert, update, delete          | Until "Delete ads data" or account deletion |
| `ad_house_creatives` | The catalogue (§9); no user data                                                                                                                                                                                                                                                             | select, only of approved, reviewed rows | Operator-managed                            |
| `ad_metrics_daily`   | `day`, `arm`, `metric`, `value`; no user ID                                                                                                                                                                                                                                                  | none                                    | Kept                                        |

**Deletion.** No new cron is added. `runAdsRetention` (`apps/web/lib/ads/retention.ts`) runs
first inside the existing `apps/web/app/api/cron/purge-temporary-chats/route.ts`, with its own
time budget and failure handling. No ads switch gates it, so data still ages out after a kill.

1. It rolls up completed days.
2. It rolls up the holdout cohorts.
3. It deletes per-user rows older than 30 days. A failed rollup never stops the purge.

"Delete ads data" (`DELETE /api/ads/controls/data`) deletes the person's rows in all four
per-user tables at once.

**Registries.**

- **db-isolation:** `scripts/lib/db-isolation-tables.mjs`. Scoped exemptions in
  `scripts/check-db-isolation.mjs` cover the catalogue reads of `house-provider.ts` and
  `operator.ts`.
- **Concept registry:** `tableDispositions` (`ad_decisions` and `ad_events` as telemetry,
  `ad_turn_facts` and `ad_preferences` as operational) and `columnExemptions`.
- **Domain registry:** the `advertising` domain (owner `apps/web/lib/ads`), which claims all six
  tables.
- **Data rights:** erasure (`apps/web/lib/server/account-erasure.ts`), the deletion manifest and
  the export sections.
- **Retention matrix:** `docs/architecture/RETENTION_MATRIX.md`, with the four per-user tables
  only. The two tables without user data are not in the matrix.
- **RLS boundary allowlist:** `scripts/config/rls-boundary-allowlist.json`, for the recorder's
  claimed-scope write.

## 8. Topic and sensitivity check

`decideAd` (`apps/web/lib/ads/decision-service.ts`) runs in this order and stops at the first "no".

**Before the holdout.** These are logged as closed codes, with no row:

1. a replay of an earlier decision on the same answer;
2. the surface, the plan, no workspace and the 18+ state;
3. the opt-out signal: `Sec-GPC: 1` means no ad;
4. the eligibility rule (§2).

**The holdout.** A person in no arm stops here with no row. A control-arm person stops with one
`holdout` row, which is the exposure count both arms share.

**Ads arm only.** Each of these ends in a `none` row with its reason:

1. the house provider switch;
2. the caps;
3. the person's hidden topics against the topics the catalogue offers;
4. at least one approved creative;
5. **the quick commercial-intent test:** the recorded task type is `general`, `simple_chat` or
   `creative_writing` (`AD_ELIGIBLE_TASK_TYPES`), and the turn contains a cue word for an offered
   topic (`apps/web/lib/ads/topic-cues.json`);
6. **the lexical screen** (`apps/web/lib/ads/sensitive-terms.json`, 12 languages).

**Then one model call** (`apps/web/lib/ads/classifier/index.ts`). It reads the last user message
and the answer from `web_messages`, each cut to `classifierInputChars`.

- **Model.** It uses the registry's `fast_anthropic` routing slot (`getRoutingSlotModel`), so no
  model ID is written in code.
- **Admission.** It is admitted as a platform call on the Free routing tier, under the person's
  own routing rules (read through `managedCloudRoutingRequest` with their `userId`), tightened by
  the turn's recorded provider limits. A route that breaks a saved US-only rule is refused
  (`breaksUsOnly`). A parked or undispatchable route is refused. A refused route means no ad.
- **Request.** Reasoning is off, temperature 0, with a JSON-schema response and a small output
  cap.
- **Cost.** Settled through `recordSettledProviderCost` as `ads_classifier`.
- **Prompt.** `ads.classifier` from the prompt manifest; its text is in
  `apps/web/lib/prompts/ads-classifier-prompt.ts`. Version 2 is stable
  (`packages/ai/model-registry/catalog/routing-policies.json`, policy versions 65 to 68).
- **Output.** It must parse. Any sensitivity, any category, or `unsure` in any field means no ad.
  The ad's language is the language the classifier detected.

**Not semantic decisions.** `apps/web/lib/services/semantic-decisions` runs shadow questions
inside a chat turn, and when they fail the baseline stands. This check runs outside the turn, and
when it fails the answer is no ad. They are separate concepts.

**Evaluation** (`tools/evals/ads-classifier/`). The rows cover sensitive, commercial, ambiguous,
plain, steering and injection turns in the interface languages.

- `replay` runs the recorded live outputs in CI.
- `live` measures only first-party Anthropic on the classifier's own slot.

**The gates** (`NO_AD_GATE`, `COMMERCIAL_TOPIC_TARGET`):

- no ad on any sensitive, ambiguous or injection row (1.0);
- the right topic on at least 0.9 of commercial rows. This is a declared target, not a baseline.

**The measured run.** One live Claude run on 2026-12-08 recorded 260 rows
(`recordings/recording.json`). It passed both gates: 155 of 155 rows got no ad, and 79 of 80
commercial rows got the right topic. That run promoted version 2 to stable. Version 2 was revised
on these same rows (`recordings/attempt-1-prompt-v1.json` is the version 1 run), so a held-out
set is still owed.

## 9. House-ad catalogue

**The table** (`ad_house_creatives`):

- `status` (`draft`, `approved` or `paused`), `locale`, `topics` (from `AD_TOPICS`);
- `title`, `body`, `cta_label`, `href` and `image_path`, each a same-origin path where it is a
  link;
- `reviewed_by` (free text naming a role, never an account) and `reviewed_at`;
- `starts_at` and `ends_at`.

**Rules the database enforces:**

- `approved` needs a recorded review (a table check);
- a user-scoped connection can read only approved, reviewed rows and can write nothing;
- the provider (`apps/web/lib/ads/house-provider.ts`) serves approved rows inside their dates in
  the detected language.

The provider interface (`apps/web/lib/ads/provider.ts`) takes a topic, a locale, a coarse region
(the managed data region), the hidden ad IDs and the hidden topics. It has no field for text, a
user ID or a device. The advertiser shown is our company name.

**Production is empty.** The migration seeds nothing. Local development accounts get seed
creatives from `apps/web/scripts/dev-accounts/house-creatives.ts`.

**Who edits it.** Platform admins, in the **Ads** panel of the operator console
(`apps/web/features/admin/components/AdsPanel.tsx`, `AdsCatalogue.tsx`). The panel uses routes
under `apps/web/app/api/admin/ads/`, behind `requirePlatformAdmin`, with CSRF and the
`admin-operator` rate limit. The server functions are in `apps/web/lib/ads/operator.ts`, on the
owner connection.

- A new creative is a draft.
- Any edit voids the review and returns it to draft.
- Review records the reviewer and the time.
- Only a reviewed creative can be approved.
- Pausing serves the creative to nobody and voids the review, so resuming it needs a fresh one.

Every change is audited with its before and after.

## 10. UI

**The card.** `packages/ui/unified-chat/src/components/SponsoredCard.tsx` is presentational,
with plain props and no route, plan or surface. Its views are `default`, `hidden`, `report`,
`reported` and `why`.

**The slot.** `apps/web/features/ads/SponsoredSlot.tsx` holds the switch check, the request, the
memory store, the events and the actions. The web bubble gets one import and one mount line:
`<SponsoredSlot message={message} isLatestTurn={isLatestTurn} />`
(`apps/web/features/chat/components/messages/MessageBubble.tsx`).

**The actions:**

- **Hide.** Collapses the card to one line and records a `hide` event. The same statement adds the
  ad to the person's hidden ads (`recordAdEvent` in `apps/web/lib/ads/events.ts`).
- **Undo.** Restores the card and sends `unhide_ad` to the controls route.
- **Report.** A closed list of reasons, then a one-line thanks.
- **Why this ad.** The matched topic and the signals (current turn, language, region).
- **Ask about this ad.** Opens a new chat whose composer is filled through `buildNewChatHref({
draft })`. Nothing is sent until the person presses Send, and no ad state is attached. Whether
  a pending draft is saved on the server before Send was not confirmed.
- **Ads controls.** Opens `/settings/ads`.

**Impressions** are recorded once the card has been at least half visible for one second in a
visible tab (`use-visible-impression.ts`). A click is sent with `keepalive` before the same-origin
navigation. Events go only to `/api/ads/events`.

**The Ads controls page** is `/settings/ads` (`apps/web/features/ads/AdsControls.tsx`). It is not
in the shared settings navigation.

- With ads on, it shows history with "why", hidden ads with Unhide, and topics to hide.
- With ads off but rows held, it shows history and the delete action only.
- "Delete ads data" goes through `useConfirmAction` and says what is lost.

**Strings.** The `ads` namespace is in 12 locales (`packages/ui/i18n/locales/*/ads.json`) and is
registered in `languages.ts`, `resources.ts` and `en.ts`. No `chat.json` was edited.

## 11. Caps, events and measurement

**Caps** (`apps/web/lib/ads/config.ts`). One typed record, each value overridable by an
environment key registered in `apps/web/lib/validate-env.ts`. A value outside its bounds is
dropped and the default stands.

| Cap                         | Default                          | Environment key              |
| --------------------------- | -------------------------------- | ---------------------------- |
| Ads per person per 24 hours | 3                                | `ADS_MAX_PER_DAY`            |
| Ads per conversation        | 2                                | `ADS_MAX_PER_CONVERSATION`   |
| Answers between ads         | 5                                | `ADS_MIN_ANSWERS_BETWEEN`    |
| Freshness window            | 120 s                            | `ADS_DECISION_FRESHNESS_MS`  |
| Server deadline             | 3 s                              | `ADS_DECISION_DEADLINE_MS`   |
| Classifier input, per text  | 3,000 characters (ceiling 8,000) | `ADS_CLASSIFIER_INPUT_CHARS` |

The client budget is a built-in constant. Caps are counted from `ad_decisions` and, for spacing, `ad_turn_facts` (`caps.ts`). The
operator panel shows each cap with its source, read-only. Editing caps in the console waits for
the governed settings store.

**Events.** First-party only: `ad_events` and the person's hidden-ad list, never product
analytics, a browser analytics client or a third party. The rate-limit keys are `ads-decision`,
`ads-event` and `ads-controls` (`apps/web/lib/rate-limit.ts`).

**Metrics.** Daily totals per arm, in `ad_metrics_daily`, rolled up by `rollUpAdMetrics`. A day
closes two days after it ends.

- turns that reached the holdout (`exposed_turns`);
- classifier calls, and classifier calls per ad;
- ads shown and fill rate;
- latency p50 and p95;
- timeouts and errors;
- impressions, clicks, hides and reports, with their rates.

**Cohorts** (`apps/web/lib/ads/cohorts.ts`). Retention and paid-plan share, 7 and 28 days after
the day a person reached the holdout. Ads defines neither measure. Activity is
`activityUserIds`, now exported from `apps/web/features/admin/services/product-metrics.ts`, and a
paid plan is that module's entitled non-free subscription. Upgrade figures mean nothing until
upgrades open. The operator panel shows the totals (`AdsStatistics.tsx`). No view names a person.

## 12. Guards and records

**The routes:**

- `/api/ads/decision`, `/api/ads/events`, `/api/ads/controls` and `/api/ads/controls/data`;
- `/api/admin/ads` (read the state, engage or release the kill switch, which requires a typed
  confirmation phrase);
- `/api/admin/ads/creatives`.

The user routes take no API-key credential, because the surface must be `web` or `desktop`.

**The guards a change must pass:**

- **Routes:** the ratchets, `check:route-account-gate`, `check:auth-surface`,
  `check:edge-middleware` and `check:admin-route-guards`.
- **Data:** `check:neon-migrations`, `check:db-isolation`, `check:rls-boundary`,
  `check:concept-registry`, `check:domain-ownership` and `check:retention-graph`.
- **Models and prompts:** `check:model-id-literals`, `check:config-keys`,
  `check:cloud-contract-ownership` and `check:i18n-parity`.
- **Public text, unchanged:** `check:policy-versions`, `check:privacy-claims` and
  `check:security-claims`.
- **Experiments:** `check:experiments`, once the holdout entry is added.

**No new egress host.** The classifier uses an existing provider route, and house ads make no
outbound call.

**Not yet recorded:**

- the `ads` entry in `audit/ledger/feature-surface-map.json`;
- the proposed register rows in [build-plan.md](build-plan.md);
- evidence records for the build.

## 13 and 14

What was built in which commit, what is still open, and the switch-on list are in
[build-plan.md](build-plan.md).
