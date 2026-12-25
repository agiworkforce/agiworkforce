---
id: "PLAN-chrome-011"
type: "test-plan"
title: "Chrome · 11. Accessibility and localization components"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "11"
---
# Chrome · 11. Accessibility and localization components

18 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S11.01 Accessible control labels.

- **Expected:** Every interactive control exposes an accessible name (visible text, aria-label or platform equivalent) that says what it does.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** no screen of its own. Names are set in code for many controls (aria-label in apps/extension/src/side_panel.ts); the code audit did not check every control.
- **Needs:** a Mac with VoiceOver

## S11.02 Semantic heading hierarchy.

- **Expected:** Each screen has a top heading and sections use nested headings, so screen-reader users can jump by heading.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/schedulesSection.ts:437; apps/extension/src/side_panel.ts:10919 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. The Chat panel's top heading is a visually hidden h1 (apps/extension/src/side_panel.ts). The Schedules heading on the options page is an h2 at the same level as the Shortcuts section heading (apps/extension/src/features/options/shortcuts-section.ts), so it is not nested under it.
- **Needs:** a Mac with VoiceOver

## S11.03 Keyboard navigation.

- **Expected:** Everything can be reached and operated from the keyboard, including menus with arrow keys and Escape.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:8651 (quoted code not found in the file now); apps/extension/__tests__/side-panel-a11y.test.ts:51; apps/extension/src/side_panel.ts:13496
- **Where to find it:** Side panel: Tab key from the top of the panel, then the More menu and Recent chats (labels found in the code)

## S11.04 Visible focus indicators.

- **Expected:** The focused control always shows a clearly visible focus indicator when navigating by keyboard.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:2061; apps/extension/src/side_panel.ts:5518
- **Where to find it:** Side panel: Tab key from the top of the panel, starting near the message box (labels found in the code)

## S11.05 Focus management across dialogs.

- **Expected:** Opening a dialog moves focus into it, Tab stays inside it, and Escape closes it.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:5814 (quoted code not found in the file now); apps/extension/__tests__/side-panel-a11y.test.ts:95 (quoted code not found in the file now); apps/extension/src/side_panel.ts:5529 (quoted code not found in the file now)
- **Where to find it:** Side panel > Recent chats (clock icon at top right) (labels found in the code)

## S11.06 Focus restoration after panel closure.

- **Expected:** Closing a dialog, menu or panel returns focus to the control that opened it.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:5767 (quoted code not found in the file now); apps/extension/__tests__/side-panel-a11y.test.ts:101 (quoted code not found in the file now); apps/extension/src/side_panel.ts:9046 (quoted code not found in the file now)
- **Where to find it:** Side panel > Recent chats (clock icon at top right) (labels found in the code)

## S11.07 Screen-reader announcements for completed events.

- **Expected:** When something finishes (a reply, a tool step, a save, a connection), a screen reader hears a short announcement without moving focus.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:13654; apps/extension/src/features/side-panel/bubbles.ts:355; apps/extension/src/side_panel.ts:5934
- **Where to find it:** Chat: type in the message box and press Return (labels found in the code)
- **Needs:** an account that can get a reply

## S11.08 Non-spammy streaming announcements.

- **Expected:** A streaming reply is announced calmly (in word-bounded chunks or once when done), never token by token and never twice.
- **Code:** unverified. Evidence present: apps/extension/src/side_panel.ts:13654
- **Needs:** live-web
- **Where to find it:** Chat: type in the message box and press Return (labels found in the code)
- **Needs:** an account that can get a reply

## S11.09 Accessible tool and approval status.

- **Expected:** Tool steps and approval requests expose their state (running, done, failed, waiting for approval) to assistive tech, with labelled approve and deny controls.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/bubbles.ts:493 (quoted code not found in the file now); apps/extension/src/features/side-panel/bubbles.ts:982; apps/extension/src/features/side-panel/bubbles.ts:1006
- **Where to find it:** Chat: an approval card inside a reply when a tool needs approval (labels found in the code)
- **Needs:** a task that needs tool approval

## S11.10 Touch equivalents for hover interactions.

- **Expected:** Anything revealed on hover is also reachable by touch (always visible on touch screens or shown on tap).
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:2451; apps/extension/src/side_panel.ts:2453; apps/extension/src/side_panel.ts:5518
- **Where to find it:** Chat: any reply; the Copy response button (labels found in the code)
- **Needs:** a Mac with a touch screen to test touch; the keyboard check works on any Mac

## S11.12 Text resizing.

- **Expected:** Text scales with the user's text-size setting (browser, OS or app) up to at least 200% without being cut off.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** no screen of its own. The code audit found no location; no in-app text-size control was found in the app code and the rule was not checked in code.

## S11.13 Browser-zoom reflow.

- **Expected:** At high browser zoom (400%) the layout reflows to one column with no horizontal scrolling.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** no screen of its own. The code audit found no location, so the reflow rule was not confirmed in code.

## S11.14 Reduced motion.

- **Expected:** With the OS or app reduced-motion preference on, looping and travelling animation stops or is replaced.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:4622; apps/extension/src/features/content/in-page-panel/panelStyles.ts:269; apps/extension/src/side_panel.ts:5518
- **Where to find it:** no screen of its own. The rule is in apps/extension/src/side_panel.ts and apps/extension/src/tokens.ts (agi-loading-mark). The macOS path was not checked in the repository.

## S11.21 Input-method composition support.

- **Expected:** Typing with an input method (Japanese, Chinese, Korean) never sends the message when Enter confirms a composition.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:9751 (quoted code not found in the file now); apps/extension/src/side_panel.ts:14175
- **Where to find it:** Chat: message box with a Japanese, Chinese or Korean input method (labels found in the code)
- **Needs:** a Japanese, Chinese or Korean input method on the Mac

## S11.22 Locale-aware dates and numbers.

- **Expected:** Dates, times and numbers are formatted for the user's locale rather than a fixed US format.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** Side panel > Recent chats (dates and times on chat rows) (labels found in the code)
- **Needs:** a Mac set to a non-English locale

## S11.24 Pluralization.

- **Expected:** Counted phrases follow each language's plural rules rather than an English "s" suffix.
- **Code:** done. Evidence present: apps/extension/src/i18n.ts:13
- **Where to find it:** Chat > Add attachment > Attach tabs; then the attached-tabs chip above the message box (labels found in the code)
- **Needs:** two Chrome tabs open

## S11.25 Translated error messages.

- **Expected:** Error messages appear in the user's chosen language.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/voice.ts:32
- **Where to find it:** Chat > Voice input (microphone button) (labels found in the code)
- **Needs:** a microphone, and Chrome site settings access to block it

## S11.27 Long-label and translated-copy layouts.

- **Expected:** Long labels and longer translated strings wrap or truncate cleanly without overlapping or clipping controls.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:10914; apps/extension/src/side_panel.ts:2230
- **Where to find it:** Chat > the model button under the message box (menu labelled Available models) (labels found in the code)
- **Needs:** a narrow side panel
