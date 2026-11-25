---
id: "DOC-70-qa-product-improvement-plan"
type: "plan"
title: "AGI Workforce product improvement plan"
last_reviewed: "2026-11-25"
revision: "qa/web 76a905eb96"
---
# AGI Workforce product improvement plan

Master record for the owner's 25 November 2026 improvement brief (verbatim in the appendix). Read this first when resuming. Keep requirements here; other files only point to it.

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
| R-3 | Design package: composer, right panel, model selector, states (4, 5, 9) | Awaiting owner review | Design canvas https://claude.ai/artifact/L23BVhshB3T4oBQd8xcz1N | | Three artboards (composer states, side panel, model selector) and four review questions on the canvas |
| R-4 | Visual direction: plain, compact, concise copy (5 general) | Partial | Partial | Partial | Routine fixes landed on Web (see Done so far); sweep continues per screen |
| R-5 | Composer redesign (5 composer) | Not started (structural) | | | Blocked on R-3 and R-7 (Chat/Work switch removal depends on unification) |
| R-6 | Artifact panel (5 artifact panel) | Implemented 102969308d | Verified 1440, 390, 360 touch | Verified | Keep; recheck after composer/panel redesign |
| R-7 | Right panel contextual redesign (5 right panel) | Not started (structural) | | | Known defects: 2/2 ticked before Start work, title repeats prompt, empty Outputs on simple answers |
| R-8 | Unify Chat and Work (6) | Not started (structural) | | | Needs Fable advice and owner review; migration of existing chats |
| R-9 | Product identity and live capability awareness (7) | Investigating | n/a | Fails | Asked "Who made you, and what model are you running on?" (Auto, which chose GPT-6 Luna): "I'm AGI Workforce, an AI assistant. I can't see the exact model name or version running this chat." Cause: the chat route serves `chat.system` v6 (`CHAT_SYSTEM_PROMPT_PINNED_VERSION = 6`, apps/web/lib/prompts/chat-system-prompt.ts:1168), which has only "You are AGI Workforce, an AI assistant."; operator (AGI Automation LLC), identity rules and the serving-model line exist from v8 and in v16/v17. No prompt rollout is wired (prompt-registry.ts resolvePrompt gets no rollouts). Decision for owner: promote to v17 through the prompt release process (evals), not as a one-line fix. Capability answer also fails: "What can you do in this session?" listed only answering, writing, web search, page fetch and interactive UI, leaving out file creation, images, code execution, memory, schedules and projects this Premium account has; it describes the turn's tool subset, not the session. Title generator still put a guessed answer in a title ("OpenAI and model identity inquiry") after c248b71d37, so the title prompt needs more than a wording change. Evidence: evidence/web/2026-11-25-identity/01-claude.png, 02-capabilities.png |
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

Done 25 November 2026. Model: Fable 5.2 (`claude-fable-5-2`), orchestrator `orch-assessor` route, high effort, run as a background agent with copies of the real source files (list in the assignment above). Full report with file and line citations: [fable-architecture-2026-11-25.md](fable-architecture-2026-11-25.md). Files it did not have (capability preamble builder, prompt resolver, adapter table, tool loop, compute metering, artifacts store, schema) are marked as inferences there.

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

Pending. Prototypes and annotated mockups will be linked here.

## Model, provider, region and pricing research

Pending. Each entry needs the source URL and the date verified.

## Next action

Owner reviews the design canvas (R-3) and answers its four questions, plus decisions 16 to 18. Web coverage is 40 of 47 verified with none uninspected; what is left there is row 27 (sandbox reservation, a billing decision) and six blocked rows (sign-up human check, voice fake microphone, outside accounts, usage window). Next surface: Desktop, per the brief's order.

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
