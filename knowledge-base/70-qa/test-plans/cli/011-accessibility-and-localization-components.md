---
id: "PLAN-cli-011"
type: "test-plan"
title: "CLI · 11. Accessibility and localization components"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "11"
---
# CLI · 11. Accessibility and localization components

8 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S11.03 Keyboard navigation.

- **Expected:** Everything can be reached and operated from the keyboard, including menus with arrow keys and Escape.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:4036; apps/cli/src/keybindings.rs:42; apps/cli/src/tui/tui_app.rs:4038
- **Where to find it:** agi (full-screen screen), then type / with the input box empty (labels found in the code)

## S11.04 Visible focus indicators.

- **Expected:** The focused control always shows a clearly visible focus indicator when navigating by keyboard.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/command_popup.rs:157; apps/cli/src/tui/widgets/command_popup.rs:201
- **Where to find it:** agi (full-screen screen), then type / with the input box empty (labels found in the code)

## S11.14 Reduced motion.

- **Expected:** With the OS or app reduced-motion preference on, looping and travelling animation stops or is replaced.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:6225
- **Where to find it:** agi (full-screen screen), then type /config set reduced-motion true, then /config to check (labels found in the code)

## S11.15 Captions.

- **Expected:** Spoken audio (voice conversations) can be shown as live captions.
- **Code:** done. Evidence moved: .github/workflows/release-cli.yml:229 (quoted code not found in the file now); apps/cli/src/voice.rs:1065
- **Where to find it:** not found in the code. No live captions found. The closest feature is /voice, which shows the text only after each recording as You said:. Searched apps/cli/src for caption and transcript; the Code line's release-cli.yml reference no longer contains the quoted code.
- **Needs:** a microphone

## S11.16 Transcripts.

- **Expected:** A voice conversation leaves a readable text transcript kept with the chat.
- **Code:** done. Evidence moved: .github/workflows/release-cli.yml:229 (quoted code not found in the file now); apps/cli/src/voice.rs:1065
- **Where to find it:** agi (full-screen screen), then type /voice and press Enter (labels found in the code)
- **Needs:** a microphone, and agreement to voice mode

## S11.23 Currency formatting.

- **Expected:** Prices and money amounts show the right currency symbol and the user's number format.
- **Code:** done. Evidence present: apps/cli/src/output.rs:773
- **Where to find it:** Terminal: agi --cost (prints the pricing report); then inside agi: /cost (labels found in the code)
- **Needs:** a Free or paid account for the /cost step

## S11.27 Long-label and translated-copy layouts.

- **Expected:** Long labels and longer translated strings wrap or truncate cleanly without overlapping or clipping controls.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:3541; apps/cli/src/tui/tui_app.rs:3522
- **Where to find it:** no screen of its own. No translation files were found in apps/cli/src (a search for i18n, locales and translations matched only routing/classify.rs), so translated copy cannot be tested from the code.

## S11.28 Accessible terminal output mode.

- **Expected:** The CLI offers a plain output mode for screen readers (no colour, spinners or redraws) and honours NO_COLOR everywhere.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:6225; apps/cli/src/output.rs:44
- **Where to find it:** Terminal: agi --plain (or agi --screen-reader); NO_COLOR=1 agi --cost (some labels not found in the code; trust the screen)
