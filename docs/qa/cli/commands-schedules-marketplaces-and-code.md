# CLI: schedules, marketplaces and cloud Code

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

What the account runs or keeps in the cloud: schedules, marketplaces, Code sessions and councils. The commands were run only signed out; what they print signed in comes from the code.

**Set up for this file.** **CLI-CLOUD** is **CLI-HOME** from `cli/install-sign-in-and-chat.md`, then `agi init`, then MODEL-CLOUD (below), `agi models set MODEL-CLOUD --provider agiworkforce`, then `agi login` approved in the browser as `lane-cli`. Where a command says the plan does not include it, write the words and mark the rest BLOCKED. Where `ID` is written, type the id that an earlier step printed. **MODEL-CLOUD**: run `agi models list`, take the first id under Anthropic and write it down; where a step says `MODEL-CLOUD`, type that id.

## Covers

- `command:cli/schedules`, `command:cli/schedules-list`, `command:cli/schedules-create`
- `command:cli/schedules-delete`, `command:cli/schedules-edit`, `command:cli/schedules-pause`
- `command:cli/schedules-resume`, `command:cli/schedules-run`, `command:cli/schedules-runs`
- `command:cli/schedules-approve`, `command:cli/schedules-deny`, `command:cli/schedules-triggers`
- `command:cli/schedules-triggers-list`, `command:cli/schedules-triggers-add`, `command:cli/schedules-triggers-pause`
- `command:cli/schedules-triggers-resume`, `command:cli/schedules-triggers-watch`
- `command:cli/schedules-triggers-remove`, `command:cli/marketplace`, `command:cli/marketplace-add`
- `command:cli/marketplace-sources`, `command:cli/marketplace-remove`, `command:cli/marketplace-browse`
- `command:cli/marketplace-get`, `command:cli/marketplace-show`, `command:cli/marketplace-recommend`
- `command:cli/marketplace-search`, `command:cli/code`, `command:cli/code-start`, `command:cli/code-handoff`
- `command:cli/code-list`, `command:cli/code-show`, `command:cli/code-open`, `command:cli/code-approvals`
- `command:cli/code-approve`, `command:cli/code-reject`, `command:cli/council`

## Flow CLI-CMD-SCHEDULES-01: Schedules and what starts them

Covers: `command:cli/schedules`, `command:cli/schedules-list`, `command:cli/schedules-create`, `command:cli/schedules-delete`, `command:cli/schedules-edit`, `command:cli/schedules-pause`, `command:cli/schedules-resume`, `command:cli/schedules-run`, `command:cli/schedules-runs`, `command:cli/schedules-approve`, `command:cli/schedules-deny`, `command:cli/schedules-triggers`, `command:cli/schedules-triggers-list`, `command:cli/schedules-triggers-add`, `command:cli/schedules-triggers-pause`, `command:cli/schedules-triggers-resume`, `command:cli/schedules-triggers-watch`, `command:cli/schedules-triggers-remove`

