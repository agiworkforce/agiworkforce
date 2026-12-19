---
id: "DOC-70-qa-product-improvement-plan"
type: "plan"
title: "AGI Workforce product improvement plan"
last_reviewed: "2026-12-12"
revision: "qa/web 76a905eb96"
---
# AGI Workforce product improvement plan

Master record for the owner's 25 November 2026 improvement brief (verbatim in the appendix). Read this first when resuming. Keep requirements here; other files only point to it.

## Checked 2026-12-12

This is a working record of the owner's brief of 2026-11-25, written on the `qa/web` branch. Read against `origin/main` (`241fadb64b`), the code and `audit/`, the dated status below changed in these places. Everything not named here was not rechecked and keeps its 2026-11-25 wording; treat the Implementation, Visual and Functional columns as history, not as today's state.

- **Branch and commits.** "Nothing pushed" is out of date: the base `deb9293924` and the commits named under "Done so far" that were checked (`102969308d`, `4af83eb847`, `3d06c1a1f0`, `76a905eb96`, `f083a7c268`, `a33439c658`) are all on `origin/main`. The worktree path is machine-local and may no longer exist.
- **R-13 model refresh.** Model IDs, aliases, defaults and prices now come from the generated catalog (`pnpm sync:models`, `packages/ai/model-registry/catalog/model-families.json`; AGENTS.md section 4). A dated check against the providers' official pages was not found; the catalog tooling is the owner of this row.
- **R-14 Sarvam AI.** Not started. No Sarvam provider exists in `packages` or `apps`; the only mention is a routing overlay note in `packages/ai/routing/src/indic.ts`. The founder's instruction of 2026-11-30 lets Sarvam AI be used where lawful, so nothing blocks it except the credential and the official API check.
- **R-15 regional pricing, and owner decision 10.** Settled by `docs/decisions/2026-11-28-global-usd-catalog.md`: one USD price per plan, no country price, India treated like every other country. Close R-15 as decided; the region fields of the Fable plan remain an engineering question.
- **R-9 identity.** The chat system prompt now says "You are AGI, the AI assistant in AGI Workforce, a product of AGI Automation LLC" (`apps/web/lib/prompts/chat-system-prompt.ts:360`), which is the wording of owner decision 13. The 2026-11-25 failure ("I can't see the exact model name") was not asked again, so Functional stays unknown.
- **R-17 per-app loop.** "Desktop, Mobile, CLI, VS Code, Chrome not started" is out of date: the ledger holds visual QA records for all five dated 2026-12-06 (see `start-here/where-things-stand.md`). Their findings are rows in `audit/registers/known-flaws.md`.
- **Open defects and owner decisions 1 to 18.** Not rechecked: the code sandbox reservation, one-click artifact publishing, the lost character in the project composer, hydration error 418 and the two failing test files. The owner decisions were not searched one by one; only 10 (regional pricing) and 13 (identity wording) were matched to a record.
- **Where the rest lives.** Defects are in `audit/registers/known-flaws.md`; what was seen working is in `audit/ledger/verification-records.jsonl`. This page is not a build output (no tool in `knowledge-base/tools` or `70-qa/tools` writes it).

## Where the work is

- Worktree `~/.cache/agi-audit/worktrees/qa-web`, branch `qa/web`, base `deb9293924`. Nothing pushed. Commits carry only the owner's name.
- Running app: Web, compiled local build on `localhost:3000` from this worktree, isolated database `agi_qa_web_1125`. Start and build with `knowledge-base/70-qa/setup/web-local-kit/` (`install-build.sh skip-install`, `server.sh start 4`); the kit defaults to the checkout it lives in. Never build or run against `~/Desktop/agiworkforce`.
- Test accounts: `agi-dev-premium` (Premium, 50-credit five-hour window), `agi-qa-web-free1125`, `agi-qa-web-free1125b`. Models used for testing: OpenAI and Claude only.
- Related records: `results/web/coverage.md` (screen-by-screen status), `defects/found-by-testing.csv`, `screenshots-needed.md`, evidence under `evidence/web/`.

## Status at a glance

Status values: Not started, Investigating, Designing, Awaiting owner review, Implementing, Implemented (not verified), Visually verified, Functionally verified, Blocked. Implementation, visual verification and functional verification are tracked separately.

| ID | Requirement (brief section) | Implementation | Visual | Functional | Notes and next action |
|---|---|---|---|---|---|
| R-1 | Persist brief, master record, pointer (2) | Done | n/a | n/a | This file; pointer in `knowledge-base/70-qa/start-here/where-things-stand.md` |
| R-2 | Skills inventory and Fable consultation (3) | Done | n/a | n/a | Fable 5.2 report recorded below; skills used: orchestrator (routing), unslop/antislop and design-taste for visual work |
| R-3 | Design package: composer, right panel, model selector, states (4, 5, 9; revision 2) | Designing (revision 2) | Design canvas https://claude.ai/artifact/L23BVhshB3T4oBQd8xcz1N | | Revision 1 superseded in part by the owner's corrections; decisions D-1 to D-15 in "Design revision 2" |
| R-4 | Visual direction: plain, compact, concise copy (5 general) | Partial | Partial | Partial | Routine fixes landed on Web (see Done so far); sweep continues per screen |
| R-5 | Composer redesign (5 composer; revision 2 D-1 to D-6) | S1a, S1b, S2 implemented | S1b verified 1440 light and dark, 390 light, reply and home; S2 verified 1440 light | S1a verified (queue sent after the reply) | Next: S3 company-row model selector; evidence `evidence/web/2026-11-26-S2/`, `evidence/web/2026-11-25-S1a-composer/`, `evidence/web/2026-11-26-S1b/` |
| R-6 | Artifact panel (5 artifact panel) | Implemented 102969308d | Verified 1440, 390, 360 touch | Verified | Keep; recheck after composer/panel redesign |
| R-7 | Right panel contextual redesign (5 right panel) | Not started (structural) | | | Known defects: 2/2 ticked before Start work, title repeats prompt, empty Outputs on simple answers |
| R-8 | Unify Chat and Work (6) | Not started (structural) | | | Needs Fable advice and owner review; migration of existing chats |
| R-9 | Product identity and live capability awareness (7) | Investigating | n/a | Fails | Asked "Who made you, and what model are you running on?" (Auto, which chose (model name)): "I'm AGI Workforce, an AI assistant. I can't see the exact model name or version running this chat." Cause: the chat route serves `chat.system` v6 (`CHAT_SYSTEM_PROMPT_PINNED_VERSION = 6`, apps/web/lib/prompts/chat-system-prompt.ts:1168), which has only "You are AGI Workforce, an AI assistant."; operator (AGI Automation LLC), identity rules and the serving-model line exist from v8 and in v16/v17. No prompt rollout is wired (prompt-registry.ts resolvePrompt gets no rollouts). Decision for owner: promote to v17 through the prompt release process (evals), not as a one-line fix. Capability answer also fails: "What can you do in this session?" listed only answering, writing, web search, page fetch and interactive UI, leaving out file creation, images, code execution, memory, schedules and projects this Premium account has; it describes the turn's tool subset, not the session. Title generator still put a guessed answer in a title ("OpenAI and model identity inquiry") after c248b71d37, so the title prompt needs more than a wording change. Evidence: evidence/web/2026-11-25-identity/01-claude.png, 02-capabilities.png |
| R-10 | Runtime skills on demand (8) | Investigating | | | Inventory existing runtime skill architecture; separate from developer skills |
| R-11 | Capability checklist and integrations inventory (8) | Investigating | | | Web results so far: research, documents, CSV, image, artifacts, memory, scheduling work; connectors show Coming soon locally |
| R-12 | Model catalog and selector redesign (9) | Not started (structural) | | | Creator logo, creator, model, provider hierarchy; precedence policy |
| R-13 | Model refresh (10) | Not started | | | Inventory ids, defaults, aliases, prices; verify against official docs with dates |
| R-14 | Sarvam AI Token Factory (10) | Not started | | | Verify official API first; live check needs a credential (blocked until provided) |
| R-15 | Regional selection and pricing (11) | Not started (structural) | | | Pricing policy changes need an owner decision before rollout |
| R-16 | Screenshot checklist and references (12) | Done for Web | n/a | n/a | `screenshots-needed.md`; owner is capturing the missing references |
| R-17 | Per-app screenshot, fix, verify loop (13) | Web in progress | | | Web 24 of 47 screens verified; Desktop, Mobile, CLI, VS Code, Chrome not started |
| R-18 | End-to-end checks list (13) | Partial | | | See coverage; identity, capability, Sarvam, regional checks not started |

