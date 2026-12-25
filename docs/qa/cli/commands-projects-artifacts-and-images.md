# CLI: projects, artifacts and pictures

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

`agi projects`, `agi artifacts` and `agi image` for the account that is signed in. The commands were run only signed out; what they print signed in comes from the code.

**Set up for this file.** **CLI-CLOUD** is **CLI-HOME** from `cli/install-sign-in-and-chat.md`, then `agi init`, then MODEL-CLOUD (below), `agi models set MODEL-CLOUD --provider agiworkforce`, then `agi login` approved in the browser as `lane-cli`. Where a command says the plan does not include it, write the words and mark the rest BLOCKED. Where `ID` is written, type the id that an earlier step printed. **MODEL-CLOUD**: run `agi models list`, take the first id under Anthropic and write it down; where a step says `MODEL-CLOUD`, type that id.

## Covers

- `command:cli/projects`, `command:cli/projects-list`, `command:cli/projects-recent`, `command:cli/projects-create`
- `command:cli/projects-show`, `command:cli/projects-edit`, `command:cli/projects-link`
- `command:cli/projects-add-file`, `command:cli/projects-delete`, `command:cli/projects-archive`
- `command:cli/artifacts`, `command:cli/artifacts-list`, `command:cli/artifacts-show`, `command:cli/artifacts-open`
- `command:cli/artifacts-publish`, `command:cli/artifacts-published`, `command:cli/artifacts-audience`
- `command:cli/artifacts-unpublish`, `command:cli/image`

## Flow CLI-CMD-PROJECTS-01: Projects

Covers: `command:cli/projects`, `command:cli/projects-list`, `command:cli/projects-recent`, `command:cli/projects-create`, `command:cli/projects-show`, `command:cli/projects-edit`, `command:cli/projects-link`, `command:cli/projects-add-file`, `command:cli/projects-delete`, `command:cli/projects-archive`

First run: to confirm. First run: seen in part on 2026-12-25 (Linux, signed out only; a script typed the steps and found the quoted words on screen): steps 1, 16, 19 to 20.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-CLOUD.
- State: No project named QA. Forms: `<project>`, `<name>`, `<path>`.
- Anchors: the shell prompt in `proj`; the browser signed in as `lane-cli`.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `agi projects recent --limit 5` | "Recent project folders", one numbered row and "Start a session in one with: agi -C <folder>" | 10 s |
| 2 | Run `agi projects create QA --description test` | "Created 'QA' in your account (" and an id | 30 s |
| 3 | Run `agi projects list` | A row with the id and "QA" with "test" under it | 30 s |
| 4 | Run `agi projects list --json` | The same projects as JSON | 30 s |
| 5 | Run `agi projects show QA` | The id and name, the description, "Instructions: none", "Knowledge files: none" and the `agi history --project` line | 30 s |
| 6 | Run `agi projects edit QA --instructions "Answer briefly."` | "Updated project" and its id | 30 s |
| 7 | Run `agi projects link QA` | The folder "is linked to the account project 'QA'." | 30 s |
| 8 | Run `agi projects add-file QA notes.txt` | A receipt naming `notes.txt` and "QA" | 60 s |
| 9 | Run `agi projects archive QA` | That it is archived; `list` marks it "[archived]" | 30 s |
| 10 | Run `agi projects archive QA --undo` | That it is back | 30 s |
| 11 | Run `agi projects delete QA` | A question naming QA that says it cannot be undone, and [y/N]. Answer `y`, see "Deleted project 'QA'" | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 12 | Loading | Run `agi projects list` | A result within the wait | 30 s |
| 13 | Repeated press | Run `agi projects create QA --description test` | "Created 'QA' in your account (" | 30 s |
| 14 | Repeated press | Run `agi projects create QA --description test` | A second project of that name with another id, or a refusal. Write which | 30 s |
| 15 | Session ends while idle | Run `agi logout` | "Logged out from 1 provider." | 20 s |
| 16 | Session ends while idle | Run `agi projects list` | "this is part of AGI Cloud, and you are not signed in." and `agi login` | 10 s |
| 17 | Session ends mid-action | Run `agi login` | The link and code; after approval "✓ Authenticated with AGI!" | 120 s |
| 18 | Session ends mid-action | Run `agi projects list` | The projects of before | 30 s |
| 19 | Input limits | Run `agi projects edit QA` | "Nothing to change: pass --name, --description or --instructions." | 20 s |
| 20 | Input limits | Run `agi projects create "  "` | "A project needs a name" | 10 s |
| 21 | Empty | Run `agi projects list` | "No projects in your AGI account." on an account with none | 30 s |
| 22 | Error | Run `agi projects show nope` | "No project 'nope' in your AGI account" | 30 s |
| 23 | Error | Run `agi projects delete nope --yes` | "No project 'nope' in your AGI account" | 30 s |
| 24 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 25 | Offline | Run `agi projects list` | "could not reach your AGI account:" and the reason; nothing is changed | 30 s |
| 26 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 27 | Refresh | Run `agi projects list` | The projects as the last step left them | 30 s |

