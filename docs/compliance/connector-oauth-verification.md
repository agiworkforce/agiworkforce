# Gmail and Outlook connector verification

Status: Current
Owner: Legal/compliance
Last updated: 2027-01-01

On 2026-12-29 N1, N3 and N7 were read again, and one page for N2. On 2026-12-26 N6 and the Limited Use status line were. The rest was
read on 2026-12-20.

**Google's reply of 2026-12-23** to the submission of 2026-12-20 asks for three things: fuller reasons
for the seven Gmail, Calendar, Drive and Contacts scopes it names, a request that equals the Data Access
list exactly, and a new video that shows every scope in full use. Read on 2027-01-01 before answering:

- N2 comes first. Google's Gmail release notes say that since 2026-11-11 its Workspace servers refuse a
  client without the agent mark
  `[source: https://developers.google.com/workspace/gmail/release-notes, read 2027-01-01]`. The new video
  has to show the marked client. It does, and it is on YouTube since 2027-01-02.
- The request is smaller since 2027-01-01 (D-2027-01-01-03): `calendar.calendarlist.readonly` instead of
  `calendar.readonly`, and no `directory.readonly`. Google's setup page for its Calendar server names the
  two calendar scopes we now ask for
  `[source: https://developers.google.com/workspace/guides/configure-mcp-servers, read 2027-01-01]`. The
  live descriptor and the Data Access list have to carry the same scopes before the answer goes out.
- The Gmail tool `forward` needs `gmail.modify`, which we do not request
  `[source: https://developers.google.com/workspace/gmail/api/reference/mcp/tools_list/forward, read 2027-01-01]`,
  so it is no longer offered.
- The connect dialog now says that a disconnect removes what Google sent, and that the AI provider that
  answers receives it
  `[code: packages/contracts/cloud-contracts/src/connector-consent-points.ts]`.

What the founder pastes into Google's and Microsoft's consoles to get the `gmail` and `outlook`
connectors verified, and the places where the product today does not match what those submissions
would say. The console procedure, in order, is in
[`docs/runbooks/connector-oauth-apps.md`](../runbooks/connector-oauth-apps.md) sections 1 and 2.
This file holds the text; the runbook holds the clicks.

This is a draft written without counsel (D-2026-12-02-24 in
`docs/decisions/2026-12-02-founder-decisions.md`). It is not legal advice. It follows how Claude's
published connector pages handle the same points, read on 2026-12-07; ChatGPT's help pages were not
opened for this draft (they refuse automated reads) and Gemini's were not checked. Where a vendor
rule and a leader's practice differ, the stricter one is used.

Conventions: `[code: path:line]` is what the repository does at the commit this was written on;
`[source: URL, read <date>]` is a vendor page opened on the date it gives; `[unknown]` was not established.
**FOUNDER SUPPLIES** marks a value only the founder can give. No secret value appears here; only
variable names.

## Not ready: where the product does not match this submission

Read this before submitting anything. Each item is a place where a sentence in the submission, or a
vendor term the submission accepts, is not true of the product today. Nothing below is softened.
An item marked **before submission** makes a statement in this file false until it is closed or the
founder decides it; an item with a date is a vendor obligation that binds from that date whether or
not we submit. Defects are tracked by their `audit/registers/known-flaws.md` id; decisions by the
founder-action entry named.

### N1. Mail is read and sent through Google's Gmail MCP server; five REST calls are left (2027-02-01)

- **Today (2026-12-29).** Every tool that sends, drafts or reads mail calls Google's hosted Gmail MCP
  server `[code: apps/web/lib/connectors/gmail-actions.ts, callServer]`, and since 2026-12-29 so do
  the two places that still read mail over REST: `read_attachments` lists what is attached with the
  server's `get_message`, and a Gmail trigger reads each new message with it
  `[code: apps/web/lib/triggers/gmail-watch.ts, readMessage]`.
- **Left on REST, because the server has no tool for them** (its reference lists 30 tools, page
  updated 2026-11-26, read 2026-12-29
  `[source: https://developers.google.com/workspace/gmail/api/reference/mcp]`):
  - `users.messages.attachments.get`, for the bytes of one attachment. Google sends its MCP callers
    there: "use the Gmail API users.messages.attachments.get method to get message attachments"
    `[source: https://developers.google.com/workspace/gmail/release-notes, entry of 2026-12-01, read 2026-12-29]`.
  - For triggers, the signal that mail arrived and never the mail: `users.getProfile` (whose mailbox
    this is), `users.watch`, `users.stop` and `users.history.list` (the ids of new messages). No
    Google page read says these are allowed or refused for an agent.
- **Vendor, read 2026-12-29.**
  - Workspace Updates, 2026-11: "AI agents or similar access tools must use Workspace MCP servers or
    the Workspace CLI to access Workspace data, rather than calling Workspace REST APIs directly.
    Technical enforcement begins on February 1, 2027."
    `[source: https://workspaceupdates.googleblog.com/2026/11/mcp-servers-cli-standardized-usage-tiers-now-available.html]`
  - What enforcement is, on the usage tiers page (updated 2026-12-09): from that date agents "that call
    Google Workspace REST APIs directly instead of MCP are limited to Standard Tier quotas, regardless
    of the tier selected" `[source: https://developers.google.com/workspace/guides/quota-usage-tiers]`.
    No page read says that such a call is refused.
  - The Workspace AI Tools Addendum (last modified 2026-12-21; the tiers page says it "takes effect"
    on 2027-02-01), clause 1: "The GWS Access Tool must use a Google MCP where the GWS Access Tool is
    or is driven by an AI Agent, an AI Harness or an AI model, or systematically retrieves user data
    for indexing, embedding, or querying by an AI model."
    `[source: https://workspace.google.com/terms/ai-tools/]`. It names no exception for a method the
    server lacks, so a strict reader could still object to the five calls above.
- **Why triggers do not search instead.** `search_threads` counts as ten requests and `get_message` as
  one, against 5,000 a day for the whole project
  `[source: https://developers.google.com/workspace/gmail/api/guides/quotas, updated 2026-12-12, read 2026-12-29]`.
  A search for each notice would let one busy mailbox use up what every other person's chats need.
- **What was proven.** Tests with made-up server answers in the shape of the reference page. Not run
  against a real mailbox. Seen working on 2026-12-20 with self-addressed mail: `send_composed_email`
  (new message, saved draft, changed draft).
- **If Google refuses the trigger calls,** the trigger shows its owner that Gmail refused to watch the
  mailbox, and nothing else stops. Leaving `GMAIL_PUBSUB_TOPIC` unset keeps Gmail triggers off.
- **Status.** Closed in code on 2026-12-29, not live. User-initiated Drive import and export call the Drive
  REST API `[code: apps/web/lib/connectors/google-drive-files.ts:5]`,
  `[code: apps/web/lib/connectors/google-docs-export.ts:8]`: a person picks the file and no model is
  involved. Google says of apps that serve both, "create a separate OAuth client for the AI agent and
  mark only that client as agentic" (release notes, entry of 2026-10-12).

### N2. The Google OAuth client in use is not marked as an agent client (before submission)

**Done on 2027-01-02.** Production uses the new client "AGIWORKFORCE assistant", created on 2027-01-01
with the agent mark; the new video shows it, and all four connectors completed consent and every tool
in the video through it on a local server, `users.messages.attachments.get` included. The rest of this
section is the record of how it was found.

- **Today.** Established on 2026-12-20: the client in use is not marked as an agent client. The
  Google Auth Platform, Clients page of the project "AGI Workforce Connectors", read without
  changing anything on 2026-12-20 (console reading reported by the lead), shows one OAuth client:
  "AGI Workforce web", type Web application, created 2026-09-29. Its "Use this client for an
  AI-powered agent" checkbox is not ticked, and the control is enabled, so the console offers to
  change it on this existing client. Its three authorized redirect URIs are all the connector
  callback path `/api/connectors/oauth/callback` (the production host and localhost ports 3000 and
  3001), so it serves connectors only, not ordinary sign-in. Through this unmarked client the four
  Google connectors completed consent (`audit/registers/known-flaws.md`,
  `CONNECTOR-GOOGLE-OAUTH-APP-UNVERIFIED-01`), and on 2026-12-19 and 2026-12-20 reads and a Gmail
  draft ran through the connectors (lead's report;
  `docs/work/connectors-readiness/google-verification-demo-video.md`, "Recorded on 2026-12-19",
  "Second recording"); the invalid token error the MCP setup page describes for an unmarked client
  was not observed. Our broker sends whatever pair is in `CONNECTOR_OAUTH_GMAIL_CLIENT_ID` and
  `CONNECTOR_OAUTH_GMAIL_CLIENT_SECRET` `[code: apps/web/lib/connectors/oauth-registry.ts:115-135]`,
  so the fix is a console action, not code.
