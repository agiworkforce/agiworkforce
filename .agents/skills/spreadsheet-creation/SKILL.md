---
name: spreadsheet-creation
description: Use when the person wants to build, fix or extend an Excel workbook, budget, tracker, model, data table or CSV file. Makes a live, formatted, checked .xlsx or an exact .csv.
version: 3.0.0
formats: [xlsx, csv]
requires:
  tools: [create_office_file]
---

# Spreadsheet creation

Use the sandbox path below only when this turn offers both `execute_code` and `render_pages`. Otherwise use `create_office_file` (formulas written as `=...`, exact text values as strings, a sheet `chart` from cell ranges when asked), say nothing about the sandbox, and tell the person the file was not looked at here. To change a workbook made earlier in the chat, send the whole updated workbook with `replaces_file_id` set to the earlier file id; never answer with steps to edit it by hand.

The working directory is `/home/user`; a file saved there comes back as a file card, so do not also call `create_office_file` for it. SKILL is `/home/user/.skills/spreadsheet-creation` (read-only; run `python3 -B SKILL/scripts/<script>`, no file is executable). Keep every work file in `/home/user/.work/xlsx`: hidden folders are not attached. Only the finished file goes in `/home/user`.

When this skill loads on a turn with the sandbox, `scripts/preflight.py` has already run there: its output follows as `<skill_preflight>`, with the tools found and every `sheetkit` and `xlsx_helpers` signature. Do not check tools or print signatures yourself; your first code cell builds the file. If it says `MISSING` (a missing import counts), use `create_office_file` (now offered) and say what was missing. If no `<skill_preflight>` follows, `ledger` checks its tools itself and a helper build starts with `import shutil; assert shutil.which("soffice"), "MISSING soffice"`.

A CSV, or a table with nothing derived and no formatting asked: CSV section. Anything else: build with code.

## Design first

Before any code, decide in one line each: the sheet name (the subject, such as "Monthly Budget"), the columns and their kinds, which cells are inputs and which are formulas, the currency, and the palette (graphite by default; ocean, evergreen, terracotta, plum or midnight by topic).

- Currency: the one the person named; if none, their locale's (USD for en-US) and say so in the reply. Percentages stored as 0.075 with a percent format, dates as dates.
- Inputs in blue, formulas in black, every derived value a formula (never a pasted total). A note row says which cells are inputs.
- The look: a title band in the accent colour, a shaded header row with a rule under it, the total row in the accent colour with white bold text, Arial 11 throughout (Excel has it, and the sandbox draws it with Liberation Sans, the same metrics, so widths fit), no gridlines, columns sized to their content, the header frozen from 15 rows on. Never invent figures; label estimates.

## Build: one cell

A list with a total (budget, expenses, inventory, price list) is one call. It builds, recalculates through `recalc.py`, inspects, and only then copies the file to `out`. It prints the recalc JSON line, then one summary line with `errors`, `problems`, `totals`, `filled`.

```python
import sys; sys.path.insert(0, "/home/user/.skills/spreadsheet-creation/scripts")
import sheetkit
sheetkit.ledger("/home/user/Monthly_Budget.xlsx", "Monthly Budget",
                [("Category", "text"), ("Monthly amount", "money")],
                [("Rent", 1200), ("Groceries", "400.50"), ("Transport", 150)], locale="en-US")
```

Column kinds: `text`, `money`, `number`, `integer`, `percent`, `date`. `currency="EUR"`, `palette=`, `total=None` (no total row), `note=None`, `sheet=`. Money, number and integer columns get a `=SUM(...)` total checked against the sum computed in Python. When `file` in the summary is null, nothing was delivered: read `problems`.

Anything else (a model with assumptions, several sheets, charts, lookups) is built with the helper library. Write and run `/home/user/.work/xlsx/build.py`:

```python
import sys; sys.path.insert(0, "/home/user/.skills/spreadsheet-creation/scripts")
from decimal import Decimal
from xlsx_helpers import *
book = Book(); ws = book.sheet("Budget")
book.header(ws, ["Category", "Amount"])
book.put(ws, "A2", "Rent"); book.put(ws, "B2", 1200, fmt=FMT_DECIMAL, role="input")
book.put(ws, "A3", "Food"); book.put(ws, "B3", Decimal("400.50"), fmt=FMT_DECIMAL, role="input")
book.put(ws, "A4", "Total", bold=True)
book.put(ws, "B4", "=SUM(B2:B3)", fmt=FMT_DECIMAL, role="total", expect=Decimal("1600.50"))
book.fit_columns(ws)
book.save("/home/user/.work/xlsx/build.xlsx", "/home/user/.work/xlsx/manifest.json")
```

