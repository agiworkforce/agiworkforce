import contextlib
import csv
import io
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))


def probe():
    import openpyxl

    fonts = subprocess.run(["fc-list"], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True).stdout if shutil.which("fc-list") else ""
    families = sorted({line.split(":")[1].split(",")[0].strip() for line in fonts.splitlines() if ":" in line})
    return {
        "python": sys.version.split()[0],
        "openpyxl": openpyxl.__version__,
        "soffice": shutil.which("soffice") or shutil.which("libreoffice"),
        "pdftoppm": shutil.which("pdftoppm"),
        "metric_fonts": [name for name in families if name.lower().startswith(("liberation", "carlito", "calibri", "arial"))][:6],
        "noto_fonts": sum(1 for name in families if name.lower().startswith("noto")),
    }


def displayed_text_from_engine(soffice, path, workdir):
    profile = (Path(workdir) / "profile").resolve().as_uri()
    subprocess.run(
        [soffice, f"-env:UserInstallation={profile}", "--headless", "--convert-to", "csv", "--outdir", str(workdir), str(path)],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        text=True,
        timeout=180,
        check=True,
    )
    return (Path(workdir) / (Path(path).stem + ".csv")).read_text(encoding="utf-8")


def pipeline(work):
    from decimal import Decimal

    import inspect_xlsx
    import recalc
    from xlsx_helpers import FMT_DECIMAL, Book

    book = Book()
    ws = book.sheet("Budget")
    book.header(ws, ["Category", "Amount"])
    book.put(ws, "A2", "Rent")
    book.put(ws, "B2", 1200, fmt=FMT_DECIMAL, role="input")
    book.put(ws, "A3", "Food")
    book.put(ws, "B3", Decimal("400.50"), fmt=FMT_DECIMAL, role="input")
    book.put(ws, "A4", "Total", bold=True)
    book.put(ws, "B4", "=SUM(B2:B3)", fmt=FMT_DECIMAL, role="total", expect=Decimal("1600.50"))
    book.fit_columns(ws)
    build, manifest, final = work / "build.xlsx", work / "manifest.json", work / "final.xlsx"
    book.save(build, manifest)
    captured = io.StringIO()
    with contextlib.redirect_stdout(captured):
        code = recalc.main(["--input", str(build), "--output", str(final), "--workdir", str(work)]) 
    engine = json.loads(captured.getvalue())
    if code == 3:
        recalc.embed_values(build, recalc.manifest_values(manifest), final)
    report = inspect_xlsx.inspect(final, manifest, allow_uncomputed=code == 3)
    return {
        "recalc_exit": code,
        "formulas": engine["formulas"],
        "recalc_errors": engine["errors"],
        "verified": report["verified"],
        "inspect_ok": report["ok"],
        "failures": report["failures"],
    }


def main():
    result = {"environment": probe()}
    suite = subprocess.run([sys.executable, "-B", str(HERE / "test_helpers.py")], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    result["unit_tests"] = {"exit": suite.returncode, "tail": suite.stderr.strip().splitlines()[-3:]}
    with tempfile.TemporaryDirectory() as directory:
        work = Path(directory)
        result["pipeline"] = pipeline(work)
        soffice = result["environment"]["soffice"]
        if soffice and result["pipeline"]["inspect_ok"]:
            shown = list(csv.reader(io.StringIO(displayed_text_from_engine(soffice, work / "final.xlsx", work))))
            result["engine_shows"] = shown
            result["engine_shows_ok"] = shown == [["Category", "Amount"], ["Rent", "1,200.00"], ["Food", "400.50"], ["Total", "1,600.50"]]
    print(json.dumps(result, indent=1))
    ok = suite.returncode == 0 and result["pipeline"]["inspect_ok"] and result.get("engine_shows_ok", True)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