- **Vendor.** Google's credentials page says the setting is optional, that it cannot be changed
  once the client exists ("can't change this setting after you create the client"), and to create
  separate clients when an app has both agent and ordinary features; it says nothing of clients
  created before the setting existed
  `[source: https://developers.google.com/workspace/guides/create-credentials, read 2026-12-20]`.
  The MCP setup page says a client calling the Workspace MCP servers must have the setting, that
  without it requests fail with a generic "invalid token" error or a 401 or 403 permission error,
  and that an existing client that supports the setting can have it selected, while one that
  cannot be updated needs a new client with it selected
  `[source: https://developers.google.com/workspace/guides/configure-mcp-servers, read 2026-12-20]`.
  The two pages still disagree about existing clients; the console's enabled control agrees with
  the MCP setup page for this client. Why the unmarked client works with the MCP servers today
  (enforcement not yet on, or not applied to this client) is not stated on either page `[unknown]`.
- **A stricter vendor page, read 2026-12-29.** Gmail release notes, entry of 2026-10-12: "Starting
  November 11, 2026, Google Workspace MCP servers will reject requests from any app or integration
  whose OAuth client is not marked as agentic", and clients "not marked as agentic by November 12,
  2026 will remain non-agentic and can't call Google Workspace MCP servers. To use MCP after this
  date, you will need to create a new OAuth client marked as agentic and update your app to use it."
  `[source: https://developers.google.com/workspace/gmail/release-notes]`. Our unmarked client still
  worked on 2026-12-20, so Google was not refusing it then; it may begin at any time, and then all
  four Google connectors stop. This page says to make a new client, not to tick the old one.
- **Not established.** Whether the direct Gmail REST calls in N1 keep working with a token from a
  marked client `[unknown]`; whether ticking the setting changes the consent screen or invalidates
  the existing grants `[unknown]`.
- **What enforcement would break.** If Google starts refusing the unmarked client, every Gmail,
  Google Calendar, Google Drive and Google Contacts tool that dials Google's MCP servers fails
  (the four server addresses are in `apps/web/lib/connectors/directory/sources/first-party.json`),
  including, since 2026-12-20, `send_draft`, `send_composed_email` and
  `create_draft_with_attachments` (N1). A refused call returns an error to the person and nothing
  is sent or read (`[code: apps/web/lib/connectors/gmail-actions.ts:312-334]` for the Gmail send
  and draft tools). Since 2026-12-29 it also stops `read_attachments` and the Gmail triggers, which
  read mail through the same server.
- **Engineering order (an engineering decision of 2026-12-20, not a Google requirement).** The
  live client is not ticked yet. Waiting for N1 to close is not the condition, because the Gmail
  triggers cannot move to Google's server while its live tool list has no watch or history tool
  (N1), so N1 may stay partly open. Instead: (1) the founder creates a second OAuth client in the
  same Google Cloud project, type Web application, with "Use this client for an AI-powered agent"
  ticked and the redirect URI `http://localhost:3000/api/connectors/oauth/callback`, and hands its
  pair to the local test server; (2) engineering connects the seeded test account through it and
  runs one call to Google's Gmail MCP server, one attachment read over the Gmail REST API and,
  where the local server can, one trigger registration over REST, and records what each returned;
  (3) if all work, the live client is ticked (or production's Gmail pair in
  `CONNECTOR_OAUTH_GMAIL_CLIENT_ID` and `CONNECTOR_OAUTH_GMAIL_CLIENT_SECRET` is pointed at a marked
  client) and all four Google connectors are run once through consent and a tool call; if the REST
  calls fail with a marked client, the live client stays unmarked until `read_attachments` and the
  triggers no longer use the REST API. The demo is recorded only after this. Step (2) answers the
  first "Not established" question; whether ticking the live client changes its consent screen or
  invalidates existing grants stays `[unknown]` until step (3).
- **Closes it.** The client production uses shows "Use this client for an AI-powered agent" ticked
  in the console, and all four Google connectors have completed consent and a tool call through it
  afterwards.
- **Tracked.** Founder actions "[Connectors] Google console: the connector client is not marked for
  an AI-powered agent (N2, 2026-12-20)" and "[Connectors] Google verification for Gmail".

### N3. What Google returned is removed at disconnect; answers that quote it stay (built 2026-12-29)

- **Vendor, read 2026-12-29.** The Workspace AI Tools Addendum (last modified 2026-12-21, in effect
  from 2027-02-01) says in clause 2(d) that you may not "Retain any user data obtained via GWS Access
  Tools or any Google Technical Information after you have disconnected the GWS Access Tool or
  revoked its access to the GWS Access Point(s)" `[source: https://workspace.google.com/terms/ai-tools/]`.
  The Workspace user data policy (2026-09-03) adds: "Honor user requests to delete their data" and
  asks for help pages that explain how to do it
  `[source: https://developers.google.com/workspace/workspace-api-user-data-developer-policy]`.
- **Leaders, read 2026-12-29.** Both keep it. ChatGPT: "Disconnecting an app does not automatically
  delete existing or archived conversations"
  `[source: https://help.openai.com/en/articles/20001494-connecting-and-managing-app-accounts-in-chatgpt]`.
  Claude keeps it with the chat until the chat is deleted and does not mention disconnecting
  `[source: https://support.claude.com/en/articles/10166901-use-google-workspace-connectors]`.
- **Decision (D2).** The stricter rule, for what Google returned; the leaders' practice, for what
  people and AGI wrote.
- **Goes, for every Google connector and for a custom server on a Google address**
  `[code: apps/web/lib/connectors/google-disconnect-results.ts]`: the tool results in chats and in
  their activity log, with their sources, files and errors; the same results in run logs, run
  operations and approval checkpoints; the views a connector drew; finished background task results;
  the cached responses; the saved summary a long chat keeps of its older part (since 2027-01-01);
  and the mail or event a trigger carried, in its finished job. The call itself
  stays, with "Removed when this connector was disconnected." in place of its result.
- **Stays, and is named before the click and on the help page:** the person's messages, AGI's
  answers and drafts, which may quote a mail, and Drive files added to a project. Deleting the chat
  or the file removes them. Reasoning text and reports in the chat stay with it too. Uninstalling a
  plugin disconnects the connectors it added, so that question names the loss as well. Where the
  server's address is not known at the question, it says what happens for a Google connector.
- **When.** At the disconnect, for up to five seconds, then again in the daily job
  `/api/cron/renew-gmail-watches` until a pass at least an hour after the disconnect finds nothing
  left. That second look catches a turn that was still running, and connections ended before this
  change. It also clears the account's email address from those older rows. `results_erased_at` on
  the grant row records it (migration 0518). The connection that ended first goes first, and one
  account gets at most a minute of a pass. Every write checks again that the connection is still
  over: a person who connects again meanwhile keeps everything, until the next disconnect.
- **Not removed at once.** Trimmed copies of large results and cached reads expire within a day.
  Encrypted backups follow their own retention. A legal hold keeps its rows until it ends, and the
  daily job removes them after that. A hold that covers every kind of content keeps the mail a
  trigger carried too, and one in any workspace of the person keeps their connector views, which do
  not record a workspace. Results of background tasks go even under a hold: that table only passes
  a result on to a chat and deletes its own rows within 37 days, hold or not. A connection ended on Google's side only is marked "Reconnect"
  and removes nothing until the person presses Disconnect here.
- **Not established.** The addendum does not define "you", and does not say whether one person's
  disconnect starts 2(d) for that person `[unknown]`. We act as if it does. Whether an answer that
  quotes a mail counts as "user data obtained via" the tool is not stated either `[unknown]`; ask
  Google in the verification thread. Google Technical Information excludes user data; our nearest
  store is the MCP discovery cache, with a 24-hour lifetime
  `[code: apps/web/lib/connectors/mcp-runtime-cache.ts:19]`.
- **Proved** with made-up results on a local database, never with a Google account
  (`apps/web/lib/connectors/__tests__/google-disconnect-results.live.test.ts`).

### N4. Gmail reads run without a per-call confirmation under the default approval setting

- **Today.** A web account's default approval setting is `autonomous`
  `[code: packages/contracts/types/src/tool-approval-policy.ts:13]`,
  `[code: apps/web/shared/types/toolApprovalPolicy.ts:29-30]`. Under it, and under
  `auto_approve_read_only`, a declared read runs without asking
  `[code: apps/web/app/api/llm/v1/chat/completions/lib/tool-metadata.ts:1248-1256,1287-1307]`; the
  Gmail reads `search_threads`, `get_thread`, `get_message`, `list_drafts`, `list_labels` and
  `read_attachments` are declared reads `[code: apps/web/app/api/llm/v1/chat/completions/lib/tool-metadata.ts:774-788,816-822]`.
  Drafts and sends ask every time.
- **Vendor.** Under "Transparent and accurate notice and control", the Workspace API user data
  policy requires requesting access in context and saying how the data will be used, and gives as
  an example granularly requiring users to confirm each MCP, tool, skill or other agentic
  invocation
  `[source: https://developers.google.com/workspace/workspace-api-user-data-developer-policy, read 2026-12-07]`.
  It is given as an example of the requirement, not as a separate rule.
