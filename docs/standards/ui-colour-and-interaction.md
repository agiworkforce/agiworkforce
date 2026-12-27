# UI colour tokens and interaction primitives

Status: Current
Owner: Design system maintainers
Last updated: 2026-12-26

Applies to `apps/web/**`, `packages/ui/**` and any surface that loads
`packages/ui/design-tokens/src/chat.css`. This page holds the rules. Every value as the web app draws it, and where a
screen leaves these rules, is in
[`docs/architecture/web-frontend/design-system.md`](../architecture/web-frontend/design-system.md).

## One look for every signed-in screen

The founder chose it on 2026-12-26 for Home and Code, on the web and in the desktop app. The values
live in `foundation.css` and `chat.css`; no page asks for them and none has its own set.

- Dark is pure black. A surface is one step up, a row under the pointer the next, the chosen row the
  one after. Light is white with the website's greys.
- Every surface is solid: no blur, no opacity on a surface, no gradient behind words.
- One soft grey hairline. A state never colours a line or a box; its words carry the colour, a failure
  in red and never in the blue of a link. A field with the caret gets the stronger grey line from
  `globals.css`, and asks for no focus colour itself.
- Corners are 6 or 8 on a control and 12 on a box. The main button takes the ink of the words
  (`--primary`), and there is one ink in each theme.
- A passing message is a card like any other, drawn by `SonnerToaster`. `richColors` stays off.
- Blue is for Send, Allow, links, focus and the current choice. The chosen row or card is filled with
  `--chat-surface-selected`; it gets no outline.
- Mona Sans for words, Mona Sans Mono for code, with joined characters off.
- A shadow only under something that floats: a menu, a dialog, a notice.
- A main page is drawn in `PageFrame` with a `PageHeader` (`@agiworkforce/ui`): one width, one top
  space, one title. A way back stands above the title with `PAGE_BACK_CLASS` and does not move it.
  Elsewhere a page's name is `PageTitle`, a pane's `PaneTitle`, both in
  `apps/web/shared/components/PaneTitle.tsx`. A page without the chat list starts with
  `BackToChatRow`, so the desktop window always has a way back.
- One search field, `SearchInput`, and one look for a row of tabs, `Tabs`, `SegmentedControl` or
  `tabClass`: words, and a grey fill under the chosen one. An empty place is `EmptyState`: one title,
  one sentence, one button, no box.
- A window is `DialogContent` as it comes, with no surface or corner of its own.
- Something to look at is ink: `--warning-text` is the colour of the words. Only a failure is red.
- A label after a comma goes through `inPhrase`, a date through `shortDate` or `shortDateTime`
  (`apps/web/shared/utils/format.ts`), a code of the audit record through `auditWords`.
- The list on Code is built from the parts of the list on Home: `SidebarTopRow`, `SidebarRow` and
  `SidebarUsage`.
- A list of choices is a native `select`; `globals.css` gives every one the same arrow
  (`--select-arrow`), and settings rows use `SETTINGS_SELECT_CLASS` for one width.
- An underlined `a` or `button` is a link and gets the blue from `globals.css`.
- No dots or arrows between words, no small capitals above a heading, no breadcrumbs, no pills.
- A permission question is short, shows the change itself and has two answers in sight, Deny and Allow
  (`ApprovalAnswers` in `@agiworkforce/ui`); the other answers sit behind one button. It never rates
  the request.

`theme-contrast.test.ts` holds the values and their ratios; `signed-in-look.test.ts` beside it reads
the components for the rest. The website, its pictures of the product and the sign-in pages have
their own standard, `public-site-design.md`.

## A colour token names a role, not a hue

Every accent and status colour has up to three roles, and one value cannot
serve them all. On 2026-08-30 a single token filled all three in six separate
families; each theme failed whichever role it was not tuned for, and the
measurements were not close: 2.10:1 for destructive text in dark, 1.04:1 for
a "deletion is not recoverable" warning painted with the colour meant to sit
_on_ red.

