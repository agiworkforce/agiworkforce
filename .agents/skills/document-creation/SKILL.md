---
name: document-creation
description: Use to write, format or revise a Word (.docx) document such as a letter, memo, agenda, report, resume or brief, or to edit an attached one.
version: 3.0.0
formats: [docx]
requires:
  tools: [create_office_file]
---

# Word documents

Use the sandbox path below only when this turn offers both `execute_code` and `render_pages`. Otherwise use `create_office_file` (headings, bullets, tables), say nothing about the sandbox, and tell the person the pages were not checked.

The working directory is `/home/user`; a file saved there comes back as a file card, so do not also call `create_office_file` for it. SCRIPTS is `/home/user/.skills/document-creation/scripts` (read-only). Only the finished file goes in `/home/user`, named like `Weekly_Team_Sync_Agenda.docx`; work files stay in `/home/user/.work/docx`.

When this skill loads on a turn with the sandbox, `scripts/preflight.py` has already run there: its output follows as `<skill_preflight>`, with the tools found and every `docxdocs` and `docx_helpers` signature. Do not check tools or print signatures yourself; your first `execute_code` cell builds the file. If it says `MISSING`, use `create_office_file` (now offered) and say what was missing.

## Design first

Before any code, decide in one line each: the document type, its length, the palette, and which facts you will fill in and which stay blank.

| Palette    | Use for                                               |
| ---------- | ----------------------------------------------------- |
| graphite   | business, meetings, finance, legal, neutral (default) |
| ocean      | health, insurance, travel, public services            |
| evergreen  | environment, gardening, outdoors                      |
| terracotta | food, hospitality, home, local community              |
| plum       | arts, culture, events, wellbeing                      |
| midnight   | technology, data, engineering                         |

- A table of contents is Word's own field, never typed text: `contents=True` on `k.report`, or `docx_helpers.toc(doc)` where it belongs, with the headings as Heading 1-3. Its entries link to their headings and the person can update it (F9). Never type entries with dot leaders or page numbers.
- The kit sets the look through real Word styles, so the person can keep editing: Arial 11 pt body, a 26 pt title, accent headings, an accent rule under the title, a shaded details box, table headers as an accent band with white text. Never set fonts or sizes on text, type bullets or numbers, or pad with spaces.
- Arial because Word on every computer has it and the sandbox draws it with Liberation Sans, which has the same metrics, so the page checks match what the person sees. Fonts are not embedded in a .docx; a font they lack would be swapped.
- Fill in what a person would expect: today's date on a letter, memo or report (pass `date=` when you know the person's date; the sandbox clock may be a day off), the recipient and subject from the request. Leave a labelled fill-in line only for what the person alone knows (their name and address, meeting date and people). Never write `[Your Name]`.
- Write the real text from what the person gave. Never invent names, figures, quotes, logos, signatures or legal wording.

## Build: one cell

The first `execute_code` cell builds, saves, converts and checks in one go; if a tool is missing it raises `MISSING ...`, so switch to `create_office_file` and say what was missing. It prints one JSON line: `pages`, `problems`, `notes`, `filled`, `blanks`.

```python
import sys; sys.path.insert(0, "/home/user/.skills/document-creation/scripts")
import docxdocs as k
k.agenda("/home/user/Weekly_Team_Sync_Agenda.docx", "Weekly Team Sync",
         [(5, "Welcome and check-in", "Facilitator", "One win from last week"), (20, "Team updates", "Everyone", "Progress and blockers"), (5, "Actions and wrap-up", "Note-taker", "Owners and dates")],
         duration=30, purpose="Share progress, clear blockers and agree on next steps.")
```

Agenda items are `(minutes, topic, lead, notes)`; the kit writes the time spans and refuses items that do not add up to `duration`. One call per type (all take `palette=`, `locale=`; `locale` picks Letter or A4):

```python
k.letter(out, "Ms Priya Natarajan", ["First paragraph.", "Second."], salutation="Dear Ms Natarajan,", recipient_lines=["Planning Office"], subject="Garden expansion", sender="Ana Ruiz", sender_lines=["ana@example.com"])
k.memo(out, "All staff", "Parking during repairs", [(None, "Opening paragraph."), ("What changes", ["Point", "Point"])], sender="Facilities team")
k.report(out, "Q3 support review", [("What happened", "Paragraph.", (["Month", "Tickets"], [["July", "1,180"]]), "Caption"), ("Next steps", ["Point"])], subtitle="...", prepared_for="Leadership team", figures=[("4,210", "tickets")], contents=False)
k.brief(out, "New hire laptops", [("Why", "Paragraph."), ("Ask", "Paragraph.")], subtitle="One-page proposal")   # held to one page
k.resume(out, "Ana Ruiz", [("Experience", [{"title": "Designer", "place": "Acme", "dates": "2022 to now", "points": ["Led ..."]}]), ("Skills", ["..."])], headline="...", contact=["email", "city"])
```

A document that is none of these is built with the helper library (`docx_helpers`: `new_document(locale, title=, palette=)`, `title_block`, `heading`, `para`, `bullets`, `numbered`, `table`, `info_box`, `figures`, `accent_rule`, `fill_line`, `split_line`, `image`, `header_footer`, `toc`, `save`), then checked with `python3 SCRIPTS/render_pages.py FILE /home/user/.work/docx` and `python3 SCRIPTS/inspect_docx.py FILE --pdf PDF --max-pages N`. Patterns: `read_file` `.skills/document-creation/references/layout.md`.

## Look, fix, look again

This loop is mandatory. Deliver only after a clean look.

1. `problems` in the JSON must be empty (a `note` is a judgement call). To fit a page limit, cut words; never shrink type below 10 pt or margins below 0.75 in.
2. Call `render_pages` with the delivered path relative to `/home/user` (`Weekly_Team_Sync_Agenda.docx`). Look for: text cut off or past the page it was asked to fit, a heading alone at the bottom of a page, a table split badly, crowded or empty cells, a stray last line, leftover placeholder text.
3. Fix the call, rerun the same cell over the same file name, look again. At most two more rounds; then say what is still off.

Never print a PNG from `execute_code`: it would reach the person as a chart. If `render_pages` says the model cannot view images, rely on `problems` and tell the person the layout was not looked at.

## Attached document

Open it and change only what was asked; keep its styles, never rebuild it. Save as `<name>_revised.docx`, tracked changes only if asked. Procedure and functions: `read_file` `.skills/document-creation/references/editing.md`.

## Tell the person

Two or three plain sentences: what the document contains; exactly what you filled in (the `filled` list, such as "I dated it today, November 27, 2026"); and what they should add (the `blanks`, such as "fill in the date, facilitator and note-taker"). Offer to fill those in. Do not describe the process.