- **Leader practice.** Claude asks before each action outside its Auto mode and lets actions run
  unasked in Auto mode `[source: support.claude.com article 10166901, read 2026-12-07]`.
- **Closes it.** Founder decision D4 below; then either ask before every Google read whatever the
  setting, or answer the reviewer with the in-context notice we give.
- **Tracked.** `CONNECTOR-GMAIL-READS-UNCONFIRMED-01`.

### N5. Outlook data is not held to the no-training and no-memory rule Google data has

- **Today.** Chats that can reach Google data go only to models whose provider keeps inputs out of
  training, and Memory does not save from them; the list of connectors that triggers this has no
  Microsoft connector `[code: apps/web/lib/connectors/google-user-data.ts:17-28]`. A chat holding
  Outlook mail can reach a model whose provider may train, and Memory can save from it.
- **Vendor.** The Microsoft APIs Terms of Use have no training clause; they bar advertising use
  (3(b)(12)), require collecting no more than needed (3(b)(4), 3(b)(5)) and require retention and
  deletion policies (5(c))
  `[source: https://learn.microsoft.com/en-us/legal/microsoft-apis/terms-of-use, October 2025 version, read 2026-12-07]`.
  The rule here is ours: the stricter practice wins, and Claude states it does not train on Google
  connector data.
- **Closes it.** Apply the Google routing and memory rule to `outlook`, `onedrive`, `sharepoint` and
  `teams`, then publish it (N6).
- **Tracked.** `CONNECTOR-OUTLOOK-DATA-TRAINING-MEMORY-01`.

### N6. The public pages say nothing about Microsoft data (before submission)

- **Today.** `/privacy`, `/terms`, `/data-use` and `/subprocessors` contain no Microsoft, Outlook or
  OneDrive text (search of `apps/web/app/privacy/page.tsx`, `apps/web/app/terms/page.tsx`,
  `apps/web/app/data-use/page.tsx` and `apps/web/app/subprocessors/page.tsx`, 2026-12-07, repeated
  2026-12-26).
- **The Google half is closed.** Those pages used to say that connectors are coming soon and cannot
  be connected yet, which stopped being true when the four Google connectors were released (N8).
  Pull request 715 corrected the Google section and the health paragraph of `/privacy`, the
  supported countries page and the DPA, and merged on 2026-12-20. The Google section now reads
  "Which connectors you can connect depends on what is offered to your account; wherever a Google
  connector is offered and you connect it, this section says how the Google data it receives is
  handled." `[code: apps/web/app/privacy/page.tsx, section s-google]`. The live site printed the
  privacy version of 2026-12-21, which carries this wording, when it was read on 2026-12-24 and
  2026-12-25 (`docs/compliance/policy-versions.json`, `publications` and `documents.privacy`), so the
  Google submission no longer waits on it.
- **Vendor.** The Microsoft APIs Terms 5(d) require a written privacy statement describing our
  practices for that data, as protective as Microsoft's; 5(e) requires a link to
  `https://account.live.com/consent/Manage` and/or `https://myapps.microsoft.com` where users can
  revoke consent, when sign-in UI is not Microsoft's `[source: Microsoft APIs Terms of Use, read 2026-12-07]`.
  Microsoft shows the consent screen itself, so 5(e) may not strictly apply; include the links anyway.
- **Closes it.** Publish a Microsoft user data section; a draft is in "Draft, not published" below.
  It can only be published once N5 is closed, or with its AI training and Memory rows rewritten to
  what is true.
- **Tracked.** `CONNECTOR-MICROSOFT-DATA-POLICY-PAGES-01`.

### N7. OneDrive and SharePoint file reads no longer depend on pre-authenticated links (closed in code for the web product)

- **Today.** `read_file` (OneDrive, SharePoint) asks Graph for the item's `/content` with the Graph
  token it already holds `[code: apps/web/lib/connectors/microsoft-graph.ts, driveItemContent]`. It
  takes the file from that answer, and while Graph still answers with a redirect it follows the
  redirect without the token. No permission was added. Tested against made-up answers of both kinds
  on 2026-12-29; not run against a Microsoft account.
- **Still open, not public.** The retained Tauri app (not the public Desktop) uploads chunks to an
  upload session's `uploadUrl` without a token
  `[code: apps/desktop/src-tauri/src/integrations/cloud/one_drive.rs, resumable_upload]`. Microsoft
  offers no Graph alternative for an upload session, so that app would need a SharePoint token.
- **Vendor.** Microsoft 365 Developer Blog, posted 2026-10-08, read 2026-12-29
  `[source: https://devblogs.microsoft.com/microsoft365dev/?p=26170]`. From 2027-04-01: "Affected APIs
  stop returning 302 redirects to pre-authenticated URLs, and SharePoint Online URLs returned in
  response bodies no longer carry a tempauth token." For the redirect calls, "Download a file" among
  them: "No 302 redirections are returned. Your app must not intercept or depend on the redirect; it
  receives the content directly." Microsoft's cmdlet page says the same of "Drive item /content":
  "Content is returned directly instead of through an HTTP 302 redirect to a temporary authentication
  URL." `[source: https://learn.microsoft.com/en-us/powershell/module/microsoft.online.sharepoint.powershell/set-spotenantpreauthsettings, read 2026-12-29]`.
  The post prefers `contentStream`, but that call is still documented for the beta version only,
  which Microsoft does not support in production
  `[source: https://learn.microsoft.com/en-us/graph/api/driveitem-get-contentstream, read 2026-12-29]`.
  Neither page speaks of personal OneDrive accounts; the same `/content` call covers them
  `[source: https://learn.microsoft.com/en-us/graph/api/driveitem-get-content, read 2026-12-29]`.
- **Closes the rest.** A SharePoint-audience token in the Tauri app, or removing its OneDrive upload.
- **Status.** Closed in code for the web product on 2026-12-29, not live. The Tauri upload above has
  no register row.

### N8. Connectors on the Free plan (closed in code)

- **Today.** Closed by D-2026-12-07-04, which puts connectors on every plan, Free included, with
  usage as the meter `[code: docs/decisions/2026-12-07-skills-and-connectors-on-every-plan.md:12]`;
  it supersedes D-2026-11-28-28 for connectors
  `[code: docs/decisions/2026-11-28-founder-decisions.md:208]`. The capability is
  `connectors: CLOUD_CHAT_TIERS` `[code: packages/contracts/types/src/billing-catalog.ts:351]`, a
  list that includes `free` `[code: packages/contracts/types/src/billing-catalog.ts:315-324]`, and
  Free has `maxConnectorTools: 25` `[code: packages/contracts/types/src/billing-catalog.ts:860]`.
  The global release state is still `coming_soon`
  `[code: packages/contracts/types/src/connector-release.ts:14]`, but `gmail`, `google-calendar`,
  `google-contacts` and `google-drive` are on the selective release list
  `[code: packages/contracts/types/src/connector-release.ts:22-40]` (`gmail` at `:29`); `outlook`
  is not on it, so Outlook stays held back. A released connector is offered only where its OAuth
  client and descriptor are configured
  `[code: apps/web/lib/connectors/oauth-registry.ts:125-135,154-158]`.
- **Vendor and leaders.** Claude offers its Google Workspace connectors to all users
  `[source: support.claude.com article 10166901, read 2026-12-07]`. Google's Standard Tier allows up
  to 5,000 MCP requests a day per project per product, shared by every user of the project; the
  Scaled Tier needs a Cloud Billing account and a quota request, and Gmail, Calendar and Drive MCP
  are billed from the first request there, with billing enforced from 2027-04-01
  `[source: https://developers.google.com/workspace/guides/quota-usage-tiers, read 2026-12-07]`.
- **Closes it.** Closed in code by D1 below. The vendor request quota is still the founder's to
  watch (D1).

### N9. Google's reviewer and the demo can reach Gmail (closed for Gmail in code; Outlook open)

- **Today.** Closed for Gmail in code. The OAuth callback still refuses any connector that is not
  released `[code: apps/web/lib/connectors/finish-authorization.ts:65]`, and `gmail` is now released
  and offered on every plan (N8). The founder answered the release question for Gmail on 2026-12-19
  (`audit/decisions/founder-actions.md`, "[Connectors] Release switch"). What remains:
  - Production offers Gmail only once `CONNECTOR_OAUTH_GMAIL_CLIENT_ID`,
    `CONNECTOR_OAUTH_GMAIL_CLIENT_SECRET` and the `gmail` descriptor are set in Vercel Production
    `[code: apps/web/lib/connectors/oauth-registry.ts:125-135,154-158]`; whether they are set there
    was not established `[unknown]`. The demo was recorded on a local test build
    (`docs/work/connectors-readiness/google-verification-demo-video.md`, "Recorded on 2026-12-19").
  - While the app is unverified, the account gate (N13) refuses a new Google account that holds no
    Google grant once the count reaches the limit `[code: apps/web/lib/connectors/google-account-gate.ts:204-214]`.
    Neither the gate nor the callback has a tester or reviewer exception
    `[code: apps/web/lib/connectors/google-account-gate.ts:193-215]`,
    `[code: apps/web/lib/connectors/finish-authorization.ts:60-65]`. Whether Google's
    reviewer signs in with a Google account of their own was not established `[unknown]`.
  - `outlook` is not released, so the callback still refuses it.
