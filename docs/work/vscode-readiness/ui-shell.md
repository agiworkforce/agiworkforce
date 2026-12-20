# ui-shell log

Status: In progress (temporary operational work; only `ui-shell` edits this file)
Owner: ui-shell (VS Code readiness team)
Started: 2026-12-13

Scope: every visible surface of AGI Code (tasks U1 to U6 on the board). Evidence lives outside the
repository under `~/agi-qa/evidence/vscode-team/<profile>/`; helper scripts under
`~/agi-qa/vscode-team/scripts/ui-shell/`. VS Code 1.150, dev bundle (`out/`), local backend,
seeded accounts `premium` and signed out. Screenshots are 2x (2880x1800 for a 1440x900 window).
Sidebar width is given in CSS pixels.

Harness notes: profiles `ui-shell` (signed out), `ui-shell-premium` (premium). Input reaches VS
Code through Playwright DOM events in the real app. `start()` in `ui.mjs` hides VS Code's own Chat
view (secondary side bar) so the AGI view is judged alone; one run keeps the default layout.

## Not done or not verified yet (2026-12-13, kept current)

- Runtime re-check of F41 after the fix (unit test covers it).
- Done since: restricted mode replayed and passing (`ui-shell-restricted/restricted-dark-300.json`);
  Cmd+Esc checked free enough and bound.
- Not driven: VS Code's own Chat view with `@agi` (blocked, F59), Windows and Linux, the
  editor-tab chat beyond its title. Runs that used agent-exec's 07:57 debug CLI (coding tools
  missing) were discarded and rerun on the 08:31 build.
- E43 gating limitation (accepted by the lead): the three ways and the unticked account item hide
  only once the CLI reports a Local or own-key session; a saved key or a running local model
  before any chat still shows them. Exact gating needs host facts.
- Owner decisions taken by the lead (founder-vetoable): text size option B, compact context meter,
  code-block header row; implemented.

## Findings

Severity: High (blocks or misleads), Medium (visible defect on a main path), Low (polish).

Verification levels: implemented, tested (Vitest), seen working (replayed in VS Code 1.150 with the
dev bundle). Before shots are from the first pass, after shots from the replay at the same width and
theme. Paths are under `~/agi-qa/evidence/vscode-team/`. "WC" means
`src/features/sidebar-webview/webviewContent.ts`; line numbers are the original lines from `git diff`.

The owner's model picker sheet (e6edec4533) and first-run fix (56e853ee14) were merged into the
tree by the lead on 2026-12-13. Their design wins where they overlap with these fixes; composer and

- menu changes stay minimal and are reported to the lead before they change the owner's look.

