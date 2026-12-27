# VS Code commands: account, memory, projects, add-ons, cloud tasks and schedules

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The commands of the Command Palette that open the account, keys, plans and help, and the lists of the account and the folder: memory, projects, artifacts, connectors, skills, plugins, MCP servers, agents, hooks, cloud tasks and schedules. The other commands are in `vscode/commands-editing-and-review.md` and `vscode/commands-sessions-and-context.md`.

**Set up for this file.** **VSC-START**, **PALETTE name** and what an agent that may only click can do are in `vscode/chat-view.md`. **VSC-CLOUD** is VSC-START, then "AGI Code: Sign In to AGI Cloud" approved in the browser as `lane-vscode`. A command that is "not offered" in the palette is a button on a row or at the top right of a list; its words show when the pointer rests on it.

## Covers

- `command:vscode/sign-in`, `command:vscode/sign-out`, `command:vscode/show-account-usage`
- `command:vscode/compare-plans`, `command:vscode/show-tier-status`, `command:vscode/open-upgrade`
- `command:vscode/open-referrals`, `command:vscode/set-api-key`, `command:vscode/clear-api-key`
- `command:vscode/manage-provider-keys`, `command:vscode/sign-in-provider`, `command:vscode/show-token-breakdown`
- `command:vscode/show-subsystem-health`, `command:vscode/open-settings`, `command:vscode/open-agent-config`
- `command:vscode/show-onboarding`, `command:vscode/show-help`, `command:vscode/remote-control`
- `command:vscode/copy-remote-control-link`, `command:vscode/stop-remote-control`, `command:vscode/memory`
- `command:vscode/memory-toggle`, `command:vscode/memory-create`, `command:vscode/memory-refresh`
- `command:vscode/memory-remember-selection`, `command:vscode/memory-edit`, `command:vscode/memory-delete`
- `command:vscode/show-projects`, `command:vscode/create-project`, `command:vscode/refresh-projects`
- `command:vscode/open-projects-on-web`, `command:vscode/open-project`, `command:vscode/use-project-in-chat`
- `command:vscode/clear-active-project`, `command:vscode/delete-project`, `command:vscode/show-artifacts`
- `command:vscode/refresh-artifacts`, `command:vscode/open-artifacts-on-web`, `command:vscode/open-artifact`
- `command:vscode/copy-artifact`, `command:vscode/save-artifact-to-workspace`
- `command:vscode/open-artifact-on-web`, `command:vscode/show-connectors`, `command:vscode/refresh-connectors`
- `command:vscode/manage-connectors`, `command:vscode/show-skills`, `command:vscode/show-plugins`
- `command:vscode/browse-plugin-marketplace`, `command:vscode/show-mcp-servers`, `command:vscode/show-hooks`
- `command:vscode/show-instructions`, `command:vscode/show-agents`

## Flow VSC-CMD-ACCOUNT-01: Account, keys, plans and help

Covers: `command:vscode/sign-in`, `command:vscode/sign-out`, `command:vscode/show-account-usage`, `command:vscode/compare-plans`, `command:vscode/show-tier-status`, `command:vscode/open-upgrade`, `command:vscode/open-referrals`, `command:vscode/set-api-key`, `command:vscode/clear-api-key`, `command:vscode/manage-provider-keys`, `command:vscode/sign-in-provider`, `command:vscode/show-token-breakdown`, `command:vscode/show-subsystem-health`, `command:vscode/open-settings`, `command:vscode/open-agent-config`, `command:vscode/show-onboarding`, `command:vscode/show-help`, `command:vscode/remote-control`, `command:vscode/copy-remote-control-link`, `command:vscode/stop-remote-control`

First run: to confirm

### Preconditions and visual anchors

