# Build details

Read only the part you need.

## One-call lists (`sheetkit.py`)

- `ledger(out, title, columns, rows, total="Total", currency=None, locale=None, sheet=None, palette=None, note=..., work_dir=...)`: title band, shaded header, blue inputs, a `=SUM` total row in the accent colour, a note row, Arial 11, fitted widths, frozen header from 15 rows. It recalculates and inspects before copying to `out`.
- The palettes and their contrast check live in `docstyle.py`, the same file as in the Word and PDF skills.

## Library calls (`xlsx_helpers.py`)

- `Book()`; `book.sheet(name)` checks the name (31 characters, none of `\ / ? * [ ] :`, unique).
- `book.put(ws, "B2", value, fmt=None, role=None, bold=None, wrap=False, align=None, expect=None, display=None)`. A string starting with `=` is a formula; `Text("=x")` forces text. `role` is `input`, `calc`, `label`, `total` or `note`. A float with no `fmt` gets two or more decimals, a date gets `yyyy-mm-dd`.
- `book.put_row(ws, row, values, fmts=[...])`, `book.put_rows(ws, first_row, rows, fmts=[...])`; `book.header(ws, labels, row=1)`; `book.filter(ws, "A1:D50")`; `book.table(ws, "A1:D50", "Expenses")` (unique text headers, no spaces in the name); `book.name("TaxRate", ws, "B1")`; `book.chart(...)`; `book.fit_columns(ws)`; `book.save(path, manifest_path)`.
- `expect=` registers the value you computed in Python (use `Decimal`); `display=` pins the exact shown text such as `"$1,600.50"`.
- `display_text(value, fmt)` gives the text a cell shows; use it to check your own numbers.

## Formats

| Use                                                                | Format                                                                                                        |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| money                                                              | `sheetkit.money_format("USD")`: the named currency, else the locale's (`sheetkit.currency_for(None, locale)`) |
| plain decimals                                                     | `FMT_DECIMAL` `#,##0.00`                                                                                      |
| count                                                              | `FMT_INTEGER`                                                                                                 |
| percent (store 0.075)                                              | `FMT_PERCENT` `0.0%`, or `"0%"`                                                                               |
| date                                                               | `FMT_DATE`, or `"dd/mm/yyyy"` when the person's locale is clear                                               |
| text that looks like a number                                      | leave as string; `"@"` to force text                                                                          |
| Years as plain integers use General so 2026 shows without a comma. |

## Formulas

- Same-sheet and cross-sheet references (`='Rates'!B2` or a defined name). Absolute `$B$2` for one fixed input, relative for a column fill; write each row's formula explicitly in a loop.
- Totals: `=SUM(B2:B13)`; rates: `=IF(B3=0,0,C3/B3)` to avoid #DIV/0!; rounding where money is paid: `=ROUND(B2*B3,2)`.
- A column of running totals, differences, shares or growth is one formula per row, never typed.
- Do not use XLOOKUP, FILTER, SORT, UNIQUE, LET, LAMBDA, SEQUENCE or any spill formula: the inspector warns and older Excel shows #NAME?.
- Where Excel and the person's locale disagree on separators, the file still stores English function names and commas.

## Layout

- Inputs and assumptions on the first or a separate `Inputs` sheet when a model has more than a handful; calculations and summary on their own sheets. Label units in headers (`Amount (USD)`).
- Financial models: blue input cells (the `input` role), black formulas, a short note row stating sources and assumptions with `role="note"`; estimates labelled as estimates.
- Width and wrap: `fit_columns` clamps to 60 characters and wraps longer text. Put long notes in their own column.
- A chart needs a header row above its data; `data_ref` includes the header cell (`B1:B13`) and `categories_ref` excludes it (`A2:A13`). Place it to the right of the data (`anchor="F2"`) so it covers no cell.
- Axis: bar and area charts keep their zero baseline. `recalc.py` starts the value axis of a line chart a little below its lowest value, on a round step, so a trend is not flattened against zero; it reads the recalculated results, so charts over formula cells are covered. It leaves the axis alone when the data touch or cross zero and when a minimum is already set.
- Data over about 50,000 rows: build it with `book.put_rows`, skip per-cell styling, and check the file size.

## Rendering and widths

Rendered widths depend on installed fonts; `fit_columns` pads for that. If the render shows `###` or cut text, widen the column (`ws.column_dimensions["B"].width = 18`) and rerun.
