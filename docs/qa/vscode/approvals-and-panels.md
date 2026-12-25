# VS Code: approvals, questions, plans, @agi and the other panels

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

What asks before it acts: the card "Approval needed", the card "AGI asks" and the plan. Then the tab "Model performance" and Remote Control, and at the end the parts that need more than this Mac: the `@agi` participant in VS Code's own Chat view, and dictation. The chat view itself is in `vscode/chat-view.md`.

**Set up for this file.** **VSC-START**, **PALETTE name** and what an agent that may only click can do are in `vscode/chat-view.md`. `~/agi-qa-vscode/vscode-proj` is the folder under test; run the shell lines of this file in it. **VSC-ASK-FIRST** means: click the mode button under the message box and choose "Ask first".

## Covers

- `panel:vscode/webview-content`, `panel:vscode/model-metrics`, `panel:vscode/index`
- `chat-command:vscode/explain`, `chat-command:vscode/fix`, `chat-command:vscode/refactor`
- `chat-command:vscode/tests`, `chat-command:vscode/docs`, `chat-command:vscode/model`
- `panel:vscode/dictation-capture-page`

## Flow VSC-ASK-01: Answer the card that asks for approval

Covers: `panel:vscode/webview-content`

First run: to confirm

### Preconditions and visual anchors

