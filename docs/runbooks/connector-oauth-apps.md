# Connector OAuth apps

Status: Current
Owner: Founder
Last updated: 2026-12-26

"Current release boundary" was read again against the code on 2026-12-26; the vendor steps date from
2026-12-20.

What the owner registers with each vendor so that AGI Workforce connectors sign
in the way Claude and ChatGPT connectors do. Most connectors need nothing from
you. This runbook covers only the ones that do, in the order to start them.

The text to paste for the Gmail and Outlook verifications (consent screen
fields, scope justifications, the demo script, data-use answers, the security
assessment checklist, Microsoft permissions and admin-consent text) is in
[`docs/compliance/connector-oauth-verification.md`](../compliance/connector-oauth-verification.md).
Its section "Not ready" lists what in the product does not yet match those
answers; do not submit while an item there marked "before submission" is open.

## Current release boundary

The full-launch switch remains `coming_soon`. Selected self-service connector
IDs are owned by `SELECTIVELY_RELEASED_CONNECTOR_IDS` in
`packages/contracts/types/src/connector-release.ts`; `connectorReleased(id)`
enforces that exact selection. Coarse availability enables discovery UI only.
It does not authorize another connector, a directory alias or a custom server.
Since 2027-01-02 the list holds nine IDs (D-2027-01-02-01): the four Google connectors (Gmail, Google
Calendar, Google Contacts, Google Drive) and five that register themselves with the vendor (Airtable,
Cloudflare, Datadog, Linear, monday). ClickUp, Confluence, Jira and PostHog came off it on
2026-12-20, and Notion, Sentry and Todoist on 2027-01-02, because none of them was connected end to
end (`CONNECTOR-SELF-REGISTERING-UNPROVEN-01`). Canva came off the same
day: it refuses production's callback until it approves it. `CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY`
opens the nine in production.

Thirteen other connectors, which sign in through an app you register, are built and tested
but have never been connected end to end, so they are not on that list: Slack,
GitHub, GitHub MCP, Microsoft 365, Outlook, OneDrive, SharePoint, Teams, Asana,
HubSpot, Dropbox, Docusign and Stripe. Registering their apps below does not offer
them to users. Each is added to the list only after one connection (authorization,
callback, stored token, one tool call) is recorded with `pnpm evidence:record`.

The subset is admitted in ordinary account chat and Settings. Agent, voice,
schedule, artifact and generic custom/plugin setup paths keep the full-launch
restriction. Account email, plan, kill switches, workspace policy, host policy
and tool permissions still apply before the relevant external operation.

Setup readiness is distinct from authorization. The authenticated connector
list's `setup` object reports missing deployment prerequisites; `available` is
also filtered by release policy. A ready setup does not prove that a vendor
accepted the callback origin, that its owner completed consent, or that an
actual read succeeded. Record those checks separately and never mark a provider
connected from a successful redirect alone.

## Why most connectors need nothing

A connector signs in to a vendor's MCP server with one of three methods. The
MCP specification (revision 2026-07-28) and ChatGPT rank them in this order:

1. **Client ID Metadata Document.** Our identity is a URL we host. The vendor
   reads it and trusts it; nobody registers anything. We publish one per app,
   so the vendor's consent screen names the app that is asking:
   - web: `https://agiworkforce.com/.well-known/oauth-client-metadata`
   - CLI: `https://agiworkforce.com/.well-known/oauth-client-metadata/cli`
   - desktop app: `https://agiworkforce.com/.well-known/oauth-client-metadata/desktop`
