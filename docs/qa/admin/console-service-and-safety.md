# Console: switches, routing, flags and operations

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The staff controls over the running service. Safety queues, ads, releases and workspace administration are in `admin/console-safety-ads-and-release.md`. Only on the local server.

## Covers

- `panel:web/kill-switches-panel`
- `panel:web/mandatory-restrictions-panel`
- `panel:web/routing-control-panel`
- `panel:web/routing-health-panel`
- `panel:web/feature-flags-panel`
- `panel:web/flag-maintenance-panel`
- `panel:web/platform-levers-panel`
- `panel:web/operations-controls-panel`
- `panel:web/service-dashboards-panel`

## Flow ADMIN-SERVICE-01: Kill switches, restrictions, routes and health

Covers: `panel:web/kill-switches-panel`, `panel:web/mandatory-restrictions-panel`, `panel:web/routing-control-panel`, `panel:web/routing-health-panel`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/admin#models`, signed in as `staff`, window 1280 by 800, gate on Normal.
- State: only on the local server. Note which switch you engage and release it.
- Anchors: "Kill switches", "Mandatory restrictions", "Routing health", "Model rollout", "Model routes".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/admin#models` | The panels after their spinners | 40 s |
| 2 | Choose "capability" in "What" | A list "Capability" with "Choose a capability" | 5 s |
| 3 | Choose a capability in that list | A box "Type ... to confirm" | 5 s |
| 4 | Click "Switch off" | Nothing: it is greyed out until the words match | 3 s |
| 5 | Type the words shown in the box | "Switch off" is ready | 5 s |
| 6 | Click "Switch off" | "Switch off" the name "?" saying who loses it | 5 s |
| 7 | Click "Switch off" in the question | The name "is switched off.", after the sign-in question, under "Switched off now" | 40 s |
| 8 | Type the words under it to switch back on | "Switch back on" is ready | 5 s |
| 9 | Click "Switch back on" | "Switch" the name "back on?" | 5 s |
| 10 | Click "Switch back on" in the question | The name "is back on." | 40 s |
| 11 | Look at "Recent changes" | Each with "Type ... to roll back" and "Roll back: switch off again" or "Roll back: switch back on" | 5 s |
| 12 | Look for "The model id from the catalog" | Shown when "What" is "model" | 5 s |
| 13 | Look at "Mandatory restrictions" | "A hold stops model requests only; web search is switched off under Kill switches.", and "Nothing is restricted.", or a line "restricted · show each with its reason and lift" | 5 s |
| 14 | Choose "model" in "Kind" | "The id from the catalog" reads "Choose one" and lists the model ids | 3 s |
| 15 | Choose a model in "The id from the catalog" | The list shows it | 3 s |
| 16 | Type `QA` in "Reason, recorded with the hold" | "Restrict" is ready | 3 s |
| 17 | Click "Restrict" | "Restrict model" the id "?" | 5 s |
| 18 | Click "Cancel" | Nothing is restricted | 3 s |
| 19 | Look for "Lift" | Per restriction, ready only after its words are typed | 5 s |
| 20 | Look at "Routing health" | A table "Provider", "Provider breaker", "Credential cooldown"; a note when nothing has been observed | 10 s |
| 21 | Click a number "live" in "Routes" | "Route lockouts," and the provider | 10 s |
| 22 | Click "Hide" | The card closes | 5 s |
| 23 | Look at "Model rollout" | The stages "On" or "Withdrawn" and two tables | 5 s |
| 24 | Look at one model under "Model routes" | "Serving", the routes, "Route", "Who it reaches" (the lines "Staff cohort", "A percentage of accounts", "Everyone") | 5 s |
| 25 | Choose "A percentage of accounts" in "Who it reaches" | A box "Percent" | 3 s |
| 26 | Type the words shown in "Type ... to confirm" | "Apply" is ready | 5 s |
| 27 | Click "Apply" | "Serve" the model "through" the provider "for" the share "?" | 5 s |
| 28 | Click "Cancel" | The model still serves its compiled route | 3 s |
| 29 | Look for "Stop override", "Roll back to" and "Propose to the CEO" | The first two appear after a change; the last only for a staff role without the right to apply | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 30 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 31 | Loading | Open `http://localhost:3000/admin#models` | Spinners, never "Nothing is switched off." first | 40 s |
| 32 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 33 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 34 | Error | Reload | A red line in each panel, such as "Could not load the kill switches." | 40 s |
| 35 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 36 | Error | Reload | The content again | 30 s |
| 37 | Refresh | Reload | The saved state, with every half-typed field empty | 30 s |
| 38 | Repeated press | Choose a capability in "Capability" | The box "Type ... to confirm" shows | 5 s |
| 39 | Repeated press | Rapid-click "Switch off" | One question or one change, and the gate counts at most one request | 30 s |
| 40 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 41 | Session ends while idle | Choose a capability in "Capability" | The box "Type ... to confirm" shows | 5 s |
| 42 | Session ends while idle | Click "Switch off" | Nothing changes; a red line or the sign-in page shows at the next request; write the words | 30 s |
| 43 | Session ends mid-action | Set up SIGN-IN staff | Signed in | 60 s |
| 44 | Session ends mid-action | Open `http://localhost:3000/admin#models` | The page | 30 s |
| 45 | Session ends mid-action | Choose a capability in "Capability" | The box "Type ... to confirm" shows | 5 s |
| 46 | Session ends mid-action | Set up SESSION-END | The first tab has no name in it or shows the sign-in page | 30 s |
| 47 | Session ends mid-action | Click "Switch off" | Nothing is changed, as the page shows after signing in | 30 s |
| 48 | Offline | Set up BROWSER-OFFLINE | The page stays | 10 s |
| 49 | Offline | Choose a capability in "Capability" | The box "Type ... to confirm" shows | 5 s |
| 50 | Offline | Click "Switch off" | "You appear to be offline. Check your connection." and nothing changes | 20 s |
| 51 | Offline | Set up BROWSER-ONLINE | The old state still shows | 10 s |
| 52 | Input limits | Type the words with one letter wrong | The button stays greyed out | 5 s |
| 53 | Empty | Look at "Switched off now" with nothing off | "Nothing is switched off." | 5 s |

