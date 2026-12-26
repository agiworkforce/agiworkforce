---
id: "F062-10"
type: "feature"
title: "Synthesis, agreement and unique findings"
aliases: ["Synthesis answer", "Agreement and disagreement display", "Unique findings per model", "S62.21", "S62.22", "S62.23"]
area: "62 Multi-agent and multi-model interfaces"
available_on: ["web", "desktop", "mobile", "cli", "vscode", "chrome"]
implementation: {web: "partial", desktop: "partial", mobile: "partial", cli: "partial", vscode: "partial", chrome: "partial"}
verification: {web: "not seen by a person", desktop: "not seen by a person", mobile: "not seen by a person", cli: "not seen by a person", vscode: "not seen by a person", chrome: "not seen by a person"}
requirement_items: ["S62.21", "S62.22", "S62.23"]
depends_on: ["F062-09", "F062-11", "surface:web", "surface:mobile", "surface:cli", "SYS-model-catalog-and-routing", "SYS-chat-turn-pipeline", "SYS-subscriptions-entitlements-and-usage", "SYS-execution-boundaries", "SYS-inference-providers", "F062-12"]
basis: "code inspection"
second_reader: "not sampled: statements are code readings that nobody has re-checked"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
corrected_on: "2026-12-26"
---
# F062-10 Synthesis, agreement and unique findings

Built in part, by Council (F062-12): several models answer alone and one model writes a single final answer, on every app. The web panel lists where the answers differed, each position and how it was settled. Nothing lists where models agree or what only one model found. The separate two-model compare screens still have none of this; their only verdict is a mobile Faster badge that compares time.

