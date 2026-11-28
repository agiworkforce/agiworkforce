import contextlib
import io
import json
import re
import shutil
import sys
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from openpyxl.styles import Alignment, Border, Font, PatternFill, Side  # noqa: E402
from openpyxl.utils import get_column_letter  # noqa: E402

import docstyle  # noqa: E402
import inspect_xlsx  # noqa: E402
import recalc  # noqa: E402
import xlsx_helpers as xh  # noqa: E402

WORK_DIR = "/home/user/.work/xlsx"
CURRENCY_SYMBOLS = {
    "USD": ("$", 2),
    "EUR": ("\N{EURO SIGN}", 2),
    "GBP": ("\N{POUND SIGN}", 2),
    "INR": ("\N{INDIAN RUPEE SIGN}", 2),
    "JPY": ("\N{YEN SIGN}", 0),
    "CNY": ("CN\N{YEN SIGN}", 2),
    "CAD": ("CA$", 2),
    "AUD": ("A$", 2),
    "NZD": ("NZ$", 2),
    "CHF": ("CHF ", 2),
    "MXN": ("MX$", 2),
    "BRL": ("R$", 2),
    "KRW": ("\N{WON SIGN}", 0),
}
LOCALE_CURRENCY = {"US": "USD", "GB": "GBP", "IN": "INR", "JP": "JPY", "CA": "CAD", "AU": "AUD", "NZ": "NZD", "CH": "CHF", "MX": "MXN", "BR": "BRL", "KR": "KRW", "CN": "CNY"}
EURO_REGIONS = frozenset("AT BE CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK".split())
KINDS = ("text", "money", "number", "integer", "percent", "date")
TOTALLED = ("money", "number", "integer")
LONG_SHEET_ROWS = 15
TITLE_PT = 16
INVALID_SHEET = re.compile(r"[\\/?*\[\]:]")


def currency_for(currency=None, locale=None):
    if currency:
        return currency.upper(), "given"
    region = (locale or "en-US").replace("_", "-").split("-")[-1].upper()
    if region in EURO_REGIONS:
        return "EUR", "the locale's currency"
    return LOCALE_CURRENCY.get(region, "USD"), "the locale's currency"


def money_format(currency):
    symbol, places = CURRENCY_SYMBOLS.get(currency, (currency + " ", 2))
    body = "#,##0" + ("." + "0" * places if places else "")
    return f'"{symbol}"{body}'


def number_format(kind, currency):
    return {
        "money": money_format(currency),
        "number": xh.FMT_DECIMAL,
        "integer": xh.FMT_INTEGER,
        "percent": xh.FMT_PERCENT,
        "date": xh.FMT_DATE,
        "text": None,
    }[kind]


def sheet_name(text):
    cleaned = INVALID_SHEET.sub(" ", text).strip().strip("'")
    return (cleaned or "Sheet")[:31].strip()


def _font(**options):
    return Font(name=xh.FONT_NAME, size=options.pop("size", xh.FONT_SIZE), **options)


