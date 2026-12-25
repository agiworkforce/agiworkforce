# CLI: saved sessions, history and background runs

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

`agi session`, `agi resume`, `agi fork`, `agi history` and `agi background`. Words were read from the built program 0.0.11 on Linux.

**Set up for this file.** **CLI-LOCAL** is **CLI-HOME** then **CLI-READY** from `cli/install-sign-in-and-chat.md`, then `/exit` and Return. Where `ID` is written, type the id that an earlier step printed.

## Covers

- `command:cli/session`, `command:cli/session-list`, `command:cli/session-pin`, `command:cli/session-unpin`
- `command:cli/session-show`, `command:cli/session-fork`, `command:cli/session-archive`
- `command:cli/session-unarchive`, `command:cli/session-delete`, `command:cli/resume`, `command:cli/fork`
- `command:cli/history`, `command:cli/history-delete`, `command:cli/background`, `command:cli/background-start`
- `command:cli/background-list`, `command:cli/background-logs`, `command:cli/background-stop`
- `command:cli/background-rm`, `command:cli/background-attach`

## Flow CLI-CMD-SESSIONS-01: Saved sessions and history

Covers: `command:cli/session`, `command:cli/session-list`, `command:cli/session-pin`, `command:cli/session-unpin`, `command:cli/session-show`, `command:cli/session-fork`, `command:cli/session-archive`, `command:cli/session-unarchive`, `command:cli/session-delete`, `command:cli/resume`, `command:cli/fork`, `command:cli/history`, `command:cli/history-delete`

First run: to confirm. First run: seen in part on 2026-12-25 (Linux, test model; a script typed the steps and found the quoted words on screen): steps 1, 3 to 12, 15 to 18, 20, 22 to 23, 26 to 28, 31 to 32.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-LOCAL.
- State: No earlier run in this home. Form: `<session-id>`.
- Anchors: the shell prompt in `proj`.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `agi "QA short"` | "Short answer from the test model." | 20 s |
| 2 | Run `agi session list --limit 3` | "Recent sessions:" with a long id, a count of messages, a time and "QA short"; the id is `ID` | 5 s |
| 3 | Run `agi session pin ID` | "Pinned session" with the id | 5 s |
| 4 | Run `agi session list` | The row starts "[Pinned]" | 5 s |
| 5 | Run `agi session unpin ID` | "Unpinned session" with the id | 5 s |
| 6 | Run `agi session show ID` | The messages numbered from 0, with "system", "user" and "assistant" | 5 s |
| 7 | Run `agi session fork ID --at-turn 0 --as qa-fork` | "Forked" the id to 'qa-fork' and "Resume with: agi --resume qa-fork" | 5 s |
| 8 | Run `agi session archive ID` | "Archived" the id and how to bring it back | 5 s |
| 9 | Run `agi session list --archived` | "Archived sessions" with that row | 5 s |
| 10 | Run `agi session unarchive ID` | "Unarchived" the id | 5 s |
| 11 | Run `agi session delete qa-fork --force` | "Deleted 'qa-fork'." | 5 s |
| 12 | Run `agi resume --teleport` | Signed out: "this is part of AGI Cloud, and you are not signed in." and `agi login` | 15 s |
| 13 | Run `agi resume ID` | The chat screen with that conversation | 20 s |
| 14 | Run `agi fork ID` | The chat screen with a copy of it | 20 s |
| 15 | Run `agi history --limit 3` | "On this device:" with your runs, then "Account history unavailable:" and why | 5 s |
| 16 | Run `agi history --cloud` | "Account history unavailable: this is part of AGI Cloud, and you are not signed in." and `agi login` | 5 s |
| 17 | Run `agi history --project abc` | Signed out: "this is part of AGI Cloud, and you are not signed in." and `agi login` | 10 s |
| 18 | Run `agi history delete abc` | "Delete conversation abc from your account?" ending "this cannot be undone. [y/N]" | 10 s |
| 19 | Type `n` | The letter stands after the question | 2 s |
| 20 | Press Return | "Left the conversation in place." | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 21 | Loading | Run `agi session list` | The rows appear within the wait | 5 s |
| 22 | Repeated press | Run `agi session fork ID --at-turn 0 --as qa-fork` | "Forked" once | 5 s |
| 23 | Repeated press | Run `agi session fork ID --at-turn 0 --as qa-fork` | "session 'qa-fork' already exists, use --force to overwrite it or choose a different --as name" | 5 s |
| 24 | Session ends while idle | Not applicable: saved sessions are files on this computer, with no account. | - | - |
| 25 | Session ends mid-action | Not applicable: saved sessions are files on this computer, with no account. | - | - |
| 26 | Input limits | Run `agi session fork ID --at-turn 99 --as qa-two` | "has one turn, so --at-turn can only be 0", and no copy is made | 5 s |
| 27 | Empty | Run `agi session list --archived` | "No archived sessions. `agi session archive <id>` archives one." | 5 s |
| 28 | Error | Run `agi session delete qa-fork` | "Permanently delete session 'qa-fork'? This cannot be undone. [y/N]" | 5 s |
| 29 | Error | Type `n` | The letter stands after the question | 2 s |
| 30 | Error | Press Return | "Aborted. Session 'qa-fork' was not deleted." | 5 s |
| 31 | Error | Run `agi session delete nope --force` | "session 'nope' was not found" | 5 s |
| 32 | Error | Run `agi history delete abc --yes` | Signed out: "this is part of AGI Cloud, and you are not signed in." and `agi login`; `--yes` skips the question, not the sign-in | 5 s |
| 33 | Offline | Not applicable: saved sessions are files on this computer. | - | - |
| 34 | Refresh | Run `agi session list` | The same runs, newest first | 5 s |

