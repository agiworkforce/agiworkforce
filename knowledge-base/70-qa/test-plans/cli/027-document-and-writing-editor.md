---
id: "PLAN-cli-027"
type: "test-plan"
title: "CLI · 27. Document and writing editor"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "27"
---
# CLI · 27. Document and writing editor

3 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S27.01 Document title.

- **Expected:** A document shows its title in its card and viewer, falling back to a default when it has none.
- **Code:** done. Evidence present: apps/cli/src/cloud/artifacts.rs:660; apps/cli/src/lib.rs:3861
- **Where to find it:** Type "agi artifacts list" in a terminal, or type "/artifacts" in the chat. Each artifact prints as an id, then its title, then its type in brackets; the title shows "Untitled artifact" when it has none. Run "agi artifacts show <id> --json" to see the "title" field. (labels found in the code)
- **Needs:** a CLI sign-in to an AGI account that has artifacts; an artifact with no title is optional

## S27.37 Export to Markdown.

- **Expected:** A document can be exported as a Markdown file.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:1375; apps/cli/src/lib.rs:3958
- **Where to find it:** Type "agi artifacts show <id> --out <folder or file>" in a terminal. A file path with no extension gains the artifact's extension, and a Markdown artifact gets ".md". For a conversation, type "/export markdown <path>" in the chat. (labels found in the code)
- **Needs:** a CLI sign-in to an AGI account with a markdown artifact

## S27.41 Send-email review step.

- **Expected:** Before an email is sent on the user's behalf, they review the final message (recipients, subject, body) and confirm.
- **Code:** done. Evidence present: apps/cli/src/approval_details.rs:97; apps/cli/src/approval_details.rs:98; apps/cli/src/agent/tools.rs:151
- **Needs:** credential
- **Where to find it:** In the chat, ask the agent to send an email using a connected email tool (an MCP server). The approval prompt "Allow MCP tool '<tool>' from server '<server>'?" appears before the send, and it lists "Who receives it" and "Subject" when those fields are in the call, followed by the full arguments (the body). (labels found in the code)
- **Needs:** a credential for an email MCP server (a connected email account) and a test address you control
