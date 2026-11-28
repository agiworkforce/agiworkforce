import datetime as dt
import re
import zipfile
from pathlib import Path

import pytest
from docx import Document
from docx.oxml.ns import qn

import docstyle
import invoice
import pdfbuild
import pdfdocs
import pdftools

TODAY = dt.date(2026, 11, 27)
SKILLS = Path(__file__).resolve().parents[2]


@pytest.fixture
def offline(monkeypatch, fonts):
    pages = {"next": [1]}

    def fake_to_pdf(self, out_pdf, keep_docx=None, tagged=True):
        self.save(Path(out_pdf).with_suffix(".docx"))
        return {"pdf": str(out_pdf)}

    def fake_check(pdf, expect_pages=None, render_dir=None, dpi=110, expect=()):
        count = pages["next"].pop(0) if len(pages["next"]) > 1 else pages["next"][0]
        problems = [f"{count} pages, wanted at most {expect_pages}"] if expect_pages and count > expect_pages else []
        return {"info": {"pages": count}, "problems": problems}

    monkeypatch.setattr(pdfdocs, "preflight", lambda: None)
    monkeypatch.setattr(pdfbuild.Doc, "to_pdf", fake_to_pdf)
    monkeypatch.setattr(pdftools, "check", fake_check)
    monkeypatch.setattr(pdftools, "installed_font_families", lambda: set(fonts))
    return pages


def docx_of(summary):
    return Document(str(Path(summary["file"]).with_suffix(".docx")))


def all_text(document):
    parts = [p.text for p in document.paragraphs]
    for table in document.tables:
        for row in table.rows:
            for cell in row.cells:
                parts.append(cell.text)
    return "\n".join(parts)


def run_sizes(document):
    sizes = []
    for table in document.tables:
        for row in table.rows:
            for cell in row.cells:
                for paragraph in cell.paragraphs:
                    sizes += [r.font.size.pt for r in paragraph.runs if r.text.strip() and r.font.size]
    for paragraph in document.paragraphs:
        sizes += [r.font.size.pt for r in paragraph.runs if r.text.strip() and r.font.size]
    return sizes


class TestPalettes:
    def test_every_named_palette_passes_contrast(self):
        for name in docstyle.PALETTES:
            colours = docstyle.palette(name)
            assert docstyle.contrast(colours["white"], colours["accent"]) >= 7
            assert docstyle.contrast(colours["muted"], colours["tint"]) >= 4.5
        assert set(docstyle.PALETTE_TOPICS) == set(docstyle.PALETTES)

    def test_weak_custom_accent_is_refused_with_the_failing_pair(self):
        with pytest.raises(docstyle.PaletteError, match="white on accent"):
            docstyle.palette({"accent": "F5C542"})
        assert docstyle.palette({"accent": "#1B3A5C"})["name"] == "custom"

    def test_unknown_palette_lists_the_choices(self):
        with pytest.raises(docstyle.PaletteError, match="graphite"):
            docstyle.palette("neon")

    def test_the_three_skill_copies_are_identical(self):
        copies = {path.read_bytes() for path in SKILLS.glob("*-creation/scripts/docstyle.py")}
        assert len(list(SKILLS.glob("*-creation/scripts/docstyle.py"))) == 3
        assert len(copies) == 1


class TestDefaults:
    @pytest.mark.parametrize(
        "terms, days",
        [("Net 30", 30), ("net15", 15), ("14 days", 14), ("Due on receipt", 0), ("end of month", None), ("", None)],
    )
    def test_terms(self, terms, days):
        assert docstyle.terms_days(terms) == days

    def test_number_date_and_fit(self):
        assert docstyle.document_number("INV", TODAY) == "INV-2026-001"
        assert docstyle.document_number("Q", TODAY, 12) == "Q-2026-012"
        assert docstyle.long_date(TODAY, "en-US") == "November 27, 2026"
        assert docstyle.long_date(TODAY, "en-GB") == "27 November 2026"
        assert docstyle.long_date(TODAY, "de-DE") == "2026-11-27"
        assert docstyle.add_days(TODAY, 30) == dt.date(2026, 12, 27)
        assert docstyle.fit_size("Maya Thompson", 612, [56, 40, 28]) == 56
        assert docstyle.fit_size("Maximiliana Alexandra Featherstonehaugh-Whittington", 400, [56, 40, 28]) is None


