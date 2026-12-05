# Founder decisions of 2026-12-03

Status: Current
Owner: Founder
Last updated: 2026-12-05

The founder's direction of 2026-12-03 on what the Upgrade surface sells. Plan numbers are owned
by `packages/contracts/types/src/billing-catalog.ts` and
`packages/contracts/types/src/managed-usage-limits.ts`, not by this record.

## Plans and upgrade

- **D-2026-12-03-01 Upgrade shows the paid plans above the user's plan, in words.** After seeing
  the Upgrade dialog show a Free card beside Basic, with lines such as a daily upload count and
  "Simultaneous chats: 1", the founder directed that Upgrade show the $20 and $100 plan cards and
  describe them in the words ChatGPT, Claude, Gemini and Grok use, not in counts.
  - A Free or Basic user sees Premium and Max. The current plan never appears as an offer.
  - Each card's benefits are words that stay true to the billing catalog (for example "higher
    usage limits" or "access to more models"), never counts or sizes.
  - Counts belong only in the pricing comparison table and in limit notices.
  - Plan and upgrade copy starts from the leaders' current screens, not from catalog field names.
  - Applies on every surface that offers Upgrade; mobile also follows open question 14
    (`audit/decisions/open-questions.md`).
  - Implemented on web in the 2026-12-05 visual QA wave (the dialog). The `/upgrade` page still
    lists counts: `WEB-UPGRADE-PAGE-COUNTS-01` in `audit/registers/known-flaws.md`.
