import json
import sys

import pytest
from PIL import Image

import pdftools

PDFINFO = """Title:           Invoice for Acme Bakery
Author:
Producer:        LibreOffice 7.4
Tagged:          yes
Form:            none
Pages:           2
Encrypted:       no
Page size:       612 x 792 pts (letter)
"""

PDFFONTS = """name                                 type              encoding         emb sub uni object ID
------------------------------------ ----------------- ---------------- --- --- --- ---------
ABCDEF+LiberationSans                TrueType          WinAnsi          yes yes yes      5  0
GHIJKL+NotoSans                      CID TrueType      Identity-H       yes yes yes      9  0
Helvetica                            Type 1            WinAnsi          no  no  no      12  0
"""


def install_poppler(fake_bin, text="Invoice\fSecond page\f", bbox_extra=""):
    fake_bin("pdfinfo", f"cat <<'EOF'\n{PDFINFO}EOF\n")
    fake_bin("pdffonts", f"cat <<'EOF'\n{PDFFONTS}EOF\n")
    fake_bin(
        "pdftotext",
        'case "$*" in\n*-bbox*) printf \'<doc>\\n<page width="612.000000" height="792.000000">\\n'
        '<word xMin="72.0" yMin="72.0" xMax="120.0" yMax="84.0">Invoice</word>\\n'
        f"{bbox_extra}</page>\\n</doc>\\n';;\n"
        f"*) printf '{text}';;\nesac\n",
    )
    fake_bin("pdfimages", "printf 'page num type\\n---\\n'\n")


def test_info_parses_fields(fake_bin):
    install_poppler(fake_bin)
    details = pdftools.info("x.pdf")
    assert details["pages"] == 2
    assert details["title"] == "Invoice for Acme Bakery"
    assert details["tagged"] is True
    assert details["author"] == ""


def test_fonts_parse_multiword_types_and_embedding(fake_bin):
    install_poppler(fake_bin)
    rows = pdftools.fonts("x.pdf")
    assert [r["name"] for r in rows] == ["ABCDEF+LiberationSans", "GHIJKL+NotoSans", "Helvetica"]
    assert rows[1]["type"] == "CID TrueType"
    assert [r["embedded"] for r in rows] == [True, True, False]


def test_text_layer_verdicts(fake_bin):
    install_poppler(fake_bin, text="This page has enough text in it\\f")
    assert pdftools.text_layer("x.pdf")["verdict"] == "text"
    install_poppler(fake_bin, text="\\f")
    fake_bin("pdfimages", "printf 'page num type\\n---\\n   1 0 image\\n'\n")
    assert pdftools.text_layer("x.pdf")["verdict"] == "scan_without_text_layer"
    install_poppler(fake_bin, text="\\f")
    assert pdftools.text_layer("x.pdf")["verdict"] == "no_text"


def test_missing_tool_is_named(no_tools):
    with pytest.raises(pdftools.ToolMissing, match="pdfinfo"):
        pdftools.info("x.pdf")


def test_words_outside_page_found(fake_bin):
    install_poppler(
        fake_bin,
        bbox_extra='<word xMin="600.0" yMin="100.0" xMax="640.0" yMax="112.0">overflow</word>\\n',
    )
    assert pdftools.words_outside_page("x.pdf") == [{"page": 1, "word": "overflow"}]


def test_check_reports_every_problem(fake_bin, tmp_path):
    install_poppler(fake_bin, text="Plenty of text on page one\\f\\f")
    source = tmp_path / "x.pdf"
    source.write_bytes(b"%PDF-1.7 /Lang (en-US) /Type /Catalog")
    report = pdftools.check(source, expect_pages=1, expect=["Plenty of text", "$360.00"])
    assert report["ok"] is False
    assert report["language"] == "en-US"
    assert "2 pages, wanted at most 1" in report["problems"]
    assert any(f.startswith("fonts not embedded: Helvetica") for f in report["problems"])
    assert "expected text not found: $360.00" in report["problems"]
    assert report["notes"] == []


def test_untagged_pdf_is_a_note_not_a_problem(fake_bin, tmp_path):
    install_poppler(fake_bin, text="Plenty of text on page one\\f")
    fake_bin("pdfinfo", f"cat <<'EOF'\n{PDFINFO.replace('Tagged:          yes', 'Tagged:          no').replace('Pages:           2', 'Pages:           1')}EOF\n")
    fake_bin("pdffonts", "printf 'name\\n---\\n'\n")
    source = tmp_path / "x.pdf"
    source.write_bytes(b"%PDF-1.7")
    report = pdftools.check(source, expect_pages=1)
    assert report["ok"] is True
    assert len(report["notes"]) == 1 and "tagged" in report["notes"][0]


def test_missing_text_ignores_spacing(fake_bin, tmp_path):
    install_poppler(fake_bin, text="Total due  1.234,50\u00a0\u20ac\\f")
    assert pdftools.missing_text("x.pdf", ["1.234,50 \u20ac", "$5.00"]) == ["$5.00"]


def test_ink_report_detects_clipping_and_blank(tmp_path):
    blank = tmp_path / "blank.png"
    Image.new("RGB", (850, 1100), "white").save(blank)
    assert pdftools.ink_report(blank, 100) == {"blank": True}
    clipped = tmp_path / "clipped.png"
    image = Image.new("RGB", (850, 1100), "white")
    for x in range(0, 300):
        for y in range(500, 520):
            image.putpixel((x, y), (0, 0, 0))
    image.save(clipped)
    report = pdftools.ink_report(clipped, 100)
    assert report["touches_edge"] == ["left"]
    ok = tmp_path / "ok.png"
    image = Image.new("RGB", (850, 1100), "white")
    for x in range(100, 700):
        for y in range(100, 200):
            image.putpixel((x, y), (0, 0, 0))
    image.save(ok)
    assert pdftools.ink_report(ok, 100)["touches_edge"] == []


