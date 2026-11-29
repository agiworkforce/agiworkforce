from __future__ import annotations

import struct
import sys
import zlib
from pathlib import Path

import pytest
from docx import Document
from docx.oxml.ns import qn

SCRIPTS = Path(__file__).resolve().parent.parent / "scripts"
sys.path.insert(0, str(SCRIPTS))

import docx_edit  # noqa: E402
import docx_helpers as dh  # noqa: E402
import example_agenda  # noqa: E402
import inspect_docx  # noqa: E402
import render_pages  # noqa: E402


def make_png(path: Path, width: int, height: int) -> str:
    def chunk(kind: bytes, data: bytes) -> bytes:
        body = kind + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body))

    rows = b"".join(b"\x00" + b"\x20\x60\xa0" * width for _ in range(height))
    data = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(rows))
        + chunk(b"IEND", b"")
    )
    path.write_bytes(data)
    return str(path)


def reopen(doc, tmp_path, name="out.docx"):
    return Document(dh.save(doc, str(tmp_path / name)))


def part_xml(path: str, member: str) -> str:
    import zipfile

    with zipfile.ZipFile(path) as archive:
        return archive.read(member).decode()


class TestPageAndDocument:
    @pytest.mark.parametrize(
        "locale,expected",
        [
            (None, "letter"),
            ("en-US", "letter"),
            ("en_CA", "letter"),
            ("es-MX", "letter"),
            ("en-GB", "a4"),
            ("de-DE", "a4"),
            ("hi-IN", "a4"),
            ("de", "a4"),
            ("en", "letter"),
        ],
    )
    def test_page_for_locale(self, locale, expected):
        assert dh.page_for_locale(locale) == expected

    def test_page_sizes_and_margins(self):
        letter = dh.new_document("en-US")
        assert round(letter.sections[0].page_width.inches, 2) == 8.5
        assert round(letter.sections[0].left_margin.inches, 2) == 1.0
        a4 = dh.new_document("en-GB")
        assert round(a4.sections[0].page_width.inches, 2) == 8.27
        assert round(dh.text_width_in(a4), 2) == 6.27

    def test_landscape_swaps_dimensions(self):
        doc = dh.new_document(landscape=True)
        assert doc.sections[0].page_width > doc.sections[0].page_height

    def test_rejects_unknown_font_and_page(self):
        with pytest.raises(ValueError):
            dh.new_document(font="Calibri")
        with pytest.raises(ValueError):
            dh.new_document(page="legal")

    def test_no_theme_fonts_or_colors_left_in_styles(self, tmp_path):
        path = dh.save(dh.new_document(title="T"), str(tmp_path / "a.docx"))
        styles = part_xml(path, "word/styles.xml")
        assert "asciiTheme" not in styles
        assert "hAnsiTheme" not in styles
        assert "eastAsiaTheme" not in styles
        doc = Document(path)
        for name in ("Normal", "Title", "Subtitle", "Heading 1", "Heading 2", "Heading 3", "Caption", "Header", "Footer", "TOC Heading"):
            assert "themeColor" not in doc.styles[name].element.xml, name

    def test_every_text_style_resolves_to_the_body_font(self):
        doc = dh.new_document(font="Times New Roman")
        defaults = doc.styles.element.find(qn("w:docDefaults")).find(qn("w:rPrDefault")).find(qn("w:rPr"))
        assert defaults.find(qn("w:rFonts")) is None or defaults.find(qn("w:rFonts")).get(qn("w:ascii")) in (None, "Times New Roman")
        assert doc.styles["Normal"].font.name == "Times New Roman"
        for name in ("Title", "Heading 1", "Heading 2", "Heading 3", "Table Text", "Caption"):
            assert doc.styles[name].font.name in (None, "Times New Roman")

    def test_heading_scale_and_keep_with_next(self):
        doc = dh.new_document(body_pt=11)
        sizes = {n: doc.styles[n].font.size.pt for n in ("Title", "Heading 1", "Heading 2", "Heading 3")}
        assert sizes == {"Title": 26, "Heading 1": 16, "Heading 2": 13, "Heading 3": 11}
        assert doc.styles["Heading 1"].paragraph_format.keep_with_next is True
        assert doc.styles["Normal"].paragraph_format.line_spacing == 1.15

    def test_properties_do_not_leak_the_library_name(self):
        doc = dh.new_document(title="Quarterly plan")
        assert doc.core_properties.author == ""
        assert doc.core_properties.title == "Quarterly plan"

    def test_compatibility_mode_is_modern(self):
        doc = dh.new_document()
        modes = [
            s.get(qn("w:val"))
            for s in doc.settings.element.iter(qn("w:compatSetting"))
            if s.get(qn("w:name")) == "compatibilityMode"
        ]
        assert modes == ["15"]

    def test_save_requires_docx_extension(self, tmp_path):
        with pytest.raises(ValueError):
            dh.save(dh.new_document(), str(tmp_path / "a.doc"))

    def test_language_tag(self):
        doc = dh.new_document("fr_FR")
        assert "fr-FR" in doc.styles.element.xml


