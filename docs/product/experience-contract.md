# Frontend Experience Contract

Status: Current target; implementation incomplete
Owner: Product + frontend platform
Last updated: 2026-12-27

Sections 6.2, 6.6, 13 and 14 were corrected on 2026-12-26, and pointers to the web frontend documents were
added to section 4.4 and to the screen inventory on 2026-12-27. The rest was last read on 2026-12-05.

This is the canonical frontend architecture and experience contract for AGI across Web, Desktop, Mobile, CLI, VS Code, and Chrome. It converts the current Claude/ChatGPT product evidence into AGI-owned behavior, component boundaries, screen ownership, and completion rules.

It does not authorize cloning proprietary source, icons, copy, screenshots, or exact visual design.

If a visible control conflicts with the effective runtime capability, the control is the bug. If this document conflicts with `docs/product/definition.md` or `docs/architecture/trust-boundaries.md`, those documents win and this file must be corrected.

## September 21 Ecosystem Delta

The first-party ChatGPT and Claude changes verified through 2026-09-21 add the
following required outcomes. The dated evidence is in
`docs/research/chatgpt-claude-ecosystem-delta-2026-09-21.md`.

- **One home, two execution shapes.** The default interaction is a direct
  conversational answer. The same home can escalate a job into a durable work
  run with progress, questions, approvals, schedules, and reopenable
  deliverables. A separate branded work product is not required.
- **Permission-aware unified search.** Cloud search covers eligible
  conversations, messages, projects, files, artifacts, images, and work output.
  Local developer search remains host scoped. Results must honor deletion,
  revocation, workspace membership, account switching, and temporary-chat
  exclusion.
- **Inspectable memory.** Saved memories, referenced history, project memory,
  work memory, and local workspace memory are separately scoped. Every memory
  entry exposes provenance, last update, edit, exclusion, export, and deletion;
  sensitive categories require explicit controls.
- **Remote connection versus host extension.** Account connectors and OAuth
  metadata can follow the Cloud account. Desktop extensions, local files,
  browser/computer permissions, and host credentials stay with the trusted host.
  Signing in on another client does not copy them.
- **Multiple connected identities.** A supported provider may have multiple
  OAuth accounts. The UI identifies the selected connection, and revocation,
  policy changes, and account switching converge on every Cloud surface.
- **Plugin migration.** Reusable instructions, skills, apps/connectors, and
  tools form AGI-owned workflow packages. Custom GPT/GPT Store compatibility is
  migration input, not the target architecture. Install, scan, approve, update,
  export, disable, and remove are complete states.
- **Artifact lifecycle.** Uploaded files, generated documents, spreadsheets,
  presentations, reports, images, sites, and code outputs are versioned objects
  with preview, edit, compare, restore, share, export, revoke, and reopen
  behavior.
- **Privacy is a destination.** Privacy controls cover memory, chat history,
  connected accounts, retention, sensitive integrations, export, deletion,
  temporary work, and account switching. They are not scattered disclosures.

## 1. Product composition

AGI is one suite, not one universal interface and not six unrelated products.

| Product domain     | Primary surfaces                                 | Canonical data                                                                                                                                          | Execution                              | Sync rule                                                                                                                                           |
| ------------------ | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cloud Conversation | Web, Desktop, Mobile Cloud, Chrome Managed Cloud | Account conversations, messages, projects, cloud files/artifacts, cloud memory, connected tools/apps, OAuth connection metadata, settings, entitlements | Managed Cloud                          | One signed-in account domain across Cloud surfaces; surface caches are replicas and Chrome contributes only provenance-eligible Cloud conversations |
| Cloud Work         | Web, Desktop, Mobile Cloud                       | Goals, runs, steps, approvals, schedules, deliverables                                                                                                  | Managed sandbox and connected tools    | Shared only across supported cloud surfaces                                                                                                         |
| Local Consumer     | Mobile Local                                     | Local conversations, files, local memory                                                                                                                | On device                              | Never automatically synced                                                                                                                          |
| Developer Session  | Desktop Code, CLI, VS Code                       | Repository/workspace sessions, turns, diffs, terminal, checkpoints, tools, permissions, approved files, credential references                           | Local, worktree, approved remote/cloud | All three share one host-owned runtime and session identity; not consumer chat history and never a Cloud secret store                               |
| Browser Task       | Chrome, Desktop browser adapters                 | Browser-scoped task history, page context, site policy                                                                                                  | Browser/native host/managed browser    | Browser task state stays separate; eligible Chrome chat transcripts mirror to Cloud Conversation                                                    |
| Remote Projection  | Mobile/Web to a trusted local host               | Device/session projection, approvals, event cursor                                                                                                      | Host remains authority                 | Projection only; no implicit conversation migration                                                                                                 |
| Handoff Snapshot   | Explicit source and destination                  | Redacted selected context with provenance                                                                                                               | Destination runtime                    | User-approved copy/fork, never background sync                                                                                                      |

The public Electron Desktop participates in both continuity domains: its
consumer conversation surface uses the account-synced Managed Cloud domain,
while Desktop Code uses the host-owned developer domain shared with CLI and VS
Code. The domains may coexist in one shell but never share data implicitly.
Retained Tauri Local/BYOK screens are internal code, not a second public
application or a release claim; reusable behavior must move behind the canonical
host protocol.

## 2. Frontend principles

1. **Share semantics before pixels.** Contracts, state machines, policy, event types, tokens, and accessibility behavior are shared more broadly than rendered components.
2. **Compose products; do not boolean-toggle one giant chat component.** Chat, Work, Code, and Browser have different information architecture.
3. **Native presentation is allowed.** Mobile, CLI, VS Code, Chrome content scripts, and Tauri-native boundaries must not be forced through React DOM.
4. **Capability honesty is absolute.** A hidden or disabled control is better than an enabled no-op.
5. **Trust is visible.** Local, BYOK, Managed Cloud, host device, provider, project, and site scope are visible when they affect behavior.
6. **Progress is data.** Tool calls, reasoning summaries, subagents, approvals, retries, files, and failures are typed durable events.
7. **Files are first-class.** Attachments, project knowledge, generated files, artifacts, and published apps have separate object models.
8. **Every async flow has complete states.** Loading, empty, disabled, error, warning, success, offline, retry, cancellation, and permission denial are designed and tested.
9. **One mounted owner per route.** Dead alternative shells are removed after migration proof.
10. **AGI has its own visual identity.** Competitive references set quality and behavior, not brand imitation.
11. **One account and entitlement span the suite.** Free access and any paid plan resolve through one canonical entitlement regardless of the surface or billing channel; a surface must not invent a separate subscription.
12. **Continuity is a release behavior.** A mutation on one connected surface converges on every other eligible surface, and offline edits, conflicts, revocation, deletion, and account switching have explicit deterministic outcomes.
13. **One-line notices and minimal chrome.** The owner set on 2026-11-27 that in-product disclaimers and notices are less than one line on every product surface (chat, composer, panels, cards, settings banners, extension and mobile screens); help, support, docs, legal and marketing pages keep their full text. On 2026-11-14 the owner's corrections to the mobile chat each removed decoration: no lock or Cloud badge on attachments, bare Download and Copy symbols on code blocks without boxes, an image shown as its picture without its file name, one closed status line while streaming, and a single collapsed Sources control.
14. **Past dates say how long ago.** Every surface shows when something happened as "Today", "1 day ago", "8 days ago", "1 week ago", "1 month ago" (`formatDaysAgo` in `@agiworkforce/utils/format`; `translateDaysAgo` where the screen around it is translated; `RelativeDate` on server-rendered pages), counted at view time, policy pages included. A web page keeps the exact date on hover and in its markup, and each policy's list of versions names every version by its date. The calendar date stays where someone acts on it or it is the record: what is still to come (renewals, resets, expiries, schedules, retirements), billing, audit and approval logs, exports, citations, and data that is itself about a day.

## 3. Canonical ownership

### 3.1 Existing shared packages

