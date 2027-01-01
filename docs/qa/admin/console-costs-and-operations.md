# Console: costs, economics, data rights, settings and jobs

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

What the platform costs and earns, and the queues and values an operator keeps. Act only on test data.

## Covers

- `panel:web/operator-costs-panel`
- `panel:web/cost-operations-panel`
- `panel:web/council-operations-panel`
- `panel:web/economics-summary-panel`
- `panel:web/route-economics-panel`
- `panel:web/privacy-requests-panel`
- `panel:web/free-quota-attestation-panel`
- `panel:web/settings-registry-panel`
- `panel:web/background-jobs-panel`
- `panel:web/product-metrics-panel`

## Flow ADMIN-MONEY-01: Costs and economics

Covers: `panel:web/operator-costs-panel`, `panel:web/cost-operations-panel`, `panel:web/economics-summary-panel`, `panel:web/route-economics-panel`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/admin#money`, signed in as `staff`, window 1280 by 800, gate on Normal.
- State: some messages were sent with the test model, so there is something to count. These panels only read.
- Anchors: "Refunds and disputes", "Costs", "Cost operations", the economics dates, "Routes".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/admin#money` | "Refunds and disputes" and the four panels after their spinners | 40 s |
| 2 | Look at "Costs" | Cards "Last" days with "Inference cost" and "Usage value", or words that no provider spend was recorded | 10 s |
| 3 | Click the tab "model" under "Cost breakdown, last 24 hours" (the others are "route", "user", "tenant") | A table by model, or words that nothing was recorded | 20 s |
| 4 | Click the tab "user" | The column "Explain" appears | 20 s |
| 5 | Click "Use this account" on a row | "Account id" is filled; BLOCKED with no row | 5 s |
| 6 | Click "Explain" with "Idempotency key" empty | "A user id and an idempotency key identify one request." ("Explaining…" shows while a real one is read) | 5 s |
| 7 | Choose "workspace" in "Group by" | The table's first column changes | 20 s |
| 8 | Choose "Last 7 days" in "Window" | The dates in the caption change | 20 s |
| 9 | Choose another value in "Breakdown" | The economics table reloads | 30 s |
| 10 | Type `gemini` in "Model, developer, provider, route" | Only matching routes | 10 s |
| 11 | Clear that box | All routes | 10 s |
| 12 | Choose a line in the list "All developers" | Only that developer | 5 s |
| 13 | Choose a line in the list "All providers" | Only that provider | 5 s |
| 14 | Choose a line in the list "Any modality" (the lines are "Text in", "Vision in", "Audio", "Video", "Image out", "Text", "Image") | The routes narrow | 5 s |
| 15 | Click "Open weight" | Only open weight routes | 5 s |
| 16 | Click "Reasoning" | The routes narrow | 5 s |
| 17 | Click "Tools" | The routes narrow | 5 s |
| 18 | Click "Free eligible" | The routes narrow | 5 s |
| 19 | Click "Production eligible" | The routes narrow | 5 s |
| 20 | Click "Zero retention" | The routes narrow | 5 s |
| 21 | Click "Credential configured" | The routes narrow | 5 s |
| 22 | Click the column "Effective input price" | The rows are ordered by it | 5 s |
| 23 | Click the column "Effective output price" | The order changes | 5 s |
| 24 | Click the column "Discount" | The order changes | 5 s |
| 25 | Click the column "Health" | The order changes | 5 s |
| 26 | Click the column "Model name" | Ordered by name | 5 s |
| 27 | Click the column "Provider" | Ordered by provider | 5 s |
| 28 | Click "Show" on a route (read as "details for" the model) | Its details open and the button reads "Hide" | 5 s |
| 29 | Click "Hide" | The details close | 3 s |
| 30 | Click "Show more" | More routes | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 31 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 32 | Loading | Open `http://localhost:3000/admin#money` | "Reading the cost ledger…" and spinners, never zeros first | 40 s |
| 33 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 34 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 35 | Error | Reload | Red lines in each panel, with no table of zeros | 40 s |
| 36 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 37 | Error | Reload | The content again | 30 s |
| 38 | Refresh | Reload | The saved state, with every half-typed field empty | 30 s |
| 39 | Input limits | Type `zzzz` in "Model, developer, provider, route" | No route row | 5 s |
| 40 | Empty | Look at a window with no spend | Words that nothing was recorded | 10 s |
| 41 | Repeated press | Rapid-click the tab "route" | One table | 20 s |
| 42 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 43 | Session ends while idle | Click the tab "tenant" | A red line, no table | 30 s |
| 44 | Session ends mid-action | Set up SIGN-IN staff | Signed in | 60 s |
| 45 | Session ends mid-action | Set up SESSION-END | The first tab has no name in it or shows sign-in | 30 s |
| 46 | Session ends mid-action | Choose "Last 90 days" in "Window" | A red line or the sign-in page, no new figures | 30 s |
| 47 | Offline | Set up BROWSER-OFFLINE | The page stays | 10 s |
| 48 | Offline | Click the tab "route" | "You appear to be offline. Check your connection." | 20 s |
| 49 | Offline | Set up BROWSER-ONLINE | The page stays | 10 s |

