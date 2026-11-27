# Editing an attached document

An attached .docx is staged in `/home/user` under a cleaned file name. Never overwrite it; save the result as `<name>_revised.docx`.

## Rules

- Keep the document's own styles, fonts, numbering and layout. Do not call `new_document`, do not rebuild, do not reformat anything that was not asked about.
- Change only what was asked. `inspect_docx.py` reports problems the original already had; fix none of them unless asked.
- New paragraphs copy the style of their neighbour. If the document has no style for what is needed, ask in the reply instead of inventing formatting.
- Tracked changes only when the person asks for them (or for a review, suggestions or redlines). Otherwise edit in place.
- Comments are not supported by this toolkit (python-docx 1.1.2 has no comments API). When asked for comments, say so and offer tracked changes.

## Functions (`docx_edit.py`, import after the same `sys.path.insert`)

```python
from docx import Document
import docx_edit as de
doc = Document("/home/user/Report.docx")
de.replace_text(doc, "2025", "2026")                       # keeps the first run's formatting; returns count
de.tracked_replace(doc, "net 30", "net 45", author="AGI")   # w:del plus w:ins
de.tracked_delete(doc, "the old clause", author="AGI")
de.tracked_insert_after(doc, "Section 4.", " Updated.", author="AGI")
new = de.insert_paragraph_after(doc.paragraphs[3], "Added text")   # same style as paragraph 3
de.delete_paragraph(doc.paragraphs[7])
doc.save("/home/user/Report_revised.docx")
```

All of them search the body, tables, headers and footers. A text that sits across runs with tabs, breaks or fields raises `EditError`: reopen the original, and change that spot another way or leave it and say so.
Edit more than text (an image, a table row, a style) with python-docx directly on the opened document.

## Verify

1. Render the original and the revised file with `render_pages.py`.
2. `render_pages.text_diff(before_pdf, after_pdf)` lists changed lines as `-pN old` / `+pN new`; only the requested changes should appear, and the page count should not move unless asked.
3. Look at the changed pages. Tracked changes render as marked-up text; a clean view needs the changes accepted, which is the person's choice.
4. A length limit still applies: re-run `inspect_docx.py --max-pages`.
