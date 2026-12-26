---
id: "PLAN-vscode-088"
type: "test-plan"
title: "VS Code · 88. Support, trust, and policy product"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "88"
---
# VS Code · 88. Support, trust, and policy product

6 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S88.01 Contextual help links.

- **Expected:** Screens that need explaining link straight to the matching help or docs article for that feature.
- **Code:** done. Evidence present: apps/web/content/support/configuration.md:2; apps/web/content/support/custom-instructions.md:2; apps/web/lib/support/doc-metadata.ts:199
- **Where to find it:** Sidebar > onboarding screen > Permission docs (labels found in the code)
- **Needs:** none (an internet connection to open the docs page)

## S88.04 Report-a-bug flow.

- **Expected:** A user can report a bug from the product, with enough context (build, platform) for support to act.
- **Code:** done. Evidence moved: apps/extension-vscode/src/core/commandSetup.ts:1545; apps/extension-vscode/src/features/feedback/submitFeedback.ts:27 (quoted code not found in the file now); apps/extension-vscode/src/features/feedback/submitFeedback.ts:50; apps/extension-vscode/src/features/feedback/submitFeedback.ts:51
- **Where to find it:** Command palette > AGI Code: Send Feedback > Report a Bug (also Sidebar > More actions > Help > Send feedback) (labels found in the code)
- **Needs:** a signed-in AGI Cloud account (signed-out users get a Sign in prompt)

## S88.05 Product feedback.

- **Expected:** Users can send general product feedback from inside the product and it is stored for the team.
- **Code:** done. Evidence moved: apps/extension-vscode/src/core/commandSetup.ts:1552; apps/extension-vscode/src/features/feedback/submitFeedback.ts:49; apps/web/app/api/feedback/route.ts:49 (quoted code not found in the file now); apps/web/app/api/feedback/route.ts:37
- **Where to find it:** Command palette > AGI Code: Send Feedback > General Feedback (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S88.06 Feature request.

- **Expected:** Users can submit a feature request from inside the product and it is stored for the team.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:1549; apps/extension-vscode/src/features/feedback/submitFeedback.ts:83; apps/web/app/api/feedback/route.ts:37
- **Where to find it:** Command palette > AGI Code: Send Feedback > Feature Request (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S88.07 User-reviewable diagnostic bundle.

- **Expected:** A user can produce a diagnostic bundle, see what it contains, and choose to share it with support.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:1504; apps/extension-vscode/src/core/commandSetup.ts:1525
- **Where to find it:** Command palette > AGI Code: Export Diagnostics (also Sidebar > More actions > Help > Export diagnostics) (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S88.08 Request/error identifier.

- **Expected:** When a request fails, the user sees a reference id they can quote to support.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/errorPresentation.ts:287 (quoted code not found in the file now); apps/web/lib/error-handler.ts:346
- **Where to find it:** Sidebar chat > a message that fails > error message (the Reference: line) (labels found in the code)
- **Needs:** a request that fails with a server failure (not controllable from the app)