First run: to confirm. First run: seen in part on 2026-12-25 (Linux, signed out only; a script typed the steps and found the quoted words on screen): steps 21.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-CLOUD.
- State: No schedule named QA. Forms: `<schedule>`, `<trigger>`, `<id>`.
- Anchors: the shell prompt in `proj`; the browser signed in as `lane-cli`.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `agi schedules list --limit 5 --offset 0` | Schedules, or "No schedules in this account. Create one with `agi schedules create`." | 30 s |
| 2 | Run `agi schedules create --name QA --schedule "0 9 * * *" --prompt "QA short" --timezone UTC --description test --paused` | A row with an id, "QA" and its status, then its times | 30 s |
| 3 | Run `agi schedules edit ID --name QA2` | The row now named "QA2" | 30 s |
| 4 | Run `agi schedules pause ID` | The row with a paused status | 30 s |
| 5 | Run `agi schedules resume ID` | The row active, with "next:" and a time | 30 s |
| 6 | Run `agi schedules run ID` | A run row with "started" and how long it took. When the network fails during the run: the reason, then "the run may have started: check `agi schedules runs ID` before you run it again" | 180 s |
| 7 | Run `agi schedules runs ID --limit 5` | That run, or "This schedule has not run yet." | 30 s |
| 8 | Run `agi schedules approve ID --run ID` | With nothing waiting: "is not waiting for approval" | 30 s |
| 9 | Run `agi schedules deny ID` | "No run of this schedule is waiting for approval" | 30 s |
| 10 | Run `agi schedules triggers list ID` | "No event triggers on this schedule. Add one with" | 30 s |
| 11 | Run `agi schedules triggers add ID --source github --event push --name qa --debounce 60` | The new trigger and "Endpoint:" with an address, or why the source is not connected | 30 s |
| 12 | Run `agi schedules triggers pause ID` | The trigger shown paused | 30 s |
| 13 | Run `agi schedules triggers resume ID` | The trigger shown active | 30 s |
| 14 | Run `agi schedules triggers remove ID --yes` | "Deleted trigger" with its id | 30 s |
| 15 | Run `agi schedules delete ID` | "Delete schedule" and "This cannot be undone." and [y/N]. Answer `y` | 30 s |
| 16 | Run `agi schedules triggers watch <trigger>` | BLOCKED: it registers a Gmail watch on a real mailbox. With one it shows the trigger again with the watch registered | 60 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 17 | Loading | Run `agi schedules list` | A result within the wait | 30 s |
| 18 | Repeated press | Run `agi schedules pause ID` | The row with a paused status | 30 s |
| 19 | Repeated press | Run `agi schedules pause ID` | Still one paused row, no error | 30 s |
| 20 | Session ends while idle | Run `agi logout` | "Logged out from 1 provider." | 20 s |
| 21 | Session ends while idle | Run `agi schedules list` | "this is part of AGI Cloud, and you are not signed in." and `agi login` | 10 s |
| 22 | Session ends mid-action | Run `agi login` | The link and code; after approval "✓ Authenticated with AGI!" | 120 s |
| 23 | Session ends mid-action | Run `agi schedules list` | The schedules of before | 30 s |
| 24 | Input limits | Run `agi schedules edit ID` | "Nothing to change: pass --name, --description, --prompt, --model, --schedule or --timezone." | 20 s |
| 25 | Empty | Run `agi schedules list` | "No schedules in this account. Create one with `agi schedules create`." on an account with none | 30 s |
| 26 | Error | Run `agi schedules run nope` | "No schedule named 'nope' in this account" | 30 s |
| 27 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 28 | Offline | Run `agi schedules list` | "could not reach the schedules API:" and the reason | 30 s |
| 29 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 30 | Refresh | Run `agi schedules list` | The schedules as the last step left them | 30 s |

### Pass

The schedule ran once when asked, showed that run, and was deleted only after a question.

### Fail

Take a screenshot of the whole window, and write the step number, the command, the words printed and `echo $?`. Cover any key or secret before sharing the picture.

### Reset

Delete the schedule QA2 if it is still there, then `agi logout`.

## Flow CLI-CMD-MARKET-01: Marketplaces of the account

Covers: `command:cli/marketplace`, `command:cli/marketplace-add`, `command:cli/marketplace-sources`, `command:cli/marketplace-remove`, `command:cli/marketplace-browse`, `command:cli/marketplace-get`, `command:cli/marketplace-show`, `command:cli/marketplace-recommend`, `command:cli/marketplace-search`

First run: to confirm. First run: seen in part on 2026-12-25 (Linux, signed out only; a script typed the steps and found the quoted words on screen): steps 12.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-CLOUD.
- State: No marketplace on the account. Forms: `<query>`, `<source>`, `<repository-url>`.
- Anchors: the shell prompt in `proj`.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `agi marketplace add https://github.com/OWNER/REPO --ref main --name qa` | The marketplace added, from a public repository you own | 60 s |
| 2 | Run `agi marketplace sources` | "Marketplaces on your account (1)", or "No marketplaces added to your account." | 30 s |
| 3 | Run `agi marketplace browse qa` | The plugins it offers | 30 s |
| 4 | Run `agi marketplace search qa` | Plugins that match, or that none does | 30 s |
| 5 | Run `agi marketplace recommend` | Plugins that fit this folder, or that none does | 30 s |
| 6 | Run `agi marketplace show PLUGIN@qa` | What it adds, the connections and permissions it asks for | 30 s |
| 7 | Run `agi marketplace get PLUGIN@qa` | What was installed | 60 s |
| 8 | Run `agi marketplace remove ID` | "Removed that marketplace from your account." | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 9 | Loading | Run `agi marketplace browse qa` | A result within the wait | 30 s |
| 10 | Repeated press | Run `agi marketplace add https://github.com/OWNER/REPO --ref main --name qa` | Added once: `agi marketplace sources` shows one row | 60 s |
| 11 | Session ends while idle | Run `agi logout` | "Logged out from 1 provider." | 20 s |
| 12 | Session ends while idle | Run `agi marketplace sources` | "this is part of AGI Cloud, and you are not signed in." and `agi login` | 10 s |
| 13 | Session ends mid-action | Run `agi login` | The link and code; after approval "✓ Authenticated with AGI!" | 120 s |
| 14 | Session ends mid-action | Run `agi marketplace sources` | The marketplaces of before | 30 s |
| 15 | Input limits | Run `agi marketplace add not-an-address` | An error that says what an address looks like; nothing is added | 20 s |
| 16 | Empty | Run `agi marketplace search zzzz` | "No plugin on your account's marketplaces matches "zzzz"." | 30 s |
| 17 | Error | Run `agi marketplace remove nope` | "No marketplace on your account matches that name." | 30 s |
| 18 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 19 | Offline | Run `agi marketplace sources` | "could not reach your AGI account:" and the reason; nothing is changed | 30 s |
| 20 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 21 | Refresh | Run `agi marketplace sources` | The same list from a new run | 30 s |

