import contextlib
import datetime as dt
import io
import json
import sys
import tempfile
import unittest
import zipfile
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import inspect_xlsx  # noqa: E402
import recalc  # noqa: E402
import xlsx_helpers as helpers  # noqa: E402
from openpyxl import load_workbook  # noqa: E402


STUB_ENGINE = """#!{python}
import re
import sys
from pathlib import Path

from openpyxl import load_workbook

arguments = sys.argv[1:]
outdir = Path(arguments[arguments.index("--outdir") + 1])
source = Path(arguments[-1])
workbook = load_workbook(source)
for ws in workbook.worksheets:
    for row in ws.iter_rows():
        for cell in row:
            match = re.fullmatch(r"=SUM\\(([A-Z]+[0-9]+):([A-Z]+[0-9]+)\\)", str(cell.value))
            if match:
                cell.value = sum(c.value for line in ws[match.group(1):match.group(2)] for c in line)
workbook.save(outdir / source.name)
"""


def build_budget(directory, fmt=helpers.FMT_DECIMAL):
    book = helpers.Book()
    ws = book.sheet("Budget")
    book.header(ws, ["Category", "Amount"])
    book.put(ws, "A2", "Rent")
    book.put(ws, "B2", 1200, fmt=fmt, role="input")
    book.put(ws, "A3", "Food")
    book.put(ws, "B3", Decimal("400.50"), fmt=fmt, role="input")
    book.put(ws, "A4", "Total", bold=True)
    book.put(ws, "B4", "=SUM(B2:B3)", fmt=fmt, role="total", expect=Decimal("1600.50"))
    book.fit_columns(ws)
    build, manifest = Path(directory) / "build.xlsx", Path(directory) / "manifest.json"
    book.save(build, manifest)
    return book, build, manifest


def finalize(build, manifest, directory, values=None):
    final = Path(directory) / "final.xlsx"
    values = values if values is not None else recalc.manifest_values(manifest)
    recalc.embed_values(build, values, final)
    return final


def run_main(module, argv):
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        code = module.main(argv)
    return code, json.loads(out.getvalue())


class DisplayTextTests(unittest.TestCase):
    def test_number_formats(self):
        cases = [
            (400.5, helpers.FMT_DECIMAL, "400.50"),
            (1600.5, helpers.FMT_DECIMAL, "1,600.50"),
            (1600.5, helpers.currency_format("$"), "$1,600.50"),
            (-1600.5, helpers.currency_format("$"), "-$1,600.50"),
            (1234567, helpers.FMT_INTEGER, "1,234,567"),
            (0.075, helpers.FMT_PERCENT, "7.5%"),
            (0.125, "0%", "13%"),
            (2.675, "0.00", "2.68"),
            (7, "00", "07"),
            (5, helpers.FMT_GENERAL, "5"),
            (400.5, helpers.FMT_GENERAL, "400.5"),
            (-5, "#,##0;(#,##0)", "(5)"),
            (1.2, "0.00", "1.20"),
            (12, '0" units"', "12 units"),
        ]
        for value, fmt, expected in cases:
            with self.subTest(value=value, fmt=fmt):
                self.assertEqual(helpers.display_text(value, fmt), expected)

    def test_dates(self):
        day = dt.date(2026, 1, 5)
        self.assertEqual(helpers.display_text(day, helpers.FMT_DATE), "2026-01-05")
        self.assertEqual(helpers.display_text(day, "dd/mm/yyyy"), "05/01/2026")
        self.assertEqual(helpers.display_text(day, "mmm d, yyyy"), "Jan 5, 2026")
        self.assertEqual(helpers.display_text(dt.datetime(2026, 1, 5, 14, 7), helpers.FMT_DATETIME), "2026-01-05 14:07")

    def test_fixed_keeps_trailing_zero(self):
        self.assertEqual(helpers.fixed(1.2, 2), "1.20")
        self.assertEqual(helpers.fixed("0.9", 2), "0.90")


class BudgetFixtureTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)

    def test_budget_cells_are_typed_and_formatted(self):
        _, build, _ = build_budget(self.directory.name)
        ws = load_workbook(build)["Budget"]
        self.assertEqual(ws["B4"].value, "=SUM(B2:B3)")
        self.assertEqual(ws["B4"].data_type, "f")
        self.assertEqual(ws["B3"].value, 400.5)
        self.assertEqual(ws["B3"].number_format, helpers.FMT_DECIMAL)
        self.assertEqual(ws["B2"].number_format, helpers.FMT_DECIMAL)
        self.assertEqual(ws.freeze_panes, "A2")
        self.assertEqual(ws["B2"].font.color.rgb[-6:], helpers.INPUT_FONT_COLOR)
        self.assertGreaterEqual(ws.column_dimensions["A"].width, helpers.MIN_COLUMN_WIDTH)

    def test_budget_shows_expected_text_after_calculation(self):
        _, build, manifest = build_budget(self.directory.name)
        final = finalize(build, manifest, self.directory.name)
        values = load_workbook(final, data_only=True)["Budget"]
        formulas = load_workbook(final)["Budget"]
        self.assertEqual(formulas["B4"].value, "=SUM(B2:B3)")
        self.assertEqual(helpers.display_text(values["B4"].value, formulas["B4"].number_format), "1,600.50")
        self.assertEqual(helpers.display_text(values["B3"].value, formulas["B3"].number_format), "400.50")
        report = inspect_xlsx.inspect(final, manifest)
        self.assertTrue(report["ok"], report)
        self.assertEqual(report["stats"]["formulas"], 1)

    def test_currency_variant_displays_symbol(self):
        _, build, manifest = build_budget(self.directory.name, fmt=helpers.currency_format("$"))
        final = finalize(build, manifest, self.directory.name)
        report = inspect_xlsx.inspect(final, manifest)
        self.assertTrue(report["ok"], report)
        self.assertEqual(json.loads(manifest.read_text())["cells"][0]["display"], "$1,600.50")

    def test_formula_without_calculated_value_fails(self):
        _, build, manifest = build_budget(self.directory.name)
        report = inspect_xlsx.inspect(build, manifest)
        self.assertFalse(report["ok"])
        self.assertTrue(any("no calculated value" in message for message in report["failures"]))

    def test_wrong_total_is_caught_by_independent_value(self):
        _, build, manifest = build_budget(self.directory.name)
        final = finalize(build, manifest, self.directory.name, {("Budget", "B4"): 1600.0})
        report = inspect_xlsx.inspect(final, manifest)
        self.assertFalse(report["ok"])
        self.assertTrue(any("independent calculation" in message for message in report["failures"]))

    def test_error_value_fails(self):
        _, build, manifest = build_budget(self.directory.name)
        final = finalize(build, manifest, self.directory.name, {("Budget", "B4"): "#DIV/0!"})
        report = inspect_xlsx.inspect(final, manifest)
        self.assertFalse(report["ok"])
        self.assertTrue(any("#DIV/0!" in message for message in report["failures"]))

    def test_circular_reference_marker_is_stored_as_error(self):
        _, build, manifest = build_budget(self.directory.name)
        final = finalize(build, manifest, self.directory.name, {("Budget", "B4"): "Err:522"})
        report = inspect_xlsx.inspect(final, manifest)
        self.assertFalse(report["ok"])

    def test_lost_number_format_fails(self):
        _, build, manifest = build_budget(self.directory.name)
        final = finalize(build, manifest, self.directory.name)
        workbook = load_workbook(final)
        workbook["Budget"]["B4"].number_format = "General"
        damaged = Path(self.directory.name) / "damaged.xlsx"
        workbook.save(damaged)
        recalc.embed_values(damaged, {("Budget", "B4"): 1600.5}, final)
        report = inspect_xlsx.inspect(final, manifest)
        self.assertTrue(any("number format" in message for message in report["failures"]))

    def test_narrow_column_fails_with_hashes(self):
        _, build, manifest = build_budget(self.directory.name)
        workbook = load_workbook(build)
        workbook["Budget"].column_dimensions["B"].width = 4
        narrow = Path(self.directory.name) / "narrow.xlsx"
        workbook.save(narrow)
        final = Path(self.directory.name) / "narrow-final.xlsx"
        recalc.embed_values(narrow, {("Budget", "B4"): 1600.5}, final)
        report = inspect_xlsx.inspect(final, manifest)
        self.assertTrue(any("####" in message for message in report["failures"]))

    def test_pasted_total_is_warned(self):
        book = helpers.Book()
        ws = book.sheet("Totals")
        book.put(ws, "A1", "Total")
        book.put(ws, "B1", 5)
        build = Path(self.directory.name) / "pasted.xlsx"
        book.save(build)
        report = inspect_xlsx.inspect(build)
        self.assertTrue(any("typed numbers" in message for message in report["warnings"]))

    def test_wrong_formula_with_no_engine_is_never_reported_verified(self):
        book = helpers.Book()
        ws = book.sheet("Budget")
        book.put(ws, "B2", 1200)
        book.put(ws, "B3", 400.5)
        book.put(ws, "B4", "=SUM(B2:B2)", fmt=helpers.FMT_DECIMAL, expect=Decimal("1600.50"))
        build, manifest = Path(self.directory.name) / "wrong.xlsx", Path(self.directory.name) / "wrong.json"
        book.save(build, manifest)
        final = Path(self.directory.name) / "wrong-final.xlsx"
        recalc.embed_values(build, recalc.manifest_values(manifest), final)
        result = inspect_xlsx.inspect(final, manifest, allow_uncomputed=True)
        self.assertFalse(result["verified"])
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            exit_code = inspect_xlsx.main(["--file", str(final), "--manifest", str(manifest), "--allow-uncomputed"])
        self.assertEqual(exit_code, 2)

    def test_recalc_without_engine_exits_three_with_one_error(self):
        _, build, _ = build_budget(self.directory.name)
        code, report = run_main(
            recalc, ["--input", str(build), "--output", str(Path(self.directory.name) / "x.xlsx"), "--soffice", "/nonexistent/soffice"]
        )
        self.assertEqual(code, 3)
        self.assertEqual(report, {"errors": [{"sheet": "", "cell": "", "value": "no calculation engine"}], "formulas": 1})
        self.assertFalse((Path(self.directory.name) / "x.xlsx").exists())

    def test_workbook_without_formulas_needs_no_engine(self):
        book = helpers.Book()
        book.put(book.sheet("Plain"), "A1", "just text")
        build, final = Path(self.directory.name) / "plain.xlsx", Path(self.directory.name) / "plain-final.xlsx"
        book.save(build)
        code, report = run_main(recalc, ["--input", str(build), "--output", str(final), "--soffice", "/nonexistent/soffice"])
        self.assertEqual((code, report), (0, {"errors": [], "formulas": 0}))
        self.assertTrue(final.exists())

    def test_empty_text_result_is_a_value_not_a_missing_one(self):
        book = helpers.Book()
        ws = book.sheet("E")
        book.put(ws, "A1", "")
        book.put(ws, "B1", '=IF(A1="","",1)')
        build, final = Path(self.directory.name) / "e.xlsx", Path(self.directory.name) / "e-final.xlsx"
        book.save(build)
        recalc.embed_values(build, {("E", "B1"): ""}, final)
        result = inspect_xlsx.inspect(final)
        self.assertTrue(result["ok"], result)
        self.assertEqual(inspect_xlsx.inspect(build)["ok"], False)

    def test_embedding_thousands_of_formulas_is_fast(self):
        import time

        book = helpers.Book()
        ws = book.sheet("Big")
        for row in range(1, 6001):
            book.put(ws, f"A{row}", row)
            book.put(ws, f"B{row}", f"=A{row}*2")
        build, final = Path(self.directory.name) / "big.xlsx", Path(self.directory.name) / "big-final.xlsx"
        book.save(build)
        values = {("Big", f"B{row}"): row * 2 for row in range(1, 6001)}
        started = time.monotonic()
        embedded, missing = recalc.embed_values(build, values, final)
        self.assertEqual((embedded, missing), (6000, []))
        self.assertLess(time.monotonic() - started, 5)
        self.assertEqual(load_workbook(final, data_only=True)["Big"]["B6000"].value, 12000)

    def test_stub_engine_runs_staging_and_read_back(self):
        _, build, manifest = build_budget(self.directory.name)
        stub = Path(self.directory.name) / "soffice-stub"
        stub.write_text(STUB_ENGINE.format(python=sys.executable))
        stub.chmod(0o755)
        final = Path(self.directory.name) / "stub-final.xlsx"
        code, report = run_main(
            recalc, ["--input", str(build), "--output", str(final), "--workdir", str(Path(self.directory.name) / "w"), "--soffice", str(stub)]
        )
        self.assertEqual((code, report), (0, {"errors": [], "formulas": 1}))
        result = inspect_xlsx.inspect(final, manifest)
        self.assertTrue(result["ok"] and result["verified"], result)
        staged = zipfile.ZipFile(Path(self.directory.name) / "w" / "calc-input" / "input.xlsx").read("xl/workbook.xml").decode()
        self.assertIn('forceFullCalc="1"', staged)
        self.assertEqual(staged.count("<calcPr"), 1)

    def test_failing_engine_reports_one_error_and_exits_three(self):
        _, build, _ = build_budget(self.directory.name)
        stub = Path(self.directory.name) / "soffice-broken"
        stub.write_text("#!/bin/sh\nexit 1\n")
        stub.chmod(0o755)
        code, report = run_main(
            recalc,
            ["--input", str(build), "--output", str(Path(self.directory.name) / "f.xlsx"), "--workdir", str(Path(self.directory.name) / "w"), "--soffice", str(stub)],
        )
        self.assertEqual(code, 3)
        self.assertEqual(set(report), {"errors", "formulas"})
        self.assertEqual(len(report["errors"]), 1)
        self.assertTrue(report["errors"][0]["value"].startswith("calculation failed"))

    def test_engine_error_value_is_listed_and_blocks_delivery(self):
        book = helpers.Book()
        ws = book.sheet("Budget")
        book.put(ws, "A1", 1)
        book.put(ws, "B1", "=SUM(A1:A1)")
        build = Path(self.directory.name) / "err.xlsx"
        book.save(build)
        stub = Path(self.directory.name) / "soffice-err"
        stub.write_text(
            "#!{python}\nimport sys\nfrom pathlib import Path\nfrom openpyxl import load_workbook\n"
            "a = sys.argv[1:]\nout = Path(a[a.index('--outdir') + 1])\nwb = load_workbook(a[-1])\n"
            "wb['Budget']['B1'] = '#DIV/0!'\nwb.save(out / Path(a[-1]).name)\n".format(python=sys.executable)
        )
        stub.chmod(0o755)
        code, report = run_main(
            recalc,
            ["--input", str(build), "--output", str(Path(self.directory.name) / "e-final.xlsx"), "--workdir", str(Path(self.directory.name) / "w"), "--soffice", str(stub)],
        )
        self.assertEqual(code, 1)
        self.assertEqual(report, {"errors": [{"sheet": "Budget", "cell": "B1", "value": "#DIV/0!"}], "formulas": 1})


class BuilderRuleTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.book = helpers.Book()

    def test_text_that_looks_like_a_number_stays_text(self):
        ws = self.book.sheet("Ids")
        self.book.put(ws, "A1", "007")
        self.book.put(ws, "A2", helpers.Text("=not a formula"))
        self.assertEqual(ws["A1"].value, "007")
        self.assertEqual(ws["A1"].data_type, "s")
        self.assertEqual(ws["A2"].data_type, "s")

    def test_dates_stay_dates(self):
        ws = self.book.sheet("Dates")
        self.book.put(ws, "A1", dt.date(2026, 3, 1))
        self.assertEqual(ws["A1"].number_format, helpers.FMT_DATE)
        path = Path(self.directory.name) / "d.xlsx"
        self.book.save(path)
        self.assertEqual(load_workbook(path)["Dates"]["A1"].value, dt.datetime(2026, 3, 1))

    def test_float_without_format_keeps_decimals(self):
        ws = self.book.sheet("Prices")
        self.book.put(ws, "A1", 400.5)
        self.assertEqual(ws["A1"].number_format, "#,##0.00")

    def test_sheet_name_rules(self):
        self.book.sheet("Budget")
        for bad in ["Budget", "budget", "a/b", "x" * 32, "", "'quoted"]:
            with self.subTest(name=bad), self.assertRaises(helpers.WorkbookRuleError):
                self.book.sheet(bad)

    def test_formula_syntax_rules(self):
        ws = self.book.sheet("F")
        for bad in ["=SUM(A1:A2", "=SUM(A1;A2)", "==A1"]:
            with self.subTest(formula=bad), self.assertRaises(helpers.WorkbookRuleError):
                self.book.put(ws, "A1", bad)
        self.book.put(ws, "A1", '=IF(B1=")","a;b","c")')

    def test_table_requires_unique_text_headers(self):
        ws = self.book.sheet("T")
        self.book.header(ws, ["Name", "Qty"])
        self.book.put_rows(ws, 2, [["a", 1], ["b", 2]])
        self.book.table(ws, "A1:B3", "Items")
        path = Path(self.directory.name) / "t.xlsx"
        self.book.save(path)
        self.assertIn("Items", load_workbook(path)["T"].tables)
        with self.assertRaises(helpers.WorkbookRuleError):
            self.book.table(ws, "A1:B3", "Items")
        other = self.book.sheet("U")
        other["A1"], other["B1"] = "x", "x"
        with self.assertRaises(helpers.WorkbookRuleError):
            self.book.table(other, "A1:B2", "Other")

    def test_named_range_and_chart_survive_save(self):
        ws = self.book.sheet("Sales Data")
        self.book.header(ws, ["Month", "Sales"])
        self.book.put_rows(ws, 2, [["Jan", 10], ["Feb", 20], ["Mar", 15]])
        self.book.put(ws, "D1", 0.2, fmt=helpers.FMT_PERCENT, role="input")
        self.book.name("TaxRate", ws, "D1")
        self.book.chart(ws, "bar", "Sales by month", "B1:B4", "A2:A4", "F2", x_title="Month", y_title="Sales")
        path, manifest = Path(self.directory.name) / "c.xlsx", Path(self.directory.name) / "c.json"
        self.book.save(path, manifest)
        workbook = load_workbook(path)
        self.assertEqual(workbook.defined_names["TaxRate"].attr_text, "'Sales Data'!$D$1")
        self.assertEqual(len(workbook["Sales Data"]._charts), 1)
        self.assertTrue(inspect_xlsx.inspect(path, manifest)["ok"])

    def test_fit_columns_uses_displayed_text(self):
        ws = self.book.sheet("W")
        self.book.put(ws, "A1", 1234567.891, fmt=helpers.currency_format("$"))
        self.book.put(ws, "B1", "short")
        self.book.fit_columns(ws)
        self.assertGreaterEqual(ws.column_dimensions["A"].width, len("$1,234,567.89"))
        self.assertLess(ws.column_dimensions["B"].width, 14)

    def test_calculation_is_forced_on_open(self):
        ws = self.book.sheet("C")
        self.book.put(ws, "A1", "=1+1")
        path = Path(self.directory.name) / "c.xlsx"
        self.book.save(path)
        self.assertTrue(load_workbook(path).calculation.fullCalcOnLoad)


