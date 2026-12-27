# The working examples on the organisation pages

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

Every control of the drawn consoles and lists on the teams, enterprise, connectors, integrations, security and trust pages. Nothing is sent to anyone.

## Covers

- `panel:web/invite-console`, `panel:web/seat-order`, `panel:web/team-boxes`, `panel:web/policy-console`, `panel:web/audit-console`, `panel:web/export-reader`, `panel:web/lit-console`, `panel:web/connector-thread`, `panel:web/connect-board`, `panel:web/boundary-lanes`, `panel:web/header-check`, `panel:web/claim-ledger`

## Flow PUBLIC-ORGS-01: Work the team page examples

Covers: `panel:web/invite-console`, `panel:web/seat-order`, `panel:web/team-boxes`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/teams` in a private window, 1280 by 800, cookie bar answered, light theme, gate on Normal.
- State: A drawn workspace that sends nothing.
- Anchors: Two seat counters "Standard seat" and "Premium seat", and further down "Invite teammate".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Scroll to "Standard seat" | Standard shows 2 and Premium 0, each with a price "per seat, per month", "2 seats a month" with a total, and the minus of both greyed | 15 s |
| 2 | Click the plus of "Standard seat" (read aloud "One Standard seat more") | 3, "3 seats a month" and a higher total; its minus is usable | 3 s |
| 3 | Click the minus of "Standard seat" (read aloud "One Standard seat fewer") | 2 and the first total | 3 s |
| 4 | Click the plus of "Premium seat" | Premium 1, "3 seats a month", and the Standard minus is usable | 3 s |
| 5 | Click the minus of "Standard seat" | Standard 1, Premium 1, "2 seats a month" | 3 s |
| 6 | Click the minus of "Premium seat" | Nothing happens: it is greyed because two seats are the least | 2 s |
| 7 | Clear the number of "Standard seat" | The field returns to the least it may hold | 3 s |
| 8 | Type `0` | The field and the total stay consistent. Write both | 3 s |
| 9 | Look | "Choose Team seats" and "Enterprise sales" under the total | 2 s |
| 10 | Scroll to "Invite teammate" | "Email address" already holds "r.nakamura@example.com", "Member role", "Create invitation", "Invitations expire after 7 days.", "No pending invitations." and "3 active members" | 5 s |
| 11 | Click "Create invitation" | "r.nakamura@example.com" under "Invitations" with "Member · expires in 7 days", "1 pending invitation", the field empties and "4 seats held: 3 members and 1 invitation. Create one below." | 3 s |
| 12 | Type `qa-mate+clerk_test@example.com` in "Email address" | The field is filled | 2 s |
| 13 | Choose "Viewer role" in the role list (read aloud "Invitation role") | The control reads "Viewer role" | 3 s |
| 14 | Click "Create invitation" | A second line with "Viewer · expires in 7 days" | 3 s |
| 15 | Type `qa-third+clerk_test@example.com` in "Email address" | The field is filled | 2 s |
| 16 | Choose "Admin role" in the role list | "Admin role" | 3 s |
| 17 | Click "Create invitation" | A third line, "6 seats held", and "Create invitation" is greyed | 3 s |
| 18 | Click "Revoke" beside the first line (read aloud "Revoke invitation for r.nakamura@example.com") | The line goes, "5 seats held" and the button is usable | 3 s |
| 19 | Look | Small boxes read "Investor deck", "People with access", "Both sources favour length over forced complexity.", "# or LM Studio, on the same computer", "agi --provider ollama --model <model>", "Everyone else in the workspace can view this project.", "Password length for staff accounts", "agi login anthropic", "agi models scan" | 8 s |
| 20 | Click the moon button ("Switch to dark mode") | The page and the drawn console stay readable | 3 s |
| 21 | Set up PHONE-WIDTH | Counters and console fit 390 wide; the console may scroll inside its frame but the page does not scroll sideways | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 22 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 23 | Loading | Reload | Words first; counters answer once the page has finished | 60 s |
| 24 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 25 | Repeated press | Rapid-click "Create invitation" | One line for "r.nakamura@example.com", not five | 3 s |
| 26 | Session ends while idle | Look | No account is used | 2 s |
| 27 | Session ends mid-action | Look | Everything drawn is forgotten on reload; a session that ends changes nothing | 2 s |
| 28 | Input limits | Reload | The starting workspace | 15 s |
| 29 | Input limits | Clear "Email address" | The field is empty | 2 s |
| 30 | Input limits | Click "Create invitation" | The browser asks for the field; nothing is added | 3 s |
| 31 | Input limits | Type `<b>😀` | The text stands as typed | 2 s |
| 32 | Input limits | Click "Create invitation" | The browser says it is not an email address; nothing is added | 3 s |
| 33 | Input limits | Clear the number of "Premium seat" | The number field reads 0 | 3 s |
| 34 | Input limits | Type `9999999` | The count stops at 999999 seats in all | 3 s |
| 35 | Empty | Reload | "No pending invitations." | 15 s |
| 36 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 37 | Error | Click the plus of "Standard seat" | The number and total go up without the server | 3 s |
| 38 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 39 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 40 | Offline | Click "Create invitation" | The invitation is added offline too | 3 s |
| 41 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 42 | Refresh | Reload | 2 Standard seats, 0 Premium and no invitations | 15 s |

### Pass

The totals follow the counters, the drawn seats follow the invitations, and nothing leaves the page.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, set the window to 1280 by 800, choose light and close the private window.

## Flow PUBLIC-ORGS-02: Work the enterprise and connector examples

Covers: `panel:web/policy-console`, `panel:web/audit-console`, `panel:web/export-reader`, `panel:web/lit-console`, `panel:web/connector-thread`, `panel:web/connect-board`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/enterprise` in a private window, 1280 by 800, cookie bar answered, light theme, gate on Normal.
- State: Drawn consoles that send nothing. Do not press "Send these settings to sales": it opens the mail app.
- Anchors: "Who joins, and in which role" beside a drawn members page, and further down "Workspace policy".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Scroll to "Who joins, and in which role" | Three lines: it, "What each person may administer", "Who leaves"; the first is marked and so is its control in the drawn window | 20 s |
| 2 | Click "What each person may administer" | That line and its control are marked | 2 s |
| 3 | Click "Who leaves" | That line and its control are marked | 2 s |
| 4 | Scroll to "Workspace policy" | "Cloud compute" on, "Default privacy mode" "Cloud", "Public sharing" on, "Memory" on, "Secrets typed into chat" "Redact"; beside it "Members may run it", "Members may publish", "Each member decides", "Starts in Cloud", "Removed before sending" | 5 s |
| 5 | Click the "Cloud compute" switch | Off; "Cloud" reads "Refused for every member" | 3 s |
| 6 | Click the "Cloud compute" switch | On; "Members may run it" | 3 s |
| 7 | Choose "Local" in "Default privacy mode" | "Starts in Local" | 3 s |
| 8 | Choose "Your own keys" | "Starts on your own keys" | 3 s |
| 9 | Choose "Cloud" | "Starts in Cloud" | 3 s |
| 10 | Click the "Public sharing" switch | "Off. No new public links. Existing links stay up until revoked." and "No new ones" | 3 s |
| 11 | Click the "Memory" switch | "Off for every member of this workspace." and "Off for everyone" | 3 s |
| 12 | Choose "Warn" in "Secrets typed into chat" | "The member sees a warning and can still send the message as written." and "Sent after a warning" | 3 s |
| 13 | Choose "Block" | "The message is not sent until the member removes the secret." and "Held until it is taken out" | 3 s |
| 14 | Choose "Redact" | "Removed before sending" | 3 s |
| 15 | Scroll to "Audit trail" | Four example events under "When", "Actor", "Action", "Resource", "Surface", "Outcome" and "Showing the most recent 4. Export to get every matching event." | 5 s |
| 16 | Choose "admin_policy_changed" in "All actions" | Two events | 3 s |
| 17 | Choose "data_exported" | One event, with outcome denied | 3 s |
| 18 | Choose "scim_user_provisioned" | One event, with outcome success | 3 s |
| 19 | Choose "denied" in "All outcomes" | "No example event matches both filters." | 3 s |
| 20 | Choose "All actions" | The denied event | 3 s |
| 21 | Choose "success" in "All outcomes" | Two events | 3 s |
| 22 | Choose "failure" | One event | 3 s |
| 23 | Choose "All outcomes" | Four events again | 3 s |
| 24 | Click "Export JSONL" | The page moves to a table of two events field by field, their raw lines, and a query | 5 s |
| 25 | Click "Save these two rows" | A file starting "agi-audit-" and ending ".jsonl" is downloaded | 10 s |
| 26 | Click the query line | "Copied", then "Copy" | 3 s |
| 27 | Open `http://localhost:3000/connectors` | "Connect your apps to AI chat", and a chat that asks "File the export bug in Linear, high priority." with a line "Waiting for your answer", and the question "Create this issue in Linear?" with "Deny" and "Allow" | 20 s |
| 28 | Click "Allow" | "The issue is in Linear." with "Ask me again" | 3 s |
| 29 | Click "Ask me again" | "Waiting for your answer" and the question | 2 s |
| 30 | Click "Deny" | "Nothing was changed in Linear." with "Ask me again" | 3 s |
| 31 | Click "Ask me again" | Waiting again | 2 s |
| 32 | Click "Allow" | "The issue is in Linear." | 3 s |
| 33 | Open `http://localhost:3000/integrations` | A set of round choices: providers, "Ollama", "LM Studio", "MCP server", the first picked with a command "agi login" and its name | 20 s |
| 34 | Click each provider choice in turn | "your key, billed to you by the provider" and a command "agi login" followed by that provider's short name | 45 s |
| 35 | Click "Ollama" | "on this computer, no account required" and "agi --provider ollama --model <model>" | 3 s |
| 36 | Click "LM Studio" | "agi --provider lmstudio --model <model>" | 3 s |
| 37 | Click "MCP server" | Fields "Name" "my-server" and "Address" "https://example.com/mcp" and "agi mcp add my-server --url https://example.com/mcp" | 3 s |
| 38 | Clear "Name" | The command still says "my-server" | 3 s |
| 39 | Type `QA Tools!` | The command reads "agi mcp add QA-Tools- --url https://example.com/mcp" | 3 s |
| 40 | Click the command line | "Copied", then "Copy" | 3 s |
| 41 | Click the moon button ("Switch to dark mode") | The page and its drawings stay readable | 3 s |
| 42 | Set up PHONE-WIDTH | Choices wrap and the command stays inside its box at 390 wide | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 43 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 44 | Loading | Open `http://localhost:3000/enterprise` | Words first; switches answer once the page has finished | 60 s |
| 45 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 46 | Repeated press | Rapid-click the "Memory" switch | It ends off after five presses, and its line agrees | 3 s |
| 47 | Session ends while idle | Look | No account is used on these pages | 2 s |
| 48 | Session ends mid-action | Look | The consoles forget everything on reload | 2 s |
| 49 | Input limits | Open `http://localhost:3000/integrations` | The choices | 20 s |
| 50 | Input limits | Click "MCP server" | The two fields | 3 s |
| 51 | Input limits | Clear "Address" | The command ends with "https://example.com/mcp" | 3 s |
| 52 | Input limits | Type `a b c` | The command shows "abc": spaces are dropped from the address | 3 s |
| 53 | Input limits | Paste `<b>😀 سلام` in "Name" | The command replaces what is not a letter, digit or dash with dashes; no bold text | 3 s |
| 54 | Empty | Clear "Name" | "my-server" stands in the command | 2 s |
| 55 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 56 | Error | Click "Ollama" | The command changes without the server | 3 s |
| 57 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 58 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 59 | Offline | Click "LM Studio" | The command changes offline too | 3 s |
| 60 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 61 | Refresh | Reload | The first provider is picked again | 15 s |

