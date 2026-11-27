import argparse
import datetime as dt
import json
import re
import sys
import zipfile
from decimal import Decimal, InvalidOperation
from pathlib import Path

from openpyxl import load_workbook
from openpyxl.worksheet.formula import ArrayFormula

sys.path.insert(0, str(Path(__file__).resolve().parent))
from recalc import empty_text_results  # noqa: E402
from xlsx_helpers import ERROR_VALUES, display_text, normalize_formula  # noqa: E402

MAX_CELLS = 300_000
MAX_LISTED = 40
DEFAULT_COLUMN_WIDTH = 8.43
TOTAL_LABEL = re.compile(r"^\s*(grand\s+)?(sub)?(total|sum|average|mean|difference|balance|net)\b", re.IGNORECASE)
NUMERIC_TEXT = re.compile(r"^\s*[-+]?[$€£]?\s?\d[\d,]*(\.\d+)?%?\s*$")
NEW_FUNCTIONS = re.compile(
    r"\b(XLOOKUP|XMATCH|FILTER|SORT|SORTBY|UNIQUE|SEQUENCE|LET|LAMBDA|RANDARRAY|TEXTSPLIT|VSTACK|HSTACK)\s*\(",
    re.IGNORECASE,
)
LOSSY_PART_PREFIXES = {
    "charts": "xl/charts/chart",
    "drawings": "xl/drawings/drawing",
    "images": "xl/media/",
    "pivot tables": "xl/pivotTables/",
    "pivot caches": "xl/pivotCache/",
    "external links": "xl/externalLinks/",
    "macros": "xl/vbaProject",
    "comments": "xl/comments",
    "slicers": "xl/slicers/",
    "tables": "xl/tables/",
    "form controls": "xl/ctrlProps/",
}


def visual_length(text):
    return sum(0.5 if char in ",.:' " else 1 for char in text)


def formula_text(cell):
    value = cell.value
    return value.text if isinstance(value, ArrayFormula) else value


def is_error(value):
    return isinstance(value, str) and (value in ERROR_VALUES or value.startswith("Err:"))


def part_counts(path):
    counts = {label: 0 for label in LOSSY_PART_PREFIXES}
    sparklines = 0
    with zipfile.ZipFile(path) as archive:
        for name in archive.namelist():
            for label, prefix in LOSSY_PART_PREFIXES.items():
                if name.startswith(prefix):
                    counts[label] += 1
            if name.startswith("xl/worksheets/sheet"):
                sparklines += archive.read(name).count(b"sparklineGroup>")
    counts["sparklines"] = sparklines
    return counts


def parse_ranges(text):
    allowed = []
    for item in filter(None, (part.strip() for part in (text or "").split(","))):
        sheet, _, cells = item.rpartition("!")
        sheet = sheet.strip("'")
        first, _, last = cells.replace("$", "").partition(":")
        allowed.append((sheet or None, first, last or first))
    return allowed


def in_allowed(allowed, sheet, coordinate):
    from openpyxl.utils.cell import coordinate_from_string, column_index_from_string

    column, row = coordinate_from_string(coordinate)
    column = column_index_from_string(column)
    for allowed_sheet, first, last in allowed:
        if allowed_sheet not in (None, sheet):
            continue
        first_column, first_row = coordinate_from_string(first)
        last_column, last_row = coordinate_from_string(last)
        if (
            column_index_from_string(first_column) <= column <= column_index_from_string(last_column)
            and first_row <= row <= last_row
        ):
            return True
    return False


class Report:
    def __init__(self):
        self.failures, self.warnings, self.stats = [], [], {}

    def fail(self, message):
        self.failures.append(message)

    def warn(self, message):
        self.warnings.append(message)

    def as_dict(self):
        return {
            "ok": not self.failures,
        "verified": self.stats.get("verified", True),
            "failures": self.failures[:MAX_LISTED],
            "failure_count": len(self.failures),
            "warnings": self.warnings[:MAX_LISTED],
            "warning_count": len(self.warnings),
            "stats": self.stats,
        }


def column_width(ws, letter):
    dimension = ws.column_dimensions.get(letter)
    if dimension is not None and dimension.width:
        return dimension.width
    return DEFAULT_COLUMN_WIDTH


