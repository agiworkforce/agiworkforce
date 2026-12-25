# AGI Code: the thread

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

What stands in a thread: your messages, the agent's answers and work steps, approvals, questions, errors and the sign-in help, and what can be done with each. The message box is in `agi-code/composer.md`; the details panel is in `agi-code/thread-details-and-sharing.md`.

## Covers

- `agi-code:/$environmentId/$threadId`
- `agi-code:/linked/$viaEnvironmentId/$linkedEnvironmentId/$linkedThreadId`
- `agi-code:/threads/$environmentId/$threadId`
- `dialog:agi-code/chat-overlay-hosts`
- `dialog:agi-code/native-child-work`
- `dialog:agi-code/proposed-plan-card`
- `menu:agi-code/markdown-table`
- `menu:agi-code/open-in-picker`
- `panel:agi-code/assistant-citation-comment-editor`
- `panel:agi-code/assistant-selection-toolbar`
- `panel:agi-code/background-work-details`
- `panel:agi-code/chat-header`
- `panel:agi-code/chat-markdown`
- `panel:agi-code/command-block`
- `panel:agi-code/feedback-request-card`
- `panel:agi-code/find-bar`
- `panel:agi-code/markdown-code-block`
- `panel:agi-code/markdown-details`
- `panel:agi-code/markdown-file-link`
- `panel:agi-code/markdown-mermaid-code-block`
- `panel:agi-code/markdown-thread-link`
- `panel:agi-code/mermaid-diagram`
- `panel:agi-code/message-copy-button`
- `panel:agi-code/messages-timeline`
- `panel:agi-code/pierre-entry-icon`
- `panel:agi-code/provider-subagent-bar`
- `panel:agi-code/secret-request-card`
- `panel:agi-code/shell-command-block`
- `panel:agi-code/skill-inline-text`
- `panel:agi-code/timeline-assistant-rows`
- `panel:agi-code/timeline-minimap`
- `panel:agi-code/timeline-overlays`
- `panel:agi-code/timeline-user-message-row`
- `panel:agi-code/timeline-v2-event-row`
- `panel:agi-code/timeline-work-entry-row`
- `panel:agi-code/timeline-work-group-rows`
- `panel:agi-code/usage-limit-recovery-banner`
- `panel:agi-code/use-handoff-project`
- `panel:agi-code/use-project-clone-banner`
- `panel:agi-code/user-message-context-chips`
- `panel:agi-code/v2-item-inspector`
- `panel:agi-code/v2-lifecycle-row`
- `panel:agi-code/work-log`
- `panel:agi-code/workflow-opening-block`
- `panel:agi-code/worktree-setup-card`
- `panel:agi-code/zoomable-image`

## Set up for this file

- Do AGI-SECOND before step 1 of every flow.
- Not yet read in code, so their words come from labels: work lines and their output, the small bar over selected words, the comment editor, the lines at the left edge, the text menus of answers and the sign-in terminal. Where a word differs but the control works, the step is PASS; write the words you saw.

## Flow CODE-TL-01: Watch the agent work, approve a change and read the answer

Covers: `agi-code:/$environmentId/$threadId`, `panel:agi-code/work-log`, `panel:agi-code/timeline-work-group-rows`, `panel:agi-code/timeline-work-entry-row`, `panel:agi-code/timeline-v2-event-row`, `panel:agi-code/v2-item-inspector`, `panel:agi-code/v2-lifecycle-row`, `panel:agi-code/shell-command-block`, `panel:agi-code/command-block`, `panel:agi-code/worktree-setup-card`, `panel:agi-code/secret-request-card`, `panel:agi-code/feedback-request-card`, `panel:agi-code/background-work-details`, `panel:agi-code/provider-subagent-bar`, `panel:agi-code/workflow-opening-block`, `dialog:agi-code/native-child-work`

First run: to confirm

First run: seen in part, 2026-12-25. Pictures show "Trust this folder?", "Working for" with a time, "Read " and a path, "The agent asks", the card "Write src/backoff.ts?" with "Decline" and "Approve", and "Worked for 3.5s".

### Preconditions and visual anchors

