import argparse
import datetime as dt
import json
import re
import shutil
import subprocess
import sys
import zipfile
from decimal import Decimal
from pathlib import Path
from xml.etree import ElementTree
from xml.sax.saxutils import escape

from openpyxl import load_workbook
from openpyxl.utils.datetime import to_excel

sys.path.insert(0, str(Path(__file__).resolve().parent))
from xlsx_helpers import ERROR_VALUES  # noqa: E402

MAIN_NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
REL_NS = "{http://schemas.openxmlformats.org/package/2006/relationships}"
DOC_REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
CALC_PR = '<calcPr calcMode="auto" fullCalcOnLoad="1" forceFullCalc="1"/>'
EXIT_ENGINE_MISSING = 3
DEFAULT_WORKDIR = "/home/user/.work/xlsx"


def find_program(explicit, names):
    if explicit:
        return explicit if Path(explicit).exists() or shutil.which(explicit) else None
    for name in names:
        found = shutil.which(name)
        if found:
            return found
    return None


def parse_package_xml(data):
    if b"<!DOCTYPE" in data or b"<!ENTITY" in data:
        raise ValueError("package XML declares entities and is refused")
    return ElementTree.fromstring(data)


def sheet_parts(archive):
    workbook = parse_package_xml(archive.read("xl/workbook.xml"))
    rels = parse_package_xml(archive.read("xl/_rels/workbook.xml.rels"))
    targets = {rel.get("Id"): rel.get("Target") for rel in rels.iter(f"{REL_NS}Relationship")}
    parts = {}
    for sheet in workbook.iter(f"{MAIN_NS}sheet"):
        target = targets[sheet.get(DOC_REL)]
        parts[sheet.get("name")] = target.lstrip("/") if target.startswith("/") else f"xl/{target}"
    return parts


def formula_cells(path):
    cells = {}
    workbook = load_workbook(path)
    for ws in workbook.worksheets:
        for row in ws.iter_rows():
            for cell in row:
                if cell.data_type == "f":
                    cells[(ws.title, cell.coordinate)] = True
    return cells


def cell_value_xml(value):
    if isinstance(value, bool):
        return "b", "1" if value else "0"
    if isinstance(value, (dt.datetime, dt.date, dt.time)):
        return None, repr(float(to_excel(value)))
    if isinstance(value, (int, float, Decimal)):
        return None, repr(float(value)) if isinstance(value, float) else str(value)
    text = str(value)
    if text in ERROR_VALUES:
        return "e", text
    if text.startswith("Err:"):
        return "e", "#VALUE!"
    return "str", escape(text)


_FORMULA_CELL = re.compile(r'<c r="(?P<ref>[A-Z]{1,3}[0-9]{1,7})"(?P<attrs>[^>]*?)(?<!/)>(?P<body>(?:(?!</c>).)*?<f[ >/].*?)</c>', re.DOTALL)
_EMPTY_VALUE = re.compile(r"<v\s*/>|<v>.*?</v>", re.DOTALL)


def empty_text_results(path):
    found = set()
    with zipfile.ZipFile(path) as archive:
        for sheet, part in sheet_parts(archive).items():
            xml = archive.read(part).decode("utf-8")
            for match in _FORMULA_CELL.finditer(xml):
                if 't="str"' in match.group("attrs") and re.search(r"<v\s*/>|<v></v>", match.group("body")):
                    found.add((sheet, match.group("ref")))
    return found


def embed_values(source, values, output):
    embedded = 0
    with zipfile.ZipFile(source) as archive:
        parts = sheet_parts(archive)
        wanted = {}
        for (sheet, ref), value in values.items():
            wanted.setdefault(parts[sheet], {})[ref] = value
        seen = set()
        patched = {}
        for part, by_ref in wanted.items():
            def replace(match, by_ref=by_ref, part=part):
                ref = match.group("ref")
                if ref not in by_ref:
                    return match.group(0)
                kind, text = cell_value_xml(by_ref[ref])
                attrs = re.sub(r'\s+t="[^"]*"', "", match.group("attrs"))
                if kind:
                    attrs += f' t="{kind}"'
                body = _EMPTY_VALUE.sub("", match.group("body"))
                seen.add((part, ref))
                return f'<c r="{ref}"{attrs}>{body}<v>{text}</v></c>'

            patched[part] = _FORMULA_CELL.sub(replace, archive.read(part).decode("utf-8"))
        embedded = len(seen)
        missing = sorted(f"{part}:{ref}" for part, by_ref in wanted.items() for ref in by_ref if (part, ref) not in seen)
        with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as out:
            for info in archive.infolist():
                data = archive.read(info.filename)
                if info.filename in patched:
                    data = patched[info.filename].encode("utf-8")
                out.writestr(info, data)
    return embedded, missing


