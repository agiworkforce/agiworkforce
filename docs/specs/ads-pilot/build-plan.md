# Ads pilot: build plan

Status: Waves 1 to 7 and the admin panel built on `feat/sponsored-cards-off` (head `11b8c5684f`); wave 8 (records and verification) open; every switch off
Owner: Web platform (ads module)
Last updated: 2026-12-08

The design is [README.md](README.md). Each wave had one writer per file and left the tree working
with every switch off. The branch is cut from main at `f32da557fa` and is not pushed. No wave ran
a production migration or a deploy. The only live model run was the classifier measurement
(wave 5).

## Waves

| Wave                            | What was built                                                                                                                                                                                                                                                                             | Commits                                          |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------ |
| 0. Design                       | This spec and the decision record                                                                                                                                                                                                                                                          | `b97501c09e`                                     |
| 1. Contract and ownership       | `packages/contracts/cloud-contracts/src/ads.ts` with tests, its index export and its `cloudModules` entry                                                                                                                                                                                  | `c23beed41c`                                     |
| 2. Tables and registries        | The 0469 migration and its down file, the `advertising` domain, the concept-registry dispositions and exemptions, db-isolation, erasure, the deletion manifest, export, the retention matrix and the migration-dependency allowlist                                                        | `4500430dad`, migration adjusted in `cb54dcc6c9` |
| 3a. Classifier                  | `apps/web/lib/ads/classifier/`, the `ads.classifier` prompt (`apps/web/lib/prompts/ads-classifier-prompt.ts`, manifest entry)                                                                                                                                                              | `2ab181436f`                                     |
| 3b. Server module and routes    | `apps/web/lib/ads/**`, `apps/web/app/api/ads/**`, the rate-limit keys, the server-only prefixes, the standing overrides, the environment keys, the ads retention inside `purge-temporary-chats`, and local seed creatives                                                                  | `cb54dcc6c9`                                     |
| 4. Link from chat               | `recordAdTurnFacts` on the JSON and stream paths, `memoryInContext` in the processor, the byte-for-byte and isolation tests                                                                                                                                                                | `e210c081f9`                                     |
| 4b. Continue and managed stream | Monotonic merge of a re-saved answer's facts; the managed agent stream records a plain chat turn                                                                                                                                                                                           | `5b2c287f62`                                     |
| 4c. Durable workflow            | The settle step records the route's own first leg, with tool and source facts from the run journal                                                                                                                                                                                         | `11b8c5684f`                                     |
| 5. Classifier evaluation        | `tools/evals/ads-classifier/` (rows, replay, live runner, recordings), the prompt-coverage entry, and prompt version 2. One live Claude run of 260 rows passed both gates (155 of 155 no-ad rows, 79 of 80 commercial topics)                                                              | `0333a65ffa`                                     |
| 5b. Promotion                   | `ads.classifier@2` promoted through internal and canary to stable on that run (routing policy versions 65 to 68)                                                                                                                                                                           | `78a3b44ea8`                                     |
| 6. Strings and card             | `SponsoredCard` in unified-chat, and the `ads` namespace in 12 locales                                                                                                                                                                                                                     | `e3cd501ac4`                                     |
| 7. Web client                   | `apps/web/features/ads/**` (slot, store, client, impressions, controls page body, controls access), `/settings/ads`, the bubble mount, the `'ads.serving'` flag type                                                                                                                       | `ce193d2a89`                                     |
| 9. Admin panel                  | The Ads panel in the operator console: switch state, the kill switch with a typed confirmation, the catalogue with review and approval, caps read-only with their source, and daily totals. Routes under `apps/web/app/api/admin/ads/`; server functions in `apps/web/lib/ads/operator.ts` | `7e4a8107dc`                                     |

### Wave 8: verification and records (open)

- **cross-platform-integration-engineer** writes the `ads` entry in
  `audit/ledger/feature-surface-map.json`:
  - **web:** `reach` through `apps/web/app/api/ads/decision/route.ts`, mounted in
    `MessageBubble.tsx`;
  - **desktop:** the hosted web app;
  - **mobile, cli, vscode, chrome and api:** `absent`, each with "never shows ads".
- **security-auditor** and **privacy-engineer** review, read-only:
  - the eligibility rule and the four recording paths;
  - the `ownedRows` exception, which runs a read while the switch is absent;
  - the admin routes;
  - the data path.
- **frontend-test-engineer** drives the local app:
  - with the switches absent, nothing is requested, and the ads routes and the page are not
    found;
  - with `ads.serving` opened for a seeded account but no holdout entry, the decision answers
    `none` and no classifier call is made;
  - the Ads panel shows the closed state.
- **The register writer** records the evidence (`pnpm evidence:record`) and applies the rows
  below.
- **Done:** "seen working" locally with the switches off and with the master open but no holdout
  entry; "tested" for the card, its actions and the on-state.

## Proposed register rows

- **Known flaws, Web: `WEB-ORIGIN-SURFACE-NEVER-SET-01`**, Low.
  - **Symptom:** `origin_surface` on `web_conversations` and `web_messages` is never written,
    because the 0240 trigger reads `request.surface` and no code sets it.
  - **Evidence:** `apps/web/db/neon/0240_resource_provenance_columns.sql:42-47` and
    `apps/web/lib/server/claimed-user-scope-db.ts:24-25`.
  - This is independent of ads.
- **Capability gaps:** "Ads eligibility on tool-using turns".
  - The server records that a tool ran but not which kind, so every tool turn, web search
    included, is ineligible.
  - Owner: product-analyst.

## Before switching on (outside this build)

- [ ] **The founder's open decisions:**
  - plans (Free, or Free and Basic);
  - a no-ads Free option;
  - personalization (stays off unless decided);
  - who supplies paid ads;
  - the first region;
  - the launch threshold;
  - whether and when this branch is pushed.
- [ ] **Public statements, rewritten with legal review:**
  - each page that says we run no advertising: privacy, India privacy, data use, cookies, FAQ,
    DPA and the mobile legal page;
  - the policy-version archive entries and the notice the Terms require;
  - the cookie-consent test sentence;
  - the sale-and-share analysis in `docs/compliance/compliance-matrix.md`.
- [ ] **Counsel's view** on whether contextual first-party ads need consent, and an ads consent
      purpose if they do. Adding one changes the public consent centre.
- [ ] **A published ad policy** and the review routine for reports.
- [ ] **A held-out evaluation set for the classifier.** Version 2 was revised on the measured rows,
      so its pass is not an independent measurement. The held-out run needs spend approval and
      Claude models only.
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
- [ ] **Reviewed, approved house creatives** in the production catalogue, through the Ads panel.
- [ ] **Migration 0469 applied** to production by the founder (`--confirm-production`) **before**
      this code ships. Without it, erasure stays open for retry and exports are partial
      (README §7).
- [ ] **The kill switch tested** end to end, and the retention step seen deleting.
- [ ] **The subprocessor record confirmed unchanged:** the classifier uses an existing provider
      route.
- [ ] **The phone app, store files and the Chrome extension** stay out, and still say what they
      say today.
