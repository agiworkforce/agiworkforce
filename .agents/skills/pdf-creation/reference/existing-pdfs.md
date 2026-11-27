# Working with a PDF the person attached

Attached files are in `/home/user`. Write results to a new name; never overwrite the original.

## Read

1. `pdftools.py info FILE` gives pages, title, fonts and whether it is tagged.
2. `pdftools.py layer FILE` returns `text`, `scan_without_text_layer`, `partly_scanned` or `no_text`. For the scan cases, say the pages are images with no text to read; there is no OCR in this sandbox, so do not transcribe from guesswork. If the pages can be looked at as images (`render`) and the model can see, describing what is visible is allowed, labelled as read from the picture.
3. `pdftools.py text FILE [--first N --last M] [--raw]` extracts text. Layout mode keeps columns; `--raw` follows reading order. Quote what is there; mark anything uncertain.
4. `pdftools.py tables FILE` returns rows per page. Without pdfplumber it splits lines on runs of spaces, so say the result is approximate and check it against the rendered page.

## Merge, split, convert

- `merge a.pdf b.pdf --out c.pdf` joins in the order given. Form fields, bookmarks and the title are not kept; set nothing the source did not have.
- `split FILE --out-dir DIR [--ranges 1-3,5]` writes one file per range (one per page when no ranges). Only 8 new files are attached per turn: zip a split of more parts with `zipfile` and put just the zip in `/home/user`.
- `convert FILE.docx|xlsx|pptx|html|odt --out out.pdf` uses LibreOffice with the file's own layout. A spreadsheet prints by its sheets' page setup, so render and look: wide sheets split across pages.

## Rotate and forms

`rotate FILE --out OUT --degrees 90 [--pages 2,4-5]`, `fields FILE` and `fill FILE --values '{"field": "value"}' --out OUT` need the pypdf library. If the answer is `Unsupported`, the sandbox cannot do it. Say so in one sentence and offer one of: a clean new PDF rebuilt from the content, or the original for the person to rotate or fill in a PDF editor. A form with no fillable fields cannot be filled by this skill; do not overlay text unless the person asks, and call it an overlay, not a filled form.

## Not possible here

Editing text inside an existing page, true redaction, signing, encrypting or removing a password, OCR, comparing two PDFs, and repairing a damaged file. Say which one it is and offer the nearest supported route (rebuild, convert, extract, or hand back the original).
