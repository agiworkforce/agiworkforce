# Ads pilot: build plan

Status: All waves built, verified locally and merged to main; every switch off. The switch-on list below is the open work
Checked: 2026-12-12 against origin/main `241fadb64b`
Owner: Web platform (ads module)
Last updated: 2026-12-12

The design is [README.md](README.md). Each wave had one writer per file and left the tree working
with every switch off. The work was cut from main at `f32da557fa` on the branch `feat/sponsored-cards-off`; it is now in main (`654fa37c0c` is an ancestor of origin/main), followed by the fixes `558f70cf20`, `92be108abe` and `a87d52160d` from the switched-on walk-through. No wave ran
a production migration or a deploy. The only live model run was the classifier measurement
(wave 5).

## Waves

| Wave                            | What was built                                                                                                                                                                                                                                                                                  | Commits                                          |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| 0. Design                       | This spec and the decision record                                                                                                                                                                                                                                                               | `b97501c09e`                                     |
| 1. Contract and ownership       | `packages/contracts/cloud-contracts/src/ads.ts` with tests, its index export and its `cloudModules` entry                                                                                                                                                                                       | `c23beed41c`                                     |
| 2. Tables and registries        | The 0469 migration and its down file, the `advertising` domain, the concept-registry dispositions and exemptions, db-isolation, erasure, the deletion manifest, export, the retention matrix and the migration-dependency allowlist                                                             | `4500430dad`, migration adjusted in `cb54dcc6c9` |
| 3a. Classifier                  | `apps/web/lib/ads/classifier/`, the `ads.classifier` prompt (`apps/web/lib/prompts/ads-classifier-prompt.ts`, manifest entry)                                                                                                                                                                   | `2ab181436f`                                     |
| 3b. Server module and routes    | `apps/web/lib/ads/**`, `apps/web/app/api/ads/**`, the rate-limit keys, the server-only prefixes, the standing overrides, the environment keys, the ads retention inside `purge-temporary-chats`, and local seed creatives                                                                       | `cb54dcc6c9`                                     |
| 4. Link from chat               | `recordAdTurnFacts` on the JSON and stream paths, `memoryInContext` in the processor, the byte-for-byte and isolation tests                                                                                                                                                                     | `e210c081f9`                                     |
| 4b. Continue and managed stream | Monotonic merge of a re-saved answer's facts; the managed agent stream records a plain chat turn                                                                                                                                                                                                | `5b2c287f62`                                     |
| 4c. Durable workflow            | The settle step records the route's own first leg, with tool and source facts from the run journal                                                                                                                                                                                              | `11b8c5684f`                                     |
| 5. Classifier evaluation        | `tools/evals/ads-classifier/` (rows, replay, live runner, recordings), the prompt-coverage entry, and prompt version 2. One live Claude run of 260 rows passed both gates (155 of 155 no-ad rows, 79 of 80 commercial topics)                                                                   | `0333a65ffa`                                     |
| 5b. Promotion                   | `ads.classifier@2` promoted through internal and canary to stable on that run (routing policy versions 65 to 68)                                                                                                                                                                                | `78a3b44ea8`                                     |
| 6. Strings and card             | `SponsoredCard` in unified-chat, and the `ads` namespace in 12 locales                                                                                                                                                                                                                          | `e3cd501ac4`                                     |
| 7. Web client                   | `apps/web/features/ads/**` (slot, store, client, impressions, controls page body, controls access), `/settings/ads`, the bubble mount, the `'ads.serving'` flag type                                                                                                                            | `ce193d2a89`                                     |
| 9. Admin panel                  | The Ads panel in the operator console: switch state, the kill switch with a typed confirmation, the catalogue with review and approval, caps read-only with their source, and daily totals. Routes under `apps/web/app/api/admin/ads/`; server functions in `apps/web/lib/ads/operator.ts`      | `7e4a8107dc`                                     |
| 9b. Audit before apply          | Admin changes write their audit record before they are applied, with a follow-up when refused; failing guards cleared                                                                                                                                                                           | `f3c4d821d3`                                     |
| 9c. Guard registrations         | Settings scope registry, identifier contract, support-access coverage, plan-tier predicates, content blocks, the migration-dependency allowlist and `.env.example`                                                                                                                              | `590eee0859`                                     |
| 10. Security fix wave           | Closes the review below: deploy order, continuation and provider facts, less recording, a wider sensitivity screen, a claim row and daily limits on topic checks, anonymous cost rows, a batched purge with a backlog total, the API-path rule, and `/api/me` carrying the ads key only when on | `654fa37c0c`                                     |

