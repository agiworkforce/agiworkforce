---
title: Design revision 3, composer, model selector, permissions and session panel
status: Current
owner: Repository maintainers
updated: 2026-11-26
---

# Design revision 3

Current revision of the composer, model selector, permissions and session panel design. It supersedes revision 2 where they differ (listed below). The owner's brief is stored verbatim in the appendix.

- Canvas: https://claude.ai/artifact/L23BVhshB3T4oBQd8xcz1N, page "Revision 3" (revision 2 and revision 1 pages kept for comparison).
- Architecture review for this revision: [fable-r3-review.md](fable-r3-review.md) (Fable 5.2, 26 November 2026), building on [fable-architecture-2026-11-25.md](fable-architecture-2026-11-25.md).
- Plan and earlier decisions: [product-improvement-plan.md](product-improvement-plan.md).

## Status

| Item | Status |
|---|---|
| Revision 3 design (six artboards, one working prototype) | Designed, published 26 Nov |
| Prototype logic checks (1,920 state combinations, selection, draft, provider) | Verified in Node with a stand-in runtime, 0 failures |
| Markup well-formedness of all six boards | Verified |
| Text contrast of the palette, light and dark | Verified, lowest 4.87:1 |
| Rendering on the canvas at desktop and narrow widths, keyboard, touch | Not yet checked in a browser |
| Fable architecture review | Done; recommendations below are not yet implemented |
| Production changes (composer, selector, panel, Chat/Work unification, Sarvam, catalog refresh) | Not started; blocked on owner review of this revision |
| Reference screenshots | Claude desktop session panel received 26 Nov and applied; others listed below |

## Artboards

| Board | Shows (brief section 14 item) |
|---|---|
| R3-App (interactive) | Prototype controls above the frame, outside the product: scenario (empty, 2 + 2, CSV task, What can you do), run state, catalog state, column width. Demonstrates 1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 14 and selection persistence, company scrolling, input growth, panel open and close, preview and back. |
| R3-Dark (interactive) | The same prototype in the dark appearance (16). |
| R3-Composer | Empty, ongoing, narrow with the reminder above, long draft with attachments, the four primary actions, inline activity and its static states (1 to 6). |
| R3-Model | Closed control wide and narrow, three companies with scroll, families, after choosing, provider, Sarvam route with price unavailable, catalog loading, refresh failed, unavailable route at send time (7 to 9). |
| R3-Panel | Full panel with all five sections, earlier steps expanded, output preview with back, completed, failed, stopped, waiting, two operations, phone sheet (11 to 14). |
| R3-Permission-Artifact | Email permission request beside the action, Ask / Auto menu, artifact viewer wide and narrow with storage details (10, 15). |

## Decisions (R3-1 to R3-12)

