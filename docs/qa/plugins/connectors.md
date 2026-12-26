# Connectors

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The public connector pages, the MCP server directory, and Connectors inside Settings, Plugins. The local stack has no connector account of its own. The two Todoist flows connect a real one; what needs still more is in the last flow.

## Covers

- `web:/connectors`
- `web:/connectors/mcp-directory`
- `web:/connectors/mcp-directory/[...id]`
- `web:/settings/connections`
- `panel:web/connectors-overview`
- `panel:web/directory-record-card`
- `settings:web/connectors`
- `panel:web/use-connectors-settings-adapter`
- `panel:web/connector-detail-view`
- `panel:web/connector-consent-summary`
- `panel:web/connector-health-dashboard`
- `dialog:web/connector-consent`
- `panel:web/connector-input-request-form`
- `panel:web/connector-account-summary`
- `panel:web/connector-api-key-form`
- `panel:web/connector-capabilities-panel`
- `dialog:web/tool-permissions-panel`
- `panel:web/withheld-connector-tools`
- `panel:web/connector-call-log`
- `outside:google/consent`

## Set up for this file

**The Todoist flows leave this Mac and go to the company Todoist (todoist.com and ai.todoist.net).** They are for a person, or for an agent that a person watches from the first step to the last. They never run with a private account: only with the test account below. No other flow in this file leaves the Mac.

- **TODOIST-ACCOUNT**, made once by a person. At `https://todoist.com` sign up for a free account with an address made only for tests. Give it no real name, task, calendar, contact or payment method, and add one task named `QA seed task`. Keep the password with the other test secrets, never in this repository or a run folder.
- **TODOIST-SIGNED-IN.** Before a flow, in the same browser, open `https://app.todoist.com` and see that it shows the test account and only tasks that start with "QA". Any other task or name means the wrong account: stop and ask.
- A tool is called from a chat with the test model, so what Todoist returns stays on this Mac.

## Flow CONNECTORS-PUBLIC-01: Browse the public directory

Covers: `web:/connectors`, `web:/connectors/mcp-directory`, `web:/connectors/mcp-directory/[...id]`, `web:/settings/connections`, `panel:web/connectors-overview`, `panel:web/directory-record-card`

First run: to confirm

### Preconditions and visual anchors