### Wave 8: verification and records (done 2026-12-08)

- **Records.** The `ads` entry is in `audit/ledger/feature-surface-map.json` (web and desktop reach
  the slot, every other surface absent) and the rows below are in their registers.
- **Security and privacy review.** Read-only, on `f3c4d821d3`; its table is below.
- **Switched on, locally.** A compiled build with a temporary, uncommitted holdout entry, ads open
  for one seeded Free account, answers from Anthropic's small model. Seen: the labelled card under
  a finished answer at desktop and phone width, light and dark; why, hide, undo, report, the
  button and the controls link; both seeded topics; no card for a sensitive question and for the
  rest of that conversation, for a second answer inside the spacing cap, for a tool turn, in a
  temporary chat and for a paid account; the controls page; the Ads panel and its kill switch
  (routes not found 36 seconds later).
- **What that run changed.** Tool use is recorded from complete evidence on every chat path (plain
  answers recorded "unknown" and could never be eligible); a new chat opened from inside a
  conversation keeps its draft; the sensitive word list no longer matches ordinary words, and the
  22 matches an independent read found lost are back; the Ads panel counts override accounts; a
  hidden topic is recorded as `topic_hidden`; the slot asks only for a cleanly finished answer; the
  controls page clears the status notice and takes its title only when it can be opened. All were
  re-driven in the app except the last title change and the panel's no-holdout sentence, which
  are tested only.
- **Switched off, on the clean build** (`a87d52160d`, empty experiment registry). Seen with the
  switches absent: no card, no request to any ads route, no `ads.serving` in `/api/me`, no ads
  rows, every ads route 404 signed in and signed out, the controls page not found, the Ads panel
  saying ads are off. Seen with the master switch open for one account and no holdout: one
  decision request answered `none` in 18 ms, no card, no topic-check call, no decision row.
- **Left as found.** The ads routes answer 404 as JSON while a nonexistent path answers 404 as
  HTML, so they can be told apart; the repository is public, so their existence is not a secret.
  A person who still holds ads rows keeps the controls page after a switch-off, by design
  (`ownedRows`).
- **Evidence.** `audit/ledger/verification-records.jsonl`, item `S107.18` on web, two records
  (switched on, switched off).

## Register rows

- **Known flaws, Web:** `WEB-ORIGIN-SURFACE-NEVER-SET-01` is in `audit/registers/known-flaws.md`.
- **Capability gaps:** "Ads eligibility on tool-using turns" is `CAP-108` in
  `audit/registers/capability-gaps.csv`.
- **Residuals of the security review** (only once ads are on): `CAP-109` in
  `audit/registers/capability-gaps.csv`.

## Security review

An independent read-only security and privacy review ran on 2026-12-08 against `f3c4d821d3`. It
found nothing Critical. Its findings were closed in `654fa37c0c` except where a line says
otherwise.