## Done so far (Web, 25 November)

Verified in the running app unless noted. Commit ids on `qa/web`.

- Artifact panel header, notice and save state (102969308d); touch targets (4af83eb847).
- Default accent blue instead of amber (3d06c1a1f0); Save profile no longer uses the warning colour (45d8587528).
- Sharing chats that produced Office files (f083a7c268); share dialog copy (3271cee901).
- Sidebar rename label and Archived row (ea06b9be17); delete dialogs say chat (03accc5418).
- Project composer shows Chat and Work (e0146ad79a); Chat turn from a project no longer relabelled Work (b87acac0dc, 618ff40281).
- Titles name the topic, not a guessed answer (c248b71d37); shorter Work approvals notice (610fb11c3d).
- Work panel hides machine error codes (686d9806dd); sandbox refusal wording (704c711bf3).
- Scheduled: sentence case (7b34e2f719), finished task not called Paused (02f4ee55a5), single main landmark (2ce20ab25f).
- CSV values keep their written form (74f6a9f4ee); coming-soon connectors labelled (5b469418d7, verified).
- Sites paging note and controls only when paged (07301e92f5, a33439c658; verified).
- Accessible names match visible labels: Save to Library (aa7ee467d9), code approval control (76a905eb96); both verified.

## Open defects and owner decisions

- Code sandbox reserves its whole planned run up front; at 9.4 of 50 credits left it refuses as if the limit were reached (billing decision: reservation size).
- Publishing an artifact makes it public in one click with no confirmation (product decision).
- Fast input into an empty project composer loses one character about 50 ms after the first key (root cause not found).
- React hydration error #418 on `/chat/schedules` (needs a development build).
- Pre-existing failing tests on the base commit: ChatComposerNew.focusRing (2), LocalSessionPanel.panes (2).

## Architecture assignment for Fable

Bounded question, with repository evidence gathered by the coordinator: current Chat and Work execution paths (`apps/web/app/api/llm/v1/chat/completions`, cloud agent runs, `features/chat/components/work-session`), conversation, task, tool, approval and artifact lifecycle, shared composer toggles (`web-chat-store` composerTogglesByConversation), skill discovery, capability awareness, model and provider selection, regional routing, persistence, usage accounting and recovery. Ask for a recommended design, alternatives, migration approach, major risks and acceptance tests. Record the model actually used and the findings here.

## Fable consultation

Done 25 November 2026. Model: Fable 5.2 (`(model name)-2`), orchestrator `orch-assessor` route, high effort, run as a background agent with copies of the real source files (list in the assignment above). Full report with file and line citations: [fable-architecture-2026-11-25.md](fable-architecture-2026-11-25.md). Files it did not have (capability preamble builder, prompt resolver, adapter table, tool loop, compute metering, artifacts store, schema) are marked as inferences there.

Coordinator checks: verified in source that unknown prices default to zero (`packages/ai/routing/src/pricing.ts` inputCost `?? 0`; `auto.ts` routeExpectedCents `?? 0`), that a credit shortfall swaps to a cheaper model unless a route is pinned, explicit choice or not (request-processor `findCheaperFallbackModel`), and that the pinned chat prompt is v6. These agree with the report.

### Recommendations adopted as the working architecture (subject to the owner decisions below)

1. Chat and Work: one route already exists; drop the client-chosen mode. Each turn gets a run with a server-decided `lane` (answer, tools, task, research) that escalates on evidence (tool calls, a new `start_task` tool, sandbox or file outputs). Plan approval becomes a checkpoint on the same run (one request id, one reservation) instead of a client regenerate. The right panel reads one run's journal and appears only for task lanes or runs with sources or outputs. Entitlement moves from the Work label to capabilities.
2. Identity and capability: one server capability snapshot (identity, capability ladder, environments, entitlements, region, skills) with a hash, feeding UI, prompt, tool catalog, routing and the permission gate. Prompt layout: stable prefix; conversation-stable instructions; a deterministic tools array per conversation; a short uncached session-state block after the history. Pin a prompt version that carries identity and serving-model sections.
3. Runtime skills: product skills get their own directory, manifest and lock separate from `.agents/skills`; always-present `skill` tool; dependency checks at load against the real environment; activation records and journal events.
4. Catalog: Creator, Model, Provider, Route and Price sheet records (currency, unit, effective date, source, verified date, status); remove zero defaults; server-side selection resolver that returns its source; explicit choices never silently substituted.
5. Sarvam AI Token Factory: one OpenAI-compatible provider (`https://api.sarvam.ai/v2`, per docs.sarvam.ai read 25 November 2026, to re-verify at implementation); other creators' models listed under their real creators; rupee prices need the currency field; live check blocked on a credential.
6. Region: eight separate fields with a stated authority each; ordering fields never admit or refuse; billable rows record model, provider, route, price version, exchange-rate id and execution region.

Migration: six flagged stages, each reversible except the last (dropping client mode maps). Catalog work runs on an independent track. See section 4 of the report.

### Owner decisions needed (from the report, section 7)

1. What Pro buys once the Work label is gone.
2. Plan approval default: always, never, or above a cost or consequence threshold.
3. A follow-up while a run awaits approval: supersede it or keep both.
4. Sandbox reservation slice size and the short-credit wording.
5. Order of user default and workspace default; may a workspace force a model.
6. Unknown price: selectable with a warning, or not selectable.
7. Credit shortfall with an explicit model: refuse with an offer (recommended) or substitute.
8. Reference token mix for "economical".
9. May Auto use other creators' models hosted by Sarvam, given the 8 September routing decision.
10. Regional retail prices, exchange-rate source, rounding.
11. May the catalog region default from a network hint.
12. Accept one extra database transaction on every plain turn, and its latency budget.
13. Operator wording for identity answers (now "a product of AGI Automation LLC").
14. Promote the chat prompt from v6 to v17 through the prompt release process.
15. Publishing an artifact: add a confirmation step or keep one click.
16. One name for the private mode: the + menu says "Use incognito", the header says "Temporary chat" (both are pinned by tests).
17. Workspace policy default: with no saved policy the form starts with Cloud off, so an owner's first save of any setting turns Cloud off for every member.
18. Public home page: no visible headline on the first screen, and the tab title names other companies' products (public-page design runs on Fable).

## Design package

**Current: revision 3 (26 November 2026).** Decisions, superseded items, status, capability inventory, screenshots needed, next action and the owner brief: [design-revision-3.md](design-revision-3.md). Architecture review: [fable-r3-review.md](fable-r3-review.md). Revision 2 below is kept for history; where they differ, revision 3 wins.

Revision 1 (superseded in part) and revision 2 artboards are on the design canvas: https://claude.ai/artifact/L23BVhshB3T4oBQd8xcz1N. Decisions are in "Design revision 2" below.

## Design revision 2: owner corrections, 25 November 2026

The owner's correction brief (Appendix B, verbatim) revises the first design package. The decisions below are final unless the owner reopens one. Canvas: https://claude.ai/artifact/L23BVhshB3T4oBQd8xcz1N (revision 2 artboards). Annotations stay on the canvas notes, outside the product frames.

### Superseded by this revision

| Earlier proposal (revision 1) | Replaced by |
|---|---|
| "Nothing sits under the composer" | D-1: a plain footer row of controls under the input, on the page background, with no shelf or tray |
| `+` in a bordered square | D-1: plain `+` glyph with a 36 px invisible target, hover fill and focus ring only |
| Project chip, model and send on the same line as the reply draft | D-1: the draft gets the card's full width; settings move to the footer |
| Running state with only Stop | D-2: Stop plus Queue when a draft is ready; steering offered for tasks |
| Dictation moved into the `+` menu on narrow widths | D-4: dictation stays a direct control at every width |
| Creator rows that expand into nested model lists with a provider card inside a model row | D-7: company rows, a separate model menu, and a separate provider control |
| "Pick only by hand", "Fastest", "Most capable" labels | D-11: capability facts and prices only |
| A universal Thinking Off / On / Max control | D-10: effort values taken from the selected model and provider |
| Permission buttons "Allow once / Always in this chat / Deny" | D-12: action-specific buttons, with any lasting permission naming its scope |
| Task panel waiting on "Start" before ordinary work | D-13: authorized tasks start straight away; they pause only for a real decision |
| Selection order step 4, "lowest-cost eligible model" for users with no choice | D-8: new users start on Automatic, which is labelled as such and easy to change |
| One "Auto" label used for several things | D-9: separate names for automatic model choice, provider routing and approvals |
| Narrow composer showing only the creator mark | D-7: a readable model name at every width |