- Start: a new private window, account `none`, window 1280 by 800, gate on Normal.
- State: the directory lists at least one card. When it says "0 connectors", write steps 8 to 21 as BLOCKED.
- Anchors: the heading "Connect your apps to AI chat"; under it "Sign in to see connectors", "Create an account" and "Browse the MCP directory".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/connectors` | "Some apps connect today. More connectors are coming soon.", "Apps you can connect today", and below it "What a connected app can do." | 20 s |
| 2 | Scroll to "If your app is not listed" | Links "MCP server directory", "integrations page" and "tool permissions", a field "Search the directory" with "Name, publisher or tool", and "Search" | 2 s |
| 3 | Click the field "Search the directory" | The cursor blinks in it | 1 s |
| 4 | Type `git` | The word stands in the field | 1 s |
| 5 | Click "Search" | The page "MCP server directory" with `git` in its search box and a line `Matching "git".` with "Clear filters" | 20 s |
| 6 | Click "Clear filters" | The line is gone and the search box is empty | 10 s |
| 7 | Look at the top of the page | "Sign in to see connectors", "Create an account" and "About the MCP registry" (it leads outside; do not click it); under "Browse the directory." a count such as "12 connectors" | 5 s |
| 8 | Look at one card | A name, one or two lines of text, the publisher, a badge ("First-party", "Official", "Verified" or "Community") and, when known, a tool count | 3 s |
| 9 | Look under the search box | The list "Category" shows "All", and a row of category chips starts with "All" | 3 s |
| 10 | Click the second chip after the search box | A line `In ` and that category's name, "Clear filters", and only cards of that category | 10 s |
| 11 | Click "Clear filters" | All cards again | 10 s |
| 12 | Click "Show Community listings" | A note that begins "Community listings have passed automated checks only." with "Back to checked connectors" | 15 s |
| 13 | Click "Back to checked connectors" | The note "This list is short because only connectors we have checked by hand are listed by default." | 15 s |
| 14 | Click the name on the first card | A page with that name and "About this connector.", a table "The record" and "Listed tools." | 20 s |
| 15 | Look at the table | Rows "Publisher", "Author", "Listed from", "Sign-in at the provider", "Endpoint host", "Version", "Documentation", "Website", "Source", "Support", "Privacy policy" and "Index refreshed"; a missing value reads "Not provided" | 3 s |
| 16 | Click "Back to the directory" | The directory again | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 17 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 18 | Loading | Reload | The old page stays until the new one comes; no broken half page | 20 s |
| 19 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 20 | Repeated press | Rapid-click "Search" | One results page; the gate's page counts no request that changes something | 15 s |
| 21 | Input limits | Open `http://localhost:3000/connectors/mcp-directory?q=%20%20` | The full list with no "Matching" line: spaces are not a search | 20 s |
| 22 | Input limits | Open `http://localhost:3000/connectors/mcp-directory?q=%3Cb%3E%F0%9F%98%80` | `Matching "<b>😀".` with the tag shown as text, and "0 connectors" | 20 s |
| 23 | Empty | Look under the search box | "No indexed connector matches that search yet." | 3 s |
| 24 | Error | Open `http://localhost:3000/connectors/mcp-directory/qa-no-such-server` | The not-found page, not a broken page | 20 s |
| 25 | Session ends while idle | Open `http://localhost:3000/settings/connections` | "Your connections live in settings", "Sign in to see your connections" and "Browse the MCP directory": nothing of an account is shown | 20 s |
| 26 | Session ends mid-action | Not applicable: these pages are for a visitor who is not signed in, so there is no session to end. | - | - |
| 27 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 28 | Offline | Reload | Chrome's page saying the site cannot be reached | 30 s |
| 29 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 30 | Refresh | Reload | The same page as in step 25 | 20 s |

### Pass

Every page opened signed out, search and categories narrowed the list and could be cleared, and no account data showed.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the address, the window size and how long you waited.

### Reset

1. Close the private window. Set the gate to Normal.

## Flow CONNECTORS-PANE-02: The connector list in Settings

Covers: `settings:web/connectors`, `panel:web/use-connectors-settings-adapter`, `panel:web/connector-detail-view`, `panel:web/connector-consent-summary`, `panel:web/connector-health-dashboard`

First run: to confirm

### Preconditions and visual anchors

