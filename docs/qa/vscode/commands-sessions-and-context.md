# VS Code commands: chats, permissions, worktrees and context

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The commands of the Command Palette about the chats of this folder: open, copy, archive, delete, export and summarise them, what the agent may do in them, worktrees, and the files and selections given to a chat. The other commands are in `vscode/commands-editing-and-review.md` and `vscode/commands-account-and-lists.md`.

**Set up for this file.** **VSC-START**, **PALETTE name** and what an agent that may only click can do are in `vscode/chat-view.md`. Nobody is signed in and the model is "agi-test-model"; chats, archives and worktrees of this file are kept on this computer.

## Covers

- `command:vscode/new-conversation`, `command:vscode/open-conversation`, `command:vscode/fork-conversation`
- `command:vscode/delete-conversation`, `command:vscode/show-archived-sessions`
- `command:vscode/permanently-delete-conversation`, `command:vscode/refresh-conversations`
- `command:vscode/show-sessions-history`, `command:vscode/show-checkpoints`, `command:vscode/compact-conversation`
- `command:vscode/show-session-status`, `command:vscode/export-conversation`
- `command:vscode/show-session-activity`, `command:vscode/open-chat-in-editor`
- `command:vscode/continue-cli-session`, `command:vscode/show-saved-approvals`
- `command:vscode/choose-session-tools`, `command:vscode/show-approval-history`
- `command:vscode/open-action-sheet`, `command:vscode/new-session-in-worktree`, `command:vscode/manage-worktrees`
- `command:vscode/send-selection-to-new-session`, `command:vscode/add-to-context`
- `command:vscode/show-context-files`, `command:vscode/remove-from-context`, `command:vscode/clear-context`
- `command:vscode/refresh-context`, `command:vscode/mention-file-from-project`
- `command:vscode/open-path-reference`, `command:vscode/revise-plan-from-document`

## Flow VSC-CMD-SESSIONS-01: Open, copy, archive, delete and export a chat

Covers: `command:vscode/new-conversation`, `command:vscode/open-conversation`, `command:vscode/fork-conversation`, `command:vscode/delete-conversation`, `command:vscode/show-archived-sessions`, `command:vscode/permanently-delete-conversation`, `command:vscode/refresh-conversations`, `command:vscode/show-sessions-history`, `command:vscode/show-checkpoints`, `command:vscode/compact-conversation`, `command:vscode/show-session-status`, `command:vscode/export-conversation`, `command:vscode/show-session-activity`, `command:vscode/open-chat-in-editor`, `command:vscode/continue-cli-session`

First run: to confirm

### Preconditions and visual anchors

