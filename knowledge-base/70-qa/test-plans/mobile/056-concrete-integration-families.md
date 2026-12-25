---
id: "PLAN-mobile-056"
type: "test-plan"
title: "Mobile · 56. Concrete integration families"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "56"
---
# Mobile · 56. Concrete integration families

44 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S56.01 Email search.

- **Expected:** With an email account connected, the assistant can search the mailbox (e.g. by sender or subject) and return matching messages.
- **Code:** partial. Evidence present: apps/web/lib/connectors/oauth-registry.ts:22
- **Known to be unfinished:** owner: add the Gmail entry and client pair to CONNECTOR_OAUTH_PROVIDERS_JSON (gmail.compose for send_draft); the phone uses the same server connector path and in-app OAuth return as web
- **Where to find it:** Settings > Customize > Connectors > Gmail > Connect, then Add to chat > Connectors (turn Gmail on) in a new chat (labels found in the code)
- **Needs:** a Google account; a cloud account that can use connectors

## S56.02 Email reading.

- **Expected:** The assistant can open and read the full content of a specific email or thread from a connected mailbox.
- **Code:** partial. Evidence present: apps/web/lib/connectors/oauth-registry.ts:22
- **Known to be unfinished:** owner: add the Gmail entry and client pair to CONNECTOR_OAUTH_PROVIDERS_JSON (gmail.compose for send_draft); the phone uses the same server connector path and in-app OAuth return as web
- **Where to find it:** Settings > Customize > Connectors > Gmail > Connect, then Add to chat > Connectors (turn Gmail on) in a new chat (labels found in the code)
- **Needs:** a Google account; a cloud account that can use connectors

## S56.03 Email drafting.

- **Expected:** The assistant can create a draft email (new or reply) in the connected mailbox for the user to review.
- **Code:** partial. Evidence present: apps/web/lib/connectors/oauth-registry.ts:22
- **Known to be unfinished:** owner: add the Gmail entry and client pair to CONNECTOR_OAUTH_PROVIDERS_JSON (gmail.compose for send_draft); the phone uses the same server connector path and in-app OAuth return as web
- **Where to find it:** Settings > Customize > Connectors > Gmail > Connect, then Add to chat > Connectors (turn Gmail on) in a new chat (labels found in the code)
- **Needs:** a Google account with Gmail; a cloud account that can use connectors

## S56.04 Email sending.

- **Expected:** The assistant can send an email from the connected account, after approval.
- **Code:** partial. Evidence present: apps/web/lib/connectors/oauth-registry.ts:22
- **Known to be unfinished:** owner: add the Gmail entry and client pair to CONNECTOR_OAUTH_PROVIDERS_JSON (gmail.compose for send_draft); the phone uses the same server connector path and in-app OAuth return as web
- **Where to find it:** Settings > Customize > Connectors > Gmail > Connect, then in a chat with Gmail on, the approval card when a send is requested (labels found in the code)
- **Needs:** a Google account with Gmail; a second mailbox you control to receive the test

## S56.05 Email attachments.

- **Expected:** The assistant can read attachments on an email and attach files when composing.
- **Code:** partial. Evidence present: apps/web/lib/connectors/oauth-registry.ts:22
- **Known to be unfinished:** owner: add the Gmail entry and client pair to CONNECTOR_OAUTH_PROVIDERS_JSON (gmail.compose for send_draft); the phone uses the same server connector path and in-app OAuth return as web
- **Where to find it:** not found in the code. Gmail is reachable, but I did not find an attachment tool in the Gmail directory list I read (the first eight tool names only), so the attachment behaviour is not confirmed.
- **Needs:** a Google account with Gmail; a file to attach

## S56.07 Calendar search.

- **Expected:** The assistant can search the connected calendar for events by text or date range.
- **Code:** partial. Evidence present: apps/web/lib/connectors/oauth-registry.ts:22
- **Known to be unfinished:** owner: create the Google Calendar OAuth client and add the google-calendar entry to CONNECTOR_OAUTH_PROVIDERS_JSON; the phone's own calendar tool already works
- **Where to find it:** Settings > Customize > Connectors > Google Calendar > Connect, then Add to chat > Connectors (turn Google Calendar on) in a new chat (labels found in the code)
- **Needs:** a Google account with Calendar; a cloud account that can use connectors