- Start: signed in as `premium` (Set up SIGN-IN premium), window 1280 by 800, gate on Normal.
- State: no connector is connected. "Slack" reads "Coming soon".
- Anchors: the Settings window on "Plugins"; a box "Filter your plugins"; chips "All", "Connectors", "Skills" with "Connectors" selected; buttons "Browse plugins" and "Add" at the top right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/settings/connectors` | Settings opens on "Plugins" with "Connectors, skills and plugins that bundle them, in one list." and only connector rows under "Not active" | 30 s |
| 2 | Click "Filter your plugins" | The cursor blinks in it | 1 s |
| 3 | Type `Slack` | Only rows that match stay; the row "Slack" reads "Coming soon" on the right | 2 s |
| 4 | Click the name "Slack" | The page of "Slack" with "Back" at the top, a lock with "Coming soon" instead of "Connect", and "This connector is coming soon." | 15 s |
| 5 | Scroll to "Before you connect" | A list of warnings with "agent permissions" and "acceptable use" at its end | 3 s |
| 6 | Look below it | "Connector health", "From your recent calls. A connector whose recent calls all failed pauses before retrying.", "Refresh", and "No connector calls in the last hour." | 10 s |
| 7 | Click "Refresh" | The same empty line; no new error | 10 s |
| 8 | Click the chain-link button ("Copy link Slack") at the top right | Nothing moves on screen | 2 s |
| 9 | Click "Back" | The list of connectors again | 5 s |
| 10 | Click "Browse plugins" | A view titled "Browse plugins" with an arrow back ("Plugins") and the connector catalogue with "Search connectors" | 20 s |
| 11 | Look at the toolbar | "Filter by" and, for a plan that may connect, no "Upgrade" button; a card of a connector that is not released shows a lock and "Coming soon" | 5 s |
| 12 | Click the arrow ("Plugins") | The list again | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 13 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 14 | Loading | Reload | The list comes after the wait; "Nothing here yet" never shows first | 40 s |
| 15 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 16 | Repeated press | Rapid-click "Browse plugins" | One view "Browse plugins", not several | 10 s |
| 17 | Input limits | Open `http://localhost:3000/settings/connectors` | The list of connectors | 30 s |
| 18 | Input limits | Type `<b>😀 مرحبا` in "Filter your plugins" | The characters stand as typed | 2 s |
| 19 | Empty | Look under the box | "Nothing in your list matches that." | 2 s |
| 20 | Input limits | Clear "Filter your plugins" | All rows are back | 2 s |
| 21 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 22 | Error | Reload | A box "Connectors could not be loaded because the service is temporarily unavailable. Try again in a moment." with "Try again" | 40 s |
| 23 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 24 | Error | Click "Try again" | The box is gone and the rows stay | 20 s |
| 25 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 26 | Offline | Reload | Chrome's page saying the site cannot be reached | 30 s |
| 27 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 28 | Refresh | Reload | The Settings window opens on "Plugins" with "Connectors" selected | 30 s |
| 29 | Session ends while idle | Set up SESSION-REVOKED | The first screen is unchanged | 5 s |
| 30 | Session ends while idle | Reload | A sign-in page, not the connector list | 20 s |
| 31 | Session ends mid-action | Set up SIGN-IN premium | Signed in again | 15 s |
| 32 | Session ends mid-action | Open `http://localhost:3000/settings/connectors` | The list of connectors | 30 s |
| 33 | Session ends mid-action | Type `Slack` in "Filter your plugins" | The row "Slack" | 2 s |
| 34 | Session ends mid-action | Set up SESSION-END | The first tab holds nothing that was saved: a filter word is not account data | 60 s |
| 35 | Session ends mid-action | Set up SIGN-IN premium | Signed in again; nothing about connectors changed | 15 s |

### Pass

Coming-soon connectors could be opened and read but offered no connection, filtering worked, and a failed load said so and recovered.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the numbered requests on the gate's page.

### Reset

1. Set the gate to Normal. Close Settings.

## Flow CONNECTORS-TODOIST-03: Connect Todoist and decide what its tools may do

Covers: `dialog:web/connector-consent`, `panel:web/connector-account-summary`, `panel:web/connector-capabilities-panel`, `dialog:web/tool-permissions-panel`, `panel:web/connector-call-log`, `panel:web/connector-health-dashboard`

First run: to confirm

### Preconditions and visual anchors