- **R3-1 Composer layout.** Inside the card: the writing area, then one row with a plain `+` (no border, tile or pill; 36 px target, 44 px on touch, hover fill, focus ring) at the left, the model selector at the right, dictation, and one primary action at the far right. The field grows to eight lines, then scrolls. Attachments sit above the text as chips with name, format or upload state and a remove control.
- **R3-2 Primary action.** Idle with nothing to send: voice conversation. Draft or sendable attachment: Send. Task running, no draft: Stop. Task running with an update typed: Send update, with Stop beside the inline task status. Typing never submits, restarts or cancels a run. The microphone always dictates.
- **R3-3 Footer.** On the page background, no tray: Project selector left, "AGI can make mistakes" centred, Ask / Auto right. The reminder shows only after the first user message is sent. When the composer is narrower than about 420 px (measured on the composer, so an open panel counts) the reminder moves to one centred line above the input and the footer keeps Project and Ask / Auto. Files and connectors are reached from `+`.
- **R3-4 One conversation.** No Chat / Work toggle. The empty screen has a short greeting and a taller composer; a started conversation uses the compact reply composer. Draft, attachments, project, model, provider and permission setting survive resizing, menus, the panel and run changes.
- **R3-5 Activity in the transcript.** The current action ("Creating fruit-prices.csv") sits under the user message, aligned with the answer, with a left-to-right shimmer only while running; static when done, failed, stopped or waiting, and under reduced motion. No invented step counts, percentages or times. Plain answers show no activity.
- **R3-6 Model selector.** Closed: logo, company, model, chevron; when narrow the company name goes first and the model name stays. Open: company rows (logo, company, model with "In use" or "Last chosen"), three visible, more by scrolling with a visible scrollbar and a "Scroll for more companies" hint. The model part opens that company's families (latest verified version of each family) with a back row. Choosing commits, updates the row and is remembered per company; browsing changes nothing. Inference provider and Effort sit below the list, outside the scroll. Effort shows only the values the model and route support.
- **R3-7 Precedence.** Explicit conversation choice, then the remembered per-company model and per-model provider, then configured defaults, then an economical eligible default only when nothing applies. Never substitute a cheaper model for an explicit choice. Unknown price is never free. No automatic model-routing option.
- **R3-8 Provider and catalog states.** A separate provider list per model with region and price; unavailable routes say why and stay unselectable; changing provider never changes the model or creator. Catalog loading, refresh failed (saved list shown, current model "not checked") and price unavailable are explicit states. At send time an unavailable route explains itself and offers valid alternatives.
- **R3-9 Ask / Auto.** A permission setting, below the composer on the right. Ask: asks before actions that send, buy, delete or change things outside the chat. Auto: runs actions already allowed and still asks when a rule or the workspace requires it. Saved permissions open from the menu. No permanent banner.
- **R3-10 Permission requests.** Beside the action in the thread, with the details needed to decide (an email shows recipient, subject, body and attachment). Scopes offered only when the runtime supports them: the email offers send once, edit, don't send; a file write offers Allow once, Allow for this chat, Deny (subject to the grant store, Fable c). A decision resumes the same run.
- **R3-11 Session panel.** One divider, no masthead, a close control. Sections in order when they have content: Progress (thin timeline, current step marked, older steps behind "N earlier steps"), Outputs (thumbnail for the main output, then icon, filename, format rows; filenames wrap), Browser and profile ("Chrome · Personal", "Checking tabs"), Computer use (current action and a preview), Used in this session (uploads, connectors, skills, computer and folder actually used). An output opens a focused preview with "Session" to go back. Closing never stops a task; decisions and errors stay in the thread. On phones it is a full-width sheet.
- **R3-12 Artifact viewer.** Title (wraps) and type with a one-line storage status, then Preview / Source, Copy, Download and More; narrow widths move actions into More. Version controls only when there is more than one version. Storage details open from the status line. Saving is not described as publishing; status lines must be checked against the storage code before shipping.

## Superseded

| Revision 2 decision | Replaced by |
|---|---|
| D-1 footer row with `+`, dictation, voice, project, model and approvals under the card | R3-1, R3-3 |
| D-2 Queue while running, steering by chevron or long-press | R3-2 |
| D-8 new users start on Automatic; D-9 three automations with three names | R3-7, R3-9 |
| D-12 action-specific buttons only | R3-10 (scope choices allowed where the runtime supports them) |
| D-14 panel shows the result first, steps last | R3-11 |
| Implemented stages S1a (Queue) and S1b (footer with `+` and model) | Need rework to R3-1 to R3-3 (Fable e) |

D-3 (one Send rule), D-4 (dictation stays direct), D-6 (attachments), D-10 (effort from the model), D-11 (prices and errors) and D-15 (completion notice) remain.

## Architecture dependencies (from the Fable review)

1. Send update: one endpoint; the server decides whether the update steers the running run, waits as the next turn, or answers a waiting checkpoint, and shows that disposition. Each update carries its own id. Unverified: whether the existing steer path accepts runs held for a person.
2. Events: per-run sequenced events (`run.state`, `operation.*`, `approval.*`, `output.created`, `update.*`) feed the inline line and Progress. The inline line shows waiting-on-you first, then failure, then the latest in-flight operation.
3. Permissions: Allow once for every checkpointed action; Allow for this chat only for read, search and sandbox actions, after a chat-scoped grant store exists (none seen). The decision binds to approval id, operation key and input hash.
4. Resolver: stored Automatic becomes "no explicit choice"; remove the credit-shortfall swap to a cheaper model and the zero price defaults; store attribution on each message.
5. Migration: keep S1b's structure, relabel Queue to Send update behind a flag, build S3, S5 and S6 straight to revision 3; catalog work stays a separate track.
6. Capability registry: one server capability snapshot for UI, prompt, tools and permissions (25 Nov report 2.2); not built.
7. Sarvam AI Token Factory: one OpenAI-compatible provider; streaming, tools, usage fields, regions and prices unverified, blocked on a credential.

## Owner decisions (new or changed in revision 3)