## S56.08 Free/busy inspection.

- **Expected:** The assistant can check free/busy time on the connected calendar to find open slots.
- **Code:** partial. Evidence present: apps/web/lib/connectors/oauth-registry.ts:22
- **Known to be unfinished:** owner: create the Google Calendar OAuth client and add the google-calendar entry to CONNECTOR_OAUTH_PROVIDERS_JSON; the phone's own calendar tool already works
- **Where to find it:** Settings > Customize > Connectors > Google Calendar > Connect, then Add to chat > Connectors (turn Google Calendar on) in a new chat (labels found in the code)
- **Needs:** a Google account with Calendar; a cloud account that can use connectors

## S56.09 Event creation.

- **Expected:** The assistant can create a calendar event on the connected calendar, after approval.
- **Code:** partial. Evidence present: apps/web/lib/connectors/oauth-registry.ts:22
- **Known to be unfinished:** owner: create the Google Calendar OAuth client and add the google-calendar entry to CONNECTOR_OAUTH_PROVIDERS_JSON; the phone's own calendar tool already works
- **Where to find it:** Settings > Customize > Connectors > Google Calendar > Connect, then a chat with Google Calendar on (approval card before the event is created) (labels found in the code)
- **Needs:** a Google account with Calendar; a cloud account that can use connectors

## S56.10 Event editing and cancellation.

- **Expected:** The assistant can edit or cancel an existing calendar event.
- **Code:** partial. Evidence present: apps/web/lib/connectors/oauth-registry.ts:22
- **Known to be unfinished:** owner: create the Google Calendar OAuth client and add the google-calendar entry to CONNECTOR_OAUTH_PROVIDERS_JSON; the phone's own calendar tool already works
- **Where to find it:** Settings > Customize > Connectors > Google Calendar > Connect, then a chat with Google Calendar on (labels found in the code)
- **Needs:** a Google account with Calendar and an existing test event

## S56.11 Meeting invitations.

- **Expected:** The assistant can send meeting invitations and respond to invitations on the connected calendar.
- **Code:** partial. Evidence present: apps/web/lib/connectors/oauth-registry.ts:22
- **Known to be unfinished:** owner: create the Google Calendar OAuth client and add the google-calendar entry to CONNECTOR_OAUTH_PROVIDERS_JSON; the phone's own calendar tool already works
- **Where to find it:** not found in the code. Google Calendar is reachable, but I did not find an invitation or RSVP tool in the directory tool list I read (first eight names); not confirmed.
- **Needs:** a Google account with Calendar

## S56.12 Contacts and recipient lookup.

- **Expected:** The assistant can look up people in the user's address book to find a recipient's email or details.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-connectors/index.tsx:53; apps/web/lib/connectors/directory/sources/first-party.json:69
- **Where to find it:** Settings > Customize > Connectors > Google Contacts > Connect, then Add to chat > Connectors (turn Google Contacts on) in a new chat (labels found in the code)
- **Needs:** a Google account with Contacts

## S56.13 Cloud-file search.

- **Expected:** The assistant can search files in a connected cloud drive.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/AgentActivityTimeline.tsx:249; apps/mobile/services/streaming.ts:402; apps/mobile/services/streaming.ts:334; apps/web/app/api/llm/v1/chat/completions/route.ts:847; apps/web/lib/connectors/catalog.ts:164; apps/web/lib/connectors/directory/sources/first-party.json:10; apps/web/lib/connectors/oauth-scope-allowlist.ts:43 (quoted code not found in the file now); apps/web/lib/connectors/directory/sources/first-party.json:462
- **Where to find it:** Settings > Customize > Connectors > Google Drive > Connect, then Add to chat > Connectors (turn Google Drive on) in a new chat (labels found in the code)
- **Needs:** a Google account with Drive

## S56.14 Cloud-file download.