- Start: set up VSC-START. The browser is signed in at `localhost:3000` as `lane-vscode` (Set up SIGN-IN lane-vscode); the extension is signed out.
- State: No key is stored.
- Anchors: the Command Palette; the notes at the bottom right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PALETTE `AGI Code: Sign In to AGI Cloud` | A note "Signing in…" with "Approve code", a code, "Copy code", "Open the sign-in page" and "Cancel"; the browser opens "Connect a device." with the same code | 30 s |
| 2 | Click "Approve device" in the browser | "Device connected." | 20 s |
| 3 | Switch to the VS Code window | The first note is gone and a note says "Signed in." | 30 s |
| 4 | Set up PALETTE `AGI Code: Account & Usage` | A list "AGI Code, Account & Usage" with the plan in its title, the account's name, "Autonomy: Edit and run", the plan's usage, "Edit your profile on Web", "Sign out of AGI Cloud", "Manage Cloud usage on Web", "Compare plans", "Manage billing & subscription", "AGI settings" and "Reset session counter" | 40 s |
| 5 | Choose "Compare plans" | A list titled "AGI Code, you're on" and the plan, with one line for each plan above it and last "Compare prices and upgrade on Web" | 20 s |
| 6 | Press Escape | The list closes | 5 s |
| 7 | Set up PALETTE `AGI Code: Compare Plans` | The same list | 20 s |
| 8 | Choose "Compare prices and upgrade on Web" | The browser opens the pricing page of `localhost:3000` | 20 s |
| 9 | Switch to the VS Code window | The list is closed | 5 s |
| 10 | Set up PALETTE `AGI Code: Upgrade Your Plan` | The browser opens the pricing page of `localhost:3000`; buy nothing | 20 s |
| 11 | Set up PALETTE `AGI Code: Invite Friends` | The browser opens the referrals page of the settings on `localhost:3000` | 20 s |
| 12 | Set up PALETTE `AGI Code: Set API Key` | A field "AGI Code, Set API Key" that says the key is stored encrypted | 10 s |
| 13 | Type `qa-not-a-real-key` | Dots stand in the field | 5 s |
| 14 | Press Return | A note that the API key is saved, with "Open Chat" | 5 s |
| 15 | Set up PALETTE `AGI Code: Set API Key` | The field is empty and says in grey "(already set, enter new key to replace)" | 5 s |
| 16 | Press Escape | The field closes | 5 s |
| 17 | Set up PALETTE `AGI Code: Clear API Key` | A question "Clear the stored" with the name of the key, and "Clear" | 10 s |
| 18 | Click "Clear" | A note that the API key is cleared | 5 s |
| 19 | Set up PALETTE `AGI Code: Provider API Keys` | A list "AGI Code, Provider API keys" with one line for each provider, each "No key" | 20 s |
| 20 | Choose "DeepSeek" | A field "AGI Code, DeepSeek API key" | 5 s |
| 21 | Press Escape | The list is back and the line still says "No key" | 5 s |
| 22 | Press Escape | The list closes | 5 s |
| 23 | Set up PALETTE `AGI Code: Show Token Breakdown` | A list "Token Usage Breakdown" when a chat ran in this window, else a note "AGI Code: No measured token usage yet this session." | 10 s |
| 24 | Press Escape | No list is open | 5 s |
| 25 | Set up PALETTE `AGI Code: Show Subsystem Health` | A note "AGI Code: all subsystems healthy." | 10 s |
| 26 | Set up PALETTE `AGI Code: Open Settings` | A tab "AGI Code Settings" | 15 s |
| 27 | Set up PALETTE `AGI Code: Open Agent Configuration` | The file `config.toml` opens, and a note says "AGI Code: Opened", a path in `agi-qa-vscode/home`, "Restart the local runtime after changing this file." and "Restart local runtime" | 15 s |
| 28 | Set up PALETTE `AGI Code: Show Getting Started` | The AGI Code view with the card "Getting started" | 15 s |
| 29 | Set up PALETTE `AGI Code: Help` | A list "AGI Code, Help": "Documentation", "Help center", "Keyboard shortcuts", "Service status", "What’s new", "Send feedback", "Export diagnostics" and "Contact support" | 10 s |
| 30 | Choose "Keyboard shortcuts" | VS Code's own page of keys, filtered to "AGI Code" | 10 s |
| 31 | Set up PALETTE `AGI Code: Remote Control` | A note "Remote Control is coming soon." | 10 s |
| 32 | Set up PALETTE `AGI Code: Copy Remote Control Pairing Link` | A note "AGI Code: no pairing is waiting. Start Remote Control to get a new code." | 10 s |
| 33 | Set up PALETTE `AGI Code: Stop Remote Control` | No note and no question, since nothing runs | 5 s |
| 34 | Set up PALETTE `AGI Code: Sign Out of AGI Cloud` | A note "Signed out of AGI Cloud." and no warning about the CLI | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 35 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 36 | Loading | Set up PALETTE `AGI Code: Account & Usage` | Nothing shows for some seconds, then the whole list at once. Write how many seconds | 40 s |
| 37 | Loading | Press Escape | The list closes | 5 s |
| 38 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 39 | Repeated press | Set up PALETTE `AGI Code: Sign In to AGI Cloud` | A note with a code | 30 s |
| 40 | Repeated press | Set up PALETTE `AGI Code: Sign In to AGI Cloud` | A second note "A sign-in is already waiting for approval in your browser." with "Open sign-in page" and "Cancel"; there is still one code | 15 s |
| 41 | Session ends mid-action | Click "Cancel" in the second note | The note with the code goes away, "Sign-in cancelled. The code no longer signs you in." shows, and nobody is signed in | 15 s |
| 42 | Session ends while idle | Set up VSC-CLOUD | A note "Signed in." | 60 s |
| 43 | Session ends while idle | Set up SESSION-REVOKED | Nothing changes on screen | 75 s |
| 44 | Session ends while idle | Set up PALETTE `AGI Code: Account & Usage` | The list offers "Sign in to AGI Cloud" and shows no usage | 40 s |
| 45 | Session ends while idle | Press Escape | The list closes | 5 s |
| 46 | Input limits | Set up PALETTE `AGI Code: Set API Key` | The field opens | 5 s |
| 47 | Input limits | Press Return | The field stays open and says "API key cannot be empty." | 5 s |
| 48 | Input limits | Press Escape | The field closes and nothing is saved | 5 s |
| 49 | Empty | Set up PALETTE `AGI Code: Show Tier Status` | The command is not offered: "AGI Code: Account & Usage" shows the plan | 5 s |
| 50 | Empty | Set up PALETTE `AGI Code: Sign In to a Provider` | The command is not offered: a model that needs a provider's sign-in leads to it | 5 s |
| 51 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 52 | Error | Set up PALETTE `AGI Code: Sign In to AGI Cloud` | An error "Could not start AGI Cloud sign-in. Try again." and no code | 30 s |
| 53 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 54 | Offline | Set up PALETTE `AGI Code: Sign In to AGI Cloud` | An error "Could not start AGI Cloud sign-in: AGI Cloud could not be reached, check your connection." | 30 s |
| 55 | Offline | Set up PALETTE `AGI Code: Compare Plans` | A list "AGI Code, what each plan includes" or the one with your plan in its title: the plans are known without a connection. Write which | 30 s |
| 56 | Offline | Press Escape | The list closes | 5 s |
| 57 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 58 | Refresh | Set up PALETTE `Developer: Reload Window` | The view offers "Sign in" at the top right: nobody is signed in | 60 s |