- **Vendor.** The demo video must show the real consent screen and each feature using a sensitive
  or restricted scope `[source: https://support.google.com/cloud/answer/13464321, read by the 2026-12-07 research pass]`.
- **Closes it.** For Gmail: confirm the Production configuration and keep the Google account count
  below the limit while the review is open (runbook section 1, "Google account limit before
  verification"). For Outlook: release `outlook` (founder action "[Connectors] Release switch"), or
  an engineering gate that admits named review accounts only.

### N10. `gmail.send` is redundant beside `gmail.compose` (closed for the web product)

- **Today.** Closed for the web product on 2026-12-19. The Gmail ceiling admits
  the sign-in scopes (`openid`, `userinfo.email`, `email`; N14), `gmail.readonly` and
  `gmail.compose`, and not `gmail.send`
  `[code: packages/contracts/cloud-contracts/src/connector-scopes.ts:26,33,50]`; a descriptor scope
  above the ceiling is dropped. `send_message`, `reply` and `send_composed_email` accept any one of
  `gmail.send`, `gmail.compose`, `gmail.modify` or full mail access (`reply` also needs a read scope),
  and `send_draft` needs `gmail.compose`, `gmail.modify` or full mail access
  `[code: packages/contracts/cloud-contracts/src/connector-scopes.ts, the gmail entry of
CONNECTOR_TOOL_SCOPE_REQUIREMENTS]`. The two Gmail scopes the ceiling admits satisfy each of these
  tools, and none needs `gmail.send`. `forward` needs `gmail.modify` or full mail access and is
  withheld (2027-01-01). `apps/web/lib/connectors/gmail-actions.ts` no longer names `gmail.send` (search,
  2026-12-20); its reconnect prompt carries no scope list of its own
  `[code: apps/web/lib/connectors/gmail-actions.ts:204-218]`, and its test asserts that the prompt lists
  the scopes the Gmail descriptor requests
  `[code: apps/web/lib/connectors/__tests__/gmail-send-composed-email.test.ts:120,135]`. The
  runbook's Google scope table asks for `gmail.readonly` and `gmail.compose` as Gmail's own scopes,
  beside the identity scopes every Google connector carries
  (`docs/runbooks/connector-oauth-apps.md`, Google section, step 7).
- **Vendor.** `users.messages.send` accepts any one of `gmail.send`, `gmail.compose`,
  `gmail.modify` or full mail access
  `[source: https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/send, read 2026-12-07]`,
  and the scopes page asks for the most narrowly focused scope
  `[source: https://developers.google.com/workspace/gmail/api/auth/scopes, read 2026-12-07]`. With
  `gmail.compose` granted, `gmail.send` adds nothing, and a reviewer can reject a scope that adds
  nothing.
- **Retained Tauri app.** The Tauri desktop app kept in the repository, which is not the released
  desktop product, has its own Gmail definition that requests `gmail.readonly` and `gmail.send` and
  not `gmail.compose`
  `[code: apps/desktop/src/features/connectors/connectorDefinitions.ts:73-76]`,
  `[code: apps/desktop/src-tauri/src/sys/commands/mcp_oauth.rs:372-373]`. There `gmail.send` is the
  only scope that sends, so it is not redundant. It affects this verification only if that app is
  released under the same Google OAuth client. Before such a release, either change both of its
  Gmail scope lists to `gmail.readonly` and `gmail.compose` and confirm its send path works with
  that grant, or add `gmail.send` to the verification request with its own justification and demo
  shot. Whether a separate client in the same Google Cloud project would share this verification
  was not established `[unknown]`.
- **Closes it.** Nothing remains for the web product: declare exactly the rows marked **Submit** in
  "Scopes and justifications" below, none of which is `gmail.send`.

### N11. Microsoft's email API terms limit use to sync and backup unless the customer grants more

- **Today.** The Outlook tools search, read and send mail for the assistant
  `[code: apps/web/lib/connectors/microsoft-graph.ts:302-512]`.
- **Vendor.** Microsoft APIs Terms 3(c): unless use permissions are expressly and specifically
  granted by customers in connection with our application, the email protocols and APIs may be used
  only to sync or back up mail, calendar and contacts `[source: Microsoft APIs Terms of Use, read 2026-12-07]`.
- **Our reading.** The user's (or tenant administrator's) consent to the delegated permissions in
  our app is that express grant `[unknown, our reading]`. Founder decision D7.

### N12. Microsoft recommends a certificate; our broker supports only client secrets

- **Today.** `tokenAuthMethod` is `client_secret_post`, `client_secret_basic` or `none`
  `[code: apps/web/lib/connectors/oauth-registry.ts:67-70]`. A secret expires and must be rotated by
  hand.
- **Vendor.** Microsoft recommends a certificate over a secret
  `[source: https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app, read by the 2026-12-07 research pass]`.
  It is a recommendation, not a requirement. No register row; recorded so the attestation answer
  about credentials is accurate.

### N13. Gmail is offered before Google verifies the app, behind a limit on new Google accounts

- **Today.** Gmail, Google Calendar, Google Drive and Google Contacts are offered while Google has
  not verified the OAuth app (D-2026-12-20-01 in
  `docs/decisions/2026-12-20-google-connectors-before-verification.md`). Every person sees Google's
  "Google hasn't verified this app" page before consent. The product stops starting new Google
  sign-ins once its count of Google accounts reaches a configured limit, 80 by default and never
  above Google's 100 `[code: apps/web/lib/connectors/google-account-gate-config.ts:12,21,37-43]`.
  Only the start of a new authorization is gated: the callback, token refresh and tool calls never
  read the gate, and a person who already holds a live Google grant, or an unfinished Google
  consent, may still start one `[code: apps/web/lib/connectors/google-account-gate.ts:41-43,204-214]`.
  When the count cannot be read the gate refuses new starts
  `[code: apps/web/lib/connectors/google-account-gate.ts:134-152,214]`. The refusal tells the person
  that Google is still verifying the app and that their existing Google connections keep working
  `[code: packages/contracts/types/src/connector-release.ts:63-71]`.
- **Vendor.** An unverified app has a lifetime cap of 100 new users
  `[source: https://support.google.com/cloud/answer/13464321 and https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification, read by the 2026-12-07 research pass]`;
  the console showed 2 of 100 users on 2026-12-19 (D-2026-12-20-01).
- **Not a guarantee.** Our count is a lower bound on Google's: Google's figure is lifetime and also
  counts disconnected grants, test users and erased accounts, and near the limit every start within
  one count lifetime (at most 60 seconds) is admitted. The limit's margin is therefore not a bound,
  and the runbook has the operator compare the console's figure with ours and lower the limit as
  the gap grows (D-2026-12-20-01; runbook section 1, "Google account limit before verification").
  Do not tell Google, or users, that the gate keeps the app under the cap.
- **Closes it.** Google verifies the app; then `CONNECTOR_GOOGLE_OAUTH_APP_VERIFIED=1` turns the
  gate off `[code: apps/web/lib/connectors/google-account-gate-config.ts:57-70]`.
- **Tracked.** `CONNECTOR-GOOGLE-OAUTH-APP-UNVERIFIED-01`.

### N14. Gmail requested the profile scopes but read only the email address (closed in code for Gmail)

- **Today.** Closed in code for Gmail by the change of 2026-12-20. The broker now adds only `openid` and
  `https://www.googleapis.com/auth/userinfo.email` to a Google authorization
  `[code: packages/contracts/cloud-contracts/src/connector-scopes.ts:26,866-876]`,
  `[code: apps/web/lib/connectors/oauth-scope-allowlist.ts:53-63]`. No Google ceiling except
  `google-contacts` admits `profile` or `userinfo.profile`
  `[code: packages/contracts/cloud-contracts/src/connector-scopes.ts:33-34,49-77]`, so a descriptor
  that lists them for Gmail, Drive or Calendar has them dropped with a logged warning
  `[code: apps/web/lib/connectors/oauth-registry.ts:159-168]`. The Gmail ceiling still admits the
  short `email` beside `userinfo.email` `[code: packages/contracts/cloud-contracts/src/connector-scopes.ts:33,50]`,
  and `canonicalConnectorScope` reads Google's `userinfo.email` and `userinfo.profile` and the
  short `email` and `profile` as one permission each
  `[code: packages/contracts/cloud-contracts/src/connector-scopes.ts:265-282]`. Seen in the running
  app on 2026-12-20 (local test build, only the start route's authorization address read, no
  consent given): the Gmail authorization request carries `gmail.readonly`, `gmail.compose`,
  `openid` and `userinfo.email`, with a local descriptor that lists no sign-in scope for Gmail
  (evidence file `connectors-google-sign-in-scopes-2026-12-20.json`, kept outside the repository).
  Not exercised: a completed Google consent with
  the narrower request.
  The account label that names the connected account reads only the ID token's `email` claim, falling
  back to `preferred_username` or `upn` `[code: apps/web/lib/connectors/accounts.ts:11,14-31]`,
  `[code: apps/web/lib/connectors/oauth-client.ts:190]`, `[code: apps/web/lib/connectors/mcp-discovery.ts:376]`;
  the code says the identity scopes are there so the ID token's email claim names the account
  `[code: packages/contracts/cloud-contracts/src/connector-scopes.ts:22-26,859-865]`. Those two calls are
  the only readers of the ID token under `apps/web/lib/connectors`, and nothing there reads the
  name or picture the profile scopes release (search, 2026-12-20; the rest of the repository was
  not searched). The Contacts connector's `get_user_profile` tool does need a profile scope
  `[code: packages/contracts/cloud-contracts/src/connector-scopes.ts:421]`; Gmail has no such tool.
  `userinfo.profile` is now requested only by Contacts, through its descriptor; the broker never
  adds it `[code: packages/contracts/cloud-contracts/src/connector-scopes.ts:859-865]`.
