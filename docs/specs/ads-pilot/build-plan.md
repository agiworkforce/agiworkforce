# Ads pilot: build plan

Status: Plan; no wave started
Owner: Web platform (ads module)
Last updated: 2026-12-08

The design is [README.md](README.md). Each wave has one writer per file, leaves the tree building
and green with every switch off, and ends with the checks listed under it. The checks run through
`scripts/dev/light-job.sh` or `scripts/dev/heavy-job.sh` (AGENTS.md §12). No wave runs a live model
call, a production migration or a deploy. The coordinator names each wave's register writer.

## Waves

### Wave 1: ownership and contract

- **principal-software-architect** writes the `advertising` domain:
  - `packages/contracts/types/src/domain-registry.json`, with no tables yet;
  - `PRODUCT_DOMAINS` in `packages/contracts/types/src/domain-registry.ts`.
- **api-integration-engineer** (lane `contracts-types`) writes the contract:
  - `packages/contracts/cloud-contracts/src/ads.ts` and its test;
  - the `index.ts` export;
  - with an explicit grant, the one `cloudModules` entry in
    `scripts/check-cloud-contract-ownership.mjs`.
- **Done:** the schemas in README §5 exist and nothing imports them.
- **Checks:**
  - the cloud-contracts tests;
  - `check:cloud-contract-ownership`, `check:domain-ownership` and `check:boundaries`.

### Wave 2: tables and registries

- **database-engineer** writes the tables:
  - `apps/web/db/neon/0469_ads_pilot.sql` and `down/0469_ads_pilot.down.sql`;
  - `scripts/lib/db-isolation-tables.mjs`.
- **principal-software-architect** writes the registries:
  - the table claims in `domain-registry.json`;
  - `tableDispositions` and `columnExemptions` in
    `packages/contracts/types/src/concept-registry.json`.
- **privacy-engineer** writes the data-rights entries:
  - `apps/web/lib/server/account-erasure.ts`;
  - `apps/web/lib/services/deletion-manifest.ts`;
  - the export sections in `apps/web/app/api/user/export/route.ts`;
  - `docs/architecture/RETENTION_MATRIX.md`.
- **Done:**
  - the six tables exist locally, each with row security, a down file and an owner;
  - erasure, deletion and export cover the four per-user tables.
- **Checks:**
  - `check:neon-migrations`, `check:db-isolation` and `check:concept-registry`;
  - `check:domain-ownership` and `check:retention-graph`;
  - the erasure, deletion-manifest and export tests;
  - the migration applied to a local database only.

### Wave 3: server module and routes (nothing wired into chat)

- **backend-engineer** writes the server module and routes:
  - `apps/web/lib/ads/**`: availability, flag definitions, eligibility, the provider interface
    and house provider, classifier client, caps config, cap counting, the metrics rollup, the
    sensitive-terms list, and the isolation test;
  - `apps/web/app/api/ads/**` and `apps/web/app/api/cron/purge-ad-data/**`, with their tests;
  - the keys in `apps/web/lib/rate-limit.ts`;
  - the prefixes in `apps/web/lib/feature-flags/routing-flags.ts`;
  - the standing override in `apps/web/lib/feature-flags/flag-admin-service.ts`;
  - the keys in `apps/web/lib/validate-env.ts`;
  - with a grant, the route ratchet files and `scripts/config/rls-boundary-allowlist.json`.
- **llm-engineer** writes the `ads.classifier` prompt:
  - `apps/web/lib/prompts/prompt-manifest.ts`;
  - `apps/web/lib/prompts/published-prompt-versions.json`.
- **devops-engineer** registers the cron:
  - root `vercel.json`;
  - `apps/web/app/api/cron/deployable-components.json`.
- **Done:**
  - every route is 404 with the switch absent or killed;
  - with the switch on for a seeded local account, the decision route returns `none` or an ad
    from a seeded fixture. The classifier is mocked in tests, and no live model call is made.
