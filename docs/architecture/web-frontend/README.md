# Web frontend

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-27

Everything a person sees in `apps/web`, the public website and the signed-in web app, as it is built: what each page holds,
how one gets from one to the next, what it looks like, which parts it is made of, how the code works and what tests it. It is
written for somebody who joined today as a product manager, a designer or a frontend engineer.

These pages describe. They do not decide: the rules of the look are in
[public-site-design.md](../../standards/public-site-design.md) and
[ui-colour-and-interaction.md](../../standards/ui-colour-and-interaction.md), what a feature must do is in `docs/product/` and
`knowledge-base/20-features/`, the reasons are in [docs/decisions](../../decisions/README.md), and the server is described in the
other pages of [docs/architecture](../README.md). AGI Desktop shows the same signed-in screens, so they hold for it too; its own window is in
[desktop.md](../desktop.md).

## Where to start

| You are             | Read in this order                                                                                                                                                                                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A product manager   | [overview.md](overview.md), "What it is" and "Known limits"; [information-architecture.md](information-architecture.md); the page file of your area; its rows in [routes.md](../../generated/web-frontend/routes.md); [quality.md](quality.md), "The short answer" |
| A designer          | The two standards above; [design-system.md](design-system.md); [components.md](components.md); [responsive-and-accessibility.md](responsive-and-accessibility.md); the page file of the screen you change                                                          |
| A frontend engineer | [overview.md](overview.md); [implementation.md](implementation.md), with the steps for a new page; [components.md](components.md); the page file; [quality.md](quality.md), "Run them yourself"                                                                    |

One question at a time: what a page is for is in the generated page lists, how it behaves is in the page files, and why it looks as it does is
in the standards and decisions.

## The files

### Written by hand

| File                                                               | Holds                                                                                                                                          |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| [overview.md](overview.md)                                         | The parts of the application, the folders, layouts and frames, server and browser, packages, the stack                                         |
| [information-architecture.md](information-architecture.md)         | Every menu, the way from the landing page to a first answer, settings addresses, redirects, what changes with a role or plan, ways back        |
| [implementation.md](implementation.md)                             | State, reading data, streaming, errors, boundaries, translations, switches, and how to add a page                                              |
| [design-system.md](design-system.md)                               | Colour, type, spacing, corners, shadows, icons, layers and motion as drawn, for the site and for the app, and where they leave their own rules |
| [components.md](components.md)                                     | The parts to reuse: purpose, kinds, states, access, where used, and the look-alike to avoid                                                    |
| [responsive-and-accessibility.md](responsive-and-accessibility.md) | Layouts by width, breakpoints, keyboard, focus, screen readers, contrast, touch, motion                                                        |
| [quality.md](quality.md)                                           | Tests and guards, what CI runs and does not run, which page has which test, known defects, gaps                                                |
| [coverage.md](coverage.md)                                         | What this set covers, with counts, what could not be verified, contradictions, and faults found in the product                                 |

The pages themselves, one file for each area:

| File                                                   | Pages                                                                                                                     |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| [pages-public.md](pages-public.md)                     | The frame of the site, home, pricing, get started, download, models, compare, use cases, teams, enterprise, company pages |
| [pages-public-product.md](pages-public-product.md)     | Features, the page of each app, own keys, local models, providers, integrations, plugins, skills, gallery                 |
| [pages-public-reading.md](pages-public-reading.md)     | Documentation, API, help, support, blog, releases, status, trust, security, legal pages, error pages                      |
| [pages-chat.md](pages-chat.md)                         | The frame of the chat, the list, the start page, questions and answers, states, keys                                      |
| [pages-chat-message-box.md](pages-chat-message-box.md) | The message box and everything that opens from it                                                                         |
| [pages-chat-side-panel.md](pages-chat-side-panel.md)   | The side panel, overview, side chats, files, Deep Research, Council                                                       |
| [pages-chat-other-views.md](pages-chat-other-views.md) | Search, sharing, temporary chat, voice, visitors, quick ask, Library and the smaller pages                                |
| [pages-account.md](pages-account.md)                   | Sign-in, sign-up, recovery, first steps, device approval, linking, pages that stop or send back                           |
| [pages-account-settings.md](pages-account-settings.md) | Settings with every section, plans, checkout, credits                                                                     |
| [pages-account-work.md](pages-account-work.md)         | Projects, scheduled tasks, agents, tasks, plugins, models, developer console                                              |
| [pages-account-code.md](pages-account-code.md)         | Code in the browser                                                                                                       |
| [pages-account-consoles.md](pages-account-consoles.md) | Workspace console, staff console, support desk                                                                            |