| Owner                                 | Responsibility                                                                                    | Must not own                                                          |
| ------------------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `packages/ui/design-tokens`           | Color, typography, spacing, radius, elevation, motion, z-index, responsive tokens                 | Product state, routes, provider policy                                |
| `packages/ui/ui`                      | Stateless accessible primitives and low-level patterns                                            | Account stores, runtime clients, surface navigation                   |
| `packages/ui/unified-chat`            | Web/Desktop DOM chat composition, message/artifact/tool renderers, adapters over shared contracts | React Native, Rust TUI, Chrome content-script DOM, provider SDK logic |
| `packages/contracts/types`            | Session, message, event, capability, artifact, approval, memory, project, and surface DTOs        | React components, network calls                                       |
| `packages/contracts/cloud-contracts`  | Versioned Cloud API schemas                                                                       | Surface-specific UI state                                             |
| `packages/contracts/trust-boundaries` | Egress, trust transition, handoff, and policy vocabulary                                          | Visual confirmation components                                        |
| `packages/ai/model-registry`          | Model/capability/price/rollout source of truth and generated outputs                              | Picker layout or provider-specific display hacks                      |
| `packages/ai/routing`                 | Auto-routing policy and continuity decisions                                                      | UI-local model conditionals                                           |
| `packages/ai/provider-runtime`        | Provider execution/normalization                                                                  | Toasts, dialogs, route navigation                                     |
| `packages/client/client-runtime`      | Shared client coordination and runtime adapters where portable                                    | Native platform APIs                                                  |
| `packages/client/sync`                | Shared Cloud sync mechanics and conflict contracts                                                | Local-mode background egress                                          |
| `packages/platform/artifacts`         | Artifact derivation, versions, publish/state/sync mechanics                                       | Rendering every file type in every surface                            |

### 3.2 Required internal layering

Shared frontend code should be separated into three layers even when it remains in the same package initially:

1. **Contracts/headless**
   - Event reducers.
   - Conversation draft state.
   - Branch state.
   - Capability calculation inputs.
   - Selection state.
   - Artifact renderer manifest types.
   - Approval state machine.
   - No DOM, React Native, VS Code, or TUI dependency.

2. **Presentation adapters**
   - DOM renderers in `packages/ui/unified-chat`.
   - React Native renderers under Mobile.
   - TUI widgets under CLI.
   - VS Code presenters/webview modules under the extension.
   - Browser side-panel/content-script presenters under Chrome.

3. **Surface composition**
   - Routes.
   - Navigation shell.
   - Runtime/session client selection.
   - Native APIs.
   - Surface settings.
   - Release/update integration.

The dependency direction is `surface composition -> presentation adapter -> headless/contracts`. It must never reverse.

## 4. Design system

### 4.1 AGI visual language

AGI will use:

- An editorial display face for greetings, artifact titles, and high-level product moments.
- A highly legible sans-serif interface face for dense controls and settings.
- A configurable monospace for code/terminal.
- Warm or neutral foundations with AGI blue as an intentional accent, not a universal fill.
- Thin tonal borders, limited elevation, and restrained surfaces.
- Rounded controls with a documented radius scale.
- An original AGI icon set or a consistently configured licensed/open icon library.
- Motion that communicates hierarchy and progress, with a complete reduced-motion path.

### 4.2 Token groups

Required token families:

- Color: canvas, surface, elevated, inset, border, text, muted, accent, info, success, warning, danger, focus.
- Typography: display, heading, body, compact, label, metadata, code, terminal.
- Space: 2/4/6/8/12/16/20/24/32/40/48.
- Radius: control, card, panel, modal, pill.
- Size: icon, hit target, sidebar, transcript widths, composer, panels.
- Layer: base, sticky, dropdown, popover, modal, notification, permission/approval.
- Motion: fast, normal, deliberate, streaming, progress; reduced alternatives.
- Breakpoints: compact phone, phone, tablet, narrow desktop, desktop, wide desktop.

### 4.3 Icon rules

- Every icon-only control has an accessible name and tooltip where discoverability matters.
- Icons are semantic; the same action uses the same symbol across surfaces when native convention does not override it.
- Status never depends on color alone.
- Provider logos, model marks, file types, tools, trust modes, and generic actions are different icon namespaces.
- Brand/vendor marks are not reused as generic action icons.
- Filled state is reserved for active selection/status.
- Minimum pointer hit target is 40 px; native touch targets follow platform guidance.

### 4.4 Implementation status, 2026-12-05

Sections 4.1 to 4.3 are the target. This section records what the code holds,
read on 2026-12-05. The evidence level is implemented: the files exist and were
read; nothing here was driven in a running app for this revision. Behaviour
evidence lives in `audit/ledger/verification-records.jsonl`, colour and
interaction rules in `docs/standards/ui-colour-and-interaction.md`, and open
visual gaps in `audit/registers/ui-gaps.md`.

For the web app this snapshot is replaced by [`docs/architecture/web-frontend/`](../architecture/web-frontend/README.md),
written on 2026-12-27 after the new look: tokens, sizes and frame in its `design-system.md`, components in its
`components.md`. Two figures below changed since: the list is 272 wide and the first row 44 high
(`agiChatFrameGeometry`), and `tailwind.css` holds no `--public-*` roles any more.

**Token owner.** `packages/ui/design-tokens` publishes three stylesheets and one
TypeScript module.

- `src/foundation.css`: primitives and semantic roles (surface, text, rule,
  accent, info, success, warning and danger as fill, text and on-fill, scrim,
  plate, focus ring), the spacing scale (foundation.css:298), the layer scale
  (foundation.css:331) and the reduced-motion block (foundation.css:598).
- `src/chat.css`: the `--chat-*` contract, light and dark (`.dark` at chat.css:169).
- `src/tailwind.css`: public page roles (`--public-*`) and the Tailwind radius,
  shadow and easing names.
- `src/index.ts`: the same values for hosts that cannot import a stylesheet:
  radii (index.ts:326), corner variables (index.ts:354), motion (index.ts:430),
  font stacks (index.ts:477), chat frame and model picker geometry
  (index.ts:485, index.ts:499), the chat type scale (index.ts:511), maps for
  native apps (index.ts:669, index.ts:726), Chrome (index.ts:983) and VS Code
  (index.ts:1086), and the terminal palette (index.ts:4).

Token families against section 4.2:

| Family      | Status                    | What the code has                                                                                                                                                 |
| ----------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Colour      | implemented               | Role tokens split into fill, text and on-fill, checked by `apps/web/shared/components/__tests__/theme-contrast.test.ts`                                           |
| Typography  | implemented               | `--type-*` roles (display, headings, body, label, metadata, caption, code) and the chat scale; terminal text uses the mono stack, with no separate terminal token |
| Space       | implemented, other scale  | `--space-1` to `--space-10`, 4 to 128 px, not the 2 to 48 list in section 4.2                                                                                     |
| Radius      | implemented, other names  | `--corner-*` (detail, compact, control, field, menu, surface, panel, bubble, overlay, hero, pill) and Tailwind `--radius-*`, not the five names in section 4.2    |
| Elevation   | implemented               | `agiElevation` and `agiShadows` (index.ts:555, index.ts:570)                                                                                                      |
| Size        | partial                   | Chat frame geometry (sidebar 260, content 768, header 48, composer 52) as constants (index.ts:485) and `--measure-*`; no icon-size or hit-target token            |
| Layer       | implemented               | `--z-*` from behind to skip link, including modal, popover, tooltip and notification; no layer named for approvals                                                |
| Motion      | implemented, other names  | `--duration-*` and `--curve-*` with a reduced-motion override; no token named for streaming or progress                                                           |
| Breakpoints | not implemented as tokens | Only `compactBreakpoint` in the chat frame geometry (index.ts:485)                                                                                                |

**Visual language, target against code.** Four points where section 4.1 or
4.3 and the shipped tokens or the design skill disagree. They stay recorded
here until a decision settles each one; the target text above is unchanged.

- Greeting face: section 4.1 asks for an editorial display face. The shipped
  greeting stack is Mona Sans (`agiTypography.greeting`), and
  `.agents/skills/agiworkforce-design/SKILL.md` item 6 rules out oversized serif
  hero copy on product UI. Newsreader remains as the `display` and `serif` stacks.
