import csv
import datetime as dt
import io
import json
import re
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

from openpyxl import Workbook
from openpyxl.chart import BarChart, LineChart, PieChart, Reference
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.utils.indexed_list import IndexedList
from openpyxl.utils.cell import coordinate_from_string, column_index_from_string
from openpyxl.workbook.defined_name import DefinedName
from openpyxl.worksheet.table import Table, TableStyleInfo

FMT_GENERAL = "General"
FMT_TEXT = "@"
FMT_INTEGER = "#,##0"
FMT_DECIMAL = "#,##0.00"
FMT_PERCENT = "0.0%"
FMT_DATE = "yyyy-mm-dd"
FMT_DATETIME = "yyyy-mm-dd hh:mm"

ERROR_VALUES = frozenset({"#REF!", "#DIV/0!", "#NAME?", "#VALUE!", "#N/A", "#NUM!", "#NULL!", "#SPILL!", "#CALC!"})

INPUT_FONT_COLOR = "0000FF"
INPUT_FILL_COLOR = "FFF8DC"
HEADER_FILL_COLOR = "1F3864"
HEADER_FONT_COLOR = "FFFFFF"
FONT_NAME = "Arial"
FONT_SIZE = 11
MAX_COLUMN_WIDTH = 60
MIN_COLUMN_WIDTH = 8
INVALID_SHEET_CHARACTERS = re.compile(r"[\\/?*\[\]:]")
TABLE_NAME = re.compile(r"^[A-Za-z_][A-Za-z0-9_.]*$")
CELL_REF = re.compile(r"^\$?[A-Z]{1,3}\$?[0-9]{1,7}$")
ROLES = ("input", "calc", "label", "total", "note")


class WorkbookRuleError(ValueError):
    pass


class Text(str):
    pass


def currency_format(symbol="$", decimals=2):
    zeros = "0" * decimals
    body = "#,##0." + zeros if decimals else "#,##0"
    return f'"{symbol}"{body}'


def inferred_number_format(value):
    if isinstance(value, (bool, int)):
        return FMT_GENERAL
    decimals = max(2, min(6, -_decimal(value).as_tuple().exponent))
    return "#,##0." + "0" * decimals


def _decimal(value):
    return Decimal(repr(value)) if isinstance(value, float) else Decimal(value)


def _strip_format_tags(section):
    section = re.sub(r"\[\$([^\]\-]*)(?:-[^\]]*)?\]", lambda m: '"' + m.group(1) + '"', section)
    return re.sub(r"\[[^\]]*\]", "", section)


def _split_sections(fmt):
    sections, current, quoted = [], [], False
    for char in fmt:
        if char == '"':
            quoted = not quoted
        if char == ";" and not quoted:
            sections.append("".join(current))
            current = []
        else:
            current.append(char)
    sections.append("".join(current))
    return sections


def _literals(text):
    out, index = [], 0
    while index < len(text):
        char = text[index]
        if char == '"':
            end = text.find('"', index + 1)
            end = len(text) if end < 0 else end
            out.append(text[index + 1 : end])
            index = end + 1
            continue
        if char == "\\" and index + 1 < len(text):
            out.append(text[index + 1])
            index += 2
            continue
        if char == "_":
            out.append(" ")
            index += 2
            continue
        if char == "*":
            index += 2
            continue
        out.append(char)
        index += 1
    return "".join(out)


_DATE_TOKEN = re.compile(r"yyyy|yy|mmmm|mmm|mm|m|dddd|ddd|dd|d|hh|h|ss|s|AM/PM|am/pm", re.IGNORECASE)


def _is_date_format(section):
    unquoted = re.sub(r'"[^"]*"|\\.|\[[^\]]*\]', "", section)
    return bool(re.search(r"[ymdhs]", unquoted, re.IGNORECASE)) and not re.search(r"[0#?]", unquoted)