### Pass

A plugin was installed only after its page said what it adds and asks for.

### Fail

Take a screenshot of the whole window, and write the step number, the command, the words printed and `echo $?`. Cover any key or secret before sharing the picture.

### Reset

Remove the marketplace and the plugin, then `agi logout`.

## Flow CLI-CMD-CODE-01: Cloud Code sessions

Covers: `command:cli/code`, `command:cli/code-start`, `command:cli/code-handoff`, `command:cli/code-list`, `command:cli/code-show`, `command:cli/code-open`, `command:cli/code-approvals`, `command:cli/code-approve`, `command:cli/code-reject`

First run: to confirm. First run: seen in part on 2026-12-25 (Linux, signed out only; a script typed the steps and found the quoted words on screen): steps 14, 17.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-CLOUD, in a checkout whose origin is a GitHub repository you own.
- State: No open cloud Code session. Forms: `<task>`, `<session>`.
- Anchors: the shell prompt; the browser signed in as `lane-cli`.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `agi code list --status archived` | "No archived cloud Code sessions." or a list | 30 s |
| 2 | Run `agi code list --json` | A JSON list | 30 s |
| 3 | Run `agi code start "Add a line to the README" --model MODEL-CLOUD` | From a GitHub checkout, a review of what moves to the cloud and "Start the cloud session?". Answer `n`, see "Nothing was started." | 30 s |
| 4 | Run `agi code handoff ID --yes` | The session is continued in the cloud with its pushed branch | 300 s |
| 5 | Run `agi code show ID` | Where it works and what each turn did | 30 s |
| 6 | Run `agi code open ID` | "Opened" an address, or the link to open | 30 s |
| 7 | Run `agi code approvals` | Waiting steps with "Answer with `agi code approve <handle>` or `agi code reject <handle>`.", or "No cloud Code session is waiting for an approval." | 30 s |
| 8 | Run `agi code approve ID` | That the step was approved | 30 s |
| 9 | Run `agi code reject ID` | That the step was rejected | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 10 | Loading | Run `agi code list` | A result within the wait | 30 s |
| 11 | Repeated press | Run `agi code start "Add a line to the README"` | The review and the question "Start the cloud session?" | 30 s |
| 12 | Repeated press | Press Return | "Nothing was started.": Return alone is no | 5 s |
| 13 | Session ends while idle | Run `agi logout` | "Logged out from 1 provider." | 20 s |
| 14 | Session ends while idle | Run `agi code list` | "this is part of AGI Cloud, and you are not signed in." and `agi login` | 10 s |
| 15 | Session ends mid-action | Run `agi login` | The link and code; after approval "✓ Authenticated with AGI!" | 120 s |
| 16 | Session ends mid-action | Run `agi code list` | The sessions of before | 30 s |
| 17 | Input limits | Run `agi code list --status nope` | "invalid value 'nope' for '--status <STATUS>'" and the values that work | 5 s |
| 18 | Empty | Run `agi code list --status closed` | "No closed cloud Code sessions." on an account with none | 30 s |
| 19 | Error | Run `agi code show nope` | An error that says there is no such session | 30 s |
| 20 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 21 | Offline | Run `agi code list` | "could not reach your AGI account:" and the reason; nothing is changed | 30 s |
| 22 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 23 | Refresh | Run `agi code list --json` | The same sessions from a new run | 30 s |

### Pass

Nothing moved to the cloud before the review was answered, and each step was approved or refused by its own handle.

### Fail

Take a screenshot of the whole window, and write the step number, the command, the words printed and `echo $?`. Cover any key or secret before sharing the picture.

### Reset

Close the sessions made on the web at `/code`, then `agi logout`.

## Flow CLI-CMD-COUNCIL-01: A council from the terminal

Covers: `command:cli/council`

