# Design system of the web frontend

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-27

This page describes the look of `apps/web` as the code draws it on 2026-12-27: which values exist, where they
live, why there are two sets of them, and where the product does not follow its own system. It makes no rule.
The rules are owned by [`ui-colour-and-interaction.md`](../../standards/ui-colour-and-interaction.md) for the
signed-in app and by [`public-site-design.md`](../../standards/public-site-design.md) for the public site. Every
token with its value and its use is listed in [`tokens.md`](../../generated/web-frontend/tokens.md), which is
generated. Components are in [components.md](components.md), widths and the keyboard in
[responsive-and-accessibility.md](responsive-and-accessibility.md).

How each part is known is said with one word. **Seen**: measured with `getComputedStyle` or
`getBoundingClientRect` in the running app, in light and dark. **Read**: from the code only. **Unverified**:
neither, with what would settle it.

## Two systems and one leftover

The frontend holds two complete sets of values. They share an idea (white or black ground, one blue, one soft line,
one typeface) and almost no number.

| Set         | Prefix                                                                             | Files                                                                                | Draws                                                                                                         |
| ----------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| Foundation  | `--n-*`, `--surface-*`, `--text-*`, `--corner-*`, `--space-*`, `--type-*`, `--z-*` | `packages/ui/design-tokens/src/foundation.css`                                       | The base of the signed-in app. The site takes only `--z-*` and a few corners from it                          |
| Chat        | `--chat-*`                                                                         | `packages/ui/design-tokens/src/chat.css`                                             | The list, the chat, the message box, the side panel, code and diagrams                                        |
| Web app     | `--card`, `--primary`, `--muted` and so on, plus the accent choice                 | `apps/web/app/globals.css`                                                           | What the shared components read through Tailwind classes such as `bg-card`                                    |
| Class names | `--color-*`, `--radius-*`, `--text-*`, `--shadow-e*`                               | the `@theme` block of `globals.css` and `packages/ui/design-tokens/src/tailwind.css` | Nothing by itself: it gives the values above a Tailwind class name                                            |
| Public site | `--c-*`, `--s-*`, `--art-*`                                                        | `apps/web/features/site/styles/tokens.css`                                           | Every public page, the sign-in pages and the error pages, inside `[data-site]`                                |
| Leftover    | `--agi-*`                                                                          | the `[data-design='agi']` blocks of `globals.css`                                    | Some product screens; see [Where the product leaves its own system](#where-the-product-leaves-its-own-system) |

```mermaid
flowchart LR
  P["Raw greys and hues (--n-*, --neutral-*, --hue-*)"] --> R["Roles (--surface-*, --text-*, --danger-text)"]
  P --> C["Chat roles (--chat-*)"]
  R --> W["Web app roles (--card, --primary, --muted)"]
  R --> T["Tailwind class names (bg-card, rounded-md, text-h3)"]
  W --> T
  C --> X["Components of the signed-in app"]
  T --> X
  S["Seven site colours (--c-*)"] --> SR["Site roles (--s-*)"]
  SR --> Y["Public pages, inside data-site"]
```

A component of the app reads the third layer, a role or a class, never a raw grey. That is the reason for the three
layers: a grey can move once and every surface follows. Mobile, the browser extension and VS Code cannot load a
stylesheet, so `packages/ui/design-tokens/src/index.ts` repeats the values for them;
`apps/web/shared/components/__tests__/theme-contrast.test.ts` fails when the two differ.

`apps/web/app/layout.tsx` loads both systems on every page. The site's rules start with `[data-site]`, and the rules of
`globals.css` that would reach into it exclude `[data-site] *`. Not every one does: see the last section.

The theme is a class and an attribute on `<html>`: `class="dark"` and `data-theme="dark"`, written before the first
paint by `THEME_INIT_SCRIPT` in `apps/web/shared/components/seo/theme-init-script.ts`. The app reads the class, the site
reads the attribute. Seen.

## The site and the app side by side

| Subject             | Public site                                                            | Signed-in app                                                                         |
| ------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Greys               | Cool: a trace of blue in each (`#111827`, `#374151`, `#E5E7EB`)        | No hue at all (`#171717`, `#3F3F3F`, `#E4E4E4`)                                       |
| Dark ground         | Black, `#000000`                                                       | Black, `#000000`                                                                      |
| Main button         | Blue, `--s-blue`; near-black for a second one                          | The ink of the words, `--primary`; blue only for Send and Allow                       |
| Line height of text | 1.6                                                                    | 1.5 on the page, 1.6 in an answer                                                     |
| Text size           | 16 px                                                                  | 14 px, 15 px in an answer and in the message box                                      |
| Largest heading     | 104 px (`--s-t-to-104`)                                                | 28 px (`--type-display-size`)                                                         |
| Page width          | 1184 px (`--s-wide`)                                                   | 1024 px with its padding (`PAGE_FRAME_CLASS`); the chat column is 768                 |
| Corner of a control | 10 px (`--s-r-control`)                                                | 8 px (`--corner-field`)                                                               |
| Corner of a box     | 18 px (`--s-r-box`)                                                    | 12 px (`--corner-surface`), with exceptions listed below                              |
| A box stands out by | A hairline ring and a wide soft shadow (`--s-lift-card`)               | One hairline, no shadow                                                               |
| Quick change        | 140 ms (`--s-quick`)                                                   | 160 ms (`--duration-quick`), or 150 ms where a class names no duration                |
| Focus ring          | 2 px, 3 px away, blue in light and a lighter blue in dark (`--s-mark`) | 2 px, 2 px away (`--focus-ring`)                                                      |
| Mona Sans file      | From Google Fonts, latin only (`--font-mona`)                          | The upstream file in `packages/ui/design-tokens/assets/mona-sans` (`--font-mona-app`) |

Seen. The two standards describe each side and give no reason for two scales of grey or of corners. `ui-colour-and-interaction.md` says that light is
"white with the website's greys"; the values are not the website's, and `theme-contrast.test.ts` requires the app's greys to have no hue.

## Colour in the signed-in app

### Ground, surfaces and lines

Dark is black with steps of light. Light is white with steps of grey.

| Role                                     | Token                                                               | Light               | Dark      |
| ---------------------------------------- | ------------------------------------------------------------------- | ------------------- | --------- |
| The page and the chat                    | `--background`, `--chat-bg`                                         | `#FFFFFF`           | `#000000` |
| The list at the left                     | `--chat-sidebar-bg`                                                 | `#F7F7F7`           | `#0B0B0B` |
| A card, menu, notice, the message box    | `--card`, `--popover`, `--chat-surface-elevated`, `--chat-input-bg` | `#FFFFFF`           | `#111111` |
| A row under the pointer, a quiet button  | `--accent`, `--muted`, `--chat-surface-hover`                       | `#F1F1F1`           | `#1C1C1C` |
| The chosen row or tab                    | `--chat-surface-selected`                                           | `#E8E8E8`           | `#262626` |
| Your own message                         | `--chat-user-bubble-bg`                                             | `#F1F1F1`           | `#1C1C1C` |
| The ground of code                       | `--chat-code-bg`                                                    | `#F3F3F3`           | `#161616` |
| The one hairline                         | `--border`, `--chat-border`                                         | `#E4E4E4`           | `#222222` |
| The edge of a field, an outlined button  | `--input`                                                           | `#CFCFCF`           | `#3A3A3A` |
| A stronger line, the edge while dragging | `--chat-border-strong`                                              | `#D0D0D0`           | `#3A3A3A` |
| The edge of a field that has the caret   | `--rule-strong`                                                     | `#8A8A8A`           | `#666666` |
| Behind a window                          | `--scrim`                                                           | black at 70 percent | the same  |

The steps carry meaning. The pointer lifts a row by one step and the choice by one more, so a chosen row under the pointer
does not change. The hairline is the same round every card, menu and
row because a state never colours a line. Surfaces are solid; nothing in the
app is blurred or see-through except the layer behind a window. Seen.

### Ink

| Role                                    | Token                                              | Light     | Dark      |
| --------------------------------------- | -------------------------------------------------- | --------- | --------- |
| Words, icons that are on, a main button | `--foreground`, `--primary`, `--chat-text-primary` | `#171717` | `#ECECEC` |
| Second words                            | `--chat-text-secondary`                            | `#3F3F3F` | `#D0D0D0` |
| Quiet words, icons at rest, hints       | `--muted-foreground`, `--chat-text-muted`          | `#666666` | `#9B9B9B` |
| Switched off words                      | `--text-disabled`                                  | `#9B9B9B` | `#666666` |

There is no lighter ink than the quiet one. A word that needs less weight gets smaller, not paler, because the quiet ink is
already the last one that stays readable on every surface. Seen.

### The one blue

The blue is `#2563EB`. As a word on black it reaches only 4.06 to 1, so words and rings on black use `#96B4F5`. A fill, a
word and a label on the fill are therefore three tokens each (`--chat-accent-primary`, `--chat-accent-primary-text`,
`--chat-accent-on-primary`).

Blue appears on these things and, by intent, on no other:

- the Send button (`SendButton`) and Allow in a permission question (`ApprovalAnswers`);
- links: any underlined `a` or `button` gets it from one rule in `globals.css`;
- the keyboard ring, `--focus-ring`;
- small marks of a current choice.

A primary `Button` is not blue. It is filled with the ink. The comment above `--action-primary` in `foundation.css` still says
that the main button is the blue one; in the app nothing but a developer page reads that token. Read.

The person can change the accent in Settings, Appearance: `AppearancePreferences` writes `data-accent` on `<html>`, and
`globals.css` swaps the three `--chat-accent-*` tokens for green, blue, violet or rose. Links, Send and Allow follow. The
focus ring does not: it stays blue. Read.

### States

| State                   | Words                                      | Fill                                       | How it looks                                         |
| ----------------------- | ------------------------------------------ | ------------------------------------------ | ---------------------------------------------------- |
| A failure               | `--danger-text` `#C2252B`, dark `#F0888F`  | `--danger-fill` `#C9252B`                  | Red words or a red icon on an ordinary grey card     |
| Something to look at    | `--warning-text`, the ink itself           | `--warning-fill`, the ink itself           | No colour. The words say it                          |
| Done                    | `--success-text` `#1E744B`, dark `#5EC292` | `--success-fill` `#1B6B45`                 | A green tick or word                                 |
| Neutral information     | `--info-text` `#1A6AA4`, dark `#63B3E0`    | `--info-fill` `#1A689E`                    | Rare: the Cloud label of `TrustBadge` and small dots |
| Added and removed lines | `--diff-added-text`, `--diff-removed-text` | `--diff-added-fill`, `--diff-removed-fill` | A tinted line with darker words                      |

A state never colours a border and never tints a box. `signed-in-look.test.ts` reads the sources for it.

### Colours that do not follow the theme

A site logo, a spreadsheet as it was saved and a picture under a dark layer keep their own ground. They use `--plate-*`,
`--logo-surface` and `--scrim-on-fill`. When to use one is in the
[colour standard](../../standards/ui-colour-and-interaction.md#colours-that-do-not-follow-the-theme).

### Code, diagrams and the terminal

Code has six colours for its parts, `--chat-code-syntax-*`, each with a light and a dark value. A person can choose another
colour scheme for code in Settings (`setCodeTheme` in `AppearancePreferences`). Mermaid diagrams get their colours from the
`--mermaid-*` names in `chat.css`, which are mixes of the chat tokens, so a diagram changes with the theme. The sixteen
terminal colours are declared as `--terminal-ansi-*` in `foundation.css`, and the web reads them from nowhere. Read.

### More contrast

`globals.css` answers the system setting (`prefers-contrast: more`) and the switch in Settings, Appearance
(`data-contrast="more"` on `<html>`) with the same values: darker quiet words, stronger lines and a 3 px ring. The two
blocks are written twice because CSS cannot join a media query with a selector. Read.

## Colour on the public site

Seven colours, everything else is a mix of two of them (`color-mix`): white `#FFFFFF`, off-white `#F8FAFC`, light grey
`#E5E7EB`, medium grey `#9CA3AF`, dark grey `#374151`, near-black `#111827` and the blue `#2563EB`. The black theme adds five
neutral steps, `--c-black` to `--c-black-line-strong`. `tokens.css` is the only file of the site that holds a colour value.

| Role                           | Token                         | Light                        | Dark                      |
| ------------------------------ | ----------------------------- | ---------------------------- | ------------------------- |
| Page, and its tint at the top  | `--s-paper`, `--s-mist`       | white, off-white             | black, `#070707`          |
| A box                          | `--s-card`                    | white                        | `#0F0F0F`                 |
| A chip, the ground of a switch | `--s-chip`                    | light grey, thinned          | `#212121`                 |
| Headings                       | `--s-ink`                     | near-black                   | off-white                 |
| Text                           | `--s-text`                    | dark grey                    | a light mix               |
| The softer half of a heading   | `--s-tone`                    | between medium and dark grey | medium grey               |
| A line, a stronger line        | `--s-line`, `--s-line-strong` | light grey                   | `#242424`, `#3A3A3A`      |
| Main button                    | `--s-blue`                    | the blue                     | the blue                  |
| Second button                  | `--s-solid`                   | near-black                   | off-white                 |
| Links                          | `--s-link`                    | the blue                     | the blue mixed with white |

`.s-coal` is a band that stays black in both themes: the contact section, the great name and the footer. It gives the same
names new values, so a part placed inside needs nothing of its own. `--art-*` are the colours of drawn pictures (a boat, a
stay, a film still) and belong to those pictures. `--s-light-*` are the three lights of a Mac window. Seen.

## Type

### Faces

| Face           | Role                                                                                            | Token                                                                            |
| -------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Mona Sans      | All words, in the app and on the site                                                           | `--chat-font-sans` (app), `--s-display` and `--s-body` (site)                    |
| Mona Sans Mono | Code, commands, addresses                                                                       | `--chat-font-mono`, `--s-code`                                                   |
| Newsreader     | The answer text, if the person chose Serif in Settings                                          | `html[data-chat-font='serif']` in `globals.css`                                  |
| OpenDyslexic   | The answer text, if the person chose Dyslexic friendly                                          | `html[data-chat-font='dyslexic']`, files in `apps/web/public/fonts/opendyslexic` |
| Geist          | The answer text, if the person chose Sans; and drawn pieces of the product on some public pages | `html[data-chat-font='sans']`, `--font-geist-sans`                               |
| JetBrains Mono | One style of a slide deck                                                                       | `apps/web/features/chat/components/artifacts/presentation/Deck.module.css`       |

`apps/web/app/layout.tsx` loads all of them except OpenDyslexic, which has its own `@font-face` rules in
`apps/web/app/globals.css`. In the app, joined characters are off (`font-feature-settings` on `body`), so
that `->` and `!=` look as they were typed. Emoji faces close every stack. Seen for the faces of the app and the site.

### Sizes in the app

The roles are in `foundation.css` as size, height, weight and tracking together, and Tailwind turns some of them into one class.

| Where                                               | Size and line             | Weight     | From                                                  |
| --------------------------------------------------- | ------------------------- | ---------- | ----------------------------------------------------- |
| Title of a main page, greeting of the start page    | 28 / 34                   | 500        | `PAGE_TITLE_CLASS`, `BrandedGreeting` (24 on a phone) |
| Title of a settings pane                            | 24 / 30                   | 500        | `PANE_TITLE_CLASS`                                    |
| Title of a window                                   | 18                        | 600        | `DialogTitle`                                         |
| A heading in an answer: first, second, third        | 24 / 32, 20 / 28, 17 / 24 | 600        | `--chat-type-heading-*`                               |
| An answer, your message, the message box            | 15 / 24                   | 400        | `.chat-reading` and `ComposerInput`                   |
| Everything else: list, buttons, tables, settings    | 14 / 20                   | 400 or 500 | `text-sm`, `body`                                     |
| The row under the message box, tabs and small print | 13 / 20                   | 400        | `BOX_ROW_ITEM_CLASS`, `text-[13px]`                   |
| Code in an answer                                   | 13, line 1.5 to 1.6       | 400        | `.code-block-body`, `.message-text code`              |
| Section names of the list, badges, hints            | 12 / 16                   | 400        | `text-xs`                                             |

Nothing is smaller than 12 px. Weight 550 belongs to no role; it is written by hand for titles in the header, the side panel and
notices. A page title is drawn at 500 although its role (`--type-display-weight`) says 600. A person can make answers smaller
(13.5 px) or larger (17 px) in Settings, Appearance; tables in an answer stay at 14 px. On a touch screen every field is at
least 16 px, so that Safari does not zoom. Seen.

### Sizes on the site

| Class or token                  | Size                                   | Weight and tracking | For                                           |
| ------------------------------- | -------------------------------------- | ------------------- | --------------------------------------------- |
| `--s-t-to-100`, `-104`          | grows with the window to 100 or 104 px | 620, tight          | The first words of a page's own first heading |
| `.s-hero`                       | 38 to 66 px                            | 600, -0.05em        | A first heading in one size                   |
| `.s-h1`                         | 30 to 46 px                            | 600, -0.042em       | A chapter                                     |
| `.s-h2`                         | 24 to 34 px                            | 600, -0.034em       | A part of a chapter                           |
| `.s-h3`                         | 17 to 19 px                            | 600, -0.014em       | A box or a fold                               |
| `.s-lead`                       | 17 to 19 px, line 1.5                  | 400                 | The sentence under a heading                  |
| `--s-t-body`, `--s-t-small`     | 16 px, 15 px                           | 400                 | Text, buttons                                 |
| `--s-t-note`, `-tiny`, `-micro` | 14, 13, 12 px                          | 520                 | Small buttons, chips, captions                |

Headings balance their lines (`text-wrap: balance`) and paragraphs avoid a single last word (`pretty`). `tokens.css` also
holds about thirty more sizes named after their largest value, such as `--s-t-to-42`; each was made for one composition and
most differ only in how fast they grow. Seen for the classes, Read for the rest.

## Spacing and rows

`--space-1` to `--space-10` run from 4 to 128 px. In practice the app is spaced with Tailwind's steps of 4 px, and only a
few rules read `--space-*`. What gives the app its rhythm is a small set of row heights. Seen:

| Row                                                   | Height at a mouse                      | On a touch screen               | From                                                                   |
| ----------------------------------------------------- | -------------------------------------- | ------------------------------- | ---------------------------------------------------------------------- |
| The first row: list, header, side panel               | 44                                     | 44                              | `h-11`; a desktop window may ask for more (`--agi-window-title-strip`) |
| A row of the list, of the panel, of a tab bar         | 32                                     | 44                              | `COLUMN_ROW`, `PANEL_ROW_CLASS`, `tabClass`                            |
| The space between two rows of the list                | 2                                      | 2                               | `gap-0.5`                                                              |
| The name of a section, and the space above it         | 24 and 20                              | 44 and 20                       | `ListSection`                                                          |
| A button in the message box                           | 32                                     | 32, with a larger area to press | `MESSAGE_BOX_BUTTON_CLASS`                                             |
| A word under the message box                          | 28                                     | 44                              | `BOX_ROW_ITEM_CLASS`                                                   |
| The foot of the list                                  | 48                                     | 56                              | `Sidebar`                                                              |
| A standard button; the small one; the extra small one | 40; 36; 28                             | 40 at least                     | `buttonVariants`                                                       |
| A row of settings                                     | 16 above and below, a hairline between |                                 | `SETTINGS_ROWS_CLASS`                                                  |

In the list, the icon starts 18 px from the edge and the words 44 px, on every row. A project's chats start at the 44 px line
too, so the words form one column.

On the site a chapter has `--s-chapter` above and below (72 to 128 px, growing with the window) and a pause inside it is
`--s-beat` (32 to 52 px). Buttons are 44 px high, small ones 36, fields 48.

## Widths

| Thing                                   | Width                                                                         | From                                                 |
| --------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------- |
| The list                                | 272, dragged between 208 and 400 (from 256 in a desktop window)               | `packages/ui/ui/src/sidebar/width.ts`                |
| The list as a sheet                     | 280, never more than 85 percent of the window                                 | `MOBILE_NAV_DRAWER_WIDTH`                            |
| The message box                         | 768                                                                           | `.chat-reading`, `.chat-box-column` in `globals.css` |
| Tables, code and pictures in an answer  | 736                                                                           | `--chat-column-width`                                |
| Text of an answer                       | 680                                                                           | `--chat-text-width`                                  |
| The side panel                          | Half of the free width; between 360 px and 78 percent, and the chat keeps 320 | `side-panel-store.ts`, `side-panel-place.ts`         |
| The overview beside the chat            | 320                                                                           | `OVERVIEW_WIDTH`                                     |
| A main page (projects, library, agents) | 1024 with 24 px of padding                                                    | `PAGE_FRAME_CLASS`                                   |
| A window; a question before an action   | 672; 576                                                                      | `DialogContent`, `AlertDialogContent`                |
| The settings window                     | 1024 by at most 800                                                           | `SettingsModal`                                      |
| A public page; its widest part          | 1184; 1344                                                                    | `--s-wide`, `--s-full`                               |
| The edge of a public page               | 20 to 56                                                                      | `--s-gutter`                                         |
| A column of reading on the site         | 608                                                                           | `--s-measure`                                        |

The message box is 16 px wider than the text on both sides, so that the words inside it line up with the words of the answer
above. Seen.

## Lines and focus

- One hairline, 1 px, in the colour of `--border`. `globals.css` gives it to every element, so `border` alone is enough.
- A field with the caret gets the edge `--rule-strong` and nothing blue. One rule at the end of the field section of
  `globals.css` does this for every `input`, `textarea` and `select` outside the site, whatever the field asks for.
- The message box has the hairline and 14 px corners. Reached with Tab it gets a 2 px outline in the ink
  (`.chat-composer-focus` in `chat.css`); clicked or focused by the page it gets none.
- Buttons, links and rows get the ring. In the app it comes in two drawings, both 2 px in `--focus-ring`: the outline of
  `*:focus-visible`, and the box shadow of the classes `focus-visible:ring-2`. Seen.

## Corners

`foundation.css` owns one ladder and Tailwind's names point into it. The names do not have their usual Tailwind sizes.

| Rung               | Size | Tailwind class                   | Used for                                                                 |
| ------------------ | ---- | -------------------------------- | ------------------------------------------------------------------------ |
| `--corner-detail`  | 2    | `rounded-xs`                     | Checkbox, favicon                                                        |
| `--corner-compact` | 4    | `rounded-compact`                | Badges, tiny buttons                                                     |
| `--corner-control` | 6    | `rounded-sm`, `rounded-control`  | Rows of the list's menus, halves of Home and Code                        |
| `--corner-field`   | 8    | `rounded-md`                     | Buttons, fields, rows, tabs, tooltips                                    |
| `--corner-menu`    | 10   | `rounded-menu`                   | The cookie notice's buttons                                              |
| `--corner-surface` | 12   | `rounded-lg`, `rounded-surface`  | Menus, cards, passing messages                                           |
| `--corner-bubble`  | 14   | `rounded-[var(--corner-bubble)]` | The message box, your message, notices, permission questions             |
| `--corner-panel`   | 16   | `rounded-xl`                     | The settings window, code blocks, the menu behind plus, many older cards |
| `--corner-overlay` | 24   | `rounded-2xl`                    | Every window (`DialogContent`), the cookie notice                        |
| `--corner-hero`    | 32   | `rounded-3xl`                    | Nothing                                                                  |
| `--corner-pill`    | full | `rounded-full`, `rounded-pill`   | Dots, avatars, switches                                                  |

The site has four corners of its own: 6 (`--s-r-small`), 10 for controls, 14 for a window and 18 for a box. Seen.

## Shadows

The app has four steps, `--elevation-1` to `--elevation-4`, black in both themes and stronger in dark. Only what floats has
one: menus and tooltips `shadow-e2`, menus that open further and sheets `shadow-e3`, windows `shadow-e4`. Cards and notices
have none. Step 1 has no reader.

On the site every raised thing has a named lift: `--s-lift-card` for a box, `--s-lift-card-near` for the same box under the
pointer, `--s-lift-window` for a product window, `--s-lift-key` for a chosen segment and logo tiles, `--s-press-edge` for the
lit top edge of a button. In dark most become an inner ring, because a shadow does not show on black. Seen.

## Icons

- The app draws from two sources: `@agiworkforce/icons`, our own set, and `lucide-react`. Every icon of both, by subject and with who
  uses it, is listed in [`icons.md`](../../generated/web-frontend/icons.md). `pnpm check:ui-icons` refuses a third
  one, and an emoji in the place of an icon, in the folders it reads.
- Our set is drawn on a 24 px grid with a 1.5 line, round ends and no fill (`ICON_GRID` in `packages/ui/icons/src/grid.ts`).
  A rule in `chat.css` gives Lucide icons of the app the same 1.5 line, so the two sets match. The site keeps Lucide's own
  line and sets 1.5 or 1.75 by hand.
- Sizes: 16 px beside words and in buttons, 14 px in small buttons, 12 px in badges, 24 px in an empty place.
- An icon has no colour of its own. It takes the quiet ink at rest and the ink when it is on.
- Company logos are not icons: `ProviderMark` in `packages/ui/ui/src/ProviderMark.tsx` for model makers, `ConnectorLogo` for
  connected apps, `CompanyMark` and `AppMark` on the site. The last three keep the brand's colour, except that a
  black logo takes the ink; `ProviderMark` is always drawn in the ink.
- Our own mark is `AgiMark`. With `spinning` its ribbon carries a moving light (`agi-mark-shine`, 4.2 seconds a turn).

## Layers

`foundation.css` owns one ladder, and no file writes a number of its own. From the bottom: content (`--z-content`),
controls (10), what sticks in a scrolling part (20), banners (25), panels and their backdrop (30 to 45), dropdowns (50),
navigation (60), overlays (200), windows (300), menus and popovers (350), tooltips (380), passing messages (400), the full
screen viewer (9999) and the skip link (10000). A menu stands above a window because it is often opened from inside one, and a
passing message above both. Read.

## Motion

| Token or value                             | Time                   | Curve                          | For                                                                              |
| ------------------------------------------ | ---------------------- | ------------------------------ | -------------------------------------------------------------------------------- |
| `--duration-instant`                       | 90 ms                  | the browser's                  | A change of state in small things                                                |
| no token: Tailwind's own                   | 150 ms                 | `cubic-bezier(0.4, 0, 0.2, 1)` | The colour change of nearly every button and row under the pointer               |
| `--duration-quick`                         | 160 ms                 | `--curve-standard`             | Menus, windows, small parts that appear                                          |
| `--duration-moved`                         | 260 ms                 | `--curve-standard`             | Something that travels: a sheet, a new message, a bar                            |
| `--duration-reveal`                        | 700 ms                 | `--curve-reveal`               | A thing that shows itself once                                                   |
| `chat-activity-shimmer`                    | 2.2 s, again and again | even                           | The line that says what the assistant is doing now                               |
| Site: `--s-quick`, `--s-move`, `--s-enter` | 140, 280, 720 ms       | `--s-out`                      | Colour, a small movement, the first screen arriving                              |
| Site: page change                          | 160 ms out, 420 ms in  |                                | `s-page-out` and `s-page-in` in `motion.css`; the product window grows in 640 ms |

A pressed `Button` shrinks to 98 percent, a pressed button of the site to 97.5. On the site a light runs through the squares
under the pointer (`Squares`), only with a mouse. The site's standard forbids parts that fade
in because the page was scrolled; whether every page keeps to it was not checked here.

Reduced motion is answered twice, for every element at once: `prefers-reduced-motion` and the switch in Settings
(`data-motion="reduced"`), both in `globals.css`. Animations end at once, transitions are off, page changes happen without
movement. The words of an answer stop fading in as well (`StreamRevealSpan`). Seen on the start page of the site: the first
heading's animation goes from 0.9 seconds to none. `pnpm check:ui-motion` keeps both answers in place.

## The frame of the chat

The parts of the chat stand where [the decision of 2026-12-27](../../decisions/2026-12-27-frame-of-the-chat.md) puts them. As
drawn, at 1440 by 900:

```mermaid
flowchart LR
  subgraph L["List, 272"]
    L1["First row, 44: fold, name, Home and Code"]
    L2["New chat, Search, places, chats"]
    L3["Foot, 48: account, use of the plan"]
  end
  subgraph M["Chat, the rest"]
    M1["Header, 44: title, Share, Overview, Side panel"]
    M2["Answers, 680 wide, in a column of 736"]
    M3["Message box, 768, and one row of words under it, 28"]
  end
  subgraph S["Side panel, half of the rest"]
    S1["Tabs, 44"]
    S2["The open tab"]
  end
  L --> M --> S
```

- The fold button stands at `--agi-window-fold-left`, 10 px from the edge on the web. Folded, the list has no width at all: its
  button and New chat stay as `FoldedListRow` at the same place, over the header, and the title starts behind them.
- The header has a line under it only once the chat has a message.
- The last icon of the header opens the side panel. While the panel is open, the panel's own button stands at that place.
- On the start page the box keeps its place at 42 percent of the height; the greeting stands above it and gives up its room to
  a notice.
- In AGI Desktop the same rows make room for the window's own buttons through `--agi-window-*` in `globals.css`. `data-desktop-host`
  on `<html>` switches that on; a browser never has it.
- Home and Code draw the box from the same classes in
  `apps/web/features/chat/components/Composer/message-box.ts`. Measured on both start pages: 768 by 96, at the same place.

Seen on the web. The desktop rows are Read: they need AGI Desktop on a Mac or on Windows.

## What holds the system

| Check                                                                               | Holds                                                                                                                                                |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `theme-contrast.test.ts`                                                            | Token pairs reach their ratio, no grey has a hue, the ladders are complete, the copy in `index.ts` is equal                                          |
| `signed-in-look.test.ts`                                                            | No blur, no see-through surface, one hairline, no tinted state, no small capitals, one title, one search field, one tab look                         |
| `focus-ring-ownership.test.ts`                                                      | One ring role                                                                                                                                        |
| `destructive-token-roles.test.ts`, `button-icon-gap.test.ts`                        | Red is used in its role; an icon in a button has one gap                                                                                             |
| `pnpm check:web-ui-invariants`                                                      | No raw colour, corner, duration, easing or layer where a token exists, no text under the smallest size, no control that shows only under the pointer |
| `pnpm check:css-tokens`, `check:ui-theme-tokens`                                    | Every `var()` resolves; no token exists in dark only                                                                                                 |
| `pnpm check:ui-typography`, `check:ui-buttons`, `check:ui-icons`, `check:ui-motion` | Sizes of text and controls, icon sources, reduced motion                                                                                             |
| `pnpm --filter @agiworkforce/web check:no-hex-web`                                  | No colour value in a component                                                                                                                       |

The tests are in `apps/web/shared/components/__tests__/`; what each command refuses, and that one of them fails today, is in
[quality.md](quality.md#guards-that-hold-the-look). What none of this catches: whether a token is the right one for its place. A card
with the corner of a window, or a row with a space of its own from Tailwind's steps, passes. `check:ui-typography` and `check:ui-icons` read `apps/web/app`, `apps/web/shared`,
`packages/ui/ui/src` and the tokens (`SHELL_ROOTS` in `scripts/lib/ui-systems.mjs`), so the feature folders and the shared chat are
outside them. `signed-in-look.test.ts` skips `site`, `marketing`, `docs`, `auth`, `desktop-host`, `developers` and `models` under
`apps/web/features` (`OWN_LOOK`), so the developer console and the models pages, which are signed-in screens, are held by none of its rules.

## Where the product leaves its own system

Found on 2026-12-27 while reading and measuring. Nothing here was changed.

### Two owners for one thing

- **Two ramps of grey.** `--n-*` and `--neutral-*` in `foundation.css` hold the same greys, once as hex and once as HSL parts,
  and `chat.css` writes the light ones a third time. `--n-20` and `--n-50` are both `#F7F7F7`.
- **Four reds for a failure.** In light a failed word can be `--danger-text` `#C2252B`, `--destructive-text` (0 84.2% 45%),
  `--chat-destructive-text` `#B91C1C` or `--settings-destructive-text`. The classes `text-danger` and `text-danger-text` look
  like one and are the second and the first. Done has the same split: `--success-text` and `--chat-success-text`.
- **Two blues for a word in light.** `--accent-text` is `#1D4ED8`, `--chat-accent-primary-text` is `#2563EB`.
- **Settings aliases.** `--text-1`, `--bg-elev`, `--settings-border` and their neighbours in `globals.css` rename tokens that
  already have a name. Billing, desktop settings and a few others still read them.
- **`[data-design='agi']`.** A third set of names with the values of the app. Projects, sites, library, live artifacts, finance, health, the support
  messenger, the welcome after an upgrade and the enterprise enquiry dialog carry the attribute.

### Values that break a rule of the system

- **Corners.** The standard says 6 or 8 on a control and 12 on a box. Windows have 24, the settings window 16, the menu behind
  the plus button 16 while other menus have 12, and `rounded-xl` (16) is on about 300 elements
  (`git grep -oh -w "rounded-xl" -- 'apps/web/**/*.tsx' 'packages/ui/**/*.tsx' ':!*test*' | wc -l`).
- **A second blue.** The effort slider in the model menu is filled with `--info`, a lighter blue
  (`EFFORT_RANGE_CLASS` in `ComposerFooter.tsx`). Read.
- **Durations.** Most hover changes take Tailwind's 150 ms because the class `transition-colors` names no duration. The cookie
  notice moves in 220 ms, written in its component.
- **Weights.** 550 is written by hand and belongs to no role.
- **A blue main button.** `ChatFailureNotice`, shown when a conversation cannot be displayed, draws its own buttons with inline styles,
  32 high, and fills the first with the accent. Every other main button of the app is ink. Read.
- **The red button is a red of its own.** `--destructive`, which fills a destructive `Button` and the answer of `useConfirmAction`, is
  `#E11313` in light and `#7F1D1D` in dark, while the fill of a failure (`--danger-fill`) is `#C9252B` in both. Seen.
- **Page titles.** `/models`, `/models/compare` and `/developers` draw their title at 20 px and 600, and `/code/computer` at 24 px and 600,
  while every other main page has 28 px at 500 (`PAGE_TITLE_CLASS`). `/upgrade/[plan]` has 28 px at 600. Seen at 1440.

### Declared and not used by the web

The generated list is in [`tokens.md`](../../generated/web-frontend/tokens.md#unused-repeated-and-overridden-tokens). The groups that
matter for a reader of the files: all `--sidebar-*` in `globals.css` (the list reads `--chat-sidebar-bg`), all `--terminal-ansi-*`,
the ramps `--hue-cream-*`, `--hue-charcoal-*`, `--hue-terra-cotta-*`, `--hue-warm-peach-*` and `--hue-teal-*` (read only by the older
desktop app), the backdrop blurs, `--stagger-*`, and the comments about a mint "terminal" look and amber controls in `globals.css`,
which describe a design that is gone.

### Site and app reaching into each other

- **A linked box of the site ends in an empty disc.** `Box` and four pages still draw `.s-box-go`, a white circle of 36 px that once
  held an arrow. The arrow is gone, the circle is not. Seen on the start page, four times.
- **A ring meant for the app on fields of the site.** The layered rule for `input`, `textarea` and `select` in `globals.css` does not
  exclude `[data-site]`, so a field of the site without its own shadow gets the app's grey inner line when it has the caret. Seen on
  the fields of `/contact-sales`: the line of the site and, inside it, the line of the app.
- **Geist in product pictures.** The product changed to Mona Sans. The large product windows follow
  (`app-preview.css` reads `--chat-font-sans`), but the small drawn pieces on feature, artifact, project and career pages still name
  `--font-geist-sans`.
- **Fonts nobody needs on a page.** The start page asks the browser to fetch Newsreader twice and JetBrains Mono before anything
  else, because `layout.tsx` leaves `preload` on for them. Neither draws a word there. `Geist_Mono` is loaded and has no reader. Seen
  in the `Link` header of `/`.
- **"Sans" in Settings is not the app's face.** Choosing Sans for answers sets Geist, while the default is Mona Sans. Read.

## Related documents

- [`ui-colour-and-interaction.md`](../../standards/ui-colour-and-interaction.md) and
  [`public-site-design.md`](../../standards/public-site-design.md): the rules.
- [Decision of 2026-12-26, one look](../../decisions/2026-12-26-one-look-and-code-in-desktop.md) and
  [of 2026-12-27, the frame](../../decisions/2026-12-27-frame-of-the-chat.md): why it looks like this.
- [`tokens.md`](../../generated/web-frontend/tokens.md): every token, generated.
- [components.md](components.md) and [responsive-and-accessibility.md](responsive-and-accessibility.md).