def _format_date(value, section):
    if isinstance(value, dt.time):
        value = dt.datetime.combine(dt.date(2000, 1, 1), value)
    elif not isinstance(value, dt.datetime):
        value = dt.datetime.combine(value, dt.time())
    section = _strip_format_tags(section)
    has_meridiem = bool(re.search(r"AM/PM", section, re.IGNORECASE))
    tokens = list(_DATE_TOKEN.finditer(section))
    out, last = [], 0
    for position, match in enumerate(tokens):
        out.append(_literals(section[last : match.start()]))
        token = match.group(0).lower()
        previous = section[: match.start()].lower()
        following = section[match.end() :].lower()
        minutes = token in ("m", "mm") and (re.search(r"h[^a-z]*$", previous) or re.match(r"[^a-z]*s", following))
        if token in ("yyyy",):
            out.append(f"{value.year:04d}")
        elif token == "yy":
            out.append(f"{value.year % 100:02d}")
        elif minutes:
            out.append(f"{value.minute:02d}" if token == "mm" else str(value.minute))
        elif token == "mmmm":
            out.append(value.strftime("%B"))
        elif token == "mmm":
            out.append(value.strftime("%b"))
        elif token == "mm":
            out.append(f"{value.month:02d}")
        elif token == "m":
            out.append(str(value.month))
        elif token == "dddd":
            out.append(value.strftime("%A"))
        elif token == "ddd":
            out.append(value.strftime("%a"))
        elif token == "dd":
            out.append(f"{value.day:02d}")
        elif token == "d":
            out.append(str(value.day))
        elif token in ("hh", "h"):
            hour = value.hour % 12 or 12 if has_meridiem else value.hour
            out.append(f"{hour:02d}" if token == "hh" else str(hour))
        elif token == "ss":
            out.append(f"{value.second:02d}")
        elif token == "s":
            out.append(str(value.second))
        else:
            out.append("AM" if value.hour < 12 else "PM")
        last = match.end()
    out.append(_literals(section[last:]))
    return "".join(out)


def _format_number(number, section, negative_section_used):
    section = _strip_format_tags(section)
    if section.strip().lower() == "general" or not section.strip():
        return format(number, ".10g")
    placeholder = re.search(r"[#0?][#0?,.]*", re.sub(r'"[^"]*"', lambda m: "\x00" * len(m.group(0)), section))
    if placeholder is None:
        return _literals(section)
    start, end = placeholder.span()
    pattern = section[start:end]
    prefix, suffix = _literals(section[:start]), _literals(section[end:])
    scale = section.count("%")
    if scale:
        number = number * (Decimal(100) ** scale)
    integer_pattern, _, fraction_pattern = pattern.partition(".")
    decimals = sum(1 for char in fraction_pattern if char in "0#?")
    quantum = Decimal(1).scaleb(-decimals)
    rounded = number.copy_abs().quantize(quantum, rounding=ROUND_HALF_UP)
    integer_text, _, fraction_text = format(rounded, "f").partition(".")
    required = integer_pattern.replace(",", "").count("0")
    integer_text = integer_text.lstrip("0").rjust(required, "0")
    if "," in integer_pattern and integer_text:
        integer_text = f"{int(integer_text):,}"
    fraction_text = fraction_text.rstrip("0") if fraction_pattern.endswith("#") else fraction_text
    sign = "-" if number < 0 and rounded != 0 and not negative_section_used else ""
    body = integer_text + ("." + fraction_text if fraction_text else "")
    return f"{sign}{prefix}{body}{suffix}"


def display_text(value, fmt=FMT_GENERAL):
    if value is None:
        return ""
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, str):
        return value
    sections = _split_sections(fmt or FMT_GENERAL)
    if isinstance(value, (dt.datetime, dt.date, dt.time)):
        section = sections[0]
        return _format_date(value, section) if _is_date_format(_strip_format_tags(section)) else str(value)
    number = _decimal(value)
    negative_section_used = False
    index = 0
    if number < 0 and len(sections) > 1:
        index, negative_section_used = 1, True
    elif number == 0 and len(sections) > 2:
        index = 2
    return _format_number(number, sections[index], negative_section_used)


def normalize_formula(text):
    if text.startswith("="):
        text = text[1:]
    out, quoted = [], False
    for char in text:
        if char == '"':
            quoted = not quoted
        if quoted:
            out.append(char)
        elif not char.isspace():
            out.append(char.upper())
    return "".join(out)