def calculation_copy(source, destination):
    with zipfile.ZipFile(source) as archive, zipfile.ZipFile(destination, "w", zipfile.ZIP_DEFLATED) as out:
        for info in archive.infolist():
            data = archive.read(info.filename)
            if info.filename == "xl/workbook.xml":
                xml = re.sub(r"<calcPr[^>]*/>|<calcPr[^>]*>.*?</calcPr>", "", data.decode("utf-8"), flags=re.DOTALL)
                data = xml.replace("</workbook>", CALC_PR + "</workbook>").encode("utf-8")
            out.writestr(info, data)


def run_soffice(soffice, source, workdir):
    profile = Path(workdir) / "profile"
    staged = Path(workdir) / "calc-input" / "input.xlsx"
    converted = Path(workdir) / "calc-output"
    staged.parent.mkdir(parents=True, exist_ok=True)
    converted.mkdir(parents=True, exist_ok=True)
    calculation_copy(source, staged)
    command = [
        soffice,
        f"-env:UserInstallation={profile.resolve().as_uri()}",
        "--headless",
        "--convert-to",
        "xlsx",
        "--outdir",
        str(converted),
        str(staged),
    ]
    result = subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=180)
    produced = converted / "input.xlsx"
    if result.returncode != 0 or not produced.is_file():
        raise RuntimeError(f"soffice failed ({result.returncode}): {result.stderr.strip()[:300]}")
    return produced


def calculated_values(calculated_path, cells):
    workbook = load_workbook(calculated_path, data_only=True)
    values, errors = {}, []
    for sheet, ref in cells:
        if sheet not in workbook.sheetnames:
            continue
        value = workbook[sheet][ref].value
        values[(sheet, ref)] = "" if value is None else value
        if isinstance(value, str) and (value in ERROR_VALUES or value.startswith("Err:")):
            errors.append({"sheet": sheet, "cell": ref, "value": value})
    return values, errors


def manifest_values(manifest_path):
    manifest = json.loads(Path(manifest_path).read_text(encoding="utf-8"))
    values = {}
    for entry in manifest["cells"]:
        if entry.get("formula") and entry.get("expect") is not None:
            expect = entry["expect"]
            try:
                values[(entry["sheet"], entry["ref"])] = float(Decimal(expect)) if not isinstance(expect, bool) else expect
            except ArithmeticError:
                values[(entry["sheet"], entry["ref"])] = expect
    return values


def main(argv=None):
    parser = argparse.ArgumentParser(description="Recalculate a workbook and store the results as cached values.")
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--workdir", default=DEFAULT_WORKDIR)
    parser.add_argument("--soffice", default=None)
    args = parser.parse_args(argv)

    cells = formula_cells(args.input)
    errors = []
    code = 0
    Path(args.output).parent.mkdir(parents=True, exist_ok=True)
    if not cells:
        shutil.copyfile(args.input, args.output)
    else:
        soffice = find_program(args.soffice, ["soffice", "libreoffice"])
        values = None
        problem = "no calculation engine"
        if soffice:
            try:
                Path(args.workdir).mkdir(parents=True, exist_ok=True)
                produced = run_soffice(soffice, args.input, args.workdir)
                values, errors = calculated_values(produced, cells)
            except (RuntimeError, subprocess.TimeoutExpired, OSError) as failure:
                problem = f"calculation failed: {str(failure)[:200]}"
        if values is None:
            errors = [{"sheet": "", "cell": "", "value": problem}]
            code = EXIT_ENGINE_MISSING
        else:
            _, missing = embed_values(args.input, values, args.output)
            errors += [{"sheet": sheet, "cell": ref, "value": "uncomputed"} for sheet, ref in sorted(set(cells) - set(values))]
            errors += [{"sheet": part, "cell": ref, "value": "not embedded"} for part, ref in (item.split(":", 1) for item in missing)]
    print(json.dumps({"errors": errors, "formulas": len(cells)}, separators=(",", ":")))
    return code or (1 if errors else 0)


if __name__ == "__main__":
    sys.exit(main())