| Id                                                                            | Severity | Status                                                                   | Summary                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1 `VSCODE-MODEL-CHIP-TRUNCATED-01`                                           | Medium   | fixed, seen working (paused)                                             | Model chip cut to "Cl..." or "Claude..." at 300 px                                                                                                                                                                                                                                                                                                                                                                                                            |
| F2 `VSCODE-ACTIVITY-ROW-TRUNCATION-01`                                        | Medium   | fixed, seen working                                                      | Activity rows cut the action name ("Run Comma...", "Ru...")                                                                                                                                                                                                                                                                                                                                                                                                   |
| F3 `VSCODE-COMMAND-OUTPUT-NO-WRAP-01`                                         | Medium   | fixed, seen working                                                      | Command output scrolls sideways; double frame, nested scroll, mid-word breaks                                                                                                                                                                                                                                                                                                                                                                                 |
| F4 VSCODE-USAGE-PANEL-OPEN-ON-EVERY-CHAT-01                                   | Medium   | fixed, tested, seen working                                              | Usage row on every chat, truncated twice                                                                                                                                                                                                                                                                                                                                                                                                                      |
| F5 `VSCODE-PROMPT-CACHE-LINE-01`                                              | Low      | fixed, tested, seen working                                              | "Prompt cache · N tokens reused" printed under every reply                                                                                                                                                                                                                                                                                                                                                                                                    |
| F6 VSCODE-DUPLICATE-SETTINGS-GEARS-01                                         | Low      | fixed, tested, seen working                                              | Two gears side by side; More menu repeated Sessions                                                                                                                                                                                                                                                                                                                                                                                                           |
| F7 VSCODE-FILTER-FOCUS-RING-COLOUR-01                                         | Low      | fixed, built, not replayed                                               | Orange OS focus ring on "Filter actions..."                                                                                                                                                                                                                                                                                                                                                                                                                   |
| F8 VSCODE-MENUS-CUT-WITHOUT-SCROLL-CUE-01                                     | Low      | fixed, seen working                                                      | Menus scroll with no cue                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| F9 WEB-COMPOSER-AUTO-COLLISION-01 (VS Code part)                              | Medium   | fixed with the lead's E44 contract change, tested, seen working          | Mode chip and model chip both "Auto"                                                                                                                                                                                                                                                                                                                                                                                                                          |
| F10 VSCODE-MODEL-CHIP-LOST-SPACE-01                                           | Low      | fixed, seen working (paused)                                             | "Auto· medium" lost its space                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| F11 VSCODE-MODE-MENU-OUTLINES-01                                              | Low      | fixed, built, not replayed (paused)                                      | Mode menu: two outlines, 3 to 4 line descriptions                                                                                                                                                                                                                                                                                                                                                                                                             |
| F12 `VSCODE-COMPOSER-WHITE-RING-01`                                           | Low      | fixed, seen working (paused)                                             | Composer focus is a 2 px white ring, not the VS Code focus colour                                                                                                                                                                                                                                                                                                                                                                                             |
| F13 `VSCODE-DISPLAY-MATH-SCROLLBAR-01`                                        | Low      | fixed, seen working                                                      | Display equation shows a vertical scrollbar                                                                                                                                                                                                                                                                                                                                                                                                                   |
| F14 `VSCODE-CONTEXT-CHIP-ALWAYS-01`                                           | Low      | reverted; proposal sent                                                  | "8.9k / 1.0M" takes room from the model name at 420 px                                                                                                                                                                                                                                                                                                                                                                                                        |
| F15 VSCODE-PALETTE-123-COMMANDS-01                                            | Low      | reproduced (123 shown)                                                   | See the command palette inventory                                                                                                                                                                                                                                                                                                                                                                                                                             |
| F16 VSCODE-FOUR-STEP-INTRO-01 (E43)                                           | Medium   | fixed, tested, seen working (closed)                                     | Four modal intro screens before the composer; step 2 named a command                                                                                                                                                                                                                                                                                                                                                                                          |
| F17 VSCODE-MODEL-ROWS-DENSE-01                                                | Medium   | fixed by the owner's sheet and integrations-sec's row text, seen working | Model rows 2 to 4 lines; trust sentence per provider                                                                                                                                                                                                                                                                                                                                                                                                          |
| F18 VSCODE-SESSIONS-EMPTY-STATE-01                                            | Low      | partly checked                                                           | The in-webview sessions sheet says "No chats in this workspace yet"; the row is about the Show Sessions History quick pick, not yet checked empty                                                                                                                                                                                                                                                                                                             |
| F19 `VSCODE-CLOUD-CHIP-INCONSISTENT-01`                                       | Low      | reproduced, owner agent-exec                                             | Header "Cloud" chip appears after a turn in some runs and not in others                                                                                                                                                                                                                                                                                                                                                                                       |
| F20 `VSCODE-PALETTE-MODE-LABEL-01`                                            | Medium   | fixed by agent-exec, picker seen working                                 | Palette "Mode: ..." ignored Edit automatically; its picker lacked it                                                                                                                                                                                                                                                                                                                                                                                          |
| F22 `VSCODE-ACCOUNT-INITIALS-PUNCTUATION-01`                                  | Low      | fixed, tested, seen working                                              | Header avatar read "T(" for "Test (Ultra)"                                                                                                                                                                                                                                                                                                                                                                                                                    |
| F23 `VSCODE-EMPTY-STATE-MARKETING-SKILLS-01`                                  | Medium   | fixed, tested, seen working                                              | Empty state listed "ab-testing, ads, ai-seo" in a code repository                                                                                                                                                                                                                                                                                                                                                                                             |
| F24 `VSCODE-MODEL-SHEET-OPENS-MID-LIST-01`                                    | Low      | fixed, tested, seen working                                              | Model sheet opened scrolled to the checked row, hiding title, Filters and search                                                                                                                                                                                                                                                                                                                                                                              |
| F25 `VSCODE-PICKER-REFRESH-REOPENS-01`                                        | Low      | fixed, tested                                                            | A late model list (local discovery) would reopen a closed sheet                                                                                                                                                                                                                                                                                                                                                                                               |
| F26 VSCODE-SETTINGS-RAW-MODEL-ID-01                                           | Low      | fixed, tested                                                            | Settings showed the raw model id                                                                                                                                                                                                                                                                                                                                                                                                                              |
| F27 `VSCODE-SETTINGS-TAB-NAME-01`                                             | Low      | fixed, tested                                                            | Settings tab and heading read "AGI Settings"                                                                                                                                                                                                                                                                                                                                                                                                                  |
| F28 `VSCODE-SETTING-DESCRIPTIONS-01` (VSCODE-JARGON-IN-MENUS-AND-SETTINGS-01) | Low      | fixed, tested                                                            | Setting text: wrong shortcut, "Auto" mode, developer-session jargon, "AGI Chat"                                                                                                                                                                                                                                                                                                                                                                               |
| F29 `VSCODE-AGENT-CONFIG-HOME-01`                                             | Medium   | reported, owner integrations-sec                                         | Open Agent Configuration ignores AGIWORKFORCE_HOME (opens the default home)                                                                                                                                                                                                                                                                                                                                                                                   |
| F30 `VSCODE-COMPOSER-TEXTAREA-ARIA-01`                                        | Medium   | fixed, axe re-run clean                                                  | axe critical: the composer textarea carried `aria-expanded` (not allowed on a textbox)                                                                                                                                                                                                                                                                                                                                                                        |
| F31 `VSCODE-MODEL-SHEET-ROLES-01`                                             | Medium   | fixed, axe re-run clean                                                  | axe critical: the sheet was `role=menu` but held a search field and Close                                                                                                                                                                                                                                                                                                                                                                                     |
| F32 `VSCODE-WEBVIEW-LANDMARKS-01`                                             | Low      | fixed, tested                                                            | No main landmark or level-one heading in the chat webview                                                                                                                                                                                                                                                                                                                                                                                                     |
| F33 `VSCODE-SHEET-HIDDEN-COUNT-01`                                            | Low      | fixed, tested                                                            | A collapsed provider row never said how many models it held back ("More Anthropic models")                                                                                                                                                                                                                                                                                                                                                                    |
| F34 VSCODE-SIGNIN-SIDEBAR-NO-PROGRESS-01 (webview part)                       | Medium   | implemented, tested; host message by agent-exec and acct-billing         | The sidebar offered Sign in again while a device sign-in waited                                                                                                                                                                                                                                                                                                                                                                                               |
| F35 `VSCODE-EMPTY-STATE-REMOUNT-01`                                           | Medium   | fixed, tested                                                            | The E43 controls would have gone dead after New chat (the empty state is re-mounted from a template)                                                                                                                                                                                                                                                                                                                                                          |
| F36 EXT-VSCODE-ANSWER-SURFACE-COPY-01                                         | Low      | fixed, tested                                                            | Answer-surface Copy swallowed a refused or missing clipboard                                                                                                                                                                                                                                                                                                                                                                                                  |
| F37 VSCODE-THUMBNAIL-BLOB-CSP-01                                              | Low      | fixed, tested; runtime not driven                                        | Image chips used blob: URLs the CSP blocked                                                                                                                                                                                                                                                                                                                                                                                                                   |
| F38 VSCODE-DROP-ATTACHMENT-OVERFLOW-01                                        | Low      | fixed, tested                                                            | Files past the eight-file batch were dropped silently                                                                                                                                                                                                                                                                                                                                                                                                         |
| F39 VSCODE-APPLY-CODE-STATUS-LOCALIZATION-01                                  | Low      | fixed, tested                                                            | Apply showed hard-coded "Opening…" and "Review opened"                                                                                                                                                                                                                                                                                                                                                                                                        |
| F40 VSCODE-MIC-ON-ONE-PLAN-ONLY-01                                            | Low      | reproduced (reversed), not changed                                       | The mic now shows on Premium and not when signed out (dictation is an AGI Cloud feature, so likely intended; owner to confirm)                                                                                                                                                                                                                                                                                                                                |
| F41 `VSCODE-CODE-BLOCK-MEMBER-LINKS-01`                                       | Medium   | fixed, tested                                                            | Inside code blocks `items.push`, `list.reduce`, `console.log`, `u.id` rendered as underlined file links                                                                                                                                                                                                                                                                                                                                                       |
| F42 `VSCODE-CODE-BLOCK-TOP-BAND-01`                                           | Low      | open, proposal                                                           | Every code block keeps a 36 px empty band for its hover buttons                                                                                                                                                                                                                                                                                                                                                                                               |
| F43 `VSCODE-STALE-DRAFT-01`                                                   | n/a      | not reproduced                                                           | A sent prompt seemed to return as the draft; on a fresh profile two sends and a relaunch left the composer empty (`ui-shell-draft`, 12:32 to 12:39). The earlier draft came from a test run whose prompt was typed but never sent.                                                                                                                                                                                                                            |
| F44 VSCODE-SENT-BUBBLE-EMPTY-ROW-01                                           | Low      | fixed, runtime check pending                                             | The delivered prompt kept an invisible action row inside the bubble; the row now sits under it                                                                                                                                                                                                                                                                                                                                                                |
| F45 VSCODE-JARGON-IN-MENUS-AND-SETTINGS-01 (remaining)                        | Low      | partly fixed                                                             | Settings and walkthrough fixed; "Organization-managed" in Account & usage is acct-billing's `accountPresentation.ts`, not rechecked                                                                                                                                                                                                                                                                                                                           |
| F46 `VSCODE-NETWORK-ERROR-PROVIDER-01` (integrations-sec I2)                  | Low      | fixed, tested                                                            | A dropped managed connection said "This machine could not reach the provider"; now "Couldn't reach AGI Cloud…" or the provider's name                                                                                                                                                                                                                                                                                                                         |
| F47 `VSCODE-MODIFIED-ESCAPE-01`                                               | Low      | fixed, tested                                                            | Webview Escape handlers fired on Cmd/Ctrl+Esc, which now opens chat; they now ignore modified Escape                                                                                                                                                                                                                                                                                                                                                          |
| F48 Approval card at 300 px (lead's turn-03 and the overnight report)         | Medium   | not reproduced in this build                                             | Ask first, write command: card fully in view (top 234, bottom 574 of a 44 to 712 transcript), all four buttons enabled with visible borders (`ui-shell-premium/approval-dark-300-01-card.png`, `.json`); the "Or deny and tell AGI…" placeholder is cut at 300 px                                                                                                                                                                                             |
| F49 `VSCODE-LOCALE-CAPTURE-BLOCKED-01`                                        | Low      | blocked                                                                  | `--locale=ja` and `--locale=ar` leave VS Code (and so `vscode.env.language`) in English without the matching language pack extension; the panel rendered English (`ui-shell-premium/locale-ja-300.json`, `locale-ar-300.json`). Installing a pack is a download the lead must approve. The webview `lang` attribute now follows the active catalogue locale (was fixed "en"); right-to-left `dir` is not set yet and needs a visual pass with the Arabic pack |
| F50 VSCODE-TEXT-SIZE-FOLLOWS-EDITOR-01 (lead decision B)                      | Low      | fixed, tested; measured                                                  | Type follows the VS Code font size with a 14 px body and 13 px small-text floor (`--type-base-size`); measured at default size: composer 14 px, small text 13 px, headline 16 px (`ui-shell-restricted/a11y2-dark-ui-shell-restricted.json`); 125% zoom run below                                                                                                                                                                                             |
| F51 F14 context figure (lead decision)                                        | Low      | fixed, tested                                                            | From 75% the composer shows "82%" with a small ring (`role="meter"`); the full "used of window tokens" is its accessible name and tooltip                                                                                                                                                                                                                                                                                                                     |
| F52 F42 code-block band (lead decision)                                       | Low      | fixed, tested                                                            | Code blocks have a header row: language on the left, Copy, Explain and Apply on the right, always visible; no empty band                                                                                                                                                                                                                                                                                                                                      |
| F53 `VSCODE-TAB-LEAVES-WEBVIEW-01`                                            | n/a      | not a defect                                                             | Tab from the composer reaches +, /, mode, model and mic, then moves focus out to the workbench (VS Code's normal webview behaviour); Shift+Tab walks the card, the three ways, the transcript and the header. The earlier "(body)" readings came from my probe, which could not see focus outside the webview                                                                                                                                                 |
| F54 `VSCODE-SHEET-FILTERS-PARENT-01`, `VSCODE-SETTINGS-SCOPE-LABEL-01`        | Medium   | fixed                                                                    | axe: the sheet's Filters menuitem had no menu parent (critical); Settings put `aria-label` on a role-less div (serious)                                                                                                                                                                                                                                                                                                                                       |
| F55 axe round 2 (WCAG 2.2 A and AA)                                           | n/a      | clean                                                                    | Empty state with E43 panel and Getting started card (signed out) in dark, light and high contrast; transcript with code; model sheet; Settings panel; also at 125% zoom: no violations after F54 (`ui-shell-restricted/a11y2-*.json`, `ui-shell-premium/a11y2-*.json`)                                                                                                                                                                                        |
| F56 `VSCODE-HC-PRIMARY-BUTTON-01`                                             | Low      | fixed, seen (`ui-shell-restricted/visual3-hc-01-card.png`)               | In high contrast "Sign in to AGI" lost its fill and read as plain text; it now takes the host button border                                                                                                                                                                                                                                                                                                                                                   |
| F57 `VSCODE-SEGMENT-ACTION-ROWS-01`                                           | Low      | fixed, tested                                                            | A restored turn that narrated between tool steps gave every segment its own invisible action row, leaving large gaps; only the last segment of a turn now gets one                                                                                                                                                                                                                                                                                            |
| F58 Large diff through Review changes                                         | n/a      | seen working; proposal to agent-exec                                     | On the 08:31 CLI an edit turn shows "1 file changed · Review changes", which opens a unified `.diff` text tab, not VS Code's side-by-side diff (`ui-shell-premium/review-01-diff.png`)                                                                                                                                                                                                                                                                        |
| F59 `@agi` in VS Code Chat                                                    | n/a      | blocked                                                                  | The Chat view in the test profile is empty ("Drag a view here"): VS Code's chat needs GitHub Copilot setup, which needs a GitHub sign-in this harness must not do (`ui-shell-premium/agi-chat.json`)                                                                                                                                                                                                                                                          |
| F60 Zoom 125% (`window.zoomLevel` 1.22)                                       | n/a      | seen                                                                     | Layout holds at 300 px; card and composer readable; axe clean (`ui-shell-premium/a11y2-dark-zoom-*.png`)                                                                                                                                                                                                                                                                                                                                                      |
| F61 Light and high contrast pass (card, mode menu, filter ring)               | n/a      | seen                                                                     | Card and three ways, mode menu (check on the chosen row, one-line hints) and the Filter field ring (VS Code focus colour: blue in light, orange in high contrast) render correctly (`ui-shell-restricted/visual3-light-*.png`, `visual3-hc-*.png`)                                                                                                                                                                                                            |
| F21 VSCODE-EDITOR-TAB-NAME-01                                                 | Medium   | fixed by agent-exec, seen working (new tab)                              | Editor tab read "AGI Chat"; saved-tab restore not replayed                                                                                                                                                                                                                                                                                                                                                                                                    |

### F1 Model chip truncated at the default sidebar width

- UI steps: premium, sidebar 300 px (VS Code's default), pick the Haiku model in the model menu.
- Expected: the model name readable; mode and effort give up room first (as the code comment says).
- Actual: the model name shown in 51 to 74 px of the 92 px it needs; the mode chip kept "Auto".
- Root cause: WC:1500 `.controls-summary { flex-shrink: 0 }` while WC:1136 `.model-pill` shrinks,
  the reverse of the comment at WC:1125; WC:2698 only capped the mode chip at 70 px.
- Fix: the mode chip shows its glyph only at 420 px and below (its `aria-label` and `title` keep
  "Controls: <mode> mode, <effort> effort"); at 340 px and below chips drop their chevrons and the
  row tightens; the effort suffix hides at 480 px and below.
- Replay: name 92 of 92 px at 300, 480 and 700 px; "Edit and run" 65 of 65 px at 480 and 700 px.
  During a run the queue and stop buttons still cost the name about 18 px at 300 px.
- Before: `ui-shell-premium/p-dark-300-03-haiku-picked.png`, `lead/turn-03-approval.png`. After:
  `ui-shell-premium/fix4-dark-300-01.png`, `ui-shell-premium/fix4-dark-480-03-mode-menu.png`.
- Test: `webviewContent.webview.test.ts` "keeps the primary composer controls on-screen".

### F2 Activity rows cut the action name

- Steps: any tool turn at 300 px. Actual: "Run Comma... npm test · 686 ...", "Ru... export PATH=...".
  Expected: the action name whole, the detail truncated.
- Root cause: WC:1875 `.tool-call__label` and WC:1884 `.tool-call__summary` both shrink in
  proportion; the summary was capped at 260 px.
- Fix: label `flex: 0 0 auto; max-width: 70%`; summary `flex: 0 1 auto; min-width: 0`; chevron
  `flex-shrink: 0`.
- Replay: "Run Command npm test · 1.0 s" whole at 300 px
  (`ui-shell-premium/fix3-dark-300-06-tool-expanded.png`); before `lead/turn-03-approval.png`.

### F3 Command output does not wrap

- Steps: a turn that runs `npm test`; expand the command row at 300 px.
- Actual: output in a `white-space: pre` box with a horizontal scrollbar ("env: npm: No such file
  or"), inside a second bordered, scrolling body (two frames, two scroll boxes, about 150 px of text
  at 300 px); words broken mid-word ("te|st") by the parent's `word-break: break-all`; "COMMAND" and
  "OUTPUT" in tracked capitals.
- Root cause: WC:1985 `.tool-call__code { white-space: pre; overflow: auto }`; WC:1937
  `.tool-call__body` frame, `max-height` and `word-break: break-all`; WC:1965 `text-transform`.
- Fix: code blocks `pre-wrap`, `word-break: normal`, `overflow-wrap: anywhere`, vertical scroll
  only; the body drops its frame and scroll when it holds code blocks (`:has(.tool-call__code)`);
  sentence-case section labels.
- Replay: output box `scrollWidth == clientWidth`, wraps at spaces
  (`ui-shell-premium/fix3-light-420-06b-output.png`, `ui-shell-premium/fix3-hc-420-06b-output.png`).

### F4 Usage row on every chat

- Actual (premium, 0% used): "Usage: Current session -... · Resets in ..." with a × on every chat.
- Fix (the row's own proposal): `renderUsageMeter` hides the banner, the collapsed row and the
  buckets while usage is known, above zero and under the existing 80% warning (`showUpgrade`).
  Expired, exhausted, plan gate, unknown and near-limit states are unchanged; usage stays in
  Account & usage.
- Replay: no usage row at 0% (`ui-shell-premium/fix3-dark-300-01-signed-in-empty.png`); before
  `ui-shell-premium/p-dark-300-01-signed-in-empty.png`.
- Tests: `usageBuckets.webview.test.ts` (comfortable shows nothing; near a limit shows the line).

### F5 Prompt cache line under every reply

- Actual: "Prompt cache · 34,361 tokens reused · 25,740 tokens written" after each answer (WC:5025
  `appendPromptCacheUsage`, from bf2e20d33c).
- Fix (agreed with the lead): token and cache receipts sit behind the model label in the reply's
  action row as a `<details>` disclosure, reachable by keyboard and screen reader; the row stays
  visible while it is open.
- Replay: `ui-shell-premium/fix1-dark-300-08-render-bottom.png`; before
  `ui-shell-premium/p-dark-300-05-tool-done.png`.
- Tests: `contextUsage.webview.test.ts` (moved, plus a disclosure test).

### F6 Duplicate settings gears

- First fix removed the view title gear; after the owner's 56e853ee14 (which hides the header gear
  at 380 px and below on the basis that the view title has one) that left no settings entry at
  300 px. Final fix, agreed with the lead: VS Code's own view title gear and More > Settings stay;
  the webview header gear (`#settingsBtn`, markup and handler) is removed at every width; More no
  longer lists Sessions, which has its header button (`TOOLBAR_SURFACE_IDS`).
- Tests: `viewContainerContribution.test.ts`, `webviewContent.webview.test.ts`,
  `sidebarShell.webview.test.ts`, `firstRunJourney.webview.test.ts`.
- Before: `ui-shell/u1-dark-300-03-empty.png`, `lead/turn-03-approval.png` (two gears). After:
  `ui-shell-premium/replay1-dark-300-01-empty.png` (one gear, header Sessions, New chat, More).

### F7 to F14 (polish)

- F7: `.slash-menu-filter:focus` uses `--vscode-focusBorder`. Before
  `ui-shell/u1-dark-300-06-slash-menu.png`.
- F8: scroll shadows from `--vscode-scrollbar-shadow` on the More, mode and slash menus (not on the
  owner's model sheet or + menu).
- F9: the lead changed `DEVELOPER_AGENT_MODE_LABELS` (Ask first, Edit and run, Plan, Bypass
  permissions); VS Code adds the edit-only "Edit automatically". Tests assert no mode reads "Auto"
  and the five labels are distinct.
- F10: `.model-pill-effort { white-space: pre }` keeps the space in " · medium".
- F11: one-line hints in the mode menu, the full rule in `title` and `aria-description`; the chosen
  row has a check, focus has the fill and the ring.
- F12: composer focus ring `--vscode-focusBorder` 1 px. Before `ui-shell/u1-dark-300-03-empty.png`.
- F13: `[data-math="display"] { overflow-y: hidden }`. Before
  `ui-shell-premium/p-dark-300-07-render.png`.
- F14: reverted. Claude Code's VS Code panel keeps a context indicator in the prompt box at all
  times (`docs/research/leader-clients-2026-09-14.md`, Status indicators), so hiding it below 75% had
  no leader basis. Proposal to the lead: a compact indicator (percent or ring, figures in the
  tooltip) instead of "8.9k / 1.0M" text, which costs the model name about 30 px at 420 px.

### F16 Four-step intro replaced (E43, closed)

- Before: four modal screens, "Setup · 1 of 4" to "4 of 4", with focus trapped and the panel inert;
  step 2 named a palette command (`ui-shell/u1-dark-300-02-intro-1.png` to `-4.png`; restricted
  `ui-shell/u1-dark-300-01-restricted.png`; the lead's `lead-smoke/02-open-chat.png`). No 500 px
  before capture exists; the old build is gone from the tree.
- Fix (WC empty state and onboarding script): signed out with no active own-key or local session
  (the CLI's session boundary; a saved key or a running local model before any chat does not yet
  count, which needs host facts), the
  empty state offers Sign in to AGI (primary, builds on 56e853ee14's prompt), Use your own key
  (Provider API Keys, `providerKeys` surface in `surfaceMenu.ts`) and Use a local model (opens the
  model sheet at On this device). The two secondary ways hide while the runtime is blocked, so
  Install AGI CLI or Manage trust in the runtime notice comes first. The intro is one non-modal,
  dismissible "Getting started" card in the empty state: workspace (ticked when the runtime is
  ready, with Open folder, Manage trust, Install AGI CLI or Open runtime setup as its action),
  account (ticked when signed in or on a local or own-key route), approval mode (opens the mode
  menu) and diff review, plus Permission docs, Privacy & data controls and Get help. Escape or ×
  dismisses and saves (`completeOnboarding`); Show Getting Started reopens it and focuses it. The
  composer is never disabled by it. The small Sign in link under the composer stays: the owner's
  56e853ee14 uses it for the "Not set up" state.
- Replay, fresh profiles, dark: `ui-shell-e43-300/e43b-dark-300-*.png` and
  `ui-shell-e43-500/e43b-dark-500-*.png` (signed out: three ways, card with workspace ticked;
  Use a local model opened the sheet; Use your own key opened "AGI Code, Provider API keys"; Mode
  opened the mode menu; signed in: ways gone, account ticked; dismiss moved focus to the composer;
  Show Getting Started reopened it with focus on its title). The 500 px run's sign-in had not
  finished within 6 s, so its signed-in frame still shows the signed-out state; the 300 px run shows
  the signed-in state. Restricted mode was replayed separately on a brand-new folder in a
  fresh profile (`ui-shell-restricted/restricted-dark-300-01.png` to `-03-trusted.png`): only Sign
  in shows, the card offers Manage trust, which opened VS Code's trust editor; after Trust all three
  ways show and the workspace item is ticked.
- Tests: `onboarding.webview.test.ts` (rewritten: card not modal, no command names, ticks, mode
  action, dismissal and replay, three ways, CLI-missing order), `popoverKeyboard.webview.test.ts`,
  `recentConversations.webview.test.ts`; walkthrough copy de-jargoned (`onboarding.test.ts`).

### F17 Model rows dense

Before `ui-shell-premium/fix3-dark-300-error.png`: rows ran to three lines and every provider group
repeated the trust sentence. Closed by the owner's sheet (one heading per boundary) and
integrations-sec's row text (plan named only on a locked row). After
`ui-shell-premium/replay1-dark-300-02-sheet.png`: "the Haiku model · Low Latency · Fastest".

### F22 to F28

- F22: `accountInitials` takes the first letter or digit of the first and last words
  (`/[\p{L}\p{N}]/u`, `toLocaleUpperCase`, "·" fallback). Tests: "Test (Ultra)" TU, "Ana-María
  López" AL, "élodie" É, "李 小龙" 李小, "(•) ?" ·. Seen: "TP" (`replay1-dark-300-01-empty.png`).
- F23: `startSuggestions.ts` `projectSkillSuggestions` offers only skills the repository supplies
  (scope `project`, enabled, consented). Before: lead capture `lead/picker-02-sheet.png`. After:
  empty state shows only Recent chats (`replay1-dark-300-01-empty.png`). Basis: a developer opening a
  repository is served by repository skills and recent work; no dated leader capture was used.
- F24: the sheet opens at its top with focus in search; the checked row keeps its check and is the
  tabbable row; ArrowDown from search enters the list. Seen: scrollTop 0, title, Filters and search
  in view, focus "Search models", ArrowDown lands on Auto (`replay1-dark-300.json`). Test in
  `modelSheet.webview.test.ts`.
- F25: a `modelPickerData` with `refresh: true` is ignored while the sheet is closed and re-renders an
  open sheet in place, keeping query, filters, open provider, scroll and the focused row. Tests in
  `modelSheet.webview.test.ts`. Host side by agent-exec (VSCODE-PICKER-WAITS-FOR-RUNTIME-01).
- F26: `SettingsPanel.ts` sends `modelLabel` (`modelDisplayLabel`); the readonly field shows it.
  Test in `settingsCopySaves.webview.test.ts`.
- F27: tab and heading from `PRODUCT_NAMES.code` ("AGI Code Settings").
- F28: `model` lost a wrong "(cmd+shift+m)" (that key is VS Code's Problems panel); `agent.mode` gets
  `enumItemLabels` from `DEVELOPER_AGENT_MODE_LABELS` and "Edit and run" wording;
  `agent.requireShellApproval`, `cliPath`, `composer.followUpBehavior`,
  `editorContext.saveOpenFileBeforeSend` and `chat.lockEditorGroups` rewritten in user words.

### F30 to F35

- F30: `#userInput` keeps `aria-autocomplete="list"`, `aria-controls` and `aria-activedescendant`
  for the mention list and no longer sets `aria-expanded`. axe (WCAG 2.2 AA plus best practice) in
  the real webview: critical findings gone (`ui-shell-premium/u5-dark-420.json`, run 11:06).
- F31: `#modelPopover` is `role="dialog"` (label Models) holding the search field, Close, a
  `role="group"` Filters card and a `role="menu"` list. The owner's look is unchanged.
- F32: header `role="banner"`, transcript `role="main"` labelled by a visually hidden level-one
  "Conversation" heading, composer area `role="region"` "Message".
- F33: the chevron's name and tooltip say "Show 1 more Anthropic model" or "Hide …". Asked by
  integrations-sec after workspace-context did not find the Sonnet model; by design, it sits behind
  Anthropic's chevron.
- F34: while `signInPending` is non-null the panel shows "Waiting for approval · code ABCD-1234"
  with Copy code (`copySignInCode` surface), Open sign-in page (http or https only) and Cancel
  (`cancelSignIn`) in place of the three ways. A test caught a regex that a template literal had
  silently turned into `/^https?:/`, a truthy object; the check is now a plain prefix test.
- F35: the card and the three ways are looked up when used, repainted on mount from kept state,
  and handled by one delegated listener; a test drives New chat and checks state and controls.
- E43 refinement from the lead: the composer's Sign in link is held back while the signed-out
  empty state is on screen and returns once a chat is open (tests in `sidebarShell` and
  `firstRunJourney`).

### F36 to F39

- F36: `render.ts` `bindAnswerSurfaces` settles the button ("Copied" or "Copy failed" from L10N,
  1.5 s); the host copy rejects when the clipboard API is missing. Test in
  `answerSurfaces.webview.test.ts`.
- F37: `img-src ${cspSource} blob:` (images only; no network scheme), and each thumbnail's object URL
  is revoked once drawn. Test in `webviewContent.webview.test.ts` keeps the no-beacon assertions.
- F38: a failed chip says "2 more not attached: up to 8 at a time". Test in
  `attachmentGeneration.webview.test.ts`.
- F39: `webview.applyOpening` and `webview.applyReviewOpened` (added to all 12 locales by the lead)
  wired through `webviewStrings.ts`; `codeBlockActions.webview.test.ts` reads them.

### U4 rendering (runtime, Haiku, 300 px dark)

- Earlier pass (`ui-shell-premium/p-dark-300-07-render.png`, `fix1-…`, `fix3-…`): heading, table
  (wraps, scrolls sideways only when wider than the panel), JavaScript block, inline and display
  math (MathML), a long path (wraps, links), numbered list and blockquote all render; the reply ends
  with the hover action row.
- Long code (`ui-shell-premium/u4-dark-300-01.png` to `-03-bottom.png`, `u4-dark-300.json`): a
  40-line block with a 220-character line keeps `white-space: pre` and scrolls sideways inside the
  block (1,635 px of content in 252 px), as code blocks usually do; three-level nested list and
  a markdown link render. Defect F41 found here: `render.ts` linkified member access inside code
  blocks; now a fenced block links only references with a line number (stack frames keep their
  links), with a test in `pathLinkRendering.webview.test.ts`.
- F42 (proposal, not changed): the 36 px top band reserved for Copy, Explain and Apply reads as an
  empty row when not hovered. Options: show the language label in that band as a header row, or
  overlay the buttons on hover without reserving space (no dated leader capture used).
- Command output wrapping, error presentation of a failed command (red "Exit status" line and
  error icon on the activity row) were covered in F2 and F3.

## i18n keys needed

Status: the lead added all keys to the 12 catalogues (drafts by a localization agent, unreviewed);
wired 2026-12-13 in `webviewStrings.ts` (script strings, plural entries for overflow and show or hide
more models) and through `t()` at page build (markup and mode hints). No hard-coded English remains
for these strings; the webview tests still assert the English text, which is the `en` catalogue.

New user-facing strings in `src/features/sidebar-webview/webviewContent.ts` and
`src/webview/render.ts`, still hard-coded English. Proposed keys follow the `webview.*` pattern;
`{x}` marks a placeholder; (plural) marks a count that needs plural forms.

| Key                                           | English                                                           |
| --------------------------------------------- | ----------------------------------------------------------------- |
| webview.signedOut.ownKey                      | Use your own key                                                  |
| webview.signedOut.localModel                  | Use a local model                                                 |
| webview.gettingStarted.title                  | Getting started                                                   |
| webview.gettingStarted.dismiss                | Dismiss getting started                                           |
| webview.gettingStarted.dismissShort           | Dismiss                                                           |
| webview.gettingStarted.done                   | Done                                                              |
| webview.gettingStarted.notDone                | Not done                                                          |
| webview.gettingStarted.workspace.untrusted    | Trust this workspace so AGI can read files and run tools          |
| webview.gettingStarted.workspace.ready        | Workspace trusted and the AGI CLI is running                      |
| webview.gettingStarted.workspace.probing      | Checking the developer runtime…                                   |
| webview.gettingStarted.workspace.noFolder     | Open a folder so AGI can read your project                        |
| webview.gettingStarted.workspace.cliMissing   | Install the AGI CLI, which runs chats on this machine             |
| webview.gettingStarted.workspace.runtimeDown  | Start the local AGI runtime for this workspace                    |
| webview.gettingStarted.workspace.openFolder   | Open folder                                                       |
| webview.gettingStarted.workspace.manageTrust  | Manage trust                                                      |
| webview.gettingStarted.workspace.installCli   | Install AGI CLI                                                   |
| webview.gettingStarted.workspace.runtimeSetup | Open runtime setup                                                |
| webview.gettingStarted.account                | Sign in, or use your own key or a local model                     |
| webview.gettingStarted.mode                   | Choose how actions are approved                                   |
| webview.gettingStarted.modeAction             | Mode                                                              |
| webview.gettingStarted.diff                   | Proposed edits open in VS Code's diff view before you accept them |
| webview.gettingStarted.permissionDocs         | Permission docs                                                   |
| webview.gettingStarted.privacy                | Privacy & data controls                                           |
| webview.gettingStarted.help                   | Get help                                                          |
| webview.signInPending.code                    | Waiting for approval · code {code}                                |
| webview.signInPending.noCode                  | Waiting for approval in your browser                              |
| webview.signInPending.copyCode                | Copy code                                                         |
| webview.signInPending.openPage                | Open sign-in page                                                 |
| webview.signInPending.cancel                  | Cancel                                                            |
| webview.attachments.overflow                  | {n} more not attached: up to {max} at a time (plural on {n})      |
| webview.mode.hint.plan                        | Plans first; no edits until you approve                           |
| webview.mode.hint.ask                         | Asks before edits and commands                                    |
| webview.mode.hint.auto                        | Edits and runs safe commands; asks for the rest                   |
| webview.mode.hint.bypass                      | Never asks; for sandboxed workspaces only                         |
| webview.modelSheet.showMore                   | Show {n} more {provider} model (plural on {n})                    |
| webview.modelSheet.hideMore                   | Hide {n} more {provider} model (plural on {n})                    |
| webview.modelSheet.listLabel                  | Models                                                            |
| webview.modelSheet.filtersLabel               | Filters                                                           |
| webview.landmark.composer                     | Message                                                           |
| webview.answerSurface.copied / copyFailed     | reuse existing webview.copied and webview.copyFailed              |

The edit-only mode's hint ("Edits on its own; asks before every command") is owned by
agent-exec's `src/features/permissions/editAutomatically.ts`.

## Command palette inventory

Run 2026-12-13 in VS Code 1.150, premium, with the sidebar chat open
(`~/agi-qa/evidence/vscode-team/ui-shell-premium/u2-palette-0.json`; commands 70 to 148 in
`ui-shell-palette/u2-palette-70.json`, signed out). Each command was run by its exact palette title
and its visible effect recorded. Not run (irreversible, sends, spends model time, or needs a target):
sign in and out, archive and delete chats, clear API key, git commit, create pull request, send
feedback, continue in the cloud, remote control, compact, code and security review, install CLI,
new worktree session, retry, the editor helpers (explain, fix, refactor, tests, docs, ask, explain
error, explain terminal, suggest command), accept or reject all diffs, restore discarded changes,
remember selection, send selection, revise plan.

149 commands were contributed and 123 showed in the palette. Five are now hidden
(`menus.commandPalette` `when: false`), and agent-exec's "Review Changes…" was added, so 150 are
contributed and 119 show.

| Command                                                                                                                                                                                                                                                            | Effect seen                                                           | Decision                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- | ----------------------------------------------- |
| Open Chat                                                                                                                                                                                                                                                          | focuses the AGI view                                                  | kept                                            |
| Open Chat in Editor                                                                                                                                                                                                                                                | editor tab (now "AGI Code")                                           | kept                                            |
| Open Settings                                                                                                                                                                                                                                                      | AGI Code Settings tab                                                 | kept                                            |
| Toggle Focus View                                                                                                                                                                                                                                                  | toggles activity collapse in the chat                                 | kept                                            |
| Open Agent Configuration                                                                                                                                                                                                                                           | opens config.toml (ignores AGIWORKFORCE_HOME, F29)                    | kept; owner integrations-sec                    |
| Restart Local Runtime, Check the CLI                                                                                                                                                                                                                               | toasts with the result                                                | kept                                            |
| Choose Agent Mode                                                                                                                                                                                                                                                  | five-item mode picker                                                 | kept (keybinding)                               |
| Set Agent Mode                                                                                                                                                                                                                                                     | same picker as Choose Agent Mode                                      | hidden: alias                                   |
| Upgrade Your Plan, Invite Friends                                                                                                                                                                                                                                  | open the web pages                                                    | kept                                            |
| Set API Key, Provider API Keys, Select Model                                                                                                                                                                                                                       | quick picks                                                           | kept                                            |
| Open Conversation, Fork Conversation, Show Sessions History                                                                                                                                                                                                        | session pickers                                                       | kept                                            |
| Refresh Conversations                                                                                                                                                                                                                                              | no visible effect (no tree view any more)                             | hidden                                          |
| Checkpoints, Export Conversation                                                                                                                                                                                                                                   | toast "open a developer session" with a chat open                     | kept; sent to agent-exec (gate or fix, wording) |
| Session Status, Permissions, Choose Tools for This Session                                                                                                                                                                                                         | quick picks                                                           | kept                                            |
| Add Terminal Output to Chat                                                                                                                                                                                                                                        | clear toast when nothing is captured                                  | kept                                            |
| Archived Sessions, Copy Remote Control Pairing Link                                                                                                                                                                                                                | clear toasts                                                          | kept                                            |
| Git Status, Git Diff                                                                                                                                                                                                                                               | write to the AGI output channel (detector did not see the panel)      | kept                                            |
| Run Tests                                                                                                                                                                                                                                                          | opens the AGI Tests terminal                                          | kept                                            |
| Reset Token Counter                                                                                                                                                                                                                                                | toast "Token counter reset."                                          | hidden: internal                                |
| Show Token Breakdown                                                                                                                                                                                                                                               | toast when nothing measured                                           | kept (status bar item uses it)                  |
| Run Terminal Command                                                                                                                                                                                                                                               | input box                                                             | kept                                            |
| New Conversation                                                                                                                                                                                                                                                   | starts a new chat (empty already in this run)                         | kept                                            |
| Model Dashboard                                                                                                                                                                                                                                                    | "Model Performance Dashboard" tab                                     | kept                                            |
| Accept or Reject Diff and variants                                                                                                                                                                                                                                 | hidden until a diff exists (`agi-workforce.hasDiff`)                  | hidden when unusable                            |
| Add File to Context, Remove from Context                                                                                                                                                                                                                           | clear toasts with no file                                             | kept                                            |
| Clear Context                                                                                                                                                                                                                                                      | no feedback                                                           | kept; sent to agent-exec                        |
| Refresh Context                                                                                                                                                                                                                                                    | no visible effect                                                     | hidden: internal                                |
| Show Tier Status                                                                                                                                                                                                                                                   | alias of Account & Usage                                              | hidden                                          |
| Show Subsystem Health                                                                                                                                                                                                                                              | toast "all subsystems healthy"                                        | kept (support)                                  |
| Export Diagnostics                                                                                                                                                                                                                                                 | signed out: clear "sign in first" toast                               | kept                                            |
| Set Reasoning Effort, Memory, Add Memory Fact                                                                                                                                                                                                                      | quick picks                                                           | kept                                            |
| Refresh Memory                                                                                                                                                                                                                                                     | no visible effect                                                     | kept; noted to its owner                        |
| Edit Memory Fact                                                                                                                                                                                                                                                   | clear toast when none saved                                           | kept                                            |
| Cycle Agent Mode                                                                                                                                                                                                                                                   | status-bar change only                                                | kept (agent-exec routed it through consent)     |
| Account & Usage                                                                                                                                                                                                                                                    | quick pick titled "(unknown)" signed out                              | kept; wording sent to acct-billing              |
| Compare Plans, Show Cloud Tasks, Help, Approval History, Schedules, Projects, Artifacts, Connectors, Work, Context, Skills, Session Worktrees, Remember for this repository, Plugins, MCP servers, Hooks, Instructions, Run CLI Command, Mention File from Project | quick picks                                                           | kept                                            |
| Open Cloud Tasks, Schedules, Projects, Artifacts on Web; Manage Connectors                                                                                                                                                                                         | open the matching web page                                            | kept                                            |
| Show Getting Started                                                                                                                                                                                                                                               | did nothing with a chat on screen (the card lives in the empty state) | fixed: opens a new chat with the card, focused  |
| Show Session Activity, Continue CLI Session Here, Continue This Session in the Terminal, Stop Using a Project                                                                                                                                                      | clear toasts when nothing applies                                     | kept                                            |
| New Project                                                                                                                                                                                                                                                        | signed out: started a device sign-in at once                          | kept; sent to integrations-sec (ask first)      |
| Personalization, Browse AGI Cloud Marketplace                                                                                                                                                                                                                      | clear "sign in" toasts                                                | kept                                            |
| Review Changes… (new, agent-exec)                                                                                                                                                                                                                                  | uncommitted, staged or branch picker                                  | added                                           |

## Keybindings

Checked against VS Code 1.150's own default keybindings JSON (read from "Preferences: Open Default
Keyboard Shortcuts (JSON)" in the test profile, 1,332 entries;
`~/agi-qa/evidence/vscode-team/ui-shell-keys/u2-keys.json`). Our own entries appear in that list
and were filtered out.

| Our binding                                                    | Clashes with (VS Code default, its condition)                                                                              | Decision                                                                                                                          |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Choose Agent Mode, Cmd+Shift+Alt+G, always                     | Announce cursor position (accessibility mode, editor focus)                                                                | Fixed: `!accessibilityModeEnabled \|\| !editorTextFocus`                                                                          |
| Open Chat, Cmd+Shift+A                                         | Focus confirmation and accept notification (accessibility mode); browser editor quick open; Open Agents Window (once used) | Fixed: gives way in all three (lead decision B for the Agents window)                                                             |
| Open Chat, Cmd+Esc / Ctrl+Esc (new, lead decision)             | Quick Input hide; collapse comments (comment widget open); Ctrl+Esc cancels a running VS Code Chat request                 | Added with `!inQuickInput && !commentWidgetVisible && !chatSessionHasActiveRequest`; Windows may take Ctrl+Esc for the Start menu |
| Reject Diff, Escape (cursor on a proposed change)              | Cancel selection; close reference and test peeks                                                                           | Fixed: also needs no selection, no reference search editor, no test peek                                                          |
| Accept Diff, Cmd+Shift+Enter (cursor on a proposed change)     | Insert line above                                                                                                          | Kept: scoped to a proposed change, as inline-edit accept keys are                                                                 |
| Reject Current Diff, Cmd+Shift+R (cursor on a proposed change) | Search editor rerun, browser hard reload, issue reporter                                                                   | Kept: those need other editors focused                                                                                            |
| New Conversation, Cmd+N (chat focused)                         | New untitled file; VS Code Chat new chat                                                                                   | Kept: only while our chat has focus                                                                                               |
| Ask About Code, Cmd+Shift+Alt+A (editor focus)                 | Open Agents Window in accessibility mode                                                                                   | Kept; rare overlap, noted                                                                                                         |

Test: `src/__tests__/keybindingConflicts.test.ts`.

## Settings inventory

36 contributed settings (`contributes.configuration`), read 2026-12-13. Restricted in untrusted
workspaces: apiEndpoint, model, archiveInactiveSessionsDays, cliPath, chat.focusView,
context.warningPercent, editorContext.saveOpenFileBeforeSend, telemetryEnabled, memory.enabled,
autoApplyFixes, inlineCompletions.enabled and debounceMs, agent.requireShellApproval,
activateOnStartup, chatLocation, chat.lockEditorGroups, useTerminal, terminal.usePythonEnvironment.

| Setting                                                                                                                                                                                                                                                                                                                                                                                               | Default            | Scope       | Finding and decision                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| model                                                                                                                                                                                                                                                                                                                                                                                                 | auto               | window      | Description named a wrong shortcut (Cmd+Shift+M is VS Code's Problems panel); rewritten. AGI Code Settings shows the name, not the id (F26).                                                                                                                                                                                                                 |
| agent.mode                                                                                                                                                                                                                                                                                                                                                                                            | auto               | application | Labels from the contract via `enumItemLabels` (Ask first, Edit and run, Plan, Bypass permissions); description rewritten for E44.                                                                                                                                                                                                                            |
| agent.requireShellApproval                                                                                                                                                                                                                                                                                                                                                                            | false              | application | "in Auto" became "in Edit and run".                                                                                                                                                                                                                                                                                                                          |
| agent.effort                                                                                                                                                                                                                                                                                                                                                                                          | medium             | application | Values stay lower case: the contract names levels by their API value on every surface (`DEVELOPER_REASONING_EFFORT_LABELS`). Kept.                                                                                                                                                                                                                           |
| agent.planMode                                                                                                                                                                                                                                                                                                                                                                                        | false              | window      | Deprecated with a message pointing to agent.mode. Kept.                                                                                                                                                                                                                                                                                                      |
| cliPath                                                                                                                                                                                                                                                                                                                                                                                               | agi                | machine     | "owns workspace-scoped local developer sessions" rewritten.                                                                                                                                                                                                                                                                                                  |
| composer.followUpBehavior                                                                                                                                                                                                                                                                                                                                                                             | queue              | window      | "active developer turn" rewritten.                                                                                                                                                                                                                                                                                                                           |
| editorContext.saveOpenFileBeforeSend                                                                                                                                                                                                                                                                                                                                                                  | false              | application | "local developer runtime" rewritten.                                                                                                                                                                                                                                                                                                                         |
| chat.lockEditorGroups                                                                                                                                                                                                                                                                                                                                                                                 | false              | application | "AGI Chat tabs" became "AGI Code chat tabs".                                                                                                                                                                                                                                                                                                                 |
| AGI Code Settings panel (runtime 11:31, `ui-shell-premium/u3-dark.json`, `u3-dark-01-panel.png`)                                                                                                                                                                                                                                                                                                      |                    |             | Tab "AGI Code Settings"; model field reads the model name; Agent mode select shows the E44 labels. Labels rewritten after the run: "Agent mode" to "Approval mode", "Active-turn send" to "Sending while a response runs", and the extended-thinking and session-behaviour text drop "Managed Cloud / BYOK session boundary" and "workspace-scoped session". |
| Others (apiEndpoint, archiveInactiveSessionsDays, composer.enterBehavior, composer.escapeStops, chat.focusView, contextLines, context.warningPercent, editorContext._, respectGitIgnore, telemetryEnabled, memory.enabled, optOut._, hoverEnabled, codeLensEnabled, autoApplyFixes, inlineCompletions.*, agent.thinking, activateOnStartup, chatLocation, useTerminal, terminal.usePythonEnvironment) | as in package.json | as declared | Read; descriptions are user words and match behaviour as far as read. Runtime persistence and user versus workspace effect not yet driven (U3 runtime pass pending).                                                                                                                                                                                         |

## Evidence lines

For the lead's `pnpm evidence:record` (surface `vscode`, date 2026-12-13; paths are under
`~/agi-qa/evidence/vscode-team/`). Automated lines: the full webview suite (37 files, 413 tests)
passed after every change listed here; typecheck and lint pass.

| Id                                                                                             | Method                                    | Outcome                                  | Evidence                                                                                                          |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| VSCODE-MODEL-CHIP-TRUNCATED-01                                                                 | runtime                                   | pass                                     | `ui-shell-premium/fix4-dark-300.json` (name 92 of 92 px at 300, 480, 700)                                         |
| VSCODE-ACTIVITY-ROW-TRUNCATION-01                                                              | runtime                                   | pass                                     | `ui-shell-premium/fix3-dark-300-06-tool-expanded.png`                                                             |
| VSCODE-COMMAND-OUTPUT-NO-WRAP-01                                                               | runtime                                   | pass                                     | `ui-shell-premium/fix3-light-420.json` (`outputBox` scrollWidth equals clientWidth), `fix3-hc-420-06b-output.png` |
| VSCODE-USAGE-PANEL-OPEN-ON-EVERY-CHAT-01                                                       | runtime + automated                       | pass                                     | `ui-shell-premium/fix3-dark-300-01-signed-in-empty.png`; `usageBuckets.webview.test.ts`                           |
| VSCODE-PROMPT-CACHE-LINE-01                                                                    | runtime + automated                       | pass                                     | `ui-shell-premium/fix1-dark-300-08-render-bottom.png`; `contextUsage.webview.test.ts`                             |
| VSCODE-DUPLICATE-SETTINGS-GEARS-01                                                             | runtime + automated                       | pass                                     | `ui-shell-premium/replay1-dark-300.json` (header Sessions, New chat, More; view title gear)                       |
| WEB-COMPOSER-AUTO-COLLISION-01 (VS Code)                                                       | runtime + automated                       | pass                                     | `ui-shell-premium/fix4-dark-480.json` (chip "Edit and run", pill "Auto"); `composerControls.webview.test.ts`      |
| VSCODE-MODEL-CHIP-LOST-SPACE-01                                                                | runtime                                   | pass                                     | `ui-shell-premium/fix4-dark-480-03-mode-menu.png` ("<model> · medium")                                            |
| VSCODE-MODEL-ROWS-DENSE-01                                                                     | runtime                                   | pass                                     | `ui-shell-premium/replay1-dark-300-02-sheet.png`                                                                  |
| VSCODE-ACCOUNT-INITIALS-PUNCTUATION-01                                                         | runtime + automated                       | pass                                     | `replay1-dark-300.json` (avatar "TP"); `firstRunJourney.webview.test.ts`                                          |
| VSCODE-EMPTY-STATE-MARKETING-SKILLS-01                                                         | runtime + automated                       | pass                                     | `replay1-dark-300.json` (empty state: Recent chats only); `startSuggestions.test.ts`                              |
| VSCODE-MODEL-SHEET-OPENS-MID-LIST-01                                                           | runtime + automated                       | pass                                     | `replay1-dark-300.json` (`sheet`); `modelSheet.webview.test.ts`                                                   |
| VSCODE-EDITOR-TAB-NAME-01                                                                      | runtime                                   | partial                                  | `replay1-dark-300.json` (new tab "AGI Code"); saved "AGI Chat N" restore not replayed                             |
| VSCODE-PALETTE-MODE-LABEL-01                                                                   | runtime                                   | partial                                  | `replay1-dark-300.json` (picker five items); "Mode: Edit automatically" label not replayed                        |
| VSCODE-SETTINGS-RAW-MODEL-ID-01                                                                | automated                                 | pass                                     | `settingsCopySaves.webview.test.ts`                                                                               |
| Merged UI, light and high contrast (header, empty state, model sheet, editor tab, mode picker) | runtime                                   | pass                                     | `ui-shell-premium/replay1-light-300.json`, `replay1-hc-300.json` and their PNGs                                   |
| VSCODE-SIGNIN-SIDEBAR-NO-PROGRESS-01 (panel)                                                   | runtime (acct-billing, 12:05) + automated | pass                                     | acct-billing's replay; `onboarding.webview.test.ts`                                                               |
| Restricted mode first run (E43)                                                                | runtime                                   | pass                                     | `ui-shell-restricted/restricted-dark-300.json`                                                                    |
| VSCODE-CODE-BLOCK-MEMBER-LINKS-01                                                              | runtime (found) + automated (fixed)       | pass after fix, runtime re-check pending | `ui-shell-premium/u4-dark-300-02-code-hover.png`; `pathLinkRendering.webview.test.ts`                             |
| VSCODE-FOUR-STEP-INTRO-01                                                                      | runtime + automated                       | pass                                     | `ui-shell-e43-300/e43b-dark-300.json`, `ui-shell-e43-500/e43b-dark-500.json`; `onboarding.webview.test.ts`        |
| VSCODE-PALETTE-123-COMMANDS-01                                                                 | static                                    | partial                                  | 118 palette commands after five hidden; batch 2 run in `ui-shell-palette/u2-palette-70.json`                      |
