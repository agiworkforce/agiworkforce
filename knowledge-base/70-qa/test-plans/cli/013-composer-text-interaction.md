---
id: "PLAN-cli-013"
type: "test-plan"
title: "CLI · 13. Composer text interaction"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "13"
---
# CLI · 13. Composer text interaction

25 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S13.01 Plain-text entry.

- **Expected:** The user can type a plain-text message into the composer and send it.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:3107; apps/cli/src/tui/tui_app.rs:4125; apps/cli/src/lib.rs:8321
- **Where to find it:** Main screen > composer box at the bottom > type a message > Enter (labels found in the code)
- **Needs:** a signed-in account to see a reply

## S13.02 Multiline entry.

- **Expected:** The composer accepts multi-line text (line breaks are kept in the sent message).
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:3107; apps/cli/src/tui/tui_app.rs:4072; apps/cli/src/lib.rs:8321
- **Where to find it:** Main screen > composer box > Shift+Enter (also Alt+Enter or Ctrl-J) (labels found in the code)

## S13.03 Automatic height growth.

- **Expected:** The composer grows taller automatically as the text grows, up to a cap, then scrolls.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:3107; apps/cli/src/tui/tui_app.rs:1830 (quoted code not found in the file now); apps/cli/src/lib.rs:8321
- **Where to find it:** Main screen > composer box > keep adding lines with Shift+Enter (labels found in the code)

## S13.05 Full-screen prompt editing.

- **Expected:** The user can open the draft in a full-screen (or external) editor and return it to the composer.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7300; apps/cli/src/tui/composer_edits.rs:140
- **Where to find it:** Main screen > composer box > Ctrl-G (or Ctrl-E) opens your $VISUAL or $EDITOR (labels found in the code)
- **Needs:** a VISUAL or EDITOR environment variable set

## S13.06 Send button.

- **Expected:** A visible send button submits the composed message (and is disabled with a reason when sending is blocked).
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:4082; apps/cli/src/tui/tui_app.rs:1236 (quoted code not found in the file now); apps/cli/src/tui/tui_app.rs:2846; apps/cli/src/lib.rs:8321
- **Where to find it:** Main screen > composer box > Enter (there is no send button) (labels found in the code)

## S13.07 Stop button.

- **Expected:** While a reply is generating, a stop control ends it (keeping what was produced).
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:1245 (quoted code not found in the file now); apps/cli/src/tui/tui_app.rs:8713; apps/cli/src/lib.rs:8321
- **Where to find it:** While a reply is working > Esc (or Ctrl-C) (labels found in the code)
- **Needs:** a signed-in account to get a streamed reply

## S13.09 Newline shortcut.

- **Expected:** A keyboard shortcut (e.g. Shift+Enter) inserts a newline without sending.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:3107; apps/cli/src/tui/tui_app.rs:4110; apps/cli/src/lib.rs:8321
- **Where to find it:** Main screen > composer box > Shift+Enter (labels found in the code)

## S13.10 Undo and redo.

- **Expected:** Standard undo/redo shortcuts (Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z) revert and reapply edits in the composer.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:4042; apps/cli/src/tui/composer_edits.rs:38
- **Where to find it:** Main screen > composer box > Ctrl-_ to undo, Ctrl-Shift-Z to redo (labels found in the code)

## S13.11 Clipboard paste.

- **Expected:** Pasting from the clipboard inserts text into the composer and turns pasted files/images into attachments.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:3107; apps/cli/src/tui/tui_app.rs:4617; apps/cli/src/tui/tui_app.rs:4098; apps/cli/src/lib.rs:8321
- **Where to find it:** Main screen > composer box > Cmd+V (text) or Ctrl+V (clipboard image) (labels found in the code)
- **Needs:** an image on the clipboard

## S13.14 Long-prompt handling.

- **Expected:** Very long input is handled deliberately (turned into an attachment, collapsed, or clearly limited with feedback) instead of flooding the composer.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:4629; apps/cli/src/tui/tui_app.rs:4083; apps/cli/src/tui/composer_edits.rs:113
- **Where to find it:** Main screen > composer box > paste a long text (more than 3 lines or 800 characters) (labels found in the code)
- **Needs:** some long text on the clipboard

## S13.15 Character or token indicators where useful.

- **Expected:** Where length matters, the composer shows a character or token/context indicator before sending.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:2019 (quoted code not found in the file now); apps/cli/src/tui/tui_app.rs:1112; apps/cli/src/lib.rs:8321
- **Where to find it:** Main screen > header, second row > context meter (labels found in the code)

## S13.19 Prompt history in terminal interfaces.

- **Expected:** In the terminal, Up/Down (and a search key) recall previously sent prompts into the composer.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:2661 (quoted code not found in the file now); apps/cli/src/tui/prompt_history.rs:52
- **Where to find it:** Main screen > composer box > Up arrow and Down arrow (labels found in the code)

## S13.21 Prompt-template insertion.