1. What Pro buys once the Work label is gone (now blocks removing the toggle).
2. Does Enter send an update while a task runs?
3. Remove Automatic entirely or keep it as a non-default row; what current Automatic users are told.
4. Which company a new chat starts on.
5. What Auto may approve (recommended: never consequential actions).
6. Whether remembered choices get the same no-substitution rule as explicit ones.
7. Where a "this chat" grant lives and where it is revoked.
8. Approved company logo files for the selector.

## Capability inventory (brief section 10)

Status from QA records in `knowledge-base/70-qa/results/` and today's testing; "unverified" means no run this week. The shared capability registry itself is missing.

| Area | Status | Evidence |
|---|---|---|
| Research, web search, citations | Implemented (web) | Deep Research, coverage row 45 |
| Past-chat retrieval | Unverified | |
| Writing, editing, summary, translation | Implemented | general chat |
| Word, PowerPoint, Excel, PDF files | Implemented on web; Excel formulas need the office sandbox template | rows 16, 17 |
| Code run, data analysis | Implemented in the cloud sandbox | Work runs, project file compute |
| Repository work | Partial: Cloud Code needs the GitHub App | owner decision list |
| Charts, dashboards, interactive artifacts, sites | Implemented on web | live artifacts, Sites publish |
| Image understanding, generation, editing | Unverified | |
| Browser work | Implemented through the Chrome extension | Chrome X-1 to X-7 |
| Desktop control, local files, shell | Partial: desktop app and CLI; not rerun this week | |
| Connected apps | Partial: directory works; OAuth connections not exercised | row 29 |
| Memory and personalization | Implemented; Chrome and VS Code now say when memory is off | rows 26; 26 Nov fixes |
| Scheduling and ongoing tasks | Implemented | row 28 |
| "Who made you" and "What can you do" from a registry | Missing | Fable 25 Nov 1.2 |

## References received

Four screenshots of the Claude desktop app (dark), sent by the owner on 26 November 2026, showing its session panel, composer and canvas. Adopted into R3-11: section headings in body size, one thin line for Progress with the current step brightest and others dimmed, a bounded Progress list that scrolls (the area the owner circled), the browser heading with profile and a switch control above an icon row, and "Used in this session" rows with an icon, a label and a right-aligned value (including web search). Not adopted, because this brief says otherwise: the model in the footer (R3-1 keeps it in the composer), the generic Computer use paragraph (R3-11 shows the current action), the elapsed timer beside the activity line (R3-5), and truncated output titles.

## Screenshots needed

The reference folders were not checked in this pass. Each needs a signed-in account on the named product.

| # | Product, platform | State | Question it answers | Prompt or steps | Access | File | Status |
|---|---|---|---|---|---|---|---|
| 1 | ChatGPT web | Composer, empty and with a draft | Placement of `+`, model, dictation and voice | New chat; type "hello" | Any plan | chatgpt-composer-states.png | Needed |
| 2 | Claude web | Composer, empty and with a draft | Same | New chat; type "hello" | Any plan | claude-composer-states.png | Needed |
| 3 | ChatGPT web | Model menu open | Row density and grouping | Click the model name above the thread | Plus | chatgpt-model-menu.png | Needed |
| 4 | Claude web | Model menu open, "More models" | Same | Click the model selector in the composer, then "More models" | Pro | claude-model-menu.png | Needed |
| 5 | Claude web | File task running, then done | Inline activity and panel | "Create fruit-prices.csv with apples at 1.20, bananas at 0.80, and oranges at 1.50, then show the total" | Pro, code execution on | claude-file-task.png | Needed; the panel may not open for this prompt |
| 6 | ChatGPT web | Agent or tool permission request | Permission copy and buttons | Agent mode; "Email Dana the total" with Gmail connected | Plus, Gmail connector | chatgpt-permission.png | Needed |
| 7 | Claude web | Artifact open, narrow window | Toolbar overflow and title | Ask for a short document; resize the window to about 800 px | Pro | claude-artifact-narrow.png | Needed |
| 8 | Claude and ChatGPT phone apps | Composer and model sheet | Phone sheet patterns | Open a chat; tap the model | Paid plan | phone-model-sheet.png | Needed |

## Next action

1. Owner reviews the Revision 3 page, starting with the R3-App prototype.
2. After approval, check rendering, keyboard and focus, reduced motion and narrow widths in a browser on the canvas.
3. Implementation, one stage at a time with the screenshot, fix and verify loop: relabel Queue to Send update (behind a flag) and move `+` and the model into the card (S1 rework); then the model selector (S3, R3-6 to R3-8); provider and effort (S4); permission requests (S5); session panel (S6). Chat/Work unification follows the Fable migration stages once owner decision 1 is made.

