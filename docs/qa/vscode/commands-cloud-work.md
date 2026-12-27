# VS Code commands: cloud tasks, schedules, AGI Code sessions and Cloud models

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The commands of the Command Palette about work that runs in AGI Cloud: cloud tasks, schedules, AGI Code sessions and the commands that need a Cloud model. What only a real cloud service can show is in **VSC-CMD-CLOUD-02**. The other commands of the last flow are also in `vscode/commands-editing-and-review.md`, with a Local model.

**Set up for this file.** **VSC-START**, **PALETTE name** and what an agent that may only click can do are in `vscode/chat-view.md`. **VSC-CLOUD** is VSC-START, then "AGI Code: Sign In to AGI Cloud" approved in the browser as `lane-vscode`. A command that is "not offered" in the palette is a button on a row or at the top right of a list; its words show when the pointer rests on it.

## Covers

- `command:vscode/show-cloud-tasks`, `command:vscode/refresh-cloud-tasks`
- `command:vscode/open-cloud-tasks-on-web`, `command:vscode/show-schedules`, `command:vscode/refresh-schedules`
- `command:vscode/open-schedules-on-web`, `command:vscode/open-schedule`, `command:vscode/pause-schedule`
- `command:vscode/resume-schedule`, `command:vscode/run-schedule-now`, `command:vscode/show-schedule-runs`
- `command:vscode/show-work`, `command:vscode/continue-in-cloud`, `command:vscode/open-cloud-task`
- `command:vscode/approve-cloud-task`, `command:vscode/reject-cloud-task`
- `command:vscode/pull-cloud-task-into-workspace`, `command:vscode/open-cloud-code-session`
- `command:vscode/code-review`

## Flow VSC-CMD-CLOUD-01: Cloud tasks and schedules

Covers: `command:vscode/show-cloud-tasks`, `command:vscode/refresh-cloud-tasks`, `command:vscode/open-cloud-tasks-on-web`, `command:vscode/show-schedules`, `command:vscode/refresh-schedules`, `command:vscode/open-schedules-on-web`, `command:vscode/open-schedule`, `command:vscode/pause-schedule`, `command:vscode/resume-schedule`, `command:vscode/run-schedule-now`, `command:vscode/show-schedule-runs`, `command:vscode/show-work`, `command:vscode/continue-in-cloud`

First run: to confirm

### Preconditions and visual anchors