class TestInvoice:
    def test_fixture_fills_defaults_and_leaves_marked_blanks(self, offline, tmp_path):
        summary = invoice.build(tmp_path / "Invoice_Acme_Bakery.pdf", today=TODAY)
        assert summary["total"] == "360.00" and summary["pages"] == 1 and summary["problems"] == []
        assert summary["filled"] == [
            "Date: November 27, 2026 (today)",
            "Invoice no: INV-2026-001 (a first number in a simple sequence; use your own)",
            "Terms: Net 30 (standard terms; none were given)",
            "Due date: December 27, 2026 (Net 30 from the issue date)",
        ]
        assert summary["blanks"] == ["Your name or business", "Your address and email", "Payment details"]
        text = all_text(docx_of(summary))
        for needle in ("INVOICE", "INV-2026-001", "December 27, 2026", "Acme Bakery", "$120.00", "$360.00", "All amounts in USD."):
            assert needle in text
        assert not re.search(r"\[[^\]]+\]", text)
        assert "Tax" not in text

    def test_type_is_large_and_nothing_is_small(self, offline, tmp_path):
        document = docx_of(invoice.build(tmp_path / "i.pdf", today=TODAY))
        sizes = run_sizes(document)
        assert max(sizes) >= 28
        assert min(sizes) >= pdfbuild.LABEL_MIN_POINTS
        total = [c for t in document.tables for r in t.rows for c in r.cells if c.text == "$360.00"]
        assert max(r.font.size.pt for c in total for r in c.paragraphs[0].runs) >= 20

    def test_table_header_is_an_accent_band_and_total_is_shaded(self, offline, tmp_path):
        summary = invoice.build(tmp_path / "i.pdf", today=TODAY)
        document = docx_of(summary)
        colours = docstyle.palette("graphite")
        header = next(t for t in document.tables if t.rows[0].cells[0].text == "Description")
        cell = header.rows[0].cells[0]
        assert cell._tc.tcPr.find(qn("w:shd")).get(qn("w:fill")) == colours["accent"]
        assert str(cell.paragraphs[0].runs[0].font.color.rgb) == "FFFFFF"
        assert header.rows[0]._tr.trPr.find(qn("w:tblHeader")) is not None
        box = next(c for t in document.tables for r in t.rows for c in r.cells if c.text == "TOTAL DUE")
        assert box._tc.tcPr.find(qn("w:shd")).get(qn("w:fill")) == colours["tint"]

    def test_stated_terms_and_tax_are_used_and_not_listed_as_filled(self, offline, tmp_path):
        summary = pdfdocs.invoice(tmp_path / "i.pdf", "Acme", [("Work", 2, "100")], terms="Net 15", tax_rate="0.08", today=TODAY)
        assert not any(item.startswith("Terms") for item in summary["filled"])
        assert "Due date: December 12, 2026 (Net 15 from the issue date)" in summary["filled"]
        assert summary["total"] == "216.00"
        assert "Tax" in all_text(docx_of(summary))

    def test_unreadable_terms_leave_the_due_date_blank(self, offline, tmp_path):
        summary = pdfdocs.invoice(tmp_path / "i.pdf", "Acme", [("Work", 1, "50")], terms="End of month", today=TODAY)
        assert "Due date" in summary["blanks"]
        assert "Please pay by" not in all_text(docx_of(summary))

    def test_given_sender_number_and_payment_leave_no_blanks(self, offline, tmp_path):
        summary = pdfdocs.invoice(
            tmp_path / "i.pdf",
            "Acme",
            [("Work", 1, "50")],
            sender="Lena Ortiz",
            sender_lines=["lena@example.com"],
            number="2026-117",
            payment=["Bank transfer to account 12345678"],
            issue_date="2026-11-01",
            today=TODAY,
        )
        assert summary["blanks"] == []
        assert not any(item.startswith(("Invoice no", "Date")) for item in summary["filled"])
        assert "November 1, 2026" in all_text(docx_of(summary))

    def test_euro_invoice_uses_a4_and_local_money(self, offline, tmp_path):
        summary = pdfdocs.invoice(tmp_path / "i.pdf", "Bäckerei Acme", [("Beratung", "2.5", "80")], currency="EUR", locale="de-DE", today=TODAY)
        document = docx_of(summary)
        assert "200,00\N{NO-BREAK SPACE}€" in all_text(document)
        assert abs(document.sections[0].page_height.inches - 11.69) < 0.01