### Pass

Each command opened what is written, one sign-in gave one code, and after signing out no account name shows.

### Fail

Take a screenshot of the whole VS Code window, and write the step number, the command, what you saw word for word and how long you waited. Add the last lines of Terminal 1.

### Reset

1. Run "AGI Code: Clear API Key".
2. `pnpm dev:accounts reset lane-vscode`.

## Flow VSC-CMD-LISTS-01: Memory, projects, artifacts and connectors

Covers: `command:vscode/memory`, `command:vscode/memory-toggle`, `command:vscode/memory-create`, `command:vscode/memory-refresh`, `command:vscode/memory-remember-selection`, `command:vscode/memory-edit`, `command:vscode/memory-delete`, `command:vscode/show-projects`, `command:vscode/create-project`, `command:vscode/refresh-projects`, `command:vscode/open-projects-on-web`, `command:vscode/open-project`, `command:vscode/use-project-in-chat`, `command:vscode/clear-active-project`, `command:vscode/delete-project`, `command:vscode/show-artifacts`, `command:vscode/refresh-artifacts`, `command:vscode/open-artifacts-on-web`, `command:vscode/open-artifact`, `command:vscode/copy-artifact`, `command:vscode/save-artifact-to-workspace`, `command:vscode/open-artifact-on-web`, `command:vscode/show-connectors`, `command:vscode/refresh-connectors`, `command:vscode/manage-connectors`