- Foundation colour: section 4.1 says warm or neutral foundations with AGI blue.
  The founder's 2026-11-07 direction in the same skill (item 3) is black and white
  with neutral grey on public pages. `agiBrandScale` still carries a terracotta
  family (`agiBrandScale` at index.ts:84, terracotta at index.ts:96), and the CLI's hand-kept palette repeats it as its Cloud
  accent (`apps/cli/src/tui/terminal_palette.rs:50`).
- Icons: section 4.1 asks for one icon family. `scripts/check-ui-icons.mjs:25`
  allows two sources, `@agiworkforce/icons` (hand-authored, lucide-compatible)
  and `lucide-react`. Web imports both, the shared packages mostly import
  `lucide-react`, and Mobile uses `lucide-react-native`
  (apps/mobile/package.json:133).
- Hit target: section 4.3 says 40 px. The design skill (item 5) says 44 px on
  coarse pointers. On Mobile the primitive layer in `apps/mobile/components/ui`
  carries the 44 point target, and `scripts/check-mobile-primitives.mjs:3-8`
  keeps screens on that layer by rejecting new raw `Text` and `Pressable`
  imports; it does not measure target size. WCAG 2.2 criterion 2.5.8 sets 24 px as the AA minimum.

**Primitives, `packages/ui/ui`.** Implemented: Radix-based primitives in
`src/primitives/` (button, dialog, alert dialog, sheet, drawer, dropdown menu,
popover, select, tabs, tooltip, switch, checkbox, radio group, slider, inputs,
search, chip input, segmented control, pagination, progress, skeleton, spinner,
empty state, alert, badge, card, avatar, scroll area, resize handle, toaster,
theme toggle, trust and model badges, approval card, confirm and prompt dialogs,
unsaved changes, section error boundary) and the interaction hooks
`useConfirmAction` (ConfirmAction.tsx:44), `useMenuKeyboard`
(useMenuKeyboard.ts:18), `useDialogKeyboard`, `useTablistKeyboard` and
`useCombobox`. The package also holds composite patterns: the sidebar
(`src/sidebar/`), the settings modal (`src/settings-modal/`) and the connector,
plugin and skill directory (`src/directory/`). Whether those composites keep the
"must not own" column of section 3.1 was not checked in this revision.

**Chat, `packages/ui/unified-chat`.** Implemented: the DOM chat composition in
`src/components/` (chat interface, message list and bubble, composer, model
selector, artifact panel and renderer, tool call cards and timeline, thinking
block, branch navigator, project gallery, usage banners) and headless modules
published as subpath exports in its `package.json` (markdown fences, tables,
citations, math, model picker data, continuation and others). These subpaths
are rendering helpers. The rest of section 3.2's headless layer (event
reducers, draft state, branch state and the approval state machine) was not
found among them, and section 14 still lists that extraction as open.

**Per surface.** Presence below was read from imports on 2026-12-05.

| Surface                      | How tokens arrive                                                                                                                                                       | Primitives                                                             | Chat presentation                                                                                                  | Icons                                         | Guards and tests                                                                                                                                |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Web                          | `apps/web/app/globals.css:2` imports the three stylesheets; `[data-design='agi']` blocks carry the public system                                                        | `@agiworkforce/ui`                                                     | `unified-chat` DOM components and headless modules                                                                 | `@agiworkforce/icons` and `lucide-react`      | `check:css-tokens`, `check:ui-theme-tokens`, `check:ui-typography`, `check:ui-motion`, `check:ui-icons`, `check:ui-buttons`, `check:no-hex-web` |
| Desktop, public Electron     | Shows the hosted web app. Native windows read values from the token stylesheets at build time (`apps/desktop/electron/shellTokens.mjs:118`)                             | Web's                                                                  | Web's                                                                                                              | Web's                                         | `apps/desktop/electron/__tests__/shellWindowContract.test.ts`                                                                                   |
| Desktop, retained Tauri code | Internal only (AGENTS.md section 5); `apps/desktop/src` imports `@agiworkforce/ui` and `unified-chat` but never reaches the public window                               | `@agiworkforce/ui`                                                     | `unified-chat`                                                                                                     | `lucide-react`                                | Not a release surface                                                                                                                           |
| Mobile                       | `apps/mobile/src/ui/theme/tokens.ts:1-8` imports the `agiMobile*` maps; `apps/mobile/tailwind.config.js:1` imports `agiBrandScale` and `agiRadii`                       | Own layer in `apps/mobile/components/ui` (text, button, pressable box) | React Native renderers over `unified-chat` headless modules only                                                   | `lucide-react-native`                         | `check:mobile-primitives`, `check:no-hex-mobile`                                                                                                |
| Chrome                       | `apps/extension/src/tokens.ts:1` turns `agiExtensionCssVars` into a stylesheet                                                                                          | None shared                                                            | Own DOM in `apps/extension/src/side_panel.ts` and `src/features/side-panel/`, over `unified-chat` headless modules | No shared icon package                        | `check:no-hex` in `apps/extension/package.json`                                                                                                 |
| VS Code                      | `apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:23` injects `agiVsCodeCssVars`                                                                    | None shared                                                            | Own webview, over `unified-chat` headless modules                                                                  | No shared icon package                        | `check:vscode-theme-tokens` (rejects hex, rgb and named colours; run by `lint`, `apps/extension-vscode/package.json:1573,1584`)                 |
| CLI                          | A hand-kept palette in `apps/cli/src/tui/terminal_palette.rs`; no generator links it to `agiTerminalPalette`, and its comment (line 8) names a file that does not exist | `ratatui` widgets in `apps/cli/src/tui/widgets/`                       | Own TUI                                                                                                            | Unicode glyphs in `apps/cli/src/tui/icons.rs` | Snapshot baselines in `apps/cli/src/tui/widgets/snapshots/`                                                                                     |

What is not done, in short: one icon family; breakpoint, icon-size and
hit-target tokens; a generated CLI palette; shared primitives on Mobile,
Chrome and VS Code (each draws its own); a decision on the four target
differences above. The section 12.6 requirement to split the Chrome side
panel by domain is partly met: `src/features/side-panel/` holds the panels and
sheets, and `src/side_panel.ts` is still one large module.

## 5. Layout system

### 5.1 Canonical layouts

| Layout                | Use                                                                       |
| --------------------- | ------------------------------------------------------------------------- |
| Consumer shell        | Web/Desktop managed Cloud Chat, Projects, Artifacts, Scheduled            |
| Local consumer shell  | Mobile Local with explicit local status                                   |
| Conversation          | Transcript plus sticky composer                                           |
| Conversation split    | Transcript plus resizable artifact/file pane                              |
| Work run              | Goal/plan/activity plus deliverables and approvals                        |
| Code workspace        | Session navigation plus draggable chat/diff/terminal/editor/browser panes |
| Browser side panel    | Browser-task transcript, page context, approvals, site policy             |
| Collection table      | Chats/tasks, devices, sessions, connectors, skills, plugins               |
| Collection grid       | Projects, artifacts, templates                                            |
| Settings modal        | Desktop/web settings navigation plus detail pane                          |
| Native settings stack | Mobile and platform-native settings routes/sheets                         |
| TUI workspace         | CLI transcript, composer, overlays, status/footer                         |

### 5.2 Responsive rules

- Persistent desktop sidebars become modal drawers on narrow screens.
- Split panes collapse to a full-screen viewer or native stack on phone.
- Dense tables become cards or horizontally scrollable semantic tables.
- Composer controls collapse by priority; trust/mode/provider state must remain visible.
- Hover-only actions also appear on keyboard focus and have touch alternatives.
- Modals become full-screen sheets/routes when two-column content is not usable.
- No fixed element may cover route headings, send controls, or system safe areas.

## 6. Navigation and screen inventory

### 6.1 Shared cloud consumer screens: Web, Desktop, Mobile Cloud

