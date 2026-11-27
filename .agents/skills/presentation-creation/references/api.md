# deckkit reference

Import: `sys.path.insert(0, SKILL_DIR + "/scripts"); from deckkit import Deck`. Standard library only; output is deterministic. Every shape is native and editable in PowerPoint: titles are placeholders, cards and circles are preset shapes, icons are custom geometry. The calls below are the contract: a richer backend can replace the XML writer behind them without changing any call.

`Deck(palette="evergreen", footer="", title="", author="", headings="sans")`. `headings` is `sans` (Arial) or `serif` (Times New Roman); body text is always Arial. `footer` shows bottom left on light slides; slide numbers show bottom right on light slides and are absent on deep ones.

Every call returns the slide number and takes `notes=""`. `**bold**` works inside any text. An `icon` is a name from the list below or `None`.

## Visual layouts

| Call                                              | What it draws                                                                                                                     |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `title_slide(title, subtitle="", icon=None)`      | Deep fill; with an icon, the title takes the left 7.3 in and the icon sits in a ringed circle on the right                        |
| `section(title, kicker="", icon=None)`            | Same look as the title slide, for a divider in decks over about eight slides                                                      |
| `figure_points(title, figure, label, points)`     | A card with one big figure ("60%", "$4M", "3x") and its label, beside 2 to 4 rows; a point is `(icon, lead, line)`                |
| `cards(title, items)`                             | 2 to 4 cards in a row; an item is `(icon, heading, text)`                                                                         |
| `steps(title, items)`                             | 2 to 5 circles joined by arrows, heading and text under each; `icon=None` shows the step number; circles alternate accent colours |
| `yes_no(title, yes, no)`                          | Two panels with a tick and a cross; `yes` and `no` are `(heading, [items])`, 1 to 6 items each                                    |
| `closing(title, lines=(), icon=None, actions=())` | Deep fill; up to 3 action cards `(icon, lead, line)` on the right, or one ringed icon                                             |

Items may also be `(heading, text)` without an icon; cards, points and actions then show their number. Sizes: headings 24 pt falling to 20, lines 20 falling to 18, figures 96 falling to 56, all set by the kit. Text that does not fit at the floor raises `FitError`. Content starts under the title the slide actually has, so a one-line title leaves no gap.

## Text and data layouts

| Call                                                                                                             | Layout             | Notes                                                                                                                              |
| ---------------------------------------------------------------------------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| `bullets(title, items)`                                                                                          | Title and Content  | items: str or (str, [sub items]); body 28 pt falling to 20, sub items 4 pt smaller, floor 18                                       |
| `two_columns(title, left, right)`                                                                                | Two Columns        | left, right: (heading, items)                                                                                                      |
| `image(title, path, caption="", alt="", focus=(0.5, 0.5))`                                                       | Image with Caption | PNG or JPEG the person gave you, filled and cropped to the right half                                                              |
| `big_number(title, number, label, context="")`                                                                   | Big Number         | one figure on its own                                                                                                              |
| `quote(text, who="")`                                                                                            | Quote              | only a quote the person gave you                                                                                                   |
| `chart(title, kind, categories, series, number_format="General", labels=True, stacked=False, source="", alt="")` | Title Only         | kind: column, bar, line, pie. series: {name: [numbers]}. Pie: one series, at most six slices. Data is embedded, so Edit Data works |
| `table(title, header, rows, col_widths=None, source="", alt="")`                                                 | Title Only         | text 20 pt falling to 14; numbers right-align                                                                                      |

## Palettes

Named: evergreen, soil, ocean, midnight, graphite, terracotta, plum, rosewood, saffron, slate. A custom palette is a dict of six hex colours:

- `deep`: title and closing fill (white text on it at 7:1 or more)
- `bg`: light slide background
- `surface`: card fill
- `ink`: text (7:1 on bg and surface)
- `accent`: icon circles, ticks, chart series one (4.5:1 against white)
- `accent2`: the figure, alternate step circles, crosses, closing action circles (3:1)

The kit derives the rest (muted text, the no-panel tint, the ring and card tones on deep) and checks every pair it draws. `PaletteError` lists each failing pair with its ratio. `dark` and `soft` are accepted for `deep` and `surface`.

## Icons

57 pictograms drawn on a 24-unit grid as native custom geometry, recoloured from the palette: arrow, bag, bell, bike, bin, bolt, book, briefcase, bus, calendar, camera, cap, cart, chart, chat, check, clock, cloud, coin, cross, document, drop, flag, gear, globe, handshake, heart, home, hourglass, info, key, leaf, lightbulb, lock, mail, map, megaphone, money, people, person, phone, pin, play, plus, recycle, search, shield, sparkle, sprout, star, sun, target, tools, tree, trophy, truck, utensils. Aliases include trash, users, team, user, location, idea, time, email, world, settings, security, growth, food, delivery, learn, education, water, wrench, message, goal, energy, plant, nature, event, award, work, shop, video, photo, transit, cycle, announce, partner, alert, yes, no. An unknown name raises `DeckError` with the list.

## Warnings and errors

`save(path)` writes the file and prints warnings to stderr; `deck.warnings` holds them. Treat each as something to fix: more than 70 words on a slide, more than six bullets, no notes, two text-only slides in a row, a title that leaves one word alone on its last line, a chart with more than 12 categories.

Errors: `FitError` (text does not fit at its floor), `PaletteError`, `DeckError` (counts out of range, unknown icon, empty bullets, ragged table rows, a chart series of the wrong length, a non-number, an image that is not PNG or JPEG, missing alt text).

## Grid

16:9, 13.333 by 7.5 in, margins 0.75 in. Title box from 0.5 in; content from 0.5 in under the title to 6.65 in; footer and number at 6.9 in.

## Fonts

Arial resolves to Liberation Sans in the sandbox and Times New Roman to Liberation Serif, with the same letter widths, so the render matches PowerPoint and the fit estimates hold. Other typefaces fall back to Noto, which is wider. `selfcheck.py` prints what `fc-match` returns.

## Checker

`deck_check.py DECK [--expect-slides N] [--require-notes]` prints JSON `{ok, errors, warnings, layouts}` and exits 1 on any error. Checks: package validity, shapes past the edge, overlaps, text that will not fit (from letter widths and the line spacing the file sets), text under 12 pt, contrast against the card or panel under the text, empty or leftover placeholder text, stretched pictures, chart text size, missing alt text, missing notes, duplicate titles, slide count. The estimate is a pre-filter; the render decides.

`selfcheck.py [--out DIR]` reports the tools and fonts, builds and checks the composting fixture and a deck with every layout, and renders both when LibreOffice and pdftoppm exist.