class TestListsAndText:
    def test_bullets_use_style_numbering_not_glyphs(self):
        doc = dh.new_document()
        items = dh.bullets(doc, ["one", ("two", ["two a", "two b"]), "three"])
        assert [p.style.name for p in items] == [
            "List Bullet",
            "List Bullet",
            "List Bullet 2",
            "List Bullet 2",
            "List Bullet",
        ]
        assert not any(p.text.lstrip().startswith(("•", "-", "*")) for p in items)
        assert [p._p.pPr.numPr.ilvl.val for p in items] == [0, 0, 1, 1, 0]
        assert len({p._p.pPr.numPr.numId.val for p in items}) == 1
        numbering = doc.part.numbering_part.element
        num_id = doc.styles["List Bullet"].element.pPr.numPr.numId.val
        abstract = next(
            n.find(qn("w:abstractNumId")).get(qn("w:val"))
            for n in numbering.findall(qn("w:num"))
            if int(n.get(qn("w:numId"))) == num_id
        )
        definition = next(a for a in numbering.findall(qn("w:abstractNum")) if a.get(qn("w:abstractNumId")) == abstract)
        assert definition.find(qn("w:lvl")).find(qn("w:numFmt")).get(qn("w:val")) == "bullet"

    def test_second_numbered_list_restarts_at_one(self):
        doc = dh.new_document()
        first = dh.numbered(doc, ["a", "b"])
        dh.para(doc, "between")
        second = dh.numbered(doc, ["c", "d"])
        ids = lambda items: {p._p.pPr.numPr.numId.val for p in items}
        assert len(ids(first)) == 1 and len(ids(second)) == 1
        assert ids(first) != ids(second)
        numbering = doc.part.numbering_part.element
        restarted = next(n for n in numbering.findall(qn("w:num")) if int(n.get(qn("w:numId"))) in ids(second))
        override = restarted.find(qn("w:lvlOverride")).find(qn("w:startOverride"))
        assert override.get(qn("w:val")) == "1"

    def test_numbered_children_sit_one_level_down(self):
        doc = dh.new_document()
        items = dh.numbered(doc, [("step", ["detail"])])
        assert items[1]._p.pPr.numPr.ilvl.val == 1
        assert items[1].style.name == "List Number 2"

    def test_inline_markup(self):
        doc = dh.new_document()
        paragraph = dh.para(doc, "plain **bold** and *italic* with 2 * 3 * 4")
        flags = [(r.text, bool(r.bold), bool(r.italic)) for r in paragraph.runs]
        assert ("bold", True, False) in flags
        assert ("italic", False, True) in flags
        assert paragraph.text == "plain bold and italic with 2 * 3 * 4"

    def test_hyperlink_adds_external_relationship(self, tmp_path):
        doc = dh.new_document()
        paragraph = dh.para(doc, "See ")
        dh.hyperlink(paragraph, "the site", "https://example.com/a?b=1&c=2")
        path = dh.save(doc, str(tmp_path / "h.docx"))
        assert "https://example.com/a?b=1&amp;c=2" in part_xml(path, "word/_rels/document.xml.rels")

    def test_headings_validate_level_and_page_break(self):
        doc = dh.new_document()
        with pytest.raises(ValueError):
            dh.heading(doc, "x", 4)
        paragraph = dh.heading(doc, "Chapter", 1, new_page=True)
        assert paragraph.paragraph_format.page_break_before is True

    def test_split_line_right_aligns_the_second_part_at_the_text_width(self):
        doc = dh.new_document()
        paragraph = dh.split_line(doc, "**Engineer**, Acme", "2021\u20132024")
        assert paragraph.text == "Engineer, Acme\t2021\u20132024"
        stop = paragraph.paragraph_format.tab_stops[0]
        assert stop.position.inches == pytest.approx(6.5, abs=0.01)
        assert 'w:val="right"' in paragraph._p.xml

    def test_fill_line_has_underscore_leader(self):
        doc = dh.new_document()
        paragraph = dh.fill_line(doc, "Name")
        assert 'w:leader="underscore"' in paragraph._p.xml


