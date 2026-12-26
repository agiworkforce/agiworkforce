---
id: "PLAN-vscode-027"
type: "test-plan"
title: "VS Code · 27. Document and writing editor"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "27"
---
# VS Code · 27. Document and writing editor

4 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S27.01 Document title.

- **Expected:** A document shows its title in its card and viewer, falling back to a default when it has none.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/artifacts/artifactsTree.ts:37; apps/extension-vscode/src/features/artifacts/artifactPresentation.ts:78
- **Where to find it:** Command Palette > AGI Code: Show Artifacts > pick a row in the "AGI Code, Artifacts" list (placeholder "Open an artifact…") (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with artifacts, including one with no title

## S27.15 Selection toolbar.

- **Expected:** Selecting text in a document shows a toolbar of actions for that selection.
- **Code:** done. Evidence present: apps/extension-vscode/src/providers/codeActionProvider.ts:42
- **Where to find it:** Select some text in an editor > right-click > AGI Code > Explain Selection or Refactor Code; or click the lightbulb (or press Cmd+.) and look for Refactor with AGI Code (labels found in the code)

## S27.37 Export to Markdown.

- **Expected:** A document can be exported as a Markdown file.
- **Code:** done. Evidence present: apps/extension-vscode/package.json:713; apps/extension-vscode/src/features/artifacts/artifactActions.ts:199
- **Where to find it:** Command Palette > AGI Code: Show Artifacts > hover a row > click the save icon "Save into the workspace" (command "AGI Code: Save Artifact into Workspace") (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with a Markdown artifact

## S27.41 Send-email review step.

- **Expected:** Before an email is sent on the user's behalf, they review the final message (recipients, subject, body) and confirm.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** credential
- **Where to find it:** not found in the code. Searched apps/extension-vscode/src for send-email, sendEmail, recipient, draft-email and email-confirm patterns and packages/ui for the same words; found no review-before-send step, only a resend confirmation in ChatStateManager.ts. The ledger gives no code location.
- **Needs:** a connected email account