### Decisions

**D-1 Composer structure.**
- The input card holds three things: attachment chips above the draft, the draft itself, and the Send/Stop slot at its bottom-right.
- Everything else sits in one footer row under the card, directly on the page background:
  - left: `+`, dictation, voice conversation and a voice settings chevron, then the project chip;
  - right: the model control (logo, model name, effort) and the approvals control.
- Secondary icons are plain glyphs at rest. They get a hover fill and a focus ring, never a permanent outline. The click target is at least 36 px, and 44 px on touch.
- Sizing:
  - Reply height starts at one line of 24 px text inside a 52 px card.
  - The empty-conversation card starts at three lines.
  - Both grow up to 40% of the viewport, then scroll.
- Draft, attachments, project, focus and caret survive every layout change. The card never changes component between states; only its contents change.

**D-2 Sending while a reply or task runs.**
- The slot shows Stop. When the draft has content, a Queue button appears beside Stop.
- Enter or Queue adds the message to the queue, which is the existing behaviour. It is sent when the current reply finishes, and is listed above the composer where it can be edited or removed.
- For Work tasks that accept steering, the chevron on Queue (or long-press on touch, or Cmd/Ctrl+Shift+Enter) chooses "Steer the task now". That uses the existing per-item steer, and the task reads the message at its next step.
- Typing never sends or steers.

**D-3 One Send rule.**
- Send is enabled when the draft has non-space text, or at least one attachment has finished uploading.
- It also requires that no attachment is still uploading or has failed, and that the draft is within the length limit.
- Otherwise Send is shown disabled in neutral grey. Its tooltip names the reason: "Waiting for upload" or "Remove the failed file".
- The rule is identical on desktop, mobile, empty and reply composers.

**D-4 Dictation and voice.**
- Dictation (microphone glyph) turns speech into draft text. It stays a direct control at every width.
- Voice conversation (waveform glyph) starts a live spoken session.
- The chevron next to them opens "Voice and dictation": microphone device, dictation language and spoken voice.

**D-5 `+` menu and discovery.**
- `+` opens, in this order:
  - Add photos and files
  - Add from Library
  - Project (submenu)
  - Connectors (submenu with per-chat toggles and "Manage connectors")
  - Skills (submenu with search; skills load on demand when a message needs them)
  - Deep Research
  - Create image
  - Temporary chat
- Typing `/` at the start of a word opens a list anchored to the caret. It contains skills and commands, filtered as the user types and navigable with the arrow keys. Enter inserts the choice as a removable chip.
- Context in use shows as chips: the project in the footer, files above the draft, and each skill as a chip in the draft. Each chip has a remove control.

**D-6 Attachments.**
- A chip shows the file type, a middle-truncated name (full name in the tooltip), the size and a remove control.
- While uploading, the chip shows a progress ring. Send waits.
- A failed upload shows "Upload failed" with Retry and Remove, and blocks Send until it is resolved.

**D-7 Model selector.**
- **Compact control:** company logo, model short name and effort (muted), for example "Sonnet 5.5 · High". At narrow widths, effort drops first, then the logo; the model name stays.
- **Menu:** one row per company, `[logo] [Company] [model ▾]`.
  - The row in use for this chat is marked with a check and "In use".
  - Other rows show the remembered model in muted text.
  - Clicking a row, or its model portion, opens that company's model list. Opening or browsing changes nothing.
  - "Automatic" sits at the top as its own choice.
- **Company model list:** the latest supported version of each family the product offers (for example Opus 5.5, Sonnet 5.5 and Haiku 5.5; (model name), (model name) Sol and (model name)). There are no superseded duplicates. Each row shows one line of facts plus the price.
- **Choosing a model** does four things:
  - makes it active for this chat;
  - updates the row immediately;
  - stores it as that company's remembered model;
  - keeps the other companies' remembered models.
- Under the company list, a compact settings line for the active model shows Provider and Effort.
- On mobile this is a bottom sheet: companies, then models (a pushed screen), then provider (a pushed screen), with back and close. The selection stays when the sheet closes.
- Logos come from `apps/web/public/providers/*.svg`. Sarvam has no asset yet, so it shows its name until R-14 adds the official logo.

**D-8 Selection and persistence.**
1. **Conversation:** the chat stores its own explicit selection (model or Automatic, plus provider and effort), with a timestamp. It is never rewritten by a preference.
2. **Remembered per company:** the user's last explicit model for each company, and the last explicit provider and effort for each model.
3. **Default for new chats:** the user's last explicit choice. That includes Automatic.
4. **Users with no choice yet** start on Automatic, shown by name. A saved preference applies only when it is newer than the chat's own selection, and only to new chats.
- History keeps the model and provider that actually ran each turn.

**D-9 Three automations with three names.**
- "Automatic" chooses the model for each message.
- "Best available" routes to a provider for the chosen model, and appears only in the provider menu.
- "Approvals" decides whether actions ask first.
- No control is labelled with a bare "Auto".
- Choosing Automatic is an explicit choice; a remembered fixed model does not override it.

**D-10 Effort.**
- The Effort menu lists the selected route's supported values from the catalog (`reasoning.supportedEfforts`). Examples:
  - Sonnet 5.5: Off, Low, Medium, High, Extra high, Max (Off because `canDisableThinking`)
  - Opus 5.5: Low to Max
  - (model name): Low, Medium, High
  - (model name): None to Max
- When switching models, a supported effort carries over. An unsupported one moves to the nearest supported value, and a one-line note says so, for example "Effort set to High. (model name) has no Max."

**D-11 Price, region, errors.**
- Prices are list prices per 1M tokens, input / output, in the provider's billing currency. They come from the catalog with its as-of date.
- The customer charge is shown in credits on Usage, never mixed with provider prices.
- A missing price reads "Price not listed", and is never treated as free.
- Region labels state their meaning: "Not offered in your region", "Runs in the EU", or "Blocked by your workspace's data residency".
- Errors are specific:
  - Catalog failure: "Couldn't load the model list. Sonnet 5.5 is still selected." with Retry.
  - Unavailable model: the actual reason, plus alternatives.
  - Provider access: "Add your OpenRouter key" or "Connect".
  - Inference failures appear in the thread, not the selector.

**D-12 Permissions.**
- A request names its action and shows what will happen. For an email, that is:
  - the sending account, recipients, subject, body and attachments;
  - the buttons Send, Edit and Cancel.
- A lasting permission is offered only with its scope written out, for example "Let this chat send email from wren@cedarbay.co without asking". It can be revoked under Approvals.
- The quiet footer control "Approvals: Ask" opens the policy menu. There is no notice above the composer.

**D-13 No needless Start.**
- Ordinary authorized tasks run as soon as they are sent. The plan is shown as progress.
- A task pauses only for a permission rule, a user preference, or a consequential choice such as spend over the estimate, a destructive action, or an external send.

**D-14 Right panel.**
- **Scope:** the panel shows one task, the task of the turn the user last opened (the latest by default). Its title and status are that task's. "Chat resources" (all files and links in the chat) is a separate tab.
- **Sections**, shown only when non-empty:
  - Result: the requested answer first, for example "Total: $4.70", then the outputs;
  - Needs you;
  - Progress (steps and time, collapsed);
  - Context;
  - Used.
- **Concurrent activities** are listed separately, each with its own status.
- **Behaviour:**
  - The user's open or closed choice is remembered.
  - A plain answer never opens the panel.
  - Closing the panel neither stops the task nor drops the selected output.
  - The panel resizes with a handle, from 320 px to 50% of the window.
  - Content updates never close it.
- **Failure states:**
  - Failed: the error plus "Retry from this step".
  - Cancelled: partial outputs are kept and labelled.
  - Partial: completed outputs plus what is missing.

**D-15 Completion notice.**
- When a reply finishes in another chat, a toast appears top-right with the chat title, one line of the reply and a close control (owner screenshot reference). Clicking it opens that chat. It does not move focus.
- It follows Settings > Notifications, and repeated toasts from the same chat merge into one.

### Verification criteria

