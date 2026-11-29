from __future__ import annotations

import datetime as dt
import re
import sys
from pathlib import Path

import pytest
from docx import Document
from docx.oxml.ns import qn

SCRIPTS = Path(__file__).resolve().parent.parent / "scripts"
sys.path.insert(0, str(SCRIPTS))

import docstyle  # noqa: E402
import docx_helpers as dh  # noqa: E402
import docxdocs  # noqa: E402
import example_agenda  # noqa: E402
import inspect_docx  # noqa: E402

TODAY = dt.date(2026, 11, 27)


@pytest.fixture
def rendered(monkeypatch):
    pages = {"texts": ["Line one\nLine two\nLine three\n"]}
    monkeypatch.setattr(docxdocs, "preflight", lambda: None)
    monkeypatch.setattr(docxdocs.render_pages, "render_pdf", lambda path, out: str(Path(out) / "x.pdf"))
    monkeypatch.setattr(docxdocs.render_pages, "pdf_page_texts", lambda pdf: list(pages["texts"]))
    return pages


def text_of(path):
    document = Document(path)
    parts = [p.text for p in document.paragraphs]
    parts += [c.text for t in document.tables for r in t.rows for c in r.cells]
    return "\n".join(parts)


def fill(cell):
    shade = cell._tc.tcPr.find(qn("w:shd"))
    return None if shade is None else shade.get(qn("w:fill"))


class TestAgenda:
    def test_fixture_adds_up_lays_out_and_marks_the_blanks(self, rendered, tmp_path):
        summary = example_agenda.build(str(tmp_path / "Weekly_Team_Sync_Agenda.docx"), work_dir=str(tmp_path))
        assert summary["pages"] == 1 and summary["problems"] == []
        assert summary["blanks"] == ["Date", "Time", "Facilitator", "Note-taker"]
        document = Document(summary["file"])
        details, timed, actions = document.tables[0], document.tables[1], document.tables[2]
        colours = docstyle.palette("graphite")
        assert fill(details.cell(0, 0)) == colours["tint"] and fill(details.cell(1, 3)) == colours["tint"]
        assert fill(timed.cell(0, 0)) == colours["accent"]
        assert [r.cells[0].text for r in timed.rows][-1] == "0:28\N{EN DASH}0:30"
        assert len(actions.rows) == 4
        assert document.paragraphs[0].text == "Weekly Team Sync"
        assert document.core_properties.title == "Weekly Team Sync Agenda"
        assert not re.search(r"\[[^\]]+\]", text_of(summary["file"]))

    def test_items_that_do_not_fill_the_meeting_are_refused(self, tmp_path):
        with pytest.raises(ValueError, match="25 minutes"):
            docxdocs.agenda(str(tmp_path / "a.docx"), "Sync", [(10, "A", "", ""), (15, "B", "", "")], duration=30, check=False)

    def test_rows_start_at_zero_and_run_on(self):
        rows, total = docxdocs.agenda_rows([(5, "A", "x", "y"), (70, "B", "", "")])
        assert total == 75
        assert rows[1][0] == "0:05\N{EN DASH}1:15"


