# Layout reference

Read the section you need. Letters, memos, agendas, reports, briefs and resumes have one-call layouts in `docxdocs` (see SKILL.md); this is for everything else built with `docx_helpers`.

## Environment (read from the repository, not assumed)

- Sandbox template: the code-interpreter base plus LibreOffice, poppler and the DejaVu, Liberation and Noto fonts, Noto Sans CJK included (checked in the live sandbox on 2026-11-27).
- Python `python-docx` 1.1.2 is installed (checked in the live sandbox on 2026-11-27). No Node `docx` package is installed; do not use it.
- No Calibri, Cambria or Carlito. Fit is measured with Liberation, so Arial and Times New Roman (metric twins) are the only body fonts the page checks can trust.
- Run `python3 SCRIPTS/selfcheck.py` first if anything below fails to import or render.

## Page size and locale

`new_document(locale)` picks US Letter for US, Canada, Mexico, the Philippines and several Latin American regions, A4 elsewhere, and Letter when the locale is unknown. Pass `page="a4"` or `"letter"` when the person says so. Use `landscape=True` only for wide tables.

## Document patterns

- Letter: no title block. Sender block, date, recipient, salutation, body paragraphs, closing, name. Plain `para` calls; one page; `before=12` on the date and closing. No headings.
- Memo: `title_block(doc, "Memo")`, `accent_rule`, then `info_box(doc, [("To", ...), ("From", None), ...], columns=1)` (a `None` value leaves a fill-in line), then the body with at most Heading 2 sections.
- Report or proposal: title block, optional `toc`, Heading 1 sections, Heading 2 where needed, `header_footer(page_numbers="page_of")` from two pages on, a table or figure only when it carries information.
- Resume: one page, Title for the name, one `para` of contact details, Heading 2 per section (Experience, Education), `bullets` for achievements. Role on the left and dates on the right with `split_line`, never spaces.
- Agenda or form: `info_box` for the details, tables with blank cells, `fill_line` for write-in lines, never typed underscores.
- Key figures: `figures(doc, [("4,210", "tickets this quarter"), ...])`, one to four, in the accent colour on a shaded band.

## Tables

- Columns: widths are weights; they are scaled to the text width. At most 6 columns in portrait; more means `landscape=True` or a different layout.
- Right-align numbers (`align="lr"`), left-align text. Keep header text short.
- Under 16 rows a table is kept on one page. Longer tables split between rows and repeat the header row.
- Put a heading or a paragraph after a table; the helper adds the gap.

## Images and charts

- Make charts with matplotlib in the work folder: `fig, ax = plt.subplots(figsize=(6.0, 3.2), dpi=200)`, labelled axes, `fig.savefig(path, bbox_inches="tight")`. Its default font (DejaVu Sans) is installed.
- `image` caps width at the text width and height at 55% of the text area, adds alt text and a numbered caption. Never stretch an image.

## Long documents

Use Heading 1-3 so navigation and `toc` work; start a chapter on a new page only for real chapters (`new_page=True`). `toc` writes a real Word table of contents field: each entry links to its heading, and the person can rebuild it with F9 (Update Field). Its page numbers are read from the rendered PDF; if no render is available `save` leaves them blank and says so on stderr, and Word fills them in on F9. Never type a contents list by hand.

## Languages

Set `new_document("fr-FR")` and the text is tagged for spell-checking. The sandbox fonts cover Latin, Greek, Cyrillic, Devanagari, Arabic, Hebrew, Thai, Chinese, Japanese and Korean; `selfcheck.py` prints a count per script if a render shows boxes. The kit's labels (Agenda, Action items, Notes, Date) are English: for another language, build with `docx_helpers` and write the labels in that language.

## Worked example

The agenda prompt step by step, with what each command should print: `worked-example.md`.