- **Expected:** The assistant can download/read the content of a file from a connected cloud drive.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/AgentActivityTimeline.tsx:249; apps/mobile/services/streaming.ts:402; apps/mobile/services/streaming.ts:334; apps/web/app/api/llm/v1/chat/completions/route.ts:847; apps/web/lib/connectors/catalog.ts:255; apps/web/lib/connectors/directory/sources/first-party.json:441; apps/web/lib/connectors/oauth-scope-allowlist.ts:189 (quoted code not found in the file now); apps/web/lib/connectors/mcp-endpoints.ts:13
- **Where to find it:** Settings > Customize > Connectors > Google Drive > Connect, then Add to chat > Connectors (turn Google Drive on) in a new chat (labels found in the code)
- **Needs:** a Google account with Drive and a test file

## S56.15 Cloud-file creation.

- **Expected:** The assistant can create a new file in a connected cloud drive, after approval.
- **Code:** partial. Evidence present: apps/web/lib/connectors/oauth-registry.ts:22
- **Known to be unfinished:** owner: add the Google Drive entry and client pair to CONNECTOR_OAUTH_PROVIDERS_JSON
- **Where to find it:** Settings > Customize > Connectors > Google Drive > Connect, then Add to chat > Connectors (turn Google Drive on) in a new chat (labels found in the code)
- **Needs:** a Google account with Drive

## S56.16 Cloud-file editing.

- **Expected:** The assistant can modify an existing file in a connected cloud drive.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/AgentActivityTimeline.tsx:249; apps/mobile/services/streaming.ts:402; apps/mobile/services/streaming.ts:334; apps/web/app/api/llm/v1/chat/completions/route.ts:847; apps/web/lib/connectors/catalog.ts:255; apps/web/lib/connectors/directory/sources/first-party.json:459; apps/web/lib/connectors/oauth-scope-allowlist.ts:189 (quoted code not found in the file now); apps/web/lib/connectors/mcp-endpoints.ts:13
- **Where to find it:** Settings > Customize > Connectors > Google Drive > Connect, then Add to chat > Connectors (turn Google Drive on) in a new chat (labels found in the code)
- **Needs:** a Google account with Drive and a test file

## S56.17 Folder and sharing management.

- **Expected:** The assistant can create folders and manage sharing (links, collaborators) in a connected cloud drive.
- **Code:** done. Evidence none: the ledger gives no code location
- **Where to find it:** Settings > Customize > Connectors > Box > Connect, then Add to chat > Connectors (turn Box on) in a new chat (labels found in the code)
- **Needs:** a Box account

## S56.18 Document editing.

- **Expected:** The assistant can edit a word-processing document (e.g. Google Docs or Word) in a connected account.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/AgentActivityTimeline.tsx:249; apps/mobile/services/streaming.ts:402; apps/mobile/services/streaming.ts:334; apps/web/app/api/llm/v1/chat/completions/route.ts:847; apps/web/lib/connectors/directory/sources/first-party.json:104; apps/web/lib/connectors/directory/sources/first-party.json:154
- **Where to find it:** Settings > Customize > Connectors > Microsoft 365 > Connect, then Add to chat > Connectors (turn Microsoft 365 on) in a new chat (labels found in the code)
- **Needs:** a Microsoft account with Word

## S56.19 Spreadsheet editing.

- **Expected:** The assistant can read and edit a spreadsheet in a connected account.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/AgentActivityTimeline.tsx:249; apps/mobile/services/streaming.ts:402; apps/mobile/services/streaming.ts:334; apps/web/app/api/llm/v1/chat/completions/route.ts:847; apps/web/lib/connectors/catalog.ts:174; apps/web/lib/connectors/oauth-scope-allowlist.ts:44 (quoted code not found in the file now); apps/web/lib/connectors/catalog.ts:212; apps/web/lib/connectors/mcp-endpoints.ts:13
- **Where to find it:** not found in the code. I found no Google Sheets or Excel-specific entry; Microsoft 365 lists only generic Graph tools and Airtable lists no tool names. Not confirmed.
- **Needs:** a spreadsheet account