- Composer: in every state of the canvas, the draft has at least 80% of the card width at 1440 and at 390.
- Composer: no bordered `+`.
- Composer: the Send rule (D-3) holds in unit tests and in the running app.
- Composer: draft and caret survive empty → reply → running → narrow.
- Model selector: browsing a company changes nothing (checked with a test).
- Model selector: choosing a model updates the row, the chat's selection and the company memory.
- Model selector: a newer explicit chat choice is never overwritten by a preference.
- Effort menu: values match `supportedEfforts` for each route.
- Provider menu: lists only routes in `model-routes.json` for that model, with price and access state.
- No surface shows a bare "Auto".
- Permissions: the email request shows account, recipients, subject, body and attachments, and Send performs exactly that send.
- Right panel: a plain answer opens nothing.
- Right panel: closing the panel during a run does not cancel it.
- Right panel: the CSV task shows the total first.
- Visual checks of each implemented stage at 1440, 768 and 390 in light and dark, with screenshots in `evidence/web/`.

### Implementation stages (Web first, then the other apps)

1. **S1 Composer chrome:** S1a (done first): one Send rule in the trailing slot, voice conversation moved beside dictation, and Queue beside Stop while running. S1b: footer row outside the card and the plain `+` without the active tint. That needs the composer layout tests rewritten.
2. **S2:** Attachment chips and upload states, the `/` list and the `+` menu order.
3. **S3:** Model selector company rows with persistence rules D-8 (needs `conversation.modelSelection` with timestamps).
4. **S4:** Provider control and per-route effort.
5. **S5:** Permission review cards.
6. **S6:** Right panel scope and sections.
7. **S7:** Completion notice.

Each stage follows screenshot → fix → verify, and commits separately. Continuation point: see "Next action".


## Model, provider, region and pricing research

Pending. Each entry needs the source URL and the date verified.

## Next action