## Appendix: owner brief, 26 November 2026 (verbatim)

Verbatim except one line in section 8: the two em dashes in "File icon, filename, format" are written as middle dots, because the repository forbids em dashes.

Create **Revision 3** of the existing **AGI Workforce composer, model selector, permissions, and session panel** design artifact.

This is the consolidated brief. I will not attach screenshots. Everything needed to understand the visual direction and interactions is described below. Where this brief differs from an earlier revision, follow this brief and document which earlier decision it supersedes.

Your immediate deliverable is a concrete, inspectable Revision 3 design, preferably with working interactions, plus an updated implementation plan and durable handoff. Preserve Revision 2 for comparison.

## 1. Start with the existing work and the relevant skills

Read the existing design artifact, implementation notes, recent model-selector changes, and project decisions before revising anything. Preserve useful work and changes made by other agents.

Use the installed **Unslop**, **Taste / design-taste-frontend**, and other relevant design, prototyping, and writing skills. Read their actual instructions. Apply them to this application interface while respecting the specific decisions in this brief.

The product should feel like a carefully designed working application: clear, compact, readable, and consistent. Apply restraint to decoration, explanatory copy, borders, and containers. Marketing-page conventions such as large hero sections, decorative backgrounds, or elaborate entrance animations do not belong in this chat interface.

For the future Chat/Work architecture changes, read the existing **Fable plan** and use the available orchestration mechanism to obtain real Fable advice if available. Record any unavailable capability honestly and continue the design work that is possible.

Do not ask me to reconfirm the preferences already settled below. Produce the revised design so I can review something concrete. Finalize the design before making structural production changes.

## 2. Overall appearance and writing

Use a **plain light appearance as the primary design**: white or softly neutral surfaces, dark readable text, subtle separators, and restrained controls. Also show a coherent dark appearance, but the dark reference interfaces discussed earlier were references for layout and behavior, not a request to make the product dark by default.

Use one consistent system for typography, spacing, icon size, stroke weight, corner radii, hover states, and focus states. Important controls should be discoverable without every element having its own bordered box.

My recurring objections are:

- Too many outlined squares, pills, cards, and nested containers.
- An attached shaded shelf underneath the composer.
- Long notices and disclaimers occupying valuable working space.
- Toolbars that expose every option at once.
- Truncated titles despite available room.
- Designs that require paragraphs of explanation to understand.

Keep user-facing copy short and specific. Labels should identify an action or state. Put detailed explanations in an appropriate menu, disclosure, help surface, or review documentation.

Shortening copy must preserve its meaning. Privacy, storage, permission, and pricing statements must remain accurate.

Keep design annotations outside the simulated product interface. Text explaining implementation decisions, pixel measurements, or why a layout changed belongs in the review notes.

## 3. Composer: exact layout

### Inside the composer

The composer contains a usable writing area and a compact control row.

Arrange the controls as follows:

- A plain **+** at the lower left, inside the composer.
- The **model selector inside the composer**, toward the lower right.
- A **microphone for dictation immediately beside the primary action**.
- One primary action position at the far right.

The **+ must not have a permanently visible outlined square, filled tile, or pill around it**. Give it a comfortable invisible hit area, a subtle hover treatment, and a visible keyboard focus state.

The writing area must grow for multiline drafts and pasted content. Attachments must have their own clear representation without covering text or controls. A compact composer is a minimum-height state, not a permanently single-line input.

The microphone and voice-conversation action are different:

- **Microphone:** dictate text into the draft.
- **Voice conversation:** start an ongoing spoken conversation.

Use this primary-action behavior:

| State | Primary action |
|---|---|
| Idle, with no draft or attachment | Voice conversation |
| Draft text or a sendable attachment is present | Send |
| A task is running, with no pending draft or attachment | Stop |
| A task is running and the user has prepared an update | Send update; keep a separate Stop action reachable beside the inline task status |

Typing an update must not automatically submit it, restart the task, or cancel the existing run.

### Below the composer

At normal widths, place these three elements directly on the page background:

| Left | Center | Right |
|---|---|---|
| Project selector or selected project | AGI can make mistakes | Ask / Auto |

There should be **no attached tray, shaded shelf, or enclosing footer card**.