## S56.20 Presentation editing.

- **Expected:** The assistant can edit a presentation (e.g. Slides/PowerPoint) in a connected account.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/AgentActivityTimeline.tsx:249; apps/mobile/services/streaming.ts:402; apps/mobile/services/streaming.ts:334; apps/web/app/api/llm/v1/chat/completions/route.ts:847; apps/web/lib/connectors/catalog.ts:243; apps/web/lib/connectors/directory/sources/first-party.json:216; apps/web/lib/connectors/oauth-scope-allowlist.ts:164 (quoted code not found in the file now)
- **Where to find it:** not found in the code. No Slides or PowerPoint entry found; Canva lists read_design and edit_design, which are design tools, not presentations. Not confirmed.
- **Needs:** a presentation account

## S56.21 Team-message search.

- **Expected:** The assistant can search messages in a connected team chat workspace (Slack/Teams).
- **Code:** partial. Evidence present: apps/web/lib/connectors/oauth-registry.ts:22
- **Known to be unfinished:** owner: register the Slack connector app with search:read.* scopes and add its entry; Teams stays out of scope (no verified hosted MCP server)
- **Where to find it:** Settings > Customize > Connectors > Slack > Connect, then Add to chat > Connectors (turn Slack on) in a new chat (labels found in the code)
- **Needs:** a Slack workspace and account

## S56.22 Team-message drafting and posting.

- **Expected:** The assistant can draft and post a message to a team chat channel, after approval.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** external-service
- **Where to find it:** not found in the code. A Slack entry exists, but the directory lists no post or draft tool for it and the ledger gave no code location. Not confirmed.
- **Needs:** a Slack workspace; an outside account

## S56.23 Knowledge-base search.

- **Expected:** The assistant can search a connected knowledge base (e.g. Notion, Confluence).
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/AgentActivityTimeline.tsx:249; apps/mobile/services/streaming.ts:402; apps/mobile/services/streaming.ts:334; apps/web/app/api/llm/v1/chat/completions/route.ts:847; apps/web/lib/connectors/catalog.ts:166; apps/web/lib/connectors/directory/sources/first-party.json:100; apps/web/lib/connectors/mcp-endpoints.ts:13; apps/web/lib/connectors/directory/sources/first-party.json:154
- **Where to find it:** Settings > Customize > Connectors > Notion > Connect (or Confluence), then Add to chat > Connectors in a new chat (labels found in the code)
- **Needs:** a Notion or Confluence account

## S56.24 Wiki/page editing.

- **Expected:** The assistant can create or edit wiki/knowledge-base pages in a connected workspace.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/AgentActivityTimeline.tsx:249; apps/mobile/services/streaming.ts:402; apps/mobile/services/streaming.ts:334; apps/web/app/api/llm/v1/chat/completions/route.ts:847; apps/web/lib/connectors/catalog.ts:166; apps/web/lib/connectors/directory/sources/first-party.json:104; apps/web/lib/connectors/mcp-endpoints.ts:13
- **Where to find it:** Settings > Customize > Connectors > Notion > Connect, then Add to chat > Connectors (turn Notion on) in a new chat (labels found in the code)
- **Needs:** a Notion account with a test page

## S56.25 Issue and task creation.

- **Expected:** The assistant can create an issue or task in a connected tracker, after approval.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/AgentActivityTimeline.tsx:249; apps/mobile/services/streaming.ts:402; apps/mobile/services/streaming.ts:334; apps/web/app/api/llm/v1/chat/completions/route.ts:847; apps/web/lib/connectors/catalog.ts:184; apps/web/lib/connectors/directory/sources/first-party.json:142; apps/web/lib/connectors/oauth-scope-allowlist.ts:112 (quoted code not found in the file now); apps/web/lib/connectors/directory/sources/first-party.json:187
- **Where to find it:** Settings > Customize > Connectors > Jira > Connect, then Add to chat > Connectors (turn Jira on) in a new chat (labels found in the code)
- **Needs:** a Jira account with a test project

## S56.26 Issue status updates.

