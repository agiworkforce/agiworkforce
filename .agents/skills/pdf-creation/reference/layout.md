# Layout reference

Read this when a document is not one of the `pdfdocs` types (invoice, quote, estimate, receipt, letter, brief, resume, certificate) and needs its own layout.

## How a PDF is made here

`pdfbuild.Doc` writes a Word file with python-docx and `pdftools.convert_to_pdf` turns it into a PDF with LibreOffice. The result has real, selectable text, embedded fonts, a document title and language, and (when the export accepts it) tagged headings, lists and tables. The Word file is a temporary step; `to_pdf(out, keep_docx=path)` keeps it only if the person asks for an editable copy.

## Doc

`Doc(title, locale=None, currency=None, size=None, margins_in=1.0, base_pt=10.5, scale=1.0, serif=False, family=None, author="", subject="", theme=None, palette=None)`

- `title` is required and becomes the PDF title. `author` stays empty unless the person gave a name for it.
- `size=(width_in, height_in)` overrides the page; `size=(11, 8.5)` gives a landscape Letter page and `size=(11.69, 8.27)` a landscape A4 page.
- `title(text)`, `heading(text, level)`, `para(text, size, bold, italic, color, align, after, before)`, `bullets(items)`, `numbered(items)`, `rule()`, `space(points)`, `page_break()`.
- `palette` is one of the names in SKILL.md (graphite by default) and colours the table header band, rules, labels and shaded boxes.
- `columns([[lines], [lines]], widths=[1, 1])`: side-by-side blocks without borders (sender and recipient, title and details). A line is a string, a dict with `text`, `size`, `bold`, `italic`, `color`, `align`, `style`, `{"label": "Bill to"}` for a small capitals label, or `{"blank": "Your address"}` for a ruled blank line with its caption.
- `fields([(label, value), ...], per_row=4)`: a row of label-over-value facts; a value `{"blank": caption}` leaves a ruled line.
- `label(text)`, `accent_rule()`, `split(left, right)` (right part flush right), `figures([(value, label), ...])` (one to four shaded key figures), `total_box(label, value, note)` (shaded, large, fitted to its box), `page_border()`.
- `table(rows, header, widths, align, zebra, total_row, size)`: rows are already formatted strings; the header is a band in the accent colour with white text. `widths` are relative weights, `align` is `"l"`, `"r"` or `"c"` per column (numeric columns default to right). The header row repeats on each page and rows never split.
- `totals([(label, value), ...], width_in=3.2, emphasise_last=True)`: right-hand totals block; put the final figure in `total_box` instead when it is the point of the page.
- `image(path, width_in, align, alt, caption)`, `footer(text, page_numbers)`, `placeholder(label)`, `save(docx)`, `to_pdf(out_pdf, keep_docx, tagged)`.
- Inline: `**bold**`. Prefer a `{"blank": ...}` line to `placeholder()`, which prints a bracketed token.

## Type scale and grid

Use `base_pt=11` (the kit's size): body 11, h3 14, h2 17, h1 21.5, display 27 (`doc.sizes`); labels never below 9.5 pt (`doc.label_pt`). Spacing is a multiple of a 3 pt unit (`doc.unit`). Line height 1.2. Margins 1 in for letters and reports, 0.75 in for invoices and forms. One family: Liberation Sans (Arial metrics), or Liberation Serif for a formal letter with `serif=True`; both are embedded in the PDF. A one-page document should not look empty: if content fills under half the page, raise `base_pt` to 12 rather than adding filler.

## Numbers and money

- `localefmt.compute_totals(lines, tax_rate, currency, discount)` takes dicts with `quantity` and `unit_price` and returns exact `Decimal` line amounts, subtotal, tax and total, and raises `TotalMismatch` if they disagree. Say 3 x 120.00 = 360.00 in the script's assertion.
- `format_money(value, currency, locale)`, `format_number(value, places, locale)` and `format_date(date, locale)` give the locale's separators, symbol position and Indian grouping. One column uses one number of decimals.
- Do not add a tax, fee or discount the person did not state. A due date comes from stated terms or Net 30, and the reply says so.

## Fonts and scripts

`pdftools.installed_font_families()` lists what exists. The sandbox carries Liberation, DejaVu and the Noto families, including Noto Sans CJK (checked in the live sandbox on 2026-11-27), which cover Latin, Greek, Cyrillic, Devanagari, Bengali, Tamil, Arabic, Hebrew, Thai, Chinese, Japanese and Korean. If a script still has no font, `doc.warnings` says so, and the person must be told. Arabic and Hebrew paragraphs are set right to left automatically. Never use Unicode sub- or superscript characters; write them as normal text or restructure.

## Images

Place a PNG or JPEG by width; the helper reduces anything above 300 dpi at that width and warns below 150 dpi. Do not enlarge a small logo to fill space. Give `alt` text for anything that carries meaning.

## Known limits

- No multi-column body text, no charts drawn natively: render a chart to PNG first (matplotlib is available) at the width it will print, then place it with `image`.
- Fillable form fields cannot be created here; a form to print is a layout with ruled lines or boxes.
- Colour use: ink on white and one accent from the palette: the rule under the title, the table header band, labels and shaded boxes. No second accent.
