# CLI: allowance, keys, files, devices and memory

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The commands that read the account of the person who is signed in, and its memory. The commands were run only signed out; what they print signed in comes from the code.

**Set up for this file.** **CLI-CLOUD** is **CLI-HOME** from `cli/install-sign-in-and-chat.md`, then `agi init`, then MODEL-CLOUD (below), `agi models set MODEL-CLOUD --provider agiworkforce`, then `agi login` approved in the browser as `lane-cli`. Where a command says the plan does not include it, write the words and mark the rest BLOCKED. Where `ID` is written, type the id that an earlier step printed. **MODEL-CLOUD**: run `agi models list`, take the first id under Anthropic and write it down; where a step says `MODEL-CLOUD`, type that id.

## Covers

- `command:cli/usage`, `command:cli/plans`, `command:cli/keys`, `command:cli/keys-list`, `command:cli/keys-revoke`
- `command:cli/keys-create`, `command:cli/invite`, `command:cli/library`, `command:cli/library-show`
- `command:cli/library-download`, `command:cli/shares`, `command:cli/shares-revoke`, `command:cli/connectors`
- `command:cli/connectors-disconnect`, `command:cli/export-data`, `command:cli/devices`, `command:cli/memory`
- `command:cli/memory-list`, `command:cli/memory-add`, `command:cli/memory-forget`, `command:cli/memory-edit`
- `command:cli/memory-pin`, `command:cli/memory-unpin`, `command:cli/memory-export`, `command:cli/memory-on`
- `command:cli/memory-off`, `command:cli/memory-status`, `command:cli/memory-never`, `command:cli/memory-import`

## Flow CLI-CMD-ACCOUNT-01: Allowance, keys, files, links and devices

Covers: `command:cli/usage`, `command:cli/plans`, `command:cli/keys`, `command:cli/keys-list`, `command:cli/keys-revoke`, `command:cli/keys-create`, `command:cli/invite`, `command:cli/library`, `command:cli/library-show`, `command:cli/library-download`, `command:cli/shares`, `command:cli/shares-revoke`, `command:cli/connectors`, `command:cli/connectors-disconnect`, `command:cli/export-data`, `command:cli/devices`

First run: to confirm. First run: seen in part on 2026-12-25 (Linux, signed out only; a script typed the steps and found the quoted words on screen): steps 1 to 2, 22.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-CLOUD.
- State: `lane-cli` has one text file in the Library and one shared link. Forms: `<id>`, `<token>`, `<key>`, `<connector>`.
- Anchors: the shell prompt in `proj`; the browser signed in as `lane-cli`.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `agi usage` | "Account usage" and your allowance. Signed out: "Unavailable: this is part of AGI Cloud, and you are not signed in." | 30 s |
| 2 | Run `agi plans` | "Plans" with "Free: everyday models only", "Premium", "Max" and "Ultra: no 5-hour limit" | 5 s |
| 3 | Run `agi keys` | Your keys, or "No API keys on this account." | 30 s |
| 4 | Run `agi keys create` | "Creating an API key needs a fresh sign-in check, which happens in your account settings" and the address | 30 s |
| 5 | Run `agi keys revoke ID` | "Revoke API key" with its name, "Anything still using it stops working, and this cannot be undone." and [y/N]. Answer `n`, see "Left the key active." | 30 s |
| 6 | Run `agi invite` | A link and "Friends who join with this link get" days of Premium free | 30 s |
| 7 | Run `agi invite --json` | The same as JSON | 30 s |
| 8 | Run `agi library --kind image --search qa --limit 5 --offset 0` | "Library, newest first" or "Your Library is empty." | 30 s |
| 9 | Run `agi library show ID` | The text of a text file from the list | 30 s |
| 10 | Run `agi library download ID --out .` | "Saved" and the file | 30 s |
| 11 | Run `agi shares` | "Shared conversation links" or "You have not shared any conversations." | 30 s |
| 12 | Run `agi shares revoke ID` | "Revoke shared link" and "Anyone who has it can no longer open the conversation." and [y/N]. Answer `n`, see "Left the link on." | 30 s |
| 13 | Run `agi connectors` | "Your account's connectors" with each state, or "None connected yet." | 30 s |
| 14 | Run `agi connectors disconnect github` | "Disconnect github from your account?" and [y/N]. Answer `n`, see "Left github connected." | 30 s |
| 15 | Run `agi export-data` | "Your account export is being prepared." or "Your account export is ready.", each with a link that ends in `/settings/privacy`; no file is saved | 30 s |
| 16 | Run `agi devices --json` | Your devices as JSON | 30 s |
| 17 | Run `agi devices` | "Your devices (" and one row each, this computer among them | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 18 | Loading | Run `agi library` | A result within the wait, never a half list | 30 s |
| 19 | Repeated press | Run `agi keys revoke ID` | The question with [y/N] | 30 s |
| 20 | Repeated press | Press Return | "Left the key active.": Return alone is no | 5 s |
| 21 | Session ends while idle | Run `agi logout` | "Logged out from 1 provider." | 20 s |
| 22 | Session ends while idle | Run `agi devices` | "this is part of AGI Cloud, and you are not signed in." and `agi login` | 10 s |
| 23 | Session ends mid-action | Run `agi login` | The link and code; after approval "✓ Authenticated with AGI!" | 120 s |
| 24 | Session ends mid-action | Run `agi keys` | Your keys again, the same as before | 30 s |
| 25 | Input limits | Run `agi library --limit 0` | An empty page or a refusal, never a hang. Write which | 30 s |
| 26 | Empty | Run `agi shares` | "You have not shared any conversations." on an account with none | 20 s |
| 27 | Error | Run `agi library show nope` | An error that says the file is not there; nothing is written | 30 s |
| 28 | Error | Run `agi connectors disconnect nope --yes` | An error that names it, with no question; nothing is disconnected | 30 s |
| 29 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 30 | Offline | Run `agi keys` | "could not reach your AGI account:" and the reason; nothing is changed | 30 s |
| 31 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 32 | Refresh | Run `agi devices` | The same devices as before | 30 s |