### Pass

No panel showed a figure it could not read.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the panel and the window.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.

## Flow ADMIN-OPS-01: Data rights, free quota, settings and background jobs

Covers: `panel:web/privacy-requests-panel`, `panel:web/free-quota-attestation-panel`, `panel:web/settings-registry-panel`, `panel:web/background-jobs-panel`, `panel:web/product-metrics-panel`, `panel:web/council-operations-panel`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/admin#operations`, signed in as `staff`, window 1280 by 800, gate on Normal.
- State: write down a setting before changing it. Erase only the made-up address `qa-erase@example.com`.
- Anchors: "Settings", "Background jobs", "Product metrics"; "Data rights requests" on the tab "Safety and trust"; "Free quota models" on "Models and routing".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/admin#operations` | "Settings" in groups, then "Council", "Background jobs" and "Product metrics" | 40 s |
| 2 | Look at one setting | Its value, where it came from, "Default", who reads it, and "New value" (with "in dollars" for money) | 5 s |
| 3 | Type another allowed number in "New value" | "Change" is ready | 5 s |
| 4 | Click "Change" | "Change" the setting "to" the value "?" | 5 s |
| 5 | Click "Change" in the question | The setting "is now" the value, after the sign-in question | 40 s |
| 6 | Click the button "Roll back to" the old value | "Roll" the setting "back to" the value "?" | 5 s |
| 7 | Click "Roll back" | The old value | 40 s |
| 8 | Look at a setting that asks for words | "Type ... to confirm" or "To roll back, type ..." before the button works | 5 s |
| 9 | Look at "Background jobs" | A table of queues and "Dead letters" | 10 s |
| 10 | Click "Run again" on a dead job | "Run this" the kind "job again?" naming whose work it does; BLOCKED with no dead job | 5 s |
| 11 | Click "Run again" in the question | "Queueing…", then "Queued again. It runs on the next drain."; BLOCKED with no dead job | 30 s |
| 12 | Look at "Product metrics" | "From", "To" and figures "Daily active", "Weekly active", "Monthly active", "Day 1 retention", "Day 7 retention", "Day 30 retention" | 30 s |
| 13 | Scroll to the end of the figures | "Paid conversion", "Churn", "Expansion", "ARR", "ARPU", "Gross margin", "Support cost". "Paid subscribers" is stored each night and is not shown here | 10 s |
| 14 | Look at "Answer quality" | "Regenerate rate", "Stop rate", "Tool failure rate", "Tool retry rate", "Citation failure rate", "File failure rate", "Code acceptance rate", "Work completion rate", "Research completion rate", "Browser success rate", "Remote success rate" | 10 s |
| 15 | Open `http://localhost:3000/admin#safety` | "Data rights requests" with open requests or "No request is open." | 30 s |
| 16 | Look for "Load more" | Shown only past 100 requests, and reads "Loading…" while it works | 5 s |
| 17 | Type `qa-erase@example.com` in "Subject email" | The address shows | 3 s |
| 18 | Type `QA` in "Reason, recorded on the audit entry" | The word shows | 3 s |
| 19 | Click "Erase subject" | "Erase every record held against qa-erase@example.com?" | 5 s |
| 20 | Click "Erase subject" in the question | "Erasing…", then "Erased" a number of rows with a table | 40 s |
| 21 | Open `http://localhost:3000/admin#models` | "Free quota models" with its gates; "The free model gates could not be read." with "Retry" when its read fails | 40 s |
| 22 | Look at "Record a console check" | The steps with the links "Free Tier page", "Free Quota tab of Model usage" and "QwenCloud, Free quota" (or "Alibaba Cloud Model Studio, Free quota for new users"), the ticks and "Record console check" greyed out until ticked; "Recording…" while it works. Do not record: it is a statement about a real provider account | 10 s |
| 23 | Look at "Services" on the same page | A list of jobs, each with a choice that shows its price: "Usual choice, now" a model first, then from cheap to dear | 20 s |
| 24 | Choose "Perplexity standard search, 0.5¢ a search" in "Web search in chat" | "Change" beside it is ready | 5 s |
| 25 | Click "Change" beside it | "Web search in chat: use Perplexity standard search?" | 5 s |
| 26 | Click "Change" in the question | "Web search in chat is now Perplexity standard search." after the sign-in question, and "Undo" beside it | 40 s |
| 27 | Click "Undo" | "Web search in chat: use Perplexity Fast Search?" | 5 s |
| 28 | Click "Change" in the question | "Web search in chat is now Perplexity Fast Search." | 40 s |
| 29 | Open `http://localhost:3000/admin#operations` | "Council" under "Settings" | 30 s |
| 30 | Look at "Council" | "Window", a line that says whether a council is stuck, then "Started", "Success rate" and the tables, or "No council was started in this window."; "Not available yet" on a database without its tables | 30 s |
| 31 | Click "Settings, Council" | The page moves to "Settings" | 5 s |
| 32 | Click "Kill switches (can_use_council)" | The tab "Models and routing" with "Kill switches" | 20 s |
| 33 | Open `http://localhost:3000/admin#operations` | "Council" again | 30 s |
| 34 | Click "feature flag council.release" | The tab "Features" with the feature flags | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 35 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 36 | Loading | Open `http://localhost:3000/admin#operations` | Spinners and "Reading the queues…", never "Nothing has given up" first | 40 s |
| 37 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 38 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 39 | Error | Reload | Red lines and "Try again" under "Background jobs"; "Dead letters" is not shown | 40 s |
| 40 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 41 | Error | Reload | The content again | 30 s |
| 42 | Refresh | Reload | The saved state, with every half-typed field empty | 30 s |
| 43 | Repeated press | Type another number in one "New value" | "Change" is ready | 5 s |
| 44 | Repeated press | Rapid-click "Change" | One question or one change, and the gate counts at most one request | 30 s |
| 45 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 46 | Session ends while idle | Type another number in one "New value" | "Change" is ready | 5 s |
| 47 | Session ends while idle | Click "Change" | Nothing changes; a red line or the sign-in page shows at the next request; write the words | 30 s |
| 48 | Session ends mid-action | Set up SIGN-IN staff | Signed in | 60 s |
| 49 | Session ends mid-action | Open `http://localhost:3000/admin#operations` | The page | 30 s |
| 50 | Session ends mid-action | Type another number in one "New value" | "Change" is ready | 5 s |
| 51 | Session ends mid-action | Set up SESSION-END | The first tab has no name in it or shows the sign-in page | 30 s |
| 52 | Session ends mid-action | Click "Change" | Nothing is changed, as the page shows after signing in | 30 s |
| 53 | Offline | Set up BROWSER-OFFLINE | The page stays | 10 s |
| 54 | Offline | Type another number in one "New value" | "Change" is ready | 5 s |
| 55 | Offline | Click "Change" | "You appear to be offline. Check your connection." and nothing changes | 20 s |
| 56 | Offline | Set up BROWSER-ONLINE | The old state still shows | 10 s |
| 57 | Input limits | Type `-1` in a "New value" | "Change" is greyed out with a line that says the allowed range | 5 s |
| 58 | Empty | Look at "Dead letters" with no dead job | "Nothing has given up." | 10 s |

### Pass

A setting was changed and put back, and an erasure named the address before it ran.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the panel and value.

### Reset

1. Restore every setting you changed, then set up GATE-NORMAL and BROWSER-ONLINE.