def ledger(
    out,
    title,
    columns,
    rows,
    *,
    total="Total",
    currency=None,
    locale=None,
    sheet=None,
    palette=None,
    note="Blue figures are inputs; the total is a formula and updates when they change.",
    work_dir=WORK_DIR,
):
    record = docstyle.Filled()
    colours = docstyle.palette(palette)
    headers = [name for name, _ in columns]
    kinds = [kind for _, kind in columns]
    if any(kind not in KINDS for kind in kinds):
        raise xh.WorkbookRuleError(f"column kinds are {', '.join(KINDS)}")
    if any(len(row) != len(columns) for row in rows):
        raise xh.WorkbookRuleError("every row needs one value per column")
    if any(kind == "money" for kind in kinds):
        code, why = currency_for(currency, locale)
        if why != "given":
            record.fill("Currency", code, why + "; none was named")
    else:
        code = currency or "USD"
    name = sheet_name(sheet or title)
    book = xh.Book()
    ws = book.sheet(name)
    first, header_row = 1, 3
    first_data = header_row + 1
    last_data = header_row + len(rows)
    total_row = last_data + 1 if total else None
    accent = PatternFill("solid", start_color=colours["accent"], end_color=colours["accent"])
    tint = PatternFill("solid", start_color=colours["tint"], end_color=colours["tint"])
    edge = Side(style="medium", color=colours["accent"])

    for offset, label in enumerate(headers):
        cell = ws.cell(row=header_row, column=first + offset, value=label)
        cell.font = _font(bold=True, color=colours["ink"])
        cell.fill = tint
        cell.border = Border(bottom=edge)
    ws.row_dimensions[header_row].height = 22

    sums = [Decimal(0)] * len(columns)
    for index, values in enumerate(rows):
        row = first_data + index
        for offset, value in enumerate(values):
            kind = kinds[offset]
            ref = f"{get_column_letter(first + offset)}{row}"
            if kind == "text":
                book.put(ws, ref, value)
                ws[ref].font = _font(color=colours["ink"])
                continue
            stored = Decimal(str(value)) if kind in TOTALLED + ("percent",) else value
            book.put(ws, ref, stored, fmt=number_format(kind, code), role="input")
            ws[ref].fill = PatternFill(fill_type=None)
            if kind in TOTALLED:
                sums[offset] += Decimal(str(value))

    if total_row:
        label = ws.cell(row=total_row, column=first, value=total)
        for offset, kind in enumerate(kinds):
            column = get_column_letter(first + offset)
            ref = f"{column}{total_row}"
            if offset and kind in TOTALLED:
                book.put(ws, ref, f"=SUM({column}{first_data}:{column}{last_data})", fmt=number_format(kind, code), role="total", expect=sums[offset])
            cell = ws[ref]
            cell.font = _font(bold=True, color=colours["white"])
            cell.fill = accent
            cell.border = Border()
        label.font = _font(bold=True, color=colours["white"])
        ws.row_dimensions[total_row].height = 22

    for row in range(header_row, (total_row or last_data) + 1):
        for offset, kind in enumerate(kinds):
            cell = ws.cell(row=row, column=first + offset)
            cell.alignment = Alignment(horizontal="left" if kind == "text" else "right", vertical="center", indent=1)
    if len(rows) >= LONG_SHEET_ROWS:
        ws.freeze_panes = ws.cell(row=first_data, column=1)
    book.fit_columns(ws, padding=4.0)
    if note:
        note_row = (total_row or last_data) + 2
        book.put(ws, f"A{note_row}", note, role="note")
        ws[f"A{note_row}"].font = _font(italic=True, color=colours["muted"])

    width = sum(ws.column_dimensions[get_column_letter(first + i)].width or 10 for i in range(len(columns)))
    needed = len(title) * 1.6 + 4
    if width < needed:
        last = get_column_letter(first + len(columns) - 1)
        ws.column_dimensions[last].width = round(ws.column_dimensions[last].width + needed - width, 1)
    for offset in range(len(columns)):
        cell = ws.cell(row=1, column=first + offset)
        cell.fill = accent
    title_cell = ws.cell(row=1, column=first, value=title)
    title_cell.font = _font(bold=True, color=colours["white"], size=TITLE_PT)
    title_cell.alignment = Alignment(vertical="center", indent=1)
    ws.row_dimensions[1].height = 32
    ws.sheet_view.showGridLines = False

    work = Path(work_dir)
    build, final, manifest = work / "build.xlsx", work / "final.xlsx", work / "manifest.json"
    book.save(str(build), str(manifest))
    captured = io.StringIO()
    with contextlib.redirect_stdout(captured):
        code_exit = recalc.main(["--input", str(build), "--output", str(final), "--workdir", str(work / "recalc")])
    line = captured.getvalue().strip().splitlines()[-1]
    print(line)
    calculated = json.loads(line)
    summary = {"file": str(out), "sheet": name, "formulas": calculated["formulas"], "errors": calculated["errors"]}
    if code_exit == recalc.EXIT_ENGINE_MISSING:
        summary["problems"] = ["no calculation engine: nothing delivered; use create_office_file and say it was not recalculated"]
        summary["file"] = None
    else:
        report = inspect_xlsx.inspect(str(final), str(manifest))
        summary["problems"] = report["failures"] + ([] if not calculated["errors"] else ["recalculation errors"])
        summary["warnings"] = report["warnings"]
        if not summary["problems"]:
            Path(out).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(final, out)
        else:
            summary["file"] = None
    summary["totals"] = {headers[i]: str(sums[i]) for i, kind in enumerate(kinds) if i and kind in TOTALLED}
    summary.update(record.as_dict())
    print(json.dumps(summary, ensure_ascii=False))
    return summary
