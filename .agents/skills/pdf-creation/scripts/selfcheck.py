import contextlib
import io
import json
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent / "examples"))

import pdftools

REQUIRED_BINARIES = ("pdfinfo", "pdftotext", "pdftoppm", "pdffonts", "pdfunite", "pdfseparate")
DEVANAGARI_SAMPLE = "कुल राशि 360"


def step(results, name, passed, detail=""):
    results.append({"step": name, "passed": bool(passed), "detail": detail})
    return passed


def main():
    results = []
    tools = pdftools.inventory()
    office = tools["binaries"]["soffice"] or tools["binaries"]["libreoffice"]
    missing = [b for b in REQUIRED_BINARIES if not tools["binaries"][b]]
    if not office:
        missing.append("soffice")
    missing += [m for m in ("docx", "PIL") if not tools["python_modules"][m]]
    if not step(results, "tools present", not missing, f"missing: {missing}" if missing else ""):
        return finish(results, tools)

    import invoice

    work = pdftools.work_dir("selfcheck-")
    try:
        families = pdftools.installed_font_families()
        step(results, "latin font installed", bool(families & {"Liberation Sans", "DejaVu Sans", "Noto Sans"}), sorted(families)[:8])
        pdf = work / "invoice.pdf"
        with contextlib.redirect_stdout(io.StringIO()):
            built = invoice.build(pdf)
        step(results, "invoice converts", pdf.is_file(), built)
        report = pdftools.check(pdf, expect_pages=1, render_dir=work / "pages", expect=["$360.00", "Acme Bakery"])
        step(results, "invoice passes check", report["ok"], report["problems"])
        step(results, "invoice is one page", report["info"]["pages"] == 1, report["info"]["pages"])
        step(results, "invoice is tagged", report["info"]["tagged"], "untagged export was used" if not report["info"]["tagged"] else "")
        step(results, "title and language set", report["info"]["title"].startswith("Invoice INV-") and bool(report["language"]), [report["info"]["title"], report["language"]])
        text = pdftools.extract_text(pdf)[0]
        step(results, "invoice text is real", "Acme Bakery" in text and text.count("360.00") >= 3 and built["total"] == "360.00", text[:200])
        step(results, "defaults filled, no bracket tokens", "INV-" in text and "Net 30" in text and "[" not in text)
        step(results, "fonts embedded", all(f["embedded"] for f in pdftools.fonts(pdf)), pdftools.fonts(pdf))

        merged = work / "merged.pdf"
        pdftools.merge([pdf, pdf], merged)
        step(results, "merge", pdftools.info(merged)["pages"] == 2)
        parts = pdftools.split(merged, work / "parts", ranges="2")
        step(results, "split", len(parts["files"]) == 1 and pdftools.info(parts["files"][0])["pages"] == 1)

        import pdfbuild

        docx_copy = work / "from-office.docx"
        office_doc = pdfbuild.Doc("Office sample", installed_fonts=families)
        office_doc.para("Converted from a Word file.")
        office_doc.save(docx_copy)
        converted = pdftools.convert_to_pdf(docx_copy, work / "from-office.pdf")
        step(results, "office conversion", Path(converted["pdf"]).is_file())

        if "Noto Sans Devanagari" in families:
            hindi = pdfbuild.Doc("Hindi sample", locale="hi-IN", installed_fonts=families)
            hindi.para(DEVANAGARI_SAMPLE)
            target = work / "hindi.pdf"
            hindi.to_pdf(target)
            shown = pdftools.extract_text(target)[0]
            step(results, "devanagari text and font", "कुल" in shown and any("Devanagari" in f["name"] for f in pdftools.fonts(target)), shown[:80])
        else:
            step(results, "devanagari text and font", True, "skipped: font not installed")
        step(results, "editing library present (rotate, forms)", tools["python_modules"]["pypdf"], "rotate and form fill unavailable without pypdf" if not tools["python_modules"]["pypdf"] else "")
    finally:
        shutil.rmtree(work, ignore_errors=True)
    return finish(results, tools)


def finish(results, tools):
    required_ok = all(r["passed"] for r in results if r["step"] != "editing library present (rotate, forms)")
    json.dump({"passed": required_ok, "steps": results, "tools": tools}, sys.stdout, indent=2, default=str)
    sys.stdout.write("\n")
    return 0 if required_ok else 1


if __name__ == "__main__":
    sys.exit(main())
