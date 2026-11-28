# Fixture: neighborhood composting deck

Prompt: "Make a five-slide PowerPoint deck introducing a neighborhood composting program."

The deck is built by `composting_deck.py` beside this file, written the way the skill tells the model to write it. `scripts/selfcheck.py` and the unit tests build it from there and fail if it changes shape.

| #   | Layout            | Title                                       | Visual                                              |
| --- | ----------------- | ------------------------------------------- | --------------------------------------------------- |
| 1   | Title             | From scraps to soil                         | Sprout in a ringed circle on the deep green fill    |
| 2   | Figure and Points | Food scraps belong in the soil, not the bin | "60%" card beside three rows: bin, leaf, cloud      |
| 3   | Steps             | Four steps from kitchen to garden           | Bin, pin, recycle, sprout circles joined by arrows  |
| 4   | Yes and No        | Know what goes in the bin                   | Tick panel and cross panel, four items each         |
| 5   | Closing           | Join your neighbors this season             | Three action cards: sign up, get a caddy, volunteer |

Expected: exactly five slides in the evergreen palette; speaker notes on every slide; no two text-only slides in a row; nothing under 18 pt except the slide number; `deck_check.py` reports no errors and no warnings; the render is five pages with no overflow.

The 60 percent figure is from the US EPA's "Food: Material-Specific Data" page (about 60 percent of wasted food went to landfill in 2019, checked 2026-11-27); the notes name the source. Locations, dates and sign-up details are left out because the prompt did not give them, and the reply says so.