- Start: set up VSC-CLOUD.
- State: One schedule "QA schedule" exists on `lane-vscode`, made in the browser at `localhost:3000/chat/schedules/create`, once a day, with the prompt `QA short`. No cloud task exists.
- Anchors: the Command Palette; the list at the top of the window.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PALETTE `AGI Code: Show Cloud Tasks` | A list "AGI Code, Cloud tasks" with one line "No cloud tasks yet", and at its top right "Refresh cloud tasks" and "Open tasks on web" | 20 s |
| 2 | Press Escape | The list closes | 5 s |
| 3 | Set up PALETTE `AGI Code: Open Cloud Tasks on Web` | The browser opens the tasks of `localhost:3000` | 20 s |
| 4 | Set up PALETTE `AGI Code: Show Schedules` | A list "AGI Code, Schedules" with "QA schedule" and "Active", and at its top right "Refresh schedules" and "Open schedules on web" | 20 s |
| 5 | Hover the line "QA schedule" | Small buttons at its right: "Run now", "Pause this schedule" and "Show recent runs" | 5 s |
| 6 | Click "Pause this schedule" | The list closes and a short note says it is pausing | 20 s |
| 7 | Set up PALETTE `AGI Code: Show Schedules` | "QA schedule" says "Paused", and its buttons are "Resume this schedule" and "Show recent runs" | 20 s |
| 8 | Click "Resume this schedule" | The list closes and a short note says it is resuming | 20 s |
| 9 | Set up PALETTE `AGI Code: Show Schedules` | "QA schedule" says "Active" | 20 s |
| 10 | Click "Show recent runs" | A note `AGI Code: "QA schedule" has not run yet.` and when it is set to run | 20 s |
| 11 | Set up PALETTE `AGI Code: Show Schedules` | The list again | 20 s |
| 12 | Click "Run now" | A question `Run "QA schedule" now?` that says it uses your account's allowance, with "Run it now" | 10 s |
| 13 | Press Escape | The question closes and nothing runs | 5 s |
| 14 | Set up PALETTE `AGI Code: Show Schedules` | The list again | 20 s |
| 15 | Choose "QA schedule" | The browser opens the schedules of `localhost:3000` | 20 s |
| 16 | Set up PALETTE `AGI Code: Open Schedules on Web` | The same page | 20 s |
| 17 | Set up PALETTE `AGI Code: Show Tasks` | A list "AGI Code, Tasks" with the headings "Cloud tasks" and "Schedules" and a line under each | 20 s |
| 18 | Press Escape | The list closes | 5 s |
| 19 | Set up PALETTE `AGI Code: Continue in the Cloud` | A warning "AGI Code: Open a folder whose git remote is on GitHub. The cloud session clones the repository from there." | 15 s |
| 20 | Run `git remote add origin https://github.com/example/qa.git` | The command returns with no words | 2 s |
| 21 | Set up PALETTE `AGI Code: Continue in the Cloud` | A warning "AGI Code: Push main to GitHub first. The cloud session clones it from there." | 15 s |
| 22 | Run `git remote remove origin` | The command returns with no words | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 23 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 24 | Loading | Set up PALETTE `AGI Code: Show Tasks` | An open list with a moving line at its top, then both headings with their lines | 30 s |
| 25 | Loading | Press Escape | The list closes | 5 s |
| 26 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 27 | Repeated press | Set up PALETTE `AGI Code: Show Schedules` | The list opens | 20 s |
| 28 | Repeated press | Double-click "Refresh schedules" at the top right of the list | "QA schedule" is there once | 20 s |
| 29 | Repeated press | Press Escape | The list closes | 5 s |
| 30 | Input limits | Not applicable: no command of this flow has a field on this stack; the field of "AGI Code: Continue in the Cloud" is in VSC-CMD-CLOUD-02. | - | - |
| 31 | Empty | Set up PALETTE `AGI Code: Refresh Cloud Tasks` | The command is not offered. The same holds for "AGI Code: Refresh Schedules", "AGI Code: Open Schedule on Web", "AGI Code: Pause Schedule", "AGI Code: Resume Schedule", "AGI Code: Run Schedule Now" and "AGI Code: Show Schedule Runs" | 5 s |
| 32 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 33 | Error | Set up PALETTE `AGI Code: Show Cloud Tasks` | One line "Cloud tasks could not be loaded" with a reason under it | 30 s |
| 34 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 35 | Error | Click "Cloud tasks could not be loaded" | The list stays open and says "No cloud tasks yet" | 30 s |
| 36 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 37 | Offline | Set up PALETTE `AGI Code: Show Schedules` | One line "Schedules could not be loaded" with "AGI Cloud could not be reached, check your connection", never an empty list | 30 s |
| 38 | Offline | Press Escape | The list closes | 5 s |
| 39 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 40 | Session ends while idle | Set up PALETTE `AGI Code: Show Schedules` | The list opens with "QA schedule" | 20 s |
| 41 | Session ends while idle | Press Escape | The list closes | 5 s |
| 42 | Session ends while idle | Set up SESSION-REVOKED | Nothing changes on screen | 75 s |
| 43 | Session ends mid-action | Set up PALETTE `AGI Code: Show Schedules` | One line that asks to sign in or says the session expired, and no schedule. Write its words | 30 s |
| 44 | Refresh | Set up PALETTE `Developer: Reload Window` | The window is back | 60 s |
| 45 | Refresh | Set up PALETTE `AGI Code: Show Schedules` | The same line as before the reload | 30 s |

### Pass

No cloud session started and no schedule ran; pause and resume were the same on the web.

### Fail

Take a screenshot of the whole VS Code window, and write the step number, the command, what you saw word for word and how long you waited. Add the last lines of Terminal 1.

### Reset

