# Context window by plan: tasks

Status: W1 to W4 landed; follow-ups and register work open
Owner: Platform lead
Last updated: 2026-12-12

Checked 2026-12-12 against origin/main. W1 to W4 and the mobile card landed in `2367038940`
(`feat(chat): per-plan context window caps with a context-full card and new chat with summary`) and
`1e9140ac88` (free chat follows the model's price step, card from 80%). Evidence by wave:

- W1: `chatContext` in `packages/contracts/types/src/billing-catalog.ts:614`,
  `CONTEXT_WINDOW_FULL_CODE` at `:1259`, `packages/contracts/types/src/chat-context-budget.ts`,
  `ContextWindowFullDetailsSchema` in `packages/contracts/cloud-contracts/src/conversations.ts:334`.
- W2: `apps/web/db/neon/0464_conversation_continuation.sql` with its down file and migration test.
- W3: `apps/web/app/api/chat/conversations/[id]/continuations/route.ts`,
  `apps/web/app/api/llm/v1/chat/completions/lib/conversation-continuation.ts`,
  `context-compaction.ts`, `context-window.ts`, and the export change in `apps/web/app/api/user/export/route.ts`.
- W4: `packages/ui/unified-chat/src/components/ContextWindowFullCard.tsx`, `ContinuedFromHeader.tsx`,
  `apps/web/features/chat/components/ContextWindowFullNotice.tsx`.
- Not checked: the runtime acceptance run on localhost (W4 "Runtime check"); the only runtime records
  found are `S81.12` rows in `audit/ledger/verification-records.jsonl` (2026-12-05, before the commits above).
- Open: Chrome, VS Code and CLI show no context-full handling (no `context_window_full` in
  `apps/extension/src`, `apps/extension-vscode/src`, `apps/cli/src`), and no `CONTEXT-FULL-*` row exists
  in `audit/registers/known-flaws.md` or `audit/ledger/feature-surface-map.json`.

The work runs in lane order: contract first, then each consumer lane, then the generated mirrors.
Each wave reports before the next starts.

## W1 contracts-types (llm-engineer) (done, `2367038940`)

- **Plan caps.** Add `chatContext` to `BillingPlanProductLimits`, with the values in spec R1.
- **Resolver.** Add `packages/contracts/types/src/chat-context-budget.ts`:
  - `resolveChatContextBudget`, its headroom ratio, and `contextBudgetTokens` with the reserve
    constants moved from the web composer;
  - re-export from the package entrypoint;
  - point `getPlanContextWindowTokens` at the cap.
- **Error code.** Add `CONTEXT_WINDOW_FULL_CODE` and `isContextWindowFullCode`. Do not add the
  code to `MANAGED_QUOTA_BLOCKS` (spec R4). Add it to `error-taxonomy.json` under `entitlement`.
- **Cloud contracts.** In `cloud-contracts/src/conversations.ts`:
  - `ContextWindowFullDetailsSchema`;
  - `ManagedCloudCreateConversationContinuationRequestSchema` and its response schema;
  - `managedCloudConversationContinuationsPath`;
  - the optional `continued_from` and `continuation_summary` on the wire schema;
  - the same field in the `sync.ts` projection.
- **Tests:**
  - the property test over plans and reachable models (acceptance 2);
  - the resolver unit tests: model-bound, plan-bound and threshold-bound;
  - the schema round-trips;
  - a test that `classifyManagedQuotaErrorCode` returns null for the new code.
- **Guards:** `check:boundaries`, `check:dependency-direction`, `check:hardcoded-arrays`,
  `check:model-id-literals`, `check:concept-registry`.

## W2 database-compliance (database-engineer) (done, `2367038940`; applied locally only)

- Write `0464_conversation_continuation.sql` and its down file from `plan.md`.
- Add a migration test in the style of the existing `*-migration.test.ts`, and add 0464 to the
  down-migration test.
- Apply it locally only.
- **Guards:** `check:rls-boundary`, `check:db-isolation`.

## W3 web-api-billing (backend-engineer, with llm-engineer for the compaction module) (done, `2367038940`, `1e9140ac88`)

- **Callers.** Point every caller in spec R1 at the resolver.
- **Admission.** Add the order of checks and the zero-cost refusal in `request-processor.ts`, plus
  the tool-loop per-step budget.
- **Continuation.**
  - The continuation entry point in `context-compaction.ts`.
  - The continuation route.
  - Injecting `continuation_summary` at assembly.
  - The live `continued_from` on reads and in sync.
  - `continuation_summary` in the data export.
- **Registry.** Add the route to the conversation concept's `mutators` in `concept-registry.json`.
  This edit is granted to this package.
- **Tests:**
  - a capped Free turn makes no provider call and writes no usage row;
  - `message_too_long` keeps precedence;
  - paid compaction starts at the cap and stays under the threshold;
  - continuation idempotency, covering a replay with a row, a replay without one, a turn in
    progress and a conflict;
  - a duplicate `requestId` on the Free path (`beginFreeTrialRequest`), which has not been read;
  - an insert failure after the summary, where the person is not charged;
  - the schema-ready guard against a database without 0464;
  - a Free request with no conversation id, which is trimmed and not refused;
  - a temporary source is refused;
  - a deleted source resolves to null;
  - fencing and the untrusted flag;
  - export and erasure.
- **Evidence.** Run `pnpm evidence:affected` and recheck what it lists.

## W4 web-ui (web-frontend-engineer, design via product-design-engineer) (code done, `2367038940`; runtime check not recorded)

- **Card.** Build the card in `packages/ui/unified-chat`, with the copy from spec R2 and the
  `useNewChat` wiring to the continuation (`features/chat/hooks/use-new-chat.ts`,
  `WebChatPage.tsx`).
- **Continuation chat.** Show the header with its link and the Summary disclosure. Carry the
  draft. Read the code in `turn-error-notice.ts`.
- **Runtime check.** On localhost, with seeded Free and Premium accounts, run acceptance 3, 5, 6, 7,
  9, 12 and 13. Measure Free's fixed overhead on turn one. Do not click Upgrade through to checkout.

## Follow-up rows (one per surface, each recorded in the feature-surface map until closed)

- CONTEXT-FULL-MOBILE-01: mobile-engineer (card and continuation landed in `2367038940`; sync link and simulator check remain).
- CONTEXT-FULL-CHROME-01: chrome-extension-engineer.
- CONTEXT-FULL-VSCODE-01: vscode-extension-engineer.
- CONTEXT-FULL-CLI-01: cli-engineer.

Each row's scope is in spec R5.

## After W4 (register writer)

- **Known flaws.** Add a row for the silent Free overflow and close it in the W3/W4 commit.
- **Ledger S81.12.** Mark it implemented once the evidence is recorded.
- **Surface map.** Record the four follow-up rows in `audit/ledger/feature-surface-map.json`.
- **Knowledge base.** Update `knowledge-base/40-systems/` for the context pipeline.