- Start: the AGI Code view, set up VSC-START, then VSC-ASK-FIRST, window 1280 by 800.
- State: No file `b.txt`. A new chat with the model "agi-test-model".
- Anchors: the mode button "Ask first" under the message box; the file list of VS Code.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA tool write_file {"path":"b.txt","content":"hi"}` in the message box | The words are in the box | 5 s |
| 2 | Press Return | A card "Approval needed" with a question, the words of the call, and at its end the field "Or deny and tell AGI what to do instead, then press Enter" | 40 s |
| 3 | Look | The card's buttons: "Review change", "Allow once", "Allow file writes for session", "Always allow", "Deny" and "Abort turn" | 5 s |
| 4 | Look | No `b.txt` in the file list | 5 s |
| 5 | Click "Review change" | A tab "b.txt: proposed change, edit it to change what is written" with nothing at the left and "hi" at the right | 15 s |
| 6 | Switch to the AGI Code view | The card still waits | 5 s |
| 7 | Click "Deny" | The buttons go away, the card reads "Denied.", the tab with the change closes, and there is no `b.txt` | 20 s |
| 8 | Type `QA tool write_file {"path":"b.txt","content":"hi"}` in the message box | The words are in the box | 5 s |
| 9 | Press Return | A second card "Approval needed" | 40 s |
| 10 | Click "Review change" | The tab with "hi" at the right | 15 s |
| 11 | Type ` there` after "hi" at the right side of that tab | The right side reads "hi there" | 5 s |
| 12 | Click "Allow once" on the card | The card reads "Allowed once.", and `b.txt` is in the file list | 20 s |
| 13 | Run `cat b.txt` | `hi there`: your version was written, not the first one | 2 s |
| 14 | Type `QA tool write_file {"path":"c.txt","content":"hi"}` in the message box | The words are in the box | 5 s |
| 15 | Press Return | A card "Approval needed" | 40 s |
| 16 | Type `Use another name` in the field at the end of the card | The words are in the field | 5 s |
| 17 | Press Return | The card reads "Denied.", and there is no `c.txt` | 30 s |
| 18 | Type `QA tool write_file {"path":"c.txt","content":"hi"}` in the message box | The words are in the box | 5 s |
| 19 | Press Return | A card "Approval needed" | 40 s |
| 20 | Click "Allow file writes for session" | The card reads "Allowed for the rest of this session.", and `c.txt` is in the file list | 20 s |
| 21 | Type `QA tool write_file {"path":"d.txt","content":"hi"}` in the message box | The words are in the box | 5 s |
| 22 | Press Return | `d.txt` is in the file list with no new card | 40 s |
| 23 | Click "New chat", the plus at the top right | "Start a conversation" | 10 s |
| 24 | Type `QA question` in the message box | The words are in the box | 5 s |
| 25 | Press Return | A card "AGI asks" with "Which colour do you want?", the choices "Red", "Blue" and "Green", "Skip" and a field "Other answer, then Enter" | 40 s |
| 26 | Click "Blue" | The card reads "Answered: Blue" | 20 s |
| 27 | Look | A second card asks "How many do you want?" with "One", "Two" and "Skip" | 20 s |
| 28 | Click "One" | The card reads "Answered: One", and an answer follows | 40 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 29 | Loading | Type `QA tool write_file {"path":"e.txt","content":"hi"}` in the message box | The words are in the box | 5 s |
| 30 | Loading | Press Return | The AGI symbol pulses until the card "Approval needed" shows; the message box does not move | 40 s |
| 31 | Repeated press | Rapid-click "Deny" | The card reads "Denied." once, and there is no `e.txt` | 20 s |
| 32 | Session ends while idle | Not applicable: a Local model holds no session, and a card is answered on this computer. | - | - |
| 33 | Session ends mid-action | Not applicable: a Local model holds no session, and a card is answered on this computer. | - | - |
| 34 | Input limits | Type `QA tool write_file {"path":"e.txt","content":"hi"}` in the message box | The words are in the box | 5 s |
| 35 | Input limits | Press Return | A card "Approval needed" | 40 s |
| 36 | Input limits | Paste 2,001 letters `a` in the field at the end of the card | The field holds 2,000 of them | 5 s |
| 37 | Input limits | Clear that field | The grey words are back | 5 s |
| 38 | Empty | Press Return in the empty field at the end of the card | Nothing happens and the card still waits | 5 s |
| 39 | Error | Click "Abort turn" | The card reads "Turn aborted.", "Response stopped." stands below, and there is no `e.txt` | 20 s |
| 40 | Error | Type `QA tool write_file {"path":"e.txt","content":"hi"}` in the message box | The words are in the box | 5 s |
| 41 | Error | Press Return | A card "Approval needed" | 40 s |
| 42 | Error | Run `pkill -STOP -f "agi-qa-vscode/bin/agi app-server"` | The command returns with no words | 2 s |
| 43 | Error | Click "Allow once" on the card | The buttons are greyed out while the answer is on its way | 5 s |
| 44 | Error | Wait | "Your answer was not sent, and AGI is still waiting. Try again." stands on the card and its buttons can be pressed again. A card that stays grey for the whole wait is a fault | 90 s |
| 45 | Error | Run `pkill -CONT -f "agi-qa-vscode/bin/agi app-server"` | The command returns with no words | 2 s |
| 46 | Error | Click "Deny" if the card can be pressed | The card reads "Denied." or "The turn ended before this was answered." Write which, and whether `e.txt` exists | 30 s |
| 47 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 48 | Offline | Type `QA tool write_file {"path":"f.txt","content":"hi"}` in the message box | The words are in the box | 5 s |
| 49 | Offline | Press Return | The card "Approval needed" shows as before: nothing here needs a connection | 40 s |
| 50 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 51 | Refresh | Set up PALETTE `Developer: Reload Window` | No card waits any more, the message says "The previous turn stopped early. You can continue here.", and there is no `f.txt` | 60 s |

### Pass

Nothing was written without an answer that allows it, the edited version was the one written, one press gave one answer, and a denied or aborted step left no file.

### Fail

Take a screenshot of the whole VS Code window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the last lines of Terminal 1.

### Reset

1. Run `git clean -fq` in the folder under test.
2. Choose "Edit and run" in the mode menu and click "New chat".

## Flow VSC-ASK-02: Approve or revise a plan, and the other panels

Covers: `panel:vscode/webview-content`, `panel:vscode/model-metrics`, `panel:vscode/index`

First run: to confirm

### Preconditions and visual anchors

- Start: the AGI Code view, set up VSC-START.
- State: A new chat, the model "agi-test-model". The mode menu reads "Plan": click the mode button and choose "Plan".
- Anchors: the mode button "Plan" under the message box.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA plan` in the message box | The words are in the box | 5 s |
| 2 | Press Return | A card "Plan" with "Look at the files", "Make the change" and "Check the result", a count such as "0/3 complete", and at its end "Approve and auto-accept edits" and "Revise" | 60 s |
| 3 | Click "Open the plan as a document", the small button at the top right of the card | A tab with a heading "Plan" and the three steps, and a button "Revise the Plan with My Notes" at the top right of the editor | 10 s |
| 4 | Switch to the AGI Code view | The card is as before | 5 s |
| 5 | Click "Revise" | A field "What should change in the plan?" with "Send" and "Cancel" | 5 s |
| 6 | Click "Cancel" beside "Send" | The two first buttons are back | 5 s |
| 7 | Click "Approve and auto-accept edits" | The buttons go away, "Go ahead with the plan." stands in the conversation as your message, and an answer follows | 60 s |
| 8 | Set up PALETTE `AGI Code: Model Dashboard` | A tab "Model performance" with "Refresh", "Reset metrics" and a table "Model", "Requests", "Average latency" that has a row for "agi-test-model" | 10 s |
| 9 | Click "Refresh" | The same table is drawn again | 5 s |
| 10 | Click "Reset metrics" | A question "Reset the model dashboard?" that says the counts cannot be recovered, with "Reset" | 5 s |
| 11 | Press Escape | The question closes and the row is still there | 5 s |
| 12 | Click "Reset metrics" | The question again | 5 s |
| 13 | Click "Reset" | "No requests recorded yet. Start chatting to see metrics." and a note "AGI Code: Model metrics reset." | 5 s |
| 14 | Set up PALETTE `AGI Code: Remote Control` | A note "Remote Control is coming soon." and no tab | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 15 | Loading | Type `QA wait` in the message box | The words are in the box | 5 s |
| 16 | Loading | Press Return | The AGI symbol pulses, then the short answer; the plan card above does not move | 25 s |
| 17 | Repeated press | Set up PALETTE `AGI Code: Model Dashboard` | The same tab comes to the front, with a row for the request before; there is no second tab | 10 s |
| 18 | Session ends while idle | Not applicable: plans of a Local model and the numbers in this tab are kept on this computer. | - | - |
| 19 | Session ends mid-action | Not applicable: plans of a Local model and the numbers in this tab are kept on this computer. | - | - |
| 20 | Input limits | Type `QA plan` in the message box | The words are in the box | 5 s |
| 21 | Input limits | Press Return | The card "Plan" with its two buttons | 60 s |
| 22 | Input limits | Click "Revise" | The field "What should change in the plan?" | 5 s |
| 23 | Input limits | Click "Send" | Nothing is sent from the empty field, and the cursor stands in it | 5 s |
| 24 | Input limits | Paste 4,001 letters `a` in that field | The field holds 4,000 of them | 5 s |
| 25 | Empty | Click "Cancel" beside "Send" | The two first buttons are back | 5 s |
| 26 | Error | Set up PALETTE `AGI Code: Revise the Plan with My Notes` | Without the plan document open the command is not offered | 10 s |
| 27 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 28 | Offline | Set up PALETTE `AGI Code: Remote Control` | The same note "Remote Control is coming soon." | 10 s |
| 29 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 30 | Refresh | Set up PALETTE `Developer: Reload Window` | The tab "Model performance" is gone; opened again it still has its rows | 60 s |

