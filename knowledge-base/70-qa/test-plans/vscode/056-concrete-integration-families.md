---
id: "PLAN-vscode-056"
type: "test-plan"
title: "VS Code · 56. Concrete integration families"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "56"
---
# VS Code · 56. Concrete integration families

18 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S56.01 Email search.

- **Expected:** With an email account connected, the assistant can search the mailbox (e.g. by sender or subject) and return matching messages.
- **Code:** done. Evidence moved: apps/cli/src/models/streaming.rs:1035; apps/cli/src/models/managed_approvals.rs:132; apps/cli/src/agent/chat.rs:1451; apps/cli/src/app_server/developer_host.rs:3066 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6709
- **Where to find it:** Sidebar chat start screen > Connected apps > Gmail > Ask with it, then type a search request (labels found in the code)
- **Needs:** an outside account (Google) with Gmail connected on the web

## S56.02 Email reading.

- **Expected:** The assistant can open and read the full content of a specific email or thread from a connected mailbox.
- **Code:** done. Evidence moved: apps/cli/src/models/streaming.rs:1035; apps/cli/src/models/managed_approvals.rs:132; apps/cli/src/agent/chat.rs:1451; apps/cli/src/app_server/developer_host.rs:3066 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6709
- **Where to find it:** Sidebar chat start screen > Connected apps > Gmail > Ask with it, then type a read request (labels found in the code)
- **Needs:** an outside account (Google) with Gmail connected on the web

## S56.03 Email drafting.

- **Expected:** The assistant can create a draft email (new or reply) in the connected mailbox for the user to review.
- **Code:** done. Evidence moved: apps/cli/src/models/streaming.rs:1035; apps/cli/src/models/managed_approvals.rs:132; apps/cli/src/agent/chat.rs:1451; apps/cli/src/app_server/developer_host.rs:3066 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6709
- **Where to find it:** Sidebar chat start screen > Connected apps > Gmail > Ask with it, then type a draft request (labels found in the code)
- **Needs:** an outside account (Google) with Gmail connected on the web

## S56.07 Calendar search.

- **Expected:** The assistant can search the connected calendar for events by text or date range.
- **Code:** done. Evidence moved: apps/cli/src/models/streaming.rs:1035; apps/cli/src/models/managed_approvals.rs:132; apps/cli/src/agent/chat.rs:1451; apps/cli/src/app_server/developer_host.rs:3066 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6709
- **Where to find it:** Sidebar chat start screen > Connected apps > Google Calendar > Ask with it, then type a calendar request (labels found in the code)
- **Needs:** an outside account (Google) with Google Calendar connected on the web

## S56.13 Cloud-file search.

- **Expected:** The assistant can search files in a connected cloud drive.
- **Code:** done. Evidence moved: apps/cli/src/models/streaming.rs:1035; apps/cli/src/models/managed_approvals.rs:132; apps/cli/src/agent/chat.rs:1451; apps/cli/src/app_server/developer_host.rs:3066 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6709
- **Where to find it:** Sidebar chat start screen > Connected apps > OneDrive or Google Drive > Ask with it, then type a file search request (labels found in the code)
- **Needs:** an outside account (Google or Microsoft) with a cloud drive connected on the web

## S56.14 Cloud-file download.

- **Expected:** The assistant can download/read the content of a file from a connected cloud drive.
- **Code:** done. Evidence moved: apps/cli/src/models/streaming.rs:1035; apps/cli/src/models/managed_approvals.rs:132; apps/cli/src/agent/chat.rs:1451; apps/cli/src/app_server/developer_host.rs:3066 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6709
- **Where to find it:** Sidebar chat start screen > Connected apps > OneDrive or Google Drive > Ask with it, then type a read request (labels found in the code)
- **Needs:** an outside account (Google or Microsoft) with a cloud drive connected on the web

## S56.15 Cloud-file creation.

- **Expected:** The assistant can create a new file in a connected cloud drive, after approval.
- **Code:** done. Evidence moved: apps/cli/src/models/streaming.rs:1035; apps/cli/src/models/managed_approvals.rs:132; apps/cli/src/agent/chat.rs:1451; apps/cli/src/app_server/developer_host.rs:3066 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6709
- **Where to find it:** Sidebar chat start screen > Connected apps > OneDrive or Google Drive > Ask with it, then type a create request (labels found in the code)
- **Needs:** an outside account (Google or Microsoft) with a cloud drive connected on the web

## S56.16 Cloud-file editing.

- **Expected:** The assistant can modify an existing file in a connected cloud drive.
- **Code:** done. Evidence moved: apps/cli/src/models/streaming.rs:1035; apps/cli/src/models/managed_approvals.rs:132; apps/cli/src/agent/chat.rs:1451; apps/cli/src/app_server/developer_host.rs:3066 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6709
- **Where to find it:** Sidebar chat start screen > Connected apps > OneDrive or Google Drive > Ask with it, then type an edit request (labels found in the code)
- **Needs:** an outside account (Google or Microsoft) with a cloud drive connected on the web, and a file you can safely change

## S56.17 Folder and sharing management.

- **Expected:** The assistant can create folders and manage sharing (links, collaborators) in a connected cloud drive.
- **Code:** done. Evidence moved: apps/cli/src/models/streaming.rs:1035; apps/cli/src/models/managed_approvals.rs:132; apps/cli/src/agent/chat.rs:1451; apps/cli/src/app_server/developer_host.rs:3066 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6709
- **Where to find it:** not found in the code. Searched connector-scopes.ts and connectors.ts for folder or sharing scopes; only drive.file creation and OneDrive app-folder scopes were found, with no sharing or collaborator scope.
- **Needs:** a cloud drive connected on the web