First run: to confirm

### Preconditions and visual anchors

- Start: set up VSC-CLOUD, `app.js` open. In the browser, as `lane-vscode`, Set up MAKE-DOC and PUBLISH-PAGE.
- State: No project "QA VS" and no memory "QA likes tea".
- Anchors: the Command Palette; the notes at the bottom right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PALETTE `AGI Code: Memory` | A list "AGI Code, Memory": "Turn account memory off", "Add a memory fact", "List & remove facts", "Never remember…", "Clear account memory", "Add a repository note" and "Open an instruction file" | 10 s |
| 2 | Press Escape | The list closes | 5 s |
| 3 | Set up PALETTE `AGI Code: Turn Memory On or Off` | A note "Memory turned off in your user settings, saved facts stay stored but are not sent." | 10 s |
| 4 | Set up PALETTE `AGI Code: Turn Memory On or Off` | A note "Memory turned on in your user settings, saved facts are included with your turns." | 10 s |
| 5 | Set up PALETTE `AGI Code: Add Memory Fact` | A field "AGI Code, Add Memory Fact" | 20 s |
| 6 | Type `QA likes tea` | The words are in the field | 5 s |
| 7 | Press Return | A note "Saved to your account, on every client." | 20 s |
| 8 | Set up PALETTE `AGI Code: Add Memory Fact` | The field again, empty | 20 s |
| 9 | Type `QA likes tea` | The words are in the field | 5 s |
| 10 | Press Return | A note "That fact is already in your memory." | 20 s |
| 11 | Drag over the word `label` in `app.js` | The word is highlighted | 5 s |
| 12 | Set up PALETTE `AGI Code: Remember This` | The field "AGI Code, Add Memory Fact" holds "label" | 20 s |
| 13 | Press Escape | The field closes and nothing is saved | 5 s |
| 14 | Set up PALETTE `AGI Code: Edit Memory Fact` | A list with "Edit which memory?" and "QA likes tea" | 20 s |
| 15 | Choose "QA likes tea" | A field "AGI Code, Edit Memory Fact" that holds the words | 5 s |
| 16 | Press Command A | The words in the field are highlighted | 5 s |
| 17 | Type `QA likes coffee` | The field holds the new words | 5 s |
| 18 | Press Return | A note "Updated in your account, on every client." | 20 s |
| 19 | Set up PALETTE `AGI Code: Refresh Memory` | No note; the next step shows the fact | 10 s |
| 20 | Set up PALETTE `AGI Code: Delete Memory Fact` | A list with "Delete which memory?" and "QA likes coffee" | 20 s |
| 21 | Choose "QA likes coffee" | A question that says it disappears from the web app, the CLI and mobile too "and cannot be recovered", with "Delete" | 5 s |
| 22 | Click "Delete" | A note "Deleted from your account, on every client." | 20 s |
| 23 | Set up PALETTE `AGI Code: Show Projects` | A list "AGI Code, Projects" with "Open a project…" above it, and at its top right "Refresh projects", "New project" and "Open projects on web" | 20 s |
| 24 | Click "New project" at the top right of the list | The list closes and a field "AGI Code, New Project" opens | 10 s |
| 25 | Type `QA VS` | The name is in the field | 5 s |
| 26 | Press Return | A second field, titled `AGI Code, Instructions for "QA VS"` | 5 s |
| 27 | Type `Answer briefly.` | The words are in the field | 5 s |
| 28 | Press Return | A note `AGI Code: "QA VS" is on your account, on every client.` | 20 s |
| 29 | Set up PALETTE `AGI Code: New Project` | The field "AGI Code, New Project" again | 10 s |
| 30 | Press Escape | The field closes and no second project is made | 5 s |
| 31 | Set up PALETTE `AGI Code: Show Projects` | "QA VS" with "0 files" and "0 chats" | 20 s |
| 32 | Hover the line "QA VS" | Two small buttons at its right: "Use this project in the chat" and "Delete this project" | 5 s |
| 33 | Click "Use this project in the chat" | A note that turns in this workspace now apply "QA VS" and its instructions, and a small card "QA VS" above the message box of the view | 15 s |
| 34 | Set up PALETTE `AGI Code: Stop Using a Project in This Chat` | A note `AGI Code: turns in this workspace no longer use "QA VS".`, and the card is gone | 10 s |
| 35 | Set up PALETTE `AGI Code: Show Projects` | The list again | 20 s |
| 36 | Choose "QA VS" | A list titled "QA VS" with the headings "About", "Knowledge files", "Recent conversations", "Actions" ("Use in this chat") and "Edit" ("Rename", "Description", "Instructions", "Default model"), then "Open on web" and "Delete project" | 20 s |
| 37 | Choose "Rename" | A field "AGI Code, Rename project" that holds "QA VS" | 5 s |
| 38 | Press Escape | The field closes and the name is unchanged | 5 s |
| 39 | Set up PALETTE `AGI Code: Open Projects on Web` | The browser opens the projects of `localhost:3000` with "QA VS" | 20 s |
| 40 | Set up PALETTE `AGI Code: Show Projects` | The list again | 20 s |
| 41 | Click "Delete this project" at the right of "QA VS" | A question `Delete "QA VS"?` that says what is deleted and what is kept, with "Delete project" | 10 s |
| 42 | Click "Delete project" | A note `AGI Code: "QA VS" was deleted from your account.` | 20 s |
| 43 | Set up PALETTE `AGI Code: Show Artifacts` | A list "AGI Code, Artifacts" with "Test document" and "Test page" | 30 s |
| 44 | Choose "Test document" | A tab with the document's words; typing in it changes nothing | 20 s |
| 45 | Set up PALETTE `AGI Code: Show Artifacts` | The list again | 30 s |
| 46 | Click "Copy the content" at the right of "Test document" | A note `AGI Code: copied "Test document".` | 15 s |
| 47 | Set up PALETTE `AGI Code: Show Artifacts` | The list again | 30 s |
| 48 | Click "Save into the workspace" at the right of "Test document" | A window to save a file in the folder under test | 15 s |
| 49 | Press Escape | No file is written | 5 s |
| 50 | Set up PALETTE `AGI Code: Show Artifacts` | The list again | 30 s |
| 51 | Click "Open the published artifact" at the right of "Test page" | The browser opens the shared page of `localhost:3000`; "Test document" has no such button | 20 s |
| 52 | Set up PALETTE `AGI Code: Open Artifacts on Web` | The browser opens the library of `localhost:3000` | 20 s |
| 53 | Set up PALETTE `AGI Code: Show Connectors` | A list "AGI Code, Connectors" with one line, "No connectors yet" | 20 s |
| 54 | Press Escape | The list closes | 5 s |
| 55 | Set up PALETTE `AGI Code: Manage Connectors` | The browser opens the connectors of `localhost:3000` | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 56 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 57 | Loading | Set up PALETTE `AGI Code: Show Projects` | An open list with a moving line at its top, then its rows | 30 s |
| 58 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 59 | Repeated press | Rapid-click "Refresh projects" at the top right of the list | The list reads itself again and no line stands twice | 20 s |
| 60 | Repeated press | Press Escape | The list closes | 5 s |
| 61 | Input limits | Set up PALETTE `AGI Code: New Project` | The field opens | 10 s |
| 62 | Input limits | Press Return | The field stays open and says "A project needs a name." | 5 s |
| 63 | Input limits | Paste 201 letters `a` | "Keep the name under 200 characters." under the field, and Return does nothing | 5 s |
| 64 | Input limits | Press Escape | The field closes and no project is made | 5 s |
| 65 | Input limits | Set up PALETTE `AGI Code: Add Memory Fact` | The field opens | 20 s |
| 66 | Input limits | Paste 20,001 letters `a` | "Content must be 20,000 characters or less" under the field, and Return does nothing | 10 s |
| 67 | Input limits | Press Escape | The field closes and nothing is saved | 5 s |
| 68 | Empty | Set up PALETTE `AGI Code: Delete Memory Fact` | A note "AGI Code: no memories are saved yet." | 20 s |
| 69 | Empty | Set up PALETTE `AGI Code: Refresh Projects` | The command is not offered. The same holds for "AGI Code: Open Project", "AGI Code: Use Project in This Chat", "AGI Code: Delete Project", "AGI Code: Refresh Artifacts", "AGI Code: Open Artifact", "AGI Code: Copy Artifact Content", "AGI Code: Save Artifact into Workspace", "AGI Code: Open Published Artifact" and "AGI Code: Refresh Connectors" | 5 s |
| 70 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 71 | Error | Set up PALETTE `AGI Code: Show Artifacts` | One line "Artifacts could not be loaded" with a reason under it | 30 s |
| 72 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 73 | Error | Click "Artifacts could not be loaded" | The list stays open and shows the artifacts | 30 s |
| 74 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 75 | Offline | Set up PALETTE `AGI Code: Show Connectors` | One line "Connectors could not be loaded" with "AGI Cloud could not be reached, check your connection" | 30 s |
| 76 | Offline | Press Escape | The list closes | 5 s |
| 77 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 78 | Session ends while idle | Set up SESSION-REVOKED | Nothing changes on screen | 75 s |
| 79 | Session ends while idle | Set up PALETTE `AGI Code: Show Projects` | One line, "Sign in to see your projects" or "Projects could not be loaded" with "your AGI Cloud session expired, sign in again". Write which | 30 s |
| 80 | Session ends while idle | Press Escape | The list closes | 5 s |
| 81 | Session ends mid-action | Set up PALETTE `AGI Code: Delete Memory Fact` | A note that asks to sign in to AGI Cloud, never "no memories are saved yet" | 30 s |
| 82 | Refresh | Set up PALETTE `Developer: Reload Window` | The window is back | 60 s |
| 83 | Refresh | Set up PALETTE `AGI Code: Stop Using a Project in This Chat` | A note "AGI Code: no project is applied to turns in this workspace." | 10 s |
| 84 | Refresh | Type `QA long` in the message box | The words are in the box | 5 s |
| 85 | Refresh | Press Return | Numbered lines appear | 30 s |
| 86 | Refresh | Set up PALETTE `AGI Code: Turn Memory On or Off` | The note that memory is off, and a note "AGI Code: This takes effect when 1 running reply has ended. New messages wait until then.", which also names commands that still run in the background; the lines go on to their end | 90 s |
| 87 | Refresh | Set up PALETTE `AGI Code: Turn Memory On or Off` | The note that memory is on, and nothing else | 20 s |