- Home/new chat.
- Chats and tasks/history.
- Search.
- Conversation.
- Projects list.
- Project detail.
- Artifacts/files library.
- Artifact/file viewer.
- Scheduled tasks.
- Notifications/activity where supported.
- Models/capabilities where user-selectable.
- Settings.
- Profile/account.
- Usage/credits/billing.
- Data controls/privacy/security.
- Connectors/plugins/skills where supported.

Only Cloud data syncs across these surfaces. Layouts are not required to be identical.

### 6.2 Cloud Work screens

- Work home/goal composer.
- Active run.
- Plan and step timeline.
- Subagent/workstream panel.
- Approval queue.
- Deliverables/files.
- Run history.
- Schedules/templates.
- Project context/memory.
- Runtime/host status.

Tasks run from any chat (D-2026-12-24-01); the task screens that have a file are listed in 6.7.

### 6.3 Retained Tauri Local consumer screens, not the public shell

This inventory describes retained internal consumer-mode code only. The public
Electron shell must expose Desktop Code through the shared host developer
runtime, but these retained screens do not prove that integration and must not
be mounted as a second public Desktop shell.

- Local chat.
- Local projects/files.
- Local models.
- BYOK keys/providers inside Local mode.
- Local tools/MCP/skills.
- Local memory.
- Local sandbox/runtime status.
- Privacy/storage controls.
- Explicit handoff/fork to BYOK or Cloud.
- Global quick entry.
- System-wide dictation.
- Screenshot/window context.

### 6.4 Developer screens: CLI, VS Code, Desktop Code

- New/resume/fork/archive developer session.
- Workspace/repository/worktree selection.
- Transcript and typed activity.
- Model/effort/context usage.
- Permission/approval mode.
- Plan/goal.
- Files/context/diagnostics.
- Diff review/apply/revert.
- Terminal/test output.
- Checkpoint/rewind.
- MCP/skills/tools status.
- Background/subagent sessions.
- Remote Control pairing/status.
- Routines/schedules where the host supports them.

#### Code draft and session workflow

- An idle new-session canvas is empty. Keep the composer at the bottom and the session title in the header. Workspace, environment, repository, worktree, model, effort, and approval choices belong with the composer. Keep a necessary connection or permission action there as well. The same expectation applies with the sidebar open or collapsed.
- Show which data and runtime the selected route can use. Local workspace approval does not authorize running commands or sending that workspace to Cloud. GitHub authorization, Cloud app installation, and access to an individual repository are distinct states. Ask at the action that needs additional access, and return to the existing draft when the user cancels.
- Keep a running session readable while people open tools or details. Tool panes open when requested and preserve the composer, transcript position, and draft. File previews, context receipts, outputs, changes and child task status come from the active session's authorized data. A missing reading or tool stays visibly unavailable until the runtime supplies it.
- Keep model, effort, and permission choices easy to identify when a pane narrows the composer. Label account-wide defaults and per-task choices by their actual scope. Context capacity and plan usage are separate readings.

The [November 30 Code workflow reference](../research/claude-code-workflow-references-2026-11-30.md) documents the 28 Desktop and Web examples, including disconnected GitHub, provider consent, callback progress, and connected repository selection.

### 6.5 Chrome screens

- Side-panel chat/task.
- Browser workflows.
- Computer/browser use.
- Page context and selection.
- Screenshot capture.
- Tool/event transcript.
- Approval and permission cards.
- Site allowlist/blocklist.
- Saved workflow/recording.
- Browser-task history.
- Local extension memory.
- Settings/options.
- Native-host pairing/status.

Chrome's browser-task state remains separate. Signed-in Chrome conversations
whose turns all ran in Managed Cloud automatically mirror into the shared Cloud
Conversation history; unknown/Local/BYOK provenance stays browser-local.

### 6.6 Settings information architecture

Shared account settings: the sections in `docs/product/requirements.md` section 6.5. Memory, Plugins,
Skills, Profile and Language are pages or parts of those sections, not extra top-level requirements.

Surface settings:

- Retained Tauri Local/Cloud/runtime/storage/update/dictation/browser/computer use.
- Code themes/font/transcript width/branch/PR/CI/remote sessions.
- Mobile notifications/biometrics/storage/offline/native permissions.
- VS Code editor behavior/runtime/permissions/context/review.
- Chrome site permissions/capture/recording/native host.
- CLI TUI/theme/keymap/status line/runtime/sandbox.

Shared sections may use one schema, but each surface renders only supported controls.

### 6.7 Screens with a file, 2026-12-05

Sections 6.1 to 6.6 are the target. This is the inventory of screens that have
a file in the code on 2026-12-05, derived from route and screen files. A file
means implemented; it does not mean the screen was seen working or that every
user reaches it. Only `/dev` gating was checked; feature flag and entitlement
gates were not looked for. Components are not listed here: the shared
components are in section 4.4, and surface-local components are mapped per app
in `knowledge-base/30-surfaces/`. Per-screen
behaviour evidence is in `audit/ledger/verification-records.jsonl`, entry points
and folder maps are in `knowledge-base/30-surfaces/`, and every known visual or
interaction gap is a row in `audit/registers/ui-gaps.md` (filter by its
`agiSurface` column). This section does not copy those rows.

**Web.** Derived from every `page.tsx` under `apps/web/app` (229 files on 2026-12-05). The list that is kept
current is generated: [`routes.md`](../generated/web-frontend/routes.md).

- Signed-in product: chat home and conversation (`/chat`, `/chat/[sessionId]`),
  agents, chats, library, projects and project detail, schedules, sites,
  study, finance, health, live artifacts, shared-chat import, computer use
  (`/chat/computer/[agentId]`); Code (`/code`, `/code/[sessionId]`,
  `/code/computer`, `/code/shared/[token]`); quick ask and the Quick Write
  panel (`/quick-ask`, `/quick-ask/write`); tasks; connectors and the MCP
  directory; plugins; skills; models and model comparison; billing, invoices
  and upgrade; device pairing (`/pair`); public share pages (`/share/[token]`,
  `/shared-artifact/[token]`).
- Settings: 22 pages under `/settings`, including account, billing,
  capabilities, connections, memory, notifications, privacy, safety, security,
  shared links, team, usage, voice, archived chats and recently deleted chats.
- Organization administration: 15 pages under `/workspace`. The 6 pages under
  `/admin` are the platform operator console plus org directory sync
  (`apps/web/app/admin/layout.tsx:29-34`).
- Sign-in: `/login`, `/signup`, `/auth/*`, `/recover`, `/session-expired`,
  `/welcome`, `/get-started`, `/invite`.
- Public site: landing, features, business and enterprise, pricing, the
  surface pages (desktop, mobile, cli, chrome-extension, vscode-extension, web,
  agi-code, agi-work), blog, docs, help, release notes, status, and the legal
  and trust pages.
- State pages: `/403`, `/offline`, `/maintenance`, `/region-unavailable`,
  `/payment-failure`.
- Not shipped: the nine `/dev/*` pages return not found in production
  (`apps/web/app/dev/layout.tsx:5`).
- Redirect only: `/chat/artifacts`, `/chat/code`, `/chat/customize`,
  `/chat/images`, `/ai-skills`, `/device-auth` and `/settings/profile` hold only
  a redirect.

**Desktop, public Electron.** The main window loads the hosted web app
(`apps/desktop/electron/main.ts:1337`), so its screens are the web product
screens above. The Electron host adds these native windows and screens:

- Quick ask panel (`apps/desktop/electron/quickAsk.ts:53`, loads `/quick-ask`).
- Quick Write panel, macOS only (`apps/desktop/electron/quickWrite/panel.ts:97`, loads `/quick-ask/write`).
- Preview window (`apps/desktop/electron/previewWindow.ts:70`).
- Workflow recorder overlay (`apps/desktop/electron/recorderOverlayWindow.ts:80`).
- Phone pairing window with a QR code (`apps/desktop/electron/remote/pairingWindow.ts:94`).
- Offline, service unavailable, crash and loading screens
  (`apps/desktop/electron/shellScreens.ts:37`, `apps/desktop/electron/loadingOverlay.ts`).