class TestTables:
    def build(self, doc, **options):
        return dh.table(
            doc,
            ["Item", "Qty", "Price"],
            [["Pens", "2", "$1.00"], ["Ink", "1", "$5.00"], ["Paper", "5", "$9.00"]],
            widths_in=[3, 1, 2],
            align="lrr",
            **options,
        )

    def test_header_row_repeats_and_rows_do_not_split(self):
        doc = dh.new_document()
        grid = self.build(doc)
        rows = grid._tbl.findall(qn("w:tr"))
        assert rows[0].trPr.find(qn("w:tblHeader")) is not None
        assert all(r.trPr.find(qn("w:cantSplit")) is not None for r in rows)
        assert all(r.trPr.find(qn("w:tblHeader")) is None for r in rows[1:])

    def test_widths_sum_to_text_width_in_grid_and_cells(self):
        doc = dh.new_document("en-GB")
        grid = self.build(doc)
        expected = round(dh.text_width_in(doc) * 1440)
        columns = [int(c.get(qn("w:w"))) for c in grid._tbl.tblGrid.findall(qn("w:gridCol"))]
        assert abs(sum(columns) - expected) <= 2
        assert int(grid._tbl.tblPr.find(qn("w:tblW")).get(qn("w:w"))) == sum(columns)
        first_row = [int(tc.tcPr.find(qn("w:tcW")).get(qn("w:w"))) for tc in grid._tbl.tr_lst[0].tc_lst]
        assert first_row == columns
        assert grid._tbl.tblPr.find(qn("w:tblLayout")).get(qn("w:type")) == "fixed"

    def test_header_cells_shaded_and_alignment_applied(self):
        doc = dh.new_document()
        grid = self.build(doc)
        assert grid.cell(0, 0)._tc.tcPr.find(qn("w:shd")).get(qn("w:fill")) == "1F3864"
        assert grid.cell(1, 2).paragraphs[0].alignment == dh.ALIGNMENTS["right"]
        assert grid.cell(0, 0).paragraphs[0].style.name == "Table Header"

    def test_table_without_header_has_no_repeat_flag(self):
        doc = dh.new_document()
        grid = dh.table(doc, None, [["a", "b"], ["c", "d"]], borders="rows")
        assert grid._tbl.tr_lst[0].trPr.find(qn("w:tblHeader")) is None

    def test_ragged_rows_and_bad_widths_are_rejected(self):
        doc = dh.new_document()
        with pytest.raises(ValueError):
            dh.table(doc, ["a", "b"], [["only one"]])
        with pytest.raises(ValueError):
            dh.table(doc, ["a", "b"], [["x", "y"]], widths_in=[1])

    def test_small_table_is_kept_together_and_large_one_is_not(self):
        doc = dh.new_document()
        small = self.build(doc)
        flags = [p.paragraph_format.keep_with_next for p in (small.cell(1, 0).paragraphs[0], small.cell(3, 0).paragraphs[0])]
        assert flags == [True, None]
        dh.para(doc, "between")
        large = dh.table(doc, ["a"], [[str(i)] for i in range(20)])
        assert large.cell(5, 0).paragraphs[0].paragraph_format.keep_with_next is None

    def test_paragraph_after_table_gets_breathing_room(self):
        doc = dh.new_document()
        self.build(doc)
        paragraph = dh.para(doc, "after")
        assert paragraph.paragraph_format.space_before.pt == 8

    def test_row_height_is_a_minimum(self):
        doc = dh.new_document()
        grid = dh.table(doc, ["a"], [[""]], row_height_in=0.4)
        assert grid.rows[1].height.inches == pytest.approx(0.4, abs=0.01)