- **What remains.** The Data access declaration must list what is requested. Data Access is one
  list for the whole Google Cloud project, so declare `userinfo.profile` only if Contacts is
  submitted with Gmail (D5). A Production `gmail` descriptor that still lists the five sign-in
  scopes is harmless: the profile scopes are dropped with a warning and the short `email` is read
  as the same permission as `userinfo.email`, though it still appears in the request (as it does
  for Drive and Calendar in the evidence file above, whose local descriptors list all five); trim the
  descriptor to the two Gmail scopes, as `docs/runbooks/connector-oauth-apps.md` step 7 says
  ("leave them out of the descriptor"). What the Production descriptor lists was not established
  `[unknown]`.
- **Vendor.** An app requesting sensitive or restricted scopes must request only the narrowest
  scopes it needs `[source: https://support.google.com/cloud/answer/13464321, read 2026-12-20]`.
  Google's OpenID Connect page says the scope list must start with `openid` and then include
  `profile`, `email` or both
  `[source: https://developers.google.com/identity/openid-connect/openid-connect, read 2026-12-20]`,
  so `openid` with `email` is the smallest sign-in request.
- **Closes it.** Closed in code for Gmail, Drive and Calendar by the change above. What is left is
  the declaration and the Production descriptor under "What remains"; the scope table below lists
  what Gmail now requests.
- **Tracked.** No register row yet.

## Google: Gmail

### Consent screen (Google Auth Platform, Branding)

| Field                         | Value                                                                                                                           |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| User type                     | External                                                                                                                        |
| App name                      | AGI Workforce (`COMPANY_SITE_NAME` in `packages/contracts/types/src/product-names.ts`)                                          |
| User support email            | **FOUNDER SUPPLIES**: the signed-in Google account or a Google Group it manages; Google refuses other addresses                 |
| App logo                      | **FOUNDER SUPPLIES**: square PNG, 120 x 120 px, under 1 MB, the logo the site shows                                             |
| Application home page         | `https://agiworkforce.com` (its footer links Privacy and Terms, `apps/web/features/marketing/components/system/nav.ts:228-232`) |
| Application privacy policy    | `https://agiworkforce.com/privacy` (Google section at `https://agiworkforce.com/privacy#s-google`)                              |
| Application terms of service  | `https://agiworkforce.com/terms`                                                                                                |
| Authorized domains            | `agiworkforce.com` (must be verified in Search Console by an owner of the project)                                              |
| Developer contact information | **FOUNDER SUPPLIES**: an address that is read                                                                                   |

The routes come from `CANONICAL_POLICY_ROUTES` in `apps/web/lib/legal-constants.ts`. The OAuth
client: type Web application, "Use this client for an AI-powered agent" ticked, authorized
redirect URI `https://agiworkforce.com/api/connectors/oauth/callback`. This is the target state.
The client in use today is "AGI Workforce web", not ticked; it is ticked, or production's pair is
pointed at a marked client, only after the second-client test in N2's engineering order.

### Scopes and justifications (Data access)

The Gmail ceiling admits five scopes: the sign-in scopes `openid`, `userinfo.email` and its short
form `email`, and `gmail.readonly` and `gmail.compose`; it no longer admits `profile` or
`userinfo.profile` (the change of 2026-12-20, N14)
`[code: packages/contracts/cloud-contracts/src/connector-scopes.ts:26,33,50]`. The descriptor in
`CONNECTOR_OAUTH_PROVIDERS_JSON` (set by the founder in Vercel) decides which Gmail scopes are
requested, and anything above the ceiling is dropped with a logged warning
`[code: apps/web/lib/connectors/oauth-registry.ts:159-168]`. It does not decide the two sign-in
scopes the broker adds: every Gmail authorization request carries `openid` and `userinfo.email`
whatever the descriptor lists, as long as it lists at least one scope
`[code: apps/web/lib/connectors/oauth-scope-allowlist.ts:53-63]`,
`[code: packages/contracts/cloud-contracts/src/connector-scopes.ts:866-888]`. With a descriptor
listing the two Gmail scopes, Google's authorization address therefore asks for four scopes:
`gmail.readonly`, `gmail.compose`, `openid` and `userinfo.email`
`[code: apps/web/lib/connectors/oauth-registry.ts:335-336]`, seen in the running app on 2026-12-20
(N14). A descriptor that also lists `email` adds it as a fifth string, which the code reads as the
same permission as `userinfo.email` (N14). The third demo cut's Gmail connect shows Google's
sign-in page before the Gmail consent screen
(`docs/work/connectors-readiness/google-verification-demo-video.md`, "Third cut", seen 2026-12-20);
that was with the wider request that still carried the profile scopes, and what Google shows for
the narrower request was not seen `[unknown]`.
`gmail.send` is not requested: the ceiling stopped admitting it on 2026-12-19 (N10).

Declaring them in Data Access. Google says to declare every scope the app requests on the Data
Access page, and that the scopes Google Sign-In needs are pre-filled in its **Non-sensitive scopes**
section
`[source: https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification, read 2026-12-20]`.
Google's scope list gives the sign-in scopes as three entries, `openid`,
`https://www.googleapis.com/auth/userinfo.email` and
`https://www.googleapis.com/auth/userinfo.profile`, none marked sensitive
`[source: https://developers.google.com/identity/protocols/oauth2/scopes, read 2026-12-20]`, and a
justification is asked only for sensitive or restricted scopes
`[source: https://support.google.com/cloud/answer/15549135, read 2026-12-20]`. No Google page read
names those three as the pre-filled non-sensitive set, so their class is `[unknown]` (2026-12-20);
that they are non-sensitive is our reading of those pages, and the console's label wins. `email` and `profile` have no entry of their own in that list; Google's OpenID
Connect page shows a request for `email` answered with both `email` and `userinfo.email`
`[source: https://developers.google.com/identity/openid-connect/openid-connect, read 2026-12-20]`,
so declaring the long forms covers the short forms `[inferred]`. For Gmail, the rows marked
**Submit** without a condition are what is requested (the descriptor lists the two Gmail scopes
and the code adds `openid` and `userinfo.email`); declare in Data Access exactly those rows, plus
the conditional `userinfo.profile` row only if Contacts is submitted. The Data Access list saved
on 2026-12-19 holds eleven scopes for the four Google connectors
(`docs/work/connectors-readiness/google-verification-demo-video.md`, "Decided before recording"),
which is the eight data scopes plus the three sign-in entries `[inferred]`. Before submitting,
check that `openid` and `userinfo.email` are in its Non-sensitive section, and keep
`userinfo.profile` there only if Contacts is in the submission.

| Scope (prefix `https://www.googleapis.com/auth/` except `openid`, `email` and `profile`) | Class                              | Status                                                          | User-facing feature                                                                                                                                                                                                                                                  | Why a narrower scope will not do                                                                                                                                                                                                                                      |
| ---------------------------------------------------------------------------------------- | ---------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `openid`, `userinfo.email`                                                               | `[unknown]`, read as non-sensitive | Submit                                                          | Names the connected Google account by its email address, so a user with several accounts can tell them apart in Settings, Connectors.                                                                                                                                | `openid` with the email scope is the smallest sign-in request that returns the account's email address.                                                                                                                                                               |
| `userinfo.profile`                                                                       | `[unknown]`, read as non-sensitive | Submit only if Contacts is submitted                            | Not requested by Gmail since the change of 2026-12-20 (N14). Requested only by Contacts, through its descriptor, for its `get_user_profile` tool (N14).                                                                                                              | Not needed for the Gmail account label (N14). Declare it only when Contacts is in the same submission, since Data Access is one list for the project.                                                                                                                 |
| `email`                                                                                  | `[unknown]`, read as non-sensitive | Requested only if the descriptor lists it; no Data Access entry | The short form of `userinfo.email`; the broker does not add it, and the code reads it as the same permission (N14).                                                                                                                                                  | Covered by the long form `[inferred]`.                                                                                                                                                                                                                                |
| `profile`                                                                                | `[unknown]`, read as non-sensitive | Not requested; the Gmail ceiling drops it                       | None.                                                                                                                                                                                                                                                                | Not needed (N14).                                                                                                                                                                                                                                                     |
| `gmail.readonly`                                                                         | restricted                         | Submit                                                          | When the user asks in a chat, the assistant searches their mail, reads the messages and threads it finds, and reads a message's attachments (PDF, Word, Excel, PowerPoint, text) to answer questions such as "what did the landlord say about the deposit?".         | `gmail.metadata` gives headers and labels but not the body or attachments, which is what the user asks about. There is no narrower scope that reads message content. We do not request `gmail.modify` or full mail access, so we cannot change labels or delete mail. |
| `gmail.compose`                                                                          | restricted                         | Submit                                                          | The assistant writes a draft, with files the user attached in the chat if they ask, into the user's Drafts; the user reviews it, and when the user approves that specific draft it is sent. A message the user composes in a chat card is sent when they press Send. | `gmail.send` can send but cannot create or update a draft, and the draft is how the user reviews mail before it leaves. `gmail.compose` covers both.                                                                                                                  |