- Sign-in screen (`apps/desktop/electron/signInScreen.ts`).
- Browser pane (`apps/desktop/electron/browserPane.ts`), about panel, tray and app menu.

The retained Tauri screens in `apps/desktop/src` are internal (section 6.3) and
are not in this inventory.

**Mobile.** Derived from the Expo Router files under `apps/mobile/app`, layouts
excluded (117 files).

- Tabs: home, chat and projects (`apps/mobile/app/(app)/(tabs)/`).
- Chat and history: conversation, chats, search, compare, models, voice,
  camera, scan, translate, study, images, library, artifacts, shared links,
  share preview.
- Projects: detail, notebook, settings and shared project.
- Work and Code: agents, tasks, schedules (list, create, runs, triggers),
  Cloud Code sessions, the companion screens for a paired Desktop
  (`companion/`), continuity.
- Extensions: connectors (list, detail, OAuth return), plugins (list, detail,
  installed, sources), skills, sites, GitHub install return.
- Account: profile, notifications, support and tickets, feedback, reports,
  customize, widget setup, reminder review, about, licenses.
- Settings: 44 files under `apps/mobile/app/(app)/settings/`.
- Sign-in and first run: login, reset password, onboarding, age gate; legal
  pages under `apps/mobile/app/legal/`; error and not-found screens.

**Chrome.** Entry pages from `apps/extension/manifest.json`:

- Side panel (`manifest.json:83`, `apps/extension/src/side_panel.html`), with its
  panels and sheets in `apps/extension/src/features/side-panel/` (artifacts,
  computer use, memory, tasks, schedules, phone, media viewer, command
  palette, onboarding).
- Options page (`manifest.json:86`, `apps/extension/src/options.html`), sections
  in `apps/extension/src/features/options/`.
- In-page panel drawn over a site (`apps/extension/src/features/content/in-page-panel/`).

**VS Code.** From `apps/extension-vscode/package.json` `contributes` and the
panel registrations:

- One activity bar container, AGI Code, with one webview view (registered at
  `apps/extension-vscode/src/core/chatSetup.ts:62`).
- Webview panels: chat in an editor tab (`src/providers/chatEditorPanel.ts:69`),
  AGI Settings (`src/features/settings/SettingsPanel.ts:147`), remote control
  (`src/features/remote-control/index.ts:170`) and model metrics
  (`src/features/model-picker/modelMetrics.ts:89`).
- A participant in the VS Code chat view where the host provides that API
  (`src/features/chat-participant/chatParticipant.ts:656`).
- 149 contributed commands. No native tree view is contributed; the providers
  in `src/features/trees/` are not registered as views.

**CLI TUI.** One full-screen app in `apps/cli/src/tui/tui_app.rs`: header,
transcript, workspace pane, composer, status bar, mode and fallback banners, and
an overlay layer (`render_overlay`, tui_app.rs:3850). Overlays live in
`apps/cli/src/tui/widgets/`: agent, checkpoint, effort, model, session and theme
pickers; approval, elicitation and question overlays; command and mention
popups; diff review; memories settings; skills toggle; status line and terminal
title setup.

## 7. Composer architecture

### 7.1 Shared composer parts

- Draft editor.
- Attachment/context trigger.
- Mode/surface selector when the product genuinely supports it.
- Model selector.
- Effort/thinking selector.
- Tool/research/search selector.
- Runtime/trust/provider indicator.
- Project/context chips.
- Dictation.
- Voice.
- Send/stop.
- Approval mode where applicable.
- Usage/context meter where applicable.

### 7.2 Composer variants

| Variant    | Required additions                                                  | Forbidden shortcuts                                 |
| ---------- | ------------------------------------------------------------------- | --------------------------------------------------- |
| Cloud Chat | Temporary/incognito, project, search/research, account model/effort | Local/BYOK without explicit handoff                 |
| Local Chat | Local provider/runtime, local storage, handoff                      | Silent cloud fallback                               |
| BYOK Chat  | Provider/key label, direct-egress disclosure, cost source           | Presenting as AGI Managed Cloud                     |
| Work       | Project, approval mode, runtime location, goal/task semantics       | Treating a chat metadata flag as a durable work run |
| Code       | Repo/environment, permission/edit mode, context usage               | Consumer-project memory and normal chat sync        |
| Browser    | Current tab/site scope, ask/act policy                              | Hiding site permission or capture scope             |

### 7.3 Model selector

The selector reads generated catalog output and shows only effective options. It renders:

- Display name.
- Provider.
- Capability role.
- Context/tool/multimodal support where useful.
- Effort values and default.
- Runtime availability.
- Plan/credit lock.
- Local install/running state.
- BYOK key state.
- Rollout status.
- Disabled reason.
- Auto route profile and resulting concrete model after selection.

No surface owns a model list.

## 8. Transcript and message components

### 8.1 Message components

- User message.
- Assistant message.
- System/trust transition notice.
- Temporary/incognito notice.
- Provider/model/routing provenance.
- Attachment card.
- Generated-file card.
- Artifact card.
- Code block.
- Diff block.
- Table/chart/visual.
- Citation chip and sources disclosure.
- Thinking/reasoning disclosure.
- Tool/event group.
- Approval card.
- Error/retry card.
- Usage/context update.

### 8.2 Message actions

- Copy.
- Edit.
- Retry/regenerate.
- Continue.
- Branch/fork.
- Read aloud.
- Feedback.
- Share where allowed.
- Export/download where allowed.
- Add to project/context where allowed.
- Delete subject to ownership/retention policy.

Actions are generated from capability, ownership, retention, and trust policy, not shown universally.

### 8.3 Branching

Message edits and retries preserve a branch graph:

- Parent message id.
- Branch id.
- Version ordinal.
- Active branch pointer.
- Model/provider/runtime provenance.
- Trust transition/handoff metadata.
- Previous/next branch UI.

Replacing message text in place is not acceptable when later turns depend on the old message.

## 9. Typed event and approval rendering

### 9.1 Event requirements

Every event includes:

- Event id.
- Schema version.
- Session/run/turn identifiers.
- Monotonic sequence.
- Timestamp.
- Event kind.
- Status.
- Summary safe for display.
- Structured details safe for an authorized disclosure.
- Surface/runtime/provider/tool provenance.
- Permission domain.
- Sensitivity/redaction classification.
- Retry/idempotency linkage.
- Parent/child relationship.

### 9.2 Rendered event families

- Planning/reasoning summary.
- Tool discovery.
- Tool call.
- Search and citations.
- Connector/app call.
- File operation.
- Shell/code execution.
- Browser/computer action.
- Subagent/delegation.
- Approval.
- Retry/backoff.
- Usage/cost.
- Artifact/file creation.
- Completion/failure.

### 9.3 Approval domains

Do not use one generic approval setting. Required domains include:

- Filesystem read.
- Filesystem write/delete.
- Shell/process.
- Network/domain egress.
- Browser site and action.
- Computer-use application and action.
- Connector read/write.
- Credential/secret access.
- External communication.
- Purchase/financial/high-impact action.
- Schedule/automation creation.
- Managed compute/cost escalation.
- Trust-boundary handoff.

The same policy engine may serve all domains, but the presentation and remembered scope differ.

## 10. Files, artifacts, and rendering

### 10.1 Renderer manifest

Each renderer declares:

- Supported MIME/file types.
- Surface support.
- Preview capability.
- Source/code capability.
- Edit/annotate capability.
- Streaming capability.
- Sandbox requirement.
- Network policy.
- Copy/download/export/publish/print actions.
- Mobile fallback.
- Accessibility strategy.

### 10.2 Viewer contract

- Resizable split pane on capable desktop/web surfaces.
- Full-screen/native route on mobile.
- Independent transcript and viewer scroll.
- Preview/source tabs only when real.
- Type-specific actions.
- Loading/error/unsupported/expired states.
- Sandboxed interactive content.
- Version selector when multiple versions exist.
- Annotation/edit request into the conversation.
- No nested interactive controls.

### 10.3 Artifact security

