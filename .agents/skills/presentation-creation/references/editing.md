# Editing an existing deck

The attached file is in `/home/user` under its own name. Never overwrite it; every command writes a new file.

1. `python3 -B SKILL_DIR/scripts/edit_deck.py inspect IN.pptx` prints layouts, and for each slide its layout, shapes (id, name, placeholder, box in inches, text) and notes. Read it before choosing a change.
2. Change only what was asked.

```
edit_deck.py replace IN OUT --map '{"old text": "new text"}'
edit_deck.py set-text IN OUT --slide 3 --shape "Content Placeholder 2" --text "line one\nline two"
edit_deck.py set-text IN OUT --slide 3 --shape 4 --paragraphs '[{"text":"Point"},{"text":"Sub","lvl":1}]'
edit_deck.py set-notes IN OUT --slide 3 --text "What to say"
edit_deck.py add IN OUT --layout "Title and Content" --fill '{"title":"New slide","body":["one","two"]}' --after 3 --notes "..."
edit_deck.py duplicate IN OUT --slide 3
edit_deck.py move IN OUT --slide 5 --to 2
edit_deck.py delete IN OUT --slide 4
```

`replace` matches inside one run of text; it lists `not_found` keys, which usually means the phrase is split across runs (use `set-text` on that shape). `--shape` takes the shape's name or id from `inspect`. `add` uses a layout that already exists in the deck (`--fill` keys: `title`, `body`, or `idx:N` for other placeholders); a placeholder you do not fill is left out of the slide. Each command is one edit; chain them by feeding the output file to the next.

The tool leaves the master, layouts, theme and every untouched slide byte for byte as they were, so the deck keeps its look. Do not rebuild an attached deck with `deckkit`, and do not restyle. Charts and pictures inside an existing deck are not editable here: say so, or replace the slide.

Slide count: if the person gave an exact count for the result, make the count match (add, delete or merge) and confirm with `deck_check.py --expect-slides N`.

Then `deck_check.py` on the output, and render the changed slides. The checker treats a foreign deck by the same rules, so expect some warnings about what was already there; fix only what you changed.
