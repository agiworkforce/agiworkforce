import pytest

import pdftools

pypdf = pytest.importorskip("pypdf")
canvas = pytest.importorskip("reportlab.pdfgen.canvas")


def blank_pdf(path, pages=2, form=False):
    page = canvas.Canvas(str(path), pagesize=(612, 792))
    for number in range(pages):
        page.drawString(72, 700, f"page {number + 1}")
        if form and number == 0:
            page.acroForm.textfield(name="full_name", x=72, y=600, width=200, height=20)
        page.showPage()
    page.save()


def test_rotate_selected_pages(tmp_path):
    source = tmp_path / "a.pdf"
    blank_pdf(source, pages=3)
    pdftools.rotate(source, tmp_path / "b.pdf", 90, pages="2")
    rotations = [p.get("/Rotate", 0) for p in pypdf.PdfReader(str(tmp_path / "b.pdf")).pages]
    assert rotations == [0, 90, 0]


def test_rotate_rejects_odd_angles(tmp_path):
    with pytest.raises(ValueError):
        pdftools.rotate("a.pdf", tmp_path / "b.pdf", 45)


def test_fields_and_fill(tmp_path):
    source = tmp_path / "form.pdf"
    blank_pdf(source, form=True)
    assert [f["name"] for f in pdftools.form_fields(source)] == ["full_name"]
    pdftools.fill_form(source, {"full_name": "Ada"}, tmp_path / "filled.pdf")
    assert pypdf.PdfReader(str(tmp_path / "filled.pdf")).get_fields()["full_name"]["/V"] == "Ada"
    with pytest.raises(ValueError, match="no such field"):
        pdftools.fill_form(source, {"nope": "x"}, tmp_path / "x.pdf")


def test_fill_without_fields_says_so(tmp_path):
    source = tmp_path / "flat.pdf"
    blank_pdf(source)
    with pytest.raises(pdftools.Unsupported, match="no fillable fields"):
        pdftools.fill_form(source, {"a": "b"}, tmp_path / "x.pdf")