- Cross-origin sandbox for untrusted HTML/app content.
- CSP and network policy derived from artifact manifest.
- No host credentials in the renderer.
- Expiring scoped preview URLs.
- Explicit public publish operation.
- Tenant and ownership checks on every version/download/share.
- Content scanning and size limits.

## 11. Projects, memory, and search

### 11.1 Project composition

A project owns or references:

- Name/description/instructions.
- Membership and permissions.
- Conversations/work runs.
- Knowledge files and extraction status.
- Connected sources.
- Project-scoped memory.
- Artifacts/deliverables.
- Schedules.

Project context must include actual extracted/retrieved content when claimed. A filename manifest alone is not project knowledge parity.

### 11.2 Memory scopes

- Cloud global memory.
- Cloud project memory.
- Work-project memory.
- Retained Tauri Local consumer memory (not the shared Desktop Code/CLI/VS Code
  workspace-memory owner).
- Mobile local memory.
- Developer workspace memory.
- Browser extension local memory.

Each memory entry needs scope, provenance, update time, user controls, deletion, export, and incognito exclusion.

### 11.3 Search scopes

- Chat/task title and full text.
- Project.
- File/artifact metadata and extracted content.
- Code/developer session.
- Browser-task history where allowed.
- Memory.

Cross-scope search respects data boundaries. A global UI must not imply a global index that violates Local separation.

## 12. Surface contracts

### 12.1 Web

- Managed Cloud only.
- Production route owner must remain singular.
- Server-rendered shell where appropriate; client boundaries kept narrow.
- Full cloud conversation, project, work, artifact, search, settings, billing, and admin surfaces.
- General document ingestion required before claiming file parity.

### 12.2 Desktop

- Electron (`apps/desktop/electron`) is the one public Desktop application; the
  retained Tauri application is internal code, not a second public shell.
- Shared DOM components may be used for cloud chat and suitable local chat rendering.
- The Electron host owns the privileged native boundary: updater, global shortcuts, tray, notifications, dictation, computer use and the local developer host (`apps/desktop/electron/runtime/`).
- System-wide dictation is a separate native subsystem, not a composer-only microphone.
- Code workspace is a distinct composition over the developer-session protocol.

### 12.3 Mobile

- Expo React Native presentation.
- Local and Cloud only; no BYOK.
- Native navigation, sheets, camera/photos, voice, biometrics, notifications, offline queue, and file preview.
- Shared cloud conversations/projects only in Cloud mode.
- Developer Code view is a remote projection, not a static mock and not local repository execution.

### 12.4 CLI

- Rust TUI over the canonical developer-session engine.
- Local/BYOK/Managed options subject to trust policy.
- Typed transcript, tools, approvals, diffs, checkpoints, subagents, goals, and MCP elicitation.
- No requirement to render consumer artifact galleries or settings modals.

### 12.5 VS Code

- Uses the same developer-session engine and host state as CLI.
- Native VS Code views/diffs/commands where possible; webview only where necessary.
- Local/BYOK/Managed claims must match the real execution stack.
- Remove the secondary provider-stream settings path or explicitly isolate it as a separate feature.

### 12.6 Chrome

- Cloud-only browser-task product with isolated history.
- Side panel plus content-script overlays only where necessary.
- Page/site context is untrusted data.
- Browser, native host, and cloud permissions are explicit.
- Quick mode is a per-turn Auto Economy override; it must preserve the saved picker selection and pass through normal account admission and canonical routing.
- Browser-internal/restricted pages keep Managed Cloud chat available while showing an accessible notice and disabling only page context and browser automation.
- The monolithic side panel must be split by domain before major feature growth.

## 13. Historical implementation reality, 2026-07-16 snapshot, cells corrected 2026-08-09

This table preserves the implementation snapshot and its August corrections.
Its standalone Cowork terminology is historical. As of the 2026-09-21 product
contract, AGI targets direct chat and durable work in one product home, not a
separate competitor-named surface. Current status is in
`docs/product/surface-feature-matrix.md`, never in this table.

| Capability                                  | Web            | Desktop                                                  | Mobile                   | CLI                    | VS Code                | Chrome                                   |
| ------------------------------------------- | -------------- | -------------------------------------------------------- | ------------------------ | ---------------------- | ---------------------- | ---------------------------------------- |
| Primary shell                               | Live           | Live                                                     | Live                     | Live                   | Live                   | Live                                     |
| Consumer cloud chat                         | Live           | Partial                                                  | Live                     | N/A                    | N/A                    | Separate browser chat                    |
| Local consumer chat                         | N/A            | Live                                                     | Live                     | N/A                    | N/A                    | N/A                                      |
| Multi-step task from a chat                 | Live           | Live                                                     | Live                     | N/A                    | N/A                    | Asked for in the side panel chat         |
| Standalone work product (historical target) | Missing        | Missing                                                  | Missing                  | N/A                    | N/A                    | N/A                                      |
| Developer sessions                          | N/A            | Local-only `CodeWorkspace` mounted; no remote projection | Static/unwired remote UI | Live                   | Live with split stack  | Not developer-session remote control     |
| Artifacts/files                             | Partial        | Live/partial                                             | Partial                  | Developer files only   | Developer files/diffs  | Image/screenshot only                    |
| Tools/approvals                             | Live/partial   | Live/partial                                             | Live/partial             | Live                   | Live                   | Live/partial                             |
| Search/research                             | Live/partial   | Live/partial                                             | Partial                  | Tool-driven            | Workspace search       | Page operations only                     |
| Voice                                       | Dictation only | Dictation; Quick Write in other apps on macOS, opt-in    | Live conversation        | Live (REPL voice)      | Absent                 | Speech input only                        |
| Remote control                              | Absent         | Host/companion UI not mounted                            | Static/feature-off       | Host transport missing | Host transport missing | Native bridge is not Code remote control |

This table is not a release claim. `packages/ai/model-registry/catalog/harnesses.json` remains authoritative for runtime wiring status.

CORRECTED 2026-08-09 (four cells the 2026-07-16 snapshot got wrong or that later
work superseded; mirrors the same corrections in
`audit/prior-audits/parity-implementation-matrix.md`):

- The single "Work/run: Missing/Missing/Missing" row conflated two
  capabilities and is split, matching the parity matrix's 2026-08-06 split.
  **Multi-step tasks**, asked for in words in any chat since D-2026-12-24-01
  (they were a composer mode before), are mounted and wired end to end on all
  three consumer surfaces (`apps/web/lib/workflows/start-cloud-agent-workflow.ts`,
  `apps/web/app/tasks/page.tsx`, `apps/mobile/app/(app)/tasks.tsx`,
  `AgiWorkProjects`/`AgiWorkArtifacts`/`AgiWorkScheduled` rendered from
  `apps/desktop/src/features/v3/DesktopShellV3.tsx`). The August correction also
  tracked a standalone work product as Missing. That separate-product target is
  retired by the 2026-09-21 one-home contract; durable work remains required,
  but it escalates from the shared conversation home.
- Desktop developer sessions are no longer "missing from current shell": the
  Electron host owns an `agi app-server` process per approved folder through
  `apps/desktop/electron/runtime/developerSessionService.ts`. The Tauri
  `CodeWorkspace` remains retained internal presentation code, not a second
  public shell. The release target is the Electron Desktop Code presentation
  over the same host-owned session/tool/auth/file contracts consumed by CLI and
  VS Code. What is still missing is the remote projection, which the "Remote
  control" row already records.
- Dictation and writing in other apps differ by shell. The public Electron app
  has Quick Write on macOS, off until the person turns on "Write anywhere"
  (`apps/desktop/electron/quickWrite/`): hold a key to dictate into the app in
  front, or to have text written or changed there. It is implemented and tested;
  holding to dictate into TextEdit was seen running once, on 2026-12-26. The
  retained Tauri build refuses it: its settings control is gated on the `systemDictationAvailable`
  probe (`apps/desktop/src/api/voice.ts`) and reads "Not available in this
  build", pinned by `VoiceSettings.test.tsx`, and
  `DESKTOP-SYSTEM-DICTATION-UNWIRED-01` in `audit/registers/known-flaws.md`
  stays open for it. What Quick Write does is in
  `docs/specs/desktop-global-voice/spec.md`; what is open is CAP-111 and CAP-112 in
  `audit/registers/capability-gaps.csv`.
