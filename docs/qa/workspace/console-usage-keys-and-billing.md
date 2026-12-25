# Workspace console: usage, spend, billing and keys

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

What a workspace owner reads and sets about usage, spend, billing, API keys, the data region and their own encryption key.

## Covers

- `web:/workspace/usage`
- `panel:web/workspace-usage-analytics`
- `panel:web/workspace-spend-limit`
- `web:/workspace/billing`
- `panel:web/workspace-billing-summary`
- `panel:web/workspace-enterprise-contract`
- `panel:web/workspace-api-keys`
- `panel:web/workspace-service-principals`
- `panel:web/workspace-data-region`
- `panel:web/workspace-encryption-key`

## Flow WORKSPACE-SPEND-01: Usage, spend limit and billing

Covers: `web:/workspace/usage`, `panel:web/workspace-usage-analytics`, `panel:web/workspace-spend-limit`, `web:/workspace/billing`, `panel:web/workspace-billing-summary`, `panel:web/workspace-enterprise-contract`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/workspace/usage`, signed in as `team`, window 1280 by 800, gate on Normal.
- State: write down the spend limit if one is set.
- Anchors: "7 days", "30 days", "90 days", "Export daily CSV", "Managed cloud usage", "Monthly spend limit".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/workspace/usage` | "Loading workspace usage…", then the figures "Credits used", "Active members", "Turns" and "Updated" with a time | 30 s |
| 2 | Look at a "By member" table | Members are named, not shown as ids; with no usage it reads "No settled Cloud usage in this window" | 5 s |
| 3 | Click "7 days" | The button is pressed and the figures reload | 20 s |
| 4 | Click "90 days" | The button is pressed | 20 s |
| 5 | Click "Export daily CSV" | A CSV file downloads | 30 s |
| 6 | Type `100` in "Cap (credits)" | "Set limit" is ready | 3 s |
| 7 | Choose "Block" in "Spend limit enforcement" (the lines are "Off", "Notify", "Block") | A red note that saving starts refusing members' turns once the cap is reached | 5 s |
| 8 | Choose "Notify" | "Crossing the cap is reported, but no turn is refused." | 3 s |
| 9 | Type `80` in "Alert at" | The field shows 80 | 3 s |
| 10 | Click "Set limit" | "Saving…", then a bar with credits "of 100 credits used this month" and the button "Update limit" | 30 s |
| 11 | Click "Remove limit" | "Remove the workspace spend limit?" saying spending is no longer capped | 5 s |
| 12 | Click "Remove limit" in the question | "Removing…", then "Set limit" and an empty "Cap (credits)" | 30 s |
| 13 | Open `http://localhost:3000/workspace/billing` | "Plan and seats" with "Plan", "Seats used", "Members", and "Manage billing" | 30 s |
| 14 | Click "Billing settings" | The billing page of Settings | 20 s |
| 15 | Go back | The console's Billing page | 20 s |
| 16 | Click "Usage" under "Manage billing" | The Usage page | 20 s |
| 17 | Open `http://localhost:3000/workspace/billing` as `enterprise` | "Loading the enterprise contract…", then the contract or "No contract is on record for this workspace." | 30 s |
| 18 | Look at "Invoices" when a contract exists | Columns Invoice, Period, Due, Status, Amount, with "View" (read as "View" the invoice ", opens in a new tab") and "PDF" (read as "Download" the invoice "as PDF, opens in a new tab"); "No invoices have been issued on this contract yet." when none; BLOCKED without a recorded contract | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 19 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 20 | Loading | Open `http://localhost:3000/workspace/usage` | "Loading workspace usage…", never zeros first | 40 s |
| 21 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 22 | Repeated press | Type `50` in "Cap (credits)" | "Set limit" is ready | 3 s |
| 23 | Repeated press | Rapid-click "Set limit" | One request on the gate | 30 s |
| 24 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 25 | Session ends while idle | Click "Update limit" | A red line that the limit could not be saved, or "Your session has expired. Sign in again to continue."; write which | 30 s |
| 26 | Session ends mid-action | Set up SIGN-IN team | Signed in, on the Usage page | 60 s |
| 27 | Session ends mid-action | Click "Remove limit" | The question | 3 s |
| 28 | Session ends mid-action | Set up SESSION-END | The question is open or the tab moved to sign-in | 30 s |
| 29 | Session ends mid-action | Click "Remove limit" in the question | The limit is still set after signing in | 30 s |
| 30 | Input limits | Type `0` in "Cap (credits)" | "Update limit" greyed out | 3 s |
| 31 | Input limits | Type `101` in "Alert at" | "Update limit" greyed out | 3 s |
| 32 | Empty | Look at the usage of a new workspace | "No settled Cloud usage in this window" with the note about local models and your own key | 5 s |
| 33 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 34 | Error | Reload | "We could not load your workspace usage" with "Try again" | 40 s |
| 35 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 36 | Error | Click "Try again" | The figures | 30 s |
| 37 | Offline | Set up BROWSER-OFFLINE | The page stays | 10 s |
| 38 | Offline | Click "Update limit" | "Saving…" and nothing saved | 10 s |
| 39 | Offline | Set up BROWSER-ONLINE | It saves once by itself | 30 s |
| 40 | Refresh | Reload | The saved limit and "30 days" pressed | 30 s |

### Pass

The limit said what each mode does, its removal asked first and left no old number, and no charge was made.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the cap and mode.

### Reset