- **Expected:** The user can insert a saved prompt template (e.g. a custom command) into the composer, filling in their own text.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:719; apps/cli/src/tui/tui_app.rs:4082 (quoted code not found in the file now); apps/cli/src/lib.rs:8321
- **Where to find it:** Main screen > composer box > type / > pick a custom command in the Commands list > Tab (labels found in the code)
- **Needs:** a custom command file in .agiworkforce/commands/

## S13.22 Slash-command autocomplete.

- **Expected:** Typing "/" opens a filtered list of commands that can be chosen with keyboard or pointer.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:4494; apps/cli/src/tui/tui_app.rs:4038; apps/cli/src/lib.rs:8321
- **Where to find it:** Main screen > composer box > type / (labels found in the code)

## S13.23 Skill invocation.

- **Expected:** The user can explicitly invoke a Skill from the composer so the next message runs with it.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:4319 (quoted code not found in the file now); apps/cli/src/skills.rs:1469
- **Where to find it:** Main screen > composer box > type / then the skill name (or /skills to list them) (labels found in the code)
- **Needs:** a skill installed under .agiworkforce/skills/ or ~/.agiworkforce/skills/

## S13.24 Agent or assistant mention.

- **Expected:** The user can address a message to a specific agent or assistant by mentioning or selecting it in the composer.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:4585; apps/cli/src/mentions.rs:460
- **Where to find it:** Main screen > composer box > type @ > pick an agent in the Files list, or type @agent-<name> (labels found in the code)
- **Needs:** an agent set up in the workspace

## S13.26 File mention.

- **Expected:** Typing a mention in the composer can reference a file, whose contents are included with the message.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:4129; apps/cli/src/mentions.rs:315; apps/cli/src/lib.rs:8321
- **Where to find it:** Main screen > composer box > type @ > pick a file in the Files list > Enter (labels found in the code)
- **Needs:** a trusted folder (an untrusted folder sends only the path)

## S13.27 Folder mention.

- **Expected:** Typing a mention in the composer can reference a folder, whose contents are made available to the message.
- **Code:** done. Evidence present: apps/cli/src/mentions.rs:336; apps/cli/src/mentions.rs:468; apps/cli/src/mentions.rs:71
- **Where to find it:** Main screen > composer box > type @ > pick a folder > Enter (labels found in the code)
- **Needs:** a trusted folder (an untrusted folder sends only the path)

## S13.30 Connected-app mention.

- **Expected:** The user can reference a connected app (connector/MCP server) or one of its resources inline in the composer.
- **Code:** done. Evidence moved: apps/cli/src/agent/mod.rs:847 (quoted code not found in the file now); apps/cli/src/tui/tui_app.rs:7800
- **Where to find it:** Main screen > composer box > type @server:resource-uri (typed by hand, no popup) (labels found in the code)
- **Needs:** a connected MCP server that offers resources

## S13.31 Context chips.

- **Expected:** Context attached to the next message (skill, project, folder, files, page) shows as removable chips in the composer.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:3129; apps/cli/src/tui/tui_app.rs:943; apps/cli/src/lib.rs:8321
- **Where to find it:** Main screen > composer box > /attach <file> > chip line above the composer > /attach remove (labels found in the code)
- **Needs:** an image file

## S13.35 Attachment menu.

- **Expected:** A "+" (attach) menu in the composer lists the ways to add files, media and context.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6218
- **Where to find it:** Main screen > composer box > type /attach > Enter (labels found in the code)

## S13.36 Dictation control.

- **Expected:** A microphone control dictates speech into the composer text (without sending) for review.
- **Code:** done. Evidence moved: .github/workflows/release-cli.yml:229 (quoted code not found in the file now); apps/cli/src/voice.rs:1065
- **Where to find it:** Main screen > composer box > type /dictate > Enter (labels found in the code)
- **Needs:** a microphone

## S13.37 Voice-conversation control.

- **Expected:** A control starts a hands-free voice conversation (speak, hear the reply) from the composer.
- **Code:** done. Evidence moved: .github/workflows/release-cli.yml:229 (quoted code not found in the file now); apps/cli/src/voice.rs:1065
- **Where to find it:** Main screen > composer box > type /voice > Enter (alias /v) (labels found in the code)
- **Needs:** a microphone and speakers, and a signed-in account

## S13.40 Mid-task steering input.

- **Expected:** While an agent is working, the user can send guidance that steers the running task without stopping it.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:4650; apps/cli/src/tui/tui_app.rs:8482; apps/cli/src/tui/tui_app.rs:7275
- **Where to find it:** While a reply is working > composer box > type a message > Enter (labels found in the code)
- **Needs:** a signed-in account and a long-running reply

## S13.41 Separate side question that does not modify the main task.

- **Expected:** The user can ask a side question that is answered without being added to (or changing) the main task.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7627; apps/cli/src/tui/tui_app.rs:4715; apps/cli/src/agent/chat.rs:1724
- **Where to find it:** While a reply is working (or any time) > composer box > /btw <question> > Enter (labels found in the code)
- **Needs:** a signed-in account for the answer