### Pass

Each change was seen in the web app, and the project was deleted only after a question that names it.

### Fail

Take a screenshot of the whole window, and write the step number, the command, the words printed and `echo $?`. Cover any key or secret before sharing the picture.

### Reset

Delete every project named QA, then `agi logout`.

## Flow CLI-CMD-ARTIFACTS-01: Artifacts

Covers: `command:cli/artifacts`, `command:cli/artifacts-list`, `command:cli/artifacts-show`, `command:cli/artifacts-open`, `command:cli/artifacts-publish`, `command:cli/artifacts-published`, `command:cli/artifacts-audience`, `command:cli/artifacts-unpublish`

First run: to confirm. First run: seen in part on 2026-12-25 (Linux, signed out only; a script typed the steps and found the quoted words on screen): steps 14.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-CLOUD.
- State: `lane-cli` has one artifact, not published. Forms: `<id>`, `<audience>`.
- Anchors: the shell prompt in `proj`; the browser signed in as `lane-cli`.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `agi artifacts list --limit 5` | Rows with id, title and kind, or "No artifacts in your AGI account yet." | 30 s |
| 2 | Run `agi artifacts list --project ID` | Only that project's artifacts | 30 s |
| 3 | Run `agi artifacts show ID --out art.txt` | A line naming the file written | 30 s |
| 4 | Run `agi artifacts show ID --copy` | "Copied" the title "to the clipboard." | 30 s |
| 5 | Run `agi artifacts show ID --open` | The file opens in the default program | 30 s |
| 6 | Run `agi artifacts open ID --chat` | "Opened" or "Open it yourself:" and an address | 30 s |
| 7 | Run `agi artifacts publish ID --audience workspace` | "Published" the title "at" an address "(opens for" who | 30 s |
| 8 | Run `agi artifacts published` | A row with the artifact and its link, or "Nothing is published from this account." | 30 s |
| 9 | Run `agi artifacts audience ID public` | "can now be opened by" who | 30 s |
| 10 | Run `agi artifacts unpublish ID` | "Unpublish artifact" and "This cannot be undone." and [y/N]. Answer `y`, see "Its share link no longer resolves." | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 11 | Loading | Run `agi artifacts list` | A result within the wait | 30 s |
| 12 | Repeated press | Run `agi artifacts publish ID --audience workspace` | The same address as before, not a second page. Write which | 30 s |
| 13 | Session ends while idle | Run `agi logout` | "Logged out from 1 provider." | 20 s |
| 14 | Session ends while idle | Run `agi artifacts list` | "this is part of AGI Cloud, and you are not signed in." and `agi login` | 10 s |
| 15 | Session ends mid-action | Run `agi login` | The link and code; after approval "✓ Authenticated with AGI!" | 120 s |
| 16 | Session ends mid-action | Run `agi artifacts published` | What was published before is still published | 30 s |
| 17 | Input limits | Run `agi artifacts publish ID --audience nobody` | "Audience must be public or workspace, not nobody" | 20 s |
| 18 | Empty | Run `agi artifacts list --project ID` | For a project with none: "No artifacts in your AGI account yet." | 30 s |
| 19 | Error | Run `agi artifacts show nope` | A line that names the missing artifact; no file is written | 20 s |
| 20 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 21 | Offline | Run `agi artifacts list` | "could not reach your AGI account:" and the reason; nothing is changed | 30 s |
| 22 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 23 | Refresh | Run `agi artifacts published` | The same rows from a new run | 30 s |