- CLI voice is present, not absent: `apps/cli/src/voice.rs` (`cpal` capture,
  Whisper API/local binary, Local-mode egress gate) is reached from both
  `apps/cli/src/repl/mod.rs` and `apps/cli/src/tui/tui_app.rs` via `/voice`.

## 14. Remediation list of July 2026

Kept because parts of it may still be open; it is not the current order of work. That is in `PLAN.md`
and `audit/plan/waves.md`, and an open defect is a row in `audit/registers/known-flaws.md`.

### P0: remove deception and complete foundations

1. Complete Desktop system-wide dictation end to end. **The availability-claim
   branch of this item is done (2026-07-17)**, the settings control
   is gated on the `systemDictationAvailable` probe and says "Not available in
   this build" while it is false. The public Electron app has it on macOS
   as Quick Write; in the retained Tauri build it is still
   unbuilt (`DESKTOP-SYSTEM-DICTATION-UNWIRED-01`).
2. Define and implement one developer-session remote protocol from CLI/Desktop host through signaling to Mobile/Web projection.
3. Replace Mobile's static Code shell with that protocol or keep the routes unavailable.
4. **Completed 2026-07-16:** Chrome Quick now travels with both side-panel send paths and routes the turn through the admitted `auto-economy` profile without mutating the saved model selection.
5. Gate every control from the effective harness/capability result.
6. Select one Web chat shell and mechanically delete the unmounted alternative after proof.

### P1: shared frontend health

1. Extract headless transcript/event/approval state from DOM renderers.
2. Split Chrome `side_panel.ts` into domain modules.
3. Modularize VS Code's static webview content and remove/reconcile the second execution stack.
4. Implement Web document ingestion and project knowledge extraction/retrieval.
5. Wire CLI MCP elicitation into the live TUI.
6. Reconcile Mobile sync flags/naming with actual Cloud sync behavior.

### P2: product parity

1. Implement first-class Work runs and screens.
2. Implement artifact renderer manifests and versions across supported surfaces.
3. Add typed resumable subagent/tool/approval progress.
4. Add global search over permitted object classes.
5. Complete settings schema/capability-driven rendering.
6. Complete remote host/device, notification, attachment transfer, and recovery states.

## 15. Frontend release and update discipline

### 15.1 Shared package changes

- Version contracts with additive migrations.
- Generate TypeScript/Rust schemas from one source where cross-language.
- Test every supported presentation adapter against golden event fixtures.
- Use affected builds; do not rebuild every application for an isolated surface change unless shared dependencies changed.
- Changes to tokens/primitives require Web, Desktop, and visual-regression checks.
- Changes to event contracts require Web, Desktop, Mobile, CLI, VS Code, and Chrome fixture checks as applicable.

### 15.2 Surface delivery

- Web: continuous deploy with preview, migration compatibility, canary/feature rollout, and rollback.
- Desktop: signed/notarized Electron installers on `v-cloud-desktop-*` tags (`scripts/release/publish-desktop-mac-local.sh`), staged updater manifest, schema compatibility, rollback/previous-version support.
- Mobile: store release plus Expo update only for changes permitted by platform policy; native-module changes require store builds.
- CLI: signed binaries/package releases with protocol compatibility and self-update policy.
- VS Code: marketplace prerelease/stable channels and minimum CLI/app-server protocol version.
- Chrome: Manifest V3 store release, migration of storage schema, host-version compatibility, and permission-change review.

### 15.3 Compatibility window

Cloud APIs, sync, remote control, and developer-session protocols must support an explicit version window so older Desktop/Mobile/CLI/extension releases fail gracefully instead of corrupting state.

## 16. Definition of done

A frontend capability is complete only when:

- The production route or native entrypoint is mounted.
- The visible control reaches a real handler.
- The handler reaches the correct runtime/service.
- Runtime capability is verified before enabling the control.
- Trust/provider/execution location is visible where relevant.
- The result and all intermediate typed states render correctly.
- Cancellation, retry, timeout, reconnect, and approval are handled.
- Persistence/reload/sync behavior matches the surface contract.
- Empty/loading/error/disabled/success/offline states are present.
- Keyboard, screen reader, focus, touch, reduced motion, and contrast are verified.
- Responsive/native layouts are visually tested.
- A regression test proves the fixed or added behavior.
- The parity matrix and known-flaw ledger are updated.
- No capability is claimed solely because source files or mock screens exist.

### 16.1 Web workflow acceptance criteria

