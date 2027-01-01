# Google connectors offered before verification, under an account gate

Status: Current
Owner: Platform lead
Last updated: 2027-01-01

How the Google connectors are offered while Google has not verified the OAuth app behind them
(known-flaws row CONNECTOR-GOOGLE-OAUTH-APP-UNVERIFIED-01). Which connectors are released is owned
by `packages/contracts/types/src/connector-release.ts`, which connectors sign in with Google by
`connectorSignsInWithGoogle` in `packages/contracts/cloud-contracts/src/connector-scopes.ts`, and
the gate itself by `apps/web/lib/connectors/google-account-gate.ts`, not by this record.

- **D-2026-12-20-01 Gmail, Google Calendar, Google Drive and Google Contacts stay offered before
  Google verifies the app, behind a gate that stops new Google accounts below Google's cap.**
  - **Why this is an exception.** Claude offers its Google Workspace connectors on an OAuth app
    Anthropic owns and had verified, so each person approves that app with no warning
    (`docs/runbooks/connector-oauth-apps.md`, the paragraph under the vendor counts). We are in the
    window before our own verification finishes: the verification video is recorded, the
    submission and the security assessment for the restricted Gmail and Drive scopes are still
    open. Until then every person sees Google's "Google hasn't verified this app" page before
    consent, which is expected, and Google allows the app 100 users over its lifetime.
  - **The cap is managed, not left to chance.** Without a gate the 101st person would reach a
    Google error page part way through consent, and sign-ins nobody noticed could use up the cap.
    New Google connections stop being offered once the count of Google accounts holding a grant
    reaches a configured limit, 80 by default (`CONNECTOR_GOOGLE_NEW_ACCOUNT_LIMIT`).
  - **What is counted.** Distinct Google accounts holding a live grant to any connector that signs
    in with Google (one account with Gmail, Calendar and Drive counts once), each grant whose
    account was never named as an account of its own, and each person part way through a Google
    consent. Our count is a lower bound on Google's: Google's figure is lifetime and also includes
    disconnected grants, test users, erased accounts, an account replaced by another on the same
    grant row and consents whose callback stored nothing. The console showed 2 of 100 on
    2026-12-19. The margin of 20 is for that gap and for the starts one cache lifetime can admit.
  - **The margin is not a bound.** Revoked grants stay out of every read of the grant table
    (`check:connector-scopes`), so each disconnect frees a slot in our count and none at Google, and
    the gap grows with churn. Near the limit, every new account that starts a consent within one
    count lifetime (at most 60 seconds) is admitted, with no fixed ceiling on how many. The runbook
    has the operator compare the console figure with ours and lower the limit as the gap grows.
  - **Signing in to the product with Google is not counted here.** Google's page on unverified
    apps gives the quota as "100 new users in total, after the app presents the unverified app
    screen" (support.google.com/cloud/answer/7454865, read 2026-12-20). That screen appears when
    an app asks for sensitive or restricted scopes, which every Google connector does and a
    sign-in asking only for `openid`, `email` and `profile` does not. Google's pages do not say
    so in as many words, and do not say whether the quota is kept per Cloud project or per OAuth
    client, so this is unconfirmed: if the product's own Google sign-in shares the connectors'
    Cloud project, the console figure the runbook has the operator compare is the authority.
  - **Who is never affected.** Existing connections, token refresh and tool calls never read the
    gate, and the OAuth callback does not either, because by then Google has counted the account.
    A person who holds a live Google grant, or is part way through a Google consent, may start any
    Google connector at the limit: their second connector is very likely the same Google account,
    though nothing can confirm it before Google's page, so each such person may add one account.
    A person who disconnected their last Google connector holds no live grant and is refused at
    the limit, although Google already counts them; counting disconnected grants would need an
    exception in `check:connector-scopes`, which this change does not make.
  - **What a person sees.** The connector reads as unavailable with the reason "Google is still
    verifying this app and limits new Google sign-ins until it finishes. Nothing is wrong with your
    account, and Google connections you already have keep working." The start and connect routes
    refuse a direct call with the code `google_account_cap`. When the count cannot be read the gate
    fails closed and says to try again in a few minutes.
  - **What the tests cover.** Three conditions hold the gate together. That the count is of
    distinct Google accounts is tested in `apps/web/lib/connectors/__tests__/google-account-gate.test.ts`
    (`countGoogleAccounts`: one account across Gmail, Calendar and Drive counts once whatever its
    case, an unlabelled grant counts as an account of its own, a connector that does not sign in
    with Google is ignored, a person part way through a consent holds a slot). That a count which
    cannot be read refuses the new connection is tested in the same file (`googleAccountGateState`
    fails closed; the refusal is the retryable one), with the one exception this record states: a
    person who already holds a live Google grant is let through without the count. That every
    surface gets the same refusal is tested where the refusal is made, on the server, in the two
    routes every surface connects through: `GET /api/connectors/oauth/start` answers 403 with the
    code `google_account_cap` and the wording, and redirects a browser start with
    `reason=google_account_cap`; `POST /api/connectors` answers 403 with the same code. On the
    client only the web is tested and seen (it reads the reason and shows the connector as not
    available yet). The mobile app, the Chrome extension, the VS Code extension and the CLI hold no
    code that reads the code; the shared contract has a client that does not know a code show the
    `message` beside it, and that path is neither tested nor seen on those surfaces.
  - **Ends when Google verifies the app.** Setting `CONNECTOR_GOOGLE_OAUTH_APP_VERIFIED=1` turns the
    gate off (runbook section 1, "Google account limit before verification").

- **D-2027-01-01-03 We ask Google for the smaller list: `calendar.calendarlist.readonly` instead of
  `calendar.readonly`, and no `directory.readonly` for now.**
  - **Why.** Google's reply of 2026-12-23 wants the least permission for each feature and every one of
    them shown in use. `calendar.events` already reads events, so only the list of calendars was
    missing. The company directory exists only for Google Workspace accounts and was never shown.
  - **What people lose.** Searching for a colleague in the company directory. And a person who refuses
    "edit events" on Google's page can no longer let the assistant read the calendar: reading now comes
    with the same permission as changing. Changes still ask first. Everything else stays.
  - **When it changes.** `directory.readonly` comes back with its own request once a Google Workspace
    account can show it. Nobody had connected on the live site when this was decided, because the key
    that protects connector tokens was not set there, so no saved connection loses anything.