- **Expected:** The assistant can update an issue's status or fields in a connected tracker.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/AgentActivityTimeline.tsx:249; apps/mobile/services/streaming.ts:402; apps/mobile/services/streaming.ts:334; apps/web/app/api/llm/v1/chat/completions/route.ts:847; apps/web/lib/connectors/catalog.ts:192; apps/web/lib/connectors/directory/sources/first-party.json:188; apps/web/lib/connectors/oauth-scope-allowlist.ts:120 (quoted code not found in the file now); apps/web/lib/connectors/mcp-endpoints.ts:13
- **Where to find it:** Settings > Customize > Connectors > Asana > Connect, then Add to chat > Connectors (turn Asana on) in a new chat (labels found in the code)
- **Needs:** an Asana account with a test task

## S56.27 Project-management boards.

- **Expected:** The assistant can view and work with project boards in a connected project-management tool.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/AgentActivityTimeline.tsx:249; apps/mobile/services/streaming.ts:402; apps/mobile/services/streaming.ts:334; apps/web/app/api/llm/v1/chat/completions/route.ts:847; apps/web/lib/connectors/catalog.ts:192; apps/web/lib/connectors/directory/sources/first-party.json:189; apps/web/lib/connectors/oauth-scope-allowlist.ts:120 (quoted code not found in the file now); apps/web/lib/connectors/mcp-endpoints.ts:13
- **Where to find it:** Settings > Customize > Connectors, then search or scroll to Asana and tap it (labels found in the code)
- **Needs:** Cloud access, an outside account (Asana)

## S56.28 CRM account/contact lookup.

- **Expected:** The assistant can look up CRM accounts and contacts in a connected CRM.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/AgentActivityTimeline.tsx:249; apps/mobile/services/streaming.ts:402; apps/mobile/services/streaming.ts:334; apps/web/app/api/llm/v1/chat/completions/route.ts:847; apps/web/lib/connectors/catalog.ts:194; apps/web/lib/connectors/directory/sources/first-party.json:167; apps/web/lib/connectors/oauth-scope-allowlist.ts:139 (quoted code not found in the file now); apps/web/lib/connectors/mcp-endpoints.ts:13
- **Where to find it:** Settings > Customize > Connectors, then search or scroll to HubSpot and tap it (labels found in the code)
- **Needs:** Cloud access, an outside account (HubSpot)

## S56.29 CRM opportunity updates.

- **Expected:** The assistant can update CRM opportunities/deals, after approval.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/AgentActivityTimeline.tsx:249; apps/mobile/services/streaming.ts:402; apps/mobile/services/streaming.ts:334; apps/web/app/api/llm/v1/chat/completions/route.ts:847; apps/web/lib/connectors/catalog.ts:194; apps/web/lib/connectors/directory/sources/first-party.json:168; apps/web/lib/connectors/oauth-scope-allowlist.ts:139 (quoted code not found in the file now); apps/web/lib/connectors/mcp-endpoints.ts:13
- **Where to find it:** Settings > Customize > Connectors, then HubSpot (connect it first), with Action approvals on the same screen (labels found in the code)
- **Needs:** Cloud access, an outside account (HubSpot)

## S56.30 Support-ticket workflows.

- **Expected:** The assistant can search, read and act on support tickets in a connected help desk.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/AgentActivityTimeline.tsx:249; apps/mobile/services/streaming.ts:402; apps/mobile/services/streaming.ts:334; apps/web/app/api/llm/v1/chat/completions/route.ts:847; apps/web/lib/connectors/catalog.ts:197; apps/web/lib/connectors/directory/sources/first-party.json:259; apps/web/lib/connectors/directory/sources/first-party.json:270; apps/web/lib/connectors/mcp-endpoints.ts:13
- **Where to find it:** Settings > Customize > Connectors, then search for Intercom and tap it (labels found in the code)
- **Needs:** Cloud access, an outside account (Intercom)

## S56.31 Repository search.