class TestImagesHeadersToc:
    def test_image_is_clamped_captioned_and_has_alt(self, tmp_path):
        doc = dh.new_document()
        picture = make_png(tmp_path / "wide.png", 4000, 1000)
        dh.image(doc, picture, alt="A wide chart", caption="Revenue by month")
        shape = doc.inline_shapes[0]
        assert shape.width.inches <= dh.text_width_in(doc) + 0.01
        assert shape._inline.docPr.get("descr") == "A wide chart"
        caption = doc.paragraphs[-1]
        assert caption.style.name == "Caption"
        assert "SEQ Figure" in caption._p.xml
        assert caption.text.startswith("Figure 1. Revenue")

    def test_tall_image_respects_height_limit(self, tmp_path):
        doc = dh.new_document()
        dh.image(doc, make_png(tmp_path / "tall.png", 200, 3000), alt="tall")
        assert doc.inline_shapes[0].height.inches <= 0.55 * dh.text_height_in(doc) + 0.01

    def test_second_figure_is_numbered_two(self, tmp_path):
        doc = dh.new_document()
        picture = make_png(tmp_path / "p.png", 300, 200)
        dh.image(doc, picture, alt="one", caption="First")
        dh.image(doc, picture, alt="two", caption="Second")
        assert doc.paragraphs[-1].text.startswith("Figure 2. Second")

    def test_image_without_alt_is_refused(self, tmp_path):
        doc = dh.new_document()
        with pytest.raises(ValueError):
            dh.image(doc, make_png(tmp_path / "p.png", 10, 10), alt=" ")

    def test_footer_page_fields(self, tmp_path):
        doc = dh.new_document()
        dh.header_footer(doc, header=("Acme", "Confidential"), footer="Report", page_numbers="page_of")
        path = dh.save(doc, str(tmp_path / "f.docx"))
        footer = part_xml(path, "word/footer1.xml")
        assert "PAGE" in footer and "NUMPAGES" in footer
        assert "Report" in footer and "Page " in footer
        assert "Confidential" in part_xml(path, "word/header1.xml")

    def test_page_numbers_alone_are_centered_and_first_page_can_be_skipped(self, tmp_path):
        doc = dh.new_document()
        dh.header_footer(doc, page_numbers="number", skip_first_page=True)
        path = dh.save(doc, str(tmp_path / "f.docx"))
        assert "titlePg" in part_xml(path, "word/document.xml")
        assert 'w:jc w:val="center"' in part_xml(path, "word/footer1.xml")

    def test_toc_field_and_filled_page_numbers(self, tmp_path, monkeypatch):
        doc = dh.new_document(title="Report")
        dh.toc(doc)
        dh.heading(doc, "Intro", 1)
        dh.heading(doc, "Details", 2)
        dh.heading(doc, "Intro", 1)
        pages = [
            "Contents\nIntro ........ \nDetails ........\nIntro ........\n",
            "Intro\nbody text\n",
            "Details\nmore\n",
            "A line that mentions Intro in prose\nIntro\n",
        ]
        monkeypatch.setattr(render_pages, "pdf_page_texts", lambda pdf: pages)
        path = dh.save(doc, str(tmp_path / "t.docx"), to_pdf=lambda docx_path: "fake.pdf")
        reopened = Document(path)
        xml = part_xml(path, "word/document.xml")
        assert xml.count('TOC \\o "1-3" \\h \\z \\u') == 1
        entries = [p for p in reopened.paragraphs if p.style.name.startswith("toc ")]
        assert [e.text for e in entries] == ["Intro\t2", "Details\t3", "Intro\t4"]
        assert [e.style.name for e in entries] == ["toc 1", "toc 2", "toc 1"]
        assert xml.count('w:fldCharType="begin"') == xml.count('w:fldCharType="end"') == 4
        assert xml.count('w:fldCharType="separate"') == 4

    def test_toc_entries_are_clickable_links_to_bookmarked_headings(self, tmp_path):
        doc = dh.new_document(title="Report")
        dh.toc(doc)
        dh.heading(doc, "Intro", 1)
        dh.heading(doc, "Details", 2)
        dh.heading(doc, "Intro", 1)
        path = dh.save(doc, str(tmp_path / "t.docx"), to_pdf=lambda p: (_ for _ in ()).throw(render_pages.RenderError("none")))
        reopened = Document(path)
        body = reopened.element.body
        links = [link.get(qn("w:anchor")) for link in body.iter(qn("w:hyperlink"))]
        assert len(links) == 3 and len(set(links)) == 3
        marks = {}
        for mark in body.iter(qn("w:bookmarkStart")):
            marks[mark.get(qn("w:name"))] = mark
        assert set(links) == set(marks)
        assert len({mark.get(qn("w:id")) for mark in marks.values()}) == 3
        assert all(name.startswith("_Toc") for name in links)
        for name, heading in zip(links, [p for p in reopened.paragraphs if p.style.name.startswith("Heading")]):
            assert marks[name].getparent() is heading._p
            end_ids = [end.get(qn("w:id")) for end in heading._p.iter(qn("w:bookmarkEnd"))]
            assert end_ids == [marks[name].get(qn("w:id"))]
        instructions = [t.text.split()[:2] for t in body.iter(qn("w:instrText"))]
        assert instructions == [["TOC", "\\o"], ["PAGEREF", links[0]], ["PAGEREF", links[1]], ["PAGEREF", links[2]]]
        assert "agi_toc" not in part_xml(path, "word/document.xml")

    def test_toc_without_headings_is_an_error(self, tmp_path):
        doc = dh.new_document()
        dh.toc(doc)
        with pytest.raises(ValueError):
            dh.save(doc, str(tmp_path / "t.docx"), to_pdf=lambda p: "x")

    def test_toc_survives_a_failed_render(self, tmp_path, capsys):
        doc = dh.new_document()
        dh.toc(doc)
        dh.heading(doc, "Only", 1)

        def broken(_):
            raise render_pages.RenderError("no soffice")

        path = dh.save(doc, str(tmp_path / "t.docx"), to_pdf=broken)
        assert "toc page numbers not filled" in capsys.readouterr().err
        assert Document(path).paragraphs[1].style.name == "toc 1"