def check_formula_syntax(text):
    depth, quoted, apostrophe = 0, False, False
    for char in text:
        if char == '"' and not apostrophe:
            quoted = not quoted
        elif char == "'" and not quoted:
            apostrophe = not apostrophe
        elif quoted or apostrophe:
            continue
        elif char == "(":
            depth += 1
        elif char == ")":
            depth -= 1
            if depth < 0:
                break
        elif char == ";":
            raise WorkbookRuleError(f"formula uses ';' as a separator, use ',': {text}")
    if depth != 0 or quoted or apostrophe:
        raise WorkbookRuleError(f"formula has unbalanced brackets or quotes: {text}")
    if text.startswith("=="):
        raise WorkbookRuleError(f"formula starts with '==': {text}")


def absolute_reference(ws, ref):
    parts = []
    for cell in ref.split(":"):
        column, row = coordinate_from_string(cell.replace("$", ""))
        parts.append(f"${column}${row}")
    title = ws.title.replace("'", "''")
    return f"'{title}'!" + ":".join(parts)


def fixed(value, places):
    return format(_decimal(value).quantize(Decimal(1).scaleb(-places), rounding=ROUND_HALF_UP), "f")


def _csv_text(value):
    if value is None:
        return ""
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, (dt.datetime, dt.date)):
        return value.isoformat(sep=" ") if isinstance(value, dt.datetime) else value.isoformat()
    if isinstance(value, float):
        return format(Decimal(repr(value)), "f")
    if isinstance(value, str):
        if value.startswith(("=", "@")):
            raise WorkbookRuleError(f"a csv holds no formulas, got: {value}")
        return value
    return str(value)


def write_csv(path, rows, *, delimiter=",", encoding="utf-8", bom=False, line_ending="\r\n"):
    text_rows = [[_csv_text(value) for value in row] for row in rows]
    buffer = io.StringIO(newline="")
    csv.writer(buffer, delimiter=delimiter, lineterminator=line_ending).writerows(text_rows)
    data = buffer.getvalue().encode(encoding)
    if bom:
        data = b"\xef\xbb\xbf" + data if encoding.lower().replace("_", "-") == "utf-8" else data
    Path(path).write_bytes(data)
    read_back = read_csv(path, delimiter=delimiter, encoding=encoding)
    if read_back != text_rows:
        raise WorkbookRuleError("the csv read back differs from the rows written")
    return {"path": str(path), "rows": len(text_rows), "delimiter": delimiter, "encoding": encoding, "bom": bom}


def read_csv(path, *, delimiter=",", encoding="utf-8"):
    text = Path(path).read_bytes().decode("utf-8-sig" if encoding.lower().replace("_", "-") == "utf-8" else encoding)
    return [row for row in csv.reader(io.StringIO(text, newline=""), delimiter=delimiter)]