Area: [62. Multi-agent and multi-model interfaces](README.md). Requirement items: [S62.21](../../10-requirements/capabilities/062-multi-agent-and-multi-model-interfaces.md#s6221), [S62.22](../../10-requirements/capabilities/062-multi-agent-and-multi-model-interfaces.md#s6222), [S62.23](../../10-requirements/capabilities/062-multi-agent-and-multi-model-interfaces.md#s6223).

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

**What it does.** Turns the answers of several models into one answer and shows where they differed. Marking agreement and listing what each model found alone are not built.

**Why it exists.** Ledger items S62.21, S62.22, S62.23. The adjudicator of a council does not count votes, because agreement between models is not proof (doc: docs/decisions/2026-12-26-council.md, D-2026-12-26-02).

**Who uses it.** People on a paid plan who start a council. People using the compare screens read each answer themselves.

**Problems it solves**

- Reading several long answers to find what matches and what differs.
- Seeing the single useful finding one model had alone.

**Use cases**

- Start a council and get one answer.
- Open the report and see where the answers differed and how it was settled.
- Not possible yet: a list of what all models agreed on, or of what only one model mentioned.

## 2. User experience

**Where to find it**

- Council: the report of a finished council, tab Findings on the web (apps/web/features/council/components/CouncilFindingsView.tsx). See F062-12.
- The compare screens on web and mobile: not available.
- Related CLI only: /gather after /thread (apps/cli/src/claude_parity.rs:150-153).

**Before you start**

- For /gather: a saved CLI session with finished threads.

**Screens and controls**

- Council report: Where answers differed, with each position, the resolution and whether it rests on evidence, reasoning or stays unresolved. Compare panels show answers separately (apps/web/features/models/components/CompareAnswersPage.tsx:371-484).
- Mobile shows a 'Faster' badge and 'tie' label that compare time only (apps/mobile/src/features/compare/index.tsx:589-600, :719-728).

**Journey**

1. Start a council (F062-12), wait for the answer and open its report. In a comparison, read each panel yourself.
2. CLI related: /thread several tasks, /threads to watch, /gather sends one prompt asking the model to reconcile conflicts and give one combined answer (apps/cli/src/background.rs:455-465).

**What the person sees and gets**

- Council: one final answer in the chat, and the report.
- Web panels: timing line and finish notes only.
- Mobile: time to first token, approximate tokens, total time, Faster badge.

**Settings**

- none found in the code.

## 3. Current implementation

From reading the code. Not a test result.

**Working in the code**

- Council writes one final answer from the answers, the criticism and the research, weighing arguments and not votes (apps/web/lib/council/planner.ts, apps/web/lib/council/prompts.ts); it is stored as the reply in the chat (apps/web/lib/council/finish.ts).
- Council keeps each disagreement with its positions and how it was settled, and the web lists them (apps/web/features/council/components/CouncilFindingsView.tsx).
- CLI /gather builds a prompt from finished thread answers and instructs the model to reconcile conflicts and give one combined answer. This synthesizes threads of one conversation, not model comparison (apps/cli/src/background.rs:409-466).
- Mobile determineWinner compares duration only and awards 'Faster' (apps/mobile/src/features/compare/index.tsx:728-738).

**Incomplete**

- Council does not list where the answers agree (S62.22).
- The phone report code lists every disagreement as the web does (apps/mobile/src/features/council/components/CouncilReportSheet.tsx); VS Code, Chrome and the CLI list only the ones still open. The ledger still counts S62.22 as missing on these four; see ledger corrections.
- The /gather synthesis is a prompt to the session's own model; there is no agreement or unique-findings view [inferred from the prompt text].

**Present but disconnected or switched off**

- none found in the code.

**Not available**

- Unique findings per model, on every app (S62.23).
- Synthesis, agreement or disagreement on the compare screens (apps/web/features/models/lib/use-compare-answers.ts; apps/mobile/src/features/compare/index.tsx).

## 4. Required behaviour

**Established requirements**

- After parallel answers, the product produces one synthesized answer. (source: S62.21)
- The comparison highlights where models agree and disagree. (source: S62.22)
- The comparison lists findings unique to each model. (source: S62.23)
- Assess a comparison and synthesis experience without assuming consensus proves truth. (source: doc: docs/product/competitive-guidance.md:199)

**Acceptance criteria**

1. After a two-model run, a control creates one synthesized answer that names the models it used.
2. Agreement and disagreement points are visible and each ties to the panels it came from.
3. Each model's unique points are listed under its name.
4. The synthesis step shows its model and cost before running.
5. A failed or stopped model is excluded and the synthesis says so.
6. The synthesis follows the plan's model and usage rules.
7. Local mode never sends comparison content off device.

**Inferred requirements** (not stated anywhere; reasoned from the code or from competitor parity)

- The model that decides is chosen from the catalog, not named in screen code (AGENTS.md section 4). Council does this.

**Proposed improvements** (suggestions, not requirements)

- [proposed] Have the adjudicator also report what all answers share and what only one of them found, and show both in the report.
- [proposed] Offer 'Ask a council' from a finished comparison instead of a second synthesis path.

## 5. Implementation map

| Kind | Name | Path | Role |
|---|---|---|---|
| service | council planner, decide stage | `apps/web/lib/council/planner.ts` | Adds the decision task once the answers are reviewed. |
| service | writeCouncilMessage | `apps/web/lib/council/finish.ts` | Puts the final answer into the chat. |
| component | CouncilFindingsView | `apps/web/features/council/components/CouncilFindingsView.tsx` | Disagreements, checks, sources and plan on the web. |
| hook | useCompareAnswers | `apps/web/features/models/lib/use-compare-answers.ts` | Holds answers; the place a synthesis step would read from. |
| component | CompareAnswersPage / AnswerPanel | `apps/web/features/models/components/CompareAnswersPage.tsx` | Shows separate answers; no combined view. |
| screen | Mobile CompareScreen | `apps/mobile/src/features/compare/index.tsx` | Two panels and the time-only verdict. |
| service | determineWinner | `apps/mobile/src/features/compare/index.tsx:728` | Time comparison only. |
| service | gather_prompt | `apps/cli/src/background.rs:409` | Related CLI merge of thread results into one prompt. |
| service | spawn_thread | `apps/cli/src/background.rs:342` | Creates the threads that /gather merges. |
| command | /gather | `apps/cli/src/claude_parity.rs:150` | Sends the combined prompt to the main chat. |
| service | streamCompareAnswer | `apps/web/features/models/lib/compare-answer-stream.ts` | Source of per-model text and finish reason. |
| service | mobile streamChat | `apps/mobile/services/streaming.ts:1046` | Source of per-model text on mobile. |
| endpoint | POST /api/llm/v1/chat/completions | `apps/web/app/api/llm/v1/chat/completions/route.ts` | Endpoint a synthesis call would use. |
| test | CompareSpeedVerdict tests | `apps/mobile/__tests__/CompareSpeedVerdict.test.tsx` | Tests the time-only verdict. |

## 6. Execution and data flow

| Step | Runs on | Source |
|---|---|---|
| The adjudicator of a council reads the answers, the criticism and the disagreements and writes the final answer. The compare screens have no such step. | our servers | apps/web/lib/council/prompts.ts; apps/web/lib/council/planner.ts |
| CLI /gather reads finished thread sessions and builds a prompt locally. | device | apps/cli/src/background.rs:409-466 |
| The built prompt goes to the main session's model like any user message. | outside service | claude_parity.rs:150-153 returns Prompt [model call per session route] |

**Data**

| What | Stored in | Synced | Kept or deleted |
|---|---|---|---|
| Final answer and disagreements of a council | the chat message and the council tables (migration 0489) | server | deleted with the run |
| Thread answers used by /gather | managed session files; run.json marks gathered | no | kept until removed (apps/cli/src/background.rs:455-458) |

**Models and providers.** A council's adjudicator is chosen from the catalog or by the person. /gather uses the session's own model.

## 7. Access and usage rules

| Rule | What the code does |
|---|---|
| Account | Council needs a signed-in account. |
| Permissions | none found in the code. |
| Subscription | Council is in every paid plan and not in Free (packages/contracts/types/src/billing-catalog.ts). |
| Limits and metering | The council's own limit; see F062-12. |
| Feature flags | Council's, see F062-12. |
| Model compatibility | not applicable. |
| Provider restrictions | none found in the code. |
| Local mode | No synthesis in Local mode: Council runs in the cloud. /gather in a Local CLI session builds the prompt on device; the model call follows the session route. |

## 8. States and edge cases

| State | Behaviour | Source |
|---|---|---|
| An answer or a review is missing | The council goes on without that agent and ends with gaps, with the reason. | apps/web/lib/council/planner.ts |
| Comparison without synthesis | Compare panels show answers separately; nothing combines them. | apps/web/features/models/components/CompareAnswersPage.tsx:339-362 |
| Mobile verdict with error or stop | No verdict when either answer failed or was stopped. | apps/mobile/src/features/compare/index.tsx:730-731 |
| /gather with running threads | Message says N thread(s) still running and none finished. | apps/cli/src/background.rs:441-447 |
| /gather with failed thread | Includes a line saying the thread failed and pointing to logs. | apps/cli/src/background.rs:426-432 |

## 9. Verification

What has actually been seen by a person is in the Status table above. This section lists what exists to check with.

**Existing tests**

- `apps/web/lib/council/__tests__/planner.test.ts`: Council stages, the decision included.
- `apps/web/features/council/__tests__/CouncilRunViews.test.tsx`: Council report views on the web.
- `apps/mobile/__tests__/CompareSpeedVerdict.test.tsx`: Time-only Faster verdict, tie, no verdict on error or stop.

**Test scenarios**

- **Confirm no synthesis on the compare screen (web)**
  1. Run a two-model comparison on /models/compare.
  - Expected: No combined answer, no agreement view.
- **Confirm time-only verdict (mobile)**
  1. Run a comparison on mobile.
  - Expected: Faster badge reflects duration, not quality.
- **CLI gather**
  1. /thread two tasks, wait for both to finish, /gather.
  - Expected: One prompt with both answers and the reconcile instruction.
- **CLI gather with failure**
  1. Stop one thread, /gather.
  - Expected: The stopped thread is listed with its state.

**Where to look when it fails**

- Council: see F062-12.
- CLI: `agi background logs <id>` for thread failures.

**Hands-on test plans**

- Web: [70-qa/test-plans/web/062-multi-agent-and-multi-model-interfaces.md](../../70-qa/test-plans/web/062-multi-agent-and-multi-model-interfaces.md)
- Desktop: [70-qa/test-plans/desktop/062-multi-agent-and-multi-model-interfaces.md](../../70-qa/test-plans/desktop/062-multi-agent-and-multi-model-interfaces.md)
- Mobile: [70-qa/test-plans/mobile/062-multi-agent-and-multi-model-interfaces.md](../../70-qa/test-plans/mobile/062-multi-agent-and-multi-model-interfaces.md)
- CLI: [70-qa/test-plans/cli/062-multi-agent-and-multi-model-interfaces.md](../../70-qa/test-plans/cli/062-multi-agent-and-multi-model-interfaces.md)
- VS Code: [70-qa/test-plans/vscode/062-multi-agent-and-multi-model-interfaces.md](../../70-qa/test-plans/vscode/062-multi-agent-and-multi-model-interfaces.md)
- Chrome: [70-qa/test-plans/chrome/062-multi-agent-and-multi-model-interfaces.md](../../70-qa/test-plans/chrome/062-multi-agent-and-multi-model-interfaces.md)

## 10. Gaps and dependencies

- **Agreement and unique findings are not shown.** Affects: Council on every app.. Evidence: The decision reports disagreements only (apps/web/lib/council/prompts.ts).. Work needed: Report shared and single-model findings and show them.
- **The compare screens have no synthesis.** Affects: Web and mobile compare users.. Evidence: No code found in apps/web/features/models or apps/mobile/src/features/compare.. Work needed: Decide whether to add it or to hand a comparison to Council.
- **Mobile 'Faster' badge may be read as a quality verdict.** Affects: Mobile.. Evidence: apps/mobile/src/features/compare/index.tsx:589-600. Work needed: Keep label as speed; do not imply quality.
- **No test for CLI /gather.** Affects: CLI.. Evidence: background.rs tests list.. Work needed: Add tests.

**Depends on**

- F062-09
- F062-11
- surface:web
- surface:mobile
- surface:cli
- SYS-model-catalog-and-routing
- SYS-chat-turn-pipeline
- SYS-subscriptions-entitlements-and-usage
- SYS-execution-boundaries
- SYS-inference-providers
- F062-12

## Unknown

- Whether a real model reports its disagreements well enough to be useful: no real provider was called.