class TestOtherDocuments:
    def test_letter_dates_today_and_marks_sender_lines(self, rendered, tmp_path):
        summary = docxdocs.letter(str(tmp_path / "l.docx"), "Ms Lee", ["Thank you."], salutation="Dear Ms Lee,", today=TODAY, work_dir=str(tmp_path))
        assert summary["filled"] == ["Date: November 27, 2026 (today)"]
        assert summary["blanks"] == ["Your name", "Your address, phone and email"]
        text = text_of(summary["file"])
        assert "November 27, 2026" in text and "Your name and signature" in text

    def test_letter_with_sender_uses_the_letterhead_style(self, rendered, tmp_path):
        summary = docxdocs.letter(str(tmp_path / "l.docx"), "Ms Lee", ["Hi."], sender="Ana Ruiz", sender_lines=["ana@example.com"], today=TODAY, work_dir=str(tmp_path))
        document = Document(summary["file"])
        assert document.paragraphs[0].style.name == "Letterhead"
        assert summary["blanks"] == []

    def test_memo_shows_a_shaded_details_box_and_marks_a_missing_sender(self, rendered, tmp_path):
        summary = docxdocs.memo(str(tmp_path / "m.docx"), "All staff", "Parking", [(None, "Level 2 closes."), ("What changes", ["Use level 3"])], today=TODAY, work_dir=str(tmp_path))
        assert summary["blanks"] == ["From"] and summary["problems"] == []
        box = Document(summary["file"]).tables[0]
        assert [box.cell(i, 0).text for i in range(4)] == ["To", "From", "Date", "Subject"]
        assert box.cell(1, 1).paragraphs[0].paragraph_format.tab_stops[0].leader.name == "LINES"

    def test_report_contents_is_a_word_toc_field_not_typed_text(self, rendered, tmp_path):
        rendered["texts"] = ["Contents\nWhy ........\nNext steps ........\n", "Why\ntext\n", "Next steps\ntext\n"]
        summary = docxdocs.report(
            str(tmp_path / "r.docx"),
            "Onboarding",
            [("Why", "Text."), ("Next steps", ["Point"])],
            contents=True,
            today=TODAY,
            work_dir=str(tmp_path),
        )
        document = Document(summary["file"])
        xml = document.element.xml
        assert 'TOC \\o "1-3" \\h \\z \\u' in xml and xml.count("<w:hyperlink ") == 2
        entries = [p for p in document.paragraphs if p.style.name.startswith("toc ")]
        assert [e.text for e in entries] == ["Why\t2", "Next steps\t3"]
        assert [p.text for p in document.paragraphs if p.style.name == "TOC Heading"] == ["Contents"]
        without = docxdocs.report(str(tmp_path / "n.docx"), "Onboarding", [("Why", "Text.")], today=TODAY, work_dir=str(tmp_path))
        assert "TOC \\o" not in Document(without["file"]).element.xml

    def test_report_right_aligns_numbers_with_units(self, rendered, tmp_path):
        summary = docxdocs.report(
            str(tmp_path / "r.docx"),
            "Q3",
            [("Detail", "Text.", (["Month", "Tickets", "Reply"], [["July", "1,180", "3.9 h"], ["August", "1,300", "4.6 h"]]), "By month")],
            figures=[("4,210", "tickets")],
            palette="midnight",
            today=TODAY,
            work_dir=str(tmp_path),
        )
        document = Document(summary["file"])
        data = document.tables[1]
        assert [data.cell(1, i).paragraphs[0].alignment.name for i in range(3)] == ["LEFT", "RIGHT", "RIGHT"]
        figure = document.tables[0].cell(0, 0).paragraphs[0]
        assert figure.style.name == "Figure Value"
        assert str(figure.style.font.color.rgb) == docstyle.palette("midnight")["accent"]

    def test_brief_is_held_to_one_page(self, rendered, tmp_path):
        rendered["texts"] = ["a\n" * 40, "b\nc\n"]
        summary = docxdocs.brief(str(tmp_path / "b.docx"), "Laptops", [("Why", "Slow setup.")], today=TODAY, work_dir=str(tmp_path))
        assert summary["kind"] == "brief" and summary["pages"] == 2
        assert any("cut words" in p for p in summary["problems"])

    def test_resume_dates_sit_flush_right(self, rendered, tmp_path):
        summary = docxdocs.resume(str(tmp_path / "cv.docx"), "Ana Ruiz", [("Experience", [{"title": "Designer", "place": "Acme", "dates": "2020 to now", "points": ["Led a redesign"]}])], contact=["ana@example.com"], work_dir=str(tmp_path))
        document = Document(summary["file"])
        line = next(p for p in document.paragraphs if "2020 to now" in p.text)
        assert line.paragraph_format.tab_stops[0].alignment.name == "RIGHT"
        assert document.paragraphs[0].style.name == "Title"


class TestHelpers:
    def test_palette_sets_the_accent_everywhere(self):
        doc = dh.new_document(palette="evergreen")
        accent = docstyle.palette("evergreen")["accent"]
        assert str(doc.styles["Heading 1"].font.color.rgb) == accent
        grid = dh.table(doc, ["A", "B"], [["1", "2"]])
        assert fill(grid.cell(0, 0)) == accent

    def test_subtitle_has_no_letter_spacing_and_table_text_is_readable(self):
        doc = dh.new_document(body_pt=11)
        assert doc.styles["Subtitle"].element.rPr.find(qn("w:spacing")) is None
        assert doc.styles["Table Text"].font.size.pt >= 10.5

    def test_uniformly_shaded_box_is_not_taken_for_a_header(self):
        doc = dh.new_document(title="T")
        dh.info_box(doc, [("To", "A"), ("From", None), ("Date", "B"), ("Subject", "C")], columns=1)
        assert inspect_docx.structure_problems(doc) == []
        other = dh.new_document(title="T")
        grid = dh.table(other, None, [["a", "b"], ["c", "d"], ["e", "f"]])
        dh._shade(grid.cell(0, 0), "1F3864")
        assert any("does not repeat" in p for p in inspect_docx.structure_problems(other))

    def test_missing_tools_stop_before_any_file_is_written(self, monkeypatch, tmp_path):
        monkeypatch.setattr(docxdocs.shutil, "which", lambda name: None)
        with pytest.raises(docxdocs.Missing, match="soffice"):
            docxdocs.memo(str(tmp_path / "m.docx"), "All", "Subject", [(None, "Text.")], today=TODAY)
        assert not (tmp_path / "m.docx").exists()


def test_scripts_avoid_patterns_the_vetting_scan_flags():
    banned = re.compile("capture" + "_output|\N{EM DASH}|" + re.escape("\\u" + "2014"))
    for path in SCRIPTS.parent.rglob("*"):
        if path.suffix in (".py", ".md"):
            assert not banned.search(path.read_text(encoding="utf-8")), path