class TestInspect:
    def clean_doc(self):
        doc = dh.new_document(title="Clean")
        dh.heading(doc, "Intro")
        dh.para(doc, "A sentence of body text.")
        dh.bullets(doc, ["one", "two"])
        return doc

    def test_clean_document_has_no_problems(self):
        assert inspect_docx.structure_problems(self.clean_doc()) == []

    def test_agenda_fixture_is_clean_and_adds_up_to_thirty_minutes(self, tmp_path):
        summary = example_agenda.build(str(tmp_path / "agenda.docx"), check=False)
        doc = Document(summary["file"])
        assert inspect_docx.structure_problems(doc) == []
        spans = [row.cells[0].text for row in doc.tables[1].rows[1:]]
        minutes = 0
        for span in spans:
            start, end = (s.split(":") for s in span.split("–"))
            minutes += (int(end[0]) * 60 + int(end[1])) - (int(start[0]) * 60 + int(start[1]))
        assert minutes == 30
        assert doc.tables[1]._tbl.tr_lst[0].trPr.find(qn("w:tblHeader")) is not None
        assert doc.core_properties.title == "Weekly Team Sync Agenda"

    def test_flags_typed_bullets_placeholders_blank_runs_and_fonts(self):
        doc = Document()
        doc.core_properties.title = "Bad"
        doc.add_paragraph("• typed bullet")
        doc.add_paragraph("3) typed number")
        doc.add_paragraph("4) another typed number")
        doc.add_paragraph("Dear [Your Name], lorem ipsum")
        doc.add_paragraph("")
        doc.add_paragraph("")
        doc.add_paragraph("column      gap")
        run = doc.add_paragraph("styled").runs[0]
        run.font.name = "Comic Sans MS"
        bold = doc.add_paragraph().add_run("Fake heading")
        bold.bold = True
        found = " | ".join(inspect_docx.structure_problems(doc))
        for expected in (
            "typed bullet or number",
            "placeholder text",
            "two empty paragraphs",
            "spaces used for layout",
            "fonts not installed",
        ):
            assert expected in found
        notes = " | ".join(m for level, m in inspect_docx.structure_findings(doc) if level == "NOTE")
        assert "bold line" in notes
        assert "bold line" not in found

    def test_flags_unrepeated_header_row_and_image_without_alt(self, tmp_path):
        doc = dh.new_document(title="Bad")
        grid = dh.table(doc, ["Head", "Head"], [["a", "b"], ["c", "d"]])
        header_flag = grid._tbl.tr_lst[0].trPr.find(qn("w:tblHeader"))
        grid._tbl.tr_lst[0].trPr.remove(header_flag)
        doc.add_picture(make_png(tmp_path / "p.png", 20, 20))
        found = " | ".join(inspect_docx.structure_problems(doc))
        assert "does not repeat" in found
        assert "no alt text" in found

    def test_headerless_tables_dates_and_short_last_pages_are_not_failures(self):
        doc = dh.new_document(title="Letter")
        dh.para(doc, "26. November 2026")
        dh.para(doc, "Dear Ana,")
        dh.table(doc, None, [["**To**", "Ana"], ["**From**", "Ben"], ["**Date**", "Today"]], borders="none")
        dh.para(doc, "**Ben Carter**")
        assert inspect_docx.structure_problems(doc) == []
        pages = ["a\nb\nc\n", "last\n"]
        assert inspect_docx.page_problems(doc, pages, None) == []
        notes = [m for level, m in inspect_docx.page_findings(doc, pages, None) if level == "NOTE"]
        assert any("last page holds only 1 line" in m for m in notes)

    def test_roman_numeral_xx_is_not_a_placeholder(self):
        doc = dh.new_document(title="T")
        dh.para(doc, "Chapter XX begins here.")
        assert inspect_docx.structure_problems(doc) == []

    def test_two_tables_in_a_row_are_refused(self):
        doc = dh.new_document()
        dh.table(doc, ["a"], [["1"]])
        with pytest.raises(ValueError, match="two tables in a row"):
            dh.table(doc, ["b"], [["2"]])
        dh.heading(doc, "Between")
        dh.table(doc, ["b"], [["2"]])

    def test_flags_skipped_heading_level(self):
        doc = dh.new_document(title="T")
        dh.heading(doc, "A", 1)
        dh.heading(doc, "B", 3)
        assert any("jumps from level 1 to 3" in p for p in inspect_docx.structure_problems(doc))

    def test_page_checks(self):
        doc = dh.new_document(title="T")
        dh.header_footer(doc, footer="Footer text", page_numbers="page_of")
        dh.heading(doc, "Chapter two")
        pages = [
            "Body line one\nBody line two\nChapter two\nFooter text Page 1 of 4\n",
            "\nFooter text Page 2 of 4\n",
            "Body line\nBody line\nBody line\nFooter text Page 3 of 4\n",
            "Only one line\nFooter text Page 4 of 4\n",
        ]
        found = " | ".join(inspect_docx.page_problems(doc, pages, 1))
        assert "4 pages, limit is 1" in found
        assert "page 2 is blank" in found
        assert "'Chapter two' is the last line of page 1" in found

    def test_one_full_page_passes(self):
        doc = dh.new_document(title="T")
        pages = ["Line one\nLine two\nLine three\n"]
        assert inspect_docx.page_problems(doc, pages, 1) == []


