# Connector setup

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-19

What a deployment must hold before each connector in the directory can be
connected from the browser, with the exact environment variable names. Values
never appear here or anywhere in the repository; production values live in the
protected Vercel project environment, local values in the untracked `.env.local` file in `apps/web`.

`GET /api/connectors` returns a `setup` map naming, per curated connector, the
variables still missing on the running deployment. The directory shows
"Needs setup" for exactly those ids. When the map entry disappears the
connector is connectable. The modes are `CONNECTOR_DIRECTORY_CONNECTABLE_MODES`
in `packages/contracts/cloud-contracts/src/connector-directory.ts`, decided by
`apps/web/lib/connectors/directory/connectable.ts`; a directory server whose auth
mode is unknown is treated as `connect` and probed when added.

## How a directory entry connects

| `connectable` mode | What the browser does                                                                                                           | What the deployment needs                                                    |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `connect`, open    | `POST /api/connectors` lists the server's tools and saves a custom connector row                                                | Nothing                                                                      |
| `connect`, OAuth   | `POST /api/connectors` answers 409 with `oauthStartPath`; the start route runs discovery and the authorization steps below      | `CONNECTOR_OAUTH_REDIRECT_BASE_URL`, `CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY` |
| `api-key-form`     | `GET /api/connectors/<id>/credentials` says which header the key travels in; `POST` tests the MCP tools list call before saving | `CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY`                                      |
| `needs-setup`      | Nothing; the entry names the missing variables                                                                                  | See the checklist below                                                      |
| `desktop-and-cli`  | Nothing on the web                                                                                                              | Not applicable                                                               |
| `unavailable`      | Nothing; the connector has no remote MCP server and no OAuth sign-in this deployment can reach                                  | No environment setting helps; see below                                      |