### Generated from the code

`pnpm generate:web-frontend-docs` writes them, `pnpm check:web-frontend-docs` fails when they are out of date. Never edit one by hand.

| File                                                                                                               | Holds                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| [routes.md](../../generated/web-frontend/routes.md)                                                                | Every page by area with sign-in; the entries are in `routes-public.md`, `routes-chat.md` and `routes-account.md` |
| [tokens.md](../../generated/web-frontend/tokens.md), [tokens-code.md](../../generated/web-frontend/tokens-code.md) | Every CSS token with its light and dark value and its use; the values other apps read from TypeScript            |
| [icons.md](../../generated/web-frontend/icons.md)                                                                  | Every icon by name and subject, and who uses it                                                                  |
| [components.md](../../generated/web-frontend/components.md)                                                        | Every exported component by package, with props, where it is used, on which pages, and what it is built from     |

The page lists also take in one short note for each page, written by people, in [`routes/public.json`](routes/public.json),
[`routes/chat.json`](routes/chat.json) and [`routes/account.json`](routes/account.json): name, purpose, actions, needs, what changes on a narrow
window, and how it is known. The generator is `scripts/generate-web-frontend-docs.mjs` with its parts in `scripts/lib/web-frontend-docs/`.

## How a statement is known

Every page and behaviour carries one of three words:

- **Seen**: somebody looked at it in the running app on 2026-12-27, a finished build with one example account on Premium, in
  Chromium. "Seen, simulated" means that the browser was given a made-up reply for one request.
- **Read**: from the code only. Most pages were looked at before the faults this set had found were repaired. What a repair changed was looked at again in builds made after it, on the same day, and
  says Seen where that showed it; otherwise it says Read inside a page that was Seen.
- **Unverified**: neither, with what would settle it.

No model answered, no payment worked and no real sign-in took place in that build, so what depends on them is Read or Unverified. "Seen" says that a screen was
looked at. It is not an evidence record and does not say that every state was tried; records are in
`audit/ledger/verification-records.jsonl`.

## When you change the frontend

Change these in the same pull request, then run `pnpm generate:web-frontend-docs`.

| You change                                                    | Update                                                                                       |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| A page: new, removed, or another purpose, control or need     | Its note in `routes/<area>.json`, which the check asks for, and its section in the page file |
| A menu, an address, a redirect, a settings entry              | [information-architecture.md](information-architecture.md)                                   |
| A token, a size, a font, a movement                           | [design-system.md](design-system.md), and the standard if the rule changed                   |
| A shared component: what it is for, its kinds, states or keys | Its entry in [components.md](components.md). Props are generated                             |
| A breakpoint, a key, a name for a screen reader               | [responsive-and-accessibility.md](responsive-and-accessibility.md)                           |
| A store, the way data is read, an error, a switch             | [implementation.md](implementation.md)                                                       |
| A test, a guard or what CI runs                               | [quality.md](quality.md)                                                                     |
| A fault listed under "Known limits" is repaired               | Delete the line there and in [coverage.md](coverage.md)                                      |

The check proves that every page has a complete note and that props, tokens, icons and page facts match the code. It cannot prove that a sentence is true:
read the section you touched again. The steps for testers in `docs/qa/` and the help articles have their own rules
([documentation.md](../../standards/documentation.md#when-something-changes)).

## Related documents

- [docs/qa/INDEX.md](../../qa/INDEX.md): every screen and control as steps to try.
- [knowledge-base/30-surfaces/web.md](../../../knowledge-base/30-surfaces/web.md): what the web app does today, feature by feature.
- [experience-contract.md](../../product/experience-contract.md): what all six apps share.
- [seo.md](../../marketing/seo.md): titles, addresses and search.
