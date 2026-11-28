import zipfile

import pytest
from docx import Document
from docx.shared import Inches
from PIL import Image

import pdfbuild


def make(fonts, **kwargs):
    return pdfbuild.Doc("Quarterly report", installed_fonts=fonts, **kwargs)


def reopen(doc, tmp_path):
    path = doc.save(tmp_path / "out.docx")
    return Document(path), path


def xml_of(path, part="word/document.xml"):
    with zipfile.ZipFile(path) as archive:
        return archive.read(part).decode()


def test_metadata_has_no_template_residue(fonts, tmp_path):
    reopened, path = reopen(make(fonts, author=""), tmp_path)
    core = reopened.core_properties
    assert core.title == "Quarterly report"
    assert core.author == ""
    assert core.comments == ""
    assert core.last_modified_by == ""
    assert "python-docx" not in xml_of(path, "docProps/core.xml")
    assert "python-docx" not in xml_of(path, "docProps/app.xml")


def test_title_is_required(fonts):
    with pytest.raises(ValueError):
        pdfbuild.Doc("  ", installed_fonts=fonts)


def test_language_and_page_setup(fonts, tmp_path):
    doc = make(fonts, locale="en-GB")
    reopened, path = reopen(doc, tmp_path)
    assert 'w:lang w:val="en-GB"' in xml_of(path, "word/styles.xml")
    section = reopened.sections[0]
    assert abs(section.page_width.inches - 8.27) < 0.01
    assert abs(section.page_height.inches - 11.69) < 0.01
    letter, _ = reopen(make(fonts, locale="en-US"), tmp_path)
    assert abs(letter.sections[0].page_width.inches - 8.5) < 0.01


def test_landscape_follows_size(fonts, tmp_path):
    reopened, _ = reopen(make(fonts, size=(11, 8.5)), tmp_path)
    section = reopened.sections[0]
    assert section.orientation.name == "LANDSCAPE"
    assert section.page_width > section.page_height


def test_unknown_locale_defaults_to_letter(fonts):
    assert make(fonts).page_in == (8.5, 11.0)


def test_type_scale_is_monotonic():
    scale = pdfbuild.type_scale(10.5)
    order = [scale[k] for k in ("caption", "body", "h3", "h2", "h1", "display")]
    assert order == sorted(order)
    assert scale["body"] == 10.5


def test_body_below_minimum_is_refused(fonts):
    with pytest.raises(ValueError):
        make(fonts, scale=0.8)


def test_headings_use_real_heading_styles(fonts, tmp_path):
    doc = make(fonts)
    doc.heading("Summary", 1)
    doc.heading("Details", 2)
    doc.bullets(["one", "two"])
    reopened, _ = reopen(doc, tmp_path)
    assert [p.style.name for p in reopened.paragraphs] == ["Heading 1", "Heading 2", "List Bullet", "List Bullet"]


def test_table_widths_header_and_alignment(fonts, tmp_path):
    doc = make(fonts)
    doc.table(
        [["Design", "3", "$120.00", "$360.00"], ["Build", "10", "$80.00", "$800.00"]],
        header=["Item", "Hours", "Rate", "Amount"],
        widths=[4, 1, 1.5, 1.5],
    )
    reopened, path = reopen(doc, tmp_path)
    table = reopened.tables[0]
    total = sum(cell.width for cell in table.rows[1].cells)
    assert abs(Inches(6.5) - total) < 2000
    assert [c.width for c in table.rows[0].cells] == [c.width for c in table.rows[1].cells]
    assert table.rows[0].cells[0].width > table.rows[0].cells[1].width
    alignments = [c.paragraphs[0].alignment for c in table.rows[1].cells]
    assert [a is not None and a.name for a in alignments] == ["LEFT", "RIGHT", "RIGHT", "RIGHT"]
    xml = xml_of(path)
    assert "<w:tblHeader/>" in xml
    assert 'w:type="fixed"' in xml


def test_table_rejects_ragged_rows(fonts):
    with pytest.raises(ValueError):
        make(fonts).table([["a", "b"], ["c"]])


def test_tcpr_children_follow_schema_order(fonts, tmp_path):
    doc = make(fonts)
    doc.table([["a", "1"], ["b", "2"]], header=["x", "y"], zebra=True)
    _, path = reopen(doc, tmp_path)
    xml = xml_of(path)
    for chunk in xml.split("<w:tcPr>")[1:]:
        inner = chunk.split("</w:tcPr>")[0]
        positions = [inner.find(tag) for tag in ("<w:tcW", "<w:tcBorders", "<w:shd")]
        present = [p for p in positions if p >= 0]
        assert present == sorted(present)