`unavailable` is the `no-remote` requirement, which
`describeConnectorSetup` (`apps/web/lib/connectors/oauth-setup.ts:166-183`)
returns for a catalog id that is not device-local, GitHub, bank accounts or an
account-URL connector, has no record in `mcp-endpoints.ts`, and does not sign in
with OAuth: for example the API-key catalog ids `trello` and `aws`. The decision
reads only those code tables, so no variable or `CONNECTOR_OAUTH_PROVIDERS_JSON`
descriptor makes such a connector connectable on the web; it needs a code
change that gives it an endpoint record. The OAuth ids without a server are
`needs-setup`, not `unavailable` (see "Other OAuth connectors without a server
in the repository" below).

Registry entries are keyed by their registry name (for example
`ch.cowork24/booking`). A directory OAuth grant is stored under that name and
its chat tools are offered under a derived `dir-` server id, so tool names
stay valid for every model provider.

## Custom connectors added by URL

A custom connector carries either a bearer token or nothing. When its server
answers the add probe with an authorization challenge, or publishes protected
resource metadata, the row is saved with `sign_in_required` and the browser
starts `GET /api/connectors/oauth/start?connectorId=custom-<short_id>` at once.
The start route authorizes it like a directory server (steps below), and the
grant is stored in `connector_oauth_grants` under `custom-<short_id>`; a row
without a token sends that grant's access token and refreshes it like any
discovered grant.

Under Advanced settings the user may give the OAuth Client ID and Client Secret
of a client they registered at the server, for servers that accept neither a
client metadata document nor dynamic registration, as Claude's custom
connectors allow (https://support.claude.com/en/articles/11175166). That client
is kept on the row (the secret sealed under the `oauth-client-secret` purpose)
and is used for that row's authorization, callback and refresh instead of the
deployment's own identity. The form shows the redirect URI to register, which
is `<origin>/api/connectors/oauth/callback` as below. A client and a bearer
token cannot be given together. Removing the connector disconnects its grant.
The columns come from migration 0313, which must be applied before this code
is deployed, because the connector list reads `sign_in_required`.

## Variables every OAuth connector shares

| Name                                    | Production                                                     | Local                                                                                       |
| --------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `CONNECTOR_OAUTH_REDIRECT_BASE_URL`     | The public HTTPS origin, for example `https://app.example.com` | `http://localhost:3100` is accepted outside production; falls back to `NEXT_PUBLIC_APP_URL` |
| `CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY` | 64 hex characters, required                                    | Required; preserve the key ring across development restarts                                 |
| `CONNECTOR_OAUTH_PROVIDERS_JSON`        | Descriptor list for pre-registered OAuth apps (non-secret)     | Same shape                                                                                  |
| `CONNECTOR_OAUTH_<ID>_CLIENT_ID`        | Client id for one descriptor                                   | Same                                                                                        |
| `CONNECTOR_OAUTH_<ID>_CLIENT_SECRET`    | Client secret for one descriptor                               | Same                                                                                        |

`<ID>` is the connector id upper-cased with `-` replaced by `_`, so
`google-calendar` reads `CONNECTOR_OAUTH_GOOGLE_CALENDAR_CLIENT_ID`. A
descriptor whose pair is missing is treated as absent, never advertised.

Token storage must be configured before authorization in every environment.
All instances sharing connector storage must use the same persistent key ring.
Grants encrypted with a lost development key require reconnection; restarting
the server cannot recover that key.

Four URLs derive from `CONNECTOR_OAUTH_REDIRECT_BASE_URL`:

- Redirect URI: `<origin>/api/connectors/oauth/callback`
  (`CONNECTOR_OAUTH_CALLBACK_PATH` in `packages/contracts/cloud-contracts`).
  Register it verbatim at every vendor console.
- Web client metadata document, the hosted app's client id at servers that
  accept one by URL: `<origin>/.well-known/oauth-client-metadata`. It lists only
  the redirect URI above and declares `application_type` `web`.
- Native client metadata documents, one per app so each consent screen names
  it: `<origin>/.well-known/oauth-client-metadata/cli` ("AGI CLI") and
  `<origin>/.well-known/oauth-client-metadata/desktop` ("AGI Desktop"), the names in
  `PRODUCT_NAMES`. Each lists the loopback redirects `http://127.0.0.1/callback` and
  `http://localhost/callback`, which a server must accept on any port, and
  declares `application_type` `native`. Keeping loopback redirects out of the
  web document means no local process can present itself as the hosted app.

These documents need HTTPS, so a localhost build registers dynamically instead.

The GitHub App uses its own callback: `<origin>/api/github/oauth/callback`.

## How a connection is authorized

This follows the MCP 2026-07-28 authorization specification:

1. A pre-registered app (a descriptor below with its client pair) is used when
   one exists for the connector.
2. Otherwise the server's protected resource metadata names its authorization
   server. When that server advertises `client_id_metadata_document_supported`,
   the web client metadata document is the client id.
3. Otherwise the deployment registers dynamically, sending `application_type`
   `web` (`native` for a localhost build). Registrations are stored per issuer in
   `mcp_oauth_clients`, never reused with another authorization server, and made
   again when a server moves to a different one.
4. PKCE with `S256` is always used. A discovered server whose authorization
   server metadata omits `S256` from `code_challenge_methods_supported`, or
   publishes no metadata at all, is refused; so is a pre-registered app whose
   server publishes metadata without it. A descriptor may declare
   `codeChallengeMethodsSupported` for an authorization server that supports
   `S256` but omits the field from its metadata, as Microsoft Entra does; the
   declaration is read only when the field is absent, never over a list that
   leaves `S256` out.
5. The `resource` parameter names the MCP server in the authorization, token and
   refresh requests. A descriptor may set `resourceIndicator` to `false` for an
   authorization server that rejects the parameter, as Microsoft Entra's v2
   endpoints do; the token's audience then comes from its scopes.
6. The callback compares any `iss` it receives with the issuer recorded when the
   flow started, and rejects the response, error responses included, when they
   differ or when the server promises `iss` and omits it.
7. A token refresh is single-flight per grant across instances: the refreshing
   caller holds a row lock on the grant, and every other caller waits for it and
   uses the rotated token instead of presenting the refresh token again.

Descriptor fields, validated by `apps/web/lib/connectors/oauth-registry.ts`:
`connectorId`, `displayName`, `issuer`, `authorizationUrl`, `tokenUrl`,
`revocationUrl`, `mcpUrl`, `transport`, `scopes`, `tokenAuthMethod`,
`authorizationParams`, `codeChallengeMethodsSupported`, `resourceIndicator`,
`mcpHeaders`, `sharedGrantGroup`, `enabled`. `sharedGrantGroup` names connectors
whose provider-side grant one revocation ends even though their client ids
differ (see the Google disconnect note below). `mcpHeaders` names at most four `X-MCP-*` option
headers sent with every call to the MCP server beside the grant's
`Authorization`, which it cannot replace. `issuer` names the authorization server the app was registered with:
when the server's protected resource metadata no longer lists it, and lists no
authorization server whose own metadata declares it, the connector is refused
rather than sending the pair to a different server, and the callback checks
`iss` against it. The second clause covers Microsoft's `organizations`
authority, whose metadata declares the `{tenantid}` template as its issuer. Without `issuer` the issuer is
taken from the server's metadata when that metadata's token endpoint is
`tokenUrl`. `authorizationParams` may not override `resource` or any other
parameter the broker sets. Scopes above the ceiling are dropped at load time. The ceiling table,
`CONNECTOR_OAUTH_SCOPE_CEILINGS`, lives in
`packages/contracts/cloud-contracts/src/connector-scopes.ts`;
`apps/web/lib/connectors/oauth-scope-allowlist.ts` applies it, and
`pnpm check:connector-scopes` guards the ceiling itself. A connector whose
ceiling is `needs-vendor-specific-review` (`SCOPE_REVIEW_PENDING`) has no
enforced ceiling yet, so its descriptor's scopes pass through unchanged; a list
of scopes no ceiling may ever admit (full Drive, full Calendar, `Mail.ReadWrite`
and similar) is `FORBIDDEN_CONNECTOR_OAUTH_SCOPES` in the same file.

## Founder checklist, first-party connectors

Every row: create the app at the console, register the redirect URI above, then
set the named variables in production and locally.

Thirteen connectors below are built and covered by tests but have never been
connected end to end, so they are held back from
`SELECTIVELY_RELEASED_CONNECTOR_IDS`: `asana`, `docusign`, `dropbox`, `github`,
`github-mcp`, `hubspot`, `microsoft-365`, `onedrive`, `outlook`, `sharepoint`,
`slack`, `stripe` and `teams`. Setting their variables does not offer them to
users. To release one, connect it once (authorization, callback, stored token,
one tool call), record that run with `pnpm evidence:record`, add its id to the
list, and move it out of the held-back list in
`packages/contracts/types/src/__tests__/connector-release.test.ts`. Seventeen ids
are released: the four Google ids and the thirteen that were released before.

### GitHub (GitHub App)

- Console: https://github.com/settings/apps, New GitHub App.
- Callback URL: `<origin>/api/github/oauth/callback`. Turn on "Request user
  authorization (OAuth) during installation" so an installation can be tied to
  the signed-in account.
- Permissions the three declared tools need: pull requests read and write,
  issues read and write, contents read and write (a Cloud Code session pushes
  its working branch). Add checks read so a Cloud Code session can show the CI
  status of the pull request it opened.
- Generate a private key and base64-encode the PEM file for
  `GITHUB_APP_PRIVATE_KEY_BASE64`.
- Variables: `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY_BASE64`,
  `GITHUB_APP_SLUG`, `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET`,
  `GITHUB_TOKEN_ENCRYPTION_KEY` (64 hex), `GITHUB_WEBHOOK_SECRET`. The first five
  are what the `setup` map checks (`missingGitHubInstallationLinkingVars` in
  `apps/web/lib/github-app.ts`); the token key and webhook secret are required
  by production environment validation (`apps/web/lib/validate-env.ts`) and by
  `apps/web/app/api/github/webhook/route.ts`.
- No scope allowlist applies; the App's own permission set is the ceiling.
- `github` is held back from the release list until it has been connected once,
  so setting these variables does not offer it yet. The same GitHub App can
  also serve `github-mcp` (below) by adding that callback.

### Gmail, Google Drive, Google Calendar (one Google Cloud project)

Google's documentation and its live servers were checked on 2026-12-19. Gmail,
Drive, Calendar and the People API (Google Contacts, below) use Google's remote
MCP servers, which Google now lists as generally available: its setup guide
"covers setup for generally available Google Workspace MCP servers", and only
the Classroom and Universal Search servers still need the Developer Preview
Program
([Configure the Google Workspace MCP servers](https://developers.google.com/workspace/guides/configure-mcp-servers)).
The preview-membership and no-public-app restrictions recorded here on
2026-10-08 no longer apply to these four.

What the servers themselves report, read without signing in on 2026-12-19:

| Server   | `mcpUrl`                                    | Tools | Scopes it accepts that AGI requests                                           |
| -------- | ------------------------------------------- | ----- | ----------------------------------------------------------------------------- |
| Gmail    | `https://gmailmcp.googleapis.com/mcp/v1`    | 30    | `gmail.readonly`, `gmail.compose` (`gmail.send` also accepted, not requested) |
| Drive    | `https://drivemcp.googleapis.com/mcp/v1`    | 18    | `drive.readonly`, `drive.file`                                                |
| Calendar | `https://calendarmcp.googleapis.com/mcp/v1` | 9     | `calendar.readonly`, `calendar.calendarlist.readonly`, `calendar.events`      |
| People   | `https://people.googleapis.com/mcp/v1`      | 3     | `contacts.readonly`, `directory.readonly`, `userinfo.profile`                 |

Each answers `initialize` and the tool list request (tools/list) unauthenticated and publishes its
accepted scopes at `/.well-known/oauth-protected-resource/mcp/v1`; rerun those
two requests to refresh this table. Gmail's server now has its own
`send_message`, `reply` and `forward`, which deliver on the call; with Drive and
Calendar reads and Calendar's event changes they are declared in
`CONNECTOR_TOOL_METADATA`
(`apps/web/app/api/llm/v1/chat/completions/lib/tool-metadata.ts`), so reads run
without asking and every send asks. Tools not declared there ask.

Still unknown until checked in the Google Cloud project and a signed-in
deployment: which services are enabled, the OAuth client's settings,
verification status, and a completed consent and tool call. Locally, on
2026-12-19, Connect reached Google's sign-in page for the registered
`http://localhost:3000` callback with no redirect error; the steps after
sign-in have not been seen.

1. Select the existing Google Cloud project.
   Use the console workflow below; a local `gcloud` installation is unnecessary.
2. Enable both the ordinary APIs and their dedicated MCP services:
   `gmail.googleapis.com` and `gmailmcp.googleapis.com`,
   `drive.googleapis.com` and `drivemcp.googleapis.com`,
   `calendar-json.googleapis.com` and `calendarmcp.googleapis.com`. AGI's own
   Gmail tools below call Google's Gmail MCP server; only the bytes of an
   attachment and the watch behind Gmail triggers come from the Gmail API.
   [Google MCP service setup](https://developers.google.com/workspace/guides/configure-mcp-servers).
3. In Google Auth Platform, complete Branding, Audience and Data Access. The
   support email must be the logged-in Google account or a Google Group that
   account manages. For a new domain mailbox, sign in with its Workspace account,
   or register it as a Google account, grant it project owner/editor access and
   sign in with it. Set monitored developer contact addresses. A domain mailbox
   alone does not make the support address selectable.
   [Google branding requirements](https://support.google.com/cloud/answer/15549049?hl=en).
   For users outside the Workspace organization, choose External and add the
   authorized test accounts while testing. External production branding requires
   a public homepage, privacy policy and terms links on authorized domains.
   [Google app-domain requirements](https://support.google.com/cloud/answer/15549049?hl=en).
   Verify ownership through Search Console using an account associated with the
   project. [Google brand verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification).
4. In Google Auth Platform > Clients, inspect or create a Web application
   OAuth client. Google's guide says to verify that **Use this client for an
   AI-powered agent** is selected on the client used with its MCP servers;
   whether a client without it is refused has not been observed here.
   Register `<origin>/api/connectors/oauth/callback` exactly, where
   `<origin>` is the deployment's configured redirect origin. The path is owned
   by `CONNECTOR_OAUTH_CALLBACK_PATH` in `packages/contracts/cloud-contracts`;
   do not substitute Google's example callback for another MCP client.
5. Set the descriptor and credential variables below in the target environment,
   together with the shared redirect base and persistent token encryption key.
   Review the current scope limits before declaring scopes in Data Access.
   `gmail.readonly`, `gmail.compose` and `drive.readonly` are restricted scopes;
   public server access may require restricted-scope verification and a security
   assessment unless a documented exception applies.
   [Gmail scope classification](https://developers.google.com/workspace/gmail/api/auth/scopes),
   [Drive scope classification](https://developers.google.com/workspace/drive/api/guides/api-specific-auth),
   [Restricted-scope verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification).
6. Verify the signed-in deployment: the Google `setup` entries clear, Connect
   completes consent and returns to the app, the grant survives reload, and
   live tools work within the granted scopes. Exercise denied consent, failed
   tool calls, reconnect and disconnect, including the sibling-connector
   revocation case below. Configuration presence alone is not live acceptance.

- Descriptor values: `authorizationUrl`
  `https://accounts.google.com/o/oauth2/v2/auth`, `tokenUrl`
  `https://oauth2.googleapis.com/token`, `revocationUrl`
  `https://oauth2.googleapis.com/revoke`, `authorizationParams`
  `{"access_type":"offline","prompt":"consent"}` to request offline access and
  fresh consent. Confirm the returned grant contains a refresh token.
  [Google offline access](https://developers.google.com/identity/protocols/oauth2/web-server).
- `mcpUrl` per connector, from `apps/web/lib/connectors/directory/sources/first-party.json`:
  Gmail `https://gmailmcp.googleapis.com/mcp/v1`, Drive
  `https://drivemcp.googleapis.com/mcp/v1`, Calendar
  `https://calendarmcp.googleapis.com/mcp/v1`.
- Scopes the allowlist permits (each prefixed `https://www.googleapis.com/auth/`
  unless bare): `openid`, `email` and `userinfo.email` for every Google connector
  (the broker adds `openid` and `userinfo.email` itself, so a descriptor need not
  list them), `profile` and `userinfo.profile` for Contacts only, whose own-profile
  tool reads them; then per connector Gmail `gmail.readonly` and
  `gmail.compose` (drafts and sending: `messages.send` and `drafts.send` both
  accept it, so no flow requests `gmail.send` and the ceiling no longer admits it);
  Drive `drive.file` and `drive.readonly` (whole-Drive search, as Claude and
  ChatGPT; the ceiling still admits `drive.metadata.readonly` so grants made
  when it was requested keep loading, but no flow requests it and Google's Drive
  server does not list it); Calendar `calendar.readonly`,
  `calendar.calendarlist.readonly` (`list_calendars`), `calendar.events`.
  AGI adds four Gmail tools beside Google's server, and all of them call that
  server with the same grant: `send_draft` sends a draft the user has seen and
  `send_composed_email` sends the mail card the user approved (both
  `send_message`, which needs `gmail.compose`), `create_draft_with_attachments`
  builds a draft with up to five of the account's own files attached
  (`create_draft`), and `read_attachments` reads a message's attachments as text:
  the server's `get_message` lists them, and their bytes come from the Gmail
  API's `messages.attachments.get`, because the server returns none
  (`docs/compliance/connector-oauth-verification.md` N1).
  Their declared metadata in `tool-metadata.ts` makes `read_attachments` a
  read, `create_draft_with_attachments` a write into the user's own mailbox,
  and `send_draft` a non-reversible external send, so it asks under every
  approval policy.
  The full-mailbox,
  full-drive and full-calendar scopes are
  forbidden and dropped. `gmail.modify`, which Gmail's label tools need, is left
  out like Microsoft's `Mail.ReadWrite`; admitting it is an owner decision.
  A chat turn offers only the tools the connection's granted scopes can run
  (`CONNECTOR_TOOL_SCOPE_REQUIREMENTS` in `connector-scopes.ts`, applied in
  `apps/web/lib/user-connector-tools.ts`), so Gmail's 18 label, trash, spam and
  filter tools are withheld; the reconnect tool takes their place and tells the
  model they need a permission this app does not request.
- Variables: `CONNECTOR_OAUTH_GMAIL_CLIENT_ID`,
  `CONNECTOR_OAUTH_GMAIL_CLIENT_SECRET`, `CONNECTOR_OAUTH_GOOGLE_DRIVE_CLIENT_ID`,
  `CONNECTOR_OAUTH_GOOGLE_DRIVE_CLIENT_SECRET`,
  `CONNECTOR_OAUTH_GOOGLE_CALENDAR_CLIENT_ID`,
  `CONNECTOR_OAUTH_GOOGLE_CALENDAR_CLIENT_SECRET`. One Google client may serve
  all three descriptors; the variable names stay separate. Configure all three
  descriptors in `CONNECTOR_OAUTH_PROVIDERS_JSON`. A grant made before a scope
  joined a descriptor, such as `gmail.compose` for drafts or `drive.readonly` for
  whole-Drive search, needs explicit re-consent before that access works.

**Gmail public-release gate:** Google applies its user-data policy to data
derived from API responses as well as to the responses themselves. Do not claim
public readiness or a Limited Use compliance guarantee from local
implementation tests; the real consent, read and draft journeys must pass on
the intended review build first.
[Google Workspace user-data policy](https://developers.google.com/workspace/workspace-api-user-data-developer-policy).

For the verification demo, use a consenting test account and harmless sample
mail. The full shooting script for the 2026-12-19 submission, every shot with its
screen, action and narration for all four connectors, is
`docs/work/connectors-readiness/google-verification-demo-video.md`; the steps
below are the Gmail outline it grew from. Record only after the intended review build passes the real consent,
read and draft journeys; an offline test run is not footage of a working app.

1. On macOS, press Shift-Command-5, select the browser recording area and start
   recording. Keep the app and Google consent interface in English.
2. Show the app homepage, privacy/terms links, signed-in app and Gmail Connect
   control. Narrate what the build under review does with Gmail.
3. Connect Gmail and show the full Google consent screen, the AGIWORKFORCE name
   and logo and the requested permissions. Never display passwords, client secrets, tokens or
   authorization codes. The scopes must match the review submission.
4. Search for a harmless message titled `AGI Gmail Connector Demo`, read its
   body/thread, and show that the answer matches the actual message. Use only
   supported operations in the review build.
5. Request a draft addressed to the test account, approve the action, then open
   Gmail Drafts to show its real recipient, subject and body.
6. Show connected-account status after reload and the app's disconnect control.
   A shared-project disconnect can revoke sibling Google connectors; use a
   disposable test connection if exercising that action.
7. Stop recording and upload the demonstration to YouTube with reviewer-accessible
   visibility, such as Unlisted. Submit the link with scope justifications that
   describe the tested implementation. Include other selected connectors'
   real journeys in the submission if those scopes are also being reviewed.

Google requires an accessible English demonstration of the full consent flow
and implemented uses of the scopes being reviewed.
[Google demo-video requirements](https://support.google.com/cloud/answer/13804565?hl=en).

**Disconnect qualification:** Google's token revocation removes all previously
granted scopes and invalidates tokens for all clients in the same project for
that Google account. Sharing a project therefore means disconnecting Gmail can
also invalidate Drive and Calendar access; separate client IDs in that project
do not isolate revocation.
[Google token revocation](https://developers.google.com/identity/protocols/oauth2/web-server#tokenrevoke).
`apps/web/lib/connectors/oauth-access.ts` therefore deletes the selected
connector's local grant and revokes at the provider only when no other connector
this person still has connected shares the provider-side grant on the same
provider account: the same client id at the same token endpoint, or the same
`sharedGrantGroup` there (`connectorsSharingOAuthClient` in `oauth-registry.ts`),
and the same account as the provider named it at sign-in (`account_label`; a grant
whose account was never named counts as the same account). Otherwise the
disconnect notice says which connectors keep that access, and revoking the last
of them ends the whole grant, the skipped tokens included. One Google client for
all four connectors needs nothing more; separate client ids in one Google Cloud
project must declare the same `sharedGrantGroup` in their descriptors. A
discovered grant (Jira, Confluence and other self-registered servers) is revoked
token by token as RFC 7009 describes, because its authorization server is not
known to end the whole grant. If a provider-side revocation does end a sibling's
access (revoked at the provider's own account page, for example), its next refresh
fails with `invalid_grant` and the grant stays listed as needing reauthorization
instead of being deleted. Provider revocation is best effort, so a successful
local disconnect does not prove upstream revocation.

### Google Contacts (`google-contacts`, hosted, read-only)

Looks people up so the assistant can find a recipient's address, as ChatGPT's
Google Contacts connector does (D-2026-09-28-08). Google hosts the People API
MCP server at `https://people.googleapis.com/mcp/v1` with three read tools,
`get_user_profile`, `search_contacts` and `search_directory_people`
(https://developers.google.com/workspace/guides/configure-mcp-servers, generally
available as read on 2026-12-19; the server listed these three tools that day).

- Same Google Cloud project and OAuth client as above. Enable the People API and
  the People MCP API.
- Descriptor values: the Google `authorizationUrl`, `tokenUrl`, `revocationUrl`
  and `authorizationParams` above, `mcpUrl`
  `https://people.googleapis.com/mcp/v1`.
- Scopes the allowlist permits: the identity scopes above, `contacts.readonly`
  and `directory.readonly`. The contacts write scope is not admitted.
- The three tools are declared reads in `CONNECTOR_TOOL_METADATA`, so they run
  under the read-only and autonomous approval policies without asking.
- Variables: `CONNECTOR_OAUTH_GOOGLE_CONTACTS_CLIENT_ID`,
  `CONNECTOR_OAUTH_GOOGLE_CONTACTS_CLIENT_SECRET`.

### GitHub MCP server (`github-mcp`, hosted, pre-registered)

GitHub's official remote server, separate from the GitHub App integration above,
which keeps the `github` id and its three declared tools. Both ids are held back
from the release list until each has been connected once, so neither is offered
when its variables are set. GitHub's server needs a
client the host registers itself: its authorization server,
`https://github.com/login/oauth`, publishes no registration endpoint (metadata
read without signing in on 2026-12-19;
https://github.com/github/github-mcp-server/blob/main/docs/remote-server.md).

- One GitHub App can serve both ids, because a GitHub App accepts several
  callback URLs. Console: https://github.com/settings/apps/new, a GitHub App.
  Callback URLs `https://agiworkforce.com/api/connectors/oauth/callback` and
  `https://agiworkforce.com/api/github/oauth/callback`, plus
  `http://localhost:3000/api/connectors/oauth/callback` for local work. Turn on
  "Expire user authorization tokens" so the app issues refresh tokens.
- Repository permissions for the server's default toolsets plus Actions:
  Metadata read, Contents read and write, Issues read and write, Pull requests
  read and write, Actions read. A GitHub App's permissions are its ceiling; it
  ignores the `scope` parameter, which is why the descriptor asks only for
  `offline_access`.
- The remote server enables only its default toolsets unless the request names
  others, by path (`/x/<toolset>`, one at a time) or by the `X-MCP-Toolsets`
  header (a comma-separated list), so the descriptor's `mcpHeaders` names the
  five default toolsets and `actions`, which reads workflow runs and job logs.
  `/x/all` is not used: it would exceed the per-account connector tool cap.
- Descriptor, from the server's own metadata (re-read 2026-12-19). The
  descriptors in this section and those below are loaded verbatim by
  `apps/web/lib/connectors/__tests__/preregistered-descriptors.test.ts`, which
  fails when one no longer passes the scope ceiling or the broker's issuer and
  PKCE checks:

  ```json
  {
    "connectorId": "github-mcp",
    "displayName": "GitHub MCP",
    "issuer": "https://github.com/login/oauth",
    "authorizationUrl": "https://github.com/login/oauth/authorize",
    "tokenUrl": "https://github.com/login/oauth/access_token",
    "mcpUrl": "https://api.githubcopilot.com/mcp/",
    "transport": "streamable-http",
    "scopes": ["offline_access"],
    "mcpHeaders": {
      "X-MCP-Toolsets": "context,repos,issues,pull_requests,users,actions"
    }
  }
  ```

- Variables: `CONNECTOR_OAUTH_GITHUB_MCP_CLIENT_ID`,
  `CONNECTOR_OAUTH_GITHUB_MCP_CLIENT_SECRET` (the same App's client id and a
  client secret generated on it).

### Slack (`slack`, Slack MCP server, pre-registered)

Slack hosts its MCP server at `https://mcp.slack.com/mcp` and says it does "not
support SSE-based connections or Dynamic Client Registration"; a client must be
backed by a registered Slack app, and "only Marketplace apps and internal apps
can use the Slack MCP server" (https://docs.slack.dev/ai/slack-mcp-server/, read
2026-12-19). Its metadata, read without signing in the same day, names
`https://mcp.slack.com` as the authorization server, with authorization at
`https://slack.com/oauth/v2_user/authorize`, tokens at
`https://slack.com/api/oauth.v2.user.access`, `client_secret_post` and PKCE
`S256`. Tokens are user tokens: every tool acts as the person who connected.
Slack's token endpoint reports a refused exchange as HTTP 200 with `ok: false`
and lists granted scopes comma-separated; `apps/web/lib/connectors/oauth-client.ts`
reads both.

Consequence for distribution: the app works at once for the workspace it was
created in (an internal app). Any other workspace can connect only after the app
is listed in the Slack Marketplace, which goes through Slack's review; turning on
public distribution without a listing is not enough.

1. At https://api.slack.com/apps, Create New App, From scratch, in the company
   workspace. The app the Slack assistant already uses (runbook
   `docs/runbooks/connector-oauth-apps.md`, section 3) may be reused; Slack allows
   one app for both.
2. OAuth and Permissions, Redirect URLs: add
   `https://agiworkforce.com/api/connectors/oauth/callback`. Slack requires HTTPS,
   so a local trial needs `CONNECTOR_OAUTH_REDIRECT_BASE_URL` set to an HTTPS
   origin that reaches the local server, with that origin's callback added here.
3. OAuth and Permissions, User Token Scopes (not Bot Token Scopes), exactly
   these, each needed by a read tool the server lists, plus sending:
   - `search:read.public`, `search:read.private`, `search:read.im`,
     `search:read.mpim`: search messages and channels.
   - `search:read.files`: search files. `search:read.users`: search people.
   - `files:read`: read a file the person can open.
   - `channels:history`, `groups:history`, `im:history`, `mpim:history`: read a
     channel, direct message or thread.
   - `channels:read`, `groups:read`, `im:read`, `mpim:read`: list the person's
     channels and their members.
   - `users:read`, `users:read.email`: read a profile and its email address.
   - `chat:write`: send or schedule a message as the person.
     Canvas, list, to-do, pin, reaction, upload and channel-creation scopes are
     left out of the ceiling; admitting one is an owner decision.
4. Install the app to the company workspace once, so it exists there as an
   internal app. For other workspaces, submit the app to the Slack Marketplace
   (https://docs.slack.dev/slack-marketplace/slack-marketplace-review-guide).
5. Basic Information: copy the client id and client secret into the variables
   below.

- Descriptor:

  ```json
  {
    "connectorId": "slack",
    "displayName": "Slack",
    "issuer": "https://mcp.slack.com",
    "authorizationUrl": "https://slack.com/oauth/v2_user/authorize",
    "tokenUrl": "https://slack.com/api/oauth.v2.user.access",
    "mcpUrl": "https://mcp.slack.com/mcp",
    "transport": "streamable-http",
    "tokenAuthMethod": "client_secret_post",
    "scopes": [
      "search:read.public",
      "search:read.private",
      "search:read.im",
      "search:read.mpim",
      "search:read.files",
      "search:read.users",
      "files:read",
      "channels:history",
      "groups:history",
      "im:history",
      "mpim:history",
      "channels:read",
      "groups:read",
      "im:read",
      "mpim:read",
      "users:read",
      "users:read.email",
      "chat:write"
    ]
  }
  ```

- Variables: `CONNECTOR_OAUTH_SLACK_CLIENT_ID`, `CONNECTOR_OAUTH_SLACK_CLIENT_SECRET`.
- Not verified: whether Slack's token endpoint accepts the `resource` parameter
  the broker sends (its method page does not list it; its metadata follows the
  MCP authorization specification, which requires clients to send it), and the
  shape of a refreshed token. Slack's tool names are not declared in
  `CONNECTOR_TOOL_METADATA`, so every Slack tool asks before it runs.

### Microsoft 365 (`microsoft-365`, Microsoft MCP Server for IT Admins)

Microsoft Entra directory work through `https://mcp.svc.cloud.microsoft/admin`,
not mail or files. Microsoft deprecated the `/enterprise` endpoint this connector
used to name ("keeps working for a few months"), so the directory entry and the
scope ceiling now name `/admin` (overview page updated 2026-12-11,
https://learn.microsoft.com/en-us/graph/mcp-server/overview). The server has
eight tools: three reads (`microsoft_graph_suggest_queries`,
`microsoft_graph_get`, `microsoft_graph_list_properties`); four writes
(`microsoft_graph_post`, `_put`, `_patch`, `_delete`), which the server runs only
after the user confirms through MCP elicitation on protocol version 2026-07-28 and
otherwise denies; and `request_access`, which starts step-up consent. Its risk
class is high-impact.

Its metadata, read without signing in on 2026-12-19, names the authorization
server `https://login.microsoftonline.com/organizations/v2.0` and exactly two
scopes, `https://mcp.svc.cloud.microsoft/admin/MCP.Server.Access` and
`https://mcp.svc.cloud.microsoft/admin/User.Read`. Entra publishes no
registration endpoint and does not advertise client metadata documents. Microsoft
documents metadata-document sign-in for some clients, but this broker uses a
metadata document only where the authorization server advertises it, so the
connector uses a registered app.

Not known until tried: Microsoft's guide registers one public-client app per
customer tenant (https://learn.microsoft.com/en-us/graph/mcp-server/get-started).
Whether one multitenant Web (confidential) app owned by AGI Workforce is
accepted, as the server-hosted Web registrations of Copilot Studio and Foundry
are, has not been tried. Every customer tenant's administrator must grant admin
consent for `MCP.Server.Access` and the Graph permissions their questions need.

- Console: https://entra.microsoft.com, App registrations, New registration,
  "Accounts in any organizational directory" (multitenant), platform **Web**,
  redirect URIs `https://agiworkforce.com/api/connectors/oauth/callback` and
  `http://localhost:3000/api/connectors/oauth/callback`, then Certificates and
  secrets, New client secret.
- API permissions, Microsoft Graph, Delegated: `MCP.Server.Access` (admin
  consent required) and `User.Read`, the two the client requests; then only the
  Graph read permissions the directory questions need, such as `User.Read.All`,
  `Group.Read.All` and `Device.Read.All`. The server calls Graph with the
  permissions consented on the app, so leave write permissions off unless a
  tenant wants changes made. Entra metadata omits
  `code_challenge_methods_supported` and its v2 endpoints refuse the `resource`
  parameter, hence the last two descriptor fields.
- Descriptor:

  ```json
  {
    "connectorId": "microsoft-365",
    "displayName": "Microsoft 365",
    "issuer": "https://login.microsoftonline.com/{tenantid}/v2.0",
    "authorizationUrl": "https://login.microsoftonline.com/organizations/oauth2/v2.0/authorize",
    "tokenUrl": "https://login.microsoftonline.com/organizations/oauth2/v2.0/token",
    "mcpUrl": "https://mcp.svc.cloud.microsoft/admin",
    "transport": "streamable-http",
    "scopes": [
      "openid",
      "profile",
      "email",
      "offline_access",
      "https://mcp.svc.cloud.microsoft/admin/MCP.Server.Access",
      "https://mcp.svc.cloud.microsoft/admin/User.Read"
    ],
    "codeChallengeMethodsSupported": ["S256"],
    "resourceIndicator": false
  }
  ```

- Variables: `CONNECTOR_OAUTH_MICROSOFT_365_CLIENT_ID`,
  `CONNECTOR_OAUTH_MICROSOFT_365_CLIENT_SECRET`.
- A tenant that granted the old `/enterprise` server's `MCP.*` scopes removes
  those grants afterwards, following Microsoft's migration steps on the same page.

### Outlook, OneDrive, SharePoint and Teams (built-in Microsoft Graph adapter)

These four connectors call Microsoft Graph v1.0 directly through the adapter in
`apps/web/lib/connectors/microsoft-graph.ts` (S98.07). All four are held back
from the release list until each has been connected once; after that they
read Needs setup until the owner registers an Entra app and adds the
descriptors. Microsoft now also hosts Work IQ MCP
(`https://workiq.svc.cloud.microsoft/mcp`) for mail, calendar, Teams and files,
but every customer tenant must first enable Work IQ, and all its scopes need an
administrator's consent
(https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/permissions,
updated 2026-10-30). The Graph adapter needs only a person's own consent for
Outlook and OneDrive, so it stays the transport and Work IQ is not used.

- Console: https://entra.microsoft.com, App registrations, New registration,
  "Accounts in any organizational directory and personal Microsoft accounts",
  platform Web, redirect URIs
  `https://agiworkforce.com/api/connectors/oauth/callback` and
  `http://localhost:3000/api/connectors/oauth/callback`, then a client secret.
  One app serves all four descriptors (and may also be the `microsoft-365` app
  above if it is multitenant); the variable names stay separate, so the same
  client id and secret go into each pair. Add the delegated Graph permissions
  listed below under API permissions.
- Descriptor for each connector id: `authorizationUrl`
  `https://login.microsoftonline.com/common/oauth2/v2.0/authorize`, `tokenUrl`
  `https://login.microsoftonline.com/common/oauth2/v2.0/token`, `mcpUrl`
  `https://graph.microsoft.com/v1.0` (the API base the adapter calls; no MCP
  connection is made to it), `resourceIndicator` `false` (Entra v2 refuses the
  `resource` parameter), and `scopes` of `openid`, `profile`, `email`,
  `offline_access` plus these delegated Graph permissions, each prefixed
  `https://graph.microsoft.com/`:
  - `outlook`: `User.Read`, `Mail.Read`, `Mail.Send`, `Calendars.ReadWrite`
    (the ceiling also admits `Calendars.Read`).
    Tools `search_mail`, `read_mail`, `list_events`, `send_mail`,
    `create_event`.
  - `onedrive`: `User.Read`, `Files.Read`. Tools `search_files`, `read_file`.
    The ceiling also admits `Files.ReadWrite.AppFolder`, which only
    `apps/web/app/api/artifacts/save-to-onedrive/route.ts` uses, to write an
    exported artifact into the app's own OneDrive folder; the adapter's tools
    never write.
  - `sharepoint`: `User.Read`, `Sites.Read.All`, which most tenants require an
    administrator to consent to. Tools `search_sites`, `search_files`,
    `read_file`.
  - `teams`: `User.Read`, `Chat.Read`, `Team.ReadBasic.All`,
    `Channel.ReadBasic.All`, work or school accounts only. Tools `list_chats`,
    `read_chat_messages`, `list_teams`, `list_channels`. No code in `apps/web`
    sends a Teams message, so the ceiling no longer admits `ChatMessage.Send`.
- The four descriptors, ready for `CONNECTOR_OAUTH_PROVIDERS_JSON`:

  ```json
  {
    "connectorId": "outlook",
    "displayName": "Outlook",
    "authorizationUrl": "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    "tokenUrl": "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    "mcpUrl": "https://graph.microsoft.com/v1.0",
    "scopes": [
      "openid",
      "profile",
      "email",
      "offline_access",
      "https://graph.microsoft.com/User.Read",
      "https://graph.microsoft.com/Mail.Read",
      "https://graph.microsoft.com/Mail.Send",
      "https://graph.microsoft.com/Calendars.ReadWrite"
    ],
    "resourceIndicator": false
  }
  ```

  ```json
  {
    "connectorId": "onedrive",
    "displayName": "OneDrive",
    "authorizationUrl": "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    "tokenUrl": "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    "mcpUrl": "https://graph.microsoft.com/v1.0",
    "scopes": [
      "openid",
      "profile",
      "email",
      "offline_access",
      "https://graph.microsoft.com/User.Read",
      "https://graph.microsoft.com/Files.Read"
    ],
    "resourceIndicator": false
  }
  ```

  ```json
  {
    "connectorId": "sharepoint",
    "displayName": "SharePoint",
    "authorizationUrl": "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    "tokenUrl": "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    "mcpUrl": "https://graph.microsoft.com/v1.0",
    "scopes": [
      "openid",
      "profile",
      "email",
      "offline_access",
      "https://graph.microsoft.com/User.Read",
      "https://graph.microsoft.com/Sites.Read.All"
    ],
    "resourceIndicator": false
  }
  ```

  ```json
  {
    "connectorId": "teams",
    "displayName": "Microsoft Teams",
    "authorizationUrl": "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    "tokenUrl": "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    "mcpUrl": "https://graph.microsoft.com/v1.0",
    "scopes": [
      "openid",
      "profile",
      "email",
      "offline_access",
      "https://graph.microsoft.com/User.Read",
      "https://graph.microsoft.com/Chat.Read",
      "https://graph.microsoft.com/Team.ReadBasic.All",
      "https://graph.microsoft.com/Channel.ReadBasic.All"
    ],
    "resourceIndicator": false
  }
  ```

- Approvals: every read is declared a read of content other people can write,
  and results are fenced as untrusted data. `send_mail` and `create_event` are
  declared external sends, because Outlook mails an invitation to every
  attendee, so both ask under every approval policy. The message is written in
  the conversation and shown in that approval; saving a draft to Outlook needs
  `Mail.ReadWrite`, which also lets an app change and delete mail, so the
  ceiling leaves it out as it leaves out Gmail's `gmail.modify`, and admitting
  it is an owner decision. Teams channel messages need
  `ChannelMessage.Read.All`, which the ceiling does not admit, so the adapter
  lists channels and reads chats.
- Files: `read_file` asks Graph for the item's `/content` with the Graph token
  (https://learn.microsoft.com/en-us/graph/api/driveitem-get-content). Today
  Graph answers with a redirect to a link that carries its own short-lived
  access, which is followed without our token; from 2027-04-01 Graph sends the
  file itself. Both work, with no added permission. It refuses folders and files
  over 10 MB and reads PDF, Word, Excel, PowerPoint and plain text.
- Variables: `CONNECTOR_OAUTH_OUTLOOK_CLIENT_ID`,
  `CONNECTOR_OAUTH_OUTLOOK_CLIENT_SECRET`, `CONNECTOR_OAUTH_ONEDRIVE_CLIENT_ID`,
  `CONNECTOR_OAUTH_ONEDRIVE_CLIENT_SECRET`,
  `CONNECTOR_OAUTH_SHAREPOINT_CLIENT_ID`,
  `CONNECTOR_OAUTH_SHAREPOINT_CLIENT_SECRET`, `CONNECTOR_OAUTH_TEAMS_CLIENT_ID`,
  `CONNECTOR_OAUTH_TEAMS_CLIENT_SECRET`.

### BigQuery

Google hosts a BigQuery MCP server at `https://bigquery.googleapis.com/mcp`
(https://docs.cloud.google.com/bigquery/docs/use-bigquery-mcp). Its protected
resource metadata, read on 2026-09-27, names `https://accounts.google.com/` as
the authorization server and `https://www.googleapis.com/auth/bigquery` as the
only supported scope, which views and manages all BigQuery data. The ceiling
admits `bigquery.readonly` and `devstorage.read_only` only, so a `bigquery`
descriptor pointing at that server cannot be granted the scope the server
asks for. Admitting the manage scope is an owner decision, like `gmail.modify`
and Box's `root_readwrite`.

Snowflake and Databricks host MCP servers per account, so there is no single
endpoint to pin; a user adds one by URL as a custom connector, as in Claude
(support.claude.com/en/articles/11175166, read 2026-09-28). Connecting the
Snowflake or Databricks card opens the custom connector form with the vendor's
name, its URL format, a link to its documentation and the OAuth fields open
(`apps/web/lib/connectors/account-url-connectors.ts`), and a URL on either
vendor's hosts is refused unless its path is that vendor's MCP path. Neither
vendor registers clients dynamically, so the user signs in with an OAuth client
their administrator created at the vendor, with this deployment's redirect URI,
or with a personal access token as the bearer token. Neither page says whether
the server publishes MCP authorization metadata, which the custom connector
sign-in needs, so the OAuth path is unverified until tried against a real
account. Snowflake-managed servers (GA) live at
`https://<account_url>/api/v2/databases/<db>/schemas/<schema>/mcp-servers/<name>`
and use Snowflake OAuth or a programmatic access token
(https://docs.snowflake.com/en/user-guide/snowflake-cortex/cortex-agents-mcp).
Databricks managed servers (Public Preview, page updated 2026-09-21) live on
the workspace host, for example `https://<workspace-hostname>/api/2.0/mcp/sql`,
with a scope per server
(https://docs.databricks.com/aws/en/generative-ai/mcp/managed-mcp and
/agents/mcp-tools/connect-clients).

### Notion

- Self-service: `https://mcp.notion.com/mcp` accepts a client by metadata URL
  or dynamic registration, so production needs only the shared variables above.
- Optional pre-registered app, if Notion's console is preferred:
  https://www.notion.so/my-integrations, public integration, redirect URI as
  above. Descriptor `authorizationUrl` `https://api.notion.com/v1/oauth/authorize`,
  `tokenUrl` `https://api.notion.com/v1/oauth/token`, `tokenAuthMethod`
  `client_secret_basic`, `authorizationParams` `{"owner":"user"}`.
- Scopes: none; Notion has no scope parameter and the allowlist records that.
- Variables, optional: `CONNECTOR_OAUTH_NOTION_CLIENT_ID`,
  `CONNECTOR_OAUTH_NOTION_CLIENT_SECRET`.

### Linear

- Self-service: `https://mcp.linear.app/mcp`, same as Notion.
- Optional pre-registered app: https://linear.app/settings/api, OAuth
  applications. Descriptor `authorizationUrl` `https://linear.app/oauth/authorize`,
  `tokenUrl` `https://api.linear.app/oauth/token`.
- Scopes permitted: `read`, `write`, `issues:create`, `comments:create`.
- Variables, optional: `CONNECTOR_OAUTH_LINEAR_CLIENT_ID`,
  `CONNECTOR_OAUTH_LINEAR_CLIENT_SECRET`.

### Jira and Confluence (Atlassian Rovo MCP server)

- Self-service: both ids use `https://mcp.atlassian.com/v2/mcp`, whose
  authorization server accepts a client by metadata URL, so production needs
  only the shared variables above. The v1 SSE endpoint they used before served
  the same product and is being retired
  (https://support.atlassian.com/atlassian-rovo-mcp-server/docs/getting-started-with-the-atlassian-remote-mcp-server/).
- Scopes permitted: Jira `offline_access`, `read:me`,
  `read:jira:agent-interface`, `write:jira:agent-interface`,
  `search:jira:agent-interface`; Confluence the same with `confluence` in place
  of `jira`.

### Cloudflare

- Self-service: `https://mcp.cloudflare.com/mcp`, Cloudflare's API server, which
  covers the Workers Bindings server's scope and accepts a client by metadata URL
  (https://developers.cloudflare.com/agents/model-context-protocol/mcp-servers-for-cloudflare/).

### Airtable

- Self-service: `https://mcp.airtable.com/mcp`, same as Notion.
- Optional pre-registered integration: https://airtable.com/create/oauth.
  Descriptor `authorizationUrl` `https://airtable.com/oauth2/v1/authorize`,
  `tokenUrl` `https://airtable.com/oauth2/v1/token`.
- Scopes: Airtable's ceiling is `needs-vendor-specific-review`, so the
  descriptor's scopes pass through unchanged; keep them to the data and schema
  read scopes the tools need.
- Variables, optional: `CONNECTOR_OAUTH_AIRTABLE_CLIENT_ID`,
  `CONNECTOR_OAUTH_AIRTABLE_CLIENT_SECRET`.

### HealthEx (`healthex`, health records, owner-gated)

Connects a member's own health records the way Claude's HealthEx connector does
(D-2026-09-28-08). HealthEx hosts the MCP server at `https://api.healthex.io/mcp`
and its authorization server at `https://api.healthex.io`
(https://docs.healthex.io/api-documentation/mcp-server/oauth-flow and
`/.well-known/oauth-authorization-server`, read 2026-09-28): dynamic client
registration, PKCE with S256, public or confidential clients, scopes
`patient/*.read` and `offline_access`.

- Stays unavailable until the owner configures it, deliberately: HealthEx is not
  in `MCP_ENDPOINTS`, so no member can connect it by self-registration. Before
  adding the descriptor, sign HealthEx's agreement and have a lawyer confirm
  whether the FTC Health Breach Notification Rule applies.
- Register the client once at `https://api.healthex.io/oauth/register` with the
  redirect URI `<origin>/api/connectors/oauth/callback`, then add the descriptor:
  `authorizationUrl` `https://api.healthex.io/oauth/authorize`, `tokenUrl`
  `https://api.healthex.io/oauth/token`, `revocationUrl`
  `https://api.healthex.io/oauth/revoke`, `mcpUrl` `https://api.healthex.io/mcp`,
  `scopes` `["patient/*.read","offline_access"]`, and `tokenAuthMethod` `none`
  for a public client.
- What the product enforces, from `apps/web/lib/connectors/sensitive-data-connectors.ts`:
  a member can start the connection only from the United States; only the tools
  declared as reads in `CONNECTOR_TOOL_METADATA` reach the model, so
  `update_records` and the deprecated tools do not; the sign-in window is 30
  minutes because identity verification takes longer than ten; `save_memory` is
  refused for the rest of any turn in which a health tool returned data, the
  memory extractor only ever reads the member's own message, and nothing is used
  for training. Disconnecting revokes the grant at HealthEx and erases the
  stored tokens.
- Variables: `CONNECTOR_OAUTH_HEALTHEX_CLIENT_ID`, and
  `CONNECTOR_OAUTH_HEALTHEX_CLIENT_SECRET` only for a confidential client.

### Bank accounts (`bank-accounts`, Plaid, owner-gated)

Connects a member's own bank accounts read-only, the way ChatGPT's personal
finance experience does through Plaid (D-2026-09-28-08). There is no MCP
server: the web app opens Plaid Link, exchanges the public token server-side
(`/api/connectors/bank-accounts/link` and `/exchange`) and answers two tools
itself from `apps/web/lib/connectors/bank-accounts.ts`, following Plaid's API
reference (https://plaid.com/docs/api/, https://plaid.com/docs/link/web/, read
2026-09-28).

- Stays unavailable until the owner configures it, deliberately. Before setting
  the variables in production, sign Plaid's agreement, request production
  access for the `transactions` product, complete the application and company
  details in the Plaid Dashboard compliance center that OAuth banks require
  (https://plaid.com/docs/link/oauth/), and have a lawyer confirm whether the
  GLBA Safeguards Rule applies. `PLAID_ENV=sandbox` works with Plaid's test
  institutions and costs nothing.
- No redirect URI is registered, so an OAuth bank opens in a pop-up, which
  Plaid supports on desktop and mobile web. An in-app browser that blocks
  pop-ups cannot reach those banks.
- `get_account_balances` calls `/accounts/balance/get`, which fetches a live
  balance from the bank and is billed per call by Plaid. `get_transactions`
  calls `/transactions/get`, at most 500 per call. Neither can move money, and
  the Link token requests the `transactions` product for United States
  institutions only.
- What the product enforces: a member can link an account only from the United
  States; results are fenced as untrusted data; `save_memory` is refused for
  the rest of any turn in which a bank tool returned data, and nothing is used
  for training. Disconnecting, or erasing the account, calls `/item/remove`,
  which ends Plaid's access and its billing for the item, and erases the stored
  access token. Linking again replaces the previous item and removes it.
- The Content Security Policy admits Plaid Link's script, frame and API origin
  only while `PLAID_ENV` is set.
- Variables: `PLAID_CLIENT_ID`, `PLAID_SECRET`, `PLAID_ENV` (`sandbox` or
  `production`). Set all three or none; a partial set fails production boot.

### Asana (`asana`, Asana MCP server v2, pre-registered)

`https://mcp.asana.com/v2/mcp` takes no dynamic registration, so clients
pre-register an MCP app; an MCP app needs no scopes, and a `scope` parameter is
refused as an invalid scope (https://developers.asana.com/docs/integrating-with-asanas-mcp-server,
updated 2026-12-04). The ceiling is therefore no scope parameter.

1. https://app.asana.com/0/my-apps, Create new app, app type **MCP app**.
2. OAuth: redirect URLs `https://agiworkforce.com/api/connectors/oauth/callback`
   and `http://localhost:3000/api/connectors/oauth/callback` (exact match).
3. Manage distribution: **Any workspace**, or users outside the listed
   workspaces get an access error.
4. Copy the client id and secret into the variables below.

- Descriptor (endpoints from `https://app.asana.com/.well-known/oauth-authorization-server`,
  read 2026-12-19):

  ```json
  {
    "connectorId": "asana",
    "displayName": "Asana",
    "issuer": "https://app.asana.com",
    "authorizationUrl": "https://app.asana.com/-/oauth_authorize",
    "tokenUrl": "https://app.asana.com/-/oauth_token",
    "revocationUrl": "https://app.asana.com/-/oauth_revoke",
    "mcpUrl": "https://mcp.asana.com/v2/mcp",
    "scopes": []
  }
  ```

- Variables: `CONNECTOR_OAUTH_ASANA_CLIENT_ID`, `CONNECTOR_OAUTH_ASANA_CLIENT_SECRET`.

### HubSpot (`hubspot`, HubSpot remote MCP server, pre-registered)

`https://mcp.hubspot.com` publishes no registration endpoint; a client uses the
id and secret of an MCP connector created in a HubSpot account. The connector's
scopes are not chosen: they follow the tools and what the user grants at install,
and PKCE is required
(https://developers.hubspot.com/docs/apps/developer-platform/build-apps/create-a-custom-mcp-connector).
The ceiling is therefore no scope parameter. Whether a connector created in AGI
Workforce's HubSpot account can be installed by people in other HubSpot accounts
is not stated there and has not been tried.

1. In HubSpot, Development, MCP Connectors, Create MCP connector.
2. Redirect URLs: `https://agiworkforce.com/api/connectors/oauth/callback` first
   (HubSpot uses the first as the default), then
   `http://localhost:3000/api/connectors/oauth/callback`.
3. Copy the client id and secret from the connector's details page.

- Descriptor (endpoints from `https://mcp.hubspot.com/.well-known/oauth-authorization-server`,
  read 2026-12-19):

  ```json
  {
    "connectorId": "hubspot",
    "displayName": "HubSpot",
    "issuer": "https://mcp.hubspot.com",
    "authorizationUrl": "https://mcp.hubspot.com/oauth/authorize/user",
    "tokenUrl": "https://mcp.hubspot.com/oauth/v3/token",
    "mcpUrl": "https://mcp.hubspot.com",
    "scopes": []
  }
  ```

- Variables: `CONNECTOR_OAUTH_HUBSPOT_CLIENT_ID`, `CONNECTOR_OAUTH_HUBSPOT_CLIENT_SECRET`.

### Dropbox (`dropbox`, Dropbox MCP server, pre-registered)

Dropbox registers dynamically only "for a trusted set of MCP Clients"; any other
client uses a Dropbox app's key and secret
(https://help.dropbox.com/integrations/connect-dropbox-mcp-server, read
2026-12-19), and a registration attempt on 2026-08-14 was refused for this
deployment.

1. https://www.dropbox.com/developers/apps, Create app, Scoped access, Full
   Dropbox.
2. Permissions: `account_info.read`, `files.metadata.read`,
   `files.content.read` (read and search files) and `files.content.write`
   (save a file the user asked for), the four the ceiling admits.
3. Settings, OAuth 2, Redirect URIs:
   `https://agiworkforce.com/api/connectors/oauth/callback` and
   `http://localhost:3000/api/connectors/oauth/callback`.
4. Copy the App key and App secret into the variables below. Check the app's
   development-status user limit in the App Console before a public release.

- Descriptor (endpoints from `https://www.dropbox.com/.well-known/oauth-authorization-server`,
  read 2026-12-19; `token_access_type` `offline` asks Dropbox for a refresh token):

  ```json
  {
    "connectorId": "dropbox",
    "displayName": "Dropbox",
    "issuer": "https://www.dropbox.com",
    "authorizationUrl": "https://www.dropbox.com/oauth2/authorize",
    "tokenUrl": "https://api.dropboxapi.com/oauth2/token",
    "mcpUrl": "https://mcp.dropbox.com/mcp",
    "scopes": [
      "account_info.read",
      "files.metadata.read",
      "files.content.read",
      "files.content.write"
    ],
    "authorizationParams": { "token_access_type": "offline" }
  }
  ```

- Variables: `CONNECTOR_OAUTH_DROPBOX_CLIENT_ID`, `CONNECTOR_OAUTH_DROPBOX_CLIENT_SECRET`.

### Docusign (`docusign`, Docusign MCP server, pre-registered)

`docusign` uses Docusign's production server `https://mcp.docusign.com/mcp`, the
endpoint Claude's Docusign connector lists (https://claude.com/connectors/docusign);
the demo environment is `https://mcp-d.docusign.com/mcp`
(https://developers.docusign.com/platform/mcp-server/). Its authorization server
publishes no registration endpoint and accepts only the confidential
authorization code grant, so the pair is an app's integration key and secret
from Apps and Keys (https://admin.docusign.com/apps-and-keys), with both redirect
URIs above added there. The server's metadata, read 2026-12-19, names
`https://mcp.docusign.com` as its authorization server and issuer, with
authorization and tokens on `account.docusign.com`; the descriptor's `issuer`
must be `https://mcp.docusign.com`, or the broker refuses the connection because
the server no longer names the issuer the app belongs to. Docusign refuses the
whole grant when the account lacks one requested product, so the descriptor asks
for `signature` alone; add `adm_store_unified_repo_read` (Navigator) or
`aow_manage` (Maestro) only for accounts entitled to them. The CLM `spring_read`
and `spring_write` scopes the server also lists stay out of the ceiling because
no Docusign MCP tool uses them.

- Descriptor:

  ```json
  {
    "connectorId": "docusign",
    "displayName": "Docusign",
    "issuer": "https://mcp.docusign.com",
    "authorizationUrl": "https://account.docusign.com/oauth/auth",
    "tokenUrl": "https://account.docusign.com/oauth/token",
    "mcpUrl": "https://mcp.docusign.com/mcp",
    "tokenAuthMethod": "client_secret_basic",
    "scopes": ["signature"]
  }
  ```

- Variables: `CONNECTOR_OAUTH_DOCUSIGN_CLIENT_ID`, `CONNECTOR_OAUTH_DOCUSIGN_CLIENT_SECRET`.

### Intercom (`intercom`, dynamic registration behind a redirect allowlist)

Intercom registers clients automatically, but checks every redirect URI against
an allowlist: localhost callbacks are allowed on any port, and any other callback
"needs an allowlist entry before the flow will complete", requested through
Intercom Customer Support (https://developers.intercom.com/docs/guides/mcp, read
2026-12-19). `intercom` is therefore a dynamic-registration record in
`mcp-endpoints.ts`, which connects from a local build with no console step, and it
stays out of `SELECTIVELY_RELEASED_CONNECTOR_IDS` until Intercom confirms
`https://agiworkforce.com/api/connectors/oauth/callback` is allowlisted; then add
the id there. Every connection requests `mcp` and `operator`; the Fin Operator
tools work only in workspaces that have Fin Operator. Only the US server
(`https://mcp.intercom.com/mcp`) is recorded; EU workspaces use
`https://mcp.eu.intercom.com/mcp` and AU workspaces are not supported by Intercom.

### Vendors not connectable with an app of our own

| Connector id | Why not                                                                                                                                                                                                                                                                                                                | What would change it                                                                                |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `box`        | Box issues the client id and secret per customer enterprise, from that enterprise's Admin Console, with scopes its administrator picks (`root_readwrite`, `ai.readwrite`, `docgen.readwrite`) (https://developer.box.com/guides/box-mcp/remote/). One AGI Workforce app cannot serve every Box customer.               | A Box customer adds `https://mcp.box.com` as a custom connector with their own client id and secret |
| `salesforce` | Each Salesforce org activates its hosted MCP servers and creates its own External Client App with the `mcp_api` scope; after 2027-12-08 only registered agents connect (https://developer.salesforce.com/docs/platform/hosted-mcp-servers/guide/create-external-client-app.html).                                      | The custom connector path, per org                                                                  |
| `figma`      | Its registration endpoint answered 403 on 2026-08-14; only clients in Figma's MCP Catalog connect (https://developers.figma.com/docs/figma-mcp-server/). Its authorization server offers the one scope `mcp:connect`, which the ceiling now names.                                                                     | Figma admits this client to its catalog (founder action, applied for first)                         |
| `square`     | Registration refused on 2026-08-14 with "domain not in allowlist"                                                                                                                                                                                                                                                      | An allowlist entry from Square (https://developer.squareup.com/forums/c/mcp/14)                     |
| `vercel`     | Registration refused on 2026-08-14; Vercel accepts only clients it approves (https://vercel.com/docs/agent-resources/vercel-mcp). Its metadata now advertises client metadata documents (2026-12-19); whether it accepts this deployment's document is untried and can only be tried from the HTTPS production origin. | Vercel's approval, or a successful production trial                                                 |
| `pagerduty`  | Its metadata now advertises client metadata documents and no registration endpoint (2026-12-19); untried, and only the HTTPS production origin can present a metadata document.                                                                                                                                        | A successful production trial, then a `cimd` record                                                 |

Microsoft's Work IQ server (above) and the Snowflake and Databricks per-account
servers (BigQuery section) are in the same position.

### Self-service servers with no vendor console step

These ids are in `apps/web/lib/connectors/mcp-endpoints.ts` with
`clientRegistration` `cimd` or `dynamic`, so they need only the shared variables
above: `airtable`, `canva`, `cloudflare`, `confluence`, `huggingface`, `jira`,
`linear`, `notion`, `posthog`, `sentry`, `todoist` (client metadata document) and
`clickup`, `datadog`, `intercom`, `monday`, `paypal`, `plaid`, `stripe` (dynamic
registration). A local build always registers dynamically, because a client
metadata document needs the HTTPS origin, so a local trial does not exercise the
production path of the first group.

Released among them: every id above except `huggingface`, `intercom`, `paypal`,
`plaid` and `stripe`. Stripe's documentation tells any MCP client to sign in
with OAuth (https://docs.stripe.com/mcp), but `stripe` has not been connected
from this deployment, so it is held back until one connection succeeds. Stripe
asks for a confirmation in its Dashboard before money-moving actions such as a
refund or a Treasury transfer. `paypal` and `huggingface` advertise
self-registration in their metadata, but their documentation does not say any
client may use it, so they stay unreleased until one connection succeeds.

Three more servers take any client by their vendors' documentation, but are not
wired yet, because a connector id needs a card in the settings catalog
(`apps/web/features/connectors/data/connectors.ts`) before its capability record,
endpoint record and release entry can exist: Neon at
`https://mcp.neon.tech/mcp` (client metadata documents, otherwise dynamic
registration; https://neon.com/docs/ai/neon-mcp-server), Supabase at
`https://mcp.supabase.com/mcp` (dynamic registration by default;
https://supabase.com/docs/guides/getting-started/mcp) and Zapier at
`https://mcp.zapier.com/api/v1/connect` (every client uses that endpoint;
https://docs.zapier.com/mcp/overview/how-connections-work). Neon and Supabase both
advise against connecting production databases. Until then their directory cards
read Coming soon.

Which scopes each may carry is the ceiling table above; `airtable`, `clickup`,
`cloudflare`, `datadog`, `huggingface`, `monday`, `plaid`, `posthog`, `sentry`,
`stripe` and `todoist` are `needs-vendor-specific-review`.

### Other OAuth connectors without a server in the repository

The catalog (`apps/web/lib/connectors/catalog.ts`) lists these ids with OAuth
sign-in, but `mcp-endpoints.ts` and the first-party directory source name no server URL for
them, so each stays "Needs setup" until the owner adds a descriptor in
`CONNECTOR_OAUTH_PROVIDERS_JSON` with the vendor's `mcpUrl` and the client pair:
`google-sheets`, `google-analytics`, `youtube`, `gcp`, `azure`, `zoom`,
`calendly`, `mailchimp`, `shopify`, `linkedin`, `twitter`,
`discord`, `basecamp`, `evernote`, `gitlab`, `bitbucket`, `pipedrive`, `adobe`,
`quickbooks`, `xero`, `instagram`, `facebook`, `epic-fhir` and `cerner`. Their
ceilings are in `connector-scopes.ts`, except `calendly` and `adobe`, which are
`needs-vendor-specific-review` and so have no enforced ceiling yet
(`packages/contracts/cloud-contracts/src/connector-scopes.ts`). Whether each vendor hosts an MCP server a
descriptor could name was not checked and is unknown; this repository holds no
vendor console steps for them.

## Verifying a deployment

1. `GET /api/connectors` while signed in: the `setup` map should be empty for
   every connector that is meant to work, and `available` should list it.
2. Open the directory: the entry shows Connect, not Needs setup.
3. Connect once and open the entry: its tool list comes from the live server.
4. `cd apps/web && AGI_TEST_LIVE=1 npx vitest run lib/connectors/__tests__/directory-connect.live.test.ts`
   exercises one open server, one dynamic-registration OAuth server and one
   API-key server from the registry against the network. Without the flag the
   file is skipped and the recorded-fixture tests beside it run instead.

Related code: `apps/web/lib/connectors/oauth-setup.ts` builds the `setup`
map, `apps/web/lib/connectors/directory/connectable.ts` decides the mode, and
`apps/web/lib/connectors/mcp-directory-targets.ts` resolves registry entries
to a remote.