- Start: signed in as `premium`, window 1280 by 800, gate on Normal. This flow leaves the Mac: a person or a watched agent.
- State: Set up TODOIST-ACCOUNT and TODOIST-SIGNED-IN. Todoist is not connected. If "Connect" answers "Todoist refused to register this app, so it cannot be connected here.", write the flow BLOCKED with those words.
- Anchors: "Plugins" with "Connectors" selected, the row "Todoist" with "Connect".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/settings/connectors` | The list of connectors | 30 s |
| 2 | Click the name "Todoist" | Its page with "Connect", "Before you connect" and "Connector health" | 20 s |
| 3 | Click "Connect" | A dialog "Connect Todoist?" with what the connection can do, "Before you connect", "Deny" and "Allow" | 10 s |
| 4 | Click "Deny" | The dialog closes, the address is still on this Mac and Todoist is not connected | 5 s |
| 5 | Click "Connect" | The same dialog | 10 s |
| 6 | Click "Allow" | The same tab goes to an address that begins `https://todoist.com/` | 30 s |
| 7 | Look at the company's page | It is on todoist.com, names "AGI Workforce" or "AGI" as the app that asks, says it may read and change your data, and offers one way to agree and one to refuse | 10 s |
| 8 | Click the button or link that refuses | Back on this Mac, "Authorization for Todoist was declined. Nothing was connected.", and the row still offers "Connect" | 30 s |
| 9 | Click "Connect" on Todoist's page here | The dialog again | 10 s |
| 10 | Click "Allow" | Todoist's page again | 30 s |
| 11 | Click the button that agrees | Back on this Mac, "Todoist is connected.", and the page of Todoist shows "Connected" and "Disconnect" | 60 s |
| 12 | Look at the page | A switch "Use in chats" that is on, with "When off, AGI cannot use this connector in any chat.", "Connected account", a list of "Tools" and a row "Tool permissions" | 30 s |
| 13 | Click "Tool permissions" | "Choose when the assistant may use each of this connector’s tools.", groups "Read-only tools" and "Write and delete tools", each tool with "Allow", "Ask" and "Deny", "Recent calls" and "Reset all to default" | 30 s |
| 14 | Click "Ask" on the row "find-tasks" | "Ask" is marked on that row | 10 s |
| 15 | Open `http://localhost:3000/chat` | A new chat | 20 s |
| 16 | Type `QA tool mcp__todoist__find-tasks {"searchText":"QA"}` | The words stand in the box | 2 s |
| 17 | Press Return | A card that asks before "find-tasks" runs, with "Allow once" and "Deny" | 30 s |
| 18 | Click "Allow once" | The tool runs and its result holds "QA seed task" | 30 s |
| 19 | Click "New chat" | A new chat | 10 s |
| 20 | Type `QA tool mcp__todoist__add-tasks {"tasks":[{"content":"QA made here"}]}` | The words stand in the box | 2 s |
| 21 | Press Return | A card that asks before "add-tasks" runs: changes in a connected app ask by default | 30 s |
| 22 | Click "Allow once" | The tool runs | 30 s |
| 23 | Switch to `https://app.todoist.com` | The page or window is in front and has loaded | 30 s |
| 24 | Look | A task "QA made here" is there | 30 s |
| 25 | Switch to the app | The page or window is in front and has loaded | 30 s |
| 26 | Open `http://localhost:3000/settings/connectors` | "Todoist" is on screen | 30 s |
| 27 | Click "Todoist" | Under "Connector health", "Todoist" with "Responding" and a count of calls | 30 s |
| 28 | Click "Tool permissions" | "Recent calls" lists "add-tasks" and "find-tasks" with "Worked" | 20 s |
| 29 | Click "Deny" on the row "add-tasks" | "Deny" is marked. This is the block: the tool never runs | 10 s |
| 30 | Open `http://localhost:3000/chat` | A new chat | 20 s |
| 31 | Type `QA tool mcp__todoist__add-tasks {"tasks":[{"content":"QA blocked"}]}` | The words stand in the box | 2 s |
| 32 | Press Return | An answer, and no card that asks | 60 s |
| 33 | Switch to `https://app.todoist.com` | The page or window is in front and has loaded | 30 s |
| 34 | Look | No task "QA blocked" | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 35 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 36 | Loading | Open `http://localhost:3000/settings/connectors` | "Todoist" is on screen | 60 s |
| 37 | Loading | Click "Todoist" | Turning rings ("Reading the connected account", "Discovering live MCP capabilities…") before the parts come | 60 s |
| 38 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 39 | Repeated press | Click "Tool permissions" | The tools | 20 s |
| 40 | Repeated press | Rapid-click "Ask" on "find-tasks" | "Ask" stays marked, with no error | 10 s |
| 41 | Input limits | Click "Reset all to default" | "Reset every tool permission?" with "Reset permissions" | 3 s |
| 42 | Input limits | Press Escape | Nothing was reset: "Ask" and "Deny" are still marked | 3 s |
| 43 | Empty | Look at "Recent calls" of a tool never used | No row is made up for it | 3 s |
| 44 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 45 | Error | Click "Allow" on "find-tasks" | A red line, and the mark goes back to "Ask" | 20 s |
| 46 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 47 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 48 | Offline | Click "Allow" on "find-tasks" | A red line, and the mark goes back to "Ask" | 30 s |
| 49 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 50 | Refresh | Reload | Todoist is still connected, and its tool choices were kept | 60 s |
| 51 | Session ends while idle | Set up SESSION-REVOKED | The first screen is unchanged | 5 s |
| 52 | Session ends while idle | Reload | A sign-in page: nothing of Todoist is shown | 20 s |
| 53 | Session ends mid-action | Set up SIGN-IN premium | Signed in again | 15 s |
| 54 | Session ends mid-action | Set up SESSION-END | The first tab holds nothing of Todoist after its next load | 60 s |
| 55 | Session ends mid-action | Set up SIGN-IN premium | Signed in; Todoist is still connected to the account | 15 s |

