# The thirteen self-registering connectors stay released while each is proven

Status: Current
Owner: Platform lead
Last updated: 2026-12-26

**Outcome, noted 2026-12-26.** The rule below was applied the same day, in the proving session of
2026-12-20 (`docs/work/connectors-readiness/README.md`, "Proving session"). The title and the text
below keep the wording of the decision, so read them with this result:

- Proven once end to end on a local build: Airtable, Canva, Cloudflare, Datadog, Linear and monday.
- Taken off the release list: ClickUp, Confluence, Jira and PostHog (pull request 722).
- Still released and never connected end to end: Notion, Sentry and Todoist
  (`CONNECTOR-SELF-REGISTERING-UNPROVEN-01` in `audit/registers/known-flaws.md`).

So nine self-registering connectors and the four Google ones are released, thirteen in all
(`SELECTIVELY_RELEASED_CONNECTOR_IDS`). None can be connected in production until the token key is
set there.

What the release of Airtable, Canva, ClickUp, Cloudflare, Confluence, Datadog, Jira, Linear,
monday, Notion, PostHog, Sentry and Todoist rests on, and what has and has not been seen working
for each. Which connectors are released is owned by
`packages/contracts/types/src/connector-release.ts`, what a deployment must hold before one can be
connected by `describeConnectorSetup` in `apps/web/lib/connectors/oauth-setup.ts`, and which plans
have connectors by D-2026-12-07-04 (`2026-12-07-skills-and-connectors-on-every-plan.md`), not by
this record.

