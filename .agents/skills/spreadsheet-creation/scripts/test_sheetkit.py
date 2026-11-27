import contextlib
import datetime as dt
import io
import json
import re
import shutil
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import docstyle  # noqa: E402
import example_budget  # noqa: E402
import recalc  # noqa: E402
import sheetkit  # noqa: E402
from openpyxl import load_workbook  # noqa: E402


def quiet(function, *args, **kwargs):
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        result = function(*args, **kwargs)
    return result, out.getvalue().strip().splitlines()


class FakeEngine:
    def __init__(self, test):
        self.test = test

    def __enter__(self):
        def fake_main(argv):
            source, target = argv[argv.index("--input") + 1], argv[argv.index("--output") + 1]
            shutil.copyfile(source, target)
            print(json.dumps({"errors": [], "formulas": len(recalc.formula_cells(source))}, separators=(",", ":")))
            return 0

        self.saved = (sheetkit.recalc.main, sheetkit.inspect_xlsx.inspect)
        sheetkit.recalc.main = fake_main
        sheetkit.inspect_xlsx.inspect = lambda path, manifest=None: {"ok": True, "failures": [], "warnings": []}
        return self

    def __exit__(self, *exc):
        sheetkit.recalc.main, sheetkit.inspect_xlsx.inspect = self.saved


class LedgerTest(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir, True)

    def build_budget(self):
        with FakeEngine(self):
            summary, lines = quiet(example_budget.build, str(self.dir / "Monthly_Budget.xlsx"), work_dir=str(self.dir / "work"))
        return summary, lines, load_workbook(self.dir / "Monthly_Budget.xlsx")

    def test_budget_prints_the_recalc_line_then_a_summary(self):
        summary, lines, _ = self.build_budget()
        self.assertEqual(json.loads(lines[0]), {"errors": [], "formulas": 1})
        self.assertEqual(json.loads(lines[1])["sheet"], "Monthly Budget")
        self.assertEqual(summary["totals"], {"Monthly amount": "1750.50"})
        self.assertEqual(summary["filled"], ["Currency: USD (the locale's currency; none was named)"])

    def test_budget_layout_formats_and_formula(self):
        _, _, book = self.build_budget()
        ws = book["Monthly Budget"]
        colours = docstyle.palette("graphite")
        self.assertEqual(ws["A1"].value, "Monthly Budget")
        self.assertEqual(ws["A1"].fill.start_color.rgb[-6:], colours["accent"])
        self.assertEqual(ws["B1"].fill.start_color.rgb[-6:], colours["accent"])
        self.assertTrue(ws["A1"].font.bold and ws["A1"].font.size >= 16)
        self.assertEqual([ws["A3"].value, ws["B3"].value], ["Category", "Monthly amount"])
        self.assertEqual(ws["A3"].fill.start_color.rgb[-6:], colours["tint"])
        self.assertEqual(ws["B7"].value, "=SUM(B4:B6)")
        self.assertEqual(ws["A7"].value, "Total")
        self.assertEqual(ws["B7"].fill.start_color.rgb[-6:], colours["accent"])
        self.assertTrue(ws["B7"].font.bold)
        self.assertEqual(ws["B5"].value, 400.5)
        self.assertEqual(ws["B5"].number_format, '"$"#,##0.00')
        self.assertEqual(ws["B5"].font.color.rgb[-6:], "0000FF")
        self.assertIsNone(ws["B5"].fill.fill_type)
        self.assertNotEqual(ws["B7"].font.color.rgb[-6:], "0000FF")
        self.assertIn("Blue figures are inputs", ws["A9"].value)
        self.assertIsNone(ws.freeze_panes)
        self.assertFalse(ws.sheet_view.showGridLines)

    def test_widths_fit_the_content_and_the_title(self):
        _, _, book = self.build_budget()
        ws = book["Monthly Budget"]
        self.assertGreaterEqual(ws.column_dimensions["A"].width, len("Groceries"))
        self.assertGreaterEqual(ws.column_dimensions["B"].width, len("Monthly amount"))
        self.assertGreaterEqual(ws.column_dimensions["A"].width + ws.column_dimensions["B"].width, len("Monthly Budget") * 1.6)

    def test_default_font_is_arial(self):
        self.build_budget()
        with zipfile.ZipFile(self.dir / "Monthly_Budget.xlsx") as archive:
            styles = archive.read("xl/styles.xml").decode()
        first = re.search(r"<fonts[^>]*>\s*<font>(.*?)</font>", styles, re.S).group(1)
        self.assertIn('val="Arial"', first)
        self.assertNotIn("Calibri", styles)

    def test_long_sheet_freezes_title_and_header_and_formats_each_kind(self):
        rows = [(f"Item {i}", dt.date(2026, 1, i), i, f"{i}.50", f"0.{i:02d}") for i in range(1, 19)]
        with FakeEngine(self):
            summary, _ = quiet(
                sheetkit.ledger,
                str(self.dir / "e.xlsx"),
                "Expenses",
                [("Item", "text"), ("Date", "date"), ("Units", "integer"), ("Cost", "money"), ("Share", "percent")],
                rows,
                currency="EUR",
                work_dir=str(self.dir / "w"),
            )
        ws = load_workbook(self.dir / "e.xlsx")["Expenses"]
        self.assertEqual(ws.freeze_panes, "A4")
        self.assertEqual(ws["B4"].number_format, "yyyy-mm-dd")
        self.assertEqual(ws["C4"].number_format, "#,##0")
        self.assertEqual(ws["D4"].number_format, '"\N{EURO SIGN}"#,##0.00')
        self.assertEqual(ws["E4"].number_format, "0.0%")
        self.assertEqual(ws["D22"].value, "=SUM(D4:D21)")
        self.assertIsNone(ws["E22"].value)
        self.assertEqual(summary["filled"], [])
        self.assertEqual(summary["totals"], {"Units": "171", "Cost": "180.00"})

    def test_no_engine_delivers_nothing(self):
        original = sheetkit.recalc.find_program
        sheetkit.recalc.find_program = lambda explicit, names: None
        try:
            summary, lines = quiet(example_budget.build, str(self.dir / "b.xlsx"), work_dir=str(self.dir / "w"))
        finally:
            sheetkit.recalc.find_program = original
        self.assertIsNone(summary["file"])
        self.assertFalse((self.dir / "b.xlsx").exists())
        self.assertIn("no calculation engine", json.loads(lines[0])["errors"][0]["value"])

    def test_rejects_bad_input(self):
        with self.assertRaises(sheetkit.xh.WorkbookRuleError):
            sheetkit.ledger(str(self.dir / "x.xlsx"), "T", [("A", "colour")], [("x",)], work_dir=str(self.dir))
        with self.assertRaises(sheetkit.xh.WorkbookRuleError):
            sheetkit.ledger(str(self.dir / "x.xlsx"), "T", [("A", "text"), ("B", "money")], [("x",)], work_dir=str(self.dir))