| Finding                                                                             | How it was closed                                                                                                                                                                          | Proof                                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| H1. Shipping before 0469 breaks erasure and export for everyone                     | A missing ads table reads as "no data" in erasure, export and the controls gate (`missing-relation.ts`)                                                                                    | `apps/web/lib/server/account-erasure.test.ts` ("erases the account when the four ads tables do not exist yet"); `apps/web/app/api/user/export/__tests__/route.completeness.test.ts`; `apps/web/app/api/ads/controls/route.test.ts` ("is not found, not a server error…"); `apps/web/lib/ads/__tests__/missing-relation.test.ts` |
| M1. Classifier cost rows keep user-level data past 30 days                          | The cost row is owned by `anonymous`; the user ID stays in memory                                                                                                                          | `apps/web/lib/ads/classifier/__tests__/classifier.test.ts` ("settles a cost row that carries no identifier of the person…")                                                                                                                                                                                                     |
| M2. The classifier always uses Anthropic, whatever served the chat                  | A turn is eligible only when it was served by the classifier's own provider; admission repeats the check on the route and the transport. Classifying across providers is an owner decision | `apps/web/lib/ads/__tests__/eligibility.test.ts` (provider cases); `classifier.test.ts`                                                                                                                                                                                                                                         |
| M3. Only the last turn is checked for sensitive topics                              | The lexical screen reads the last 12 user messages on the active path (2,000 characters each); a sensitive decision is sticky for the conversation                                         | `apps/web/lib/ads/__tests__/decision-service.test.ts` ("gives a shopping question no ad after an earlier message that was sensitive", "keeps a conversation sensitive once an earlier decision in it ended so")                                                                                                                 |
| M4. A durable Continue keeps a stale clean row                                      | Continued and resumed legs always record and merge to unknown, or delete the earlier row when the recorder would skip                                                                      | `apps/web/lib/workflows/cloud-agent-workflow.ad-turn-facts.test.ts`; `apps/web/app/api/llm/v1/chat/completions/lib/assistant-turn-persistence.ad-turn-signals.test.ts`; `apps/web/lib/ads/__tests__/turn-facts-recorder.test.ts`                                                                                                |
| M5. The purge cannot keep up at scale                                               | Partly: batches of 5,000 in turn across the tables until done or the budget ends, and a backlog total shown in the Ads panel. Still one 30-second run a day                                | `apps/web/lib/ads/__tests__/retention.test.ts`                                                                                                                                                                                                                                                                                  |
| L1. A repeated request repeats almost nothing                                       | Every cheap check runs before the replay; the replay re-checks the provider switch and hidden ads and topics                                                                               | `decision-service.test.ts` ("returns the same ad when every check still passes, with no second call, claim or cap count")                                                                                                                                                                                                       |
| L2. The path limit is never enforced, and a deleted middle message cuts the walk    | The walk reads one row past the limit; a missing or deleted ancestor is `path_broken`                                                                                                      | `eligibility.test.ts` ("refuses a path whose walk met a missing or deleted ancestor…", "lets the walk read one row more than the limit…")                                                                                                                                                                                       |
| L3. Facts are recorded for people who can never see an ad                           | Partly: nothing is written for an opt-out signal, a non-candidate plan or the house provider switch off. Control-arm people still record by design; unconfirmed-age people still record    | `turn-facts-recorder.test.ts` ("writes nothing, and reads no switch, when the opt-out signal is on", "records a control-arm person too…")                                                                                                                                                                                       |
| L4. Parallel requests multiply classifier calls                                     | A claim row before the call; per-person and platform daily limits on topic checks                                                                                                          | `decision-service.test.ts` ("lets twenty parallel requests for one answer cause one model call and one ad"); `apps/web/lib/ads/__tests__/ads-sql.live.test.ts`                                                                                                                                                                  |
| L5. `ad_preferences` kept with no time limit                                        | Decided: kept until the person deletes it, because it is their own setting                                                                                                                 | Decision record                                                                                                                                                                                                                                                                                                                 |
| Note: links may point at `/api/*`                                                   | The contract and the catalogue table refuse API paths                                                                                                                                      | `packages/contracts/cloud-contracts/src/__tests__/ads.test.ts` with `ads-path-cases.json`; `apps/web/db/neon/ads-pilot-migration.test.ts`                                                                                                                                                                                       |
| Note: `/api/me` carries `ads.serving:false` for everyone once any definition exists | `/api/me` carries the key only when on (`routing-flags.ts`)                                                                                                                                | `apps/web/lib/ads/__tests__/flags.test.ts`                                                                                                                                                                                                                                                                                      |
| Note: one admin can create, review and approve                                      | Open; two-person review once staff roles exist                                                                                                                                             | none                                                                                                                                                                                                                                                                                                                            |

**Not covered by the review:** the voice save path and the full list of agent event types (it
relied on the spec), and parts of the operator, holdout, lexical and panel code (skimmed). It ran
no ads suite and no live app.

## Before switching on (outside this build)

- [ ] **The founder's open decisions** (the push question is closed, the work is merged):
  - plans (Free, or Free and Basic);
  - a no-ads Free option;
  - personalization (stays off unless decided);
  - who supplies paid ads;
  - the first region;
  - the launch threshold.
