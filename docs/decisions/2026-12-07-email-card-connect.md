# Email draft card offers Connect

Status: Current
Owner: Founder
Last updated: 2026-12-07

The founder's direction of 2026-12-07 on the buttons of the email draft card in chat. The card is
owned by `packages/ui/unified-chat/src/components/markdown/EmailBlock.tsx`, the state it shows by
`apps/web/lib/connectors/mail-send.ts`, and which connectors are released by
`packages/contracts/types/src/connector-release.ts`, not by this record.

- **D-2026-12-07-02 The email draft card says Connect, with Open in mail app beside it.** Seeing
  the card in the running app with one white button, "Open in mail app", the founder said:
  "actually i want it to say connect instead of saying open in mail app over there(white button
  with black text) and beside it should show open in mail. like it is done in chatgpt once check
  how chatgpt does and then un connect the connector in chatgpt and check again".
  - **What ChatGPT does, seen the same day.** With Gmail connected the card shows a copy icon, an
    open-in-email icon and a "Send" button. With Gmail disconnected the button reads "Connect
    email" and the icons stay; pressing it starts the connection.
  - **The card.** In a managed cloud chat with no mail account connected, the white button reads
    "Connect" and an icon-only "Open in mail app" link sits beside it. With an account connected
    the button is "Send", as before.
  - **While no mail connector is released,** pressing Connect says, in the card's own notice line,
    that connecting that connector is coming soon. It starts no sign-in and contacts no provider.
    This follows the product's standing "Coming soon" wording for connectors that are not released.
    When a mail connector is released, the same button starts the real connection, which was
    already built.
  - **Every plan sees it,** Free included, because the founder saw the card on a Free account.
    Whether a Free account may connect a mail connector once one is released is a separate
    decision: connectors are a paid capability today (`2026-11-28-founder-decisions.md`).
  - **A Local or own-key chat is unchanged:** nothing can be sent from it, so it keeps the single
    "Open in mail app" button.
  - Releasing Gmail and Outlook is not part of this decision. It needs the vendor submissions the
    founder asked to be prepared the same day.
  - Implemented on web, which the public Desktop shows. Mobile still shows Copy, Edit and "Open in
    Mail" only: `MOBILE-EMAIL-CARD-CONNECT-01` in `audit/registers/known-flaws.md`.