class Book:
    def __init__(self):
        self.wb = Workbook()
        fonts = list(self.wb._fonts)
        fonts[0] = Font(name=FONT_NAME, sz=FONT_SIZE, family=2)
        self.wb._fonts = IndexedList(fonts)
        self.wb.remove(self.wb.active)
        self.cells = {}
        self.names = []
        self.tables = {}
        self.charts = {}

    def sheet(self, name):
        name = name.strip()
        if not name or len(name) > 31:
            raise WorkbookRuleError(f"sheet name must be 1 to 31 characters: {name!r}")
        if INVALID_SHEET_CHARACTERS.search(name) or name.startswith("'") or name.endswith("'"):
            raise WorkbookRuleError(f"sheet name has a forbidden character: {name!r}")
        if name.lower() in (title.lower() for title in self.wb.sheetnames):
            raise WorkbookRuleError(f"duplicate sheet name: {name!r}")
        return self.wb.create_sheet(name)

    def put(self, ws, ref, value, *, fmt=None, role=None, bold=None, wrap=False, align=None, expect=None, display=None):
        if role is not None and role not in ROLES:
            raise WorkbookRuleError(f"role must be one of {ROLES}")
        cell = ws[ref]
        is_formula = isinstance(value, str) and not isinstance(value, Text) and value.startswith("=")
        if is_formula:
            check_formula_syntax(value)
            cell.value = value
        elif isinstance(value, Text):
            cell.value = str(value)
            cell.data_type = "s"
        elif isinstance(value, (dt.datetime, dt.date, dt.time, bool, int, float, str)) or value is None:
            cell.value = value
        elif isinstance(value, Decimal):
            cell.value = float(value)
        else:
            raise WorkbookRuleError(f"unsupported cell value type {type(value).__name__} at {ref}")
        if fmt is None:
            if isinstance(value, float):
                fmt = inferred_number_format(value)
            elif isinstance(value, Decimal):
                fmt = inferred_number_format(value)
            elif isinstance(value, dt.datetime):
                fmt = FMT_DATETIME
            elif isinstance(value, dt.date):
                fmt = FMT_DATE
        if fmt is not None:
            cell.number_format = fmt
        resolved_role = role or ("calc" if is_formula else None)
        self._style(cell, resolved_role, bold)
        if wrap or align:
            cell.alignment = Alignment(wrap_text=wrap, horizontal=align, vertical="top" if wrap else None)
        if is_formula or expect is not None:
            self._record(ws, ref, value if is_formula else None, cell.number_format, expect, display)
        return cell

    def _style(self, cell, role, bold):
        if role == "input":
            cell.font = Font(name=FONT_NAME, size=FONT_SIZE, color=INPUT_FONT_COLOR, bold=bool(bold))
            cell.fill = PatternFill("solid", start_color=INPUT_FILL_COLOR, end_color=INPUT_FILL_COLOR)
        elif role == "total":
            cell.font = Font(name=FONT_NAME, size=FONT_SIZE, bold=True)
            cell.border = Border(top=Side(style="thin"))
        elif role == "note":
            cell.font = Font(name=FONT_NAME, size=FONT_SIZE, italic=True, color="595959")
        elif bold:
            cell.font = Font(name=FONT_NAME, size=FONT_SIZE, bold=True)

    def _record(self, ws, ref, formula, fmt, expect, display):
        entry = {"sheet": ws.title, "ref": ref.replace("$", ""), "formula": formula, "format": fmt}
        if expect is not None:
            entry["expect"] = expect if isinstance(expect, (bool, str)) else str(_decimal(expect))
            entry["display"] = display if display is not None else display_text(expect, fmt)
        self.cells[(ws.title, entry["ref"])] = entry

    def put_row(self, ws, row, values, *, start_col=1, fmts=None, role=None):
        for offset, value in enumerate(values):
            fmt = fmts[offset] if fmts and offset < len(fmts) else None
            self.put(ws, f"{get_column_letter(start_col + offset)}{row}", value, fmt=fmt, role=role)

    def put_rows(self, ws, first_row, rows, *, start_col=1, fmts=None, role=None):
        for offset, values in enumerate(rows):
            self.put_row(ws, first_row + offset, values, start_col=start_col, fmts=fmts, role=role)
        return first_row + len(rows) - 1

    def header(self, ws, labels, *, row=1, start_col=1, freeze=True):
        seen = set()
        for offset, label in enumerate(labels):
            if not isinstance(label, str) or not label.strip():
                raise WorkbookRuleError("header labels must be non-empty text")
            if label.lower() in seen:
                raise WorkbookRuleError(f"duplicate header label: {label!r}")
            seen.add(label.lower())
            cell = ws.cell(row=row, column=start_col + offset, value=label)
            cell.font = Font(name=FONT_NAME, size=FONT_SIZE, bold=True, color=HEADER_FONT_COLOR)
            cell.fill = PatternFill("solid", start_color=HEADER_FILL_COLOR, end_color=HEADER_FILL_COLOR)
            cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        if freeze:
            ws.freeze_panes = ws.cell(row=row + 1, column=1)

    def filter(self, ws, ref):
        ws.auto_filter.ref = ref

    def table(self, ws, ref, name, style="TableStyleMedium2"):
        if not TABLE_NAME.match(name):
            raise WorkbookRuleError(f"table name must start with a letter and hold letters, digits, '_' or '.': {name!r}")
        existing = {table.name.lower() for sheet in self.wb.worksheets for table in sheet.tables.values()}
        if name.lower() in existing:
            raise WorkbookRuleError(f"duplicate table name: {name!r}")
        first, last = ref.replace("$", "").split(":")
        first_col, first_row = coordinate_from_string(first)
        last_col, _ = coordinate_from_string(last)
        headers = []
        for index in range(column_index_from_string(first_col), column_index_from_string(last_col) + 1):
            headers.append(ws.cell(row=first_row, column=index).value)
        if any(not isinstance(label, str) or not label.strip() for label in headers):
            raise WorkbookRuleError("every table column needs a text header in the first row of the range")
        if len({label.lower() for label in headers}) != len(headers):
            raise WorkbookRuleError("table headers must be unique")
        new_table = Table(displayName=name, ref=ref.replace("$", ""))
        new_table.tableStyleInfo = TableStyleInfo(name=style, showRowStripes=True)
        ws.add_table(new_table)
        self.tables.setdefault(ws.title, []).append(name)

    def name(self, name, ws, ref):
        if not re.match(r"^[A-Za-z_][A-Za-z0-9_.]*$", name) or CELL_REF.match(name.upper()):
            raise WorkbookRuleError(f"not a valid defined name: {name!r}")
        target = absolute_reference(ws, ref)
        self.wb.defined_names[name] = DefinedName(name, attr_text=target)
        self.names.append({"name": name, "target": target})

    def chart(self, ws, kind, title, data_ref, categories_ref, anchor, *, x_title=None, y_title=None):
        factories = {"bar": BarChart, "line": LineChart, "pie": PieChart}
        if kind not in factories:
            raise WorkbookRuleError("chart kind must be bar, line or pie")
        chart = factories[kind]()
        chart.title = title
        chart.width, chart.height = 18, 9
        data = Reference(ws, range_string=absolute_reference(ws, data_ref))
        categories = Reference(ws, range_string=absolute_reference(ws, categories_ref))
        chart.add_data(data, titles_from_data=True)
        chart.set_categories(categories)
        if kind != "pie":
            chart.x_axis.delete = False
            chart.y_axis.delete = False
            if x_title:
                chart.x_axis.title = x_title
            if y_title:
                chart.y_axis.title = y_title
        ws.add_chart(chart, anchor)
        self.charts[ws.title] = self.charts.get(ws.title, 0) + 1

    def fit_columns(self, ws, *, padding=2.0, scale=1.12):
        widths = {}
        for row in ws.iter_rows():
            for cell in row:
                if cell.value is None or cell.coordinate in ws.merged_cells:
                    continue
                text = self._shown(ws, cell)
                longest = max((len(line) for line in text.split("\n")), default=0)
                factor = scale * (1.1 if cell.font and cell.font.bold else 1.0)
                widths[cell.column_letter] = max(widths.get(cell.column_letter, 0), longest * factor + padding)
        for letter, width in widths.items():
            fitted = min(max(width, MIN_COLUMN_WIDTH), MAX_COLUMN_WIDTH)
            ws.column_dimensions[letter].width = round(fitted, 1)
            if width > MAX_COLUMN_WIDTH:
                for cell in ws[letter]:
                    if isinstance(cell.value, str) and not str(cell.value).startswith("="):
                        cell.alignment = Alignment(wrap_text=True, vertical="top", horizontal=cell.alignment.horizontal)

    def _shown(self, ws, cell):
        value = cell.value
        if isinstance(value, str) and value.startswith("=") and cell.data_type == "f":
            entry = self.cells.get((ws.title, cell.coordinate))
            if entry and entry.get("display") is not None:
                return entry["display"]
            return "0" * 12
        return display_text(value, cell.number_format)

    def print_setup(self, ws):
        ws.page_setup.orientation = "landscape" if ws.max_column > 7 else "portrait"
        ws.page_setup.fitToWidth = 1
        ws.page_setup.fitToHeight = 0
        ws.sheet_properties.pageSetUpPr.fitToPage = True

    def save(self, path, manifest_path=None):
        for ws in self.wb.worksheets:
            self.print_setup(ws)
        self.wb.active = 0
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.wb.save(path)
        manifest = {
            "sheets": self.wb.sheetnames,
            "cells": list(self.cells.values()),
            "names": self.names,
            "tables": self.tables,
            "charts": self.charts,
        }
        if manifest_path:
            Path(manifest_path).parent.mkdir(parents=True, exist_ok=True)
            Path(manifest_path).write_text(json.dumps(manifest, indent=1), encoding="utf-8")
        return manifest