1. Remove the limit or restore the noted one, delete the CSV, then set up GATE-NORMAL and BROWSER-ONLINE.

## Flow WORKSPACE-KEYS-01: Workspace API keys, data region and your own encryption key

Covers: `panel:web/workspace-api-keys`, `panel:web/workspace-service-principals`, `panel:web/workspace-data-region`, `panel:web/workspace-encryption-key`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/workspace/audit`, signed in as `team`, window 1280 by 800.
- State: keys are named "QA key". A key change asks you to sign in again with `424242`.
- Anchors: "Workspace API keys" at the bottom of Audit; "Service principals" on Identity; "Data region" and "Encryption key" on Data.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Scroll to "Workspace API keys" | "No workspace API keys", the link "API reference", "Key name", an expiry list and the permissions | 20 s |
| 2 | Type `QA key` in "Workspace API key name" (hint "Key name") | "Create key" stays greyed out | 3 s |
| 3 | Click one permission | "Create key" is ready | 3 s |
| 4 | Choose "30 days" in "Workspace API key expiry" (the lines are "30 days", "90 days", "1 year", "No expiry") | The list shows it | 3 s |
| 5 | Click "Create key" | A sign-in question may come, then "Copy the key now" with the key, "Copy key" and "I have stored it" | 40 s |
| 6 | Click "Copy key" | "Copied" | 5 s |
| 7 | Click "I have stored it" | The key is gone and is not shown again | 5 s |
| 8 | Click "Revoke" | "Revoke "QA key"?" saying every integration stops at once | 5 s |
| 9 | Click "Revoke key" | "Revoking…", then the line shows "Revoked" with a date | 30 s |
| 10 | Open `http://localhost:3000/workspace/identity` as `enterprise` | "Service principals" with "They can reach only:" and the list, or "No service principals yet." | 30 s |
| 11 | Click "Disable" on a principal | "Disable" the name "?" saying every key stops; BLOCKED when there is none | 5 s |
| 12 | Click "Disable principal" | The line shows "Disabled" and the button "Enable"; "Saving…" while it works | 30 s |
| 13 | Click "Enable" | The button reads "Disable" again | 30 s |
| 14 | Open `http://localhost:3000/workspace/data` as `enterprise` | "Data region" with "Stored in" and a region | 30 s |
| 15 | Choose a region in "Choose a region…" | "Request move" is ready; on a plan without it the card reads "Choosing the data region requires an active Enterprise plan." | 5 s |
| 16 | Click "Request move" | "Move workspace data to" the region "?" | 5 s |
| 17 | Click "Request move" in the question | The line says the move was requested and "Cancel the move" appears | 30 s |
| 18 | Click "Cancel the move" | The line is gone | 30 s |
| 19 | Look at "Encryption key" | The line says how data is sealed and "Last rotated:"; with no key of yours a form "Provider" ("AWS KMS", "Google Cloud KMS", "Azure Key Vault"), "Key identifier", "Region" ("us-east-1") and "Connect key" | 10 s |
| 20 | Look for "Rotate", "Replace with a different key", "Re-seal data under the current version", "Retire version" and "Revoke key" | BLOCKED: they need a cloud key; "Retire version" asks "Why version ... is being retired" and "Reason, recorded in the audit trail", revoke asks "Why the key is being revoked" | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 21 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 22 | Loading | Open `http://localhost:3000/workspace/audit` | A spinner where the keys will be, never "No workspace API keys" first | 40 s |
| 23 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 24 | Repeated press | Type `QA key 2` in "Workspace API key name" | The name shows | 3 s |
| 25 | Repeated press | Click one permission | "Create key" is no longer greyed out | 3 s |
| 26 | Repeated press | Rapid-click "Create key" | One "QA key 2" is listed | 40 s |
| 27 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 28 | Session ends while idle | Click "Revoke" on "QA key 2" | The question | 3 s |
| 29 | Session ends while idle | Click "Revoke key" | A red line and the key still active after signing in | 30 s |
| 30 | Session ends mid-action | Set up SIGN-IN team | Signed in | 60 s |
| 31 | Session ends mid-action | Type `QA half` in "Workspace API key name" | The name shows | 3 s |
| 32 | Session ends mid-action | Click one permission | "Create key" is no longer greyed out | 3 s |
| 33 | Session ends mid-action | Set up SESSION-END | The form is filled or the tab moved to sign-in | 30 s |
| 34 | Session ends mid-action | Click "Create key" | No key is shown | 30 s |
| 35 | Input limits | Type 130 letters in "Workspace API key name" | It stops at 120 | 10 s |
| 36 | Empty | Look at the keys of a new workspace | "No workspace API keys" | 5 s |
| 37 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 38 | Error | Reload | "We could not load workspace API keys" with "Try again" | 40 s |
| 39 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 40 | Error | Click "Try again" | The keys | 30 s |
| 41 | Offline | Set up BROWSER-OFFLINE | The page stays | 10 s |
| 42 | Offline | Click "Revoke" on "QA key 2" | The question | 3 s |
| 43 | Offline | Click "Revoke key" | Nothing changes while offline | 10 s |
| 44 | Offline | Set up BROWSER-ONLINE | The key is revoked once | 30 s |
| 45 | Refresh | Reload | The keys, and no key value anywhere | 30 s |

### Pass

A key was shown once and revoked after a question, and no key or region was left changed.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the key name.

### Reset

1. Revoke every "QA" key, cancel any move, then set up GATE-NORMAL and BROWSER-ONLINE.
