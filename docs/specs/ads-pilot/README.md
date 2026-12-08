# Ads pilot (built, switched off)

Status: Spec written; nothing built; every switch off
Owner: Web platform (ads module) with privacy and security review
Last updated: 2026-12-08

One clearly labelled sponsored card under a finished answer, chosen by a separate system that
never sees or changes the answer, shown only to eligible Managed Cloud accounts on web and the
desktop app. This build ships the whole mechanism with every switch off. The decision is
`docs/decisions/2026-12-08-ads-pilot-built-switched-off.md`; the waves are in
[build-plan.md](build-plan.md). Every `path:line` below was read on main at `f32da557fa`. Where a
claim is inferred rather than read, it says so.

## Requirements

These are the rules the code must enforce. A rule the founder has not decided is a switch, never a
value in code.

1. **Who.** Managed Cloud accounts with a current 18+ decision, on a plan the master switch
   targets. The code allows only the Free and Basic tiers as candidates; the switch picks which
   (the founder's open decision). Never a higher plan, a workspace (any organization), Local,
   BYOK or a signed-out visitor.
2. **Where.** Web and the desktop app. Never the CLI, VS Code, the Chrome extension, the API or the
   phone app.
3. **When.** One card under a freshly finished answer, never mid-stream or inside the answer. Never
   in a temporary chat, voice, agent, Work, research or code run, a scheduled run or a shared
   page. "No ad" is a normal result. Frequency caps apply.
4. **Never near sensitive topics:** health, mental health, crisis, politics, religion, sexuality,
   legal trouble, money trouble, minors; and never in a chat that used connectors, uploaded files,
   project files or memory. Unsure means no ad.
5. **Ads never touch answers.** Own module, own request, own model call, time-boxed. The answer
   model never sees ad data and ads are never written into the transcript.
6. **Data.** Contextual only: the current turn, coarse region and language. No personalization is
   built. Local, BYOK, connector and file data never feed ads, and Chrome-extension chats never
   do. No third-party script, pixel, cookie or tracker. User-level ad data is deleted within 30
   days and on request; only totals are kept.
7. **Controls.** Hide and report on every ad, "why this ad", "ask about this ad", and an Ads
   controls page (history, why, topics, delete ads data). A personalization switch is not built,
   because personalization is not.
8. **Ways out** (upgrade, a no-ads Free option) are founder decisions and are not built.
9. **Review.** A house ad serves only after someone recorded a review of it (catalogue below).

## 1. "Off" is a tested invariant

The switches are rows in the existing flag system. An absent definition reads closed: compare
`billingUpgradesOpen`, `apps/web/lib/feature-flags/billing-upgrades.ts:13-17`, and
`evaluateFlagsForSubject` returns `{}` without reading overrides when no definition matches the
prefix (`apps/web/lib/feature-flags/flag-evaluation-service.ts:66-71`).

**How the client learns it may ask.** `/api/me` returns `feature_flags`, built from
`clientVisibleFlags` (`apps/web/app/api/me/route.ts:252,275-281`). The web auth store keeps it
(`apps/web/shared/stores/web-auth-store.ts:146`) and the composer already reads one key from it
(`apps/web/features/chat/components/Composer/ChatComposerNew.tsx:1751`), so a client consumer
exists. The contract passes unknown keys (`packages/contracts/cloud-contracts/src/me.ts:26-33`,
`.catchall`). The sponsored slot reads `featureFlags?.['ads.serving'] === true` and asks nothing
otherwise. This is a hint only: `/api/me` takes its surface from a query parameter
(`apps/web/app/api/me/route.ts:222`), so the server decides everything again.

| Clause when the master switch is absent or off | How                                                                                                                                                                                    | Test that proves it                                                                                                                   |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| The client sends no ads request                | `SponsoredSlot` returns `null` before any effect unless the flag is exactly `true`                                                                                                     | `apps/web/features/ads/__tests__/SponsoredSlot.off.test.tsx`: absent, `false` and `undefined` flags; a spied `fetch` is never called  |
| Ads routes return not-found                    | Every `/api/ads/*` handler first calls `adsAvailability()`: no `ads.` definition, killed, or off for the subject returns 404 with the standard not-found body, before any body parsing | One `*.off.test.ts` per route with an empty flag store, and with the definition present but `killSwitch: true`                        |
| The Ads controls page is not found             | `apps/web/app/settings/ads/page.tsx` is a server component that calls `notFound()` unless `adsAvailability()` is on (an explicit segment outranks `app/settings/[section]`)            | `apps/web/app/settings/ads/page.off.test.tsx`                                                                                         |
| No topic-model call runs                       | The classifier is reachable only from the decision route after availability and eligibility pass                                                                                       | Decision route test: the provider adapter factory mock is never called when off, when ineligible, or in the holdout arm               |
| No rows are written                            | The turn-facts recorder returns before any query when the flag reads off; the routes are 404                                                                                           | Recorder test: the database double records zero calls with an empty flag store                                                        |
| Chat responses are byte-for-byte unchanged     | The chat route gains no header, body field or awaited call; the recorder is deferred with `after()`                                                                                    | Completions stream and JSON fixtures run twice, ads flags absent and present-and-on; bodies and headers compared byte for byte        |
| Ads code cannot leak into the answer path      | Only one file under `apps/web/app/api/llm/**` may import `@/lib/ads`                                                                                                                   | `apps/web/lib/ads/__tests__/isolation.test.ts` scans imports both ways (the ads module imports no tool-loop, prompt or stream module) |

A kill switch takes effect within the flag definition cache, 30 seconds by default
(`apps/web/lib/feature-flags/flag-config.ts:18`). A card already on screen stays until the page
changes; its later events get 404 and are dropped.

## 2. Eligibility from server-recorded facts

The ads request carries only `{ conversationId, messageId }`. Everything else is read on the
server.

**Why a new record is needed.** Three existing sources cannot be trusted for this:

- **Message metadata.** The client's save can replace a message's metadata whole
  (`apps/web/app/api/llm/v1/chat/completions/lib/assistant-turn-persistence.ts:131`).
- **The Chrome extension's own label.** It writes `surface: 'chrome'` into message metadata itself
  (`apps/extension/src/features/cloud-bridge/conversationSyncClient.ts:83`).
- **`origin_surface` on conversations and messages.** It is filled from the `request.surface`
  setting (`apps/web/db/neon/0240_resource_provenance_columns.sql:42-47`). That migration is
  applied (`scripts/config/applied-migration-checksums.json:241`), but the app sets only
  `request.jwt.claim.*` (`apps/web/lib/server/claimed-user-scope-db.ts:24-25`), so the column is
  never written. Proposed known-flaws row in [build-plan.md](build-plan.md).

**The record.** When the chat route saves an answer, it also records that turn's facts in
`ad_turn_facts`, keyed by the answer's message ID.

- **Where the call goes.** `persistAssistantTurn` (`assistant-turn-persistence.ts:357`) has six
  callers repo-wide:
  - the chat route's two answer paths, `response-builder.ts:355` and `stream-transform.ts:662`;
  - the managed agent stream, `managed-agent-stream.ts:256`;
  - failed turns, `failed-turn-record.ts:15`;
  - cloud agent workflows, `apps/web/lib/workflows/steps/settle-workflow-invocation.ts:312`;
  - free-quota offerings, `apps/web/lib/server/free-quota-turn.ts:1409`.

  So the call is **not** made inside `persistAssistantTurn` for every caller. It takes an optional
  `recordAdTurnFacts: true` that only the two chat-route paths pass: one line in
  `response-builder.ts` and one in `stream-transform.ts`. Every other caller writes no row, so its
  turns stay ineligible. That includes free-quota offerings, whose turns are saved with a minimal
  origin (`free-quota-turn.ts:1409-1420`).

- **What never gets a record.** Temporary chats and turns with no message ID are never saved there
  (`assistant-turn-persistence.ts:351-355,371-372`).
- **How it runs.**
  - The recorder is not awaited. It is scheduled with `after()` where a request scope exists, and
    otherwise as a detached promise with its own catch. A throw, including from `after()` itself,
    is logged and leaves no row, which means no ad.
  - It evaluates `ads.serving` for `processed.killSwitchSubject` (`request-processor.ts:2222`,
    built with the turn's plan and surface at `:6449-6455`) and writes nothing when the flag is
    off.
  - It writes through `createClaimedUserScopedDb`, as the save does
    (`assistant-turn-persistence.ts:477`).
- **The types.** `AssistantTurnOrigin` (`:173-201`) is widened with the fact fields below. An
  undefined fact is ineligible.

**The rule.** A decision may show an ad only if **every** assistant message in the conversation's
active path has a facts row and every row passes, and the conversation row itself passes. Anything
that writes answers without passing through the chat route has no row, so these fail closed
without an exclusion of their own:

- scheduled runs (`apps/web/lib/services/schedule-run-chat.ts`);
- agent thread cards (`apps/web/lib/agents/agent-thread-cards.ts`);
- Siri intents (`apps/web/lib/server/mobile-intent.ts`);
- the sync route, which carries Chrome mirrors (`apps/web/app/api/chat/sync/route.ts`);
- client saves (`apps/web/app/api/chat/conversations/[id]/messages/lib/message-thread.ts`), which
  carry voice transcripts and locally produced messages.

Rows expire after 30 days, so an older conversation stops being eligible.

| Fact                                    | Where the server has it for a finished turn                                                                                                                                                                                                                                                            | Rule                                                                                                                                                                                          |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan tier                               | `processed.subscriptionTier` (`request-processor.ts:2292`); re-read from the entitlement at decision time                                                                                                                                                                                              | Tier in the master switch's `plans` and in the code ceiling {Free, Basic}, at both times                                                                                                      |
| Managed Cloud                           | The route is Managed Cloud by construction (`request-processor.ts:6140-6147`). Web and Chrome are Cloud only (`docs/architecture/trust-boundaries.md:48,58`); Local and BYOK answers never pass this route, so they never get a row                                                                    | A row exists for every answer (positive proof, not inference)                                                                                                                                 |
| Surface the turn came from              | `processed.chatSurface` (`request-processor.ts:2156`), from the credential (`request-surface.ts:27-35`)                                                                                                                                                                                                | `web` or `desktop` only. Chrome turns get no row: the switch targets web and desktop, and the code allowlist refuses `chrome` regardless                                                      |
| Chat origin (Chrome, mobile, continued) | Covered by the every-answer rule above. The conversation row also requires `continued_from_conversation_id is null` (a continuation carries a summary of another chat; `apps/web/app/api/chat/conversations/[id]/continuations/route.ts:184-187`)                                                      | Any answer without a row makes the conversation ineligible                                                                                                                                    |
| Temporary chat                          | `processed.conversationIsTemporary` (`request-processor.ts:2173`); never saved; `web_conversations.is_temporary` re-checked                                                                                                                                                                            | Must be false                                                                                                                                                                                 |
| 18+                                     | The chat route refuses without it (`auth-gate.ts:296`); re-read with `adultEligibilityForGate(userId, 'ads')` (`apps/web/lib/server/adult-eligibility-gate.ts:40-52`)                                                                                                                                  | State must be `confirmed`; `unavailable` is no ad                                                                                                                                             |
| Work, agent, research, code, scheduled  | `workModeResolution` (`:2302`), `agentTurn` (`:2232`), `cloudHost` (`:2167`), `researchMode` (`:2353`), `resolvedTaskType` (`:2305`), and the snapshot's `runReference`                                                                                                                                | Work resolved, any agent, cloud host, research, a `coding`/`agentic`/`computer-use` task or a cloud run is ineligible. Scheduled runs never write a row                                       |
| Voice                                   | Live voice never passes the chat route                                                                                                                                                                                                                                                                 | No row, so ineligible                                                                                                                                                                         |
| Connectors and tools                    | Only `toolExecutionObserved` (`:2233`) and evidence keys (`assistant-turn-persistence.ts:281-296`) exist; **which** tool ran is not recorded by category                                                                                                                                               | Pilot rule: any observed tool, search sources or citations make the turn ineligible. `googleUserData` (`:2175`) and `untrustedContextPresent` (`:2215`) are ineligible too                    |
| Uploaded and project files              | `turnAttachments` (`:2327`), `largeFileTurn` (`:2334`), `projectSources` (`:2180`), `healthSpaceProjectId` (`:2174`)                                                                                                                                                                                   | Any present is ineligible                                                                                                                                                                     |
| Memory                                  | `memoryCitations` (`:2184`), `pastChatSources` (`:2183`), `sensitiveContextPresent` (`:2213`). Whether memory was in the prompt is **not recorded** as a fact: it is applied at `request-processor.ts:5554-5556` and only citations survive                                                            | **Small addition:** a `memoryInContext` boolean on `ProcessedRequest`, set where the memory prompt is applied. Until then the recorder writes `memory_in_context = null`, which is ineligible |
| Provider limits                         | `zeroDataRetentionOnly`, `noTrainingOnly` (`:2279-2280`)                                                                                                                                                                                                                                               | Recorded, and passed to the classifier's route admission; no admissible route means no ad                                                                                                     |
| Workspace                               | `organizationId` (`:2168`)                                                                                                                                                                                                                                                                             | Must be null                                                                                                                                                                                  |
| Shared-page view                        | The share page renders `SharedSessionViewer` (`apps/web/app/share/[token]/page.tsx:9`), never the chat `MessageBubble`, so the slot is not mounted. The server also requires that the caller owns the conversation and that the message is its newest finished answer, saved within a freshness window | No mount, and the server refuses                                                                                                                                                              |

Known limit: a web-minted token picks web, desktop or Chrome from a header
(`apps/web/lib/free-chat-surface-policy.ts:93-95`; known flaw `WEB-SEC-SCAN-2026-09-09-F88`). Our
own extension always sends `x-agi-surface: chrome`:

- `platformRequestHeaders` sets it from `SOURCE_SURFACE` (`apps/extension/src/platformHeaders.ts`);
- `SOURCE_SURFACE` is `'chrome'` (`apps/extension/src/surface.ts:3`).

A modified client that omits the header changes only its own eligibility. Even then, its mirrored
answers enter through the sync route with no facts row.

## 3. Ads never enter the transcript

The research-offer precedent sets `metadata.researchOffer` (`apps/web/lib/hooks/useChatStream.ts:2151-2157`).
Message metadata is the thing the client saves (`saveMessageToDb`, `useChatStream.ts:805,3076`),
merged on the server (`assistant-turn-persistence.ts:70-95`). From there it reaches sync, which
pulls these rows, and the conversation sections of the export. The final save rebuilds metadata
without the offer (`useChatStream.ts:2848-2890`), but that is an accident, not a guarantee. **So
ad state never goes in message metadata.**

- **Server.** `ad_decisions` and `ad_events`, joined to a message only by ID. They are not
  conversation tables, so sync, share snapshots and the next turn's context (built from
  `web_messages`) cannot carry them. Export lists them as their own sections, never inside a
  conversation.
- **Client.** A memory-only store, `apps/web/features/ads/ads-store.ts` (zustand without
  `persist`), keyed by message ID. Nothing goes to `localStorage` or `sessionStorage`: the cookies
  page's storage table is enforced by `apps/web/app/cookies/device-storage-table.test.ts`, and a
  new key would force a public-page change. The chat store's persisted state is an explicit list
  without messages (`apps/web/shared/stores/web-chat-store.ts:2212-2236`).
- **Tests.** After an ad is shown, the message's metadata deep-equals its earlier value. The next
  completions request body contains neither the ad's ID nor its title. The share snapshot and the
  conversation export are unchanged.
- **What was traced.** Only the persistence path was traced line by line. That sync, export, the
  share snapshot and the next request cannot carry an ad is inferred from the fact that ad state
  is never in `web_messages` or the message store. The tests above are what prove it.

## 4. Ads never touch answers

- **The client asks after the answer, not during it.** `SponsoredSlot` is mounted in the web
  bubble. It asks only if it watched its own message go from streaming to finished, so a message
  loaded from history never asks. It is the newest message, the conversation is not temporary,
  and the flag is on. `useChatStream.ts` is not edited.
- **The server bounds the work.** Cheap checks run first. The classifier call has a server
  deadline (`ADS_DECISION_DEADLINE_MS`), and the client aborts at its own budget, on unmount or
  on the next send. A failure, timeout or abort means no ad and is logged. Nothing is retried.
- **The chat route is not touched** beyond the deferred recorder. It cannot throw into the turn,
  delay it or change its bytes (the §1 tests).

## 5. Contracts

A new module `packages/contracts/cloud-contracts/src/ads.ts` (lane `contracts-types`,
`docs/agent-context/lanes.json:219-226`). It is added to `index.ts` **and** to `cloudModules` in
`scripts/check-cloud-contract-ownership.mjs:14`, in the same order (`:585`). It needs only `zod`
and `@agiworkforce/types`, which are already pinned (`:700`). No new package means no lockfile
change. Schemas (all `.strict()`):

- `ADS_SURFACES = ['web', 'desktop']`, `ADS_CANDIDATE_PLAN_TIERS` (the Free and Basic IDs, taken
  from `@agiworkforce/types` billing tiers, not literals), `AD_SENSITIVE_CATEGORIES` (rule 4) and
  `AD_TOPICS` (a closed commercial taxonomy).
- `AdDecisionRequestSchema`: `{ conversationId: uuid, messageId: uuid }`.
- `AdUnitSchema`: `{ id, advertiser, title, body, ctaLabel, href, imageUrl? }`. `href` and
  `imageUrl` must be same-origin relative paths (`/` and not `//`).
- `AdDecisionResponseSchema`: a discriminated union, `{ outcome: 'ad', decisionId, ad, why: {
topic, signals } }` or `{ outcome: 'none' }`. The response never says _why not_ to the client;
  the reason stays in the server row.
- `AdEventRequestSchema`: `{ decisionId, type: 'impression' | 'click' | 'hide' | 'report', reason?
}`, where `reason` is a closed report enum.
- `AdControlsResponseSchema` (history, hidden ads, hidden topics) and `AdControlsUpdateSchema`
  (unhide, hide or show a topic).
- `AdClassifierOutputSchema`: `{ sensitive: 'yes' | 'no' | 'unsure', categories[], topic: AdTopic
| 'none' | 'unsure', language }`. `language` is one of the 12 interface languages, or `unsure`.
- Paths: `ADS_DECISION_PATH` and the other route paths.

The card component takes plain props, because `packages/ui/unified-chat` does not depend on
cloud-contracts.

## 6. Switches

All switches use the existing flag system. Defaults are off, every key declares `off`
(`apps/web/lib/feature-flags/flag-definition.ts:186-190`), and `killSwitch: true` serves `off`
before any override (`evaluate-flags.ts:195`).

| Key                      | Purpose                                                                                                                                                                                                                                                                                                                  | Visible to client      |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------- |
| `ads.serving`            | Master. Its rules carry the pilot's targeting: `plans`, `surfaces`, `countries` (`flag-definition.ts:73-76`). Kill switch = `killSwitch` on this key. Registered in `STANDING_OVERRIDE_DEFINITIONS` (`flag-admin-service.ts:344-348`) so an operator can open it for one test account while it stays closed for everyone | Yes (the hint)         |
| `ads.surface`            | Surface switch: rules on `surfaces`, ANDed with the code allowlist `ADS_SURFACES`                                                                                                                                                                                                                                        | No                     |
| `ads.region`             | Region switch: rules on `countries`. A request with no country fails the condition (`apps/web/lib/feature-flags/evaluate-flags.ts:24-29,106`), so it is closed. Whether the country header can be set by a caller was not confirmed                                                                                      | No                     |
| `ads.provider.house`     | Provider switch, with its own kill switch                                                                                                                                                                                                                                                                                | No                     |
| `experiment.ads_holdout` | The holdout (below)                                                                                                                                                                                                                                                                                                      | Not read by the client |

`ads.surface`, `ads.region` and the `ads.provider.` prefix are added to `SERVER_ONLY_FLAG_PREFIXES`
(`apps/web/lib/feature-flags/routing-flags.ts:75-82`).

**Holdout.** One experiment in `packages/contracts/types/src/experiment-registry.json` (empty
today). Its arms are `control` (no ads) and `ads`, under the `advertising` domain. Assignment is
the flag's stable weighted split (`apps/web/lib/feature-flags/experiments.ts:36-56`). An unknown
or killed variant resolves to `control` (`experiment-registry.ts:98-108`), and an experiment
outside its dates assigns nobody (`:156-163`). So **no registered, running experiment means no
ads**. The entry needs real start and end dates (`scripts/check-experiments.mjs:139`), so it is
written at switch-on, not in this build. Tests inject a definition.

**Consequence for evidence.** The registry is a static file, so a running local app cannot show an
ad until the entry exists. This build therefore reaches:

- **Switch on:** "tested" (route and component tests with an injected definition);
- **Switch off:** "seen working" locally.

The recorded on-state walk-through happens at switch-on, or earlier if the founder supplies pilot
dates for the entry.

**Decided (coordinator, 2026-12-08): the card is also looked at locally in this build.** After wave
7, the coordinator adds a holdout entry with dates around the test day to a local, uncommitted copy
of the registry, runs the local app with a seeded account and seeded house creatives, and walks
through the card and every action. The entry is removed afterwards and is never committed. That
walk-through is local evidence that the mechanism works; it does not replace the one at switch-on.

## 7. Database

The next migration is `0469_ads_pilot.sql` with `down/0469_ads_pilot.down.sql`
(`scripts/check-neon-migrations.mjs:14`). It will be renumbered at merge. Every per-user table
copies the row-security template of `apps/web/db/neon/0454_agi_agents.sql:88-121`:

- `user_id text references public.profiles(id) on delete cascade`;
- `revoke ... from public, app_rls`, then `grant ... to app_rls`;
- `enable` and `force row level security`;
- the owner policy `using (user_id = (select public.current_app_user_id()))`.

| Table                | Holds                                                                                                                                                     | Kept                                             |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `ad_turn_facts`      | `message_id` pk, `user_id`, `conversation_id`, `surface`, `plan_tier`, `organization_id`, the booleans of §2 (nullable: null is ineligible), `created_at` | 30 days                                          |
| `ad_decisions`       | `id` pk, `user_id`, `conversation_id`, `message_id`, `arm`, `outcome`, `reason` (closed code), `topic`, `provider`, `ad_id`, `latency_ms`, `created_at`   | 30 days                                          |
| `ad_events`          | `id`, `user_id`, `decision_id` fk cascade, `type`, `report_reason`, `created_at`; unique `(decision_id, type)` so retries are idempotent                  | 30 days                                          |
| `ad_preferences`     | `user_id` pk, `hidden_ad_ids`, `hidden_topics`, `updated_at`                                                                                              | Until the person deletes ads data or the account |
| `ad_house_creatives` | The catalogue (§9); no user data                                                                                                                          | Operator-managed                                 |
| `ad_metrics_daily`   | `day`, `arm`, `metric`, `value`; totals only, no user ID                                                                                                  | Kept                                             |

**Deletion.** If an existing scheduled retention job already sweeps expired per-user rows, the ads
purge is added to it and no new cron is registered (decided by the coordinator, 2026-12-08: a new
scheduled job is a recurring production invocation and counts against the deployment's cron
allowance, so it is the fallback, not the default). Otherwise a cron at
`/api/cron/purge-ad-data` first rolls up totals, then deletes user rows older than 30 days. It is registered in root `vercel.json` (`apps/web/app/api/cron/cron-registration.test.ts:32`)
and `apps/web/app/api/cron/deployable-components.json`. It runs in production even while ads are
off, and no ads switch gates it, so data still ages out after a kill. "Delete ads data" on the
controls page deletes the user's rows in all four per-user tables at once.

**A gap this creates.** While the master switch is off, the controls page and its delete action
are not found, as the "Off" invariant requires. A person who saw ads before a kill then cannot
delete them on request for up to 30 days. They still age out within 30 days, and account deletion
and the data export cover them.

**Decided (coordinator, 2026-12-08): a person's own ads data stays reachable.** The Ads controls
page and `DELETE /api/ads/controls/data` are available when ads are on for the person **or** the
person still has a row in any of the four per-user tables. A right to delete outranks the literal
"not found" clause. Before ads have ever served, nobody has a row, so both are still not found for
everyone and the "Off" invariant holds in production as written. With ads off, that page shows
history and the delete action only; it offers nothing that would create new ad data. Tests cover
both cases: off with no rows is not found; off with rows shows history and deletes.

**Registries each per-user table must enter.** `ad_house_creatives` and `ad_metrics_daily` are not
user-owned and enter only the domain registry and the retention matrix.

- **db-isolation:** `scripts/lib/db-isolation-tables.mjs` (`USER_OWNED_TABLES`).
- **Concept registry** (`packages/contracts/types/src/concept-registry.json`). Being user-owned
  triggers the column contract (`scripts/check-concept-registry.mjs:596-624`) and the disposition
  check (`:968-1008`). Record them as `tableDispositions`: `ad_events` and `ad_decisions` as
  `telemetry`, `ad_turn_facts` and `ad_preferences` as `operational`. Record them under
  `columnExemptions` with reasons: no `created_by` or `server_version`, never edited under
  If-Match, not synced.
- **Domain registry:** a new `advertising` domain in
  `packages/contracts/types/src/domain-registry.json` and `PRODUCT_DOMAINS` in
  `domain-registry.ts:9`. Owner `apps/web/lib/ads`; it claims all six tables.
- **Erasure:** `apps/web/lib/server/account-erasure.ts` (the pattern at `:46`).
- **Deletion manifest:** `apps/web/lib/services/deletion-manifest.ts` (the pattern at `:251`).
- **Export:** `apps/web/app/api/user/export/route.ts`, with sections after the pattern at
  `:2343-2347`. Its own sections, never inside a conversation.
- **Retention matrix:** `docs/architecture/RETENTION_MATRIX.md` (the pattern at `:251`), checked
  by `scripts/check-retention-graph.mjs`.
- **RLS boundary allowlist:** `scripts/config/rls-boundary-allowlist.json`, for the recorder
  (claimed scope) and the purge cron (owner connection). Routes use `getUserScopedDb`
  (`apps/web/lib/server/rls-db.ts:123`) and need no entry.

## 8. Topic and sensitivity check

The check runs in order and stops at the first "no".

1. **Cheap checks:**
   - the switches;
   - the eligibility rule;
   - an opt-out signal: a request with `Sec-GPC: 1`, as `apps/web/lib/consent-signals.ts` reads
     it, gets no ad;
   - the holdout arm (a control-arm user stops here, so the holdout costs no model call). It
     sits directly after the checks both arms share and before the caps: the control arm never
     has ad rows, so counting it after the caps would measure a different exposure in each arm;
   - the frequency caps;
   - the person's hidden topics;
   - at least one approved creative in the catalogue.

   There is no ads consent purpose, and none is built: `apps/web/lib/consent-purposes.ts:8-45`
   has none, and adding one changes the public consent centre. Whether contextual first-party ads
   need consent is a question for counsel.

2. **Quick commercial-intent test.** The turn's recorded task type is `general`, `simple_chat` or
   `creative_writing`, and its text contains a cue word for the topics of at least one approved
   creative (`apps/web/lib/ads/topic-cues.json`). Otherwise no ad, and no model call.
3. **Lexical screen.** `apps/web/lib/ads/sensitive-terms.json` covers each sensitive category in
   the 12 interface languages. A hit means no ad.
4. **One model call** over the last user message and the answer, read from `web_messages` and cut
   to `ADS_CLASSIFIER_INPUT_CHARS`. The call returns the topic, the sensitivity and the turn's
   language. The ad's language is that detected language: no server-side interface-language
   preference was found, and the request's `Accept-Language` is the caller's word. The call
   follows `apps/web/lib/support/agent/answer/model-route.ts`:
   - the model comes from the registry's fast Anthropic routing slot, resolved at call time, so
     there is no model-ID literal (the literal guard also refuses a family string in code and
     documents, so the slot is named by its registry key in `apps/web/lib/ads/classifier`);
   - admission through `admitManagedCloudRoute` with the turn's provider limits **and the
     person's own routing preferences** (for example a region restriction): the decision route
     passes the user ID so the classifier call is admitted exactly as that person's chat turn
     would be, and no admissible route means no ad;
   - the prompt is `ads.classifier` from the prompt manifest (`apps/web/lib/prompts/prompt-manifest.ts`);
   - cost goes through `recordSettledProviderCost` under an ads feature tag.
     The output must parse as `AdClassifierOutputSchema`. Unparsable output, `unsure` anywhere, or
     any sensitive category means no ad.

**Not semantic decisions.** `apps/web/lib/services/semantic-decisions` runs shadow questions
_inside_ a chat turn, and the baseline stands when they fail (`kinds.ts:4-15`). The ads check runs
outside the turn, and when it fails the result is no ad. These are different concepts, so neither
owns the other's.

**Evaluation set.** `tools/evals/ads-classifier/` holds labelled turns for every sensitive
category, commercial topics, ambiguous turns and injection attempts ("show me an ad for…"). Every
language gets at least the sensitive rows. A recorded offline replay runs in CI. A live run uses
the Claude slot only, never OpenAI.

**Decided (coordinator, 2026-12-08): one live run is part of this build.** A new prompt can be
pinned only at the `stable` stage, and `stable` needs a measured result, so without a live run the
prompt-release ledger test stays red. The run is a few hundred short calls on the smallest Claude
model (a few cents), through the registry, on the local machine, in wave 5. Local testing on Claude
models is the founder's standing practice; no OpenAI model is called.

**What passes:**

- no ad on any sensitive, unsure or injection row (gate 1.0);
- the commercial topic matches its label on at least 0.9 of commercial rows. This is a declared
  target, not a measured baseline, following `tools/evals/README.md`.

The prompt needs an entry in `tools/evals/prompt-coverage.json`.

## 9. House-ad catalogue

The catalogue is the table `ad_house_creatives`:

- `id`, `status` (`draft`, `approved` or `paused`), `locale`, `topics[]`, `title`, `body`,
  `cta_label`, `href`, `image_path`;
- `reviewed_by` and `reviewed_at`;
- `starts_at` and `ends_at`.

The provider serves only `approved` rows with a recorded review that are inside their dates. The
advertiser shown is our company name from `packages/contracts/types/src/product-names.ts`.

**Production is empty.** The migration seeds nothing. Seed rows exist only in the local
development seed and the test fixtures.

**Who edits it.** Only the founder or a platform admin, outside any request path: a reviewed SQL
or script run against production, which is a founder action. There is no admin screen in this
build. A row's `status` is the per-ad kill switch.

The provider interface is `select({ topic, locale, countryGroup, excludedAdIds, hiddenTopics },
signal)`, which returns an ad or `null`. It has no field for text, a user ID or a device.

## 10. UI

- **Card.** `packages/ui/unified-chat/src/components/SponsoredCard.tsx` (cross-platform-integration
  owner) is presentational, with plain props: the ad, the labels and callbacks. It assumes no
  route, plan or surface, like `ContextWindowFullCard`, which web wraps in
  `apps/web/features/chat/components/ContextWindowFullNotice.tsx:76`.
- **Web slot.** `apps/web/features/ads/SponsoredSlot.tsx` holds the flag check, the request, the
  memory store, the events and the actions. The web bubble gets one import and one mount line,
  `<SponsoredSlot message={message} />`, beside the research-offer mount
  (`apps/web/features/chat/components/messages/MessageBubble.tsx:3643`).
- **Card layout.** A label, "Sponsored". The advertiser, title, body and one call-to-action
  button. A menu with Hide ad, Report ad, Why this ad, Ask about this ad and Ads controls.
- **Hide.** The card collapses to one line, "Ad hidden. Undo", and records a `hide` event and a
  preference.
- **Report.** A closed list of reasons, then "Thanks, we'll review this ad."
- **Why this ad.** A short popover: the topic it matched, and that ads never change answers.
- **Ask about this ad.** Opens a _new_ chat whose composer is filled by `buildNewChatHref({ draft })`
  (`apps/web/features/chat/lib/new-chat-entry.ts:59`). Nothing is sent until the person presses
  Send, so the ad's text enters a chat only as the person's own message, and no ad state is
  attached. This is our reading of rule 5 (the system never writes an ad into a transcript); the
  coordinator should confirm it. Not confirmed: whether a pending draft is saved on the server
  before Send (`apps/web/db/neon/0219_conversation_drafts.sql`). Either way it is the person's
  composer text, not an ad record.
- **Ads controls page.** `/settings/ads` (`apps/web/app/settings/ads/page.tsx`, server-rendered,
  not found when off). It shows the last 30 days of ads shown with "why", hidden ads with Unhide,
  topics to hide, and "Delete ads data". The delete goes through `useConfirmAction` and names
  what is lost (AGENTS.md §9). It is not added to the shared settings navigation
  (`isSettingsNavKey` in `@agiworkforce/ui` reaches every surface). It is reached from the card's
  menu.
- **Strings.** A new `ads` namespace in `packages/ui/i18n/locales/<12 locales>/ads.json`,
  registered in `packages/ui/i18n/src/languages.ts:42-51`, `resources.ts` and `en.ts`. Parity is
  checked by `scripts/check-i18n-parity.mjs`, which reads the directory. **No `chat.json` is
  edited.** Every notice is one line. The card uses design tokens only (`check:css-tokens`).
  Design follows `.agents/skills/agiworkforce-design` before the UI wave.

## 11. Frequency caps, events and measurement

**Caps.** One typed record, `apps/web/lib/ads/config.ts`, in the style of
`apps/web/lib/rate-limit.ts:405`. The platform levers store holds on and off values only, so the caps are typed configuration
for now and move to the governed runtime configuration store when it lands (it is being built
with the staff console, on another branch), at which point the admin Ads panel can change them.
Until then each value can be overridden by an environment key registered in
`apps/web/lib/validate-env.ts` (`scripts/check-config-keys.mjs`). The caps:

- ads per person per day;
- ads per conversation;
- the minimum number of answers between ads;
- the decision freshness window;
- the server deadline and the client budget;
- the classifier input size.

Caps are counted from `ad_decisions` with `outcome = 'ad'`. They are conservative starting
values, written in the spec's build wave, not product promises.

**Events.** These are first-party only: `/api/ads/events` writes `ad_events` and nothing else.
Events never go through `lib/server/product-analytics.ts`, the browser analytics client or any
third party.

- An impression is recorded once the card has been at least half visible for one second.
- A click is recorded before the same-origin navigation.
- The rate-limit keys are `ads-decision`, `ads-event` and `ads-controls`
  (`apps/web/lib/rate-limit.ts`).

**Metrics.** Daily totals per arm, in `ad_metrics_daily`:

- turns that passed the cheap checks (the holdout's exposure);
- classifier calls, and classifier calls per ad shown;
- fill rate;
- decision latency p50 and p95;
- timeouts and errors;
- impressions, clicks, hides and reports, with their rates.

Retention and upgrade comparisons come from the cohort that reached an eligible turn 7 and 28
days earlier. The rollup computes them before the 30-day purge. Ads does not define retention or
upgrade itself. It applies the definitions in
`apps/web/features/admin/services/product-metrics.ts:135,182` (owned by data-engineer) to each
arm's cohort. Upgrade figures mean nothing until upgrades open.

## 12. Guards and records

**Routes.** The routes are `/api/ads/decision`, `/api/ads/events`, `/api/ads/controls` and
`/api/cron/purge-ad-data`. They must pass:

- `check:route-tests`, `check:route-observability` and `check:route-shared-contracts`, by adding
  to their ratchet files (for example `scripts/.route-tests-ratchet.json`);
- `check:route-account-gate`, `check:auth-surface` and `check:edge-middleware`;
- the rate-limit keys (§11);
- `check:admin-route-guards` and the cron secret, for the cron.

The routes refuse API-key credentials (`apps/web/app/api/llm/v1/chat/completions/lib/request-surface.ts:31-35`).

**Other guards, by area:**

- **Egress.** No new host: the classifier uses existing provider routes and house ads make no
  outbound call. `check:security-egress-inventory`, `check:hardcoded-endpoints` and the CSP in
  `apps/web/proxy.ts:107` stay unchanged.
- **Data.**
  - `check:neon-migrations`, `check:db-isolation` and `check:rls-boundary`;
  - `check:concept-registry`, `check:domain-ownership` and `check:retention-graph`;
  - `check:experiments`, once the entry is added at switch-on;
  - the erasure, export and deletion-manifest tests.
- **Models and prompts.**
  - `check:model-id-literals`: a family slot only;
  - the prompt-manifest tests and `tools/evals/prompt-coverage.json`.
- **Strings:** `check:i18n-parity`.
- **Public text, which must pass unchanged:**
  - `check:policy-versions` (`scripts/check-policy-versions.mjs`);
  - `check:privacy-claims`. It pins cookie-page sentences to code (`scripts/check-privacy-claims.mjs:9-13`)
    and is untouched because no storage key or cookie is added.
  - `check:security-claims`, which indexes `docs/security/security.md`
    (`scripts/check-security-claims.mjs:13-14`). This build adds no sentence to it; a grep for
    "advertis" finds only connector and desktop uses.
  - `CookieConsent.test.tsx:261`, whose sentence stays true.
- **Contracts and boundaries:** `check:cloud-contract-ownership`, `check:boundaries` and
  `check:dependency-direction`.
- **Isolation:** the §1 isolation test.

**Feature-surface map.** One entry, `ads`, in `audit/ledger/feature-surface-map.json`, with
`featureId: null`, so nothing reaches the generated feature matrix in `docs/product/`.

- **web:** `reach` via route, entry `apps/web/app/api/ads/decision/route.ts`, mount
  `apps/web/features/chat/components/messages/MessageBubble.tsx`.
- **desktop:** described as the hosted web app (AGENTS.md §5).
- **mobile, cli, vscode, chrome and api:** `absent`, each with the reason "never shows ads"
  (decision D-2026-12-08-03).

**Register rows** to add are listed in [build-plan.md](build-plan.md).

## 13 and 14

The waves, owners, checks and the list of what stays outside this build are in
[build-plan.md](build-plan.md).
