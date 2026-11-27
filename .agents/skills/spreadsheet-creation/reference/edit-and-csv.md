# Editing an attached workbook, and CSV

## Editing

1. Find the attachment in the workspace; keep the original untouched (`cp` it to `/home/user/.work/xlsx/original.xlsx`).
2. Look first: list sheets, used ranges, formulas, charts, tables, defined names. Say which parts the change touches.
3. `wb = openpyxl.load_workbook(path)` with no `data_only` (that would replace every formula with its last value). Change only the asked cells; a new row inside a summed range needs the formula range to grow with it.
4. Save to `/home/user/.work/xlsx/build.xlsx`, run `recalc.py` (exit 3 means there is no engine, no file is written and the edit cannot be delivered; any entry in `errors` also blocks delivery), then `inspect_xlsx.py --file final.xlsx --reference original.xlsx --changed "Sheet!B2:B9"`.
5. Delivered file keeps the original's formulas, formats, widths, frozen panes, merged cells, conditional formats, validations and every other sheet. The inspector fails otherwise.
6. When the inspector reports lost charts, images, pivots, macros, slicers or sparklines, do not deliver this file: tell the person which part cannot be kept and offer the edit as written instructions or a copy without it.
7. `.xls` and `.xlsm`: convert or refuse; do not rename the extension.

## CSV

- Delimiter comma unless asked; semicolon for locales that use a decimal comma. Encoding UTF-8. Line ending CRLF. One header row. Quote only where needed (the writer does).
- `1.20` stays `1.20` only as the string `"1.20"` or `fixed(1.2, 2)`: a number loses trailing zeros. Same for leading zeros (`"007"`) and long IDs.
- Dates as ISO text (`2026-01-31`) unless another form was asked.
- A CSV holds no formulas, formatting or several sheets. If the person needs those, build an .xlsx and say so.
- Reading an attached CSV: `read_csv(path, delimiter=",", encoding="utf-8")` returns text rows, nothing converted.