class FormatTest(unittest.TestCase):
    def test_currency_from_request_then_locale(self):
        self.assertEqual(sheetkit.currency_for("gbp"), ("GBP", "given"))
        self.assertEqual(sheetkit.currency_for(None, "de-DE")[0], "EUR")
        self.assertEqual(sheetkit.currency_for(None, "en-IN")[0], "INR")
        self.assertEqual(sheetkit.currency_for(None, None)[0], "USD")

    def test_money_formats(self):
        self.assertEqual(sheetkit.money_format("JPY"), '"\N{YEN SIGN}"#,##0')
        self.assertEqual(sheetkit.money_format("SEK"), '"SEK "#,##0.00')

    def test_sheet_names_are_cleaned_and_cut(self):
        self.assertEqual(sheetkit.sheet_name("Budget: 2026/27"), "Budget  2026 27")
        self.assertEqual(len(sheetkit.sheet_name("x" * 40)), 31)

    def test_docstyle_copy_matches_the_other_skills(self):
        skills = Path(__file__).resolve().parents[2]
        copies = {p.read_bytes() for p in skills.glob("*-creation/scripts/docstyle.py")}
        self.assertEqual(len(copies), 1)

    def test_scripts_avoid_patterns_the_vetting_scan_flags(self):
        banned = re.compile("capture" + "_output|\N{EM DASH}|" + re.escape("\\u" + "2014"))
        for path in Path(__file__).resolve().parent.parent.rglob("*"):
            if path.suffix in (".py", ".md"):
                self.assertIsNone(banned.search(path.read_text(encoding="utf-8")), path)


if __name__ == "__main__":
    unittest.main()