Defined 2026-09-06 for the web workflow audit requested by the founder. These
are completion targets, not claims about deployed behavior. Current evidence
and remaining work are recorded in
[the web audit](../../audit/prior-audits/parity-implementation-matrix.md#web-workflow-audit-2026-09-06).
Existing executable policy, catalog limits, permissions, and trust boundaries
remain authoritative; this checklist does not introduce new entitlements.

Every applicable scenario below must include a successful path, a rejected or
failed path, and recovery after reload. Use disposable accounts in two separate
workspaces, with owner/admin/member roles, and record the actual configuration.
An intentionally unavailable feature passes only when both its UI and API tell
the truth about that state. A skipped test, source-text assertion, or mocked
provider response cannot satisfy live-provider acceptance.

| ID  | Workflow                         | Observable acceptance criteria                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W01 | Sign-in and onboarding           | An anonymous deep link returns to an allowed destination after authentication. Complete and skip persist across reload. Delayed profile loading never overwrites an edited field. Initial read and save failures expose a recoverable state without claiming completion. Sign-out/account switching removes the previous account's visible and cached data.                                                                                                                                                                                                                                                                                                                                                |
| W02 | Chat lifecycle                   | Create, send, stop, edit, regenerate, branch, archive, restore, and delete preserve the intended conversation and message lineage after reload. Restore an archived chat outside the loaded sidebar pages and verify it becomes reachable immediately after closing Settings. Double submission or reconnect does not create duplicate turns. Switching conversations during upload or streaming never attaches a result to the wrong conversation. Failed persistence is visible and recoverable.                                                                                                                                                                                                         |
| W03 | Models and routing               | Picker eligibility agrees with the server's effective plan, deployment, model, and route policy. Route failures and fallback identify the actual selected/executed model when relevant. Catalogue failures settle into an error state with bounded retry; closing the picker cancels obsolete work. Test every advertised route/capability combination before claiming support.                                                                                                                                                                                                                                                                                                                            |
| W04 | Attachments and ingestion        | Each advertised format either yields usable model input or an explicit unsupported/extraction-failed state. Type, size, count, and storage gates use their canonical limits. Failed uploads preserve the draft and do not send a partial attachment set without an explicit decision. Reload preserves owned attachment access; another account cannot read the same asset ID.                                                                                                                                                                                                                                                                                                                             |
| W05 | Projects and knowledge           | Instructions and scoped knowledge survive reload. On fixed documents with answers near the beginning, middle, and end, retrieve the supporting passages and identify the source file/location. Mixed-language and non-Latin queries find the relevant material. Report omitted or unreadable sources; never treat them as empty. Shared-project access follows current permissions.                                                                                                                                                                                                                                                                                                                        |
| W06 | Memory                           | Add, edit, pin, exclude, pause, delete, and import persist and affect the next applicable turn. Project-only facts stay in their project; temporary chats neither read nor write memory. An older relevant fact can be recovered despite newer unrelated facts. Users can inspect provenance and correct or remove the influencing memory.                                                                                                                                                                                                                                                                                                                                                                 |
| W07 | Search and history               | Search permitted conversations, messages, projects, and files, including pagination and supported filters. Remove or restore a loaded item before loading the next page of history/trash and verify that no remaining row is skipped. Selecting a result opens the correct object/message. Deleted, temporary, foreign-account, and inaccessible workspace content stays excluded according to policy. A stale response cannot replace results for a newer query.                                                                                                                                                                                                                                          |
| W08 | Research                         | Review the plan before approved work begins; cancellation stops new side effects. Resume an interrupted report without rerunning completed actions unnecessarily. Allowed source controls are enforced, not just included in a prompt. Every factual claim in the evaluation set has supporting evidence or an explicit uncertainty; citations resolve to the material supporting the claim. Export and reopen the report with sources intact.                                                                                                                                                                                                                                                             |
| W09 | Artifacts and revisions          | Generate, preview, revise, compare, restore, download, and reopen an artifact with the intended version selected. Failed edits preserve the previous version and the user's draft. Invalid generated content produces a repairable error. Executable previews cannot access the app session or silently expand network permissions.                                                                                                                                                                                                                                                                                                                                                                        |
| W10 | Public sharing                   | Preview what will be exposed before publishing. Verify link access in a separate signed-out browser. Revocation and expiry stop subsequent access, including associated protected content. Fail publication cleanup during a bulk conversation delete, retry the action, and verify that success cannot coexist with readable deleted-source content; inspect committed state and public access, not only the HTTP status. Workspace sharing restrictions are enforced server-side. A fork creates an independent owned copy; later edits do not silently alter a snapshot.                                                                                                                                |
| W11 | Library and generated downloads  | Uploaded and generated files appear once with accurate type, size, origin, and pagination. Downloaded bytes open in the expected application and match the stored artifact. Refresh obtains valid authorized access after a temporary URL expires. Delete/restore is reflected in listing and download authorization.                                                                                                                                                                                                                                                                                                                                                                                      |
| W12 | Image and video                  | Advertised model/options produce real decodable media. Retry uses the original idempotency identity when submission is uncertain. Refresh resumes the existing job rather than submitting another. Cancellation, provider failure, storage failure, and late callbacks settle the transcript and usage consistently. Unsupported configurations expose an honest disabled state.                                                                                                                                                                                                                                                                                                                           |
| W13 | Voice                            | Permission denied, absent microphone, transcription failure, mute, interruption, and exit all have recoverable states. Speech and text refer to the correct turn; exit releases capture and playback. Measure end-of-utterance to first audible response and interruption delay on supported browsers. Do not claim realtime audio behavior for a completed-text-to-speech path.                                                                                                                                                                                                                                                                                                                           |
| W14 | Connectors                       | Connect, discover, select context, execute an allowed action, renew an expired token, revoke, and reconnect against an isolated real service account. Revocation prevents subsequent tool use. Source permissions and workspace policy apply to direct API calls as well as UI. Writes requiring approval cannot execute before that approval.                                                                                                                                                                                                                                                                                                                                                             |
| W15 | Skills and plugins               | Install/create, enable, invoke, update, disable, and uninstall affect the next turn and survive reload. Invocations use installed content and the allowed runtime, not directory previews. Missing credentials, unavailable runtimes, failed source fetches, and revoked workspace permissions are explained without claiming installation or execution.                                                                                                                                                                                                                                                                                                                                                   |
| W16 | Work tasks and approvals         | Start a task, close its tab, and observe the same durable task from a fresh browser. Progress, tool results, outputs, and terminal status agree with stored events. Approval is bound to the exact pending action, expires, and cannot be replayed or retargeted. Cancellation prevents new side effects; re-run has a distinct identity and clear user intent.                                                                                                                                                                                                                                                                                                                                            |
| W17 | Schedules and notifications      | Create, edit, pause, resume, run now, and delete use the displayed timezone and canonical recurrence policy. Test daylight-saving transitions and overlapping cron sweeps against a real isolated database. One occurrence creates at most one run. Results and failures enter run history; opted-in notifications arrive once with the correct link, while opted-out channels remain silent. Reject server subscription removal during logout and verify browser revocation is still attempted; failed cleanup stays observable/retryable and another account receives no old-account notification.                                                                                                       |
| W18 | Cloud code and notebooks         | The mounted code surface creates an entitled isolated session, runs a task/cell, presents real output/diff, and restores permitted state after reload. Approvals bind to stored commands; denial performs no action. Session expiry, resource exhaustion, and runtime failure are explicit. Test external repository writes only in a disposable repository under explicit test authorization.                                                                                                                                                                                                                                                                                                             |
| W19 | Settings and privacy             | Every visible setting persists and changes the intended behavior. Read/save failures keep the acknowledged value and expose retry; the Memory panel must not show a failed disable as saved. Delay two capability saves and finish them in reverse order: the last user intent must still own persisted state. Account/workspace switching invalidates cached preferences. Consent and temporary-chat choices affect the next applicable request; successful changes update the open chat without reload, and failed capability reads can recover. Unsupported controls remain honest.                                                                                                                     |
| W20 | Billing and usage                | Use payment-provider test mode to verify purchase, authentication challenge, cancellation, failure, refund/credit handling where supported, and delayed/duplicate/out-of-order webhooks. An unpaid checkout never grants access. Plan, usage, invoices, and limits reconcile with authoritative records. Concurrent retries do not charge the same operation twice.                                                                                                                                                                                                                                                                                                                                        |
| W21 | Export and account deletion      | A seeded account export covers the maintained data inventory across permitted workspaces; file references can actually retrieve the owned bytes with the required workspace context. Private object keys alone do not pass; resolve an active generated image/file through its authorized retrieval path and compare the bytes. Failed sections or invalid rows make the export fail or carry explicit incomplete status with retry. Foreign data and credentials are absent. Deletion states match the configured grace period and billing policy, cancellation works only when allowed, and purge removes the expected database/object/identity records. Partial failures never report complete erasure. |
| W22 | Workspace administration         | Owner/admin/member permissions are enforced through direct API requests and the UI. Invite acceptance, expiry, seat limits, role changes, member removal, model/connector/sharing policy, and workspace switching preserve isolation. Removing access closes subsequent reads/actions. Audit records identify actual actors/actions without exposing secrets.                                                                                                                                                                                                                                                                                                                                              |
| W23 | Responsive and accessible UI     | Exercise core flows at desktop and narrow mobile widths, keyboard-only, zoom, reduced motion, and a screen reader. Focus enters and returns from dialogs; controls have accessible names; menus and long transcripts remain operable. Check rendered contrast and blocking overlays, not only source classes. Repeat in the browsers the release actually supports.                                                                                                                                                                                                                                                                                                                                        |
| W24 | Reliability and release evidence | Record revision, environment, route, model, workload, and device for every live result. Measure first-token/first-audio latency, task success, recovery, and cost separately. Validate real configured limits without test scaling, and test rollback/schema compatibility. Release budgets and supported concurrency must be measured and explicitly recorded before a performance claim.                                                                                                                                                                                                                                                                                                                 |
| W25 | Device entry points              | Browser pairing pages explain the actual desktop/mobile handoff and never claim that the browser completed a pairing. Owned device listing/revocation uses current session scope. Invalid, expired, reused, and cross-account codes are rejected by their owning service. Physical-device execution is a separate validation dependency, not web feature completion.                                                                                                                                                                                                                                                                                                                                       |
| W26 | Support and feedback             | Feedback submission displays success only after acceptance, preserves input on failure, and avoids duplicate submission. Support answers cite maintained product evidence or abstain. Account actions require scoped confirmation; unavailable human handoff is labeled unavailable. Verify notification delivery only with a designated test recipient.                                                                                                                                                                                                                                                                                                                                                   |

For deterministic fixtures, all required assertions must pass with no
cross-account exposure, unauthorized side effects, lost acknowledged writes,
or duplicate charged operations. Research and retrieval evaluations must
include adversarial/unanswerable cases as well as answerable ones. Their
fixture set, expected evidence, scoring rubric, and release threshold must be
recorded before comparing outputs, so the standard cannot move after a result.

## 17. Evidence

- `docs/research/cross-surface-continuity-2026-09-21.md`
- `audit/prior-audits/parity-implementation-matrix.md`
- `docs/architecture/trust-boundaries.md`
- `audit/registers/known-flaws.md`
- `audit/registers/ui-gaps.md`
- `knowledge-base/30-surfaces/`
- `packages/ai/model-registry/catalog/harnesses.json`
- `packages/contracts/types/src/sessions/taxonomy.ts`
