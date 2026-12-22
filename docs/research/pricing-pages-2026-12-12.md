# Pricing pages: Claude and ChatGPT (2026-12-12)

Status: Current as of 2026-12-12
Owner: Product parity research

Question: how the two leaders lay out public pricing, so ours matches their structure and clarity.
Everything below was observed signed out on 2026-12-12 at claude.com/pricing and
chatgpt.com/pricing. Nothing was bought, signed in or posted. No cookie banner appeared.

Captures: full page, 1440 and 390 wide, light and dark. The captures of the two leaders' pages are
not kept here; `docs/research/evidence/pricing-pages-2026-12-12/`
keeps only our own pages. Claude: `individual`, `team-enterprise`, `api` tabs. ChatGPT: `individual`,
`business-enterprise` tabs. Both sites follow the system colour scheme. ChatGPT opens the
individual tab at `/pricing/`; after the team tab is chosen the address keeps `?type=team`, so an
individual capture needs a fresh load of the plain path.

## Page order

| Part     | Claude                                             | ChatGPT                                      |
| -------- | -------------------------------------------------- | -------------------------------------------- |
| Head     | Centred "Pricing"                                  | Product name, "Pricing", one line            |
| Audience | Segmented: Individual, Team & Enterprise, API      | Segmented: Individual, Business & Enterprise |
| Cards    | Four individual; Team and Enterprise as two        | Four individual; Business and Enterprise     |
| Notes    | Footnotes on limits, tax and price changes         | Notes at the foot of each card               |
| Social   | None between cards and table                       | Customer logos                               |
| Compare  | Grouped, collapsible, sticky plan row with buttons | Grouped, sticky plan row with buttons        |
| FAQ      | Accordion with topic tabs                          | Accordion                                    |

## Cards

- One order in every card: name, one-line purpose, price, billing note, full-width button, rule,
  "Everything in X, plus", check list. Buttons line up across the row.
- The price is the largest text in the card. The billing period sits beside it (ChatGPT) or under
  it (Claude), with the monthly figure stated beside an annual one.
- Team is one card holding two priced rows (Standard seat, Premium seat) and one shared list.
  Enterprise is a second card with a contact action.

## Comparison table

- Groups. Claude: features, models and usage, security and administration, payment options.
  ChatGPT: essentials, models, features, privacy.
- A cell is a tick, a mark for absent, or a short word (a limit multiplier, "Opt-out").
- Rows with no difference between plans are still listed.
- At 390, Claude keeps every plan column and puts the row label on its own line above the cells.
  ChatGPT shows one plan at a time behind a four-part switch with that plan's button.

## Taken for our page

Audience switch, the card order above, a team card with two seat rows, a grouped table with a
sticky plan row, one plan at a time or label-above-cells on narrow screens, and an accordion FAQ.
Not taken: customer logos (we have none to show), new footnote symbols, and any claim we cannot
derive from the billing catalog or surface status.

Our page after the change is in the same folder as `ours-individual-*` and `ours-business-*`, at
1440, 1024, 390 and 320 wide in light and dark, taken from a local development server with a stubbed
sign-in provider and catalog prices.