### Pass

The page opened only for the audience named, and was taken down only after a question.

### Fail

Take a screenshot of the whole window, and write the step number, the command, the words printed and `echo $?`. Cover any key or secret before sharing the picture.

### Reset

Run `agi artifacts unpublish ID` and `rm -f art.txt`, then `agi logout`.

## Flow CLI-CMD-IMAGE-01: Pictures

Covers: `command:cli/image`

First run: to confirm. First run: seen in part on 2026-12-25 (Linux, signed out only; a script typed the steps and found the quoted words on screen): steps 5, 7 to 8, 12, 16 to 18.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-CLOUD.
- State: No picture made in this home. Form: `<prompt>`.
- Anchors: the shell prompt in `proj`.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `agi image "a blue square" --aspect 1:1 --size 1024x1024 --quality standard --count 1 --out qa.png` | The path of the saved picture and a summary | 120 s |
| 2 | Run `agi image --list-models` | The picture models, or "Your account's catalogue publishes no image models." | 30 s |
| 3 | Run `agi image "a blue square" --transparent --model ID` | A saved picture, or why this model cannot | 120 s |
| 4 | Run `agi image --save-defaults --aspect 16:9` | That the defaults are saved | 30 s |
| 5 | Run `agi image --last` | "No image on this device yet." and your saved defaults on a new home; after a picture, what it was made with | 5 s |
| 6 | Run `agi image --again` | "Prompt:" and a new saved picture | 120 s |
| 7 | Run `agi image --retry` | The failed picture tried again, or "There is no earlier image on this device to retry yet." | 120 s |
| 8 | Run `agi image --clear-defaults` | "Cleared your saved image defaults." | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 9 | Loading | Run `agi image "a blue square" --out qa2.png` | Nothing is half written: the path prints when the picture is saved | 120 s |
| 10 | Repeated press | Run `agi image --again` | One new file for one run | 120 s |
| 11 | Session ends while idle | Run `agi logout` | "Logged out from 1 provider." | 20 s |
| 12 | Session ends while idle | Run `agi image "a blue square" --out no.png` | "this is part of AGI Cloud, and you are not signed in." and `agi login` | 10 s |
| 13 | Session ends mid-action | Run `agi login` | The link and code; after approval "✓ Authenticated with AGI!" | 120 s |
| 14 | Session ends mid-action | Run `agi image "a blue square" --out qa3.png` | The run starts | 10 s |
| 15 | Session ends mid-action | Press Control C | "Stopping the image. Press Ctrl-C again to quit without waiting." | 10 s |
| 16 | Input limits | Run `agi image` | "An image needs a prompt: agi image \"a red bicycle\"" | 5 s |
| 17 | Empty | Run `agi image --again` | "There is no earlier image on this device to reuse yet." on a new home | 5 s |
| 18 | Error | Run `agi image --save-defaults` | "Nothing to save: add the settings to remember, such as --aspect 16:9 or --quality hd." | 5 s |
| 19 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 20 | Offline | Run `agi image "a blue square" --out no.png` | "could not reach your AGI account:" and the reason; nothing is changed | 30 s |
| 21 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 22 | Refresh | Run `agi image --last` | The last picture and the saved defaults | 10 s |

### Pass

Each run saved one whole picture or none, and said where.

### Fail

Take a screenshot of the whole window, and write the step number, the command, the words printed and `echo $?`. Cover any key or secret before sharing the picture.

### Reset

Run `rm -f qa.png qa2.png qa3.png no.png`, then `agi logout`.