### Pass

A session was found, copied, put away, brought back and deleted by its id, and nothing was deleted without a question or `--force`.

### Fail

Take a screenshot of the whole window, and write the step number, the command, the words printed and `echo $?`. Cover any key or secret before sharing the picture.

### Reset

Run `agi session delete qa-fork --force`, then close the window.

## Flow CLI-CMD-BACKGROUND-01: Runs that go on after the terminal closes

Covers: `command:cli/background`, `command:cli/background-start`, `command:cli/background-list`, `command:cli/background-logs`, `command:cli/background-stop`, `command:cli/background-rm`, `command:cli/background-attach`

First run: to confirm. First run: seen in part on 2026-12-25 (Linux, test model; a script typed the steps and found the quoted words on screen): steps 1 to 3, 7 to 9, 13 to 14, 16 to 18.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-LOCAL.
- State: No background run. Forms: `<prompt>`, `<id>`.
- Anchors: the shell prompt in `proj`.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `agi background start "QA long" --model agi-test-model --permission-mode plan` | "Started background run" with an id and three lines: logs, attach, stop | 10 s |
| 2 | Run `agi background list` | A row with the id, "running" and "QA long" | 10 s |
| 3 | Run `agi background stop ID` | "Stopped background run" with the id and "(stopped)" | 5 s |
| 4 | Run `agi background list --json` | A JSON row with "cwd", "id", "prompt", "sessionId" and "state": "stopped" | 10 s |
| 5 | Run `agi background logs ID` | The numbered lines the run wrote before it stopped, or nothing if it had written none | 5 s |
| 6 | Run `agi background attach ID` | The chat screen with that conversation | 20 s |
| 7 | Run `agi background rm ID` | "Removed background run" with the id | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 8 | Loading | Run `agi background start "QA wait"` | "Started background run" at once, long before the answer | 5 s |
| 9 | Repeated press | Run `agi background stop ID` | "Stopped background run" with the id | 5 s |
| 10 | Repeated press | Run `agi background stop ID` | A line that says it is not running; nothing else is stopped | 5 s |
| 11 | Session ends while idle | Not applicable: a run on the test model uses no account. | - | - |
| 12 | Session ends mid-action | Not applicable: a run on the test model uses no account. | - | - |
| 13 | Input limits | Run `agi background start ""` | "the prompt is empty. Write what you want to ask between the quotes" and nothing is started | 5 s |
| 14 | Error | Run `agi background attach nope` | "No background run 'nope'. `agi background list` shows them." | 5 s |
| 15 | Offline | Not applicable: the test model and the runs are on this computer. | - | - |
| 16 | Refresh | Run `agi background list` | The stopped run is still listed by a new run | 10 s |
| 17 | Empty | Run `agi background rm ID` | "Removed background run" with the id | 5 s |
| 18 | Empty | Run `agi background list` | "No background runs. Start one with `agi background start <prompt>`." | 10 s |

### Pass

A run started, was listed, stopped and removed, and an empty prompt started nothing.

### Fail

Take a screenshot of the whole window, and write the step number, the command, the words printed and `echo $?`. Cover any key or secret before sharing the picture.

### Reset

Run `agi background list` and `agi background rm ID` for each row, then close the window.