### Pass

A switch went off and on once each, both after typed words and a question.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the switch name.

### Reset

1. Release every switch you engaged, then set up GATE-NORMAL and BROWSER-ONLINE.

## Flow ADMIN-SERVICE-02: Feature flags, levers, operations and dashboards

Covers: `panel:web/feature-flags-panel`, `panel:web/flag-maintenance-panel`, `panel:web/platform-levers-panel`, `panel:web/operations-controls-panel`, `panel:web/service-dashboards-panel`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/admin#features`, signed in as `staff`, window 1280 by 800, gate on Normal.
- State: make only the flag `qa_flag`. Do not touch the lever "Credits without a plan" beyond looking.
- Anchors: "Platform levers", "Ads", "Feature flags", "Stale flags"; on "Operations", "Data regions and announcements" and "Service dashboards".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/admin#features` | "Platform levers", the ads panels, "Feature flags" and "Stale flags" | 40 s |
| 2 | Look at one lever | "On" or "Off", where that comes from, what it does, "Turn on" or "Turn off" or, in its place, who may turn it on, and "Never changed in this console." or who changed it | 5 s |
| 3 | Click its turn button when it asks for no words | "Turn on" or "Turn off" with the lever's name "?" | 5 s |
| 4 | Click "Cancel" | The lever is unchanged | 3 s |
| 5 | Type `qa_flag` in "Key" | The name shows | 3 s |
| 6 | Type `QA` in "Description" | The word shows | 3 s |
| 7 | Click "Create flag" | "Create flag qa_flag?" | 5 s |
| 8 | Click "Create flag" in the question | "Flag qa_flag created. It serves its default until a rule matches." | 40 s |
| 9 | Click "Edit" on `qa_flag` | The form "Editing qa_flag" with "Save flag" and "Cancel" | 5 s |
| 10 | Click "Cancel" | "New flag" again | 5 s |
| 11 | Click "Kill" on it | "Type ... to confirm" with "Engage kill switch" and "Cancel" | 5 s |
| 12 | Type the words shown | "Engage kill switch" is ready | 5 s |
| 13 | Click "Engage kill switch" | "Serve qa_flag as off for everyone?" | 5 s |
| 14 | Click "Engage kill switch" in the question | The state reads "Kill switch engaged" and the button "Restore" | 40 s |
| 15 | Click "Restore" | "Restore qa_flag?" | 5 s |
| 16 | Click "Release kill switch" | "Live" in the state column | 40 s |
| 17 | Click "Overrides" | "Subject" ("User", "Workspace"), "Subject id", "Variant" and "Set override" | 10 s |
| 18 | Type the account id of `lane-cli` in "Subject id" | "Set override" is ready | 3 s |
| 19 | Click "Set override" | "Set qa_flag to on for" the id "?" | 5 s |
| 20 | Click "Set override" in the question | The override is listed with "Remove" | 40 s |
| 21 | Click "Remove" on it | "Remove the override on qa_flag for" the id "?" | 5 s |
| 22 | Click "Remove override" | The override is gone | 40 s |
| 23 | Click "Archive" on `qa_flag` | "Archive qa_flag?" saying this console does not bring it back | 5 s |
| 24 | Click "Archive" in the question | The state reads "Archived" | 40 s |
| 25 | Look at "Store test purchases" | "Account user id" and "Allow test purchases", greyed out while empty | 5 s |
| 26 | Look at "Stale flags" | "No flag is stale." or a list; "Archive stale flags" greyed out when none | 10 s |
| 27 | Open `http://localhost:3000/admin#operations` | "Data regions and announcements" and "Service dashboards" | 40 s |
| 28 | Look at "Requested data region moves" | "No workspace is waiting for a move.", or a row with "Mark complete" | 5 s |
| 29 | Look at "Release notes" | Each with "not announced" and "Announce", or the date it was announced. Do not announce | 5 s |
| 30 | Click "Announce" | "Announce" the headline "?" saying a sent push cannot be taken back | 5 s |
| 31 | Click "Cancel" | "not announced" stays | 3 s |
| 32 | Look at "Service health" | "File processing", "Remote connection health", "Browser health", "Queue depth", "Tool latency and failures" | 30 s |
| 33 | Look at "Service dashboards" | "No metrics backend is configured." on the local server, then the panel queries | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 34 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 35 | Loading | Open `http://localhost:3000/admin#features` | Spinners and "Reading flag definitions…", never "No flag is defined" first | 40 s |
| 36 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 37 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 38 | Error | Reload | A red line with "Try again" where the flag table would be | 40 s |
| 39 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 40 | Error | Reload | The content again | 30 s |
| 41 | Refresh | Reload | The saved state, with every half-typed field empty | 30 s |
| 42 | Repeated press | Type the account id of `lane-cli` in "Account user id" | "Allow test purchases" is ready | 5 s |
| 43 | Repeated press | Rapid-click "Allow test purchases" | One question or one change, and the gate counts at most one request | 30 s |
| 44 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 45 | Session ends while idle | Type the account id of `lane-cli` in "Account user id" | "Allow test purchases" is ready | 5 s |
| 46 | Session ends while idle | Click "Allow test purchases" | Nothing changes; a red line or the sign-in page shows at the next request; write the words | 30 s |
| 47 | Session ends mid-action | Set up SIGN-IN staff | Signed in | 60 s |
| 48 | Session ends mid-action | Open `http://localhost:3000/admin#features` | The page | 30 s |
| 49 | Session ends mid-action | Type the account id of `lane-cli` in "Account user id" | "Allow test purchases" is ready | 5 s |
| 50 | Session ends mid-action | Set up SESSION-END | The first tab has no name in it or shows the sign-in page | 30 s |
| 51 | Session ends mid-action | Click "Allow test purchases" | Nothing is changed, as the page shows after signing in | 30 s |
| 52 | Offline | Set up BROWSER-OFFLINE | The page stays | 10 s |
| 53 | Offline | Type the account id of `lane-cli` in "Account user id" | "Allow test purchases" is ready | 5 s |
| 54 | Offline | Click "Allow test purchases" | "You appear to be offline. Check your connection." and nothing changes | 20 s |
| 55 | Offline | Set up BROWSER-ONLINE | The old state still shows | 10 s |
| 56 | Input limits | Type `not json` in "Rules, in order" | The words show | 3 s |
| 57 | Input limits | Click "Create flag" | A red line that the flag could not be saved, and no question | 5 s |
| 58 | Empty | Look at the flags of a new server | "No flag is defined, so every surface runs its shipped default." | 10 s |

### Pass

A flag was made, killed, restored, overridden and archived, each after a question.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the flag and state.

### Reset

1. Archive `qa_flag`, then set up GATE-NORMAL and BROWSER-ONLINE.