- **Design revision 3 (26 Nov):** on the canvas page "Revision 3"; awaiting owner review. Next action and blocked items: [design-revision-3.md](design-revision-3.md#next-action). Stages S1b to S7 below are re-scoped by it.
- **Design:** revision 2 is on the canvas (page "Revision 2"). Decisions D-1 to D-15 are final unless the owner reopens one.
- **Implementation continuation point:** S1a (fea49aedb8) and S1b are done: the card holds the draft and the Send, Queue or Stop slot (`.chat-composer-send`); `+`, dictation, voice, Chat/Work and project sit left in `.chat-composer-footer` under the card, and Style, the model and approvals sit right; `+`, dictation and voice are plain glyphs with 36 px targets. Unit tests and `e2e/composer-resting-geometry.spec.ts` follow the new layout (the e2e spec was updated and run against the local build on 26 Nov: both cases stopped at the harness's own preconditions, its 'primary' account has no conversation and did not reach the composer, so the spec still needs that account seeded; the same geometry was verified by hand: card 50 px, footer 36 px one row, 6 px below the card). S2 is done: the `+` menu follows D-5's order for the rows it names (attach, library, connectors, skills, Deep Research, create image), with video, Study, Output, Memory, Plugins and incognito after them (keeping or removing those is the owner's call); file chips shorten names in the middle so the extension stays; Send stays bottom-right when the draft wraps; upload failure with Retry and Remove, and the `/` list of commands plus skills, already met D-5 and D-6. Next: S3, the company-row model selector with D-8 persistence, then S4 to S7. A full `tsc --noEmit` for apps/web runs out of memory on this 16 GB machine even at 6 GB heap; the production build (which type-checks) passed.
- **App passes, 26 Nov (night):** CLI basics on Managed Cloud done (C-2 to C-12 pass; C-1 not rerun); Chrome extension X-1 to X-7 pass on the local stack (real toolbar side panel not exercised, download and soft-delete branches of X-6 not run); VS Code V-3, V-5, V-6, V-7 pass, V-1, V-2, V-4, V-8 partial; Mobile blocked (no tap input without the idb client or the owner at the Mac); Desktop waits for the owner's A/B/C choice. Scorecards: `results/basics/scorecards/{cli,chrome,vscode,mobile}.csv`; defects in `defects/found-by-testing.csv` (rows dated 2026-11-26).
- **Owner decisions waiting (26 Nov):** S3 schema for per-chat model selection (D-8); VS Code default agent mode Auto vs the CLI's ask-first; New chat resetting a picked model; catalog quality tiers (Luna and Sol 'best', Fable 5.1 shown); browser actions running on a different, costlier model than the turn label (chrome-browser-task-model-hidden); the 10 s account-proof reuse in the Chrome extension; the keychain opt-out with a keychain-index auth.json; symlinked-workspace context in VS Code.
- **Incident, 26 Nov:** one VS Code test profile lacked the local endpoint override and sent a device-authorization request to production (failed; no sign-in). Both test profiles now point at localhost and `setup/vscode.md` says to set it before the first launch.
- **Owner instruction (25 Nov, evening):** test the other applications now. Desktop is next, then Mobile, CLI, VS Code and Chrome, with one app under test at a time. The S1b to S7 work resumes when the owner says so or when the app passes leave time.

## Appendix: owner brief, 25 November 2026 (verbatim)

You are the product engineering, architecture, design, and QA owner for this AGI Workforce improvement project.

Your job is to document the requirements, inspect the implementation, develop and finalize the necessary designs and architecture, implement the changes, and verify them in the running applications.

This brief consolidates the owner’s requirements from 25 November 2026. Preserve it as a durable project record so another agent can continue accurately if the work stops halfway.

## 1. Product, scope, and working principles

AGI Workforce is an AI assistant product that competes with Claude and ChatGPT while offering multiple underlying models and inference providers.

Review all maintained first-party surfaces:

- Website and web application.
- Mobile applications.
- Desktop applications, including separate desktop implementations where present.
- Terminal CLI.
- VS Code extension.
- Chrome extension.
- Additional user-facing interfaces discovered in the repository.

The intended outcome is:

1. A plain, compact, consistent interface with concise product copy.
2. One continuous conversation experience for questions and actionable tasks.
3. An assistant that accurately knows its product identity and available capabilities.
4. Skills and tools that are discovered and initialized when needed.
5. Working research, creation, coding, analysis, connected-app, and automation workflows.
6. A current model catalog with clear separation between model creators and inference providers.
7. Sarvam AI Token Factory integration.
8. Region-aware model selection, routing, and pricing.
9. A documented implementation and verification process that survives interruptions.

Routine reversible fixes are authorized. Structural redesigns and changes to routing, persistence, or pricing must follow the design and architecture process below.

Use existing product conventions and preserve unrelated work.

## 2. Read the project instructions and persist the complete brief

Read the applicable repository instructions and QA documentation before changing code.

Where present, consult:

- `knowledge-base/README.md`
- `knowledge-base/70-qa/start-here/rules.md`
- `knowledge-base/70-qa/start-here/how-to-test-like-a-human.md`
- `knowledge-base/70-qa/start-here/controlling-apps-on-macos.md`
- Relevant application setup documents and approved account instructions.
- Root and applicable nested `AGENTS.md` and `CLAUDE.md` files.

Treat documentation as a starting point. Confirm behavior in the code and running product.

Create or update an authoritative master record at:

`knowledge-base/70-qa/product-improvement-plan.md`

If the repository already has a suitable canonical location, use it and record the location clearly.

The master record must contain:

- The complete owner requirements, including visual preferences and the capability targets in this brief.
- Stable requirement identifiers and acceptance criteria.
- Applications, screens, states, workflows, and shared components affected.
- A screenshot/reference manifest.
- Confirmed observations, assumptions, unresolved questions, and decisions.
- Fable consultation details and the selected architecture.
- Finalized interaction designs and links to prototypes.
- Model, provider, regional, and pricing research with source URLs and verification dates.
- Implementation stages, dependencies, migrations, and rollback plans.
- Changed files, relevant commits, and verification evidence.
- Remaining defects, blockers, and the exact next action.

Track implementation, visual verification, and functional verification separately. Code existing in the repository does not establish that the feature works.

Add a short pointer from the appropriate project index or agent instructions so a fresh agent can discover this work. Keep detailed requirements in the master record rather than duplicating them across several instruction files.

Update the record after each meaningful completed unit and before stopping or handing off. Record the branch/worktree, running application, relevant commands, reproduction steps, and next task. Keep credentials and secret values out of documentation.

When the owner provides further improvements, add them to this same record. Preserve unfinished requirements and record which decisions a new instruction supersedes.

## 3. Use the installed skills deliberately and obtain Fable architecture advice

Discover the actual installed skills and read the relevant instructions before applying them.

Use:

- **`unslop`** for visual cleanup, spacing, typography, hierarchy, controls, and concise UI copy.
- **Taste** for composition, design consistency, interaction details, and visual review.
- **`orchestrator`** for model delegation and the requested Fable consultation.
- Other genuinely relevant installed architecture, debugging, testing, review, and agent-documentation skills.

Apply these skills to the actual application. The owner’s preference is a plain, compact product interface. Marketing-page effects, decorative imagery, oversized sections, and ornamental motion should not be introduced into the chat workspace.

Distinguish development skills used by the coding agent from runtime skills available to AGI Workforce customers. Installing a skill in the development environment does not automatically make it usable inside the product.

### Fable consultation

Before finalizing the structural plan, consult the actual available **Fable** model through the supported orchestration mechanism.

Give it a bounded architecture assignment with evidence from the repository:

- Current Chat and Work execution paths.
- Conversation, task, tool, approval, and artifact lifecycle.
- Shared and duplicated state.
- Skill discovery and initialization.
- Capability awareness.
- Model/provider selection and regional routing.
- Persistence, migration, usage accounting, and failure recovery.
- Proposed options and implementation constraints.

Request a recommended design, alternatives, migration approach, major risks, and focused acceptance tests.

Record the model actually used and its findings. If Fable is unavailable, identify that blocker and continue independent preparation. Use a substitute only when authorized, and label it accurately.

Keep the coordinator responsible for evaluating and integrating the advice. Routine fixes do not need repeated Fable consultations.

## 4. Design first, then implement structural changes

Resolve the tension between immediate fixes and design work as follows:

**Immediate repairs:** Fix independently reproducible defects such as overlap, clipping, broken controls, and clearly excessive copy when the correction does not prejudge a pending structural decision.

**Structural work:** Finalize the relevant interaction design and architecture before merging Chat/Work, replacing shared session state, redesigning the model catalog, or changing routing and pricing behavior.

Prepare a concrete review package containing:

- The proposed composer and right-panel designs.
- Empty, active, loading, executing, error, and permission states.
- Compact, collapsed, expanded, and mobile model-selector designs.
- Creator, model, and inference-provider selection behavior.
- Regional defaults and pricing presentation.
- The architecture and migration plan informed by Fable.
- Implementation stages, verification criteria, and rollback points.

Use annotated mockups or isolated working prototypes where they make decisions reviewable.

Use the preferences already specified in this brief. Present unresolved material choices together for one consolidated review after completing the necessary investigation and prototypes. Once the design is finalized, proceed through implementation without repeatedly asking for approval of routine decisions.

Implement in bounded stages and verify each stage. Avoid combining every architectural and visual change into one unverified rewrite.

## 5. Apply the visual direction and fix the supplied screenshot defects

### General direction

Keep the interface plain, readable, and compact. Use the existing theme system and a restrained neutral palette.

Give the user’s content and primary task most of the available space.

Shorten disclaimers, notices, helper text, descriptions, explanatory subpoints, settings text, and empty states throughout the product. Each sentence should identify something, explain a necessary consequence, guide an action, report state, or help recovery.

Remove repeated information. Put optional explanations behind suitable disclosure. Keep consequential privacy, permission, cost, deletion, and data-loss information visible when needed for a decision.

Preserve accurate meaning and qualifications. Shorten through editing and layout improvements, while maintaining readable typography.

### Composer

Use the supplied Claude empty-screen and ongoing-conversation references for simplicity and control grouping. Borrow useful project, file, and tool-access patterns from the ChatGPT Work references where appropriate.

The area below the composer should sit directly on the page background. Remove the separate shaded shelf or partial-width tray hanging beneath the input.

Fix the current problems:

- Long approval notice above the input.
- Crowded toolbar.
- Ambiguous “Skip” and “Off” labels.
- Chat/Work switch inside the composer.
- Awkward project/Files/Connectors tray.
- Repeated context information.
- A placeholder that assumes every message is a multi-step task.

Use one coherent composer with a short, general empty-state placeholder and a compact reply state.

Group related controls:

- Attachment and supported tool access.
- Selected project/context.
- Model and applicable effort.
- Clearly identified permission settings.
- Dictation and voice where supported.
- Send, stop, and supported queued-message behavior.

Inspect each control’s actual function before moving, renaming, or merging it.

Preserve drafts, attachments, focus, and context during state changes. Support narrow panels and mobile keyboards without obscuring the conversation.

### Artifact panel

Address the previously supplied artifact screenshot:

- “Quick Sum” should not become “Quick …” when the short title can reasonably fit.
- Replace “Last mo…” with useful complete metadata.
- Separate the download action from the version selector.
- Organize identity, view controls, actions, and metadata into deliberate groups.
- Reduce excessive header height.
- Simplify the single-version state instead of showing oversized inactive navigation.
- Reduce the storage notice’s footprint.
- Show actual saving/sharing state where supported by application data.
- Keep Preview/Code, downloads, versions, and other existing actions working.

Adapt to the panel’s width, including a narrow panel inside a wide desktop window.

### Right panel

Replace the sparse, repetitive “Work session / Work” presentation with contextual information.

Use relevant references from both products while maintaining one consistent design.

Organize useful information into appropriate sections:

- Activity and task progress.
- Outputs and artifacts.
- Project and attached context.
- Resources actually used, including connectors, skills, and available computer/folder access.

Distinguish resources that are available, attached, and actually used.

Keep empty sections compact or reveal them when relevant. A simple answer should not require an open panel showing a short duration and empty Outputs explanation.

Respect the user’s open/closed preference. Provide clear entry points to outputs and previews. Preserve discoverability of meaningful progress, errors, and pending decisions when the panel is closed.

Support resizing, closing, reopening, and mobile presentation without losing task or conversation state.

The supplied ChatGPT start screen still shows a Chat/Work switch. Treat the owner’s unified experience as an AGI Workforce design decision; do not claim the screenshots prove that competitors universally removed their switches.

## 6. Unify Chat and Work at the architecture level

Provide one conversation experience that supports questions, tool use, multi-step tasks, and finished deliverables.

A user must be able to ask a question, request an action, inspect a result, ask a follow-up, and revise the result within the same conversation.

Inspect both existing execution paths. Unify their user-facing lifecycle while retaining separate execution engines where technically useful.

The architecture must account for:

- Conversation and message identity.
- Task/run identity and state transitions.
- Streaming responses and tool events.
- Approval requests and permission enforcement.
- Project context, attachments, and retrieval.
- Model and inference-provider selection.
- Artifacts, files, versions, and output ownership.
- Cancellation, retries, continuation, reconnects, and resumption.
- Persistence, history, memory boundaries, and session restoration.
- Usage accounting and failure handling.

Prevent duplicate submissions, tool side effects, outputs, and charges during retries or reconnections.

Preserve existing Chat and Work conversations through migration. Maintain readable historical attribution and access to prior outputs.

A simple question should use the appropriate lightweight path. More involved tasks should activate the required capabilities without requiring a manual mode switch.

Remove obsolete Chat/Work controls and labels after the unified behavior works. Preserve action-specific approvals and restrictions.

## 7. Give the assistant accurate product identity and capability awareness

The assistant must understand the distinction between:

- **AGI Workforce:** the product the user is interacting with.
- **Product creator/operator:** obtained from approved product configuration.
- **Model creator:** the organization that developed the underlying model.
- **Model:** the selected or actually executing model.
- **Inference provider:** the service running that model.

Changing the underlying model must not make the assistant identify the host product as Claude, ChatGPT, or another provider’s application.

For questions such as “Who made you?”, answer from trusted product metadata and verified model information. Explain the distinction briefly when relevant.

Do not claim AGI Workforce trained a third-party model or that the model’s creator built AGI Workforce.

### Live capability knowledge

Provide the assistant with concise, authoritative information about:

- Current application and available execution environments.
- Actual selected and resolved model/provider.
- Account entitlements and applicable limits.
- Available and discoverable tools.
- Runtime skills and their dependencies.
- Connected services and granted scopes.
- Selected projects, files, folders, and devices.
- Effective permissions.
- Relevant service health and availability.

The UI, assistant context, routing, and execution layer should use compatible authoritative state. Avoid independent hardcoded capability lists that drift apart.

Distinguish these states:

| State                | Meaning                                                           |
| -------------------- | ----------------------------------------------------------------- |
| Supported            | The product implements the capability.                            |
| Discoverable         | It can be found or loaded through the available mechanism.        |
| Available now        | Its required runtime and dependencies are usable in this session. |
| Connected/configured | Required service setup exists.                                    |
| Authorized           | The specific action and resource are permitted.                   |
| Used                 | Execution evidence shows it was used.                             |

A connected account does not authorize every possible action. An installed skill does not grant credentials or execution access.

Refresh capability knowledge when models, connections, permissions, account state, region, selected context, or execution environments change.

When asked “What can you do?”, describe concrete capabilities available in the current session and clearly identify useful features that require connection or setup. Expand the answer when the user requests a complete list.

When asked to perform an available task, use the appropriate capability and verify its outcome.

## 8. Implement on-demand runtime skills and the requested capability coverage

The examples supplied from Claude, Sarvam, and ChatGPT are a desired capability checklist. Investigate each category, identify what is implemented, partial, missing, or blocked, and include the required work in the plan.

Build missing capabilities in the finalized scope. Merely adding them to the assistant’s description does not satisfy this requirement.

### Runtime skill behavior

Use the existing skill architecture where possible. Implement or repair:

- A discoverable catalog with concise descriptions and activation conditions.
- On-demand loading of relevant instructions and supporting resources.
- Dependency checks for tools, packages, credentials, permissions, and runtimes.
- Selection of the appropriate execution path.
- Versioned skill definitions and efficient reuse within a session.
- Observable activation, execution, failure, and completion events.
- Correct integration with the conversation and session panel.

Keep the initial context compact. Load detailed instructions when needed rather than inserting every skill into every request.

Separate product-approved runtime skills from developer-only skills. Apply appropriate review and licensing when reusing skill assets or scripts.

Installing or activating a skill must preserve existing access controls.

### Capability checklist

| Category               | Target capabilities to investigate and implement                                                                                                 |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Research               | Web search, page reading, current information, multi-source synthesis, source attribution, and citations.                                        |
| Writing                | Drafting, editing, rewriting, summarizing, translation, resumes, proposals, and editable writing blocks.                                         |
| Documents              | Create and edit Word documents and PDFs; support applicable extraction, OCR, conversion, merging, splitting, and other requested PDF operations. |
| Spreadsheets           | XLSX/CSV creation and analysis, formulas, charts, data cleaning, and supported spreadsheet operations.                                           |
| Presentations          | Create and edit slide decks with genuine supported export formats and usable downloads.                                                          |
| Code and data          | Write, review, debug, and execute code; inspect authorized repositories; run calculations and data analysis in the available runtime.            |
| Visuals                | Image analysis, supported image generation/editing, charts, diagrams, mathematical rendering, and maps where implemented.                        |
| Interactive outputs    | Artifacts, web pages, calculators, dashboards, checklists, tables, forms, code previews, galleries, and appropriate interactive controls.        |
| Files                  | Read supported uploads and produce real DOCX, XLSX, PPTX, PDF, CSV, JSON, Markdown, HTML, code, and ZIP deliverables as applicable.              |
| Computer/browser tasks | Operate available browsers and desktop environments within the connected device and permission scope.                                            |
| Connected applications | Discover and use authorized integrations with accurate read/write/action scopes.                                                                 |
| Memory and continuity  | Distinguish current context, project knowledge, saved preferences, persistent memory, and searchable past conversations.                         |
| Scheduling             | Create and manage real reminders, recurring tasks, and monitoring through an actual scheduling/execution service.                                |

Include the integrations named in the examples in the inventory: Gmail, Google Drive, Docs, Sheets, Slides, Calendar, Meet, Slack, Notion, Jira, GitHub, Vercel, Neon, LinkedIn, and health-data connections.

Record the actual implementation, required permissions, available operations, and dependencies for each. Include missing integration work in the staged plan rather than claiming those services are already connected.

Use controlled test accounts and fixtures for verification.

Ground completion claims in execution evidence. Files must exist and open; downloads must resolve; schedules must be registered; citations must come from retrieved sources; saved memory must use the configured persistence mechanism.

Describe AGI Workforce’s actual limitations and policies. Competitor descriptions do not establish AGI Workforce’s network access, retention, authorization, or privacy behavior.

## 9. Redesign the model catalog and selector

Keep the following concepts separate in the shared catalog:

| Entity             | Required meaning                                                           |
| ------------------ | -------------------------------------------------------------------------- |
| Model creator      | Organization that developed the model; supplies creator name and logo.     |
| Model              | Exact model/version and its verified capabilities.                         |
| Inference provider | Service through which the model runs.                                      |
| Deployment/route   | Endpoint, execution region, availability, and route-specific restrictions. |
| Price              | Rate, currency, unit, effective date, and evidence source.                 |

Use this catalog consistently across selection UI, assistant awareness, routing, defaults, pricing display, and usage accounting.

### Required selection hierarchy

**Creator company logo → creator company name → model → inference provider.**

For each creator, show the relevant currently selected, previously selected, or economical default model.

A model served by several providers must retain its creator identity. Represent genuine provider-specific differences accurately.

Design and finalize:

- The compact composer control.
- Collapsed creator rows.
- Expanded model selection.
- Inference-provider selection.
- Search and filtering where useful.
- Loading, unavailable, empty, and error states.
- Narrow desktop and mobile layouts.
- Keyboard navigation, focus, accessible labels, and selection states.

Use real company logos from appropriate assets. Keep the compact control understandable without exposing the entire catalog hierarchy at once.

The expanded interface should make capability, availability, and price differences easy to inspect without becoming a wall of descriptions.

### Selection precedence

Document the persistence scope and apply a deterministic policy:

1. Current explicit, valid conversation selection.
2. Applicable last valid selection.
3. Configured user or workspace default.
4. A verified economical option that satisfies the request and regional constraints.

Preserve explicit choices. A remembered choice must not overwrite a newer selection.

Evaluate cost only among eligible options. Eligibility includes the required modality, context capacity, tools, runtime compatibility, account access, region restrictions, and availability.

Define how economical defaults are calculated when input, output, cache, or other prices differ. Unknown prices must not be treated as zero.

If automatic inference-provider selection is offered, document its rules and record the actual provider used. Fallback must respect the user’s selection policy, capabilities, spending constraints, and regional restrictions.

## 10. Refresh outdated models and integrate Sarvam AI Token Factory

### Model refresh

Inventory all active model entries, defaults, aliases, router mappings, provider adapters, UI labels, capability flags, price tables, and documentation.

Verify current offerings using official provider documentation and available provider APIs at implementation time.

Record:

- Exact API identifiers and display names.
- Creator and supported inference providers.
- Lifecycle status and replacements where applicable.
- Relevant modalities, tools, structured output, streaming, context limits, and effort controls.
- Regional availability and route restrictions.
- Pricing units, source URLs, effective dates, and verification dates.

Update outdated active offerings and defaults to verified supported choices.

Preserve historical identifiers and attribution needed to reopen conversations, inspect old outputs, and reconcile usage. Handle deprecated selections through an explicit migration or recovery policy.

Screenshot labels and competitor responses are research leads; they are not sufficient evidence for valid API identifiers or feature support.

### Sarvam AI Token Factory

Add Sarvam AI Token Factory through the existing provider architecture.

First verify its current official:

- Authentication and endpoints.
- Model identifiers and availability.
- Supported request/response formats.
- Streaming and cancellation behavior.
- Tool calling and structured-output support where applicable.
- Supported modalities and limits.
- Usage reporting, rate limits, errors, pricing, and regional availability.

Integrate it with the model catalog, routing, skill eligibility, error handling, usage accounting, and UI.

If its verified offerings include models developed by other organizations, group those models under their actual creators and list Token Factory as an inference-provider option.

Use authorized credentials through the project’s existing secret-management approach.

Verify live behavior where credentials are available. If live access is unavailable, implement and test the adapter using appropriate fixtures, then explicitly mark live verification as blocked.

## 11. Implement regional selection and pricing correctly

Define these separately:

- Region used for catalog ordering and recommendations.
- Language and localization preferences.
- Account billing country.
- Display and billing currency.
- Provider availability.
- Actual execution region.
- Required data-residency or routing constraints.
- Creator origin, if used as an explicit recommendation preference.

Document how each value is obtained and which source has authority.

Allow explicit user preferences within actual availability and policy constraints. Language or timezone must not silently determine billing country or execution location.

Use regional relevance to order or recommend eligible models, while preserving valid explicit choices and accurate creator/provider information.

Keep pricing concepts separate:

- Inference-provider costs.
- AGI Workforce customer charges.
- Subscription entitlements and usage limits.
- Regional product prices.
- Currency conversion.
- Applicable taxes and rounding rules.

Use existing approved commercial rules. Prepare any new regional retail pricing or charging policy as a concrete decision to finalize before rollout.

Display clear units and currency. Label estimates appropriately. Handle unavailable or outdated pricing honestly.

Record the actual model, provider, rate version, and relevant region used for a billable execution. Verify calculations, retries, and fallback behavior so displayed choices and recorded usage remain consistent.

## 12. Use competitor references and maintain the screenshot checklist

Review the existing `chatgpt` and `claude` screenshot folders and every attached screenshot.

Use references selectively for a coherent AGI Workforce design. Preserve AGI Workforce’s own product identity and verified behavior.

Maintain `screenshots-needed.md` alongside the QA records.

For each missing or insufficient reference, record:

- Product and application/surface.
- Feature, content type, and exact state required.
- AGI Workforce requirement it informs.
- Exact chat prompt needed to produce the relevant content.
- Navigation, selections, clicks, or other steps required.
- What must be visible in the capture.
- Relevant prerequisites where known.
- Status and screenshot path once captured.

Reuse suitable references. Continue work supported by existing evidence while tracking missing captures.

Maintain the relationship between each AGI Workforce before/after screenshot, the defect it demonstrates, the reference used, and the implemented correction.

## 13. Implement and verify one application and one issue at a time

Follow the owner’s documented application order. Run only the application currently under test and the services it needs.

Verify that commands, builds, development servers, and screenshots refer to the intended branch/worktree.

For each screen or meaningful state:

1. Reach it through real navigation.
2. Capture its actual appearance.
3. Use the relevant controls and complete the intended task.
4. Identify the next concrete defect.
5. Reproduce and diagnose its cause.
6. Fix it within the finalized design.
7. Rebuild or reload.
8. Repeat the same interaction under the same conditions.
9. Capture and compare the result.
10. Record verification and continue.

If several issues exist on a screen, resolve them one at a time. Move on when the relevant checks pass or a specific blocker prevents progress.

Inspect content below the fold and meaningful transient states: menus, dialogs, loading, streaming, errors, permission requests, attachments, populated/empty views, and long content.

Check supported rendering of tables, code, math, diagrams, writing blocks, images, files, maps, citations, artifacts, and connector/tool cards.

Use the actual host for each surface:

- Browser for web.
- Device, simulator, or emulator for mobile.
- Native application for desktop.
- VS Code for its extension.
- Chrome for its extension.
- Real terminal sessions for CLI.

For CLI, inspect output, wrapping, prompts, keyboard interaction, cancellation, errors, exit codes, and redirected output where supported. Use screenshots when useful.

When a defect has a shared cause, inspect and fix the affected implementations across surfaces. Record their runtime verification for their turn. Code inspection alone does not count as a runtime pass.

Use focused regression checks for real risks. Revisit passing checks only when subsequent changes could affect them.

### Required end-to-end checks

Verify representative scenarios covering:

- Product identity under different model creators and providers.
- Capability answers with and without configured integrations.
- On-demand skill/tool discovery and execution.
- A skill whose required dependency is unavailable.
- Revoked or changed permissions during a conversation.
- Question → task → output → follow-up → revision in one thread.
- Real file generation, opening, and downloading.
- Persistence, history, and existing Chat/Work session migration.
- Actual scheduling and memory operations where implemented.
- Explicit model selection overriding remembered/default choices.
- Exclusion of an unsuitable cheap model from automatic selection.
- Correct provider resolution and constrained fallback.
- Regional availability and pricing changes.
- Sarvam responses, streaming, usage, and error handling.
- Composer and panel behavior at narrow and wide sizes.
- Compact and expanded selector behavior in both themes.

Keep visual, functional, and integration evidence separate. A screenshot cannot prove correct billing, permission enforcement, persistence, or task execution.

## 14. Completion, blockers, and handoff

Continue until the finalized scope is implemented and verified or only clearly documented blockers remain.

A blocked item must identify the exact missing credential, dependency, environment, decision, or external capability and the smallest action required to proceed.

Keep useful independent work moving while blocked items await resolution.

At each checkpoint, update:

- Completed requirements and evidence.
- Implemented work awaiting verification.
- Remaining work and dependencies.
- Current issue and reproduction steps.
- Branch/worktree and relevant revision.
- Next application, screen, or implementation task.
- Exact next action for a new agent.

When resuming, read this record and verify the current repository state before continuing. Preserve prior evidence and avoid repeating unaffected completed checks.

The final report must state:

- What changed and why.
- The finalized design and architecture decisions.
- Fable’s actual contribution or the recorded consultation blocker.
- Capabilities implemented and demonstrated.
- Models refreshed and sources used.
- Sarvam integration and live-verification status.
- Regional selection and pricing behavior.
- Coverage by application.
- Representative before-and-after screenshots.
- Tests and workflows actually completed.
- Remaining defects, blockers, and owner decisions.

Keep the full specification and evidence in the repository. Keep progress updates and the final chat summary concise and useful.

**Begin by persisting this brief, inspecting the implementation and installed skills, and preparing the reference inventory, Fable consultation, and concrete design package. Then implement the finalized plan through the screenshot–fix–verify loop.**

## Appendix B: owner correction brief, 25 November 2026 (verbatim)

This brief supplements the 25 November brief above; it does not replace it. Section 4 of it supersedes the catalog design proposed in revision 1.

Revise the proposed composer, model selector, permission interactions, and right panel before treating these designs as finalized.

Preserve the existing master improvement brief. Add these corrections to the same project record, and record which earlier design decisions they supersede.

I have recently changed how the model selector looks and behaves. Inspect the current implementation and my recent changes before editing it. Build on those changes and preserve unrelated work.

1. Overall design direction

The interface should feel plain, compact, consistent, and carefully designed.

Use the supplied Claude composer references for spacing, simplicity, and control grouping. Use relevant ChatGPT references where they improve project access, files, outputs, and contextual panels.

Apply the installed Unslop and Taste skills. Follow the existing orchestrator/Fable architecture process for structural changes.

Keep these principles throughout:

Give the conversation and the user’s draft most of the available space.

Use spacing, alignment, and typography to organize controls.

Keep secondary controls visually quiet.

Keep useful features discoverable.

Use concise product copy.

Preserve the user’s explicit choices.

Base displayed state on actual application state.

Design annotations belong outside the proposed product interface. Detailed implementation explanations belong in the project documentation.

2. Correct the composer structure

Remove the square around +

I do not like the visible square around the attachment/add button.

Use a plain + icon at rest, following the supplied references. Preserve a generous invisible click/touch target, an accessible label, and clear hover and keyboard-focus feedback.

Do not replace the square with another permanently outlined container. Apply the same restraint to other secondary toolbar icons.

Use a plain row beneath the input

The earlier annotation “Nothing sits under the composer” misinterpreted my preference.

I want useful controls beneath the input, sitting directly on the page background. Remove the separate shaded shelf, attached tray, or partial-width container.

A clean footer can contain project/context, model settings, permissions, and other appropriate controls without creating another large visual block.

Preserve the typing area

The proposed reply composer places the project chip, attachment control, model selector, and send button on the same line as the draft. This leaves too little room for typing.

Give the draft most of the input width. Place secondary settings in the plain footer and position actual attachments near the draft.

A compact reply height should be the starting height. Allow the input to grow for multiline text, pasted content, and other supported input.

Keep controls predictable

Design a coherent relationship between:

Empty conversation.

Active conversation.

A task running.

A pending approval.

A populated draft.

Attached or uploading files.

Narrow panels and mobile layouts.

Keep attachment, model, project, permission, dictation, and voice controls easy to locate across these states.

Preserve drafts, attachments, selected context, focus, and cursor position during layout changes.

3. Resolve Send, Stop, dictation, and skills

Sending while work is running

The proposed running state invites the user to add a message but shows only Stop.

Show exactly how a user submits a message while a task is running, including on touch devices. Keep Stop accessible while providing a clear submission action when there is a valid draft.

Define whether the submitted message steers the current task, queues a follow-up, or starts another supported interaction.

Typing must remain draft editing. Only explicit submission should trigger execution or steering.

Consistent Send states

Use one consistent rule for enabling Send across desktop, mobile, empty, and reply states.

An empty-looking input should not show an active Send button unless there is actual supported content ready to submit.

Dictation and voice

Keep direct access to dictation where it is an intended primary input method. Do not automatically bury it inside the attachment menu to make the layout look smaller.

Distinguish dictation from a live voice conversation. Put device, language, and related settings in appropriate menus.

Skills and attachment discovery

Show what opens from +, where users discover runtime skills and connectors, and how they add or remove context.

If slash commands are supported, design their actual discovery and selection flow.

Demonstrate uploading, upload failure, removable attachments, long filenames, and project selection. These flows must be usable within the clean composer design.

4. Replace the proposed model catalog with my updated selection pattern

I do not like the current catalog design with large nested sections, a provider card embedded inside a model row, repeated descriptions, and excessive controls shown simultaneously.

Use this company-row structure:

[Company logo] [Company name] [Selected model ▾]

The company is the organization that created the model. The inference provider is a separate choice.

Use actual company logos from appropriate assets. Keep company identity clear and use a consistent logo size and alignment.

Company rows

Each company row should display:

Its logo.

Its name.

The relevant selected or remembered model.

A clear control for choosing another model from that company.

Clearly distinguish the company/model currently active in the conversation from remembered selections shown for other companies.

Opening or exploring a company’s options must not silently change the active model.

Clicking the model

Clicking the model portion of a company row should open the model choices for that company.

Show the latest supported version of each distinct model family that the product offers from that company.

“Latest versions” does not mean showing only one flagship model. Preserve the choice among the company’s different current families and applicable variants.

The normal selection list should:

Contain models from the selected creator.

Use verified model names and identifiers.

Show the latest supported versions.

Avoid duplicate entries for superseded versions.

Indicate the current selection clearly.

Keep capability and price information concise and useful.

Use a compact popover, focused view, or appropriate mobile sheet. Avoid expanding every model and provider into one large nested catalog.

Selecting and saving a model

When the user selects a model:

Update the company row immediately.

Make the selection active for the current conversation when chosen from that conversation’s selector.

Save the preference at the appropriate scope.

Preserve the remembered choices for other companies.

Keep the selected model visible after the menu closes.

Document the persistence rules for conversation selections and remembered preferences. A saved preference must not overwrite a newer explicit selection.

The next time the user returns to that company, retain their previous valid choice.

5. Offer inference-provider choice after model selection

Once a model is selected, provide a clear, separate way to choose its inference provider.

The flow should be understandable:

Choose company/model → choose or change provider → retain the choices.

The provider control should be compact and easy to find. It should not require displaying a large provider card inside every model row.

Show providers that actually serve the selected model. Represent availability, account access, connection requirements, regional restrictions, and pricing accurately.

When the user selects a provider:

Save the preference at the documented scope.

Use that provider for the selected model.

Keep the chosen provider inspectable.

Record the actual provider used for execution.

When changing models, preserve the provider preference if it remains compatible. If it does not, explain the situation and present valid alternatives.

If there is only one usable provider, show that clearly without adding an unnecessary selection step.

Keep creator and provider identities separate. A model remains associated with its creator even when another company serves it.

6. Make user choice the governing rule

I prefer users to choose the models and providers they like.

Price, recommendations, regional relevance, and capability information should help users make that choice.

Do not replace a valid explicit choice simply because another model is cheaper, more popular, regionally preferred, or recommended by the router.

Automatic selection may remain an optional feature where supported, but it must have a clear meaning and must not be imposed on users who selected a model or provider.

Distinguish:

Automatic model selection.

Automatic inference-provider routing.

Permission or approval automation.

Do not use an unexplained “Auto” control for several different concepts.

Treat selecting an automatic policy as an explicit choice too. A remembered fixed model must not silently override it.

For users without a selection, apply the documented default behavior and make it easy to change. An economical recommendation must not become a reason to hide other available current models.

If an explicitly selected model or provider becomes unavailable, explain the problem and offer alternatives. Follow only fallback behavior the user has actually enabled.

7. Keep the model selector understandable in every size

Design and demonstrate:

The compact composer control.

Collapsed company rows.

A company’s model menu.

A selected model.

Provider selection.

Applicable effort settings.

Loading and catalog errors.

Unavailable options.

Narrow desktop panels.

Mobile layouts.

On desktop, preserve the requested company logo, company name, and model relationship.

On narrow screens, keep a readable model name. A creator logo alone does not identify which model is selected.

Move lower-priority details into the menu before removing essential identity. Make current model and provider information easy to inspect.

For mobile, show the complete interaction: opening, choosing a company/model, choosing a provider, returning, closing, and retaining the selection.

Use consistent selection indicators and keyboard/focus behavior. The user should understand which choices are active, remembered, or unavailable.

8. Correct model settings, pricing, and error handling

Model-specific settings

Thinking and effort controls must reflect the settings supported by the selected model and provider.

Do not use a universal “Off / On / Max” control unless those values accurately map to the selected route.

Preserve compatible settings when switching models. Explain or visibly resolve incompatible settings.

Latest-model policy

Verify current model families, versions, availability, and identifiers using official sources during implementation.

Do not treat screenshot labels as authoritative API information.

Apply the latest-version policy to ordinary new selections while preserving historical model/provider metadata and access to old conversations and outputs.

If a saved selection no longer qualifies or becomes unavailable, handle it explicitly. Do not silently rewrite historical attribution or switch an active conversation to a different model.

Pricing and region

Keep prices concise and comparable.

Show understandable units and the applicable display currency. Distinguish customer charges from provider costs.

Do not assign display currency solely from the model creator’s country.

Clarify whether a region label describes availability, execution location, or a routing/residency restriction. Use the actual reason when an option is unavailable.

Recommendations and regional ordering must preserve valid user preferences.

Error messages

A catalog-loading failure does not prove that the selected model still works.

Use accurate recovery text, preserve the existing selection where possible, and distinguish catalog errors from unavailable models, missing provider access, and inference failures.

Replace awkward or unsupported labels such as “Pick only by hand,” “Fastest,” or “Most capable” with concise, accurate information.

9. Improve permission interactions

Design permission requests around the specific action.

For an email, provide a reviewable message, including the sending account, recipients, subject, body, and attachments where applicable.

Use clear actions such as Send, Edit, or Cancel when those match the operation.

“Always in this chat” must not imply an undefined permission grant. If persistent permission choices are supported, state their action and resource scope.

Keep permission settings discoverable through a quiet control without restoring the long notice above the composer.

Ordinary authorized tasks should proceed without an unnecessary Start confirmation. Show plans when useful, and pause when an actual user preference, permission rule, or consequential decision requires review.

10. Refine the right panel around useful outcomes

Keep the right panel contextual and respect the user’s open/closed preference.

A simple answer should not open an empty task panel.

For actual tasks, organize:

Relevant progress.

Required decisions.

Outputs.

Attached context.

Resources actually used.

Make the requested result easy to find. In the CSV example, show the requested total as well as the file. Keep execution duration and step counts secondary.

Define whether the panel represents the current task, a selected earlier task, or conversation-wide resources. Keep its title, status, and contents consistent with that scope.

Resolve the example that shows running code and waiting for email approval together. Separate alternative states or identify concurrent activities clearly.

Demonstrate opening outputs, artifact previews, reopening the panel, resizing, failure, cancellation, partial completion, and retry.

Closing the panel must not stop the task or discard the selected output. Temporary content changes must not unexpectedly close a panel the user is reading.

11. Review the complete application, then implement

Show the revised designs inside realistic application layouts.

Include:

Empty and populated composers.

Multiline drafts.

Attachments and upload states.

Open menus.

A running task with a draft ready to submit.

A pending permission request.

Completed and failed tasks.

Model and provider selection.

Wide, narrow, and mobile layouts.

Both supported themes.

Use realistic, coherent examples. Keep design explanations outside the interface.

Update the existing master record with these requirements, finalized decisions, screenshots, verification criteria, and remaining work. Record that this company/model/provider selection pattern supersedes the earlier catalog proposal.

The broader requirements for unified Chat/Work, accurate capability awareness, runtime skills, model refresh, Sarvam integration, regional behavior, and all maintained applications remain in force.

Prepare a concrete revised design for any unresolved material choices. Use the preferences already stated without repeatedly asking me to approve them again.

Once the relevant design and architecture are finalized, implement in bounded stages and follow the existing screenshot → fix → verify process. Preserve recent changes and document the exact continuation point for another agent.

- 2026-11-26 owner decision needed: which models count toward the weekly flagship cap. Today no model does (managed-flagship-cap-unmetered): the flagship check looks for two slot names no model uses, and (model name) and (model name) have no slot.