The project selector is the left-side footer control. Files, connectors, and other actions should be reached through appropriate menus rather than becoming a permanent row beside Project.

The exact reminder text is:

**AGI can make mistakes**

Show it only after the first user message has been sent. An empty conversation, a draft, or an attachment alone must not trigger it.

### Compact-width exception

When the composer becomes too narrow to fit the footer comfortably:

- Move the same reminder to **one centered line immediately above the input**.
- Keep Project on the left and Ask/Auto on the right in the row below.
- Show the reminder once.
- Do not create a second disclaimer row below the composer.

Use the composer’s actual available width to determine this behavior, including when the right panel is open. Around **420 px** is a starting breakpoint to validate against the content; the important outcome is a clean layout without collisions.

The normal-width layout must restore the reminder between Project and Ask/Auto when sufficient room returns.

### Empty and ongoing conversations

The empty screen can have a short greeting and a larger composing area. Once a conversation starts, use a compact reply composer that expands as needed.

Preserve the draft, attachments, selected project, model, provider, and permission setting through resizing, menu interactions, panel opening, and task-state changes.

Remove the user-facing **Chat / Work toggle**. The user should be able to ask a question, create a file, research, or perform a longer task in one continuous conversation.

## 4. Running activity belongs in the conversation

A status such as **“Creating fruit-prices.csv”** belongs directly beneath the relevant submitted user message, aligned to the left edge of the assistant’s response area.

It does not belong above the composer or inside its footer.

While the task is actively running, apply a restrained **left-to-right shimmer to the activity text**. The text must remain readable throughout the animation.

Stop the shimmer when the task completes, fails, stops, or waits for permission or input. Provide a static presentation for reduced-motion preferences.

This animation communicates live activity. Keep other interface motion quiet.

The status should describe the actual current action. Do not invent step counts, percentages, elapsed times, or completion claims.

Keep meaningful progress, pending decisions, errors, and the ability to stop accessible in the conversation even when the right panel is closed.

The compact reminder moving above the input does not change this rule: **task progress remains in the transcript**.

## 5. Model selection: company first, with explicit user choice

Redesign the selector around this company-row structure:

**[Company logo] [Company name] [Selected or remembered model ▾]**

For example, the company identifies the model’s creator. The model field identifies that company’s selected model. The inference provider is a separate choice.

Use actual approved company logos where available. Avoid presenting letter tiles such as A, O, or G as the finished branding.

### Closed control inside the composer

At normal widths, show the creator logo, company name, selected model, and dropdown indicator in a compact control.

At narrow widths, shorten or omit the company name before hiding the model name. The selected model must remain recognizable; an unexplained logo alone is insufficient.

Keep the full selection available through an accessible label or details. Provider information can live inside the selector rather than creating another permanent composer-footer line.

### Open company list

The open selector must display **three company rows at a time**, when at least three are available.

Additional companies are reached by scrolling inside that list. Support mouse wheel, trackpad, touch, and keyboard navigation. Use a subtle scrollbar or downward affordance to make additional options discoverable.

Keep the company-list viewport bounded. The **Inference provider** and supported **Effort** controls remain outside and below that scrolling area.

Use a compact popover with clear navigation. Avoid the previous sprawling catalog, large nested accordion tree, and multiple bordered settings panels.

### Choosing a model

Clicking the model portion of a company row opens that company’s available model families in a compact list with a clear return path.

For new selections, show the **latest verified supported version of each distinct family**. “Latest” does not mean showing only one flagship model and removing the company’s other families.

Selecting a model:

1. Commits it as the active conversation choice.
2. Updates the company row.
3. Remembers that model for the company.

Opening, scrolling, hovering, or focusing the menu must not change the selection.

A company row can show its last chosen model even when another company is active. Make the distinction between **remembered** and **currently selected** clear. There should be one active conversation selection.

### Choosing an inference provider

Provide a separate **Inference provider** control for the selected model.

Show compatible providers and allow the user to choose. Remember the provider preference for that model where it remains eligible.

Changing the provider must not silently change the model or its creator.

If a provider, model, or regional route is unavailable, explain the relevant reason briefly and offer valid alternatives. Do not silently replace the selection.

### Defaults and user preference

I prefer users to choose what they like.

Respect a valid explicit conversation choice, then relevant remembered preferences and configured defaults. Only use an economical eligible default when there is no applicable choice.

Do not substitute a cheaper model for an explicitly selected model. Unknown pricing must not be treated as free.