### Pass

A refusal on either side connected nothing; after agreeing, one tool read and one wrote a task seen in Todoist, "Ask" asked and "Deny" stopped it.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Never write the Todoist password or a token.

### Reset

1. Go on to CONNECTORS-TODOIST-04, or do its steps 1 to 3. Delete the tasks "QA made here" in Todoist. Set the gate to Normal.

## Flow CONNECTORS-TODOIST-04: Disconnect, and take the access back in Todoist

Covers: `panel:web/use-connectors-settings-adapter`, `panel:web/withheld-connector-tools`

First run: to confirm

### Preconditions and visual anchors

- Start: the page of "Todoist" in Settings, signed in as `premium`, gate on Normal. This flow leaves the Mac: a person or a watched agent.
- State: Todoist is connected (CONNECTORS-TODOIST-03).
- Anchors: "Connected" and "Disconnect" at the top.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Disconnect" | "Disconnect Todoist?" with "The connection to Todoist and the tool permissions you set for it are removed, and the permissions cannot be restored. Chats keep what it already fetched. Connecting again asks for your consent again." | 5 s |
| 2 | Click "Cancel" | Still connected | 3 s |
| 3 | Click "Disconnect" | The question again | 3 s |
| 4 | Click the "Disconnect" button in the question | Todoist offers "Connect" again. A yellow note about access at Todoist means its access must be removed there; write its words | 30 s |
| 5 | Switch to `https://app.todoist.com` | The page or window is in front and has loaded | 30 s |
| 6 | Open its settings for integrations | The list of apps that may use the account | 30 s |
| 7 | Look | This app is not in the list of apps with access | 30 s |
| 8 | Switch to the app | "Connect" is on screen | 10 s |
| 9 | Click "Connect" | The dialog "Connect Todoist?" | 10 s |
| 10 | Click "Allow" | Todoist's page | 30 s |
| 11 | Click the button that agrees | "Todoist is connected." The tools have their default choices again | 60 s |
| 12 | Switch to `https://app.todoist.com` and remove this app's access in its integration settings | This app leaves Todoist's list; the app on this Mac still shows its old screen | 60 s |
| 13 | Switch to the app | The page or window is in front and has loaded | 20 s |
| 14 | Open `http://localhost:3000/chat` | A new chat | 20 s |
| 15 | Type `QA tool mcp__todoist__find-tasks {"searchText":"QA"}` | The words stand in the box | 2 s |
| 16 | Press Return | No task comes back: the tool row says it failed or asks you to reconnect. No task list from before is shown as new | 60 s |
| 17 | Open `http://localhost:3000/settings/connectors` | "Todoist" stands under "Needs attention" with "Sign-in expired" and "Reconnect" | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 18 | Loading | Click the name "Todoist" | Its page, with "Reconnect" at the top and "Todoist needs reconnecting. Its tools stop until you do; its settings are kept." | 30 s |
| 19 | Repeated press | Rapid-click "Disconnect" | One question "Disconnect Todoist?" | 3 s |
| 20 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 21 | Offline | Click "Disconnect" | The question | 3 s |
| 22 | Offline | Click the "Disconnect" button in the question | Words that say it could not disconnect; Todoist stays listed | 30 s |
| 23 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 24 | Error | Click "Disconnect" | "Disconnect" is on screen | 2 s |
| 25 | Error | Click the "Disconnect" button in the question | "Could not disconnect. Try again." and Todoist stays listed | 30 s |
| 26 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 27 | Session ends while idle | Set up SESSION-REVOKED | The first screen is unchanged | 5 s |
| 28 | Session ends mid-action | Click "Disconnect" | "Disconnect" is on screen | 2 s |
| 29 | Session ends mid-action | Click the "Disconnect" button in the question | Words that say it did not disconnect, or a sign-in page; write which. Todoist stays listed after you sign in again | 30 s |
| 30 | Refresh | Set up SIGN-IN premium | Signed in; "Todoist" is still listed with "Sign-in expired" | 15 s |
| 31 | Input limits | Not applicable: nothing is typed to disconnect a connector. | - | - |
| 32 | Empty | Click the name "Todoist" | Its page | 30 s |
| 33 | Empty | Click "Disconnect" | "Disconnect" is on screen | 2 s |
| 34 | Empty | Click the "Disconnect" button in the question | "Connect" again, and no row under "Needs attention" | 30 s |