1. Delete "QA schedule" on the web.
2. Run "AGI Code: Sign Out of AGI Cloud", then `pnpm dev:accounts reset lane-vscode`.

## Flow VSC-CMD-CLOUD-02: Needs more than this Mac: cloud tasks and AGI Code sessions

Covers: `command:vscode/open-cloud-task`, `command:vscode/approve-cloud-task`, `command:vscode/reject-cloud-task`, `command:vscode/pull-cloud-task-into-workspace`, `command:vscode/open-cloud-code-session`, `command:vscode/continue-in-cloud`

First run: to confirm

### Preconditions and visual anchors

- Start: set up VSC-CLOUD on a stack with cloud sandboxes, in a clone of a private test repository on GitHub whose branch was pushed. Without both, every step here is BLOCKED.
- State: One cloud task that waits for approval, one that is finished, and one AGI Code session with a branch.
- Anchors: the list "AGI Code, Cloud tasks"; the sheet "Sessions" of the AGI Code view.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PALETTE `AGI Code: Show Cloud Tasks` | The headings "Needs you" and "Done" with a task under each | 30 s |
| 2 | Hover the task under "Needs you" | Two small buttons at its right: "Approve this run" and "Reject this run" | 5 s |
| 3 | Click "Reject this run" | A field that asks for an optional reason | 10 s |
| 4 | Press Escape | The field closes and the task still waits | 5 s |
| 5 | Set up PALETTE `AGI Code: Show Cloud Tasks` | The list again | 30 s |
| 6 | Click "Approve this run" | A question that names the tool and says what it changes cannot be taken back, with "Approve and continue" | 10 s |
| 7 | Press Escape | The question closes and the task still waits | 5 s |
| 8 | Set up PALETTE `AGI Code: Show Cloud Tasks` | The list again | 30 s |
| 9 | Choose the task under "Done" | A list titled with the task's name: its steps, "Result" and "Actions" with "Rename task" and "Open on web" | 20 s |
| 10 | Press Escape | The list closes | 5 s |
| 11 | Click "Sessions" in the AGI Code view | The sheet "Sessions" | 15 s |
| 12 | Click "Cloud" at the top of the sheet | The AGI Code session is listed with its branch | 30 s |
| 13 | Click the row of the AGI Code session | A list titled with its name: "Transcript", and under "Actions" "Continue here", "Open on web" and "Bring the branch in" | 30 s |
| 14 | Choose "Bring the branch in" | A note that the folder is now on that branch. Choosing it again later says how many new commits came from the cloud, or that the folder already has the newest one. After the branch was deleted in the cloud it says "Nothing was changed, because" the branch "was not found in the cloud." | 40 s |
| 15 | Set up PALETTE `AGI Code: Continue in the Cloud` | A field "What should the cloud session do on" and the name of the branch | 20 s |
| 16 | Type `QA short` | The words are in the field | 5 s |
| 17 | Press Return | A question "Continue this work in the cloud on" the repository, with what moves and what stays, and "Continue in the cloud" | 10 s |
| 18 | Press Escape | The question closes and no session starts | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 19 | Loading | Set up PALETTE `AGI Code: Show Cloud Tasks` | A moving line at the top of the list until the tasks are there | 30 s |
| 20 | Repeated press | Double-click "Refresh cloud tasks" at the top right of the list | No task stands twice | 30 s |
| 21 | Repeated press | Press Escape | The list closes | 5 s |
| 22 | Input limits | Set up PALETTE `AGI Code: Continue in the Cloud` | The field opens | 20 s |
| 23 | Input limits | Press Return | The field stays open and says "Describe the task to run." | 5 s |
| 24 | Input limits | Press Escape | The field closes and nothing starts | 5 s |
| 25 | Empty | Set up PALETTE `AGI Code: Open Cloud Task` | The command is not offered. The same holds for "AGI Code: Approve Cloud Task", "AGI Code: Reject Cloud Task", "AGI Code: Pull Cloud Task Into Workspace" and "AGI Code: Open AGI Code Session" | 5 s |
| 26 | Error | Run `git checkout -q - && echo x \| tee -a README.md` | `x`: the folder is back on the branch from before and has a change no commit holds | 2 s |
| 27 | Error | Click the row of the AGI Code session in the sheet "Sessions" | The list with its actions | 30 s |
| 28 | Error | Choose "Bring the branch in" | A question that names `README.md` and says the change can be lost, with "Switch anyway" | 20 s |
| 29 | Error | Press Escape | The branch and the file are unchanged | 5 s |
| 30 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 31 | Offline | Set up PALETTE `AGI Code: Show Cloud Tasks` | "Cloud tasks could not be loaded" with "AGI Cloud could not be reached, check your connection" | 30 s |
| 32 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 33 | Session ends while idle | Set up SESSION-REVOKED | Nothing changes on screen | 75 s |
| 34 | Session ends while idle | Set up PALETTE `AGI Code: Show Cloud Tasks` | One line that asks to sign in or says the session expired. Write its words | 30 s |
| 35 | Session ends mid-action | Set up PALETTE `AGI Code: Continue in the Cloud` | A warning "AGI Code: sign in to AGI Cloud to continue work in the cloud.", or the field and then an error. Write which | 30 s |
| 36 | Refresh | Set up PALETTE `Developer: Reload Window` | The window is back; no cloud session was started | 60 s |