- Start: set up VSC-FRESH, the folder trusted, the AGI Code view open.
- State: No chat exists in this folder.
- Anchors: the AGI Code view with "Start a conversation".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PALETTE `AGI Code: Open Conversation` | A note "AGI Code: No chats in this window." | 20 s |
| 2 | Set up PALETTE `AGI Code: Continue CLI Session Here` | A note "AGI Code: the AGI CLI has no session in this folder to continue." | 20 s |
| 3 | Set up PALETTE `AGI Code: Checkpoints` | A note "AGI Code: this chat has no checkpoints yet. Send a prompt first; a checkpoint is saved with each one." | 10 s |
| 4 | Set up PALETTE `AGI Code: Summarize Session to Free Context` | A note "AGI Code: there is nothing to summarize yet. Send a prompt first." | 10 s |
| 5 | Set up PALETTE `AGI Code: Export Conversation` | A note "AGI Code: there is nothing to export yet. Send a prompt first, or open a chat from Recent chats." | 10 s |
| 6 | Set up PALETTE `AGI Code: Show Session Activity` | A note "AGI Code: open or start a session first, then its activity can be shown." | 10 s |
| 7 | Type `QA short` in the message box | The words are in the box | 5 s |
| 8 | Press Return | "Short answer from the test model." | 40 s |
| 9 | Set up PALETTE `AGI Code: Checkpoints` | A list "AGI Code, Checkpoints" with "QA short" and "0 files tracked", and "Pick the prompt to go back to" above it | 15 s |
| 10 | Choose "QA short" | A list with "Restore conversation" and no line about code, since no file was changed | 10 s |
| 11 | Press Escape | The list closes and the chat is unchanged | 5 s |
| 12 | Set up PALETTE `AGI Code: Summarize Session to Free Context` | A question "Summarize this session to free context?" that says files are not changed | 15 s |
| 13 | Press Escape | The question closes and the chat is unchanged | 5 s |
| 14 | Set up PALETTE `AGI Code: Session Status` | A list "AGI Code, Status" with "Session", "Model", "Mode", "Context", "Account" ("Not signed in") and "AGI CLI" with a version | 15 s |
| 15 | Press Escape | The list closes | 5 s |
| 16 | Set up PALETTE `AGI Code: Show Session Activity` | A list titled "AGI Code, Session: QA short" with the headings "Details", "Files changed" ("No files changed in this session") and "Approvals" ("No approvals were asked in this session") | 15 s |
| 17 | Press Escape | The list closes | 5 s |
| 18 | Set up PALETTE `AGI Code: Export Conversation` | A list "AGI Code, Export Conversation" with "Copy as Markdown" and "Save as a Markdown file…" | 10 s |
| 19 | Choose "Copy as Markdown" | A note "AGI Code: copied the conversation as Markdown." | 5 s |
| 20 | Run `pbpaste \| head -5` | The first lines of the chat, with "QA short" in them | 2 s |
| 21 | Set up PALETTE `AGI Code: Fork Conversation` | A list with "Fork which session?" and "QA short" | 10 s |
| 22 | Choose "QA short" | A field "Name for the forked session" that holds "QA short (fork)" | 5 s |
| 23 | Press Return | The copy is open in the view with the same question and answer | 15 s |
| 24 | Set up PALETTE `AGI Code: New Conversation` | "Start a conversation", with "QA short" and "QA short (fork)" under "Recent chats" | 10 s |
| 25 | Set up PALETTE `AGI Code: Open Conversation` | A list with "Open which session?" and both chats | 10 s |
| 26 | Choose "QA short" | That chat is open in the view | 10 s |
| 27 | Press Command N with the cursor in the message box | "Start a conversation" again | 5 s |
| 28 | Set up PALETTE `AGI Code: Archive Conversation` | A list with "Archive which session?" | 10 s |
| 29 | Choose "QA short (fork)" | A question `Archive the chat "QA short (fork)"?` with "Archive" | 5 s |
| 30 | Click "Archive" | "QA short (fork)" is gone from "Recent chats" | 10 s |
| 31 | Set up PALETTE `AGI Code: Archived Sessions` | A list "Archived sessions" with "QA short (fork)" | 15 s |
| 32 | Click "Restore", the small clock button at the right of that line | The list closes and a note says `AGI Code: "QA short (fork)" is back in your sessions.` with "Open" | 15 s |
| 33 | Set up PALETTE `AGI Code: Permanently Delete Conversation` | A list with "Permanently delete which session?" | 10 s |
| 34 | Choose "QA short (fork)" | A question that says "Your own files stay as they are. This can't be undone." with "Delete permanently" | 5 s |
| 35 | Press Escape | The question closes | 5 s |
| 36 | Set up PALETTE `AGI Code: Permanently Delete Conversation` | The list still holds "QA short (fork)" | 10 s |
| 37 | Choose "QA short (fork)" | The question again | 5 s |
| 38 | Click "Delete permanently" | "QA short (fork)" is gone from "Recent chats" | 15 s |
| 39 | Set up PALETTE `AGI Code: Show Sessions History` | A list "Sessions history" with the field "Search sessions by title or message text", "QA short" and, last, "Archived sessions" | 15 s |
| 40 | Type `test model` | "QA short" is listed with the words of its answer under it | 10 s |
| 41 | Press Escape | The list closes | 5 s |
| 42 | Set up PALETTE `AGI Code: Continue CLI Session Here` | A question that starts "Continue the" and ends "session in this window?" with the folder, what moves with it, and "Continue here" | 20 s |
| 43 | Press Escape | The question closes and the view is unchanged | 5 s |
| 44 | Set up PALETTE `AGI Code: Open Chat in Editor` | A tab "AGI Code" with a second chat opens in the editor; the view at the side stays | 15 s |
| 45 | Close the tab "AGI Code" | The view at the side is unchanged | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 46 | Loading | Set up PALETTE `AGI Code: Show Sessions History` | The list opens with its rows, never first empty | 20 s |
| 47 | Loading | Press Escape | The list closes | 5 s |
| 48 | Repeated press | Press Command N with the cursor in the message box | "Start a conversation"; pressed again nothing more happens, and no empty chat appears under "Recent chats" | 10 s |
| 49 | Session ends while idle | Not applicable: chats of this computer need no account. | - | - |
| 50 | Session ends mid-action | Not applicable: chats of this computer need no account. | - | - |
| 51 | Input limits | Set up PALETTE `AGI Code: Show Sessions History` | The list opens | 15 s |
| 52 | Input limits | Type `zzzz😀<b>` | Only "Archived sessions" is left, with no error | 10 s |
| 53 | Input limits | Press Escape | The list closes | 5 s |
| 54 | Empty | Set up PALETTE `AGI Code: Archived Sessions` | A note "AGI Code: there are no archived sessions in this workspace." | 15 s |
| 55 | Empty | Set up PALETTE `AGI Code: Refresh Conversations` | The command is not offered: the lists read the chats each time they open | 5 s |
| 56 | Error | Run `mv ~/agi-qa-vscode/bin/agi ~/agi-qa-vscode/bin/agi-away` | The command returns with no words | 2 s |
| 57 | Error | Set up PALETTE `Developer: Reload Window` | The box "Developer runtime needs setup" | 60 s |
| 58 | Error | Set up PALETTE `AGI Code: Continue CLI Session Here` | An error that starts "AGI Code: could not reach the AGI CLI." | 20 s |
| 59 | Error | Run `mv ~/agi-qa-vscode/bin/agi-away ~/agi-qa-vscode/bin/agi` | The command returns with no words | 2 s |
| 60 | Error | Click "Try again" in the box | The box is gone and the chat can be used | 60 s |
| 61 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 62 | Offline | Set up PALETTE `AGI Code: Open Conversation` | The same list: it needs no connection | 15 s |
| 63 | Offline | Press Escape | The list closes | 5 s |
| 64 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 65 | Refresh | Set up PALETTE `Developer: Reload Window` | "QA short" is still listed, and the deleted copy is not | 60 s |