- **Expected:** The assistant can search code across a connected repository (hosted, or the local checkout on coding surfaces).
- **Code:** partial. Evidence present: apps/web/lib/connectors/oauth-registry.ts:22
- **Known to be unfinished:** owner: create the GitHub App (Actions read) and add the github-mcp entry with CONNECTOR_OAUTH_GITHUB_MCP_CLIENT_ID/_SECRET; GitLab has no pinned server
- **Where to find it:** Settings > Customize > Connectors, then search for GitHub MCP and tap it (labels found in the code)
- **Needs:** Cloud access, an outside account (GitHub)

## S56.32 Pull-request workflows.

- **Expected:** The assistant can read a pull request, review it and post review comments on the hosted repository.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/AgentActivityTimeline.tsx:249; apps/mobile/services/streaming.ts:402; apps/mobile/services/streaming.ts:334; apps/web/app/api/llm/v1/chat/completions/route.ts:847; apps/web/lib/connectors/catalog.ts:168; apps/web/lib/user-connector-tools.ts:303; apps/web/lib/user-connector-tools.ts:343
- **Where to find it:** Settings > Customize > Connectors, then GitHub MCP (labels found in the code)
- **Needs:** Cloud access, an outside account (GitHub), a pull request you can review

## S56.33 CI status and logs.

- **Expected:** The assistant can report CI pipeline status and show build logs from a connected CI provider.
- **Code:** partial. Evidence present: apps/web/lib/connectors/oauth-registry.ts:22
- **Known to be unfinished:** owner: create the GitHub App (Actions read) and add the github-mcp entry with CONNECTOR_OAUTH_GITHUB_MCP_CLIENT_ID/_SECRET; GitLab has no pinned server
- **Where to find it:** not found in the code. No visible CI listing found in apps/web/lib/connectors/directory/sources or apps/mobile/src. CircleCI appears only as an ID in apps/web/lib/connectors/catalog.ts. The plan says CI reads depend on the unfinished GitHub App setup.
- **Needs:** Cloud access, an outside account (a CI provider)

## S56.34 Design-file inspection.

- **Expected:** The assistant can inspect a design file (frames, components, metadata) from a connected design tool.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/AgentActivityTimeline.tsx:249; apps/mobile/services/streaming.ts:402; apps/mobile/services/streaming.ts:334; apps/web/app/api/llm/v1/chat/completions/route.ts:847; apps/web/lib/connectors/catalog.ts:242; apps/web/lib/connectors/directory/sources/first-party.json:121; apps/web/lib/connectors/directory/sources/first-party.json:123; apps/web/lib/connectors/oauth-scope-allowlist.ts:157 (quoted code not found in the file now)
- **Where to find it:** Settings > Customize > Connectors, then search for Figma and tap it (labels found in the code)
- **Needs:** Cloud access, an outside account (Figma), a Figma file link

## S56.35 Design-to-code references.

- **Expected:** The assistant can pull design-to-code references (code context, dev resources) from a connected design file.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/AgentActivityTimeline.tsx:249; apps/mobile/services/streaming.ts:402; apps/mobile/services/streaming.ts:334; apps/web/app/api/llm/v1/chat/completions/route.ts:847; apps/web/lib/connectors/catalog.ts:242; apps/web/lib/connectors/directory/sources/first-party.json:121; apps/web/lib/connectors/oauth-scope-allowlist.ts:157 (quoted code not found in the file now); apps/web/lib/connectors/mcp-endpoints.ts:13
- **Where to find it:** Settings > Customize > Connectors, then Figma (connect it first) (labels found in the code)
- **Needs:** Cloud access, an outside account (Figma), a Figma file link

## S56.36 Database querying.

- **Expected:** The assistant can run queries against a connected database.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-connectors/index.tsx:53; apps/web/lib/connectors/directory/sources/first-party.json:568
- **Where to find it:** Settings > Customize > Connectors, then Neon or Supabase (labels found in the code)
- **Needs:** Cloud access, an outside account (Neon)

## S56.38 Dashboard creation.

- **Expected:** The assistant can create a dashboard in a connected analytics/BI tool.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** external-service
- **Where to find it:** Settings > Customize > Connectors, then search for Metabase and tap it (labels found in the code)
- **Needs:** Cloud access, an outside account (Metabase)

