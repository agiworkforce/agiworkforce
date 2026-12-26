---
id: "F062-11"
type: "feature"
title: "Comparison sources, cost, rerun and save"
aliases: ["Combined-source inspection", "Comparison-cost estimate", "Rerun one participant", "Save comparison", "Chat with <model> button", "S62.24", "S62.25", "S62.27", "S62.28"]
area: "62 Multi-agent and multi-model interfaces"
available_on: ["web", "desktop", "mobile", "cli", "vscode", "chrome"]
implementation: {web: "partial", desktop: "partial", mobile: "partial", cli: "partial", vscode: "partial", chrome: "partial"}
verification: {web: "not seen by a person", desktop: "not seen by a person", mobile: "not seen by a person", cli: "not seen by a person", vscode: "not seen by a person", chrome: "not seen by a person"}
requirement_items: ["S62.24", "S62.25", "S62.27", "S62.28"]
depends_on: ["F062-09", "F062-10", "surface:web", "surface:mobile", "mode:cloud", "SYS-subscriptions-entitlements-and-usage", "SYS-model-catalog-and-routing", "SYS-sync-and-continuity", "SYS-data-model-and-migrations", "SYS-files-artifacts-and-storage", "F062-12"]
basis: "code inspection"
second_reader: "not sampled: statements are code readings that nobody has re-checked"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
corrected_on: "2026-12-26"
---
# F062-11 Comparison sources, cost, rerun and save

Built in part, by Council (F062-12): an estimate before the start, one list of sources in the web report, and an answer and report that stay with the chat. Rerunning one participant is not built anywhere. The separate compare screens still have none of the four: web compare keeps results only in page memory and says each answer counts as a message on the plan.