def test_placeholders_are_tracked_and_marked(fonts, tmp_path):
    doc = make(fonts)
    text = doc.placeholder("Your address")
    doc.para(f"From {text}")
    reopened, _ = reopen(doc, tmp_path)
    runs = reopened.paragraphs[0].runs
    marked = [r for r in runs if r.text == "[Your address]"]
    assert marked and marked[0].italic
    assert doc.placeholders == ["[Your address]"]


def test_bold_markup(fonts, tmp_path):
    doc = make(fonts)
    doc.para("a **strong** word")
    reopened, _ = reopen(doc, tmp_path)
    assert [(r.text, bool(r.bold)) for r in reopened.paragraphs[0].runs] == [
        ("a ", False),
        ("strong", True),
        (" word", False),
    ]


def test_script_segments_and_fonts(fonts):
    parts = pdfbuild.segments("Total कुल 360")
    assert [s for s, _ in parts] == ["latin", "devanagari"]
    assert "".join(t for _, t in parts) == "Total कुल 360"
    assert pdfbuild.pick_font("devanagari", fonts) == ("Noto Sans Devanagari", None)
    family, warning = pdfbuild.pick_font("cjk", fonts)
    assert family in fonts and "cjk" in warning


def test_missing_script_font_is_reported(fonts, tmp_path):
    doc = make(fonts)
    doc.para("你好")
    assert any("cjk" in w for w in doc.warnings)


def test_arabic_run_is_right_to_left(fonts, tmp_path):
    doc = make(fonts)
    doc.para("مرحبا")
    _, path = reopen(doc, tmp_path)
    xml = xml_of(path)
    assert "<w:rtl/>" in xml and "<w:bidi/>" in xml


def test_image_is_downscaled_to_print_resolution(fonts, tmp_path):
    big = tmp_path / "big.png"
    Image.new("RGB", (4000, 2000), "white").save(big)
    doc = make(fonts, workdir=tmp_path / "work")
    report = doc.image(big, 2.0, alt="Chart of sales")
    assert report["dpi"] == 300
    small = tmp_path / "small.png"
    Image.new("RGB", (200, 100), "white").save(small)
    doc.image(small, 4.0)
    assert any("50 dpi" in w for w in doc.warnings)
    _, path = reopen(doc, tmp_path)
    assert 'descr="Chart of sales"' in xml_of(path)
    with zipfile.ZipFile(path) as archive:
        media = [n for n in archive.namelist() if n.startswith("word/media/")]
        assert len(media) == 2
        first = Image.open(archive.open(sorted(media)[0]))
        assert max(first.size) <= 600 or first.size == (200, 100)


def test_footer_with_page_numbers(fonts, tmp_path):
    doc = make(fonts)
    doc.footer("Confidential", page_numbers=True)
    _, path = reopen(doc, tmp_path)
    footers = [n for n in zipfile.ZipFile(path).namelist() if "footer" in n]
    assert footers
    xml = xml_of(path, footers[0])
    assert "PAGE" in xml and "NUMPAGES" in xml and "Confidential" in xml


def test_fit_to_pages_shrinks_then_gives_up(fonts, tmp_path, monkeypatch):
    calls = []

    def fake_to_pdf(self, out_pdf, keep_docx=None, tagged=True):
        calls.append(self.scale)
        return {"pdf": str(out_pdf)}

    monkeypatch.setattr(pdfbuild.Doc, "to_pdf", fake_to_pdf)
    page_counts = iter([3, 2, 1])
    monkeypatch.setattr(pdfbuild.pdftools, "info", lambda pdf: {"pages": next(page_counts)})
    result = pdfbuild.fit_to_pages(lambda s: make(fonts, scale=s), tmp_path / "a.pdf", 1)
    assert result["scale"] == 0.9 and calls == [1.0, 0.95, 0.9]

    monkeypatch.setattr(pdfbuild.pdftools, "info", lambda pdf: {"pages": 4})
    with pytest.raises(OverflowError, match="shorten the content"):
        pdfbuild.fit_to_pages(lambda s: make(fonts, scale=s), tmp_path / "b.pdf", 1)