def coffee_shop_book(kind):
    """The shape of a monthly budget: inputs typed in, a summary sheet of formulas, one chart."""
    book = helpers.Book()
    inputs, summary = book.sheet("Inputs"), book.sheet("Summary")
    revenue = [21900, 21150, 25700, 26900, 28500, 30400, 31800, 30800, 27800, 29000, 31500, 36100]
    expenses = [23500, 22980, 24100, 24800, 25200, 26100, 26900, 27300, 26400, 26800, 27900, 29400]
    book.header(inputs, ["Month", "Revenue", "Expenses"])
    book.header(summary, ["Month", "Revenue", "Expenses"])
    for index, (earned, spent) in enumerate(zip(revenue, expenses)):
        row = index + 2
        book.put(inputs, f"A{row}", f"M{index + 1}")
        book.put(inputs, f"B{row}", earned, role="input")
        book.put(inputs, f"C{row}", spent, role="input")
        book.put(summary, f"A{row}", f"M{index + 1}")
        book.put(summary, f"B{row}", f"=Inputs!B{row}", fmt=helpers.FMT_INTEGER, expect=earned)
        book.put(summary, f"C{row}", f"=Inputs!C{row}", fmt=helpers.FMT_INTEGER, expect=spent)
    book.chart(summary, kind, "Revenue vs expenses", "B1:C13", "A2:A13", "F2")
    return book