**Ask / Auto is a permission setting. It is not automatic model selection.** Do not add a dominant model-routing Auto option that undermines this selector design.

### Effort and historical attribution

Show effort or thinking controls only when the selected model and route support them. Use the actual supported settings rather than inventing a universal Off / On / Max scale.

Retain historical model and provider attribution when catalog versions change. Removing an older version from the new-selection menu must not rewrite old conversations.

Each answer’s provenance must reflect what actually produced that answer, even if the user changes the selector afterward.

## 6. Model refresh, Sarvam Token Factory, region, and pricing

Preserve these as explicit production requirements, with their design states represented in Revision 3:

- Refresh outdated models using current official catalogs and documentation.
- Verify model identifiers, lifecycle status, capabilities, limits, and supported provider routes.
- Add **Sarvam AI Token Factory as an inference provider** through the real provider architecture.
- Verify authentication, endpoints, streaming, tool support, usage accounting, limits, and pricing before claiming the integration works.

Do not assume the model names or version numbers from earlier examples are current.

Keep these concepts separate:

- Model creator.
- Model and family.
- Inference provider.
- Execution or deployment region.
- Account eligibility.
- Billing currency and customer price.

Region-aware recommendations and availability must respect the user’s valid choice. A currency or inferred location must not silently determine data residency or switch execution regions.

Show prices with clear units, currency, and input/output distinctions where applicable. Distinguish provider costs from AGI Workforce customer charges. Keep verification dates and sources in the catalog metadata and expose useful detail without crowding the composer.

Represent loading, unavailable prices, unavailable routes, and failed catalog refreshes honestly. A catalog-fetch error must not claim the current model still works unless that is known.

For the design prototype, isolate sample catalog data and document it as a fixture outside the product UI. Do not present invented prices, context limits, or versions as verified production data.

## 7. Ask / Auto and action-specific permissions

Place the **Ask / Auto** control below the composer on the right.

Replace ambiguous labels such as “Skip” or “Off” with terminology that explains the actual permission behavior.

Ask and Auto must reflect the real authorization system:

- Existing approvals remain valid within their scope.
- Auto respects saved permissions and workspace restrictions.
- Required decisions appear when relevant.
- Routine authorized work should not acquire unnecessary new confirmation steps.

Show a permission request beside the relevant action in the conversation. Explain the action and the details needed to decide, using concise copy.

For example, an email approval should make the recipient and message content reviewable.

Use choices such as **Allow once**, **Allow for this chat**, and **Deny** only when the runtime supports the exact scope being offered. Make any persistent grant specific enough to understand.

A permission decision must resume the same run without duplicate execution.

Remove the long permanent approval banner above the composer. Keep details in the permission menu or the relevant action request.

## 8. Right-side session panel: exact structure

I want a slim, useful session panel on the right, separated from the conversation by one subtle vertical divider.

Use the same neutral visual language as the application. Organize information with spacing and restrained separators rather than a card around every section.

Provide a compact close or panel-toggle control. Avoid a dominant “Work session” masthead, repeated generic labels, and large empty sections.

Use this section order whenever the corresponding content exists:

1. **Progress**
2. **Outputs**
3. **Browser and profile activity**
4. **Computer use**
5. **Used in this session**

### Progress

Show a compact vertical timeline with a thin connecting line.

Make the current step easy to identify. Completed and pending steps should remain distinguishable without oversized badges or bright status blocks.

Collapse older activity behind a short expandable label such as **“2 earlier steps.”**

Use actual execution events. Simple answers should not generate artificial work histories such as “Worked for 1s.”

Clearly distinguish running, waiting, stopped, failed, partially completed, and completed states. If different operations have different states, show their relationship rather than presenting contradictory global statuses.

### Outputs

Show useful previews of actual outputs.

A primary artifact or image can have a thumbnail, followed by its title and a quiet type label. Additional files should use compact rows:

**File icon · filename · format**

Show meaningful filenames. Use wrapping, available width, or full-name disclosure before aggressively shortening everything.

Selecting an output opens its focused preview. Provide a clear way back to the session overview while preserving the conversation, draft, run state, and panel position.

Expose relevant actions such as download, copy, preview, or edit without forcing every possible action into one toolbar.

Hide an empty Outputs section.

### Browser and profile activity

When browser work is actually involved, show a compact heading identifying the browser and profile, such as **“Chrome · Personal.”**

Under it, show a short current action such as **“Checking tabs.”** Allow expansion into useful detail.