def check_cells(formulas, values, report, allow_uncomputed, empty_results):
    formula_count, checked = 0, 0
    for ws in formulas.worksheets:
        value_ws = values[ws.title]
        numeric_columns, text_numbers = {}, []
        row_state = {}
        for row in ws.iter_rows():
            for cell in row:
                if cell.value is None:
                    continue
                checked += 1
                if checked > MAX_CELLS:
                    report.warn(f"stopped after {MAX_CELLS} cells")
                    return formula_count
                where = f"{ws.title}!{cell.coordinate}"
                shown = value_ws[cell.coordinate].value
                if cell.data_type == "f":
                    formula_count += 1
                    text = formula_text(cell)
                    if any(token in str(text) for token in ERROR_VALUES):
                        report.fail(f"{where} formula contains an error literal: {text}")
                    if NEW_FUNCTIONS.search(str(text)) or "_xlfn" in str(text):
                        report.warn(f"{where} uses a function older Excel versions lack: {text}")
                    if shown is None and (ws.title, cell.coordinate) in empty_results:
                        shown = ""
                    elif shown is None:
                        if not allow_uncomputed:
                            report.fail(f"{where} formula has no calculated value: {text}")
                    elif is_error(shown):
                        report.fail(f"{where} shows {shown} for {text}")
                    state = row_state.setdefault(cell.row, {"formula": False, "constant": False})
                    state["formula"] = True
                    if isinstance(shown, (int, float)):
                        numeric_columns[cell.column_letter] = numeric_columns.get(cell.column_letter, 0) + 1
                else:
                    if is_error(cell.value):
                        report.fail(f"{where} holds the error value {cell.value}")
                    if isinstance(cell.value, (int, float)) and not isinstance(cell.value, bool):
                        numeric_columns[cell.column_letter] = numeric_columns.get(cell.column_letter, 0) + 1
                        row_state.setdefault(cell.row, {"formula": False, "constant": False})["constant"] = True
                    elif isinstance(cell.value, str) and NUMERIC_TEXT.match(cell.value) and cell.number_format != "@":
                        text_numbers.append((cell.column_letter, where, cell.value))
                display = display_text(shown if cell.data_type == "f" else cell.value, cell.number_format)
                width = column_width(ws, cell.column_letter)
                numeric = isinstance(shown if cell.data_type == "f" else cell.value, (int, float, dt.date, dt.datetime))
                if numeric and display and visual_length(display) + 1 > width:
                    report.fail(f"{where} shows #### because column {cell.column_letter} is {width} wide for {display!r}")
        for letter, where, text in text_numbers:
            if numeric_columns.get(letter):
                report.warn(f"{where} holds the number {text!r} as text in a column of real numbers")
        for row_number, state in row_state.items():
            if state["constant"] and not state["formula"]:
                label = next(
                    (c.value for c in ws[row_number] if isinstance(c.value, str) and c.data_type != "f"), None
                )
                if label and TOTAL_LABEL.match(label):
                    report.warn(f"{ws.title} row {row_number} is labelled {label!r} but holds typed numbers, not formulas")
        if ws.max_row >= 10 and ws.freeze_panes is None:
            report.warn(f"{ws.title} has {ws.max_row} rows and no frozen header row")
        for letter in {c.column_letter for r in ws.iter_rows() for c in r if isinstance(c.value, str) and c.data_type != "f"}:
            width = column_width(ws, letter)
            for cell in ws[letter]:
                if not isinstance(cell.value, str) or cell.data_type == "f" or cell.alignment.wrap_text:
                    continue
                neighbour = ws.cell(row=cell.row, column=cell.column + 1).value
                longest = max(len(line) for line in cell.value.split("\n"))
                if neighbour is not None and longest > width * 1.05:
                    report.warn(f"{ws.title}!{cell.coordinate} text is cut off by the next cell (column {letter} is {width} wide)")
    return formula_count


def check_manifest(manifest, formulas, values, report, compare_values):
    for entry in manifest["cells"]:
        sheet, ref = entry["sheet"], entry["ref"]
        where = f"{sheet}!{ref}"
        if sheet not in formulas.sheetnames:
            report.fail(f"{where} sheet is missing")
            continue
        cell = formulas[sheet][ref]
        if entry.get("formula"):
            if cell.data_type != "f":
                report.fail(f"{where} should hold the formula {entry['formula']} but holds {cell.value!r}")
                continue
            if normalize_formula(formula_text(cell)) != normalize_formula(entry["formula"]):
                report.fail(f"{where} formula is {formula_text(cell)}, expected {entry['formula']}")
        if cell.number_format != entry["format"]:
            report.fail(f"{where} number format is {cell.number_format!r}, expected {entry['format']!r}")
        if entry.get("expect") is None or not compare_values:
            continue
        actual = values[sheet][ref].value
        expected = entry["expect"]
        if isinstance(expected, (bool, str)) and not re.match(r"^-?\d", str(expected)):
            if actual != expected:
                report.fail(f"{where} value is {actual!r}, expected {expected!r}")
            continue
        try:
            difference = abs(Decimal(repr(actual) if isinstance(actual, float) else str(actual)) - Decimal(expected))
        except (InvalidOperation, ValueError):
            report.fail(f"{where} value is {actual!r}, expected {expected}")
            continue
        tolerance = max(Decimal("1e-6"), abs(Decimal(expected)) * Decimal("1e-9"))
        if difference > tolerance:
            report.fail(f"{where} value is {actual}, an independent calculation gives {expected}")
            continue
        shown = display_text(actual, cell.number_format)
        if entry.get("display") is not None and shown != entry["display"]:
            report.fail(f"{where} displays {shown!r}, expected {entry['display']!r}")
    for name in manifest.get("names", []):
        if name["name"] not in formulas.defined_names:
            report.fail(f"defined name {name['name']} is missing")
    for sheet, table_names in manifest.get("tables", {}).items():
        have = set(formulas[sheet].tables.keys()) if sheet in formulas.sheetnames else set()
        for table_name in table_names:
            if table_name not in have:
                report.fail(f"{sheet} lost the table {table_name}")
    for sheet, count in manifest.get("charts", {}).items():
        if sheet in formulas.sheetnames and len(formulas[sheet]._charts) < count:
            report.fail(f"{sheet} has {len(formulas[sheet]._charts)} charts, expected {count}")
    for sheet in manifest.get("sheets", []):
        if sheet not in formulas.sheetnames:
            report.fail(f"sheet {sheet} is missing")