def chart_xml(path):
    with zipfile.ZipFile(path) as archive:
        return archive.read("xl/charts/chart1.xml").decode("utf-8")


def value_axis(xml):
    return xml[xml.index("<valAx>") : xml.index("</valAx>")]


class ChartAxisTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)

    def fitted(self, kind):
        book = coffee_shop_book(kind)
        build, manifest = Path(self.directory.name) / "build.xlsx", Path(self.directory.name) / "manifest.json"
        book.save(build, manifest)
        values = recalc.manifest_values(manifest)
        final = Path(self.directory.name) / "final.xlsx"
        recalc.embed_values(build, values, final)
        return final, values

    def test_a_line_chart_of_formula_cells_starts_below_its_lowest_point(self):
        final, values = self.fitted("line")
        self.assertNotIn("<min ", chart_xml(final))
        self.assertEqual(recalc.fit_trend_axes(final, values), 1)
        axis = value_axis(chart_xml(final))
        self.assertIn('<min val="18000"/>', axis)
        self.assertEqual(chart_xml(final).count("<min "), 1)
        self.assertEqual(recalc.fit_trend_axes(final, values), 0)
        self.assertTrue(load_workbook(final)["Summary"]._charts)
        self.assertTrue(inspect_xlsx.inspect(final, Path(self.directory.name) / "manifest.json")["ok"])

    def test_a_bar_chart_keeps_its_zero_baseline(self):
        final, values = self.fitted("bar")
        self.assertEqual(recalc.fit_trend_axes(final, values), 0)
        self.assertNotIn("<min ", chart_xml(final))

    def test_an_area_chart_keeps_its_zero_baseline(self):
        final, values = self.fitted("line")
        with zipfile.ZipFile(final) as archive:
            parts = {name: archive.read(name) for name in archive.namelist()}
        parts["xl/charts/chart1.xml"] = (
            parts["xl/charts/chart1.xml"].replace(b"<lineChart>", b"<areaChart>").replace(b"</lineChart>", b"</areaChart>")
        )
        with zipfile.ZipFile(final, "w") as out:
            for name, data in parts.items():
                out.writestr(name, data)
        self.assertIn("<areaChart>", chart_xml(final))
        self.assertEqual(recalc.fit_trend_axes(final, values), 0)
        self.assertNotIn("<min ", chart_xml(final))

    def test_the_recalc_command_fits_a_chart_over_typed_numbers_without_an_engine(self):
        book = helpers.Book()
        ws = book.sheet("Trend")
        book.header(ws, ["Week", "Visits"])
        book.put_rows(ws, 2, [["W1", 1180], ["W2", 1210], ["W3", 1195], ["W4", 1260]])
        book.chart(ws, "line", "Visits", "B1:B5", "A2:A5", "D2")
        build, final = Path(self.directory.name) / "t.xlsx", Path(self.directory.name) / "t-final.xlsx"
        book.save(build)
        code, report = run_main(recalc, ["--input", str(build), "--output", str(final), "--soffice", "/nonexistent/soffice"])
        self.assertEqual((code, report), (0, {"errors": [], "formulas": 0}))
        self.assertIn('<min val="1160"/>', value_axis(chart_xml(final)))

    def test_axes_that_the_data_cross_or_touch_zero_are_left_automatic(self):
        self.assertIsNone(recalc.trend_axis_floor([-40, 10, 30]))
        self.assertIsNone(recalc.trend_axis_floor([0, 10, 30]))
        self.assertIsNone(recalc.trend_axis_floor([5, 5, 5]))
        self.assertIsNone(recalc.trend_axis_floor([40]))
        self.assertIsNone(recalc.trend_axis_floor([5, 40]))
        self.assertEqual(recalc.trend_axis_floor([0.89, 0.9, 0.91]), 0.885)

    def test_an_explicit_minimum_is_kept(self):
        final, values = self.fitted("line")
        with zipfile.ZipFile(final) as archive:
            parts = {name: archive.read(name) for name in archive.namelist()}
        parts["xl/charts/chart1.xml"] = parts["xl/charts/chart1.xml"].replace(
            b"<scaling><orientation", b'<scaling><min val="7"/><orientation', 1
        )
        with zipfile.ZipFile(final, "w") as out:
            for name, data in parts.items():
                out.writestr(name, data)
        self.assertEqual(recalc.fit_trend_axes(final, values), 0)


class CsvTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)

    def test_text_is_written_exactly_as_given(self):
        path = Path(self.directory.name) / "fruit.csv"
        helpers.write_csv(path, [["fruit", "price"], ["apple", "1.20"], ["banana", "0.90"], ["cherry", helpers.fixed(2.1, 2)]])
        self.assertEqual(path.read_bytes(), b"fruit,price\r\napple,1.20\r\nbanana,0.90\r\ncherry,2.10\r\n")

    def test_float_is_not_padded_so_strings_are_required_for_form(self):
        path = Path(self.directory.name) / "f.csv"
        helpers.write_csv(path, [["a", 1.2]])
        self.assertEqual(path.read_bytes(), b"a,1.2\r\n")

    def test_quoting_and_delimiter(self):
        path = Path(self.directory.name) / "q.csv"
        rows = [["name", "note"], ["Ana, Jr.", 'said "hi"'], ["Bo", "line1\nline2"]]
        helpers.write_csv(path, rows)
        self.assertEqual(helpers.read_csv(path), rows)
        helpers.write_csv(path, [["a", "1,5"]], delimiter=";")
        self.assertEqual(path.read_bytes(), b"a;1,5\r\n")

    def test_formula_text_is_refused(self):
        with self.assertRaises(helpers.WorkbookRuleError):
            helpers.write_csv(Path(self.directory.name) / "x.csv", [["=SUM(A1:A2)"]])

    def test_encoding_and_bom(self):
        path = Path(self.directory.name) / "u.csv"
        helpers.write_csv(path, [["name"], ["Zoë"]], bom=True)
        self.assertEqual(path.read_bytes()[:3], b"\xef\xbb\xbf")
        self.assertEqual(helpers.read_csv(path), [["name"], ["Zoë"]])


class EditTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        book = helpers.Book()
        ws = book.sheet("Budget")
        book.header(ws, ["Category", "Amount"])
        book.put_rows(ws, 2, [["Rent", 1200], ["Food", 400.5]], fmts=[None, helpers.FMT_DECIMAL])
        book.put(ws, "A4", "Total")
        book.put(ws, "B4", "=SUM(B2:B3)", fmt=helpers.FMT_DECIMAL, expect=1600.5)
        book.chart(ws, "bar", "Spend", "B1:B3", "A2:A3", "D2")
        other = book.sheet("Notes")
        book.put(other, "A1", "keep me")
        self.original = Path(self.directory.name) / "original.xlsx"
        book.save(self.original)

    def edit(self, change):
        workbook = load_workbook(self.original)
        change(workbook)
        path = Path(self.directory.name) / "edited.xlsx"
        workbook.save(path)
        return path

    def test_change_inside_asked_cells_passes(self):
        def change(workbook):
            workbook["Budget"]["B2"] = 1300

        path = self.edit(change)
        report = inspect_xlsx.inspect(path, reference=self.original, changed="Budget!B2", allow_uncomputed=True)
        self.assertTrue(report["ok"], report)
        self.assertEqual(report["stats"]["cells_changed_as_asked"], 1)

    def test_change_outside_asked_cells_fails(self):
        def change(workbook):
            workbook["Budget"]["B2"] = 1300
            workbook["Notes"]["A1"] = "oops"

        path = self.edit(change)
        report = inspect_xlsx.inspect(path, reference=self.original, changed="Budget!B2", allow_uncomputed=True)
        self.assertFalse(report["ok"])
        self.assertTrue(any("Notes!A1" in message for message in report["failures"]))

    def test_lost_formula_and_format_fail(self):
        def change(workbook):
            workbook["Budget"]["B4"] = 1600.5
            workbook["Budget"]["B3"].number_format = "General"

        path = self.edit(change)
        report = inspect_xlsx.inspect(path, reference=self.original, changed="", allow_uncomputed=True)
        self.assertFalse(report["ok"])
        self.assertEqual(sum("outside the cells asked for" in m for m in report["failures"]), 2)

    def test_lost_chart_fails(self):
        def change(workbook):
            workbook["Budget"]._charts.clear()

        path = self.edit(change)
        report = inspect_xlsx.inspect(path, reference=self.original, changed="", allow_uncomputed=True)
        self.assertTrue(any("lost" in message and "chart" in message for message in report["failures"]))

    def test_removed_sheet_fails(self):
        def change(workbook):
            del workbook["Notes"]

        path = self.edit(change)
        report = inspect_xlsx.inspect(path, reference=self.original, changed="", allow_uncomputed=True)
        self.assertTrue(any("Notes was removed" in message for message in report["failures"]))

    def test_new_sheet_needs_permission(self):
        def change(workbook):
            workbook.create_sheet("Extra")

        path = self.edit(change)
        denied = inspect_xlsx.inspect(path, reference=self.original, allow_uncomputed=True)
        allowed = inspect_xlsx.inspect(path, reference=self.original, allow_new_sheets=True, allow_uncomputed=True)
        self.assertFalse(denied["ok"])
        self.assertTrue(allowed["ok"], allowed)


if __name__ == "__main__":
    unittest.main()