Only show environments and profiles the application can actually access. Include switching controls only where supported.

### Computer use

When desktop interaction is involved, show the current action and an appropriate preview or detail disclosure.

Use short text such as **“Checking the desktop layout.”**

Avoid repeated paragraphs explaining what computer use means. The section should help the user understand what is happening now.

### Used in this session

Use compact icon, label, and value rows for relevant resources:

- **Uploads:** readable filenames or a concise count with expansion.
- **Connectors:** services actually used.
- **Skills:** skills actually initialized or used.
- **Computer / folders:** the relevant connected device and folder context.

Distinguish resources that are available, attached, authorized, and actually used. Do not populate “Used in this session” with everything installed or connected.

Omit empty and irrelevant sections.

### Panel behavior

Ordinary answers can remain in the main conversation without opening a panel.

Let users open activity, outputs, or sources when useful. Source citations can open a focused sources view with a clear route back to the session overview.

Closing the panel must not stop a task. Important errors and permission requests remain visible in the thread.

Remember the user’s panel preference where appropriate and preserve state when switching between session and artifact views.

On phones or narrow surfaces, use a properly designed sheet, drawer, or full-width view with clear close/back behavior. Do not compress the desktop panel into an unreadable strip.

## 9. Correct the artifact viewer and storage notice

Include the original artifact-panel problems in this revision:

- The oversized “Where your artifacts are saved” notice.
- Long storage and sharing explanations.
- A cramped and misaligned action toolbar.
- Oversized preview/source controls.
- Unnecessarily truncated titles.
- Version controls and modification metadata appearing disconnected from the content.

Use a clear hierarchy: artifact title and type, useful actions, then the content preview.

Group secondary actions into an appropriate overflow menu at narrow widths. Version navigation should appear only when useful; a single-version artifact does not need a large disabled navigation block.

Keep storage information compact and contextual. A short status and a details disclosure can explain more when needed.

Preserve the real distinctions between account-saved artifacts, temporary chats, local-model behavior, publishing, and sharing. Saving must not be described as publishing, and privacy claims must match the actual implementation.

Preview, source, version, copy, and download interactions must preserve the artifact and work correctly.

## 10. AGI must know what it can actually do

The broader product needs accurate awareness of its capabilities. Document this as an implementation requirement and represent the relevant interactions in the design.

When asked **“Who made you?”**, AGI should answer using approved AGI Workforce product identity. It must distinguish the product’s creator/operator from the underlying model’s creator and inference provider.

When asked **“What can you do?”**, AGI should give a short practical answer based on the current session.

Derive that answer from a shared capability registry that considers the current surface, selected model, execution environment, tools, discoverable skills, connections, permissions, subscription, region, and selected context.

Distinguish:

- Available now.
- Requires a connection, access, or permission.
- Unsupported or unavailable in this environment.

Discover and initialize relevant skills when needed. Installing a skill does not itself create tools, credentials, execution access, or a functioning output renderer.

Preserve these requested capability areas in the implementation inventory:

- Research, web search, citations, and supported past-chat retrieval.
- Writing, editing, summarization, translation, and editable writing.
- Real documents, PDFs, spreadsheets, presentations, and downloadable files.
- Code creation, execution, debugging, repository work, and data analysis.
- Charts, diagrams, dashboards, calculators, and interactive artifacts.
- Image understanding, generation, and editing where supported.
- Authorized browser, desktop, local-file, and shell work.
- Connected applications.
- Memory and personalization.
- Scheduling, reminders, and ongoing tasks.

For each area, record whether it is implemented, partial, missing, or blocked. Tie claims to working execution paths. Keep capability explanations concise instead of giving every user a long feature inventory.

## 11. Unify Chat and Work properly

Removing the toggle is part of a larger architectural change.

Use the existing Fable plan and obtain a real architecture review through the available mechanism before structural migration.

Plan one coherent conversation lifecycle covering:

- Messages, streaming, and relevant skill/tool discovery.
- Project context, files, attachments, and memory.
- Task execution, cancellation, updates, retries, and resumption.
- Permissions and pending decisions.
- Outputs, artifact storage, and source provenance.
- Model/provider selection, usage, and billing.
- Persistence across surfaces and sessions.

Preserve existing conversations, active work, deep links, and historical attribution. Document compatibility, migration, and rollback.

The visible experience should let a user move naturally from a question into a longer task within the same conversation.

