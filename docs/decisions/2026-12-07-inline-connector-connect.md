# Inline connect for any connector, then continue

Status: Current
Owner: Founder
Last updated: 2026-12-07

The founder's direction of 2026-12-07 on what a chat does when a request needs an app that is not
connected. Which connectors are released is owned by
`packages/contracts/types/src/connector-release.ts`, which plans may connect by
`packages/contracts/types/src/billing-catalog.ts`, and the offer itself by
`apps/web/lib/connectors/connector-offer.ts`, not by this record.

- **D-2026-12-07-03 A chat offers Connect inline for any connector a request needs, and carries on
  once it is connected.** The founder said: "if user asks to use any connector and if it is not
  connected, we should show him inline the connect option for any connector so that he can connect
  it and we should be able to continue after the connection is succesful".
  - **What ChatGPT does, seen the same day.** With Gmail disconnected, asking it to search Gmail
    showed a line "ChatGPT needs to use a plugin" and a row for Gmail with "Not now" and "Connect",
    and its answer said it would continue once Gmail was connected. What happens after connecting
    was not seen: it needs the account owner's own sign-in.
  - **Any connector, not a fixed few.** The offer no longer depends on five hard-coded apps and a
    handful of phrases. A request that asks to use an app in the catalog gets a row for that app:
    one that connects it ("connect Notion"), owns it ("my Notion", "in our Jira") or names its data
    ("Jira tickets"), or asks about the person's own mail, calendar or files. Only the text the
    person typed counts, never an attachment or a document expanded into the message, and talk
    about building software ("deploy to Cloudflare", "linear regression") offers nothing.
  - **The row tells the truth about the app.** Connect when it can be connected; an upgrade path
    when the plan has no connectors; "Coming soon", with no button, when the connector is not
    released. An app that is already connected, or that the workspace or a kill switch rules out,
    gets no row. The server offers nothing unless the conversation is saved, not temporary and
    managed cloud, so a Local or own-key chat gets no offer. Free accounts may connect since
    D-2026-12-07-04; which plans may is the connectors row of `billing-catalog.ts` alone.
  - **It carries on by itself.** After the person presses Connect on that row and the connection
    succeeds, the chat runs that reply again with the app available, once, without the person
    re-sending it. This reverses D-2026-09-28-24 (`2026-09-27-founder-decisions.md`), which matched
    the leaders' practice of that month and left the re-send to the person.
  - **It never repeats a change.** The reply carries on by itself only while it is still the last
    one in its chat and did nothing but read before it stopped, as the tool metadata classifies each
    call: no write, deletion, code or command run, or outward send, and no tool use the reply
    recorded without its calls. Otherwise connecting leaves the reply for the person's own Retry,
    because a "this chat" or "always" grant could otherwise repeat a send nobody asked for again.
  - **Only the person's own press continues a turn.** The press is bound to the signed-in account,
    that reply and that connector, and lasts ten minutes. The server confirms that this account's
    own sign-in, started from that press, completed, and answers yes only once per press. A link, a
    connection made from Settings, another tab, a sign-out or another account never re-sends
    anything.
  - **Not now** hides the card for that reply on this device for thirty days, and a sign-out
    clears it.
  - Implemented on web, which the public Desktop shows; the Desktop checks again each time its
    window regains focus. Mobile, the model-requested offer and the Desktop check that has not been
    seen running are registered in `audit/registers/known-flaws.md`.