- [ ] **Public statements, rewritten with legal review:**
  - each page that says we run no advertising: privacy, India privacy, data use, cookies, FAQ,
    DPA and the mobile legal page. The review named `apps/web/app/privacy/page.tsx:324,514-515,1008,1567`,
    `apps/web/app/data-use/page.tsx:81` and the two FAQ answers at
    `apps/web/app/faq/page.tsx:55,63` (advertising, and which provider sees a chat);
  - the subprocessors list and `docs/architecture/RETENTION_MATRIX.md`, for the topic check and
    its data;
  - the policy-version archive entries and the notice the Terms require;
  - the cookie-consent test sentence;
  - the sale-and-share analysis in `docs/compliance/compliance-matrix.md`.
- [ ] **A data-protection assessment** for detecting sensitive topics in chats.
- [ ] **The owner's decision on cross-provider classification.** Until then, only turns served by
      the topic check's own provider can carry an ad. The local walk-through of 2026-12-08 showed
      what that means for fill: Free's default Auto resolves to the fast OpenAI model, the topic
      check runs on Anthropic only, so a default Free answer is never eligible and only answers on
      Anthropic's small model carry a card. Two ways out:
  - a topic check per serving provider (the same provider's fast model reads the turn, so the text
    reaches no new recipient). Each provider's check needs its own evaluation run, and the OpenAI
    one needs test spend that is not approved today;
  - classifying across providers, which gives chat text a second recipient and has to be said in
    the public statements above.
- [ ] **Two-person review of ads** (one admin drafts, another approves), once staff roles exist.
- [ ] **Counsel's view** on whether contextual first-party ads need consent, and an ads consent
      purpose if they do. Adding one changes the public consent centre.
- [ ] **A published ad policy** and the review routine for reports.
- [ ] **A held-out evaluation set for the classifier.** Version 2 was revised on the measured rows,
      so its pass is not an independent measurement. The held-out run needs spend approval and
      Claude models only.
- [ ] **A measured miss rate for the word list on earlier messages.** The topic check reads only
      the current turn, and a turn with no commercial cue never reaches it, so the last 12 user
      messages are guarded by the word list alone. A sensitive earlier message the list misses
      leaves a later commercial turn eligible. The 2026-12-08 review of the narrowed stems found
      22 such misses and they were added back, but the list was only checked by reading; the
      held-out set above needs multi-turn cases in every listed language, and the German and
      Russian prescription phrases need a fluent reader.
- [ ] **The cue lists measured for recall.** A turn reaches the topic check only when a cue word
      for an offered topic appears, and the walk-through saw a plain trip question ("a half-day walk
      in Lisbon") end as `no_intent`. Measure what the cue step drops on the held-out set before
      judging fill.
- [ ] **Real traffic data on the two cases this build leaves ineligible:**
  - a drafted tool call that never ran;
  - a durable run with a failed step.
- [ ] **The holdout experiment entry**, with dates, weights and guardrails (`check:experiments`).
      After it lands, walk through the card and every action in the running app and record the
      evidence.
- [ ] **The staff-roles mapping for the Ads panel** (`ads.view`, `ads.manage`). Today the routes
      admit any platform admin (`requirePlatformAdmin`).
- [ ] **Step-up authentication** on the admin ads routes, when the console gets it.
- [ ] **Editable caps in the console**, once the governed settings store lands. Until then the
      caps are environment keys.
- [ ] **An "Ads controls" entry in Settings navigation**, shown only while the account's
      `ads.serving` flag is on. Today `/settings/ads` is reached from the card's menu only. The
      entry needs a new key in the shared `SettingsNavKey` union
      (`packages/ui/ui/src/settings-nav.ts`), which every surface's settings switch reads, a
      flag-aware row in the web settings modal, and a `nav.ads` string in the 12 `ads.json` files.
- [ ] **Reviewed, approved house creatives** in the production catalogue, through the Ads panel.
- [ ] **Migration 0469 applied** to production by the founder (`--confirm-production`), before
      this code ships as intended. If the code ships first, erasure, the export and the controls
      gate still work; only the operator's catalogue fails until 0469 lands (README §7).
- [ ] **The kill switch tested** end to end, and the retention step seen deleting with a backlog of
      zero.
- [ ] **The phone app, store files and the Chrome extension** stay out, and still say what they
      say today.