- Numbers are numbers, dates are `datetime.date`, text is text; IDs and leading zeros are strings. Never write "$1,200" or "7.5%" as text: store 1200 with a format and 0.075 with `FMT_PERCENT`.
- Set every format: `sheetkit.money_format("USD")` for money, `FMT_DECIMAL`, `FMT_PERCENT`, `FMT_DATE`, `FMT_INTEGER`.
- Rates and assumptions sit in labelled cells (or `book.name(...)`) that formulas point to; no constants inside formulas. Classic functions only: SUM, IF, SUMIF, AVERAGE, ROUND, VLOOKUP, INDEX/MATCH. No XLOOKUP, FILTER, LET or dynamic arrays. Commas between arguments.
- `expect=` on each total that matters, computed in Python from the same inputs and apart from the formula.
- `book.header` styles and freezes the header row. A list of 10 or more rows gets `book.table(...)` or `book.filter(...)`, with totals outside it. `role="input"` marks cells the person is meant to change. One sheet per subject, short names, no merged cells.
- Charts only when asked or clearly useful: `book.chart(ws, "bar"|"line"|"pie", title, data_ref, categories_ref, anchor)` from the sheet's own ranges.
- `book.fit_columns(ws)` last. Detail: `SKILL/reference/build-details.md`.

## Recalculate and inspect

The `ledger` call has already done this step. For a workbook built with the helpers, repeat at most 4 rounds:

```
python3 -B SKILL/scripts/recalc.py --input /home/user/.work/xlsx/build.xlsx --output /home/user/.work/xlsx/final.xlsx
python3 -B SKILL/scripts/inspect_xlsx.py --file /home/user/.work/xlsx/final.xlsx --manifest /home/user/.work/xlsx/manifest.json
```

`recalc.py` recalculates in LibreOffice and prints one JSON line, `{"errors":[{"sheet","cell","value"}],"formulas":n}`. Deliver only when `errors` is empty. Exit 3 means no calculation engine: no file is written, so use `create_office_file`, which works out its formulas' values itself.
Checklist before delivering:

- inspect says `ok: true`: no #REF!, #DIV/0!, #NAME?, #VALUE!, circular or uncomputed cell, every `expect` matched, formats and names survived, no `####`.
- Each warning is fixed or understood (typed numbers in a Total row, numbers stored as text, cut-off text).
- Each sheet was looked at (next section): no cut-off column or unreadable width.
  If `errors` is still not empty after 4 rounds, do not deliver the workbook: say what is wrong. Otherwise copy `final.xlsx` to `/home/user` under a descriptive name.

## Look at the sheets

This look is mandatory before delivering. Call `render_pages` with the path relative to `/home/user` (`Monthly_Budget.xlsx` after a `ledger` call, `.work/xlsx/final.xlsx` before delivery otherwise; optional `first_page` and `last_page`; 6 pages a call, 18 a turn). The images arrive after the result. Never print a PNG from `execute_code`: it would be shown to the person as a chart. Look for: `###` or cut-off text, a title band shorter than its title, a total row that is not visibly marked, an input that is not blue. Fix and rerun, at most two more rounds. If the tool says the model cannot view images, tell the person the layout was not viewed. `scripts/render.py` is for machine checks only.

## CSV

Exact text as asked: pass every value whose form matters as a string (`"1.20"`, `"007"`), never a number. Plain rows: `write_csv` on a turn with the sandbox, otherwise `create_office_file` format csv with string cells. Data built in code: `write_csv`, which reads the file back and fails on any difference. Both write comma, UTF-8, CRLF, header row first, no formulas; say that in the reply. In a CSV from `create_office_file`, a text value starting with `=`, `+`, `-` or `@` (a phone number, a handle) is written with a leading apostrophe so a spreadsheet does not run it; plain numbers such as -5 are not.

```python
from xlsx_helpers import write_csv, fixed
write_csv("fruit-prices.csv", [["fruit", "price"], ["apple", "1.20"], ["plum", fixed(2.1, 2)]])
```

`delimiter=";"` only when asked; `bom=True` only for Excel with non-ASCII text.

## Edit an attached workbook

Copy the original aside. `openpyxl.load_workbook(path)` (never `data_only=True`), change only the cells asked for, save to `/home/user/.work/xlsx/build.xlsx`, then recalculate (no engine: no file, say the edit needs recalculation not available here) and inspect with `--reference <original> --changed "Sheet!B2,Sheet!D5:D9"` (add `--allow-new-sheets` only when asked). Any other changed cell, lost chart, image, pivot table, macro or format fails: do not deliver, say what cannot be kept. Detail: `SKILL/reference/edit-and-csv.md`.

## Tell the person

Two or three plain sentences: what the workbook holds and the total, which cells are inputs (the blue ones) and that the total is a formula, and what you assumed (the `filled` list, such as the currency). Do not describe the process.