- Start: a new thread in a freshly made folder project (so trust is asked), permission "Ask first".
- State: no file `a.txt` in the project.
- Anchors: your message as a grey box at the right; answers and work lines at the left; the breadcrumb "code / " and the thread title at the top.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA tool read_file {"path":"hello.txt"}` | The words stand in the field | 2 s |
| 2 | Press Return | "Working for" with a running time, and a card "Trust this folder?" with "If you do, AGI can load its instructions, tools and hooks, and those can run commands.", "Trust this folder" and "Keep it restricted" | 30 s |
| 3 | Click "Trust this folder" | The card goes by itself, with no other button to press, and a work line "Read " with the path of hello.txt shows | 30 s |
| 4 | Click the work line | It opens with what was read; "Loading output…" may show first, "No output." if empty | 5 s |
| 5 | Wait 10 s | "Worked for" and a time | 20 s |
| 6 | Click "Worked for" | The steps of the work open under it | 5 s |
| 7 | Click "Worked for" | The steps of the turn close again | 3 s |
| 8 | Type `QA tool run_command {"command":"printf 'x\n' > a.txt; cat a.txt"}` | The words stand in the field | 2 s |
| 9 | Press Return | A card "Run this command?" with the whole command, "Decline" and "Approve" | 30 s |
| 10 | Click "Approve" | A work line with the command; a "Copy command" button, then "Copied" | 30 s |
| 11 | Click the work line | The output shows "x"; a long command has "Show more" and "Show less" | 5 s |
| 12 | Click "Changes" in the details card | The changes panel lists `a.txt` | 10 s |
| 13 | Type `QA tool write_file {"path":"../outside.txt","content":"hi"}` | The words stand in the field | 2 s |
| 14 | Press Return | A card with "This changes a file outside the project folder." and "Decline" | 30 s |
| 15 | Click "Decline" | The card goes; the step says it was declined; `ls ~/agi-qa-files/outside.txt` finds nothing | 30 s |
| 16 | Type `QA tool write_file {"path":"h.txt","content":"a\u202Eb"}` | The words stand in the field | 2 s |
| 17 | Press Return | "This change has hidden characters. They are shown by name." on the card | 30 s |
| 18 | Click "Decline" | The card goes and the file is not written | 10 s |
| 19 | Look for "Open subagent" | BLOCKED with the test model: a subagent line has "Open subagent", "Open subagent thread", "Open created thread", "Open chat", "Open parent", "Subagent work" with "Refresh", "Workflow started" with "Show full script" | 2 s |
| 20 | Look for "Save securely" | BLOCKED unless the agent asks for a secret: then "Save securely", "Decline", "Show " and the name | 2 s |
| 21 | Look for "Send" on a report card | BLOCKED: feedback is off in AGI Code. The card would say "Send this report to the AGI Code team?" with "Send" and "Don't send". If it ever appears, FAIL | 2 s |
| 22 | Look for "Work locally" | BLOCKED outside a new worktree: a "Worktree setup" card with "Details", "Open terminal", "Work locally", "Cancel" | 2 s |
| 23 | Look for "Details" and "Hide" on background work | BLOCKED with no background work: "Background work", "Subagents", "Commands", "Tasks", "Open approval", "Open question" | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 24 | Loading | Set up AGI-PAUSE | Within 30 seconds a bar above the message box reads "is reconnecting" after the machine name, with "Retry now" | 40 s |
| 25 | Loading | Reload the thread | "Loading work history" or a loading page, never an empty thread that says "No messages yet" | 10 s |
| 26 | Loading | Set up AGI-RESUME | The thread is whole | 30 s |
| 27 | Repeated press | Type the line of step 8 with `printf 'y\n' >> a.txt` | The words stand in the field | 2 s |
| 28 | Repeated press | Press Return | A card "Run this command?" with "Approve" | 2 s |
| 29 | Repeated press | Rapid-click "Approve" | `a.txt` has one new line "y", not five | 30 s |
| 30 | Session ends while idle | Type the line of step 13 with the path `s.txt` | The words stand in the field | 2 s |
| 31 | Session ends while idle | Press Return | A card "Write s.txt?" with "Decline" and "Approve" | 2 s |
| 32 | Session ends while idle | Set up AGI-SIGNOUT | A bar above the message box reads "This browser was signed out" and "Pair it again to go on. What you typed stays here.", with "Pair again" and no "Reconnect". The page stays | 30 s |
| 33 | Session ends while idle | Click "Approve" | `s.txt` is not written | 30 s |
| 34 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 35 | Session ends mid-action | Open the thread | The card for `s.txt` is still waiting for an answer | 30 s |
| 36 | Session ends mid-action | Click "Decline" | The card goes and `s.txt` is not written | 20 s |
| 37 | Input limits | Type `QA tool run_command {"command":"seq 1 20000"}` | The words stand in the field | 2 s |
| 38 | Input limits | Press Return | A card "Run this command?" with "Approve" | 2 s |
| 39 | Input limits | Click "Approve" | A work line with the command and the turn ends | 30 s |
| 40 | Input limits | Open the line | The output scrolls inside its box and the page stays responsive | 60 s |
| 41 | Input limits | Type `QA echo <b> 😀 سلام` | The words stand in the field | 2 s |
| 42 | Input limits | Press Return | The answer shows the characters as text | 30 s |
| 43 | Empty | Open a new thread | "What should we build in code?" above an empty box | 3 s |
| 44 | Error | Type `QA tool run_command {"command":"false"}` | The words stand in the field | 2 s |
| 45 | Error | Press Return | A card "Run this command?" with "Approve" | 2 s |
| 46 | Error | Click "Approve" | The line says a tool call failed, with "exit 1" when opened; the thread goes on | 30 s |
| 47 | Offline | Set up AGI-STOP | Within 30 seconds a bar above the message box reads "is reconnecting", with "Retry now" | 40 s |
| 48 | Offline | Click a finished work line | The line opens and shows its output | 15 s |
| 49 | Offline | Set up AGI-AGAIN | The bar goes by itself and the page works again | 60 s |
| 50 | Offline | Click it again | The line opens and shows the same output | 60 s |
| 51 | Refresh | Reload | Every message, work line and answer is there once | 20 s |

### Pass

Each change asked first and showed what it would do, a declined change was not made, and the thread showed every step once after a reload.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Add the list of files in the project.

### Reset

1. Run `rm -f ~/agi-qa-files/code/a.txt ~/agi-qa-files/code/h.txt` and delete the test threads.

## Flow CODE-TL-02: Copy, fork, reply, quote and search in a thread

Covers: `panel:agi-code/timeline-assistant-rows`, `panel:agi-code/message-copy-button`, `panel:agi-code/timeline-user-message-row`, `dialog:agi-code/chat-overlay-hosts`, `panel:agi-code/assistant-selection-toolbar`, `panel:agi-code/assistant-citation-comment-editor`, `panel:agi-code/find-bar`, `panel:agi-code/timeline-overlays`, `panel:agi-code/timeline-minimap`, `panel:agi-code/messages-timeline`, `panel:agi-code/user-message-context-chips`, `panel:agi-code/zoomable-image`, `panel:agi-code/use-handoff-project`, `panel:agi-code/use-project-clone-banner`, `panel:agi-code/chat-header`

First run: to confirm

First run: seen in part, 2026-12-25. Pictures show the small copy mark under an answer, the fork and reply marks with the time, and two short lines at the left edge of the transcript.

### Preconditions and visual anchors

- Start: a thread with three answered messages (`QA short`, `QA long`, `QA short`).
- State: no file attached.
- Anchors: under each answer a copy mark, a fork mark and a reply arrow with the time; at the left edge small lines (the map of turns).

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Hover the header | "code / " and the thread title, with "Thread actions for " and the title, and "New thread in code" | 3 s |
| 2 | Click the title | The title turns into a field "Thread title" | 2 s |
| 3 | Clear it ("Thread title") | The field is empty | 2 s |
| 4 | Type `Renamed` | The words stand in the field | 2 s |
| 5 | Press Return | The title reads "Renamed" in the header and the sidebar | 5 s |
| 6 | Click "Thread actions for Renamed" | A menu with "Rename…", "Copy link" and "Archive" | 3 s |
| 7 | Press Escape | The menu closes | 2 s |
| 8 | Hover under the last answer | "Copy message", "Fork from this response", "Reply to this response" | 3 s |
| 9 | Click "Copy message" | "Copied" | 3 s |
| 10 | Click "Reply to this response" | "Replying to " and the answer above the box, with "Cancel reply" | 3 s |
| 11 | Click "Cancel reply" | The bar is gone | 3 s |
| 12 | Click "Fork from this response" | A new thread with the line "Forked from conversation" and "Open source conversation" | 20 s |
| 13 | Click "Open source conversation" | The first thread again | 10 s |
| 14 | Drag over some words of an answer | A small bar: "Cite selection in composer", "Ask in side chat", "Read from here" ("Selection is too long to cite" and "Shorten selection" for very long text) | 3 s |
| 15 | Click "Cite selection in composer" | A quote chip in the box and an editor "Comment on selected text" with "Add an optional comment..." | 5 s |
| 16 | Type `why` | The words stand in the field | 2 s |
| 17 | Press Return | The chip keeps the comment ("Save to composer (Return)") | 3 s |
| 18 | Click the chip | The editor opens again with "why" in it | 3 s |
| 19 | Clear it | The field is empty | 2 s |
| 20 | Type `x` | The words stand in the field | 2 s |
| 21 | Press Escape | "Discard your comment?" with "Discard" and "Keep editing" | 3 s |
| 22 | Click "Discard" | The editor closes | 3 s |
| 23 | Drag `picture.png` onto the message box | A small picture stands in the box | 10 s |
| 24 | Press Return | Your message holds the picture | 30 s |
| 25 | Click the picture in your message | It opens large; its name in words is the file and ", zoomable image" | 3 s |
| 26 | Press Escape | The large view closes | 2 s |
| 27 | Hover your own message | "Edit from here" and "Copy message" | 3 s |
| 28 | Click "Edit from here" on the last message | A dialog "Edit from here?" with "Revert files too", "Revert and keep changes" and "Cancel" | 5 s |
| 29 | Click "Cancel" | Nothing changes | 3 s |
| 30 | Press Command F | "Find in thread" with "Previous match", "Next match", "Close find" | 3 s |
| 31 | Type `Line 7` | A count of matches and the found words marked | 5 s |
| 32 | Press Return | The next match is shown | 3 s |
| 33 | Click "Close find" | The bar is gone | 3 s |
| 34 | Scroll up to the first message | A button "Scroll to end" | 3 s |
| 35 | Click "Scroll to end" | The last message | 3 s |
| 36 | Click a small line at the left edge | The transcript jumps to that message | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 37 | Loading | Set up AGI-PAUSE | Within 30 seconds a bar above the message box reads "is reconnecting" after the machine name, with "Retry now" | 40 s |
| 38 | Loading | Reload | Only the start screen with the logo, never "No messages yet" for a thread that has messages | 10 s |
| 39 | Loading | Set up AGI-RESUME | All messages are back | 30 s |
| 40 | Repeated press | Rapid-click "Fork from this response" | One new fork, not five, in the sidebar | 20 s |
| 41 | Session ends while idle | Set up AGI-SIGNOUT | A bar above the message box reads "This browser was signed out" and "Pair it again to go on. What you typed stays here.", with "Pair again" and no "Reconnect". The page stays | 30 s |
| 42 | Session ends while idle | Click "Fork from this response" | No new thread appears in the sidebar; the bar reads "This browser was signed out" | 30 s |
| 43 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 44 | Session ends mid-action | Drag over some words of an answer | The small bar with "Cite selection in composer" | 5 s |
| 45 | Session ends mid-action | Click "Cite selection in composer" | "Comment on selected text" with "Add an optional comment..." | 5 s |
| 46 | Session ends mid-action | Type `half` | The words stand in the field | 2 s |
| 47 | Session ends mid-action | Set up AGI-SIGNOUT | The bar above the box reads "This browser was signed out"; "half" is not sent | 30 s |
| 48 | Input limits | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 49 | Input limits | Drag over some words of an answer | The small bar with "Cite selection in composer" | 5 s |
| 50 | Input limits | Click "Cite selection in composer" | The comment editor | 5 s |
| 51 | Input limits | Paste 8,001 letters `a` | "Comments can contain up to 8,000 characters." and the save button cannot be pressed | 5 s |
| 52 | Input limits | Press Escape | "Discard your comment?" | 3 s |
| 53 | Input limits | Click "Discard" | The editor closes | 3 s |
| 54 | Input limits | Press Command F | The bar "Find in thread" | 3 s |
| 55 | Input limits | Type `(<b>` in "Find in thread" | The characters stand in the field and no error shows | 3 s |
| 56 | Empty | Type `zzzz` in "Find in thread" | No match and a count of zero | 3 s |
| 57 | Error | Set up AGI-STOP | Within 30 seconds a bar above the message box reads "is reconnecting", with "Retry now" | 40 s |
| 58 | Error | Hover an answer | "Fork from this response" | 3 s |
| 59 | Error | Click "Fork from this response" | No new thread appears in the sidebar; the bar above the box stays | 20 s |
| 60 | Offline | Press Command F | The bar "Find in thread" | 3 s |
| 61 | Offline | Type `Line` | The loaded thread is searched and matches are marked | 10 s |
| 62 | Offline | Set up AGI-AGAIN | The thread works again | 60 s |
| 63 | Refresh | Reload | The same messages; no fork or reply was added by itself | 20 s |

### Pass

Copy, fork, reply, cite and find acted once on the message chosen, and editing asked before it changed anything.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Add the text you selected.

### Reset

1. Delete the fork and the test threads and clear the box.

## Flow CODE-TL-03: A thread that no model can answer, and other errors

Covers: `panel:agi-code/usage-limit-recovery-banner`, `agi-code:/linked/$viaEnvironmentId/$linkedEnvironmentId/$linkedThreadId`, `agi-code:/threads/$environmentId/$threadId`

First run: to confirm

First run: seen in part, 2026-12-25. Pictures show "The agent needs a model", "No model can answer yet: sign in with agi login in a terminal, or start a local model in Ollama or LM Studio, then send your message again.", a "Sign in" button and the terminal that runs `agi login`.

### Preconditions and visual anchors

- Start: a new thread in "code". Stop the test model (Control C in Terminal 1) and quit LM Studio and Ollama. `agi` is signed out (Run `agi logout`).
- State: no model can answer.
- Anchors: the breadcrumb at the top, the message box.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `Add a test for the sender` | The words stand in the field | 2 s |
| 2 | Press Return | "The agent needs a model", the sentence "No model can answer yet: sign in with `agi login` in a terminal, or start a local model in Ollama or LM Studio, then send your message again." and a button "Sign in". No red bar repeats it | 90 s |
| 3 | Click "Sign in" | A terminal opens at the bottom and runs `agi login` | 10 s |
| 4 | Look at the terminal | A link ending in "/device" and a code. Do not approve it with a real account | 20 s |
| 5 | Run `node scripts/qa/model-server.mjs` in Terminal 1 | Terminal 1 says "Test model ready" | 60 s |
| 6 | Type `QA short` | The words stand in the field | 2 s |
| 7 | Press Return | The answer comes from the test model | 60 s |
| 8 | Open `http://localhost` with your port and `/threads/` with a wrong id and `/x` | The home page; never another thread | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 9 | Loading | Set up AGI-PAUSE | Within 30 seconds a bar above the message box reads "is reconnecting" after the machine name, with "Retry now" | 40 s |
| 10 | Loading | Type `QA short` | The words stand in the box | 2 s |
| 11 | Loading | Press Return | A notice "Not connected: message not sent"; the words stay in the box | 10 s |
| 12 | Loading | Set up AGI-RESUME | It is answered once | 60 s |
| 13 | Loading | Press Return | The message is sent and answered once | 30 s |
| 14 | Repeated press | Press Control C in Terminal 1 | The test model is stopped | 2 s |
| 15 | Repeated press | Type `QA short` | The words stand in the box | 2 s |
| 16 | Repeated press | Press Return | "The agent needs a model" with "Sign in" | 90 s |
| 17 | Repeated press | Rapid-click "Sign in" | One terminal runs `agi login`, and every press shows that same one. More than one is a FAIL | 20 s |
| 18 | Session ends while idle | Set up AGI-SIGNOUT | A bar above the message box reads "This browser was signed out" and "Pair it again to go on. What you typed stays here.", with "Pair again" and no "Reconnect". The page stays | 30 s |
| 19 | Session ends while idle | Click "Sign in" | No command runs in the terminal; the bar above the box reads "This browser was signed out" | 30 s |
| 20 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 21 | Session ends mid-action | Click "Sign in" | The terminal opens and runs `agi login` | 20 s |
| 22 | Session ends mid-action | Set up AGI-SIGNOUT while it waits | The bar reads "This browser was signed out" and the terminal shows nothing new | 30 s |
| 23 | Input limits | Look at the help text | There is no field here; the only control is "Sign in" | 2 s |
| 24 | Empty | Open a new thread while no model runs | "What should we build in code?" and no error before you send | 5 s |
| 25 | Error | Look at the terminal after a failed `agi login` | The terminal says why the sign-in failed, in a sentence | 20 s |
| 26 | Offline | Set up AGI-STOP | Within 30 seconds a bar above the message box reads "is reconnecting", with "Retry now" | 40 s |
| 27 | Offline | Click "Sign in" | No command runs; the bar reads "is reconnecting" | 15 s |
| 28 | Offline | Set up AGI-AGAIN | The bar goes by itself and the page works again | 60 s |
| 29 | Offline | Click "Sign in" | The command runs | 60 s |
| 30 | Refresh | Reload | The help block and the button are still in the thread | 20 s |

### Pass

The thread said in words why nothing answered, "Sign in" ran the command once, and the next message was answered after a model was back.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Add the terminal's last ten lines.

### Reset

1. Close the terminal with "Hide Terminal", start the test model, sign `agi` in or out as it was before, delete the test threads.

## Flow CODE-TL-04: Read links, code, tables, diagrams and plans in an answer

Covers: `panel:agi-code/chat-markdown`, `panel:agi-code/markdown-code-block`, `menu:agi-code/markdown-table`, `panel:agi-code/markdown-details`, `panel:agi-code/markdown-file-link`, `panel:agi-code/markdown-thread-link`, `panel:agi-code/markdown-mermaid-code-block`, `panel:agi-code/mermaid-diagram`, `panel:agi-code/skill-inline-text`, `dialog:agi-code/proposed-plan-card`, `menu:agi-code/open-in-picker`, `panel:agi-code/pierre-entry-icon`

First run: to confirm

### Preconditions and visual anchors

- Start: a new thread in "code".
- State: the test model is running.
- Anchors: the answer area at the left.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA markdown` | The words stand in the field | 2 s |
| 2 | Press Return | A heading, a paragraph with a blue link, two lists and a quote | 30 s |
| 3 | Click the link | The page opens in a new tab and the thread stays | 5 s |
| 4 | Close the new tab | The thread is in front | 3 s |
| 5 | Type `QA table` | The words stand in the field | 2 s |
| 6 | Press Return | A table with "Item", "Count", "Price" and a copy button | 30 s |
| 7 | Click the table's copy button | "Copy as Markdown", "Copy as CSV", "Copy as HTML", "Copy for chat apps", "Copy as PNG" | 3 s |
| 8 | Click "Copy as CSV" | "Copied" | 3 s |
| 9 | Type `QA code` | The words stand in the field | 2 s |
| 10 | Press Return | A code block with "Copy code" and "Wrap lines" | 30 s |
| 11 | Click "Wrap lines" | It reads "Disable line wrap" | 3 s |
| 12 | Type `QA echo [hello.txt](hello.txt)` | The words stand in the field | 2 s |
| 13 | Press Return | A file link with a small file-type icon and "File options for hello.txt" | 30 s |
| 14 | Click "File options for hello.txt" | A menu with "Copy file" | 3 s |
| 15 | Press Escape | The menu closes | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 16 | Loading | Type `QA long` | The words stand in the field | 2 s |
| 17 | Loading | Press Return | Numbered lines start to appear | 10 s |
| 18 | Loading | Look before the end | Lines appear as they are written and the page does not jump | 30 s |
| 19 | Loading | Click the square | The lines stop | 10 s |
| 20 | Loading | Reload | What had arrived is still there | 20 s |
| 21 | Repeated press | Rapid-click "Copy code" | "Copied" once, no error | 3 s |
| 22 | Session ends while idle | Set up AGI-SIGNOUT | A bar above the message box reads "This browser was signed out" and "Pair it again to go on. What you typed stays here.", with "Pair again" and no "Reconnect". The page stays | 30 s |
| 23 | Session ends while idle | Click the file link | No file text that was not read before. Not settled by code: write what opens | 30 s |
| 24 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 25 | Session ends mid-action | Click the table's copy button | The menu with "Copy as Markdown" | 5 s |
| 26 | Session ends mid-action | Set up AGI-SIGNOUT | The bar reads "This browser was signed out" and no text of another thread shows | 30 s |
| 27 | Input limits | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 28 | Input limits | Type `QA echo <script>alert(1)</script>` | The words stand in the box | 2 s |
| 29 | Input limits | Press Return | The answer shows the characters as text; no dialog of the browser opens | 30 s |
| 30 | Input limits | Type `QA echo [x](javascript:alert(1))` | The words stand in the field | 2 s |
| 31 | Input limits | Press Return | A link "x" in the answer | 2 s |
| 32 | Input limits | Click the link | No dialog opens | 10 s |
| 33 | Empty | Type `QA empty` | The words stand in the field | 2 s |
| 34 | Empty | Press Return | An answer that reads "(empty response)" | 30 s |
| 35 | Error | Type `QA echo [gone](missing.txt)` | The words stand in the field | 2 s |
| 36 | Error | Press Return | A file link "gone" | 30 s |
| 37 | Error | Click the link | "The file could not be loaded. It may have been moved or deleted." | 30 s |
| 38 | Offline | Set up AGI-STOP | Within 30 seconds a bar above the message box reads "is reconnecting", with "Retry now" | 40 s |
| 39 | Offline | Click "Copy code" | It still copies, "Copied" | 5 s |
| 40 | Offline | Set up AGI-AGAIN | The bar goes by itself and the page works again | 60 s |
| 41 | Offline | Click the file link | The file opens | 60 s |
| 42 | Refresh | Reload | The formatted answers look the same | 20 s |

### Pass

Each kind of content was readable and its menu did what it said; no text in an answer ran as code.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Add the raw answer copied with "Copy message".

### Reset

1. Delete the test threads and close any new tab or panel.

## Needs more than this Mac

These cannot be produced here. When one shows, write where.

- A subagent: "Open subagent", "Open subagent thread", "Open created thread", "Open chat", "Open parent", "Subagent work", "Refresh", "Workflow started", "Show full script". A request for a secret: "Save securely", "Decline", "Show ". A feedback report, which AGI Code must never show: "Send this report to the T3 team?", "Send", "Don't send".
- A new worktree being made: "Worktree setup", "Details", "Open terminal", "Work locally", "Cancel". Background work: "Background work", "Subagents", "Commands", "Tasks", "Hide", "Open approval", "Open question".
- A long or unusual thread: "Load earlier turns", "Loading earlier turns…", "Load skipped items", "Loading skipped items…", "Automation", "Open original thread", "Open parent thread", "Cut off by a steer". A clone in progress: "Cloning repository", "Cancel", "Retry", "Remove project", "Choose a project".
- A cloud model at its limit: "Copy request for admin", "Cancel auto-resume", "Resume now", "Resume at reset", "Wake now", "Snooze until reset", "Saving...", "Dismiss error". A second machine: "Read-only", "Connect to interact", "Enter code", "Try again".
- Answers the test model cannot give: "Expand diagram", "Show code", "Show diagram", "Retry", "Proposed plan", "Copy to clipboard", "Copied!", "Download as markdown", "Save to workspace", "Collapse plan", "Expand plan", "Workspace path", "View instructions", "Thread on ", "Use template", "Toggle task", "Insight", "Note", "Tip", "Important", "Warning", "Caution", "Run in terminal" (shell code only), "Preview media", "Open diff", "Open in integrated browser", "Download". An editor on this Mac: "Open in editor", "No installed editors found".
- Other words in a thread: "Switch branch" and "Revert repositories too" in the edit dialog, "Project settings" on the project name, "Jump to message: " on the lines at the left, "Show full message" under a long message of yours.