### Pass

Each switch, list, answer and choice gives the result on its row and nothing is sent.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, set the window to 1280 by 800, choose light, close the private window and move the downloaded file to the Trash.

## Flow PUBLIC-ORGS-03: Read the security and trust pages with their controls

Covers: `panel:web/boundary-lanes`, `panel:web/header-check`, `panel:web/claim-ledger`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/security` in a private window, 1280 by 800, cookie bar answered, light theme, gate on Normal.
- State: Nobody is signed in.
- Anchors: A contents list at the side and the choices "Local", "BYOK", "Cloud".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click each line of the side contents in turn | The page scrolls to that part and the line is marked | 30 s |
| 2 | Click "Local" | The "Local" column of the table "Where data lives" is marked | 3 s |
| 3 | Click "BYOK" | The "BYOK" column is marked | 3 s |
| 4 | Click "Cloud" | The "Cloud" column is marked | 3 s |
| 5 | Open `http://localhost:3000/trust` | A field "Find a claim: encryption, GDPR, backup", the choices "All", "In place", "In part", "Not in place" and a number of "claims"; each claim ends with a date or "At each build" | 20 s |
| 6 | Type `encryption` in "Find a claim" | Only matching claims, with "of" and "claims" counted; under five matches they open by themselves | 3 s |
| 7 | Click a claim's line | Its reason opens or closes | 3 s |
| 8 | Clear the field | All claims are back | 3 s |
| 9 | Click "In place" | Only claims marked so, and the count drops | 3 s |
| 10 | Click "In part" | Only claims in part | 3 s |
| 11 | Click "Not in place" | Only claims not in place | 3 s |
| 12 | Click "All" | Every claim | 3 s |
| 13 | Type `zzqxv` in "Find a claim" | "No claim on this page mentions that." with "Show every claim" and "0 of" a number | 3 s |
| 14 | Click "Show every claim" | The field empties, "All" is picked and every claim is back | 3 s |
| 15 | Scroll to "Run this check now" | "Your browser asks this page for its headers, twice." with five header names and "The nonce, both times", each with a grey bar that does not move, also with reduced motion | 5 s |
| 16 | Click "Run this check now" | "Asking", then "Two answers from localhost:3000/trust", each header with a value or "Not sent by this address", and two different nonces with "Different, as /security says." or "No nonce was sent by this address". Write which | 15 s |
| 17 | Click "Run it again" | The same kind of answer | 15 s |
| 18 | Click the moon button ("Switch to dark mode") | The page stays readable | 3 s |
| 19 | Set up PHONE-WIDTH | On the security page only the chosen column shows at 390 wide, and nothing is cut off | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 20 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 21 | Loading | Click "Run it again" | "Asking" with the button greyed, then the answer | 40 s |
| 22 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 23 | Repeated press | Rapid-click "Run it again" | One check at a time: the button greys while it asks | 15 s |
| 24 | Session ends while idle | Look | No account is used | 2 s |
| 25 | Session ends mid-action | Look | A search or a check keeps nothing, so a session that ends changes nothing | 2 s |
| 26 | Input limits | Paste `<b>😀 سلام` in "Find a claim" | The characters stand as text and no claim matches | 3 s |
| 27 | Input limits | Type `   ` in "Find a claim" | Spaces alone filter nothing | 3 s |
| 28 | Empty | Clear the field | The full list, never an empty page | 3 s |
| 29 | Error | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 30 | Error | Click "Run it again" | "The request did not come back. Check your connection and run it again." | 20 s |
| 31 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 32 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 33 | Offline | Click "In part" | The filter works offline | 3 s |
| 34 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 35 | Refresh | Reload | An empty search, "All" picked and the check not yet run | 15 s |

### Pass

The filters and columns follow the presses and the header check reports what came back.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, set the window to 1280 by 800, choose light and close the private window.