### Pass

The project and the fact made here were seen, changed and removed, each delete after a question, and a failure never looked like an empty list.

### Fail

Take a screenshot of the whole VS Code window, and write the step number, the command, what you saw word for word and how long you waited. Add the last lines of Terminal 1.

### Reset

1. Delete "QA VS" and any QA fact that remains, and the two pages on the web.
2. Run "AGI Code: Sign Out of AGI Cloud".

## Flow VSC-CMD-ADDONS-01: Skills, plugins, MCP servers, agents, hooks and instructions

Covers: `command:vscode/show-skills`, `command:vscode/show-plugins`, `command:vscode/browse-plugin-marketplace`, `command:vscode/show-mcp-servers`, `command:vscode/show-hooks`, `command:vscode/show-instructions`, `command:vscode/show-agents`

First run: to confirm

### Preconditions and visual anchors

- Start: set up VSC-START, signed out.
- State: No skill, plugin, MCP server, agent or hook of your own is in `~/agi-qa-vscode/home`.
- Anchors: the Command Palette; the list at the top of the window.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PALETTE `AGI Code: Show Skills` | A list "AGI Code, Skills" with "Create a skill" and "Install a skill", then the skills that come with the CLI | 20 s |
| 2 | Choose "Create a skill" | A list "AGI Code, New skill" with "Personal" and "This project" | 5 s |
| 3 | Choose "Personal" | A field that asks for a short name in lowercase with hyphens | 5 s |
| 4 | Type `QA Skill` | "Use lowercase letters, digits and hyphens." under the field | 5 s |
| 5 | Press Command A | The words in the field are highlighted | 5 s |
| 6 | Type `qa-skill` | The words under the field go away | 5 s |
| 7 | Press Return | A field "When should AGI use this skill? The model reads this to decide." | 5 s |
| 8 | Type `When a tester asks` | The words are in the field | 5 s |
| 9 | Press Return | The file `SKILL.md` opens with the name and those words | 10 s |
| 10 | Set up PALETTE `AGI Code: Show Skills` | "qa-skill" is in the list with a filled mark and the word "user" | 20 s |
| 11 | Hover the line "qa-skill" | Three small buttons at its right: "Open skill file", "Turn off" and "Remove" | 5 s |
| 12 | Click "Turn off" | The list is back with an empty mark at "qa-skill" | 15 s |
| 13 | Click "Remove" at the right of "qa-skill" | A question "Remove the skill “qa-skill”?" that says it cannot be undone, with "Remove" | 5 s |
| 14 | Click "Remove" | The list is back without "qa-skill" | 15 s |
| 15 | Press Escape | The list closes | 5 s |
| 16 | Set up PALETTE `AGI Code: Show Plugins` | A list "AGI Code, Plugins" with "Browse AGI Cloud Marketplace" and "Install a plugin" | 20 s |
| 17 | Choose "Install a plugin" | A field "A Git URL or a plugin folder on this computer" | 5 s |
| 18 | Press Escape | The list is back and nothing is installed | 5 s |
| 19 | Press Escape | The list closes | 5 s |
| 20 | Set up PALETTE `AGI Code: Show MCP Servers` | A list "AGI Code, MCP servers" with "Add an MCP server" | 20 s |
| 21 | Choose "Add an MCP server" | A field "A name for the server" | 5 s |
| 22 | Type `qa-server` | The name is in the field | 5 s |
| 23 | Press Return | A list "How the server runs": "Local command", "Remote server over HTTP" and "Remote server over SSE" | 5 s |
| 24 | Choose "Local command" | A field "The command that starts the server, with its arguments" | 5 s |
| 25 | Type `node missing.js` | The words are in the field | 5 s |
| 26 | Press Return | A field "Add an environment variable by name, or leave empty to finish" | 5 s |
| 27 | Press Return | A question "Add the MCP server “qa-server”?" that says AGI starts `node missing.js` on this computer, with "Add" | 5 s |
| 28 | Click "Add" | The list is back with "qa-server" | 15 s |
| 29 | Choose "qa-server" | A list "AGI Code, qa-server" with "Server details", "Show tools", "Test connection" and "Remove" | 5 s |
| 30 | Choose "Test connection" | An error "AGI Code: qa-server did not connect" and a reason | 40 s |
| 31 | Set up PALETTE `AGI Code: Show MCP Servers` | "qa-server" is still in the list | 20 s |
| 32 | Click "Remove" at the right of "qa-server" | A question "Remove the MCP server “qa-server”?" with "Remove" | 5 s |
| 33 | Click "Remove" | The list is back without "qa-server" | 15 s |
| 34 | Press Escape | The list closes | 5 s |
| 35 | Set up PALETTE `AGI Code: Show Agents` | A list "AGI Code, Agents" with "Create an agent" | 20 s |
| 36 | Choose "Create an agent" | A list "AGI Code, New agent" with "Personal" and "This project" | 5 s |
| 37 | Choose "Personal" | A field "A short name in lowercase with hyphens, such as release-reviewer" | 5 s |
| 38 | Type `qa-agent` | The name is in the field | 5 s |
| 39 | Press Return | A field "When should work go to this agent? The model reads this to decide." | 5 s |
| 40 | Type `When a tester asks` | The words are in the field | 5 s |
| 41 | Press Return | The file `qa-agent.md` opens with the name and those words | 10 s |
| 42 | Set up PALETTE `AGI Code: Show Agents` | "qa-agent" is in the list with a filled mark, "Personal" and "When a tester asks" | 20 s |
| 43 | Hover the line "qa-agent" | Two small buttons at its right: "Open agent file" and "Remove" | 5 s |
| 44 | Click "Remove" at the right of "qa-agent" | A question "Remove the agent “qa-agent”?" that names its file and says it moves to the Trash, with "Remove" | 5 s |
| 45 | Click "Remove" | The list is back without "qa-agent", and `qa-agent.md` is in the Trash of the Mac | 15 s |
| 46 | Press Escape | The list closes | 5 s |
| 47 | Set up PALETTE `AGI Code: Show Hooks` | A list "AGI Code, Hooks" with "Add a hook" | 20 s |
| 48 | Choose "Add a hook" | A field that asks for the event the hook runs on | 5 s |
| 49 | Press Escape | The list is back and nothing is added | 5 s |
| 50 | Press Escape | The list closes | 5 s |
| 51 | Set up PALETTE `AGI Code: Show Instructions` | A note "The CLI loads no instruction files in this workspace." | 15 s |
| 52 | Run `printf 'Answer briefly.\n' > AGENTS.md` | The command returns with no words | 2 s |
| 53 | Set up PALETTE `AGI Code: Show Instructions` | A list "AGI Code, Instructions" with `AGENTS.md` | 15 s |
| 54 | Choose "AGENTS.md" | The file opens in the editor | 10 s |
| 55 | Set up PALETTE `AGI Code: Browse AGI Cloud Marketplace` | A note "Sign in to browse your AGI Cloud marketplace." with "Sign in" | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 56 | Loading | Set up PALETTE `AGI Code: Restart Local Runtime` | The view says "Checking the developer runtime…" | 30 s |
| 57 | Loading | Set up PALETTE `AGI Code: Show Skills` | A list with a moving line at its top until the skills are there | 40 s |
| 58 | Loading | Press Escape | The list closes | 5 s |
| 59 | Repeated press | Set up PALETTE `AGI Code: Show MCP Servers` | The list opens | 20 s |
| 60 | Repeated press | Double-click "Add an MCP server" | One field "A name for the server" | 5 s |
| 61 | Repeated press | Press Escape | The list is back | 5 s |
| 62 | Input limits | Choose "Add an MCP server" | The field opens | 5 s |
| 63 | Input limits | Press Return | The field stays open and says "The server needs a name." | 5 s |
| 64 | Input limits | Press Escape | The list is back | 5 s |
| 65 | Empty | Press Escape | The list closes | 5 s |
| 66 | Session ends while idle | Set up VSC-CLOUD | A note "Signed in." | 60 s |
| 67 | Session ends while idle | Set up PALETTE `AGI Code: Browse AGI Cloud Marketplace` | A list "AGI Code, AGI Cloud Marketplace" with the plugins of the account, if there are any, and last "Manage marketplace sources" | 30 s |
| 68 | Session ends while idle | Press Escape | The list closes | 5 s |
| 69 | Session ends while idle | Set up SESSION-REVOKED | Nothing changes on screen | 75 s |
| 70 | Session ends mid-action | Set up PALETTE `AGI Code: Browse AGI Cloud Marketplace` | A note that asks to sign in or gives a reason, and no plugin list. Write its words | 30 s |
| 71 | Error | Run `chmod -x ~/agi-qa-vscode/bin/agi` | The command returns with no words | 2 s |
| 72 | Error | Set up PALETTE `AGI Code: Restart Local Runtime` | The box "Developer runtime needs setup" shows in the view | 40 s |
| 73 | Error | Set up PALETTE `AGI Code: Show Hooks` | One line in the list says why the hooks cannot be read; there is no empty list | 30 s |
| 74 | Error | Press Escape | The list closes | 5 s |
| 75 | Error | Set up PALETTE `AGI Code: Show Agents` | One line in the list says why the agents cannot be read; there is no empty list | 30 s |
| 76 | Error | Press Escape | The list closes | 5 s |
| 77 | Error | Run `chmod +x ~/agi-qa-vscode/bin/agi` | The command returns with no words | 2 s |
| 78 | Error | Click "Try again" in the box | The box is gone | 60 s |
| 79 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 80 | Offline | Set up PALETTE `AGI Code: Show Plugins` | The same list: it is read from this computer | 20 s |
| 81 | Offline | Press Escape | The list closes | 5 s |
| 82 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 83 | Refresh | Set up PALETTE `Developer: Reload Window` | The window is back | 60 s |
| 84 | Refresh | Set up PALETTE `AGI Code: Show Skills` | "qa-skill" is not in the list | 30 s |

### Pass

What was made here could be turned off and removed, nothing ran or was installed without a question, and a CLI that cannot run was said in words.

### Fail

Take a screenshot of the whole VS Code window, and write the step number, the command, what you saw word for word and how long you waited. Add the last lines of Terminal 1.

### Reset

1. Run `rm AGENTS.md` in the folder under test.
2. Run "AGI Code: Sign Out of AGI Cloud".