First run: to confirm.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-CLOUD. The steps marked **uses usage** start a real council, which is very high cost: run them only where the run allows it, and mark them BLOCKED otherwise.
- State: Council is released for the account. Forms: `<question>`, `<run>`. `ID` is the id printed after "Started council".
- Anchors: the shell prompt in `proj`; the browser signed in as `lane-cli`.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `agi council "Is a week seven days?"` | "Default Council", one row for each seat with its model, "Very high cost", "Usually:" and "At most" with a share of your week or credits, never money, then "Start this council?". Where Council is not open for the account, the reason in words | 30 s |
| 2 | Press Return | "Nothing was started.": Return alone is no | 5 s |
| 3 | Run `agi council "Is a week seven days?" --starter low-cost --yes` | **Uses usage.** "Started council" with an id, then "Planning (step 1 of 8)" and a line for each agent that starts or ends | 60 s |
| 4 | Press Control C | "The council keeps running in your account." with the commands that follow and stop it | 5 s |
| 5 | Run `agi council follow ID` | The council as it is now, then its answer, "Council: Finished" or "Council: Finished with gaps", "Used:" and "Saved in your chats:" with an address | 1800 s |
| 6 | Open the address of step 5 in the browser | The same question and answer in a chat | 30 s |
| 7 | Run `agi council follow ID --json` | One JSON object with "ok", "url" and "run" | 30 s |
| 8 | Run `agi council "Is a year 365 days?" --starter low-cost --yes` | **Uses usage.** "Started council" with another id | 60 s |
| 9 | Press Control C | "The council keeps running in your account." | 5 s |
| 10 | Run `agi council stop ID` | "Stop this council?" and what is lost. Answer `y`, see "The council is stopping." or "Stopped the council." | 30 s |
| 11 | Run `agi council resume ID` with the id of step 3 | "Go on from this council? It uses more, and if it reaches a new answer, that replaces the one in the chat for good." A council without gaps says it "has ended and has nothing left to go on with." | 30 s |
| 12 | Press Return | "The answer stays as it is.": Return alone is no | 5 s |
| 13 | Run `agi council resume ID --yes` with the same id | **Uses usage.** "Going on from its finished results as council" with a new id, then the steps it does again | 60 s |
| 14 | Press Control C | "The council keeps running in your account." with the new id | 5 s |
| 15 | Run `agi council stop ID --yes` with the new id | "The council is stopping." or "Stopped the council." The chat on the web still has the answer of step 5 | 30 s |

A start that got no answer says "The council may have started, so look in its chat before you ask again:" with the address of the chat, and ends with the reason. Going on from a council that has no answer yet asks nothing.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 16 | Loading | Run `agi council "Is a week seven days?"` | The seats and the usage within the wait, then "Start this council?" | 30 s |
| 17 | Repeated press | Press Return | "Nothing was started." | 5 s |
| 18 | Repeated press | Run `agi council follow ID` | The same council as before; no second one starts | 30 s |
| 19 | Input limits | Run `echo "Is a week seven days?" \| agi council` | The seats and the usage, then "Nothing was started: this run cannot ask first. Re-run with --yes to start the council." | 30 s |
| 20 | Input limits | Run `echo "An hour has sixty minutes." \| agi council "Is this right?" --stdin` | The seats and the usage, "Goes along with your question: 26 characters from standard input.", then "Nothing was started: this run cannot ask first." | 30 s |
| 21 | Input limits | Run `echo "An hour has sixty minutes." \| agi council "Is this right?"` | The same without "Goes along with your question": without `--stdin` standard input is left alone | 30 s |
| 22 | Input limits | Run `echo \| agi council resume ID` with the id of step 3 | "The council was not continued: this run cannot ask first." and that a new answer replaces the one in the chat for good | 30 s |
| 23 | Empty | Run `agi council` and give no question | "A council needs a question: agi council "your question"" | 5 s |
| 24 | Empty | Run `agi council "Is a week seven days?" --saved nope` | "You have no saved councils." or "You have no saved council with this name." with the names you have | 30 s |
| 25 | Error | Run `agi council follow nope` | "That is not a council id." | 5 s |
| 26 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 27 | Offline | Run `agi council "Is a week seven days?"` | "could not reach your AGI account:" and the reason; nothing is started | 30 s |
| 28 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 29 | Refresh | Run `agi council follow ID` | The same answer and report from a new run | 30 s |
| 30 | Session ends while idle | Run `agi logout` | "Logged out from 1 provider." | 20 s |
| 31 | Session ends while idle | Run `agi council follow ID` | "this is part of AGI Cloud, and you are not signed in." and `agi login` | 10 s |
| 32 | Session ends mid-action | Run `agi login` | The link and code; after approval "✓ Authenticated with AGI!" | 120 s |
| 33 | Session ends mid-action | Run `agi council follow ID` | The council of before, with its answer | 30 s |

### Pass

Nothing started and no answer was replaced before a yes, leaving did not stop the council, and the answer in the terminal is the one in the chat.

### Fail

Take a screenshot of the whole window, and write the step number, the command, the words printed and `echo $?`. Cover any key or secret before sharing the picture.

### Reset

Stop a council that still works with `agi council stop ID --yes`, then `agi logout`.
