# VS Code: ask a council and follow it

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The two commands of the Command Palette that put a question to a council and follow the last one that was started from the folder. What a council is and how it is set up on the web is in `chat/council-setup.md`, how one runs in `chat/council-run.md`.

**Set up for this file.** **VSC-START**, **PALETTE name** and what an agent that may only click can do are in `vscode/chat-view.md`. `~/agi-qa-vscode/vscode-proj` is the folder under test, with `app.js` and `package.json` committed.

## Covers

- `command:vscode/ask-council`, `command:vscode/follow-council`

## Flow VSC-CMD-COUNCIL-01: Ask a council and follow it from the editor

Covers: `command:vscode/ask-council`, `command:vscode/follow-council`

First run: to confirm

### Preconditions and visual anchors

- Start: set up VSC-START, signed in with "AGI Code: Sign In to AGI Cloud" as `lane-vscode`, `app.js` open.
- State: run `pnpm dev:accounts reset lane-vscode` first; no council was started from this folder. The steps marked **Uses usage** start a real council, which is very high cost: run them only where the run allows it, and mark them BLOCKED otherwise. With the test model a council costs no money and ends with gaps; `QA long` makes each of its answers last about 40 seconds.
- Anchors: the lists and fields at the top of the window; the notes at the bottom right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PALETTE `AGI Code: Follow the Last Council` | A note "AGI Code: no council was started from this workspace. Your chats show the others." | 10 s |
| 2 | Drag from the start of line 1 to the end of line 3 of `app.js` | The function `add` is highlighted | 5 s |
| 3 | Set up PALETTE `AGI Code: Ask a Council` | A note "AGI Code: reading your councils", then a field "Ask a council" with "What should the council work on? Several models answer, review and decide." | 30 s |
| 4 | Type `QA long` | The words are in the field | 2 s |
| 5 | Press Return | A list with "Ask without the selected text" and "Send the selected text with the question", the second with `app.js` and "3 lines" | 5 s |
| 6 | Choose "Send the selected text with the question" | A list "Which council?" with "Default Council", then "Ready-made" with six, then "Your councils" when you saved some; each line says who takes part | 5 s |
| 7 | Choose "Low cost" | A question "Start this council?" that says a council is very high cost, "Usually uses" and "At most", "then it stops", with shares of your week, who takes part, that the answer is saved in your chats, and "What is sent:" with your question and the three lines of `app.js`. No amount of money | 30 s |
| 8 | Click "Cancel" in the question | It closes and nothing was started: no new chat on the web | 5 s |
| 9 | Set up PALETTE `AGI Code: Ask a Council` | The field "Ask a council" | 30 s |
| 10 | Type `QA long` | The words are in the field | 2 s |
| 11 | Press Return | The list about the selected text | 5 s |
| 12 | Choose "Ask without the selected text" | The list "Which council?" | 5 s |
| 13 | Choose "Low cost" | The question, and "What is sent:" holds only `QA long` | 30 s |
| 14 | Click "Start council" | **Uses usage.** A note "AGI Code: council" with "step 1 of 8, planning" and how many agents work; it changes as the council goes on | 60 s |
| 15 | Click "Cancel" on the note | A question "Stop this council?" with "Answers still being written are lost and no final answer is written. What it already used stays used.", "Stop council" and "Let it run" | 5 s |
| 16 | Click "Let it run" | A note that "the council goes on without this window" and how to follow it | 5 s |
| 17 | Set up PALETTE `AGI Code: Follow the Last Council` | The note with the step it is at now, not the first one | 20 s |
| 18 | Wait | A tab beside yours, named after the question, with the answer and "Council report" below it, and a note "AGI Code: your council finished with gaps. Its report says what is missing." with "Open chat". Your cursor stays where it was. A council without gaps says "your council has an answer."; one that could not end, "the council could not finish. Its report says why." | 900 s |
| 19 | Click "Open chat" | The browser with the same question and the same answer | 20 s |

A council that waits says why in a note: "Approve and start" and "Read the plan"; "Raise limit" and "Finish now"; or "Resume"; each with "Stop council". Closing that note leaves it waiting. A Free account reads that Council is part of a plan, with "Upgrade your plan". Text of a file that must not leave this computer is not offered, and a note says so. The selected lines go beside the question: in the chat on the web only your question is your message. A request longer than the question shows ends with how many more characters are sent, and "Read all of it first" opens the whole. When it no longer fits the limit you saw, a note "the limit you saw no longer fits this request, so here is a new estimate." comes before the question is asked again. A start that got no answer twice says "The council may have started, so look in its chat before you ask again." with "Open chat"; the gate cannot reach this, because the chat is saved first. Going on from a council that ended early is not here: use the web, the phone or `agi council resume`.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 20 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 21 | Loading | Set up PALETTE `AGI Code: Follow the Last Council` | The note "AGI Code: council" until the answer opens again; nothing new is started | 60 s |
| 22 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 23 | Repeated press | Set up PALETTE `AGI Code: Ask a Council` | The field "Ask a council" | 30 s |
| 24 | Repeated press | Type `QA long` | The words are in the field | 2 s |
| 25 | Repeated press | Press Return | The list about the selected text | 5 s |
| 26 | Repeated press | Choose "Ask without the selected text" | The list "Which council?" | 5 s |
| 27 | Repeated press | Choose "Low cost" | The question "Start this council?" | 30 s |
| 28 | Repeated press | Double-click "Start council" | **Uses usage.** One council: one new chat on the web | 60 s |
| 29 | Session ends while idle | Set up SESSION-REVOKED | The note goes on until the next reading | 75 s |
| 30 | Session ends while idle | Set up PALETTE `AGI Code: Ask a Council` | An error "AGI Code: Your AGI Cloud session expired. Sign in again to continue." or a note "AGI Code: councils run in AGI Cloud. Sign in to use them." with "Sign in" | 30 s |
| 31 | Session ends mid-action | Set up PALETTE `AGI Code: Sign In to AGI Cloud` | A code waits; it is approved in the browser as `lane-vscode` | 60 s |
| 32 | Session ends mid-action | Set up PALETTE `AGI Code: Follow the Last Council` | The council went on without you: a later step or its answer | 30 s |
| 33 | Input limits | Set up PALETTE `AGI Code: Ask a Council` | The field | 30 s |
| 34 | Input limits | Press Return | The field closes and nothing starts | 5 s |
| 35 | Empty | Press Escape in every list and field of `AGI Code: Ask a Council` | Each closes the way out; nothing is started and no chat is made | 10 s |
| 36 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 37 | Error | Set up PALETTE `AGI Code: Ask a Council` | An error "AGI Code: AGI Cloud could not do this" with the number of the error, or the server's own sentence | 40 s |
| 38 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 39 | Offline | Set up PALETTE `AGI Code: Ask a Council` | An error "AGI Code:" and that the connection failed | 40 s |
| 40 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 41 | Refresh | Set up PALETTE `Developer: Reload Window` | The window | 60 s |
| 42 | Refresh | Set up PALETTE `AGI Code: Follow the Last Council` | The same council as before the reload | 30 s |

### Pass

Nothing was sent before the question was answered with "Start council", everything sent was shown first, and leaving the note did not stop the council.

### Fail

Take a screenshot of the whole VS Code window, and write the step number, the command, what you saw word for word and how long you waited. Add the last lines of Terminal 1.

### Reset

1. Set up GATE-NORMAL. Follow a council that still works, click "Cancel" on the note, then "Stop council".
2. Delete the chats it made on the web, sign out with "AGI Code: Sign Out of AGI Cloud", and run `pnpm dev:accounts reset lane-vscode`.