- **D-2026-12-20-02 The thirteen connectors that register themselves with the vendor stay on the
  release list while each is connected once end to end; one that fails its first real connect comes
  off the list in the same change.**
  - **What they are.** Each connects to the vendor's own hosted MCP server. When a person starts a
    connect, the product registers itself as an OAuth client with the vendor's authorization server
    (dynamic client registration) and sends the person to the vendor's page. No vendor app,
    client secret or vendor review of ours is involved, which is what separates them from the
    thirteen registered-app connectors held back under `CONNECTOR-REGISTERED-APP-UNPROVEN-01`.
  - **How they came to be released.** They joined `SELECTIVELY_RELEASED_CONNECTOR_IDS` on
    2026-10-31, in a commit on main whose message says live provider authorization was
    still pending. No decision record named them until this one. The connectors branch of
    2026-12-19 does not add or change them.
  - **Why this is a release decision now.** In production none of them can be connected today:
    token storage has no key (`CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY` is not set), so each reads
    as needing setup. Setting that key, with the public origin production already has, makes all
    thirteen connectable at once on every plan, Free included, together with the four Google
    connectors. Setting the key is the release, and it is the founder's action
    (`audit/decisions/founder-actions.md`).
  - **What has been seen for each of the thirteen.** On 2026-12-19 and again on 2026-12-20, on a
    local server with the seeded test account: the connect start returned the vendor's
    authorization URL with a client the vendor issued and PKCE S256. On 2026-12-20, one request to
    each of those URLs: every vendor answered with its own sign-in or authorization page and none
    with an OAuth error, so each accepted the registered client and the redirect address
    (Cloudflare, Linear, PostHog and Sentry showed the authorization page itself; the other nine
    sent the request to their sign-in page). The run is in the readiness notes
    (`docs/work/connectors-readiness/README.md`, Evidence).
  - **What has not been seen for any of the thirteen.** A person signing in and approving, the
    callback and code exchange, the stored token, the tool list, a tool call, token refresh and
    disconnect. The level is: implemented, tested, connect start and the vendor's page seen; not
    connected end to end. Datadog, monday and Notion are sent no scope, which their sign-in pages
    did not reject; whether consent then completes is part of what is unseen.
  - **What the shared path has shown.** The callback, encrypted token storage, the dial to the
    server, the tool list, tool calls, refresh and disconnect are one code path for every
    connector and were seen end to end with the Google connectors, which use a client registered
    in advance. What differs for the thirteen is the code exchange as a self-registered client and
    each vendor's server.
  - **Why they stay listed.** A connect that fails stores nothing and ends in an error the person
    sees, so the cost of an unproven connector is a failed connect, not exposed data. Claude lists
    vendor-run MCP servers in its directory and also accepts a remote MCP server by its address,
    where the vendor runs and answers for the server (observed on claude.ai,
    `docs/research/leader-settings-and-directory-reference-2026-09-07.md`, the custom connector
    form). Taking the thirteen off the list would change what main has
    held since October and the tests on six surfaces that use them as the released example, the
    day before the branches land, to remove something no production user can reach until the key
    is set.
  - **What this does not claim.** That any of the thirteen works for a user. Product copy, the
    changelog and the deploy list say "can be connected", with this level beside it, until the
    proof below is recorded.
  - **The proof, and who is needed.** For each vendor the founder signs in once in the in-app
    browser; engineering completes the connect with the seeded test account, runs one read-only
    tool call, disconnects, and records the run with `pnpm evidence:record`. A connector that
    fails is removed from the list in that change with its own register row. The open work is
    `CONNECTOR-SELF-REGISTERING-UNPROVEN-01` in `audit/registers/known-flaws.md`, which closes
    when each of the thirteen is proven or off the list.
  - **What holding them back takes.** A code change, for one connector or for all thirteen: the
    ids come off `SELECTIVELY_RELEASED_CONNECTOR_IDS` in
    `packages/contracts/types/src/connector-release.ts`, with the tests that use them as the
    released example and the texts built from the list, then review, merge and deploy. It is the
    change that held the registered-app connectors back on 2026-12-19, and the Google connectors
    do not depend on it. No environment value, flag or admin setting names a single connector.
    Asked for before the connectors branch has its final head, it goes in that branch at no extra
    deploy; after that it is its own change and deploy.
  - **What exists without a deploy.** Only all seventeen together. Leaving the token key unset
    keeps every connector unconnectable, which is production today. Once the key is set, the
    connectors kill switch (`capability.can_use_connectors`, the Kill switches panel of the admin
    console, a platform admin with step-up; read in code, not operated here) closes connecting and
    connector tools for everyone on every surface, the Google four included. It is the incident
    stop, not a staged release. Removing the key is not a stop: grants sealed with it could no
    longer be read.
  - **The order that releases nothing unseen.** The proof does not need production. On
    2026-12-20 all thirteen vendors accepted a registration whose callback is the local server,
    so the founder's thirteen sign-ins can happen on the local app before the key is set, a
    connector that fails comes off the list in that change, and the key is set after. What a
    local proof leaves unseen is production's own registration with each vendor and the callback
    on the production host; the first production connect of each shows that. Setting the key
    before the proof releases the thirteen at the level above.

- **D-2027-01-02-01 Nine connectors open in production; Notion, Sentry and Todoist wait.** Decided by the
  founder on 2027-01-02. Open on every plan: Gmail, Google Calendar, Google Contacts, Google Drive,
  Airtable, Cloudflare, Datadog, Linear and monday, each connected end to end on a local server
  before. The founder's yes named ten, with Canva. Its first live start the same day ended at Canva with
  "Invalid redirect URI": it takes local addresses from everybody and a public one only after it was
  approved there. So Canva left the list the same day and returns once it accepts production's callback. Notion, Sentry and Todoist leave `SELECTIVELY_RELEASED_CONNECTOR_IDS`, because nobody finished
  a sign-in at the vendor for them; each returns after one recorded run. The token key is set in
  production with that deployment. The key would also have opened three
  other things whose secrets it seals: AGI in Slack, webhooks for developers and audit streaming for
  workspaces. Nobody has seen them work in production, so they stay closed by name in
  `apps/web/lib/server/held-features.ts`, each until it was seen working once. This ends the "thirteen" of
  D-2026-12-20-02.