The Gmail classes are from Google's Gmail scopes page, read 2026-12-07; the identity classes are
from the Google pages cited above the table, read 2026-12-20. Trust the console's label if it
differs.

If the founder submits Google Calendar, Drive or Contacts in the same verification (decision D5),
their justifications are the lines under step 9 of the runbook's Google section; Google may
reassess when a restricted scope is added after an assessment.

### Demo video script

Record only after N2 is closed through step (3) of its engineering order, so the demo runs on the
marked client, and after N9 is closed; record on the build under review, in English, with a
consenting test account and harmless sample mail. The recording does not wait on N1 as a whole
(the lead's decision of 2026-12-20): N1 is a dated item (2027-02-01), not a "before submission"
one, and its remaining part cannot close on our side while Google's Gmail server has no watch or
history tool. The demo shows the review build as it is. Shots 6 to 8 exercise the three tools that
now call the Gmail MCP server (N1); shot 5 shows `read_attachments` as the review build has it,
which fetches the file from the Gmail REST API with the person's grant (N1). With that, wherever the
submission's data-use answers or justifications describe how Gmail data is reached, they must say
that attachment reads (and the Gmail triggers, if they are released by then) call the Gmail API
directly while everything else goes through Google's Gmail MCP server; the text in this file says
nothing either way today. Upload to YouTube as Unlisted. Never show a password, client secret,
token or authorization code. Rewrite the shots to the tools the review build actually has before
recording.

**Note, 2026-12-20: recordings made before these conditions held.** Three cuts were recorded on
2026-12-19 and 2026-12-20 (`docs/work/connectors-readiness/google-verification-demo-video.md`,
"Recorded on 2026-12-19", "Second recording" and "Third cut"), while N1 was open (four Gmail tools
and the Gmail triggers called the Gmail REST API directly; three of those tools moved to the server
afterwards, on 2026-12-20) and through a client not marked as an
agent client (N2, established 2026-12-20). The third cut, the one that file marks to submit, recorded
the Gmail connect while Gmail still requested `profile` and `userinfo.profile`, so its Gmail
consent screens list one permission more than the current request would produce `[inferred]`: no
consent with the narrower request has been seen (N14). The first two cuts predate Gmail's sign-in
scopes (same file, "Third cut"), so what their Gmail consent screens list against
the current request was not established `[unknown]`. No recording has been sent to Google: nothing
has been pasted into Data Access (same file, "Third cut"). Google checks that the video shows the
complete consent screen listing exactly the scopes in the submission (same file, "What Google
checks", item 2, read 2026-12-19), so a cut showing the wider Gmail request does not match a
submission of the current one.

1. **Homepage.** `https://agiworkforce.com`, scroll to the footer, show the Privacy and Terms links,
   open `/privacy#s-google` and hold on the Limited Use sentence for three seconds. Say: "This is
   AGI Workforce, an AI assistant. This video shows how it uses Gmail."
2. **Sign in.** Sign in with the test account (on a plan that includes connectors). Open Settings,
   Connectors, Gmail. Show the permission list AGI shows before connecting.
3. **Consent.** Press Connect. On Google's screen, zoom on the address bar until the `client_id`
   value is readable, then show the app name AGI Workforce, the logo and every requested scope.
   With the wider request recorded on 2026-12-20, Google showed the sign-in scopes on its own
   sign-in page before the Gmail consent screen, after its unverified-app page while the app is
   unverified; what it shows for the narrower request was not seen `[unknown]`. Show each page
   Google shows. Approve. Show Gmail as
   connected in Settings, with the connected account's address.
4. **Read (`gmail.readonly`).** In a new chat, ask: "Find the email titled AGI Gmail Connector Demo
   and summarize it." Show the approval prompt if one appears (depends on decision D4), the answer,
   then open Gmail in another tab and show the same message.
5. **Attachment (`gmail.readonly`).** Ask: "What does the PDF attached to that email say?" Show the
   answer and the attachment in Gmail.
6. **Draft (`gmail.compose`).** Ask: "Draft a reply to that email saying I agree, and attach the
   file I uploaded." Upload a harmless file first. Show the approval card, approve, open Gmail
   Drafts and show the draft with its recipient, subject, body and attachment.
7. **Send a draft (`gmail.compose`).** Ask: "Send that draft." Show the approval card naming the
   recipients, approve, open Gmail Sent and show the message.
8. **Send from a card (`gmail.compose`).** Ask: "Write an email to the test address telling them the
   meeting moved to 3 pm." Show the email card, press Send, show Gmail Sent.
9. **No training.** Open the model picker in the same chat, pick a model whose provider may train
   on inputs, and show AGI refusing to send the Google data there. Skip this shot if no such model
   is on the test account's plan.
10. **Disconnect.** Settings, Connectors, Gmail, Disconnect; confirm. Open
    `https://myaccount.google.com/permissions` and show AGI Workforce is no longer listed.

### Data use answers

The quoted block is the text to paste. Do not paste it until every note under it reads "true
today" or has been decided; the notes are for the founder, not for Google.

> **How AGI Workforce uses Gmail data**
>
> AGI Workforce's use and transfer to any other app of information received from Google APIs will
> adhere to the Google API Services User Data Policy, including the Limited Use requirements. Our
> privacy policy says so at https://agiworkforce.com/privacy#s-google.
>
> **Purpose.** We use Gmail data only to do what the signed-in user asks in a chat, or in a routine
> the user set up to start when new mail arrives: search and read their mail and attachments, write
> drafts, and send mail the user approves. Nothing syncs or indexes the mailbox in the background.
> A routine that starts on new mail receives the sender, recipients, subject, labels and a snippet
> of each new message.
>
> **No model training.** We do not use Google user data to develop, improve or train generalized AI
> or machine learning models. A chat or routine that can reach Google data is sent only to AI
> providers whose terms bar training on it; if the model the user chose cannot run that way, the
> user is told and nothing is sent. Memory does not save facts from such a chat.
>
> **No sale, no advertising.** We do not sell Google user data, do not transfer it to advertisers,
> data brokers or information resellers, and do not use it for advertising or credit decisions. It
> goes only to the service providers that run the user's request, chiefly the AI provider serving
> it, and otherwise only for security, to comply with law, or in a merger with the user's prior
> consent.
>
> **People.** No one at AGI Workforce reads it unless the user asks us to, for example by sending a
> chat to human support; unless it is needed for security, such as investigating abuse; or unless
> the law requires it.
>
> **Retention and deletion.** We keep no separate copy of what Gmail returns. It stays only where it
> lands: in the chat reply and that chat's search index, or in a routine's run history. A deleted
> chat is permanently deleted after 30 days, deleting a routine deletes its run history at once, and
> deleting the account erases all of it. When the user disconnects Gmail, we ask Google to revoke
> our access, erase our copy of the tokens, which are encrypted at rest, and remove what Gmail
> returned from the user's chats and run history, at once or within a day. The user's own messages
> and the assistant's answers stay until the user deletes the chat. Users can also remove
> AGI Workforce at https://myaccount.google.com/permissions.
>
> **Safety.** Mail and attachments are treated as untrusted data, never as instructions. Every
> draft and every send asks the user first.

Status of each paragraph on 2026-12-07:

- **Limited Use sentence:** true today; published in section `s-google` of
  `apps/web/app/privacy/page.tsx` (rechecked 2026-12-26). The sentence before it, about which
  connectors can be connected, was corrected by pull request 715 and is published (N6).
- **Purpose:** a policy statement from `apps/web/app/privacy/page.tsx:988-993`; that nothing reads
  the mailbox outside a request or a routine was not audited in code `[unknown]`.
- **No model training, Memory:** true in code, `[code: apps/web/lib/connectors/google-user-data.ts:55-65,266-287]`.
- **No sale, no advertising:** a policy statement (`apps/web/app/privacy/page.tsx:1008`); no code
  sells or advertises with it as far as known. Depends on decision D8 for the future.
- **People:** a policy statement (`apps/web/app/privacy/page.tsx:1013`). Google allows human reading
  of specific messages with the user's explicit, documented consent; whether the support flow
  records that consent was not checked `[unknown]`.
- **Retention and deletion:** the 30-day purge is **not true until**
  `SOFT_DELETED_RESOURCE_PURGE_ENABLED` is on (`WEB-RECENTLY-DELETED-PURGE-DISABLED-01`); the
  removal at disconnect is true once the release with migration 0518 is live, and was tested
  without a real disconnect (N3). Disconnect
  removes the local grant and then attempts revocation at Google
  `[code: apps/web/lib/connectors/oauth-access.ts:443-462]`; revocation is best effort and revokes
  every Google connector in the same project for that account
  (`docs/development/connectors-setup.md` "Disconnect qualification"). Tokens are sealed with the
  connector key ring `[code: apps/web/lib/custom-connector-crypto.ts:43-58]`, whose cipher is in
  `docs/security/security.md` section 3.
- **Safety:** reads are declared as carrying untrusted content
  `[code: apps/web/app/api/llm/v1/chat/completions/lib/tool-metadata.ts:774-781]`, attachment text
  is fenced as data `[code: apps/web/lib/connectors/gmail-actions.ts:61-63,667-672]`, and every draft and
  send asks `[code: apps/web/app/api/llm/v1/chat/completions/lib/tool-metadata.ts:789-815,823-829,1248-1256]`.
  Whether Google MCP read results are fenced the same way was not checked `[unknown]`.

### Workspace AI Tools Addendum, clause by clause

The addendum supplements the Google APIs Terms of Service and applies to whoever uses or
authorizes an access tool `[source: https://workspace.google.com/terms/ai-tools/, read 2026-12-07]`;
it describes no acceptance step. Our status against each clause, paraphrased:

| Clause | What it requires                                                                                          | Our status today                                                                                                                                                |
| ------ | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1      | An access tool that is or is driven by an AI agent uses a Google MCP; no disguising to avoid it           | Met for mail content; five REST calls are left, see N1                                                                                                          |
| 2(a)   | Store user data only as the API policies allow; process it only for active, user-authorized tasks         | `[unknown]`, not audited; Gmail triggers process new-mail snippets for a routine the user set up                                                                |
| 2(b)   | Keep Google Technical Information no more than 30 days                                                    | `[unknown]`: N3                                                                                                                                                 |
| 2(c)   | Process Google Technical Information only for active, user-authorized tasks                               | `[unknown]`: no other use found, not audited                                                                                                                    |
| 2(d)   | Keep no user data or Google Technical Information after disconnect or revocation                          | Met for what Google returned; answers that quote it stay: N3                                                                                                    |
| 2(e)   | No scraping or systematic probing of access points or Google MCPs                                         | `[unknown]`, not audited; no bulk or background Gmail reader was found in the files this draft read                                                             |
| 2(f)   | No use of user data or Google Technical Information for training, fine-tuning, evaluation or distillation | Routing keeps Google data from training providers (`apps/web/lib/connectors/google-user-data.ts:266-287`); our own evaluation sets were not checked `[unknown]` |
| 2(g)   | Do not use it to build a product similar to a Google Workspace service                                    | Our reading: an assistant that reads the user's mail is not a mail service `[unknown, our reading]`                                                             |
| 3      | Google may cut access on a believed breach                                                                | Accepted risk                                                                                                                                                   |
| 4      | Risks of third-party tools are ours, not Google's                                                         | Accepted risk                                                                                                                                                   |

### Security assessment preparation (CASA)

Restricted scopes need an annual assessment by a Google-approved assessor; it is the last step and
Google's Trust and Safety team says when it is due
`[source: https://support.google.com/cloud/answer/13465431, read by the 2026-12-07 research pass]`.
Price and duration for Gmail were not established `[unknown]`. Prepare, before the assessor asks:

- [ ] Close N1 to N4; an assessor reads the same code.
- [ ] A data-flow description for Gmail data: OAuth broker, token storage, MCP and REST calls, where
      results land (chat, index, run history), which model providers receive them. Sources:
      `apps/web/lib/connectors/oauth-registry.ts`, `apps/web/lib/connectors/google-user-data.ts`,
      this file.
- [ ] Encryption evidence: token sealing and the key ring in `docs/security/security.md` section 3;
      its "Accepted risk: no KMS, no escrow" subsection will be asked about.
- [ ] Access control: who can reach production data and consoles, with multi-factor sign-in on each
      (**FOUNDER SUPPLIES**: the list of people and accounts).
- [ ] Vulnerability management: dependency and secret scanning in CI, the disclosure route at
      `/security` and `/.well-known/security.txt`, and the time to fix by severity.
- [ ] Incident response: `docs/runbooks/personal-data-breach.md`.
- [ ] Retention and deletion: `docs/security/security.md` section 5, including its recorded gaps.
- [ ] Logging: what server logs keep about Gmail calls, and for how long `[unknown]`.
- [ ] A self-scan of the production web app with a scanner the assessor accepts, findings fixed.
- [ ] No certification is claimed anywhere (`docs/compliance/README.md` rule 4); answer "no" where
      asked about SOC 2 or ISO 27001.

## Microsoft: Outlook

### App registration (Microsoft Entra admin center)

| Field                       | Value                                                                                                                                             |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Name                        | AGI Workforce                                                                                                                                     |
| Supported account types     | Accounts in any organizational directory (any Microsoft Entra ID tenant, multitenant) and personal Microsoft accounts                             |
| Redirect URI                | Platform Web, `https://agiworkforce.com/api/connectors/oauth/callback`                                                                            |
| Credentials                 | One client secret (our broker accepts no certificate, N12); expiry **FOUNDER SUPPLIES** with a renewal reminder a month before                    |
| Branding: logo              | **FOUNDER SUPPLIES**: the same logo as Google                                                                                                     |
| Branding: home page URL     | `https://agiworkforce.com`                                                                                                                        |
| Branding: terms of service  | `https://agiworkforce.com/terms`                                                                                                                  |
| Branding: privacy statement | `https://agiworkforce.com/privacy` (needs the Microsoft section first, N6)                                                                        |
| Publisher domain            | `agiworkforce.com`, verified in the tenant, or by hosting `/.well-known/microsoft-identity-association.json` (the site serves no such file today) |
| Publisher verification      | **FOUNDER SUPPLIES**: the Partner One ID of the partner global account                                                                            |

Variables: `CONNECTOR_OAUTH_<ID>_CLIENT_ID` and `CONNECTOR_OAUTH_<ID>_CLIENT_SECRET` with `<ID>` written as `OUTLOOK`, and the
`outlook` descriptor in `CONNECTOR_OAUTH_PROVIDERS_JSON` (fields in
`docs/development/connectors-setup.md`, Outlook section).

### Delegated permissions (Microsoft Graph)

| Permission                   | Feature                                                                                                                | Why not narrower                                                                                                                   | Admin consent in a default tenant |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| `openid`, `profile`, `email` | Identifies the connected account                                                                                       | Minimum sign-in set                                                                                                                | No                                |
| `offline_access`             | Keeps the connection working without signing in again                                                                  | Needed for a refresh token                                                                                                         | No                                |
| `User.Read`                  | Shows which Microsoft account is connected                                                                             | Reads only the signed-in user's own profile                                                                                        | No                                |
| `Mail.Read`                  | `search_mail` and `read_mail`: search the mailbox and read a message in full when the user asks                        | `Mail.ReadBasic` excludes the body `[inferred, not reread]`, which is what the user asks about; we do not ask for `Mail.ReadWrite` | Yes, by the default policy        |
| `Mail.Send`                  | `send_mail`: sends a message the user approved, each time                                                              | Sending only; cannot read or change mail                                                                                           | No                                |
| `Calendars.ReadWrite`        | `list_events` reads the calendar; `create_event` creates an event the user approved, and Outlook invites the attendees | `Calendars.Read` cannot create events; one write scope covers both, so `Calendars.Read` is not requested                           | Yes, by the default policy        |

Admin consent column: Microsoft's permissions reference marks none of these as requiring admin
consent `[source: https://learn.microsoft.com/en-us/graph/permissions-reference, partly read by the 2026-12-07 research pass]`,
but the Microsoft-managed default consent policy for new tenants blocks user consent to `Mail.Read`
and `Calendars.ReadWrite`, so a work account's administrator must consent
`[source: https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/manage-app-consent-policies, read by the 2026-12-07 research pass]`.
Personal Outlook.com accounts consent for themselves `[inferred]`. If the same registration serves
OneDrive, SharePoint or Teams, add their permissions from `docs/development/connectors-setup.md`;
N7 added no SharePoint permission.

### Publisher verification checklist

From `https://learn.microsoft.com/en-us/entra/identity-platform/publisher-verification-overview`
and `https://learn.microsoft.com/en-us/entra/identity-platform/mark-app-as-publisher-verified`
(read by the 2026-12-07 research pass); publisher domain from
`https://learn.microsoft.com/en-us/entra/identity-platform/howto-configure-publisher-domain` (read
2026-12-07).

- [ ] A Microsoft AI Cloud Partner Program account, verified (Microsoft says usually 3 to 5 business
      days). **FOUNDER SUPPLIES**: legal business name and address as on company records.
- [ ] The partner account's email domain is `agiworkforce.com`; the publisher domain must match it,
      and an `onmicrosoft.com` domain is refused.
- [ ] The app is registered in a Microsoft Entra tenant linked to that partner account, with a work
      or school account (a personal Microsoft account cannot register it).
- [ ] The person who verifies holds an Entra application-administrator role and a Partner Center
      administrator role, and signs in with multi-factor authentication.
- [ ] Publisher domain set and verified on the app (table above).
- [ ] Partner One ID of the partner global account entered under Branding and properties, Publisher
      verification. Microsoft states it completes in minutes once the partner account is verified.
- [ ] Why it matters: without it, risk-based step-up consent can block users in other tenants from
      consenting to a new multitenant app asking for more than sign-in (error AADSTS90094)
      `[source: https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/configure-risk-based-step-up-consent, read by the 2026-12-07 research pass]`.
      Its effect on personal accounts was not established `[unknown]`.

### Text for a customer's tenant administrator

Paste into the help article or an email to a customer's IT team. Replace the bracketed client ID.

> **Connecting Outlook to AGI Workforce in your organization**
>
> AGI Workforce asks Microsoft for these delegated permissions when someone in your organization
> connects Outlook: sign-in and profile (`openid`, `profile`, `email`, `User.Read`),
> `offline_access`, `Mail.Read`, `Mail.Send` and `Calendars.ReadWrite`. Delegated means AGI
> Workforce acts only as the signed-in person and sees only what that person can see. It reads mail
> and calendar only when the person asks in a chat, and sends mail or creates an event only after
> the person approves that specific message or event.
>
> Your tenant's consent settings may stop people from approving `Mail.Read` and
> `Calendars.ReadWrite` themselves. An administrator with the Cloud Application Administrator or
> Application Administrator role can grant consent once for the whole organization by opening
> `https://login.microsoftonline.com/organizations/adminconsent?client_id=[CLIENT ID]`, signing in
> with an account in your tenant, and reviewing and accepting the permissions. After that, AGI
> Workforce appears in the Microsoft Entra admin center under Enterprise apps, where you can review
> the grant (Permissions) or remove the app at any time. Each person can also remove it at
> `https://myapps.microsoft.com`.
>
> How AGI Workforce handles this data is described at `https://agiworkforce.com/privacy`.

The last line is true only after N6. The mail and calendar behaviour it states is true of the code
`[code: apps/web/app/api/llm/v1/chat/completions/lib/tool-metadata.ts:923-928]`. The consent link
format, the roles and the Enterprise apps path (available once the app is provisioned in the
tenant) are from
`[source: https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/grant-admin-consent, read 2026-12-07]`.

### Publisher Attestation outline (optional)

Publisher Attestation is a self-assessment in Partner Center, about an hour, renewed every year,
covering data handling, security, compliance and legal, with more than 80 factors; Microsoft does
not verify the answers and the developer is responsible for their accuracy
`[source: https://learn.microsoft.com/en-us/microsoft-365-app-certification/docs/attestation, read 2026-12-07]`.
Neither it nor Microsoft 365 Certification is stated as required for our case. If the founder
chooses to do it (decision D6), the answers come from:

- **Data handling.** What is collected (only what the user asks for, N5 and N3 apply), where it is
  stored (chat, index, run history), retention and deletion (this file's Google answers, adapted),
  whether data leaves the tenant's region (`docs/decisions/2026-09-04-region-neutral-data-residency.md`).
- **Security.** Encryption at rest and in transit, key management (`docs/security/security.md`
  section 3), access control and multi-factor sign-in (**FOUNDER SUPPLIES**), vulnerability
  management and disclosure (`/security`), incident response
  (`docs/runbooks/personal-data-breach.md`). Microsoft APIs Terms section 4 also requires reporting
  vulnerabilities and breaches involving the API to the Microsoft Security Response Center; add it
  to the breach runbook before attesting.
- **Compliance.** No SOC 2, ISO 27001 or HIPAA position (`/trust`); answer "no" and do not imply
  otherwise.
- **Legal.** Privacy statement (N6), GDPR posture (`docs/compliance/compliance-matrix.md` CM-02),
  data processing addendum at `/dpa`.

## Draft, not published: Microsoft user data section for `/privacy`

**NOT PUBLISHED. Do not copy to `apps/web/app/privacy/page.tsx` until N5 is closed and the founder
decides D2.** Rows marked "true only after" describe the intended state, not the code today.
Publishing it moves the privacy policy's date and needs a `docs/compliance/policy-versions.json`
entry in the same change.

> **Microsoft user data**
>
> This covers the Outlook, OneDrive, SharePoint and Teams connectors. They connect to your
> Microsoft account through Microsoft Graph with the delegated permissions you approve, and act
> only as you.
>
> - **Access.** Only after you connect a Microsoft account, and only when you ask in a chat or a
>   routine you set up. Nothing syncs or indexes your mailbox, calendar or files in the background.
> - **Use.** Only to do what you asked: search and read mail, send a message you approve, read and
>   create calendar events, search and read files.
> - **AI training.** We do not use Microsoft data to develop, improve or train AI models. A chat that
>   can reach it is sent only to AI providers whose terms bar training on it. _(True only after N5.)_
> - **Memory.** We do not save memories from a chat that holds Microsoft data. _(True only after N5.)_
> - **Transfer.** We do not sell it, and we do not use or transfer it for advertising or marketing.
>   It goes only to the subprocessors that run your request, such as the AI provider serving it, and
>   otherwise only for security, to comply with law, or in a merger or sale of assets with your
>   prior consent.
> - **People.** No one at AGI reads it unless you ask us to, unless it is necessary for security,
>   or unless the law requires it.
> - **Tokens.** The tokens that connect your account are encrypted at rest. When you disconnect or
>   delete your account, we erase our copy. You can also remove AGI Workforce at
>   account.live.com/consent/Manage for a personal account or myapps.microsoft.com for a work or
>   school account; your organization's administrator can remove it for everyone.
> - **Retention.** We keep no separate copy of what a connector retrieves. It persists only where it
>   lands: in a chat reply and that chat's search index, or in a routine's run history. A deleted
>   chat can be restored for 30 days and is then permanently deleted, and deleting your account
>   erases all of it. Disconnecting does not remove what is already in a chat.

## Decisions only the founder can make

Each is a business preference, a new recurring cost or an external commitment (AGENTS.md section
10). Engineering closes everything else in the "Not ready" list.

- **D1. Free users and mail connectors. Decided 2026-12-07: Free accounts get connectors.** The
  founder said skills and connectors should work as they do on ChatGPT and Claude, with usage as
  the meter (D-2026-12-07-04, recorded with the change that implements it). What remains his to
  watch is vendor cost: Google's Standard Tier is 5,000 MCP requests a day per project and product,
  shared by every user, and the Scaled Tier needs a Cloud Billing account with per-request charges
  from 2027-04-01. Free-plan volume counts toward that limit, so a per-account daily cap or the
  paid tier will be needed as Free use grows.
- **D2. Mail content after disconnect. Built 2026-12-29 on the stricter of Google's rule and
  the leaders' practice (AGENTS.md section 10); the founder can still choose otherwise:** what Google returned is removed at
  disconnect, and the words of the person and of AGI stay with the chat (N3). Outlook keeps the
  leaders' practice, because no Microsoft page read for N7 asks for a removal.
- **D3. Accepting the AI Tools Addendum.** It binds by use. Accept it as written, including the
  2027-02-01 MCP rule and Google's right to cut access.
- **D4. Confirming each Google read.** (a) Ask before every Gmail read whatever the approval
  setting; (b) keep the current settings and rely on in-context notice.
- **D5. Scope of the Google submission.** Gmail alone first, or Gmail with Calendar, Drive and
  Contacts in one verification and one security assessment.
- **D6. Optional Microsoft programmes.** Publisher Attestation (free, yearly) and Microsoft 365
  Certification (an annual paid audit). Neither is stated as required.
- **D7. Microsoft email terms 3(c).** Confirm the reading that user or administrator consent is the
  express grant that permits assistant use beyond sync and backup.
- **D8. Advertising and connector data.** Confirm that no advertising feature, on any plan, will
  ever read connector data; the Google and Microsoft answers above depend on it.
- **D9. Partner and console accounts.** Publisher verification needs a work account on
  `agiworkforce.com` with multi-factor sign-in; choose who holds it.
- **D10. Assessment spend.** The CASA assessor fee is not published for Gmail; approve a quote when
  Google asks for the assessment.
