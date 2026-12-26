---
id: "PLAN-vscode-025"
type: "test-plan"
title: "VS Code · 25. File previews and readers"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "25"
---
# VS Code · 25. File previews and readers

5 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S25.04 Source-code reader.

- **Expected:** Source-code files open with syntax-aware display.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/artifacts/artifactActions.ts:135; apps/extension-vscode/src/features/artifacts/artifactActions.ts:207; apps/extension-vscode/src/features/artifacts/artifactActions.ts:57
- **Where to find it:** Command palette (Cmd+Shift+P) > AGI Code: Show Artifacts > pick a code artifact (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with at least one code artifact

## S25.20 Select text for a question.

- **Expected:** Users can select text in a file and ask a question about it.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:1145; apps/extension-vscode/src/core/commandSetup.ts:291
- **Where to find it:** Open a file > select some text > right-click the selection > AGI Code > Send Selection to a New Chat (labels found in the code)
- **Needs:** a file open in the editor; a signed-in account to send the chat (not confirmed in the code)

## S25.21 Ask about selected page or range.

- **Expected:** Users can ask about a selected page or range of a file.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:1145; apps/extension-vscode/src/core/commandSetup.ts:291
- **Where to find it:** Open a file > select a range of lines > right-click the selection > AGI Code > Send Selection to a New Chat (labels found in the code)
- **Needs:** a file open in the editor with several lines; a signed-in account to send the chat (not confirmed in the code)

## S25.28 Copy selected content.

- **Expected:** Users can copy selected content from a preview.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/artifacts/artifactActions.ts:135; apps/extension-vscode/src/features/artifacts/artifactActions.ts:57
- **Where to find it:** Command palette > AGI Code: Show Artifacts > click the copy icon on an artifact row (tooltip Copy the content) (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with at least one artifact

## S25.29 Open in native application.

- **Expected:** Users can open a file in its native application.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/artifacts/artifactActions.ts:207; apps/extension-vscode/src/features/artifacts/artifactActions.ts:57
- **Where to find it:** not found in the code. No command opens an artifact or file in its native application. I searched apps/extension-vscode/src for revealFileInOS, openPath, openWith, "Open With", "Reveal in", "native app" and "Open in". The nearest match is "AGI Code: Open Published Artifact" (openPublishedArtifact), which opens the share web page in the browser, not a native app.
- **Needs:** a signed-in AGI Cloud account with at least one artifact