For this pass, deliver the revised experience and its architecture plan. Track structural migration and provider integration as subsequent implementation work after the design is finalized.

## 12. Preserve the product-wide improvement process

This is part of a wider quality effort across the website, mobile application, desktop application, terminal CLI, VS Code extension, Chrome extension, and other existing surfaces.

Inventory the actual shipped surfaces and their important states.

During implementation, use this loop:

**Open the relevant surface → capture its current state → use the flow → fix a concrete issue → rerun the same scenario → capture and record the result → move to the next issue.**

Keep the work focused. Run applications and environments in a controlled sequence rather than opening everything at once.

Fix shared causes where appropriate, but distinguish inspected code from behavior actually verified on each platform.

Review empty, loading, running, completed, failed, permission, menu, dialog, settings, long-content, narrow-width, keyboard, and scrolling states.

Include content rendering: files, citations, code, tables, mathematics, diagrams, writing blocks, connector results, and skill-driven outputs.

Use appropriate native patterns. The CLI should have clear terminal output, selections, help, and errors; it should not imitate a graphical composer.

### Reference collection

Use the existing ChatGPT and Claude reference folders if available. Their absence must not block this revision or cause you to ask me for images.

Maintain a **“Screenshots needed”** list containing:

- Product and platform.
- Screen or interaction state.
- The design question the reference helps answer.
- The exact prompt to try.
- Manual clicks or menu actions needed.
- Required account, connection, permission, or feature access.
- Intended filename and capture status.

For menu states, record the actual menu sequence instead of inventing a chat prompt that supposedly opens it.

For capability states, record the prompt and prerequisites, then verify what actually happened. A suggested prompt is not a guarantee that another product will expose a particular feature.

## 13. Make the work easy for the next agent to continue

Store this complete brief and the resulting decisions in the existing project documentation structure.

Maintain one discoverable source of truth with:

- Requirement identifiers.
- Current decisions and explicitly superseded decisions.
- Revision 3 design and interaction specifications.
- Architecture dependencies.
- Reference and screenshot lists.
- Before/after evidence and verification results.
- Implemented, designed, verified, blocked, and deferred status.
- Remaining tasks and the exact next action.

Link the brief and handoff from the project’s existing index or entry point.

Update the record as work progresses. A future agent should be able to identify the current revision, understand what is finished, and continue without reconstructing this conversation.

## 14. What Revision 3 must show and demonstrate

Deliver readable, clearly named views or prototype scenarios covering:

1. Empty conversation.
2. Ongoing conversation with the normal footer.
3. Narrow composer with the reminder above the input.
4. Long draft and attachments.
5. Voice, dictation, Send, Stop, and Send update states.
6. Inline running activity beneath the user message, including the shimmer.
7. The model menu with three company rows and additional companies reachable by scrolling.
8. Company-family selection, saved choices, provider selection, and supported effort controls.
9. Catalog loading, unavailable route, and pricing-unavailable states.
10. Ask/Auto and a relevant action-specific permission request.
11. Session panel with progress and expandable earlier steps.
12. Outputs, file preview, and return to the session.
13. Browser activity, computer activity, and actual-used resource rows.
14. Completed, failed, stopped, and waiting states.
15. Corrected artifact controls and compact storage information.
16. A representative light layout and a coherent dark counterpart.

Use a few consistent scenarios across the views. For example:

- “What is 2 + 2?” for a simple answer.
- “Create fruit-prices.csv with apples at 1.20, bananas at 0.80, and oranges at 1.50, then show the total” for progress and file output.
- “What can you do in this session?” for capability awareness.

Keep simulated prototype data separate from claims about live execution.

Make the artifact usable at readable scale. A canvas overview can help navigation, but tiny screenshots in a collage are insufficient for reviewing spacing, controls, and text.

Where the artifact supports interaction, demonstrate menus, selection persistence, company scrolling, input growth, panel opening and closing, preview/back navigation, and task-state changes.

Verify representative desktop and narrow widths, including a narrow conversation column caused by the right panel. Check keyboard operation, visible focus, touch targets, reduced motion, overflow, long names, and draft preservation.

Use targeted checks for the important behaviors. A successful build alone does not establish that the design looks or works correctly.

Finish by presenting **Revision 3**, a concise account of what changed, what was demonstrated or verified, and any remaining implementation dependencies.

The result should feel calm and straightforward: one conversation, a useful composer, explicit model and provider choice, understandable permissions, relevant progress, and a session panel that helps users follow the work.