### Pass

Disconnecting asked first and removed the access on both sides, and access taken back in Todoist showed as an expired sign-in, never as working.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Never write the Todoist password or a token.

### Reset

1. Todoist is disconnected. In Todoist, no app has access; delete tasks that start with "QA made". Set the gate to Normal.

## Flow CONNECTORS-05: Needs more than this Mac and a Todoist account

Covers: `panel:web/connector-api-key-form`, `panel:web/connector-input-request-form`, `outside:google/consent`

First run: to confirm

### Preconditions and visual anchors

- Start: signed in as `premium`, window 1280 by 800, gate on Normal.
- State: needs a feature that is coming soon, another company's credentials, or a server with that part. There is no test connector.
- Anchors: the words the step quotes.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look for the key form | BLOCKED, coming soon: a connector with "Add API key" shows "API key", "Where to find this key", "Test and save" ("Test and replace" when a key is saved), "Testing the key", "Cancel", and "Try again" | 3 s |
| 2 | Look for adding your own server | BLOCKED, coming soon: "Custom connector", "Add any remote MCP server by its URL." and, signed in, "Add any remote MCP server by its URL. Opens in Plugins." are not shown | 3 s |
| 3 | Look for Google's consent page | BLOCKED: Gmail, Drive and Calendar need this deployment's Google credentials. After a second sign-in with a different account, the notice that starts "is connected." goes on with "The account you used before was disconnected", with "did not confirm that its access was removed" when Google did not answer, or with "stays signed in for another connector that uses it" | 3 s |
| 4 | Look for connected GitHub | BLOCKED: needs a GitHub App: "Verified GitHub App installations", "Check repository access in Code", "Manage repository access on GitHub", "Review pull requests" | 3 s |
| 5 | Look for tools the connection lacks | BLOCKED: needs a connector that grants some tools only: "Not available with this connection" and "Reconnect" with the name | 3 s |
| 6 | Look for the other parts of the live list | BLOCKED for Todoist when it lists none: "Resources", "Prompts", "Use prompt", "Retry discovery", "Cancel", "Close" | 3 s |
| 7 | Look for a question from a connector inside a chat | BLOCKED: needs a server that asks: its name and "needs your input", "Choose one", "Not set", "Submit", "Decline", "Cancel" | 3 s |
| 8 | Look for other failures | BLOCKED: "Retry" under "Connected account", "Recent calls" and "Connector health" needs that one read to fail alone | 3 s |
| 9 | Look at a plan without connectors | BLOCKED: every plan includes connectors, so "Upgrade" never shows here | 3 s |
| 10 | Look for other connector details | BLOCKED: these need a connector of that kind: "Get the desktop app", "Show less", "Documentation", "Website", "Repository", "Support", "Privacy Policy", "Terms of Service" | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 11 | Loading | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 12 | Repeated press | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 13 | Session ends while idle | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 14 | Session ends mid-action | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 15 | Input limits | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 16 | Empty | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 17 | Error | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 18 | Offline | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 19 | Refresh | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |

### Pass

Every line above was run where the service exists, or written as BLOCKED.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Never write the Todoist password or a token.

### Reset

1. Nothing was made. Close Settings.