- **Checks:**
  - the new tests, including the README §1 table;
  - `check:route-tests`, `check:route-observability`, `check:route-shared-contracts` and
    `check:route-account-gate`;
  - `check:auth-surface`, `check:edge-middleware` and `check:admin-route-guards`;
  - `check:rls-boundary`, `check:db-isolation` and `check:config-keys`;
  - `check:model-id-literals`, `check:security-egress-inventory` and `check:hardcoded-endpoints`;
  - the cron registration test and the prompt-manifest tests.

### Wave 4: the link from chat

- **backend-engineer** writes the chat-side changes, all in
  `apps/web/app/api/llm/v1/chat/completions/lib/`:
  - `assistant-turn-persistence.ts`: widen `AssistantTurnOrigin`, add the optional
    `recordAdTurnFacts` parameter and the deferred recorder call;
  - `response-builder.ts` and `stream-transform.ts`: one line each, passing
    `recordAdTurnFacts: true`;
  - `request-processor.ts`: the `memoryInContext` field, set where the memory prompt is applied
    (`:5554-5556`).
    No other file under `apps/web/app/api/llm/**` changes.
- **Done:**
  - with the switch absent, the recorder writes nothing;
  - with the switch on, one row per saved answer, each fact matching README §2;
  - the chat byte-for-byte test passes with the switch absent and on.
- **Checks:**
  - the completions tests that touch persistence, and the new byte-for-byte test;
  - the isolation test;
  - `pnpm evidence:affected` for the two files, and the tests it names.

### Wave 5: classifier evaluation

- **ai-evaluation-engineer** writes the evaluation set:
  - `tools/evals/ads-classifier/**`;
  - the coverage entry in `tools/evals/prompt-coverage.json`.
- **Done:**
  - the labelled set of README §8 exists;
  - the offline replay runs in CI against recorded outputs;
  - the live runner accepts only the Claude slot. One live run is part of this build (README §8);
    the prompt is promoted to `stable` only with that measured result.
- **Checks:** the eval tool's own tests and the prompt-coverage test.

### Wave 6: strings and the card

- **localization-specialist** writes the `ads` namespace:
  - `packages/ui/i18n/locales/*/ads.json`, in 12 locales;
  - the registration in `packages/ui/i18n/src/languages.ts`, `resources.ts` and `en.ts`.
- **cross-platform-integration-engineer** writes the card:
  - `packages/ui/unified-chat/src/components/SponsoredCard.tsx`, its export and its test.
- **Done:** the card renders from plain props in every state, and every notice fits one line.
- **Checks:**
  - `check:i18n-parity`;
  - the unified-chat tests and lint;
  - `check:css-tokens`.

### Wave 7: web client

- **web-frontend-engineer** writes the web client:
  - `apps/web/features/ads/**`: the slot, the memory store, the actions, the controls page body
    and their tests;
  - `apps/web/app/settings/ads/page.tsx`;
  - the `'ads.serving'` key in the web `FeatureFlags` interface
    (`apps/web/shared/stores/web-auth-store.ts:48-52`);
  - one import and one mount line in `apps/web/features/chat/components/messages/MessageBubble.tsx`.
  - No edit to `useChatStream.ts` or any `chat.json`.
- **Done:**
  - flag off: no request and the page is not found, seen in the running local app;
  - flag on, in component tests with an injected experiment definition: the card appears once
    under a freshly finished answer, never under history;
  - hide, report, why, ask and the controls page all work in those tests;
  - metadata, the next request, share and export are unchanged (README §3);
  - the cookies storage-table test passes unchanged.
- **Checks:**
  - the web tests for `features/ads` and the bubble;
  - `apps/web/app/cookies/device-storage-table.test.ts` and `CookieConsent.test.tsx`;
  - `check:policy-versions` and `check:privacy-claims`;
  - the a11y audit on the card and the page.

### Wave 8: verification and records

- **frontend-test-engineer** drives the local app, one surface at a time:
  - with the switches absent, confirm that nothing is requested and that the ads routes and the
    page are not found;
  - with `ads.serving` on for a seeded account but no experiment entry, confirm that the decision
    route answers `none` and that no classifier call is made.
    The card itself cannot appear in a running app until the holdout entry exists (README §6).
- **cross-platform-integration-engineer** writes the `ads` entry in
  `audit/ledger/feature-surface-map.json`.