def check_against_reference(reference_path, candidate_path, formulas, allowed, allow_new_sheets, report):
    before = load_workbook(reference_path)
    for title in before.sheetnames:
        if title not in formulas.sheetnames:
            report.fail(f"sheet {title} was removed")
    if not allow_new_sheets:
        for title in formulas.sheetnames:
            if title not in before.sheetnames:
                report.fail(f"sheet {title} was added but the person did not ask for a new sheet")
    old_parts, new_parts = part_counts(reference_path), part_counts(candidate_path)
    for label, count in old_parts.items():
        if new_parts[label] < count:
            report.fail(f"the file lost {count - new_parts[label]} {label}; this method cannot keep them")
    changed = 0
    for ws in before.worksheets:
        if ws.title not in formulas.sheetnames:
            continue
        other = formulas[ws.title]
        coordinates = {c.coordinate for r in ws.iter_rows() for c in r} | {c.coordinate for r in other.iter_rows() for c in r}
        for coordinate in coordinates:
            old, new = ws[coordinate], other[coordinate]
            old_value = formula_text(old) if old.data_type == "f" else old.value
            new_value = formula_text(new) if new.data_type == "f" else new.value
            if old_value == new_value and old.number_format == new.number_format:
                continue
            if in_allowed(allowed, ws.title, coordinate):
                changed += 1
                continue
            report.fail(f"{ws.title}!{coordinate} changed from {old_value!r} to {new_value!r} outside the cells asked for")
        if sorted(map(str, ws.merged_cells.ranges)) != sorted(map(str, other.merged_cells.ranges)):
            report.fail(f"{ws.title} merged cells changed")
        if ws.freeze_panes != other.freeze_panes:
            report.fail(f"{ws.title} frozen panes changed")
        for letter, dimension in ws.column_dimensions.items():
            if dimension.width and abs((other.column_dimensions[letter].width or 0) - dimension.width) > 0.5:
                report.fail(f"{ws.title} column {letter} width changed")
        if len(ws.conditional_formatting) != len(other.conditional_formatting):
            report.fail(f"{ws.title} conditional formats changed")
        if len(ws.data_validations.dataValidation) != len(other.data_validations.dataValidation):
            report.fail(f"{ws.title} data validations changed")
    report.stats["cells_changed_as_asked"] = changed


def inspect(path, manifest_path=None, reference=None, changed=None, allow_new_sheets=False, allow_uncomputed=False):
    report = Report()
    formulas = load_workbook(path)
    values = load_workbook(path, data_only=True)
    report.stats["sheets"] = formulas.sheetnames
    report.stats["verified"] = not allow_uncomputed
    report.stats["formulas"] = check_cells(formulas, values, report, allow_uncomputed, empty_text_results(path))
    if allow_uncomputed:
        report.warn("no calculation engine ran: formula results and totals are NOT verified, only formula text and formats")
    if manifest_path:
        check_manifest(
            json.loads(Path(manifest_path).read_text(encoding="utf-8")), formulas, values, report, not allow_uncomputed
        )
    if reference:
        check_against_reference(reference, path, formulas, parse_ranges(changed), allow_new_sheets, report)
    return report.as_dict()


def main(argv=None):
    parser = argparse.ArgumentParser(description="Inspect a calculated workbook and report what is wrong with it.")
    parser.add_argument("--file", required=True)
    parser.add_argument("--manifest", default=None)
    parser.add_argument("--reference", default=None)
    parser.add_argument("--changed", default=None)
    parser.add_argument("--allow-new-sheets", action="store_true")
    parser.add_argument("--allow-uncomputed", action="store_true")
    args = parser.parse_args(argv)
    result = inspect(
        args.file,
        args.manifest,
        args.reference,
        args.changed,
        args.allow_new_sheets,
        args.allow_uncomputed,
    )
    print(json.dumps(result, indent=1))
    if not result["ok"]:
        return 1
    return 0 if result["verified"] else 2


if __name__ == "__main__":
    sys.exit(main())