## S56.39 Deployment management.

- **Expected:** The assistant can view and manage deployments (list, inspect, deploy) in a connected hosting provider.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/AgentActivityTimeline.tsx:249; apps/mobile/services/streaming.ts:402; apps/mobile/services/streaming.ts:334; apps/web/app/api/llm/v1/chat/completions/route.ts:847; apps/web/lib/connectors/catalog.ts:219; apps/web/lib/connectors/directory/sources/first-party.json:386; apps/web/lib/connectors/directory/sources/first-party.json:391; apps/web/lib/connectors/mcp-endpoints.ts:13
- **Where to find it:** Settings > Customize > Connectors, then Vercel (labels found in the code)
- **Needs:** Cloud access, an outside account (Vercel)

## S56.40 Licensed research retrieval.

- **Expected:** The assistant can retrieve content from licensed research sources through a connected account.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** external-service
- **Where to find it:** not found in the code. No licensed research listing found. Searched the connector directory and apps/mobile/src for JSTOR and Semantic Scholar; only PubMed appears in descriptive text in apps/web/lib/connectors/directory/sources/vendor-directory.json.
- **Needs:** Cloud access, an outside account (a research service)

## S56.41 Shopping/product lookup.

- **Expected:** The assistant can look up products and prices through a connected shopping service.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** external-service
- **Where to find it:** Settings > Customize > Connectors, then search for Instacart and tap it (labels found in the code)
- **Needs:** Cloud access, an outside account (Instacart)

## S56.42 Reservations and bookings.

- **Expected:** The assistant can search for and make reservations or bookings through a connected service.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** external-service
- **Where to find it:** Settings > Customize > Connectors, then search for Resy and tap it (labels found in the code)
- **Needs:** Cloud access, an outside account (Resy)

## S56.43 Media playback.

- **Expected:** The assistant can control media playback (play, pause, queue) in a connected media service.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** external-service
- **Where to find it:** not found in the code. No media playback listing found. Searched apps/web/lib and apps/mobile/src for Spotify and Apple Music with no connector match.
- **Needs:** Cloud access, an outside account (a media service)

## S56.45 Local notes and calendars.

- **Expected:** The assistant can read and add to the notes and calendars stored on the user's own device.
- **Code:** done. Evidence present: apps/mobile/src/features/integrations/services/phoneDeviceSteps.ts:259; apps/mobile/stores/chat/chatExecutionStore.ts:770
- **Where to find it:** Settings > Customize > Device Integrations (labels found in the code)
- **Needs:** A phone with calendar access granted, phone width

## S56.46 Health-record connections.

- **Expected:** The assistant can read the user's health records through a connected provider account.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-connectors/index.tsx:53; apps/web/lib/connectors/directory/sources/vendor-directory.json:3423
- **Where to find it:** Settings > Customize > Connectors, then search for HealthEx (beta) and tap it (labels found in the code)
- **Needs:** Cloud access, an outside account (HealthEx and a healthcare portal login), ID and biometrics for the identity check

## S56.47 Financial-account connections.

- **Expected:** The assistant can read balances and transactions from a connected financial account.
- **Code:** partial. Evidence present: apps/web/lib/connectors/bank-accounts.ts:396; apps/web/lib/connectors/bank-accounts.ts:414; apps/web/features/finance/components/LinkedBanks.tsx:31; apps/mobile/src/features/settings/cloud-connectors/LinkedBanks.tsx:17; apps/web/lib/connectors/bank-accounts.ts:226
- **Known to be unfinished:** code complete (partials/mobile-features deeb0742ae): Hosted Link from the phone, several banks per account (migration 0349_bank_account_items), per-bank removal and per-account include switches on web and mobile, Hosted Link ownership hardening. Left: owner Plaid steps (agreement, production transactions, compliance, PLAID_CLIENT_ID/SECRET/ENV), migration apply, device check of the auth session
- **Where to find it:** Settings > Customize > Connectors, then Link a bank account (labels found in the code)
- **Needs:** Cloud access, a US bank with online login, a Plaid-supported bank