### Pass

Nothing was done before the plan was approved, and the numbers were deleted only after the question.

### Fail

Take a screenshot of the whole VS Code window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the last lines of Terminal 1.

### Reset

1. Close the extra tabs without saving.
2. Choose "Edit and run" in the mode menu and click "New chat".

## Flow VSC-ASK-03: Needs more than this Mac: @agi and dictation

Covers: `chat-command:vscode/explain`, `chat-command:vscode/fix`, `chat-command:vscode/refactor`, `chat-command:vscode/tests`, `chat-command:vscode/docs`, `chat-command:vscode/model`, `panel:vscode/dictation-capture-page`

First run: to confirm

### Preconditions and visual anchors

- Start: set up VSC-START, `app.js` open, the function `add` highlighted. The `@agi` steps need VS Code's own Chat view, which works only after a person signed in to GitHub there with a test account; without it they are BLOCKED. The dictation steps need a microphone and a person.
- State: The model of the settings file is "agi-test-model". Nobody is signed in to AGI Cloud.
- Anchors: VS Code's own Chat view (Command Control I); the AGI Code view.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `@agi /` in VS Code's own Chat view | The commands "explain", "fix", "refactor", "tests", "docs" and "model" of "@agi" are listed | 10 s |
| 2 | Type `explain` | The box reads "@agi /explain" | 5 s |
| 3 | Press Return | An answer that starts "Test model answer to:" and names the selected code | 40 s |
| 4 | Type `@agi /fix` | The words are in the box | 5 s |
| 5 | Press Return | An answer that starts "Test model answer to: Find and fix" | 40 s |
| 6 | Type `@agi /refactor` | The words are in the box | 5 s |
| 7 | Press Return | An answer that starts "Test model answer to: Suggest and apply refactoring" | 40 s |
| 8 | Type `@agi /tests` | The words are in the box | 5 s |
| 9 | Press Return | An answer that starts "Test model answer to: Generate unit tests" | 40 s |
| 10 | Type `@agi /docs` | The words are in the box | 5 s |
| 11 | Press Return | An answer that starts "Test model answer to: Generate documentation comments" | 40 s |
| 12 | Type `@agi /model` | The words are in the box | 5 s |
| 13 | Press Return | An answer that starts "Test model answer to: What model are you currently using": the command asks the model, it opens no list | 40 s |
| 14 | Click "New chat" in the AGI Code view | "Start a conversation" | 10 s |
| 15 | Click the model button under the message box | The sheet "Models" | 10 s |
| 16 | Click "Auto" | The button reads "Auto" and a microphone ("Dictate with AGI Cloud") stands left of the send arrow | 10 s |
| 17 | Click the microphone ("Dictate with AGI Cloud") | "Sign in to AGI Cloud before starting dictation." with "Sign in" under the box, and no page opens | 10 s |
| 18 | Set up PALETTE `AGI Code: Sign In to AGI Cloud` | A code waits in the view | 30 s |
| 19 | Click "Approve device" in the browser, signed in as `lane-vscode` | "Device connected." | 20 s |
| 20 | Click the microphone ("Dictate with AGI Cloud") in the AGI Code view | The browser opens a page "Dictate to AGI Code" with the list "Spoken language" on "Detect automatically", "Start recording" and "Cancel"; under the message box stands "Finish recording in your browser." | 20 s |
| 21 | Click "Start recording" | The browser asks for the microphone | 15 s |
| 22 | Click "Allow" in the browser's question | The button reads "Stop and transcribe", and "Recording…" stands below | 10 s |
| 23 | Say "What is five plus six?" | Nothing changes on the page | 5 s |
| 24 | Click "Stop and transcribe" | "Recording sent. Return to your draft in VS Code." | 15 s |
| 25 | Switch to the VS Code window | "What is five plus six?" is in the message box, unsent | 40 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 26 | Loading | Type `@agi /explain` in VS Code's own Chat view | The words are in the box | 5 s |
| 27 | Loading | Press Return | VS Code shows its own waiting line until the answer starts | 40 s |
| 28 | Repeated press | Double-click the microphone in the AGI Code view | The first press opens the page, the second cancels: under the box stands "Dictation was cancelled." or nothing, and the page says "This dictation session ended. Return to VS Code." | 15 s |
| 29 | Session ends while idle | Click the microphone | The page "Dictate to AGI Code" | 20 s |
| 30 | Session ends while idle | Set up SESSION-REVOKED | The page is unchanged | 75 s |
| 31 | Session ends mid-action | Click "Start recording" on the page | The button reads "Stop and transcribe" | 10 s |
| 32 | Session ends mid-action | Click "Stop and transcribe" | Under the message box an error stands instead of a text, and the draft is unchanged. Write its words | 40 s |
| 33 | Input limits | Look | The page stops a recording by itself at its longest time; only a person can wait for it. BLOCKED without one | 5 s |
| 34 | Empty | Set up PALETTE `AGI Code: Sign In to AGI Cloud` | A code waits in the view; a person approves it as `lane-vscode` | 60 s |
| 35 | Error | Click the microphone | The page "Dictate to AGI Code" | 20 s |
| 36 | Error | Click "Cancel" on the page | "Recording cancelled. Return to VS Code.", and under the message box "Dictation was cancelled." | 10 s |
| 37 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 38 | Offline | Click the microphone | The page opens all the same, because it comes from this computer | 20 s |
| 39 | Offline | Click "Cancel" on the page | "Recording cancelled. Return to VS Code." | 10 s |
| 40 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 41 | Refresh | Set up PALETTE `Developer: Reload Window` | No dictation waits, and the words in the message box are kept | 60 s |

### Pass

Every "@agi" command was offered and answered by the test model, and nothing was recorded or sent without a press on the page.

### Fail

Take a screenshot of the whole VS Code window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the last lines of Terminal 1.

### Reset

1. Run "AGI Code: Sign Out of AGI Cloud", clear the message box and choose "agi-test-model".
2. `pnpm dev:accounts reset lane-vscode`.
