---
id: "PLAN-vscode-083"
type: "test-plan"
title: "VS Code · 83. Billing and subscription screens"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "83"
---
# VS Code · 83. Billing and subscription screens

2 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S83.14 Payment failure.

- **Expected:** When a payment fails, the user is told clearly (checkout or renewal) and shown how to fix it.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:2338; apps/extension-vscode/src/utils/api.ts:1544
- **Where to find it:** Command Palette > AGI Code: Account & Usage, then the row "subscription:" with a warning icon (under the plan name) (labels found in the code)
- **Needs:** a paid AGI Cloud account whose subscription is not active (a failed payment cannot be produced on demand from the tester's side)

## S83.23 Scheduled cancellation.

- **Expected:** A scheduled (end-of-period) cancellation is shown with its date.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:2418
- **Where to find it:** Command Palette > AGI Code: Account & Usage, then the "AGI Cloud account" section rows (organization row with the plan, and "Manage billing & subscription") (labels found in the code)
- **Needs:** a paid AGI Cloud account with a scheduled end-of-period cancellation (the tester cannot create this on demand; the account must already be in that state)