class TestLayoutPatterns:
    def test_letter(self):
        doc = dh.new_document("en-US", title="Letter")
        dh.para(doc, "Ana Ruiz\n12 Oak Street\nSpringfield")
        dh.para(doc, "26 November 2026", before=12)
        dh.para(doc, "Dear Mr Lee,")
        dh.para(doc, "Thank you for the interview. I enjoyed meeting the team.")
        dh.para(doc, "Sincerely,", before=12)
        dh.para(doc, "Ana Ruiz")
        assert inspect_docx.structure_findings(doc) == []

    def test_memo(self):
        doc = dh.new_document("en-GB", title="Memo")
        dh.title_block(doc, "Memo")
        dh.table(
            doc,
            None,
            [["To", "All staff"], ["From", "Facilities"], ["Date", "26 November 2026"], ["Subject", "Parking"]],
            widths_in=[1, 5],
            borders="none",
            bold_first_col=True,
        )
        dh.rule(doc)
        dh.heading(doc, "What changes", 2)
        dh.bullets(doc, ["Level 2 closes on Friday", "Use level 3 instead"])
        assert inspect_docx.structure_findings(doc) == []

    def test_resume(self):
        doc = dh.new_document("en-US", title="Resume", margins_in=0.8)
        dh.para(doc, "Ana Ruiz", style="Title")
        dh.para(doc, "ana@example.com  |  Springfield")
        dh.heading(doc, "Experience", 2)
        dh.split_line(doc, "**Engineer**, Acme", "2021\u20132024")
        dh.bullets(doc, ["Cut build time by 40%", "Led a team of four"])
        dh.heading(doc, "Education", 2)
        dh.split_line(doc, "**BSc Computing**, State University", "2017\u20132021")
        assert inspect_docx.structure_problems(doc) == []

    def test_report_with_contents_header_footer_and_figure(self, tmp_path):
        doc = dh.new_document("en-GB", title="Report")
        dh.title_block(doc, "Report", "Q3")
        dh.toc(doc)
        dh.heading(doc, "Summary", 1, new_page=True)
        dh.para(doc, "Sales rose.")
        dh.heading(doc, "Detail", 2)
        dh.table(doc, ["Month", "Sales"], [["Jul", "1"], ["Aug", "2"], ["Sep", "3"]], align="lr", zebra=True)
        dh.image(doc, make_png(tmp_path / "c.png", 1200, 600), alt="Sales by month", caption="Sales by month")
        dh.header_footer(doc, header="Report", page_numbers="page_of")
        path = dh.save(doc, str(tmp_path / "r.docx"), to_pdf=lambda p: (_ for _ in ()).throw(render_pages.RenderError("none")))
        assert inspect_docx.structure_findings(Document(path)) == []