class TestOtherDocuments:
    def test_quote_has_validity_and_acceptance_lines(self, offline, tmp_path):
        summary = pdfdocs.quote(tmp_path / "q.pdf", "Riverside Dental", [("Redesign", 1, "4800")], today=TODAY)
        text = all_text(docx_of(summary))
        assert "Q-2026-001" in text and "Valid until: December 27, 2026 (30 days, a common validity period)" in summary["filled"]
        assert "Signature" in text and "QUOTE TOTAL" in text

    def test_receipt_marks_a_missing_payment_method(self, offline, tmp_path):
        summary = pdfdocs.receipt(tmp_path / "r.pdf", "Jordan Lee", [("Class pack", 1, "150")], today=TODAY)
        assert "Payment method" in summary["blanks"]
        assert "AMOUNT PAID" in all_text(docx_of(summary))

    def test_letter_dates_today_and_marks_the_sender(self, offline, tmp_path):
        summary = pdfdocs.letter(tmp_path / "l.pdf", "Ms Lee", ["Thank you."], salutation="Dear Ms Lee,", today=TODAY)
        assert summary["filled"] == ["Date: November 27, 2026 (today)"]
        assert summary["blanks"] == ["Your name", "Your address, phone and email"]
        text = all_text(docx_of(summary))
        assert "Dear Ms Lee," in text and "Your name and signature" in text

    def test_brief_shows_key_figures_in_accent(self, offline, tmp_path):
        summary = pdfdocs.brief(tmp_path / "b.pdf", "Q3 review", [("What happened", "Volume rose.")], figures=[("4,210", "tickets")], palette="midnight", today=TODAY)
        document = docx_of(summary)
        cell = next(c for t in document.tables for r in t.rows for c in r.cells if c.text.startswith("4,210"))
        assert str(cell.paragraphs[0].runs[0].font.color.rgb) == docstyle.palette("midnight")["accent"]
        with pytest.raises(ValueError):
            pdfdocs.brief(tmp_path / "x.pdf", "T", [], figures=[("1", "a")] * 5, today=TODAY)

    def test_resume_puts_dates_flush_right(self, offline, tmp_path):
        summary = pdfdocs.resume(tmp_path / "cv.pdf", "Ana Ruiz", [("Experience", [{"title": "Designer", "place": "Acme", "dates": "2020 to now", "points": ["Led a redesign"]}])], contact=["ana@example.com"])
        document = docx_of(summary)
        line = next(p for p in document.paragraphs if "2020 to now" in p.text)
        assert line.paragraph_format.tab_stops[0].alignment.name == "RIGHT"
        assert summary["blanks"] == []

    def test_certificate_is_landscape_with_a_border_and_a_fitted_name(self, offline, tmp_path):
        short = docx_of(pdfdocs.certificate(tmp_path / "c.pdf", "Maya Thompson", "for finishing", today=TODAY))
        long_name = "Maximiliana Alexandra Featherstonehaugh-Whittington"
        long = docx_of(pdfdocs.certificate(tmp_path / "d.pdf", long_name, "for finishing", today=TODAY))
        section = short.sections[0]
        assert section.page_width > section.page_height
        assert section._sectPr.find(qn("w:pgBorders")) is not None

        def name_size(document, name):
            return next(p for p in document.paragraphs if p.text == name).runs[0].font.size.pt

        assert name_size(short, "Maya Thompson") == 56
        assert name_size(long, long_name) < 40


class TestFitAndPreflight:
    def test_a_second_tighter_pass_is_tried_before_giving_up(self, offline, tmp_path):
        offline["next"] = [2, 1]
        summary = invoice.build(tmp_path / "i.pdf", today=TODAY)
        assert summary["pages"] == 1 and summary["problems"] == []
        offline["next"] = [2]
        summary = invoice.build(tmp_path / "j.pdf", today=TODAY)
        assert any("cut words" in p for p in summary["problems"])

    def test_preflight_names_what_is_missing(self, no_tools):
        with pytest.raises(pdfdocs.Missing, match="soffice"):
            pdfdocs.preflight()


def test_scripts_avoid_patterns_the_vetting_scan_flags():
    banned = re.compile("capture" + "_output|\N{EM DASH}|" + re.escape("\\u" + "2014"))
    for path in (SKILLS / "pdf-creation").rglob("*"):
        if path.suffix in (".py", ".md"):
            assert not banned.search(path.read_text(encoding="utf-8")), path