Area: [62. Multi-agent and multi-model interfaces](README.md). Requirement items: [S62.24](../../10-requirements/capabilities/062-multi-agent-and-multi-model-interfaces.md#s6224), [S62.25](../../10-requirements/capabilities/062-multi-agent-and-multi-model-interfaces.md#s6225), [S62.27](../../10-requirements/capabilities/062-multi-agent-and-multi-model-interfaces.md#s6227), [S62.28](../../10-requirements/capabilities/062-multi-agent-and-multi-model-interfaces.md#s6228).

## Status

Two separate questions: is the code there, and has a person seen it work. "Seen working" comes only from results of real runs recorded in the project's ledger.

| App | In the code: this page's reading, 2026-11-24, corrected 2026-12-26 | In the code: ledger audit, 2026-09-26 and later updates | Seen working by a person |
|---|---|---|---|
| Web | partly built | partly built | not seen by a person |
| Desktop | partly built | partly built | not seen by a person |
| Mobile | partly built | partly built | not seen by a person |
| CLI | partly built | partly built | not seen by a person |
| VS Code | partly built | partly built | not seen by a person |
| Chrome | partly built | partly built | not seen by a person |

The first column was derived from this page's text by a second, cheaper pass and has not been validated item by item; the ledger column is the project's own record. Neither is a test result.

## 1. Purpose and user value

**What it does.** Lets a person see what a run is expected to use before it starts, read the sources, and open the result again later. Running a single model again is not built.

**Why it exists.** Ledger items S62.24 (sources), S62.25 (cost estimate), S62.27 (rerun one), S62.28 (save). Inference cost is a first-class design constraint (doc: AGENTS.md section 7).

**Who uses it.** People who start a council. People using the compare screens on web and mobile have none of it.

**Problems it solves**

- Not knowing what a comparison will cost.
- Losing a comparison on reload.
- Rerunning all models because one failed.

**Use cases**

- See what a council usually uses and where it stops before sending.
- Open the sources of a finished council.
- Open the chat tomorrow and read the answer and the report again.
- Not possible yet: run one failed or weak participant again.

## 2. User experience

**Where to find it**

- Council: the estimate in the setup, the sources in the report, the answer in the chat it was asked in (F062-12).
- Web /models/compare: the hint under the prompt and the 'Chat with <model>' and 'Copy the answer from <model>' buttons on each finished panel (apps/web/features/models/components/CompareAnswersPage.tsx:333-336, :455-480).
- Mobile Compare Models: per-answer 'Report this answer' flag and stats only (apps/mobile/src/features/compare/index.tsx:589-640).
- No sources, cost estimate, rerun or save control on the compare screens.

**Before you start**

- Same as F062-12 for Council and F062-09 for the compare screens.

**Screens and controls**

- Web hint: 'Each answer counts as a message on your plan. Not saved to chats; memory stays off.' plus the concurrency note when the plan limit is below the number of slots.
- Web footer per panel: timing text, copy icon, 'Chat with <model>'.
- Mobile: ttft, approximate tokens, total time chips.

**Journey**

1. Run a comparison (F062-09).
2. Read the hint to learn it is a plan message and is not saved.
3. Optionally press 'Chat with <model>' to open /chat with that model selected, or copy the text.
4. Reload or leave: the comparison is gone.

**What the person sees and gets**

- Toasts 'Answer copied' / 'Could not copy the answer' (web).
- No cost figure anywhere in compare. Council states a share of the week, or credits where bought credits pay.

**Settings**

- none found in the code.

## 3. Current implementation

From reading the code. Not a test result.

**Working in the code**

- Council prices the chosen seats before the start and states the usual use and the limit it stops at (apps/web/lib/council/estimate.ts; apps/web/features/council/components/CouncilSetup.tsx).
- Council lists the sources all agents used once, in the web report (apps/web/features/council/components/CouncilFindingsView.tsx).
- A council's answer is a message in the chat, and its report is read again from the server (apps/web/lib/council/finish.ts).
- Web compare states the plan-message cost and that nothing is saved (apps/web/features/models/components/CompareAnswersPage.tsx:333-336).
- Web 'Chat with <model>' records the model as recent, selects it and routes to /chat; the prompt is not carried over (apps/web/features/models/components/CompareAnswersPage.tsx:203-210).
- Web copy answer button (apps/web/features/models/components/CompareAnswersPage.tsx:408-440).
- Mobile per-answer report flow (apps/mobile/src/features/compare/index.tsx:606-626).
- The comparison is kept only in React state; unmounting aborts requests (apps/web/features/models/lib/use-compare-answers.ts:168-169).

**Incomplete**

- Council's sources do not say which agent used which.
- The phone, VS Code and Chrome reports list the sources too, though the ledger still counts S62.24 as missing there (see ledger corrections); the CLI report lists none (apps/cli/src/cloud/council/render.rs).
- Web compare shows plan-message language but no number or dollar estimate.
- Web: 'Chat with <model>' does not carry the compared prompt or answer into the chat [inferred from chatWith code].

**Present but disconnected or switched off**

- none found in the code.

**Not available**

- Rerun of one participant, on every app. Continuing a council makes what is missing again, not a chosen agent (apps/web/lib/council/carry.ts).
- On the compare screens: sources (requests turn tools and web search off, apps/web/features/models/lib/compare-answer-stream.ts:146-150), a cost estimate, and saving.

## 4. Required behaviour

**Established requirements**

- The user can inspect the combined sources all participants used. (source: S62.24)
- Before running a comparison the user sees its estimated cost. (source: S62.25)
- The user can rerun a single participant without rerunning the whole comparison. (source: S62.27)
- The user can save a comparison and reopen it later. (source: S62.28)
- Inference cost is a first-class design constraint. (source: doc: AGENTS.md section 7)
- Rates and quotas are configuration, not constants. (source: doc: AGENTS.md section 8)

**Acceptance criteria**

1. Before sending, a cost estimate for the chosen models appears and matches the plan's metering.
2. After a run, a rerun control on one panel re-requests only that model and keeps the others.
3. A saved comparison appears in a list and reopens with the same prompt and answers after reload.
4. Sources, when produced, are shown merged and attributed to each model.
5. Leaving and returning to the page does not lose a saved comparison.
6. Deleting a saved comparison removes it and asks first (AGENTS.md section 9).
7. Local mode never uploads a saved comparison.

**Inferred requirements** (not stated anywhere; reasoned from the code or from competitor parity)

- A saved comparison is user data and needs an owner, retention rule and sync decision [inferred from SYS-sync-and-continuity].
- Estimate depends on token pricing from the model catalog, not hardcoded values [inferred from AGENTS.md section 4].

**Proposed improvements** (suggestions, not requirements)

- [proposed] Store compare runs in a table scoped to the user, with an 'Archive' action rather than hard delete.
- [proposed] Add 'Retry this model' on failed panels first, as it is the smallest change.
- [proposed] Turn on search for compare only when the plan allows and show merged sources.

## 5. Implementation map

| Kind | Name | Path | Role |
|---|---|---|---|
| service | council estimate | `apps/web/lib/council/estimate.ts` | Usual use and limit of a council before it starts. |
| component | CouncilEstimateSummary | `apps/web/features/council/components/CouncilEstimateSummary.tsx` | Shows the estimate on the web. |
| component | CouncilFindingsView | `apps/web/features/council/components/CouncilFindingsView.tsx` | Sources of a council. |
| component | CompareAnswersPage hint text | `apps/web/features/models/components/CompareAnswersPage.tsx:333` | States cost-as-message and not-saved. |
| component | AnswerPanel (copy, Chat with) | `apps/web/features/models/components/CompareAnswersPage.tsx:332` | Per-panel footer actions. |
| hook | useCompareAnswers | `apps/web/features/models/lib/use-compare-answers.ts` | In-memory run state; where rerun or save would hook in. |
| service | streamCompareAnswer request body | `apps/web/features/models/lib/compare-answer-stream.ts:140` | tool_choice none, memory off, connectors off. |
| service | chatWith | `apps/web/features/models/components/CompareAnswersPage.tsx:203` | Opens /chat with the model. |
| screen | Mobile CompareScreen | `apps/mobile/src/features/compare/index.tsx` | State in memory; reset on account or plan change. |
| component | Mobile ResponsePanel stats + report | `apps/mobile/src/features/compare/index.tsx:560` | ttft, tokens, duration, report flag. |
| service | mobile streamChat request body | `apps/mobile/src/features/compare/index.tsx:277` | tool_choice none, memory_enabled false, connector tools off. |
| service | getPlanMaxConcurrentTurns / billing catalog | `packages/contracts/types/src/billing-catalog.ts:792` | Plan limit data a cost or concurrency note reads. |
| endpoint | GET /api/models/catalogue | `apps/web/app/api/models/catalogue/route.ts` | Would provide model price data [inferred, price fields not checked]. |
| service | cost_ledger::record_side_request | `apps/cli/src/cost_ledger.rs` | CLI side-request cost recording, nearest cost code. |
| endpoint | POST /api/llm/v1/chat/completions | `apps/web/app/api/llm/v1/chat/completions/route.ts` | Each answer is one managed turn counted by the plan. |
| test | Mobile compare tests | `apps/mobile/__tests__/CompareAnswerReport.test.tsx` | Report control. |
| service | createManagedChatIdempotencyKey purpose 'compare' | `apps/web/features/models/lib/compare-answer-stream.ts:122` | Idempotency per answer request. |

## 6. Execution and data flow

| Step | Runs on | Source |
|---|---|---|
| Council prices the seats and answers with the usual use and the limit before anything starts. | our servers | apps/web/app/api/council/estimate/route.ts |
| In a comparison, each model request goes to the managed completions endpoint with no tools. | our servers | apps/web/features/models/lib/compare-answer-stream.ts:128-152 |
| Answers stream into React state; nothing is written to storage. | device | apps/web/features/models/lib/use-compare-answers.ts:67-110 |
| 'Chat with <model>' sets the selected model in a client store and navigates to /chat. | device | apps/web/features/models/components/CompareAnswersPage.tsx:203-210 |

**Data**

| What | Stored in | Synced | Kept or deleted |
|---|---|---|---|
| Answer and report of a council | the chat and the council tables (migration 0489) | server | kept until the run is deleted |
| Prompt, answers, timings of a comparison | React state only | no | lost on leaving or reloading |
| Usage of each answer | server usage accounting [details unknown] | server | unknown |

**Models and providers.** Whichever catalogue models were chosen. In compare, search and tools are off, so it has no sources.

## 7. Access and usage rules

| Rule | What the code does |
|---|---|
| Account | Same as F062-12 and F062-09. |
| Permissions | none found in the code. |
| Subscription | Council is in every paid plan. In compare each answer counts as a message on the plan (apps/web/features/models/components/CompareAnswersPage.tsx:333). |
| Limits and metering | Council stops at a limit stated before the start. Compare: concurrency by plan; no estimate shown. |
| Feature flags | none found in the code. |
| Model compatibility | Text only. |
| Provider restrictions | none found in the code. |
| Local mode | Council runs in the cloud. Mobile Local: compare refused, so nothing to save or estimate. |

## 8. States and edge cases

| State | Behaviour | Source |
|---|---|---|
| Reload or navigate away | A comparison is lost and its requests are aborted. A council goes on and is read again. | apps/web/features/models/lib/use-compare-answers.ts:168-169; apps/web/features/council/stores/council-run-store.ts |
| A model without a price | Council gives no figure rather than a wrong one. | apps/web/lib/council/estimate.ts |
| Failed model | Panel shows error; user must send again for all models. | apps/web/features/models/lib/use-compare-answers.ts:150-160 |
| Copy failure | Toast 'Could not copy the answer'. | apps/web/features/models/components/CompareAnswersPage.tsx:331-335 |
| Offline / retry / cancel | Cancel is Stop; retry per panel not handled in the code. | apps/web/features/models/lib/use-compare-answers.ts:73-85 |
| Accessibility | Buttons have labels naming the model. | apps/web/features/models/components/CompareAnswersPage.tsx:415-420 |

## 9. Verification

What has actually been seen by a person is in the Status table above. This section lists what exists to check with.

**Existing tests**

- `apps/web/lib/council/__tests__/cost.test.ts`: Council estimate, limit and charges.
- `apps/mobile/__tests__/CompareAnswerReport.test.tsx`: Report control on finished answers.
- `apps/mobile/__tests__/CompareAccountIsolation.test.tsx`: Results cleared when account or plan changes (no saving).
- `apps/web/features/models/lib/compare-answer-stream.test.ts`: Stream parsing only.

**Test scenarios**

- **Not saved on reload**
  1. Run a web comparison.
  2. Reload /models/compare.
  - Expected: Panels are gone; the hint still says answers are not saved.
- **Chat with a model**
  1. Finish a comparison.
  2. Press 'Chat with <model>'.
  - Expected: /chat opens with that model selected; compared prompt is not in the chat.
- **No sources**
  1. Ask a question needing current facts in compare.
  - Expected: No source list appears in any panel.
- **No estimate**
  1. Open compare, pick three models, type a prompt.
  - Expected: Only the hint text; no cost figure.
- **No rerun**
  1. Cause one model to fail.
  2. Look for a rerun button on that panel.
  - Expected: No such button.

**Where to look when it fails**

- Network tab for one POST per model.
- Hint text constant in CompareAnswersPage.tsx. Council: see F062-12.

**Hands-on test plans**

- Web: [70-qa/test-plans/web/062-multi-agent-and-multi-model-interfaces.md](../../70-qa/test-plans/web/062-multi-agent-and-multi-model-interfaces.md)
- Desktop: [70-qa/test-plans/desktop/062-multi-agent-and-multi-model-interfaces.md](../../70-qa/test-plans/desktop/062-multi-agent-and-multi-model-interfaces.md)
- Mobile: [70-qa/test-plans/mobile/062-multi-agent-and-multi-model-interfaces.md](../../70-qa/test-plans/mobile/062-multi-agent-and-multi-model-interfaces.md)
- CLI: [70-qa/test-plans/cli/062-multi-agent-and-multi-model-interfaces.md](../../70-qa/test-plans/cli/062-multi-agent-and-multi-model-interfaces.md)
- VS Code: [70-qa/test-plans/vscode/062-multi-agent-and-multi-model-interfaces.md](../../70-qa/test-plans/vscode/062-multi-agent-and-multi-model-interfaces.md)
- Chrome: [70-qa/test-plans/chrome/062-multi-agent-and-multi-model-interfaces.md](../../70-qa/test-plans/chrome/062-multi-agent-and-multi-model-interfaces.md)

## 10. Gaps and dependencies

- **No sources in a comparison.** Affects: Web, mobile compare.. Evidence: Tools off in compare requests.. Work needed: Decide whether compare may use search.
- **No cost estimate in a comparison.** Affects: Web, mobile compare.. Evidence: Only hint text exists.. Work needed: Reuse the council estimate for the chosen models.
- **No rerun of one participant.** Affects: Council on every app; web and mobile compare.. Evidence: useCompareAnswers has start and stop only; no council action asks one agent again (packages/contracts/cloud-contracts/src/council.ts).. Work needed: Add a rerun of one responder, and say what is decided again because of it.
- **Comparisons are not saved.** Affects: Web, mobile compare.. Evidence: State only in memory.. Work needed: Add storage, or point people who want to keep a result to Council.
- **'Chat with' drops the prompt.** Affects: Web.. Evidence: chatWith only selects a model.. Work needed: Optionally seed the new chat with the prompt.

**Depends on**

- F062-09
- F062-10
- surface:web
- surface:mobile
- mode:cloud
- SYS-subscriptions-entitlements-and-usage
- SYS-model-catalog-and-routing
- SYS-sync-and-continuity
- SYS-data-model-and-migrations
- SYS-files-artifacts-and-storage
- F062-12

## Unknown

- Whether the managed route records compare answers in usage history.
- Whether tool_choice none could be relaxed for sources without breaking the plan rules.