### Pass

Nothing was approved, rejected, started or switched without a question, and no change on this computer was lost.

### Fail

Take a screenshot of the whole VS Code window, and write the step number, the command, what you saw word for word and how long you waited. Add the last lines of Terminal 1.

### Reset

1. Run `git checkout -q .` and go back to the branch from before.
2. Run "AGI Code: Sign Out of AGI Cloud".

## Flow VSC-CMD-CLOUDCODE-01: The commands that need a Cloud model

Covers: `command:vscode/code-review`

First run: to confirm

### Preconditions and visual anchors

- Start: set up VSC-START, signed in with "AGI Code: Sign In to AGI Cloud" as `lane-vscode`, `app.js` open.
- State: "AGI Code: Select Model" was run in a new chat and "Auto" chosen.
- Anchors: the editor with `app.js`; the notes at the bottom right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Drag from the start of line 1 to the end of line 3 of `app.js` | The function `add` is highlighted | 5 s |
| 2 | Set up PALETTE `AGI Code: Fix Issue` | A note "AGI Code: Fix Issues…" with "Cancel", then a tab "AGI Code, Fix Issues" with the test model's answer, because it holds no code to put in the file | 90 s |
| 3 | Set up PALETTE `AGI Code: Code Review` | A note "AGI Code: Running Code Review…" with "Cancel", then one note that says how many issues were found or why the answer could not be read. Write its words | 90 s |
| 4 | Set up PALETTE `AGI Code: Suggest Terminal Command` | A field "Describe what you need…" | 10 s |
| 5 | Type `list files` | The words are in the field | 5 s |
| 6 | Press Return | A list titled "AGI Code, Suggested Commands (AI-generated, verify before running)"; nothing runs | 60 s |
| 7 | Press Escape | The list closes and nothing ran | 5 s |
| 8 | Set up PALETTE `AGI Code: Personalization` | A list "AGI Code, Personalization" with "What should AGI call you?", "What do you do?", "Style", "Technical level", "Formatting", "Length", "Language", "Warmth", "Enthusiasm", "Headers and lists" and "Emoji" | 20 s |
| 9 | Choose "What should AGI call you?" | An empty field at the top of the window | 5 s |
| 10 | Type `QA name` | The words are in the field | 5 s |
| 11 | Press Return | The list is back, and that line says "QA name" | 20 s |
| 12 | Press Escape | The list closes | 5 s |
| 13 | Set up PALETTE `AGI Code: Send Feedback` | The list of three kinds | 10 s |
| 14 | Choose "General Feedback" | The field "Your feedback here…" | 5 s |
| 15 | Type `QA test, please ignore` | The words are in the field | 5 s |
| 16 | Press Return | A list "AGI Code, Send Feedback: Include diagnostics?" with "Yes, include diagnostics" and "No, leave the diagnostics out", which says that your account, the versions, the processor type and the operating system still go | 5 s |
| 17 | Choose "No, leave the diagnostics out" | A note "AGI Code: thanks, your feedback reached the team."; on this stack it stays in the local database | 30 s |
| 18 | Set up PALETTE `AGI Code: Export Diagnostics` | A window to save a file ending in `.json` | 30 s |
| 19 | Press Escape | No file was written and no note says it was | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 20 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 21 | Loading | Set up PALETTE `AGI Code: Code Review` | The note "AGI Code: Running Code Review…" stays until the result | 90 s |
| 22 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 23 | Repeated press | Set up PALETTE `AGI Code: Code Review` | The note "AGI Code: Running Code Review…" | 10 s |
| 24 | Repeated press | Double-click "Cancel" in the note | The note goes away once, with no error | 10 s |
| 25 | Session ends while idle | Set up SESSION-REVOKED | Nothing changes on screen | 75 s |
| 26 | Session ends while idle | Set up PALETTE `AGI Code: Personalization` | A note that asks to sign in to AGI Cloud with "Sign in", or that personalization could not be loaded. Write which | 30 s |
| 27 | Session ends mid-action | Set up PALETTE `AGI Code: Send Feedback` | The list of three kinds | 10 s |
| 28 | Session ends mid-action | Choose "General Feedback" | The field "Your feedback here…" | 5 s |
| 29 | Session ends mid-action | Type `lost?` | The word is in the field | 5 s |
| 30 | Session ends mid-action | Press Return | A list "AGI Code, Send Feedback: Include diagnostics?" with "Yes, include diagnostics" and "No, leave the diagnostics out", which says that your account, the versions, the processor type and the operating system still go | 5 s |
| 31 | Session ends mid-action | Choose "No, leave the diagnostics out" | A note that asks to sign in or says the feedback was not sent; it never says thanks | 30 s |
| 32 | Session ends mid-action | Set up PALETTE `AGI Code: Sign Out of AGI Cloud` | When the report was kept while signed in, a question that signing out deletes it from this computer and that it cannot be recovered, with "Sign out" and "Cancel". When it was kept signed out, no question and the report stays. Write which | 20 s |
| 33 | Session ends mid-action | Choose "Cancel", when asked | You stay signed in and the report is still kept | 5 s |
| 34 | Input limits | Set up PALETTE `AGI Code: Send Feedback` | The list of three kinds | 10 s |
| 35 | Input limits | Choose "Report a Bug" | The field "Your feedback here…" | 5 s |
| 36 | Input limits | Press Return | "Feedback cannot be empty." and the field stays open | 5 s |
| 37 | Input limits | Press Escape | The field closes and nothing is sent | 5 s |
| 38 | Empty | Close the tab `app.js` | No editor is open | 5 s |
| 39 | Empty | Set up PALETTE `AGI Code: Code Review` | The command is not offered without a file | 5 s |
| 40 | Error | Set up PALETTE `AGI Code: Sign In to AGI Cloud` | A code waits; it is approved in the browser as `lane-vscode` | 60 s |
| 41 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 42 | Error | Set up PALETTE `AGI Code: Personalization` | An error "AGI Code: personalization could not be loaded," and a reason | 30 s |
| 43 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 44 | Offline | Set up PALETTE `AGI Code: Personalization` | An error "AGI Code: personalization could not be loaded, AGI Cloud could not be reached, check your connection." | 30 s |
| 45 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 46 | Refresh | Set up PALETTE `Developer: Reload Window` | The account is still signed in | 60 s |
| 47 | Refresh | Set up PALETTE `AGI Code: Personalization` | The line "What should AGI call you?" still says "QA name" | 20 s |
| 48 | Refresh | Press Escape | The list closes | 5 s |

### Pass

No answer changed a file or ran a command by itself, and every failure named what was not done.

### Fail

Take a screenshot of the whole VS Code window, and write the step number, the command, what you saw word for word and how long you waited. Add the last lines of Terminal 1.

### Reset

1. Run "AGI Code: Sign Out of AGI Cloud", and choose "agi-test-model" with "AGI Code: Select Model".
2. `pnpm dev:accounts reset lane-vscode`.