## S56.22 Team-message drafting and posting.

- **Expected:** The assistant can draft and post a message to a team chat channel, after approval.
- **Code:** done. Evidence moved: apps/cli/src/models/streaming.rs:1035; apps/cli/src/models/managed_approvals.rs:132; apps/cli/src/agent/chat.rs:1451; apps/cli/src/app_server/developer_host.rs:3066 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6709
- **Where to find it:** Sidebar chat start screen > Connected apps > Slack > Ask with it, then type a posting request (labels found in the code)
- **Needs:** an outside account (Slack) with Slack connected on the web and a test channel

## S56.23 Knowledge-base search.

- **Expected:** The assistant can search a connected knowledge base (e.g. Notion, Confluence).
- **Code:** done. Evidence moved: apps/cli/src/models/streaming.rs:1035; apps/cli/src/models/managed_approvals.rs:132; apps/cli/src/agent/chat.rs:1451; apps/cli/src/app_server/developer_host.rs:3066 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6709
- **Where to find it:** Sidebar chat start screen > Connected apps > Notion or Confluence > Ask with it, then type a search request (labels found in the code)
- **Needs:** an outside account (Notion or Atlassian) with the knowledge base connected on the web

## S56.26 Issue status updates.

- **Expected:** The assistant can update an issue's status or fields in a connected tracker.
- **Code:** done. Evidence moved: apps/cli/src/models/streaming.rs:1035; apps/cli/src/models/managed_approvals.rs:132; apps/cli/src/agent/chat.rs:1451; apps/cli/src/app_server/developer_host.rs:3066 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6709
- **Where to find it:** Sidebar chat start screen > Connected apps > Jira > Ask with it, then type an issue update request (labels found in the code)
- **Needs:** an outside account (Atlassian or Linear) with a tracker connected on the web and a test issue

## S56.28 CRM account/contact lookup.

- **Expected:** The assistant can look up CRM accounts and contacts in a connected CRM.
- **Code:** done. Evidence moved: apps/cli/src/models/streaming.rs:1035; apps/cli/src/models/managed_approvals.rs:132; apps/cli/src/agent/chat.rs:1451; apps/cli/src/app_server/developer_host.rs:3066 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6709
- **Where to find it:** Sidebar chat start screen > Connected apps > HubSpot > Ask with it, then type a lookup request (labels found in the code)
- **Needs:** an outside account (HubSpot or Salesforce) with the CRM connected on the web

## S56.31 Repository search.

- **Expected:** The assistant can search code across a connected repository (hosted, or the local checkout on coding surfaces).
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:8797; apps/extension-vscode/src/integrations/localRuntimeClient.ts:950 (quoted code not found in the file now)
- **Where to find it:** AGI Code: Show Connectors (Command Palette) for hosted repos; for the local checkout, sidebar chat > type a code question (labels found in the code)
- **Needs:** a folder open in VS Code; a GitHub account connected on the web for hosted search

## S56.32 Pull-request workflows.

- **Expected:** The assistant can read a pull request, review it and post review comments on the hosted repository.
- **Code:** done. Evidence moved: apps/cli/src/models/streaming.rs:1035; apps/cli/src/models/managed_approvals.rs:132; apps/cli/src/agent/chat.rs:1451; apps/cli/src/app_server/developer_host.rs:3066 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6709
- **Where to find it:** Sidebar chat start screen > Connected apps > GitHub > Ask with it, then type a pull request request (labels found in the code)
- **Needs:** an outside account (GitHub) with GitHub connected on the web and a test pull request

## S56.35 Design-to-code references.

- **Expected:** The assistant can pull design-to-code references (code context, dev resources) from a connected design file.
- **Code:** done. Evidence moved: apps/cli/src/models/streaming.rs:1035; apps/cli/src/models/managed_approvals.rs:132; apps/cli/src/agent/chat.rs:1451; apps/cli/src/app_server/developer_host.rs:3066 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6709
- **Where to find it:** Sidebar chat start screen > Connected apps > Figma > Ask with it, then paste a Figma link (labels found in the code)
- **Needs:** an outside account (Figma) with Figma connected on the web and a design file

## S56.36 Database querying.

- **Expected:** The assistant can run queries against a connected database.
- **Code:** done. Evidence moved: apps/cli/src/models/streaming.rs:1035; apps/cli/src/models/managed_approvals.rs:132; apps/cli/src/agent/chat.rs:1451; apps/cli/src/app_server/developer_host.rs:3066 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6709
- **Where to find it:** not found in the code. Searched the connector catalog, display names and scopes: only a read-only BigQuery query scope and a Snowflake MCP entry added by URL were found; no general database connector was confirmed as a chat tool.
- **Needs:** a database connector connected on the web or a database added by URL

## S56.46 Health-record connections.

- **Expected:** The assistant can read the user's health records through a connected provider account.
- **Code:** done. Evidence moved: apps/cli/src/models/streaming.rs:1035; apps/cli/src/models/managed_approvals.rs:132; apps/cli/src/agent/chat.rs:1451; apps/cli/src/app_server/developer_host.rs:3066 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6709
- **Where to find it:** Sidebar chat start screen > Connected apps > HealthEx > Ask with it, then type a records request (labels found in the code)
- **Needs:** an outside health provider account in the United States, with HealthEx connected on the web
