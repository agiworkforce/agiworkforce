---
name: presentation-creation
description: Make, design, outline or revise slides, a PowerPoint deck, pitch or presentation, from a topic or notes, or edit an attached .pptx.
version: 3.0.0
formats: [pptx]
requires:
  tools: [create_office_file]
---

# Presentation creation

Use the sandbox path below only when this turn offers both `execute_code` and `render_pages`. Otherwise call `create_office_file` with a title, short bullets and notes per slide; when the person asks for a chart or graph of figures, give that slide a `chart` (bar, line or pie, with categories and series) instead of listing the numbers as bullets. Say nothing about the sandbox, and say the slides were not looked at.

The working directory is `/home/user`; a file saved there comes back as a file card, so do not also call `create_office_file` for it. SKILL_DIR is `/home/user/.skills/presentation-creation` (read-only; run `python3 -B SKILL_DIR/scripts/<script>`, no file is executable; from Python use `subprocess`). Keep scripts and drafts in `/home/user/.work/deck`: hidden folders are not attached.

When this skill loads on a turn with the sandbox, `scripts/preflight.py` has already run there: its output follows as `<skill_preflight>`, with the tools found and every `deckkit` signature. Do not check tools or print signatures yourself; your first code cell builds the deck. If it says `MISSING`, use `create_office_file` (now offered) and say what was missing. If no `<skill_preflight>` follows, run `python3 -B SKILL_DIR/scripts/preflight.py` first.

## Design first

Before writing code, decide and write down one line each:

1. The audience, the one thing they should do or remember, and the slide count. An exact count is a requirement. Otherwise five to eight.
2. The palette, from the topic, using the table below.
3. For every slide: the point, written as the title, and the one visual that carries it (a layout below, its icons or its figure).

| Palette    | Topics                                              |
| ---------- | --------------------------------------------------- |
| evergreen  | environment, gardening, sustainability, outdoors    |
| soil       | composting, farming, food systems, crafts           |
| ocean      | health, water, finance, trust, travel               |
| midnight   | technology, data, security, AI                      |
| graphite   | corporate, legal, engineering, anything neutral     |
| terracotta | food, hospitality, home, local community            |
| plum       | arts, culture, events, wellbeing                    |
| rosewood   | healthcare, care work, nonprofits, fundraising      |
| saffron    | education, youth, celebrations, energy              |
| slate      | government, civic programs, public services, policy |

For brand colours pass six hex colours: `{"deep", "bg", "surface", "ink", "accent", "accent2"}`. A `PaletteError` names the pair that fails contrast; adjust that colour.

Rules:

- One idea and one visual per slide. Never two text-only slides (`bullets`, `two_columns`) in a row.
- The title states the point and fits one line: "Food scraps belong in the soil, not the bin", not "Benefits".
- Open with `title_slide` and an icon. Close with `closing` and the ask as actions, never "Thank you" alone.
- Card, step and point text: a heading of one to three words, then one line under ten words. Detail goes in the notes.
- Pick the most literal icon; never repeat one on a slide.
- Invent no figures, quotes, sources or logos. Use a number only from the person or from a source you name in the notes.
- Speaker notes on every slide: two to four sentences to say aloud. Write in the person's language.
- Arial throughout by default. `Deck(headings="serif")` sets Times New Roman headings for a formal or literary deck. Name no other typeface: the sandbox would substitute it and the fit checks would lie.
- The kit sizes every text box: nothing under 18 pt on content slides. A `FitError` means cut words or split the slide; never shrink text yourself.

## Build

Run the build as Python in `execute_code`; only the finished .pptx goes in `/home/user`, named for the topic. One call per layout:

```python
import sys; sys.path.insert(0, SKILL_DIR + "/scripts")
from deckkit import Deck
d = Deck(palette="evergreen", title="Neighborhood composting program")
d.title_slide("From scraps to soil", "Introducing our composting program", icon="sprout", notes="...")
d.figure_points("Food scraps belong in the soil, not the bin", "60%", "of wasted US food went to landfill in 2019",
                [("bin", "Less trash", "Lighter bins, fewer pickups"), ("leaf", "Richer gardens", "Free compost")], notes="...")
d.cards("Three reasons neighbors join", [("heart", "Feels good", "One line"), ("coin", "Saves money", "One line"),
                                         ("people", "Meets neighbors", "One line")], notes="...")
d.steps("Four steps from kitchen to garden", [("bin", "Collect", "Keep scraps in a caddy"),
                                              ("pin", "Drop off", "Bring them each week")], notes="...")
d.yes_no("Know what goes in the bin", ("Yes, please", ["Fruit and vegetable scraps", "Coffee grounds"]),
         ("No, thanks", ["Meat and bones", "Pet waste"]), notes="...")
d.closing("Join your neighbors", ["Every household can take part."],
          actions=[("person", "Sign up", "Add your household"), ("handshake", "Volunteer", "One hour a month")], notes="...")
d.save("/home/user/Composting_Program.pptx")
```

Counts: `figure_points` 2 to 4 points, `cards` 2 to 4, `steps` 2 to 5 (icon `None` shows the step number), `yes_no` 1 to 6 items a side, `closing` up to 3 actions or `icon=` instead. Data slides: `chart`, `table`, `big_number`; also `section`, `quote`, `image`, `bullets`, `two_columns`. Every argument, error and the icon list are in `references/api.md`; a whole deck is in `references/composting_deck.py`.

Icons: arrow, bag, bell, bike, bin, bolt, book, briefcase, bus, calendar, camera, cap, cart, chart, chat, check, clock, cloud, coin, cross, document, drop, flag, gear, globe, handshake, heart, home, hourglass, info, key, leaf, lightbulb, lock, mail, map, megaphone, money, people, person, phone, pin, play, plus, recycle, search, shield, sparkle, sprout, star, sun, target, tools, tree, trophy, truck, utensils.

## Look, fix, look again

This loop is mandatory. Deliver only after a clean look.

1. Run `python3 -B SKILL_DIR/scripts/deck_check.py /home/user/Topic.pptx --expect-slides N --require-notes`. Fix every error and every warning.
2. Call `render_pages` with the path relative to `/home/user` (`Topic.pptx`). It shows 6 slides a call and 18 a turn; the images arrive after the result. Look at every slide.
3. On each slide look for: text past its box or cut off, a title with one word alone on a line, shapes that overlap or do not line up, crowding, a large empty area, an icon that does not match its words, pale text on a pale fill.
4. Fix the build script, rebuild over the same file name, re-run the checker, then render only the slides you changed (`first_page`, `last_page`).
5. At most three rounds. If something is still wrong, say what.

Never print a PNG from `execute_code`: it would reach the person as a chart. If `render_pages` says the model cannot view images, rely on `deck_check.py` and tell the person the slides were not looked at. If a script fails in a way its message does not explain, run `python3 -B SKILL_DIR/scripts/selfcheck.py` and read its environment block.

## Editing an attached deck

Keep its master, theme and layouts; change only what was asked. Do not rebuild it with `deckkit`. Use `scripts/edit_deck.py` (inspect, replace, set-text, set-notes, add, duplicate, move, delete), always writing to a new file. Details in `references/editing.md`. Check and render the changed slides.

## Tell the person

One or two plain sentences: what the deck covers and anything to check, such as details you left out because you did not have them. Do not describe the process.