class TestEdit:
    def paragraph_with_runs(self):
        doc = Document()
        paragraph = doc.add_paragraph()
        paragraph.add_run("The ").bold = True
        paragraph.add_run("quick brown ")
        paragraph.add_run("fox")
        return doc, paragraph

    def test_replace_across_runs_keeps_the_formatting_of_the_first_run(self):
        doc, paragraph = self.paragraph_with_runs()
        assert docx_edit.replace_text(doc, "The quick", "A slow") == 1
        assert paragraph.text == "A slow brown fox"
        assert paragraph.runs[0].bold is True

    def test_replace_reaches_tables_and_headers(self, tmp_path):
        doc = dh.new_document()
        grid = dh.table(doc, ["a"], [["old value"]])
        dh.header_footer(doc, header="old header")
        assert docx_edit.replace_text(doc, "old", "new") == 2
        assert grid.cell(1, 0).text == "new value"
        assert doc.sections[0].header.paragraphs[0].text == "new header"

    def test_tracked_replace_writes_deletion_and_insertion(self):
        doc, paragraph = self.paragraph_with_runs()
        assert docx_edit.tracked_replace(doc, "brown", "red", "Reviewer", "2026-01-01T00:00:00Z") == 1
        deletions = paragraph._p.findall(qn("w:del"))
        insertions = paragraph._p.findall(qn("w:ins"))
        assert len(deletions) == 1 and len(insertions) == 1
        assert deletions[0].get(qn("w:author")) == "Reviewer"
        assert deletions[0].find(".//" + qn("w:delText")).text == "brown"
        assert deletions[0].find(".//" + qn("w:t")) is None
        assert deletions[0].get(qn("w:id")) != insertions[0].get(qn("w:id"))

    def test_rejecting_and_accepting_tracked_changes_give_old_and_new_text(self):
        doc, paragraph = self.paragraph_with_runs()
        docx_edit.tracked_replace(doc, "quick brown", "lazy", "R")
        element = paragraph._p

        def text(accepted: bool) -> str:
            out = []
            for node in element.iter():
                inserted = any(a.tag == qn("w:ins") for a in node.iterancestors())
                if node.tag == qn("w:delText") and not accepted:
                    out.append(node.text)
                elif node.tag == qn("w:t") and (accepted or not inserted):
                    out.append(node.text)
            return "".join(out)

        assert text(accepted=False) == "The quick brown fox"
        assert text(accepted=True) == "The lazy fox"

    def test_tracked_insert_after_anchor(self):
        doc, paragraph = self.paragraph_with_runs()
        assert docx_edit.tracked_insert_after(doc, "fox", " jumps", "R") == 1
        insertion = paragraph._p.find(qn("w:ins"))
        assert insertion.find(".//" + qn("w:t")).text == " jumps"
        assert paragraph._p.index(insertion) == len(paragraph._p) - 1

    def test_tracked_delete_has_no_insertion(self):
        doc, paragraph = self.paragraph_with_runs()
        assert docx_edit.tracked_delete(doc, "quick ", "R") == 1
        assert paragraph._p.find(qn("w:ins")) is None
        assert paragraph._p.find(qn("w:del")) is not None

    def test_edit_that_would_cut_a_tab_run_is_refused(self):
        doc = Document()
        paragraph = doc.add_paragraph()
        paragraph.add_run("left\tright")
        with pytest.raises(docx_edit.EditError):
            docx_edit.replace_text(doc, "t\tr", "x")

    def test_insert_paragraph_after_copies_the_neighbour_style(self):
        doc = Document()
        first = doc.add_paragraph("one", style="List Bullet")
        doc.add_paragraph("three", style="List Bullet")
        created = docx_edit.insert_paragraph_after(first, "two")
        assert [p.text for p in doc.paragraphs] == ["one", "two", "three"]
        assert created.style.name == "List Bullet"

    def test_delete_paragraph_removes_only_that_paragraph(self):
        doc = Document()
        doc.add_paragraph("keep")
        gone = doc.add_paragraph("drop")
        docx_edit.delete_paragraph(gone)
        assert [p.text for p in doc.paragraphs] == ["keep"]

    def test_no_match_changes_nothing(self):
        doc, paragraph = self.paragraph_with_runs()
        before = paragraph._p.xml
        assert docx_edit.replace_text(doc, "absent", "x") == 0
        assert paragraph._p.xml == before