### Pass

Each list matched the web app for the same account, and nothing was revoked or disconnected without a question.

### Fail

Take a screenshot of the whole window, and write the step number, the command, the words printed and `echo $?`. Cover any key or secret before sharing the picture.

### Reset

Remove the downloaded file and any `agi-export-` file, then `agi logout` and close the window.

## Flow CLI-CMD-MEMORY-01: What the account remembers

Covers: `command:cli/memory`, `command:cli/memory-list`, `command:cli/memory-add`, `command:cli/memory-forget`, `command:cli/memory-edit`, `command:cli/memory-pin`, `command:cli/memory-unpin`, `command:cli/memory-export`, `command:cli/memory-on`, `command:cli/memory-off`, `command:cli/memory-status`, `command:cli/memory-never`, `command:cli/memory-import`

First run: to confirm. First run: seen in part on 2026-12-25 (Linux, signed out only; a script typed the steps and found the quoted words on screen): steps 19, 22.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-CLOUD.
- State: `lane-cli` holds no memory about QA. Forms: `<memory>`, `<text>`, `<file>`.
- Anchors: the shell prompt in `proj`; the browser signed in as `lane-cli`.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `agi memory status` | "Memory is on: AGI remembers details across conversations on every surface." | 30 s |
| 2 | Run `agi memory add "QA likes tea" --category QA` | "Remembered in your account, on every client." | 30 s |
| 3 | Run `agi memory list` | "memories in" the workspace and "QA likes tea" | 30 s |
| 4 | Run `agi memory pin "QA likes tea"` | "Pinned: this memory is used first." | 30 s |
| 5 | Run `agi memory unpin "QA likes tea"` | "Unpinned." | 30 s |
| 6 | Run `agi memory edit "QA likes tea" "QA likes coffee"` | "Updated in your account, on every client." | 30 s |
| 7 | Run `agi memory export --out memory.json` | "Exported" a count "memories to" the file | 30 s |
| 8 | Run `agi memory forget "QA likes coffee"` | "Forgotten in your account, on every client." | 30 s |
| 9 | Run `agi memory add "QA in a project" --project ID` | Remembered for that project, or why not. Write which | 30 s |
| 10 | Run `agi memory never --add qaword` | "Never remember anything mentioning (1): qaword" | 30 s |
| 11 | Run `agi memory never --remove qaword` | "Nothing is on your never-remember list." | 30 s |
| 12 | Run `agi memory import notes.txt --source qa` | "Imported" a count, or "Nothing new to import:" | 30 s |
| 13 | Run `agi memory off` | "Memory is off: nothing is carried from one conversation to the next on any surface." | 30 s |
| 14 | Run `agi memory on` | "Memory is on:" | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 15 | Loading | Run `agi memory list` | A result within the wait, never a half list | 30 s |
| 16 | Repeated press | Run `agi memory add "QA likes tea"` | "Remembered in your account, on every client." | 30 s |
| 17 | Repeated press | Run `agi memory add "QA likes tea"` | The same text is not stored twice: `agi memory list` shows one | 30 s |
| 18 | Session ends while idle | Run `agi logout` | "Logged out from 1 provider." | 20 s |
| 19 | Session ends while idle | Run `agi memory list` | "this is part of AGI Cloud, and you are not signed in." and `agi login` | 10 s |
| 20 | Session ends mid-action | Run `agi login` | The link and code; after approval "✓ Authenticated with AGI!" | 120 s |
| 21 | Session ends mid-action | Run `agi memory list` | The memories of before, none lost and none added | 30 s |
| 22 | Input limits | Run `agi memory add ""` | "Usage: agi memory add <text>" | 10 s |
| 23 | Error | Run `agi memory forget "nothing like this"` | "No memory 'nothing like this' in your AGI account" | 30 s |
| 24 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 25 | Offline | Run `agi memory add "QA offline"` | "could not reach your AGI account:" and the reason; nothing is changed | 30 s |
| 26 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 27 | Refresh | Run `agi memory list` | The memories as the last step left them | 30 s |
| 28 | Empty | Run `agi memory forget "QA likes tea"` | "Forgotten in your account, on every client." | 30 s |
| 29 | Empty | Run `agi memory list` | "Your AGI account holds no memories in" the workspace, when there were none before this flow | 30 s |

### Pass

Each change was seen in the web app for the same account, and a forgotten memory did not come back.

### Fail

Take a screenshot of the whole window, and write the step number, the command, the words printed and `echo $?`. Cover any key or secret before sharing the picture.

### Reset

Run `agi memory on`, forget what `import` added, run `rm -f memory.json`, then `agi logout`.