| role    | token shape      | question it answers                             |
| ------- | ---------------- | ----------------------------------------------- |
| fill    | `--x`            | what colour is the solid background             |
| text    | `--x-text`       | what colour is this word on the page background |
| on-fill | `--x-on-primary` | what colour is the label drawn on that fill     |

Before using a token, ask which background it renders against. **A token's name
is not evidence of that background**: the blue that fills a button reads 4.06:1
as a word on black, so the word has its own token, `--chat-accent-primary-text`.
Check the element's actual background, including inline-style ternaries that a
class-string search will not find.

Do not dilute a text token with an opacity modifier. `--muted-foreground` and
`--chat-accent-primary-text` are already the de-emphasised value; `/70` on
either drops it under 4.5:1. If something needs less weight, change size or
font-weight.

`apps/web/shared/components/__tests__/theme-contrast.test.ts` computes these
ratios from the stylesheet. Add a case there when you add a token.

## Colours that do not follow the theme

A few surfaces are light or white in both themes on purpose, and the `raw-bw`
rule cannot tell that from a forgotten dark mode. They have tokens, declared
once in `foundation.css` next to `--scrim` and never re-tuned for dark. Use
them as `bg-[var(--plate-fill)]` and `text-[color:var(--plate-on-fill)]`; never
write `bg-white`, `text-black` or a grey from the palette for these.

| token                     | use it for                                                                                      |
| ------------------------- | ----------------------------------------------------------------------------------------------- |
| `--scrim`                 | the dimming layer behind a modal, lightbox or viewer (`bg-[var(--scrim)]`)                      |
| `--scrim-on-fill`         | a label or control drawn on the scrim, or on media shown under it                               |
| `--plate-fill`            | a plate that stays light: a site logo or favicon, a canvas for content the theme did not author |
| `--plate-on-fill`         | text on that plate, such as the ink of a spreadsheet drawn the way its file was saved           |
| `--plate-on-fill-inverse` | text on a cell or area the file itself filled dark, where the ink must flip                     |
| `--plate-rule`            | the grid or divider lines on the plate                                                          |

Do not use a plate to avoid theming your own UI: if the surface belongs to the
product, it takes the normal role tokens. A plate is for content whose colours
come from somewhere else (a site's mark, a file's styling, an artifact's HTML).
`theme-contrast.test.ts` checks the plate and scrim-label tokens in both themes, so add
a case there when you add one.

## Use the primitives that exist

Hand-rolling these produced real defects, so they are not stylistic
preferences:

- `useConfirmAction`: anything a user cannot undo. See AGENTS.md §9.
- `useMenuKeyboard`: any `role="menu"` panel. `role="menu"` promises arrow
  navigation, Escape, and focus returning to the trigger; a panel that only
  closes on outside-click is claiming a contract it does not honour.
- `Spinner`: loading affordances. A bare `animate-spin` div announces nothing
  to a screen reader and ignores `prefers-reduced-motion`.

These live in `@agiworkforce/ui` (`packages/ui/ui/src/primitives/`), which the
web app imports. Mobile, Chrome and VS Code do not import that package: Mobile
draws text and touch targets through `apps/mobile/components/ui`, enforced by
`pnpm check:mobile-primitives`, and the two extensions draw their own controls.
Which surface gets its tokens and primitives from where, and which token
families exist, is recorded in `docs/product/experience-contract.md` section
4.4; read it before assuming a token or primitive reaches a surface.

## Two things a component test cannot see

**A jsdom pass is not a browser pass for anything involving event order.** The
menu keyboard fix passed its unit test while broken in Chrome: the sidebar's
own arrow-key handler consumed the event first, which jsdom has no equivalent
of. Behaviour that competes with other listeners needs a spec under
`apps/web/e2e/`.

**Live sweeps only measure the states the account's data produces.** Empty,
error and loading states are invisible to them, the sidebar's empty-state CTA
was under the 24px target minimum for as long as the QA account had
conversations. Cover those at component level, where the state is
deterministic.
