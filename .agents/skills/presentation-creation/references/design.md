# Design and review checklist

## Choosing the visual for each slide

- The opener: `title_slide` with the icon that names the topic (sprout for gardening, shield for security, chart for a review).
- One number that matters, with the reasons behind it: `figure_points`. A number alone: `big_number`.
- Three or four parallel ideas (benefits, teams, options): `cards`.
- A sequence or process: `steps`. Use numbers (`icon=None`) when the order matters more than the picture.
- Do and do not, allowed and not allowed, in and out: `yes_no`.
- A trend or a split: `chart`. Many exact values: `table`.
- A voice or a result in someone else's words: `quote`, only with a quote the person gave you. A picture that explains: `image`, only with a picture the person gave you.
- The ask: `closing` with up to three actions, each a verb ("Sign up", "Volunteer").
- `bullets` and `two_columns` only when nothing above fits, and never two in a row.
- `section` only when the deck has more than about eight slides.

## Writing for slides

- A title states the claim ("Renewals rose in every plan"), not the topic ("Renewals"), and fits on one line.
- Headings on cards, steps and points are one to three words. The line under them is under ten words.
- Lead bullets with the key words in bold. A fourth and fifth bullet usually belongs on another slide.

## Charts

- Column for few categories or time; bar for long labels or rankings; line for a continuous trend; pie only for parts of a whole with up to six slices.
- One message per chart. The title says what to see. Put the source in `source`.
- Data labels (`labels=True`) for up to about eight points. Percentages: fractions with `number_format="0%"`. Currency: `'"$"#,##0'`.

## After rendering, look for

1. Text past its box, cut off, or a title with one word alone on its last line.
2. Shapes that overlap or do not line up: card tops, circle centres, title left edges.
3. Crowding: a card or step with three or more lines under its heading.
4. A large empty area: a slide with one short row, or content that ends half way down.
5. An icon that does not match its words.
6. Pale text on a pale fill, or text over a picture.
7. A chart with unreadable labels, a cut-off legend or too many categories.
8. A claim with no support, or a number nobody gave you.

## Common fixes

- Overflow or `FitError`: cut words, move detail to the notes, or split the slide. Never shrink the type.
- Stray word in a title: shorten the title.
- Empty area: add the missing point or card, merge the slide into its neighbour, or switch to a layout that fills the space (`figure_points` instead of `cards` for two items).
- Crowded steps: four steps with short lines read better than five with long ones.