class TestRenderPages:
    def test_missing_input_and_missing_tool_fail_with_a_clear_message(self, tmp_path):
        with pytest.raises(render_pages.RenderError, match="input not found"):
            render_pages.render_pdf(str(tmp_path / "none.docx"), str(tmp_path))
        source = tmp_path / "a.docx"
        source.write_bytes(b"x")
        with pytest.raises(render_pages.RenderError, match="not installed"):
            render_pages.render_pdf(str(source), str(tmp_path), soffice="definitely-not-a-binary")

    def test_text_diff_lists_only_changed_lines(self, monkeypatch):
        texts = {"a.pdf": ["Same\nOld line\n"], "b.pdf": ["Same\nNew line\n"]}
        monkeypatch.setattr(render_pages, "pdf_page_texts", lambda pdf: texts[pdf])
        assert render_pages.text_diff("a.pdf", "b.pdf") == ["-p1 Old line", "+p1 New line"]

    def test_cli_returns_nonzero_on_failure(self, tmp_path, capsys):
        code = render_pages.main([str(tmp_path / "none.docx"), str(tmp_path)])
        assert code == 2
        assert "RENDER FAILED" in capsys.readouterr().err

    def test_pdf_page_count_fallback_counts_page_objects(self, tmp_path):
        pdf = tmp_path / "a.pdf"
        pdf.write_bytes(b"%PDF-1.4 /Type /Pages /Type /Page /Type/Page")
        assert inspect_docx.count_pdf_pages_without_text_tool(str(pdf)) == 2