- **security-auditor** and **privacy-engineer** review the eligibility rule, the isolation and the
  data path, read-only.
- **The register writer** applies the rows below and records evidence (`pnpm evidence:record`,
  method runtime, local).
- **Done:** "seen working" locally with the switches off and with the master on but no
  experiment entry; "tested" for the card and its actions.

### Wave 9: ads in the admin console (added 2026-12-08, by the founder's instruction)

The founder wants ads controlled from the admin dashboard. This replaces "there is no admin screen
in this build" (README §9) and "caps are environment keys only" (README §11).

- **web-platform-engineer** writes the panel and its routes:
  - `apps/web/features/admin/components/AdsPanel.tsx` and its test, mounted in the existing
    console page;
  - `apps/web/app/api/admin/ads/**`, behind the existing platform-admin gate, calling the operator
    functions wave 3 left in `apps/web/lib/ads`.
- **What the panel does:**
  - shows each ads switch and its targeting (plans, surfaces, countries, rollout share) and links
    to the flag editor that already owns changing them;
  - the kill switch, with a confirmation that names the consequence;
  - the house-ad catalogue: create, review, approve and pause, with the reviewer recorded;
  - the caps and deadlines, changed through the governed runtime configuration, within bounds;
  - daily totals per arm from `ad_metrics_daily`.
- **Rules:** every change goes through `useConfirmAction`, is audited the way other console
  changes are, and is refused for anyone but a platform admin. When staff roles land (a separate
  branch), the panel maps onto the capabilities `ads.view` and `ads.manage`.
- **Done:** on a local build, a platform admin can approve a seeded creative, change a cap, flip
  the kill switch and see totals; a non-admin gets not-found.
- **Checks:** the panel and route tests; `check:admin-route-guards`; the route ratchets.

## Proposed register rows

- **Known flaws, Web: `WEB-ORIGIN-SURFACE-NEVER-SET-01`**, Low.
  - **Symptom:** `origin_surface` on `web_conversations` and `web_messages` is never written,
    because the 0240 trigger reads `request.surface` and no code sets it.
  - **Evidence:** `apps/web/db/neon/0240_resource_provenance_columns.sql:42-47` and
    `apps/web/lib/server/claimed-user-scope-db.ts:24-25`.
  - This is independent of ads. The ads pilot does not rely on the column.
- **Capability gaps:** "Ads eligibility on tool-using turns".
  - The server records that a tool ran (`toolExecutionObserved`) but not which kind, so the
    pilot treats every tool turn, web search included, as ineligible.
  - Closing it needs per-category tool facts on `ProcessedRequest`.
  - Owner: product-analyst.

## Before switching on (outside this build)

- [ ] **The founder's open decisions.** Plans (Free, or Free and Basic); a no-ads Free option;
      personalization (stays off unless decided); who supplies paid ads; the first region; the
      launch threshold; and whether and when this branch is pushed.
- [ ] **Public statements, rewritten with legal review.** Each page that says we run no
      advertising (privacy, India privacy, data use, cookies, FAQ, DPA and the mobile legal page),
      the policy-version archive entries and the notice the Terms require. The cookie-consent
      test sentence. The sale-and-share analysis in `docs/compliance/compliance-matrix.md`.
- [ ] **A published ad policy** and the review routine for reports.
- [ ] **The classifier's live evaluation** on the Claude slot, with spend approval, passing the
      README §8 gate.
- [ ] **The holdout experiment entry**, with dates, weights and guardrails
      (`check:experiments`). After it lands, walk through the card and every action in the
      running app and record the evidence.
- [ ] **Counsel's view** on whether contextual first-party ads need consent, and an ads consent
      purpose if they do (it changes the public consent centre).
- [ ] **Reviewed, approved house creatives** in the production catalogue (a founder action).
- [ ] **The 0469 migration applied** to production by the founder (`--confirm-production`).
- [ ] **The kill switch tested** end to end, and the purge cron seen deleting.
- [ ] **The subprocessor record confirmed unchanged:** the classifier uses existing providers.
- [ ] **The phone app, store files and the Chrome extension** stay out, and still say what they
      say today.