2. **Dynamic Client Registration.** Our app registers itself with the vendor
   at connect time. Deprecated by the specification of 2026-07-28, still widely
   supported. The specification says removal comes no earlier than the first
   revision on or after 2027-07-28 ([MCP deprecated
   features](https://modelcontextprotocol.io/specification/2026-07-28/deprecated),
   read 2026-12-26). The nine self-registering connectors on the release list
   register this way (D-2026-12-20-02), so plan their move to method 1 before that
   revision.
3. **Pre-registered client.** You create an OAuth app in the vendor's console
   and give us its client ID and secret. This is the only case below.

A probe of every vendor MCP server we list, made on 2026-09-27 with
unauthenticated public requests only, found:

| Result                                        | Servers |
| --------------------------------------------- | ------: |
| Accepts our metadata document                 |      57 |
| Registers itself (dynamic registration only)  |     153 |
| No sign-in at all                             |      26 |
| **Needs a pre-registered OAuth app from you** |  **37** |
| No public MCP server                          |     148 |
| Unreachable (mostly firewall blocks)          |      12 |

Claude and ChatGPT do the same thing for the big providers: Claude's Google
Workspace, Microsoft 365 and GitHub connectors run on OAuth apps Anthropic owns
and had verified, and each customer only approves that app
([Google Workspace connectors](https://support.claude.com/en/articles/10166901-use-google-workspace-connectors),
[Microsoft 365 security guide](https://support.claude.com/en/articles/12684923-microsoft-365-connector-security-guide),
[GitHub integration](https://support.claude.com/en/articles/10167454-use-the-github-integration)).
Registering our own apps once, and getting them verified, is what makes a
customer's connect button a single click.

## Values every vendor console asks for

| Field                   | Value                                                    |
| ----------------------- | -------------------------------------------------------- |
| App name                | AGI Workforce                                            |
| Redirect URI (callback) | `https://agiworkforce.com/api/connectors/oauth/callback` |
| Homepage                | `https://agiworkforce.com`                               |
| Privacy policy          | `https://agiworkforce.com/privacy`                       |
| Terms of service        | `https://agiworkforce.com/terms`                         |
| Support email           | an address on agiworkforce.com that you read             |
| Logo                    | square PNG, at least 120 x 120 px, under 1 MB            |

Register only the web redirect URI. A pre-registered app has a client secret,
and a secret cannot live inside a desktop app or CLI, so those apps reach these
vendors through the connection made on the web account. Vendors that register
themselves work from every app with nothing to add.

## Where the credentials go

In Vercel, open the web project, then Settings, then Environment Variables,
choose **Production**, and add (names only here; never paste a value into chat,
a commit or a ticket):

- `CONNECTOR_OAUTH_PROVIDERS_JSON`: the non-secret descriptor listing each
  pre-registered connector. The exact entries are in the section
  "Descriptor entries" at the end of this runbook.
- For each connector, `CONNECTOR_OAUTH_<ID>_CLIENT_ID` and
  `CONNECTOR_OAUTH_<ID>_CLIENT_SECRET`, where `<ID>` is the connector id upper
  cased with `-` replaced by `_`. For example, `google-calendar` needs
  `CONNECTOR_OAUTH_GOOGLE_CALENDAR_CLIENT_ID`.
- `CONNECTOR_OAUTH_REDIRECT_BASE_URL` only if the callback must live on an
  origin other than `NEXT_PUBLIC_APP_URL`; leave it unset for
  `https://agiworkforce.com`.

A connector whose ID or secret is missing is treated as absent rather than
shown and broken. Redeploy after adding variables.

## Order of work

| Vendor    | Connectors                                          | Lead time                                                                | Start    |
| --------- | --------------------------------------------------- | ------------------------------------------------------------------------ | -------- |
| Google    | Gmail, Google Calendar, Google Drive, BigQuery      | weeks (about 6 for restricted scopes), then a yearly security assessment | first    |
| Microsoft | Outlook, OneDrive, SharePoint, Teams, Microsoft 365 | days (partner verification, usually 3 to 5 business days), then minutes  | second   |
| Slack     | Slack                                               | minutes for the app; weeks if you list it in the Slack Marketplace       | third    |
| GitHub    | GitHub                                              | minutes                                                                  | any time |
| HubSpot   | HubSpot                                             | minutes                                                                  | any time |
| PagerDuty | PagerDuty                                           | minutes                                                                  | any time |

## 1. Google: Gmail, Google Calendar, Google Drive, BigQuery

One Google Cloud project serves all of these connectors. Their OAuth client
must be a new client marked as an AI agent (step 6); a client made from the
2026-11-11 version of this page does not qualify.

### What Google requires now (official pages read 2026-12-07)

- **Agent clients.** Google's credentials page says to tick "Use this client for
  an AI-powered agent" when the app is an AI agent, that the setting cannot be
  changed after the client is created, and to keep agent and ordinary clients
  separate
  ([create credentials](https://developers.google.com/workspace/guides/create-credentials)).
  Google's MCP servers answer a token from an unmarked client with a generic
  invalid-token error; that page suggests an existing client can be updated,
  which the credentials page contradicts, so create a new one
  ([configure MCP servers](https://developers.google.com/workspace/guides/configure-mcp-servers)).
  Google's OAuth server has no dynamic client registration.
- **2027-02-01: agents use MCP or the CLI.** AI agents and similar tools must
  reach Workspace data through Google's Workspace MCP servers or the Workspace
  CLI instead of the REST APIs
  ([announcement](https://workspaceupdates.googleblog.com/2026/11/mcp-servers-cli-standardized-usage-tiers-now-available.html)).
  The tiers page says external agents that still call REST are held to Standard
  Tier quotas whatever tier they choose
  ([usage tiers](https://developers.google.com/workspace/guides/quota-usage-tiers)).
  Four of our Gmail tools and the Gmail triggers call REST today; see "Not
  ready" N1 in the compliance file.
- **2027-04-01: usage tiers.** Google enforces standard usage limits on every
  project. The Standard Tier is free and allows up to 5,000 MCP requests a day
  per project per product, shared by all of our users. The Scaled Tier needs an
  active Cloud Billing account linked to the project and a quota increase
  request; Gmail, Calendar and Drive MCP are charged there from the first
  request, and Google says it will not bill Scaled Tier use before 2027-04-01
  ([usage tiers](https://developers.google.com/workspace/guides/quota-usage-tiers)).
- **Workspace AI Tools Addendum** (last modified 2026-11-24). It supplements the
  Google APIs Terms of Service and applies to whoever uses or authorizes an
  access tool; it names no acceptance step. It requires agents to use a Google
  MCP, limits processing to active tasks the user authorized, forbids keeping
  Google Technical Information more than 30 days, forbids keeping user data
  after disconnect or revocation, and forbids training, fine-tuning, evaluation
  sets and distillation on the data
  ([addendum](https://workspace.google.com/terms/ai-tools/)). Our status clause
  by clause is in the compliance file.
- **User data policy.** No model training on the data except a single user's
  own model; request access in context, with per-call confirmation of each MCP
  or tool invocation given as an example; protect against prompt injection
  ([Workspace API user data policy](https://developers.google.com/workspace/workspace-api-user-data-developer-policy)).
- **Verification and review times.** The homepage must be on a domain verified
  in Search Console and must not be a sign-in page; the privacy policy must be
  on the same domain and linked from the homepage and the consent screen. Google
  states brand verification takes 2 to 3 business days, sensitive scopes about
  10 business days and restricted scopes about 6 weeks. An unverified app has a
  lifetime cap of 100 new users
  ([verification requirements](https://support.google.com/cloud/answer/13464321),
  [restricted scopes](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification);
  read by the 2026-12-07 research pass).
- **Security assessment.** Restricted scopes (of ours, `gmail.readonly`,
  `gmail.compose` and `drive.readonly`) need a yearly assessment by a
  Google-approved assessor; it is the last step, and Google's Trust and Safety
  team says when it is due
  ([assessment](https://support.google.com/cloud/answer/13465431)). Google's
  pages give no price or duration for Gmail.

### Steps, in order

Steps 1 to 7, and the testing half of step 8, can start now: engineering needs
the agent client and a test user to move the Gmail tools onto Google's MCP
server. Recording the demo (step 8) and publishing and submitting (step 9) wait
for the compliance file's other "before submission" items.

1. **Verify the domain.** Have: DNS access for `agiworkforce.com`. In
   [Google Search Console](https://search.google.com/search-console), add
   `agiworkforce.com` as a domain property and verify it with the DNS record it
   gives you, signed in with the Google account that will own the project.
2. **Create the project.** Have: that company Google account. In the
   [Cloud Console](https://console.cloud.google.com/projectcreate), create a
   project named `AGI Workforce Connectors`. A Cloud Billing account is needed
   only if you choose the Scaled Tier (step 10).
3. **Enable the APIs.** In APIs and Services, Library, enable both the product
   API and its MCP service for each connector you submit: `gmail.googleapis.com`
   and `gmailmcp.googleapis.com` for Gmail; for the others follow each server's
   page:
   [Gmail](https://developers.google.com/workspace/gmail/api/guides/configure-mcp-server),
   [Calendar](https://developers.google.com/workspace/calendar/api/guides/configure-mcp-server),
   [Drive](https://developers.google.com/workspace/drive/api/guides/configure-mcp-server),
   [People](https://developers.google.com/workspace/guides/configure-mcp-servers),
   [BigQuery](https://cloud.google.com/bigquery/docs/use-bigquery-mcp).
   Gmail, Drive, Calendar, People and the other Workspace servers are generally
   available; Google says the Gmail MCP server has been since 2026-11-24.
4. **Branding.** Have: the logo, a support email that is the signed-in account
   or a Google Group it manages, a developer contact address. In Google Auth
   Platform, Branding ([guide](https://support.google.com/cloud/answer/10311615)),
   enter the values in the compliance file's "Consent screen" table, then choose
   **Verify branding** (2 to 3 business days; it must finish before scope
   verification).
5. **Decide what is submitted.** Gmail alone, or Gmail with Calendar, Drive and
   Contacts (decision D5 in the compliance file). Leave BigQuery out: Google's
   hosted BigQuery server accepts only the full `bigquery` scope, which our
   ceiling refuses (`docs/development/connectors-setup.md`, BigQuery).
6. **Create the agent OAuth client.** In Clients, create a new client of type
   **Web application**, named `AGI Workforce agent`, tick **Use this client for
   an AI-powered agent**, and add the authorized redirect URI
   `https://agiworkforce.com/api/connectors/oauth/callback`. Do not reuse an
   older client or any sign-in client. Copy the ID and secret straight into
   `CONNECTOR_OAUTH_GMAIL_CLIENT_ID` and `CONNECTOR_OAUTH_GMAIL_CLIENT_SECRET` in
   Vercel Production, and into the `google-calendar`, `google-drive` and
   `google-contacts` pairs if they are submitted too.
7. **Scopes.** In Data access, add exactly the scopes for the connectors you
   submit, and the descriptor in `CONNECTOR_OAUTH_PROVIDERS_JSON` must request
   the same list. Gmail's rows, with the status of each, are in the compliance
   file's scope table; the full set the ceilings in
   `packages/contracts/cloud-contracts/src/connector-scopes.ts` admit is:

   | Connector       | Scopes (all prefixed `https://www.googleapis.com/auth/` except OpenID)             |
   | --------------- | ---------------------------------------------------------------------------------- |
   | all             | `openid`, `userinfo.email` (added by the broker; leave them out of the descriptor) |
   | Gmail           | `gmail.readonly`, `gmail.compose` (no `gmail.send`; compose covers sending)        |
   | Google Calendar | `calendar.calendarlist.readonly`, `calendar.events`                                |
   | Google Drive    | `drive.file`, `drive.readonly`                                                     |
   | Google Contacts | `contacts.readonly`, `userinfo.profile` (own profile tool)                         |
   | BigQuery        | not submitted (step 5)                                                             |

   Change the descriptor before or together with the deploy that changes the ceiling. What the
   ceiling no longer admits is dropped, and what the descriptor does not list is not asked for: the
   app then says that it does not ask for that permission.

   The broker adds `openid` and `userinfo.email` to every Google authorization so each
   grant can name its account, and nothing reads the name or picture, so no ceiling but
   Contacts admits `profile` or `userinfo.profile`: a descriptor that lists them for
   another connector has them dropped with a logged warning. Declare `userinfo.profile`
   in Data access only if Contacts is submitted.

   The console labels each scope; trust its label. Google classes
   `gmail.readonly`, `gmail.compose` and `drive.readonly` as restricted, `gmail.send` as sensitive and
   `drive.file` as non-sensitive; the Calendar and Contacts classes were not
   established. Do not add `gmail.send`: `gmail.compose` covers sending, no
   flow requests it, and the Gmail ceiling no longer admits it.

8. **Test, then record the demo.** Now: in Audience, keep Testing and add the
   test accounts engineering names as test users; Google shows an "unverified
   app" warning until verification. Have harmless sample mail in a consenting
   test account. The four Google connectors are released and connectors are on
   every plan, so the review account needs no release path or paid plan; while
   the app is unverified, a Google account that holds no grant yet is admitted
   only under the limit in
   `docs/decisions/2026-12-20-google-connectors-before-verification.md`
   (compliance file N9 and N13). Record the video with the compliance file's
   script, showing the consent screen as it is on the day, and upload it to
   YouTube as Unlisted.
9. **Publish and submit.** In Audience, move the app to **In production**, then
   submit verification
   ([requirements](https://support.google.com/cloud/answer/13464321)). Paste the
   scope justifications and data-use answers from the compliance file and the
   video link. If Calendar, Drive or Contacts are included, their lines are:
   - `calendar.events`: read events to answer scheduling questions, and create or change
     an event the user asked for, after the user approves it.
     `calendar.calendarlist.readonly`: list the user's calendars, so a question about one
     of them finds the right one.
   - `drive.readonly`: search and read the user's Drive files to answer
     questions about them. `drive.file`: create or
     update files the user asks for, and open files they pick.
   - `contacts.readonly`: look up a recipient's address.
   - **Deploy step, after migration 0344 applies:** mark the conversations
     that already hold Google user data. Dry run first, then apply; it walks
     conversations in batches of 1,000, each its own short transaction, and a
     second run changes nothing. If it stops, rerun with the `--after` id it
     printed.

     ```bash
     NEON_DATABASE_URL=... node scripts/backfill-google-user-data-mark.mjs
     NEON_DATABASE_URL=... node scripts/backfill-google-user-data-mark.mjs --apply
     ```

   - **Deploy step:** set `SOFT_DELETED_RESOURCE_PURGE_ENABLED=true` so deleted
     chats and projects are purged 30 days after deletion, as `/privacy` states.

   Expect about 10 business days for a sensitive-only submission and about 6
   weeks with restricted scopes. Google may ask follow-up questions by email to
   the developer contact; answer from the compliance file.

10. **Security assessment, then usage tier.** Have: an assessor quote you
    approved (decision D10) and the compliance file's preparation checklist
    done. When Google's Trust and Safety team asks, choose an assessor from
    Google's list ([assessment](https://support.google.com/cloud/answer/13465431))
    and repeat yearly. Before 2027-04-01, decide between the Standard Tier and
    the Scaled Tier (decision D1); the Scaled Tier needs a Cloud Billing account
    linked to the project, the billing-assignment permissions the tiers page
    names, and a quota increase request.

11. **Gmail triggers.** These call the Gmail REST API with no user present, so
    they fall under the 2027-02-01 rule (compliance file N1); set them up only
    after that is decided. A routine that starts when mail arrives needs Gmail to
    push a notification to us through Pub/Sub, in the same project:
    1. In Pub/Sub, create a topic (for example `gmail-triggers`). Its full name,
       `projects/<project-id>/topics/gmail-triggers`, is the value of
       `GMAIL_PUBSUB_TOPIC`.
    2. On the topic, grant **Pub/Sub Publisher** to
       `gmail-api-push@system.gserviceaccount.com`, so Gmail can publish to it.
    3. Create a service account for the push (for example
       `gmail-push@<project-id>.iam.gserviceaccount.com`); its email is the
       value of `GMAIL_PUBSUB_SERVICE_ACCOUNT_EMAIL`.
    4. Create a **push** subscription on the topic with endpoint
       `https://agiworkforce.com/api/webhooks/gmail`, authentication enabled
       with that service account, and the audience set to the same endpoint URL;
       the audience is the value of `GMAIL_PUBSUB_AUDIENCE`.
    5. Add the three variables in Vercel Production. Until all three are set and
       migration 0307 is applied, Gmail triggers stay unverified and show why.

Drive searches the whole Drive, as Claude and ChatGPT do, so it asks for the
restricted `drive.readonly` scope with `drive.file`, the two scopes Google's
Drive MCP server documents. Google may reassess when a restricted scope is added
after an assessment, so add it before the first submission.

### Google account limit before verification

Until Google verifies the app it allows 100 users over the app's lifetime,
across every client in the project, the retained desktop app's client included.
The product stops offering new Google connections before that
(`apps/web/lib/connectors/google-account-gate.ts`, decision D-2026-12-20-01).
People who already hold a Google grant keep working and may connect another
Google connector.

- **Read the count.** Google's figure is in Google Auth Platform, Audience, as
  "N of 100 users". Ours is a lower bound on it: it leaves out disconnected
  grants, test users and erased accounts, which Google still counts. Ours can be
  read on the production database, read-only:

  ```sql
  select count(distinct lower(btrim(account_label)))
           filter (where nullif(btrim(account_label), '') is not null)
       + count(*) filter (where nullif(btrim(account_label), '') is null)
         as google_accounts
    from public.connector_oauth_grants
   where revoked_at is null
     and connector_id in ('gmail', 'google-calendar', 'google-drive', 'google-contacts',
                          'google-sheets', 'google-analytics', 'youtube', 'bigquery', 'gcp');
  ```

  The list of connectors is `GOOGLE_SIGN_IN_CONNECTOR_IDS` in
  `packages/contracts/cloud-contracts/src/connector-scopes.ts`; the product also
  counts each person part way through a Google consent. When the gate refuses
  someone it logs `new Google connection withheld at the configured limit` with
  the count and the limit.

- **Change the limit.** Set `CONNECTOR_GOOGLE_NEW_ACCOUNT_LIMIT` in Vercel
  Production to a whole number from 0 to 100 (default 80). Keep it at least 10
  below 100 minus the gap between Google's figure and ours: if the console
  shows 30 while ours shows 22, the gap is 8 and the limit should be 82 or less.
  A value it cannot read keeps the default. A new value takes effect on the next
  deployment; the count itself is cached for at most 60 seconds.
- **Turn it off after verification.** When Google's verification email
  confirms the app is verified and Audience no longer shows a user cap, set
  `CONNECTOR_GOOGLE_OAUTH_APP_VERIFIED=1` in Vercel Production and redeploy. The
  gate then reads nothing. Update the known-flaws row
  CONNECTOR-GOOGLE-OAUTH-APP-UNVERIFIED-01 in the same change.
- **See it locally.** With the Gmail descriptor and client pair already in the
  untracked `.env.local` file in `apps/web` (otherwise Gmail is not offered at
  all), add `CONNECTOR_GOOGLE_NEW_ACCOUNT_LIMIT=0` and restart the dev server.
  Sign in as a seeded account that holds no Google grant, such as `premium` from
  `pnpm dev:accounts` (`docs/development/local-test-accounts.md`): Settings,
  Connectors shows the Google connectors as unavailable with the limit wording,
  and `/api/connectors/oauth/start?connectorId=gmail&mode=json` answers 403 with
  the code `google_account_cap`. An account that already holds a Google grant
  still connects, which is the exemption, not a fault.

## 2. Microsoft: Outlook, OneDrive, SharePoint, Teams and Microsoft 365

Two registrations, because the connectors reach Microsoft differently. Outlook,
OneDrive, SharePoint and Teams call Microsoft Graph directly through our adapter
and sign in on the `common` authority, so personal accounts work too
(`docs/development/connectors-setup.md`, Outlook section). `microsoft-365` is
the read-only directory server (Microsoft MCP Server for Enterprise) on the
`organizations` authority, work accounts only. Publisher verification is per
registration; both need it.

### What Microsoft requires now (official pages read 2026-12-07)

- **No agent rule for 2027 was found.** Microsoft Entra Agent ID is generally
  available, but no page found requires an interactive multitenant assistant
  using delegated OAuth to register as an agent identity
  ([agent integration paths](https://learn.microsoft.com/en-us/entra/agent-id/choose-agent-integration-path),
  research pass).
- **2027-04-01: file links need a token.** SharePoint Online and OneDrive begin
  removing pre-authenticated URLs: download URLs, upload-session URLs, preview
  and thumbnail links must be called with a Microsoft Entra access token
  ([announcement](https://devblogs.microsoft.com/microsoft365dev/?p=26170)).
  Our OneDrive and SharePoint `read_file` still uses such a link; see "Not
  ready" N7 in the compliance file. Fixing it may add SharePoint permissions to
  the registration, so settle it before publisher verification if you can.
- **Microsoft APIs Terms of Use** (October 2025 version) bind any use of Graph:
  no advertising use of the data, the minimum data and permissions, retention
  and deletion policies including deletion when a user closes their account, a
  written privacy statement as protective as Microsoft's, and reports of
  vulnerabilities and breaches involving the APIs to the Microsoft Security
  Response Center
  ([terms](https://learn.microsoft.com/en-us/legal/microsoft-apis/terms-of-use)).
- **Registration.** A multitenant registration must be made with a work or
  school Entra account; redirect URIs must be https with no wildcards; Microsoft
  recommends a certificate over a secret, which our broker cannot use yet
  ([register an app](https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app),
  [redirect URIs](https://learn.microsoft.com/en-us/entra/identity-platform/reply-url),
  research pass).
- **Publisher verification.** Needs a verified Microsoft AI Cloud Partner
  Program account (usually 3 to 5 business days), the app registered in an Entra
  tenant linked to it, a publisher domain that matches the partner account's
  email domain and is not `onmicrosoft.com`, and a person holding both an Entra
  application-administrator role and a Partner Center administrator role, with
  multi-factor sign-in. It is free and completes in minutes once the partner
  account is verified
  ([overview](https://learn.microsoft.com/en-us/entra/identity-platform/publisher-verification-overview),
  [how to](https://learn.microsoft.com/en-us/entra/identity-platform/mark-app-as-publisher-verified),
  research pass). Without it, risk-based step-up consent can stop users in other
  tenants from consenting to a new multitenant app that asks for more than
  sign-in
  ([step-up consent](https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/configure-risk-based-step-up-consent)).
- **Tenant admin consent.** The Microsoft-managed default policy for new tenants
  blocks user consent to `Mail.Read`, `Mail.ReadWrite`, `Calendars.Read`,
  `Calendars.ReadWrite`, `Files.Read.All` and `Files.ReadWrite.All`, so a work
  account's administrator must consent once even for a verified app; personal
  accounts consent for themselves
  ([consent policies](https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/manage-app-consent-policies),
  [grant admin consent](https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/grant-admin-consent),
  research pass). The text to give a customer's administrator is in the
  compliance file.
- **Optional.** Publisher Attestation (a yearly self-assessment in Partner
  Center, about an hour) and Microsoft 365 Certification (a yearly independent
  audit) are not stated as required
  ([programme](https://learn.microsoft.com/en-us/microsoft-365-app-certification/overview)).

### Steps, in order

Steps 1 to 4 can start now. Step 5 onward waits for the compliance file's
"before submission" items, because the branding links the privacy statement.

1. **Partner program.** Have: the company's legal name and address as on its
   records, and a work account on `agiworkforce.com` with multi-factor
   sign-in (decision D9). Enroll in the
   [Microsoft AI Cloud Partner Program](https://partner.microsoft.com) and
   complete business verification. Publisher verification refuses personal
   Microsoft accounts and `onmicrosoft.com` domains.
2. **Entra tenant and roles.** Have: the Entra tenant linked to the partner
   account. Give the person who will verify an Entra application-administrator
   role and a Partner Center administrator role.
3. **Register the Outlook app.** In the [Entra admin center](https://entra.microsoft.com),
   App registrations, New registration, with the values in the compliance
   file's "App registration" table: name `AGI Workforce`, account types **Any
   Entra ID tenant and personal Microsoft accounts**, redirect URI platform
   **Web** with `https://agiworkforce.com/api/connectors/oauth/callback`.
4. **Secret.** Certificates and secrets, New client secret, with the longest
   expiry offered. Put a renewal reminder in your calendar a month before it
   expires; an expired secret breaks every Microsoft connection at once. Copy
   the Application (client) ID and the secret into
   `CONNECTOR_OAUTH_<ID>_CLIENT_ID` and `CONNECTOR_OAUTH_<ID>_CLIENT_SECRET` with `<ID>` written as `OUTLOOK`
   (and the `onedrive`, `sharepoint`, `teams` pairs if this app serves them).
5. **Permissions.** API permissions, Microsoft Graph, **Delegated**: exactly the
   list in the compliance file. Do not press "Grant admin consent" for other
   tenants; each customer's administrator does that in their own tenant.
6. **Branding and publisher domain.** Have: the logo, and the privacy statement
   with its Microsoft section published (compliance file N6). Branding and
   properties: home page, terms and privacy URLs; Publisher domain
   `agiworkforce.com`, either selected as a domain verified in the tenant or
   verified with the `microsoft-identity-association.json` file the console
   describes, which the site does not serve today
   ([publisher domain](https://learn.microsoft.com/en-us/entra/identity-platform/howto-configure-publisher-domain)).
7. **Publisher verification.** Branding and properties, Publisher
   verification: enter the Partner One ID of the partner global account. The
   consent screen then shows the blue verified badge.
8. **Microsoft 365 directory app.** Repeat steps 3 to 7 as a second
   registration for `microsoft-365` with account types **Accounts in any
   organizational directory (multitenant)** and the permissions in
   `docs/development/connectors-setup.md`, Microsoft 365; copy its pair into the
   `microsoft-365` variables. Each customer tenant provisions that server and
   an administrator consents before it works.
9. **Optional programmes.** If you choose Publisher Attestation (decision D6),
   fill the questionnaire in Partner Center from the compliance file's outline;
   Microsoft does not check the answers and the publisher answers for their
   accuracy.

## 3. Slack

1. At [api.slack.com/apps](https://api.slack.com/apps), Create New App, From
   scratch, in your own workspace.
2. OAuth and Permissions: add the redirect URL
   `https://agiworkforce.com/api/connectors/oauth/callback` (Slack requires
   HTTPS and an exact match).
3. Scopes: under **User Token Scopes**, add the 18 scopes listed with their
   reasons in `docs/development/connectors-setup.md` (Slack section), which
   match what the [Slack MCP server guide](https://docs.slack.dev/ai/slack-mcp-server/)
   lists for its read tools plus `chat:write`. Slack's MCP server does not
   support dynamic registration, which is why this app is needed.
4. Turn on token rotation.
5. Distribution: Slack lets only Marketplace apps and internal apps use its MCP
   server, so the app works at once for your own workspace and other
   workspaces can connect only after it is listed in the Slack Marketplace,
   through Slack's review
   ([review guide](https://docs.slack.dev/slack-marketplace/slack-marketplace-review-guide)).
   Public distribution without a listing is not enough.
6. Basic Information: copy the client ID and client secret into the `slack`
   Vercel variables.

### The AGI Workforce app in Slack

The same Slack app is also the assistant people message in Slack, the way
Claude in Slack is one Claude app: installed once per Slack workspace from
Settings > Slack, each person links their own account, and it answers direct
messages and mentions in the thread as the app. Add to the app above:

1. App Home: turn on the Messages Tab and allow users to send messages from it,
   or nobody can direct message the app.
2. OAuth and Permissions: add the redirect URL
   `https://agiworkforce.com/api/slack/oauth/callback`, and the bot token
   scopes `app_mentions:read`, `channels:history`, `chat:write`,
   `groups:history`, `im:history`, `reactions:write` and `users:read`. Leave
   organization-wide installation off; the app is installed one workspace at a
   time.
   Linking a person's own Slack account uses Sign in with Slack (`openid`) on
   this same app; its callback `/api/slack/oauth/callback/link` is covered by
   that redirect URL. Before relying on linking, confirm two things in the
   Slack app settings, which the repository cannot show: that `openid` is
   enabled, and that the registered redirect URL covers the `/link` subpath
   (Slack requires an exact match for the install redirect, so check the
   subpath is accepted rather than assume it). An account is linked only when
   Slack returns the same team and user as the link request.
3. Event Subscriptions: turn them on with the request URL
   `https://agiworkforce.com/api/webhooks/slack`, and subscribe to the bot
   events `app_mention`, `message.im`, `app_uninstalled` and
   `tokens_revoked`. Routines that fire on other Slack events, such as
   `message.channels` or `reaction_added`, need those events subscribed too.
4. Basic Information: copy the signing secret into `SLACK_SIGNING_SECRET` and
   the client ID and client secret into `SLACK_APP_CLIENT_ID` and
   `SLACK_APP_CLIENT_SECRET`. Until all three are set, Settings > Slack says the
   app is not set up and nothing is answered.

## 4. GitHub

GitHub recommends a GitHub App over an OAuth App for new integrations: users
pick which repositories to grant, permissions are fine-grained, and tokens
expire. Anthropic's GitHub integration is a GitHub App.

1. [github.com/settings/apps](https://github.com/settings/apps), New GitHub
   App (create it under a GitHub organization for the company if you have one).
2. Callback URL: `https://agiworkforce.com/api/connectors/oauth/callback`.
   Tick **Expire user authorization tokens**.
3. Webhook: untick Active.
4. Permissions: the repository and account permissions the
   [GitHub MCP server](https://github.com/github/github-mcp-server) tools need,
   read-only first, which the descriptor section lists once confirmed.
5. Where can this app be installed: **Any account**.
6. Generate a client secret and copy the client ID and secret into the
   `github-mcp` Vercel variables; the connector id `github` is reserved.

## 5. HubSpot

1. In HubSpot, open [MCP auth apps](https://app.hubspot.com/l/mcp-auth-apps/)
   (Development, MCP Connectors, Create MCP connector), as HubSpot's
   [MCP guide](https://developers.hubspot.com/mcp) describes.
2. Redirect URL: `https://agiworkforce.com/api/connectors/oauth/callback`.
3. Scopes: none to choose. A HubSpot MCP connector takes no scope parameter;
   access follows the tools and what each user grants at install.
4. Copy the client ID and secret into the `hubspot` Vercel variables.

## 6. Box

Nothing to register. Box issues the client id and secret per customer enterprise
from that enterprise's own Admin Console (Integration Credentials under the Box
MCP server app), with the scopes its administrator picks
([remote MCP server guide](https://developer.box.com/guides/box-mcp/remote/)), so
one AGI Workforce app cannot serve every Box customer. A Box customer adds
`https://mcp.box.com` as a custom connector with the client id and secret their
administrator created for this deployment's redirect URI.

## 7. PagerDuty

1. In PagerDuty, register an app with scoped OAuth 2.0, following PagerDuty's
   [remote MCP server documentation](https://developer.pagerduty.com/docs/mcp-tooling-remote-server).
2. Redirect URL: `https://agiworkforce.com/api/connectors/oauth/callback`.
3. Scopes: read-only incident and service scopes first; our scope list for
   PagerDuty is still under review and the descriptor section will name it.
4. Copy the client ID and secret into the `pagerduty` Vercel variables.

## 8. Docusign

1. In Docusign Apps and Keys (https://admin.docusign.com/apps-and-keys), add an
   app, copy its integration key, and add a secret, following Docusign's
   [MCP server guide](https://developers.docusign.com/platform/mcp-server/).
2. Redirect URL: `https://agiworkforce.com/api/connectors/oauth/callback`.
3. Scopes: `signature`, plus `adm_store_unified_repo_read` and `aow_manage` only
   if the accounts have Navigator and Maestro; Docusign refuses the whole grant
   otherwise.
4. Copy the integration key and secret into the `docusign` Vercel variables.

## Vendors you can skip for now

29 more servers in the directory need a pre-registered app. None is wired into
the product, and several are partner endpoints built for another assistant that
may refuse other apps. Register one only when customers ask for it: Bigdata.com, Boltz,
Clarivate CompuMark, Clerk, Cognito Forms, Coursera, D&B Risk Analytics, Diffit,
DoorDash, Everlaw, Insider One, Instacart, Lattice, Order by Cash App, Paytm,
Resy, Shopify, Solve Intelligence, Spotify, Thumbtack, Uber Eats, Webex
Meetings, Wrike and Xero.

## Check each connection

After each vendor's variables are in Production and the app is redeployed:

1. Sign in to AGI Workforce with a test account, open Settings, Plugins,
   and connect the vendor.
2. The consent screen must show the name **AGI Workforce** and your logo, and
   list only the scopes above.
3. Run one read-only request through the connector in a chat.
4. The connector's capability inspector shows the negotiated MCP protocol
   version.
5. Disconnect it and confirm the vendor's own "connected apps" page no longer
   lists AGI Workforce.

## Local desktop app (Tauri) sign-in apps

The retained Tauri app, which is internal code and not the public Electron
Desktop, signs in to GitHub, Google and Microsoft itself, on a loopback
address, with apps you register once. Notion, Jira and Confluence use
the vendors' own MCP servers and need nothing from you. Slack and Figma are not
offered in the local app, because neither accepts a loopback sign-in.

1. **GitHub:** create an OAuth App with the callback
   `http://127.0.0.1/oauth/callback`, the redirect the app sends; GitHub
   accepts any loopback port. Keep the client secret.
2. **Google:** in the same Google Cloud project, create an OAuth client of
   type **Desktop app**. It uses a loopback address and PKCE, so there is no
   redirect to register.
3. **Microsoft:** create an Entra app registration with the **Mobile and
   desktop applications** platform and no secret. The portal refuses an http
   loopback address, so add `http://127.0.0.1/oauth/callback` through the
   manifest's `replyUrlsWithType`.
4. Set these in the environment of the Tauri build, because they are read at
   compile time (`option_env!` in
   `apps/desktop/src-tauri/src/sys/commands/mcp_oauth.rs`):
   `AGI_GITHUB_OAUTH_CLIENT_ID`, `AGI_GITHUB_OAUTH_CLIENT_SECRET`,
   `AGI_GOOGLE_OAUTH_CLIENT_ID`, `AGI_GOOGLE_OAUTH_CLIENT_SECRET` and
   `AGI_MICROSOFT_OAUTH_CLIENT_ID`. No release workflow passes them, so a
   workflow build carries none. At run time `GITHUB_CLIENT_ID`,
   `GOOGLE_CLIENT_ID` or `MICROSOFT_CLIENT_ID` (with its `_CLIENT_SECRET`), or a
   pair stored in the app's settings, takes precedence over the built-in pair.

## Descriptor entries

Every pre-registered connector needs one entry in `CONNECTOR_OAUTH_PROVIDERS_JSON`
plus the `CONNECTOR_OAUTH_<ID>_CLIENT_ID` and `CONNECTOR_OAUTH_<ID>_CLIENT_SECRET`
pair. The fields, and the exact endpoints and scopes for each vendor, are in
[`docs/development/connectors-setup.md`](../development/connectors-setup.md).

- First-party descriptors: `gmail`, `google-drive`, `google-calendar`,
  `google-contacts`, `github-mcp`, `microsoft-365`, `outlook`, `onedrive`,
  `sharepoint` and `teams`. `notion`, `linear` and `airtable` are optional,
  because those servers register themselves.
- Pre-registered directory connectors: `asana`, `docusign`, `dropbox`, `figma`,
  `hubspot`, `pagerduty`, `slack`, `square` and `vercel`. Box is not here: each
  Box customer issues its own credentials (section 6). Intercom registers itself
  and needs only the redirect allowlist below.
- Microsoft 365 also needs each tenant's administrator to grant admin consent for
  `MCP.Server.Access`.

## Vendors that advertise registration and refuse it

A real registration attempt on 2026-08-14 was refused by these six. Each needs
one step from you before its connector can sign in:

- **Asana:** create an MCP app in the Asana developer console with our redirect
  URL. The v1 server shut down on 2026-08-05; the connector uses v2.
- **Dropbox:** register a Dropbox app, or ask Dropbox support to allow dynamic
  registration for us.
- **Figma:** join Figma's MCP client waitlist or catalog.
- **Intercom:** ask Intercom Customer Support to allowlist our redirect URL;
  localhost callbacks already work, so a local trial needs nothing.
- **Square:** request the redirect allowlist in the MCP category of Square's
  developer forum.
- **Vercel:** ask Vercel to approve our client.