def test_parse_ranges():
    assert pdftools.parse_ranges("1-3, 5", 6) == [(1, 3), (5, 5)]
    with pytest.raises(ValueError):
        pdftools.parse_ranges("4-9", 6)
    with pytest.raises(ValueError):
        pdftools.parse_ranges("3-2", 6)


def test_merge_calls_pdfunite_in_order(fake_bin, tmp_path):
    install_poppler(fake_bin)
    fake_bin(
        "pdfunite",
        f'echo "$@" >> {fake_bin.log}\nfor last; do :; done\necho %PDF > "$last"\n',
    )
    out = tmp_path / "merged.pdf"
    result = pdftools.merge(["a.pdf", "b.pdf"], out)
    assert fake_bin.log.read_text().split() == ["a.pdf", "b.pdf", str(out)]
    assert result["pages"] == 2
    with pytest.raises(ValueError):
        pdftools.merge(["a.pdf"], out)


def test_split_ranges_make_one_file_each(fake_bin, tmp_path):
    install_poppler(fake_bin)
    fake_bin(
        "pdfseparate",
        'f=; l=; while [ $# -gt 1 ]; do case "$1" in -f) f=$2; shift 2;; -l) l=$2; shift 2;; *) shift;; esac; done\n'
        'pattern=$1\nn=$f\nwhile [ $n -le $l ]; do echo %PDF > "$(echo "$pattern" | sed "s/%d/$n/")"; n=$((n+1)); done\n'
        "true\n",
    )
    fake_bin("pdfunite", 'for last; do :; done\necho %PDF > "$last"\n')
    source = tmp_path / "book.pdf"
    source.write_text("%PDF")
    result = pdftools.split(source, tmp_path / "out", ranges="1,2-2")
    assert [p.rsplit("/", 1)[1] for p in result["files"]] == ["book-1.pdf", "book-2.pdf"]
    assert all((tmp_path / "out" / n).exists() for n in ("book-1.pdf", "book-2.pdf"))


CONVERTER = """out=; for a in "$@"; do if [ "$prev" = --outdir ]; then out=$a; fi; if [ "$prev" = --convert-to ]; then echo "$a" >> LOG; fi; prev=$a; src=$a; done
case "$*" in *UseTaggedPDF*) %s;; esac
stem=$(basename "$src"); stem=${stem%%.*}
echo %%PDF > "$out/$stem.pdf"
"""


def converter(fake_bin, on_tagged="true"):
    script = (CONVERTER % on_tagged).replace("LOG", str(fake_bin.log))
    fake_bin("soffice", script)


def test_convert_requests_tagged_pdf(fake_bin, tmp_path):
    converter(fake_bin)
    source = tmp_path / "in.docx"
    source.write_text("x")
    result = pdftools.convert_to_pdf(source, tmp_path / "out" / "doc.pdf")
    assert (tmp_path / "out" / "doc.pdf").exists()
    assert result["fell_back_to_untagged"] is False
    logged = fake_bin.log.read_text()
    assert "writer_pdf_Export" in logged and "UseTaggedPDF" in logged


def test_convert_falls_back_when_tagging_fails(fake_bin, tmp_path):
    converter(fake_bin, on_tagged="exit 1")
    source = tmp_path / "in.docx"
    source.write_text("x")
    result = pdftools.convert_to_pdf(source, tmp_path / "doc.pdf")
    assert result["fell_back_to_untagged"] is True
    assert (tmp_path / "doc.pdf").exists()


def test_convert_picks_filter_by_extension(fake_bin, tmp_path):
    converter(fake_bin)
    for name in ("book.xlsx", "deck.pptx"):
        source = tmp_path / name
        source.write_text("x")
        pdftools.convert_to_pdf(source, tmp_path / (name + ".pdf"))
    logged = fake_bin.log.read_text()
    assert "calc_pdf_Export" in logged and "impress_pdf_Export" in logged


def test_plain_retry_uses_the_default_filter(fake_bin, tmp_path):
    converter(fake_bin, on_tagged="exit 1")
    source = tmp_path / "in.docx"
    source.write_text("x")
    pdftools.convert_to_pdf(source, tmp_path / "doc.pdf")
    assert fake_bin.log.read_text().splitlines()[-1] == "pdf"


def test_convert_reports_failure(fake_bin, tmp_path):
    fake_bin("soffice", "exit 1\n")
    source = tmp_path / "in.docx"
    source.write_text("x")
    with pytest.raises(RuntimeError, match="conversion failed"):
        pdftools.convert_to_pdf(source, tmp_path / "doc.pdf")


def test_convert_without_office_names_the_tool(no_tools, tmp_path):
    with pytest.raises(pdftools.ToolMissing, match="soffice"):
        pdftools.convert_to_pdf(tmp_path / "in.docx", tmp_path / "doc.pdf")


def test_unsupported_without_pdf_library(monkeypatch, tmp_path):
    monkeypatch.setitem(sys.modules, "pypdf", None)
    for call in (
        lambda: pdftools.rotate("a.pdf", tmp_path / "b.pdf", 90),
        lambda: pdftools.form_fields("a.pdf"),
        lambda: pdftools.fill_form("a.pdf", {"x": "y"}, tmp_path / "b.pdf"),
    ):
        with pytest.raises(pdftools.Unsupported, match="supported route"):
            call()


def test_cli_reports_errors_as_json(no_tools, capsys):
    code = pdftools.main(["info", "x.pdf"])
    assert code == 2
    assert json.loads(capsys.readouterr().out)["error"] == "ToolMissing"
