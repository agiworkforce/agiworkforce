# Connectors, skills and plugins readiness

Status: In progress (temporary operational work; delete when the findings are in their owners)
Owner: the session the founder started on 2026-12-19
Started: 2026-12-19

The founder asked on 2026-12-19 that plugins, with the connectors and skills inside them, work
for users the way Claude's do, and that the Google connectors (Gmail, Drive, Calendar, Contacts)
work first, then Slack and Microsoft. The founder signs in to vendor consoles and accounts; the
agent does the rest. Web first, one surface at a time.

Resume from this file.

## Where it stands

| Step                                                                  | State on 2026-12-20                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Google's four MCP servers are generally available                     | Read in Google's guide and on the live servers                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| The four Google ids are in the selective release list                 | On `main` since 2026-12-20 (agiworkforce/agiworkforce#708); production is deployed by the integration session, not from here                                                                                                                                                                                                                                                                                                                                                                                 |
| A released connector is offered only where it can connect             | Source changed, tests pass (`offeredConnectorIds`)                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| A plugin page shows each connector with its own status                | Seen working locally (Calendar Assistant: Gmail and Google Calendar, each Connect)                                                                                                                                                                                                                                                                                                                                                                                                                           |
| A plugin row reads Needs setup where the deployment cannot connect it | Source changed, unit tests pass; not seen in the app, because every released connector is configured locally                                                                                                                                                                                                                                                                                                                                                                                                 |
| A skill from an installed plugin runs in chat                         | Seen working locally (Engineering Pack, `/code-review`, a managed Claude model)                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Connect starts for all 17 released connectors                         | Seen working locally: each returns the vendor's authorization URL with PKCE S256, and for the thirteen self-registering connectors each vendor answers that URL with its sign-in or authorization page and no OAuth error (2026-12-20)                                                                                                                                                                                                                                                                       |
| Gmail consent, callback, tool list, a read, a draft                   | Seen working locally with the founder's Google account: consent, callback, a read, a draft, one sent email the founder confirmed arrived                                                                                                                                                                                                                                                                                                                                                                     |
| Drive, Calendar, Contacts connect                                     | Seen working locally: consent, callback and one read each                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Each Google connector names the account it is connected to            | Seen working locally on 2026-12-20: all four pages show the Google address after a fresh consent that carries the sign-in identity scopes                                                                                                                                                                                                                                                                                                                                                                    |
| A cancelled Google consent reads as declined                          | Seen working locally on 2026-12-20: Google leaves `iss` off its cancel redirect, which used to be logged as an issuer mismatch and shown as a failure                                                                                                                                                                                                                                                                                                                                                        |
| New Google accounts are limited before verification                   | Seen working locally on 2026-12-20 with the limit set to 0 (D-2026-12-20-01): a test account with no Google grant is refused with `google_account_cap` and reads Not available yet; an account that already holds a Google grant is unaffected. Default limit 80 (`CONNECTOR_GOOGLE_NEW_ACCOUNT_LIMIT`); `CONNECTOR_GOOGLE_OAUTH_APP_VERIFIED` turns it off once Google verifies. On the connectors branch, not yet on `main`                                                                                |
| A Google connector asks only for what names the account               | Seen working locally on 2026-12-20: the Gmail request carries `gmail.readonly`, `gmail.compose`, `openid` and `userinfo.email`; Drive and Calendar lose the profile scopes their descriptor lists; Contacts keeps them for its own-profile tool. Google Calendar was disconnected and connected again with the narrower request: consent, callback, a live grant without the profile scope, nine tools discovered. A first-time consent screen and the other three connectors were not exercised             |
| Disconnecting erases the connected account's address                  | Seen working locally on 2026-12-20: after a real disconnect of Google Calendar the grant row is revoked with no address, and connecting again stores it again; rows revoked before the change keep the address                                                                                                                                                                                                                                                                                               |
| A connector page lists only the tools the connection can run          | Seen working locally on 2026-12-20: Gmail shows 12 tools with controls and names 18 as not available with the reason; the Reconnect branch is tested, not seen; mobile not done                                                                                                                                                                                                                                                                                                                              |
| A plugin page marks only unreleased connectors as coming soon         | Seen working locally on 2026-12-20 (CRM Sync: Salesforce and HubSpot coming soon, Gmail connected)                                                                                                                                                                                                                                                                                                                                                                                                           |
| Help articles say some apps connect today                             | Seen working locally on 2026-12-20 (the connectors help article renders the new sentence and not the blanket one)                                                                                                                                                                                                                                                                                                                                                                                            |
| Public pages say some apps connect today                              | Seen working locally on 2026-12-20: fifteen public pages read signed out, none prints the blanket coming-soon sentence or label                                                                                                                                                                                                                                                                                                                                                                              |
| Gmail sends and drafts go through Google's Gmail server               | Seen working locally on 2026-12-20 with self-addressed mail: a new message, a saved draft updated and sent, a draft whose HTML body was replaced, a card that drops a Cc. Not seen: a draft with attachments (uploads are off locally), a missing draft                                                                                                                                                                                                                                                      |
| Policy pages no longer say connectors cannot be connected             | Changed on the policy branch (agiworkforce/agiworkforce#715): tests and the policy version check pass; not on `main`                                                                                                                                                                                                                                                                                                                                                                                         |
| Google Cloud project: MCP services, OAuth client, test users          | Branding done 2026-12-19: new logo, app name AGIWORKFORCE, verified by Google and published. Data access is not verified: justifications are saved and `gmail.send` was removed. The demo video was re-recorded on 2026-12-20 and uploaded Unlisted ([notes](google-verification-demo-video.md)); the founder watches it before its link goes into Data access, and nothing has been submitted. Until Google verifies the app every user sees the unverified-app page and the project is capped at 100 users |
| A Google Workspace plugin pack with real skills                       | Not started                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Microsoft (Outlook, OneDrive, SharePoint, Teams)                      | Not started; needs an Entra app registration by the founder                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Slack                                                                 | Not started; needs a Slack app by the founder and an HTTPS redirect                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| The thirteen self-registering connectors                              | Released on main since 2026-10-31 and never connected end to end (`CONNECTOR-SELF-REGISTERING-UNPROVEN-01`, D-2026-12-20-02): Airtable, Canva, ClickUp, Cloudflare, Confluence, Datadog, Jira, Linear, monday, Notion, PostHog, Sentry and Todoist. Seen: the connect start and the vendor's sign-in or authorization page. Not seen: sign-in and approval, callback, stored token, tool list, a tool call. Each needs the founder signed in at the vendor for one recorded run                              |
| The thirteen registered-app connectors                                | Built and covered by tests, never connected end to end, so held out of the selective release list (`CONNECTOR-REGISTERED-APP-UNPROVEN-01`): Slack, GitHub, GitHub MCP, Microsoft 365, Outlook, OneDrive, SharePoint, Teams, Asana, HubSpot, Dropbox, Docusign and Stripe. Each joins the list after one recorded run (authorization, callback, stored token, one tool call)                                                                                                                                  |

## What a user can connect once this branch is deployed

Read on 2026-12-20 from `SELECTIVELY_RELEASED_CONNECTOR_IDS` and from `describeConnectorSetup`
(`apps/web/lib/connectors/oauth-setup.ts`) run with no connector variable set, then with the token
key, then with the token key and a public origin. Run it again on the final tree before the
deploy; the release list is the authority, not this table.

| Connectors                                                                        | What production must hold                                                                                                                                                                                        | Limits                                                                                                                                                      |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Airtable, Canva, Cloudflare, Datadog, Linear, monday, Notion, Sentry, Todoist (9) | `CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY` and a public origin (`CONNECTOR_OAUTH_REDIRECT_BASE_URL` or `NEXT_PUBLIC_APP_URL`). No vendor app: each registers itself with the vendor's server when a person connects | None of ours                                                                                                                                                |
| Gmail, Google Calendar, Google Contacts, Google Drive (4)                         | The same two, plus `CONNECTOR_OAUTH_PROVIDERS_JSON` naming the four and each one's `CONNECTOR_OAUTH_<ID>_CLIENT_ID` and `_CLIENT_SECRET`                                                                         | Google's unverified-app page before consent; new Google accounts stop at `CONNECTOR_GOOGLE_NEW_ACCOUNT_LIMIT` (80 by default) until Google verifies the app |

- **Production on 2026-12-20, variable names only (`vercel env ls production`):** the four Google
  client pairs, `CONNECTOR_OAUTH_PROVIDERS_JSON`, `CONNECTOR_OAUTH_REDIRECT_BASE_URL` and
  `NEXT_PUBLIC_APP_URL` are set. `CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY` is not, so after a deploy
  as things stand none of the thirteen can be connected: each reads as needing setup, and nothing
  else breaks. Adding that key is the owner's action (runbook, token storage). Whether the
  production descriptor names all four Google connectors with the scopes in the runbook's table was
  not read, because reading a value means pulling the secrets beside it.
- **Plans:** every plan, Free included (`connectors` in `packages/contracts/types/src/billing-catalog.ts`;
  D-2026-12-07-04). The per-turn connector tool limit differs: Free 25, Basic 50, Premium 150,
  Max 300, Ultra 500, Team 150, Enterprise by contract.
- **Where they work:** connecting in Settings and use in chat. Schedules, agents, Gmail and
  Calendar triggers, Google Drive as a project source and connector calls from artifacts stay
  locked on the global release state and say so in the product.
- **Not connectable:** the thirteen registered-app connectors (Slack, GitHub, Microsoft and the
  rest), custom connectors and directory listings.
- **How far each has been seen:** Gmail, Google Calendar, Google Contacts and Google Drive completed
  consent and tool calls locally (the Evidence section). The thirteen self-registering connectors
  reach the vendor's sign-in or authorization page and no further, so "can be connected" for them
  means the path is built and the vendor accepts the request, not that a connect has been
  completed (D-2026-12-20-02). Setting the token key turns all thirteen on together.

## Evidence

Local run on 2026-12-19: `next dev` on `http://localhost:3000`, local Postgres, the seeded Ultra
dev account, the in-app browser.

- **Connect start, 17 connectors.** Signed in, `GET /api/connectors/oauth/start?mode=json&connectorId=<id>`
  for each id in `SELECTIVELY_RELEASED_CONNECTOR_IDS` returned HTTP 200 with an `authorizeUrl` on the
  vendor's own host and `code_challenge_method=S256`: airtable (airtable.com), canva
  (mcp.canva.com), clickup (mcp.clickup.com), cloudflare (mcp.cloudflare.com), confluence and jira
  (auth.atlassian.com), datadog (app.datadoghq.com), gmail, google-calendar, google-contacts and
  google-drive (accounts.google.com), linear (mcp.linear.app), monday (auth.monday.com), notion
  (mcp.notion.com), posthog (oauth.posthog.com), sentry (mcp.sentry.dev), todoist (todoist.com).
  Limits: no consent was completed for any of them, so the callback, token storage, tool list and
  tool calls are not covered. Datadog and monday sent an empty `scope`.
- **Authorization pages, the thirteen self-registering connectors (2026-12-20).** The start was
  run again for each, then one unauthenticated request was made to each authorization URL without
  following redirects. Cloudflare, Linear, PostHog and Sentry answered 200 with their
  authorization page (Linear and Sentry name the product on it). Airtable, Canva, ClickUp,
  Confluence, Datadog, Jira, monday, Notion and Todoist redirected to their own sign-in. None
  returned an OAuth error, so each accepted the registered client and the localhost redirect.
  Limits: nobody signed in or approved, so the callback, code exchange, token, tool list and tool
  calls are still not covered for any of them; Datadog, monday and Notion are sent no scope.
- **Gmail.** Following that URL reached Google's "Sign in to continue to AGI Workforce" page for
  `gmail.readonly` and `gmail.compose` with the `http://localhost:3000/api/connectors/oauth/callback`
  redirect and no redirect-mismatch error.
- **Gmail, end to end.** With the founder signed in to Google in the in-app browser: Settings,
  Connectors, Connect Gmail, AGI's own permission dialog, Google's account chooser, Google's
  "hasn't verified this app" warning, Google's consent with both permissions ticked, then the
  callback. `/api/connectors` listed `oauth-gmail` as connected with `gmail.readonly` and
  `gmail.compose`. In chat on a managed Claude model a mailbox search ran without a prompt
  (`mcp__gmail__search_threads`, completed), a draft was created after one "Allow once"
  (`mcp__gmail__create_draft`, completed) and the draft card's own Send, after the "Send this email?"
  question, delivered one test email that the founder confirmed arrived. A first send went to an
  address the founder had typed one letter short; the second went to the corrected one.
- **Calendar, Drive, Contacts.** The same consent flow connected each: `google-calendar`
  (`calendar.readonly`, `calendar.events`), `google-drive` (`drive.readonly`,
  `drive.metadata.readonly`, `drive.file`) and `google-contacts` (`contacts.readonly`,
  `directory.readonly`), each with the sign-in scopes. One chat turn then completed
  `mcp__google-contacts__search_contacts`, `mcp__google-calendar__list_events` and
  `mcp__google-drive__search_files`. The Contacts read ran unasked; the Calendar and Drive reads
  asked first on a checkout whose tool table was being edited. On the integration build later the
  same day, with reasoning on, the same three reads in one step all ran unasked under Auto.
- **Email card.** With To empty the card's Send is disabled, its tooltip reads "Add at least one
  recipient in To before sending." and the field shows "Add a recipient"; typing an address enables
  it and clearing it disables it again.
- **Google's servers.** Unauthenticated `initialize` and the tool list request (tools/list) answered on all four
  (`docs/development/connectors-setup.md` has the table).
- **Plugin page.** Settings, Plugins, Browse, Calendar Assistant listed Gmail and Google Calendar as
  "Not added", each with Connect and no lock banner; Slack stayed "Coming soon" in the connectors
  directory.
- **Plugin skill.** After installing Engineering Pack, typing `/code-rev` offered `/code-review`
  under "Engineering Pack"; the turn ran on a managed Claude model (its id is in the S54.14
  evidence record), the server log recorded the `skill` tool completing, and the chat persisted.

- **Reasoning on a tool turn, 2026-12-19 (S56.03).** With the account's reasoning effort at medium
  on a managed Claude model, a request to draft an email to the account's own address got through
  its second step: it loaded the Contacts tool through the directory, read the profile and stopped
  at the approval card for the Gmail draft. Before the adapter change the same request failed at
  step two with the provider's 400 about a thinking block bound to a different conversation. A
  capture of the three requests showed the system prompt and the tool list changing between steps,
  which stays open as WEB-CHAT-MID-TURN-PREFIX-EDITS-01.
- **Send from the email card, 2026-12-19 (S56.04).** After Allow once the draft was saved, and the
  card's Send, behind a "Send this email?" confirmation that names the recipient, sent it. Before
  the link fix a read-only count found that subject once in Drafts and once in Sent; after it,
  none in Drafts and one in Sent. Both sends were self-addressed tests on the founder's Google
  account, and the first run's draft is still in Drafts there.

- **Automated, 2026-12-19, working tree.** Web (vitest): the connector, directory, plugin, project,
  settings, prompt, composer, trigger and chat-completions tests the change reaches, 618 files and
  8,306 tests, all passing after one test written during the run was corrected and rerun (42 files,
  806 tests for the directory, plugin and connector folders). Shared UI directory tests 287, cloud
  contracts connector scopes 4, types connector release 38, mobile (jest) 124 suites and 1,387
  tests. Guards run singly: connector-scopes, connector-tool-gate, doc-status, reference-integrity,
  doc-registry, verification-records, em-dash, test-integrity, hardcoded-arrays, connector-logos.
  Not run: the full guard chain, `pnpm typecheck:all` beyond the web app and the three shared
  packages touched, the Playwright specs, the desktop, Chrome and VS Code suites.

## Found on the way

- The `microsoft-365` connector pointed at a Microsoft server that Microsoft has replaced. It now
  uses the IT admins server (`/admin`) with a two-scope ceiling.
- Not a connector defect, seen in the dev server log on this branch and left for the session that
  owns billing: `workflow.enqueue failed`, a Zod error `Unrecognized key: "surface"` at
  `billing.attribution` in `parseCloudAgentWorkflowInput`, after which the first agent turn fell
  back to the request-scoped stream.
- Engineering Pack is the one published pack that names a connector, GitHub. GitHub is not in the
  release list and its GitHub App is not configured locally, so that row reads Coming soon. Releasing
  it is a separate decision from the Google, Slack and Microsoft work.
- The three preview plugins from migration 0096 (GitHub Automation, Calendar Assistant, CRM Sync)
  name skills that do not exist. They stay "Coming later"; a real Google pack replaces the second.

## Proving session, the thirteen self-registering connectors

**Run on 2026-12-20, stopped by the founder before the end.** Passed connect, one read-only call
and disconnect, recorded under S55.08 and S55.23: airtable, canva, cloudflare, linear, monday,
and datadog once its MCP endpoint moved to `/v1/mcp`. Off the release list: clickup (skipped),
confluence and jira (`CONNECTOR-ATLASSIAN-RESOURCES-SCOPE-01`), posthog
(`CONNECTOR-POSTHOG-EXEC-WITHHELD-01`). Still to prove: notion, sentry and todoist
(`CONNECTOR-SELF-REGISTERING-UNPROVEN-01`). The steps below stand for those three and for any
connector put back on the list.

Ready to run the day agiworkforce/agiworkforce#714 is deployed, before the production token key
is set (D-2026-12-20-02; the founder action "Set the token key in production"). It needs the
founder at every vendor's sign-in, so nobody runs it without them: engineering creates no vendor
account, types no password and approves nothing on the founder's behalf.

**Setup, once.** The local web app on port 3000 (the vendors registered
`http://localhost:3000/api/connectors/oauth/callback` on 2026-12-20; another port registers
again, which also works), the seeded test account on the Ultra plan, dark mode, reasoning effort
set in Settings, General, and a managed Claude model. The local token key and origin are set
already: the connect starts ran with them.

**Per connector, in this order.**

1. **Connect.** Settings, Connectors, the connector, Connect. The vendor's page opens in the
   in-app browser; the founder signs in and approves. Expected: back in the app the connector
   reads Connected and names the account.
2. **What was granted.** The connector's page lists its tools. Note the scopes the vendor
   granted; Datadog, monday and Notion are sent no scope, so what they grant is not known yet.
3. **One read-only call.** In a new chat, one question that needs a list or search tool and
   changes nothing (the table has a starting point; pick the tool from the list in step 2). If a
   permission prompt shows, allow once. Expected: an answer drawn from the result, and one
   `succeeded` row for that connector in `connector_call_events`. Only the connector, the tool
   name, the outcome and the time are read from that table, never arguments or results.
4. **Disconnect.** Settings, Connectors, Disconnect. Expected: the connector offers Connect
   again and a new chat turn has none of its tools. Removing the app at the vendor as well is
   the founder's choice.
5. **Record.** One evidence file per connector,
   `~/.cache/agi-audit/evidence-logs/connectors-proof-<connector id>-<date>.json`, holding the
   four expected results with times and no account data, then `pnpm evidence:record` twice with
   `--surface web --method runtime`: under S55.08 for steps 1 to 3 and under S55.23 for step 4,
   the connector named in `--limitations`.

| Connector  | Where the founder signs in       | A read-only question to start from        |
| ---------- | -------------------------------- | ----------------------------------------- |
| airtable   | airtable.com                     | List my Airtable bases.                   |
| canva      | www.canva.com                    | List my three most recent Canva designs.  |
| clickup    | app.clickup.com                  | List my ClickUp workspaces.               |
| cloudflare | Cloudflare's authorization page  | List my Cloudflare accounts.              |
| confluence | id.atlassian.com (same as Jira)  | List the Confluence spaces I can see.     |
| datadog    | app.datadoghq.com                | List my Datadog dashboards.               |
| jira       | id.atlassian.com (same as above) | List the Jira projects I can see.         |
| linear     | Linear's authorization page      | List my Linear teams.                     |
| monday     | auth.monday.com                  | List my monday boards.                    |
| notion     | Notion's sign-in                 | Search Notion for pages edited this week. |
| posthog    | PostHog's sign-in                | List my PostHog projects.                 |
| sentry     | Sentry's authorization page      | List my Sentry organizations.             |
| todoist    | todoist.com                      | List my Todoist projects.                 |

**When a step fails, or a connector cannot be tried.** The session moves on. A connector that
fails any step, or one the founder has no account for and does not want one for, comes off
`SELECTIVELY_RELEASED_CONNECTOR_IDS` in that change, joins the held-back list in
`packages/contracts/types/src/__tests__/connector-release.test.ts` and gets its own row in
`audit/registers/known-flaws.md`; it returns when someone connects it. A vendor page that asks
for a new account or a paid plan is the founder's call, never engineering's.

**After the thirteenth.** `CONNECTOR-SELF-REGISTERING-UNPROVEN-01` is deleted in the commit that
records the last proof or removal. Then the founder sets the key, and the first connect of each
connector in production (the founder, or engineering with the review account) shows what a local
run cannot: production's own registration with the vendor and the callback on its host.

## Next, in order

1. Submission to Google waits on more than the founder's go. The
   [compliance record](../../compliance/connector-oauth-verification.md) marks these before
   submission: N1 (partly closed on 2026-12-20: sending mail and saving drafts now go through
   Google's Gmail server and were seen working; reading attachments and the Gmail triggers still
   call the Gmail REST API directly, because the server has no tool for either), N2
   (read in the console on 2026-12-20: the OAuth client in use is not marked as an agent client;
   the console lets the setting be ticked on it, which waits until the effect on the remaining
   direct REST calls is known; a second, marked client the founder creates for a local test
   answers that without touching the live one, as the founder action and N2 now order it), N3 with
   decision
   D2 (Gmail content kept in chats after disconnect), and the privacy wording in
   agiworkforce/agiworkforce#715 merged and deployed. Since 2026-12-20 the app asks Google for
   less (sign-in and the email only; the profile for Contacts alone), so the third recording's
   Gmail, Drive and Calendar consent screens show one permission more than users now meet and
   those shots need recording again once the narrower request is deployed. The founder has not yet
   watched a recording (the links are in the session, never in a tracked file); nothing is pasted
   into Data access or submitted before they say go. The script and the checks made on each cut
   are in the [video notes](google-verification-demo-video.md).
2. When Google verifies the app, set `CONNECTOR_GOOGLE_OAUTH_APP_VERIFIED` in production so the
   account limit stops applying ([runbook](../../runbooks/connector-oauth-apps.md)).
3. The connectors branch (agiworkforce/agiworkforce#714) takes the final head of the integration
   branch (agiworkforce/agiworkforce#709) in one merge and one push, then lands in the order the
   integration session keeps. The policy wording branch (agiworkforce/agiworkforce#715) follows it:
   its privacy wording about connectors (a local commit, conditional on what is offered, so it
   stays true whichever connectors are released at deploy) is applied on top of the final merged
   Privacy Policy, so the page changes once with one version entry and one archive snapshot. Its
   description must say how the change is noticed: by the page's date and the `/changelog` summary
   (`docs/compliance/README.md`, rule 3). It asks for no acceptance of its own; acceptance is keyed
   to the Terms date (`CURRENT_TERMS_VERSION` in `apps/web/lib/server/terms.ts`), which that
   branch already moves, so every account accepts the Terms again once.
4. The MCP runtime work (background tasks, skills over MCP, code mode) is on a local branch. Its
   migration was written as 0475, a number the chain has since given away (0475 to 0485 belong to
   agiworkforce/agiworkforce#707, #698 and #700). The branch is pushed only after those three are
   on `main`; at that rebase the migration and its down file are renamed to `main`'s latest plus
   one (0486 at the earliest), and the number stays provisional until the claim is sent.
5. Add the Google Workspace plugin pack (a numbered migration plus product skills and the skills
   lock). Take the next migration number from `main`. A skill names the connector it needs with
   `requires: mcp: [<connector id>]` in its frontmatter, which `describeSkillUnavailability` in
   `packages/tools/skills/src/tool.ts` enforces.
6. The thirteen held-back connectors each need the founder present for the vendor's app
   registration, sign-in and secret: Microsoft (an Entra app for the Graph connectors; move
   `microsoft-365` to the `/admin` server), Slack (choose Slack's MCP server or the first-party
   adapter, then register the app), GitHub and the rest. Each joins the release list after one
   recorded run.
   The thirteen self-registering connectors are released but unproven: for each, the founder
   signs in at the vendor in the in-app browser, then engineering completes the connect, runs one
   read-only tool call, disconnects and records the run; one that fails comes off the release
   list in that change (D-2026-12-20-02). The session runs on the local app and
   needs nothing from production (all thirteen vendors accepted the local callback on
   2026-12-20), so it comes before the production token key is set; its steps are the section
   "Proving session" above. Holding a connector back is a code change and no setting does it
   (the founder action for the token key).
7. Open web defects in `audit/registers/known-flaws.md`:
   `WEB-CONNECTOR-CONNECT-409-CONSOLE-ERROR-01`, `CONNECTOR-CAPABILITIES-TRANSIENT-403-01`. Mobile
   still shows Allow, Ask and Deny for tools a connection cannot run (recorded in
   `audit/ledger/feature-surface-map.json`), and the extension's side panel still titles its
   Connectors item with the blanket coming-soon sentence.