### Pass

Every list matched the chats made here, a copy could be archived and brought back, and nothing was deleted or summarised without a question.

### Fail

Take a screenshot of the whole VS Code window, and write the step number, the command, what you saw word for word and how long you waited. Add the last lines of Terminal 1.

### Reset

1. Delete the chats of this flow with "AGI Code: Permanently Delete Conversation".

## Flow VSC-CMD-CONTEXT-01: What the agent may do, worktrees, files and selections

Covers: `command:vscode/show-saved-approvals`, `command:vscode/choose-session-tools`, `command:vscode/show-approval-history`, `command:vscode/open-action-sheet`, `command:vscode/new-session-in-worktree`, `command:vscode/manage-worktrees`, `command:vscode/send-selection-to-new-session`, `command:vscode/add-to-context`, `command:vscode/show-context-files`, `command:vscode/remove-from-context`, `command:vscode/clear-context`, `command:vscode/refresh-context`, `command:vscode/mention-file-from-project`, `command:vscode/open-path-reference`, `command:vscode/revise-plan-from-document`

First run: to confirm

### Preconditions and visual anchors

- Start: set up VSC-START, `app.js` open in the editor.
- State: A new chat, mode "Edit and run", no worktree of a session, nothing pinned.
- Anchors: the AGI Code view; the editor with `app.js`.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PALETTE `AGI Code: Permissions` | A list "AGI Code, Permissions" with the headings "This session" ("Edit and run", "Every tool is on"), "Rules for every session" ("Add a rule") and "Trusted folders" with the folder under test | 15 s |
| 2 | Choose "Add a rule" | A list "AGI Code, Add a permission rule" with "Website", "MCP server or tool" and "Shell command" | 5 s |
| 3 | Choose "Shell command" | A field "The command, such as npm test or git:*" | 5 s |
| 4 | Type `echo qa-rule` | The words are in the field | 5 s |
| 5 | Press Return | A list with "Always allowed", "Asks first" and "Blocked" | 5 s |
| 6 | Choose "Blocked" | The list "AGI Code, Permissions" is back, with "echo qa-rule" as "Blocked, Shell command" | 15 s |
| 7 | Click "Remove", the small bin at the right of that line | A question "Remove this permission rule?" with "Remove" | 5 s |
| 8 | Click "Remove" | The list is back without that line | 15 s |
| 9 | Press Escape | The list closes | 5 s |
| 10 | Set up PALETTE `AGI Code: Choose Tools for This Session` | A list "AGI Code, Tools for this session" with "Shell commands", "File edits", "New files", "Web search", "Web pages" and "Browser", all ticked, and "OK" | 15 s |
| 11 | Click the tick of "New files" | The tick is gone | 5 s |
| 12 | Click "OK" | The list closes | 5 s |
| 13 | Type `QA tool write_file {"path":"no.txt","content":"hi"}` in the message box | The words are in the box | 5 s |
| 14 | Press Return | An answer that says the tool was not offered, and there is no `no.txt` | 40 s |
| 15 | Set up PALETTE `AGI Code: Show Approval History` | A list "AGI Code, Approval history", newest first, or its one line "No approvals decided yet" when nothing was ever decided on this computer | 20 s |
| 16 | Press Escape | The list closes | 5 s |
| 17 | Set up PALETTE `AGI Code: Open Actions` | A list "AGI Code, Actions" with "Attach file", "Mention file from project", "Clear conversation", "Chat history", "Checkpoints", "Switch model…", "Effort:", "Mode:" and "Account & usage" | 10 s |
| 18 | Press Escape | The list closes | 5 s |
| 19 | Drag from the start of line 1 to the end of line 3 of `app.js` | The function `add` is highlighted | 5 s |
| 20 | Set up PALETTE `AGI Code: Send Selection to a New Chat` | "Start a conversation", with "@app.js#L1-L3" in the message box | 10 s |
| 21 | Clear the message box | The grey words are back | 5 s |
| 22 | Click in `app.js` on line 5 | Nothing is highlighted | 5 s |
| 23 | Set up PALETTE `AGI Code: Send Selection to a New Chat` | A warning "AGI Code: select the code you want the new chat to start from." | 5 s |
| 24 | Set up PALETTE `AGI Code: Show Context Files` | A list "AGI Code, Context" with the headings "Instructions" and "Pinned Files (0)", and at its top right "Refresh context", "Pin the active file" and "Clear pinned files" | 10 s |
| 25 | Press Escape | The list closes | 5 s |
| 26 | Set up PALETTE `AGI Code: Add File to Context` | No note; the next step shows it | 5 s |
| 27 | Set up PALETTE `AGI Code: Show Context Files` | "Pinned Files (1)" with `app.js` | 10 s |
| 28 | Click "Clear pinned files", at the top right of the list | "Pinned Files (0)", and the bottom bar says "AGI Code: cleared the context attached to the next prompt." for three seconds | 5 s |
| 29 | Click "Pin the active file", at the top right of the list | "Pinned Files (1)" with `app.js` | 5 s |
| 30 | Press Escape | The list closes | 5 s |
| 31 | Set up PALETTE `AGI Code: Remove from Context` | No note; the next step shows it | 5 s |
| 32 | Set up PALETTE `AGI Code: Show Context Files` | "Pinned Files (0)" | 10 s |
| 33 | Press Escape | The list closes | 5 s |
| 34 | Set up PALETTE `AGI Code: Clear Context` | The bottom bar says "AGI Code: cleared the context attached to the next prompt." for three seconds | 5 s |
| 35 | Set up PALETTE `AGI Code: Mention File from Project` | A file window with the button "Mention in Chat" | 10 s |
| 36 | Choose `app.js` | The message box holds "@app.js" | 10 s |
| 37 | Clear the message box | The grey words are back | 5 s |
| 38 | Type `QA echo see app.js:2 here` in the message box | The words are in the box | 5 s |
| 39 | Press Return | The answer holds "app.js:2" as a link | 30 s |
| 40 | Click "app.js:2" in the answer | `app.js` is in front with the cursor on line 2 | 10 s |
| 41 | Set up PALETTE `AGI Code: New Session in a Worktree` | A second VS Code window opens on a new folder: this command asks nothing first | 60 s |
| 42 | Close that second window | The first window is in front | 10 s |
| 43 | Set up PALETTE `AGI Code: Session Worktrees` | A list with "New session in a worktree", "Open or create a named worktree" and one line for the folder just made | 15 s |
| 44 | Choose the line for the folder just made | "Open in a new window" and "Remove" | 5 s |
| 45 | Choose "Remove" | A question "Remove the worktree" that says its folder and branch are deleted, with "Remove" | 5 s |
| 46 | Click "Remove" | A note "AGI Code: removed" and the name | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 47 | Loading | Set up PALETTE `AGI Code: Permissions` | The list opens with a moving line at its top until the rows are there | 20 s |
| 48 | Loading | Press Escape | The list closes | 5 s |
| 49 | Repeated press | Set up PALETTE `AGI Code: Add File to Context` | No note, no error | 5 s |
| 50 | Repeated press | Set up PALETTE `AGI Code: Add File to Context` | No note, no error | 5 s |
| 51 | Repeated press | Set up PALETTE `AGI Code: Show Context Files` | "Pinned Files (1)": the file is there once | 10 s |
| 52 | Repeated press | Press Escape | The list closes | 5 s |
| 53 | Session ends while idle | Not applicable: these lists are about this computer and nobody is signed in. | - | - |
| 54 | Session ends mid-action | Not applicable: these lists are about this computer and nobody is signed in. | - | - |
| 55 | Input limits | Set up PALETTE `AGI Code: Session Worktrees` | The list opens | 15 s |
| 56 | Input limits | Choose "Open or create a named worktree" | A field "Enter a worktree name" | 5 s |
| 57 | Input limits | Press Return | The field stays open with "Enter a worktree name." under it | 5 s |
| 58 | Input limits | Press Escape | The field closes and no window opens | 5 s |
| 59 | Empty | Set up PALETTE `AGI Code: Refresh Context` | The command is not offered: it is "Refresh context" at the top right of the list "AGI Code, Context" | 5 s |
| 60 | Empty | Set up PALETTE `AGI Code: Open File Reference` | The command is not offered: a press on a file name in an answer does it | 5 s |
| 61 | Empty | Set up PALETTE `AGI Code: Revise the Plan with My Notes` | The command is offered only while a plan is open as a document; that case is in VSC-ASK-02 | 5 s |
| 62 | Error | Close the tab `app.js` | No file is open | 5 s |
| 63 | Error | Set up PALETTE `AGI Code: Add File to Context` | A warning "AGI Code: No file to add to context." | 5 s |
| 64 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 65 | Offline | Set up PALETTE `AGI Code: Show Approval History` | The same list: signed out, it is read from this computer only | 20 s |
| 66 | Offline | Press Escape | The list closes | 5 s |
| 67 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 68 | Refresh | Set up PALETTE `Developer: Reload Window` | The window is back with the same chat | 60 s |
| 69 | Refresh | Set up PALETTE `AGI Code: Show Context Files` | "Pinned Files (0)": pinned files last until the window is loaded again | 10 s |
| 70 | Refresh | Press Escape | The list closes | 5 s |

### Pass

A tool that was turned off could not be used, a blocked command stayed a rule until it was removed, and every worktree made here was removed after a question.

### Fail

Take a screenshot of the whole VS Code window, and write the step number, the command, what you saw word for word and how long you waited. Add the last lines of Terminal 1.

### Reset

1. Run "AGI Code: Clear Context".
2. Run "AGI Code: Choose Tools for This Session" and tick all six.
3. Click "New chat".
