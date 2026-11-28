from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

from docx import Document
from docx.oxml.ns import qn

SUPPORTED_FONTS = ("Arial", "Times New Roman", "Courier New")
PLACEHOLDER = re.compile(
    r"lorem ipsum|\[(?:your|insert|company|name|date|title|address|client|recipient|add|enter|tbd)[^\]]*\]"
    r"|\{\{.*?\}\}|<<.*?>>|\bTODO\b|\bFIXME\b|placeholder text",
    re.IGNORECASE,
)
GLYPH_BULLET = re.compile(r"^\s*[\u2022\u00b7\u25aa\u25e6\u2043\u2219\u25cf]\s*\S")
LIST_MARKER = re.compile(r"^\s*(?:[*\-\u2013\N{EM DASH}]\s+\S|\d{1,2}[.)]\s+\S|[a-zA-Z][.)]\s+\S)")
PAGE_NUMBER_LINE = re.compile(r"^\s*(?:page\s+)?\d+(?:\s+(?:of|/)\s+\d+)?\s*$", re.IGNORECASE)
TOLERANCE_IN = 0.05
TWIPS_PER_INCH = 1440
EMU_PER_INCH = 914400


def _text_width_in(doc) -> float:
    section = doc.sections[0]
    return (section.page_width - section.left_margin - section.right_margin) / EMU_PER_INCH


def _has_numbering(paragraph) -> bool:
    ppr = paragraph._p.pPr
    if ppr is not None and ppr.numPr is not None:
        return True
    style = paragraph.style
    while style is not None:
        if style.element.pPr is not None and style.element.pPr.numPr is not None:
            return True
        style = style.base_style
    return False


def _is_heading(paragraph) -> bool:
    return paragraph.style.name.startswith(("Heading", "Title", "TOC"))


def _all_paragraphs(doc):
    for paragraph in doc.paragraphs:
        yield "body", paragraph
    for table in doc.tables:
        for row in table.rows:
            for cell in row.cells:
                for paragraph in cell.paragraphs:
                    yield "table", paragraph
    for section in doc.sections:
        for part in (section.header, section.footer, section.first_page_header, section.first_page_footer):
            for paragraph in part.paragraphs:
                yield "header/footer", paragraph


def _is_blank(paragraph) -> bool:
    element = paragraph._p
    if paragraph.text.strip():
        return False
    if element.xpath(".//w:drawing | .//w:br | .//w:tab | .//w:sectPr | .//w:fldChar | .//w:bookmarkStart"):
        return False
    return element.pPr is None or element.pPr.find(qn("w:pBdr")) is None


FIX = "FIX"
NOTE = "NOTE"


def _row_fills(row) -> set:
    fills = set()
    for cell in row.cells:
        for shade in cell._tc.xpath("./w:tcPr/w:shd[@w:fill and @w:fill!='auto' and @w:fill!='FFFFFF']"):
            fills.add(shade.get(qn("w:fill")).upper())
    return fills


def _is_header_like_row(row, next_row=None) -> bool:
    if any(p.style.name == "Table Header" for cell in row.cells for p in cell.paragraphs):
        return True
    fills = _row_fills(row)
    return bool(fills) and (next_row is None or fills != _row_fills(next_row))


def _typed_list_paragraphs(body) -> list:
    flagged = []
    ambiguous_run: list = []
    for paragraph in body + [None]:
        eligible = (
            paragraph is not None
            and not _has_numbering(paragraph)
            and not _is_heading(paragraph)
        )
        if eligible and GLYPH_BULLET.match(paragraph.text):
            flagged.append(paragraph)
        if eligible and LIST_MARKER.match(paragraph.text):
            ambiguous_run.append(paragraph)
            continue
        if len(ambiguous_run) >= 2:
            flagged.extend(ambiguous_run)
        ambiguous_run = []
    return flagged


def structure_findings(doc) -> list[tuple[str, str]]:
    findings: list[tuple[str, str]] = []
    width = _text_width_in(doc)

    for where, paragraph in _all_paragraphs(doc):
        found = PLACEHOLDER.search(paragraph.text)
        if found:
            findings.append((FIX, f"placeholder text in {where}: {found.group(0)!r}"))

    body = doc.paragraphs
    for paragraph in _typed_list_paragraphs(body):
        findings.append((FIX, f"typed bullet or number, use bullets()/numbered(): {paragraph.text[:40]!r}"))
    for paragraph in body:
        if re.search(r" {3,}", paragraph.text.strip()):
            findings.append((FIX, f"spaces used for layout, use a table or tab stop: {paragraph.text[:40]!r}"))

    run_of_blanks = 0
    for paragraph in body:
        run_of_blanks = run_of_blanks + 1 if _is_blank(paragraph) else 0
        if run_of_blanks == 2:
            findings.append((FIX, "two empty paragraphs in a row, set spacing in the style or heading instead"))

    for paragraph in body:
        runs = [r for r in paragraph.runs if r.text.strip()]
        if (
            paragraph.style.name == "Normal"
            and runs
            and all(r.bold for r in runs)
            and len(paragraph.text) < 70
            and not paragraph.text.rstrip().endswith((".", ":", ",", ";"))
            and not _has_numbering(paragraph)
        ):
            findings.append((NOTE, f"bold line, use heading() if it is a section title: {paragraph.text[:40]!r}"))

    previous = 0
    for paragraph in body:
        name = paragraph.style.name
        if name.startswith("Heading ") and name[-1].isdigit():
            level = int(name[-1])
            if previous and level > previous + 1:
                findings.append((FIX, f"heading jumps from level {previous} to {level}: {paragraph.text[:40]!r}"))
            previous = level

    fonts: set[str] = set()
    for _, paragraph in _all_paragraphs(doc):
        for run in paragraph.runs:
            if run.font.name:
                fonts.add(run.font.name)
    stray = sorted(fonts - set(SUPPORTED_FONTS))
    if stray:
        findings.append((FIX, f"fonts not installed here, page fit unreliable: {', '.join(stray)}"))
    if len(fonts) > 1:
        findings.append((FIX, f"direct fonts on runs ({', '.join(sorted(fonts))}), set fonts in styles only"))

    for index, table in enumerate(doc.tables, start=1):
        rows = table.rows
        first = rows[0]._tr
        flagged = first.trPr is not None and first.trPr.find(qn("w:tblHeader")) is not None
        if len(rows) > 2 and _is_header_like_row(rows[0], rows[1]) and not flagged:
            findings.append((FIX, f"table {index} has a header row that does not repeat on the next page"))
        grid = table._tbl.tblGrid.findall(qn("w:gridCol"))
        total = sum(int(c.get(qn("w:w"))) for c in grid) / TWIPS_PER_INCH
        if total > width + TOLERANCE_IN:
            findings.append((FIX, f"table {index} is {total:.2f} in wide, the text area is {width:.2f} in"))

    for shape in doc.inline_shapes:
        description = shape._inline.docPr.get("descr") or ""
        if not description.strip():
            findings.append((FIX, "an image has no alt text"))
        if shape.width / EMU_PER_INCH > width + TOLERANCE_IN:
            findings.append((FIX, "an image is wider than the text area"))

    if not (doc.core_properties.title or "").strip():
        findings.append((NOTE, "document title property is empty, pass title= to new_document()"))
    return findings


def structure_problems(doc) -> list[str]:
    return [message for level, message in structure_findings(doc) if level == FIX]


PAGE_TOKENS = re.compile(r"\bpage\s+\d+(?:\s+of\s+\d+)?\b|^\s*\d+(?:\s+of\s+\d+)?\s*$", re.IGNORECASE)


def _furniture_pieces(doc) -> list[str]:
    pieces = []
    for section in doc.sections:
        for part in (section.header, section.footer, section.first_page_header, section.first_page_footer):
            for paragraph in part.paragraphs:
                for piece in paragraph.text.split("\t"):
                    cleaned = re.sub(r"\s+", " ", PAGE_TOKENS.sub("", piece)).strip()
                    if cleaned:
                        pieces.append(cleaned)
    return pieces


def _body_lines(page_text: str, furniture: list[str]) -> list[str]:
    lines = []
    for line in page_text.splitlines():
        stripped = re.sub(r"\s+", " ", line).strip()
        if not stripped or PAGE_NUMBER_LINE.match(stripped):
            continue
        remainder = stripped
        for piece in furniture:
            remainder = remainder.replace(piece, "")
        remainder = PAGE_TOKENS.sub("", remainder).strip()
        if remainder != stripped and not remainder:
            continue
        lines.append(stripped)
    return lines


def page_findings(doc, pages: list[str], max_pages: int | None) -> list[tuple[str, str]]:
    findings: list[tuple[str, str]] = []
    count = len(pages)
    if max_pages is not None and count > max_pages:
        findings.append(
            (FIX, f"{count} pages, limit is {max_pages}: cut words or tighten spacing, do not shrink the type below 10 pt")
        )
    furniture = _furniture_pieces(doc)
    bodies = [_body_lines(page, furniture) for page in pages]
    for number, lines in enumerate(bodies, start=1):
        if not lines:
            findings.append((FIX, f"page {number} is blank"))
    if count > 1 and bodies[-1] and len(bodies[-1]) <= 2:
        findings.append((NOTE, f"last page holds only {len(bodies[-1])} line(s); pull them back if the length allows"))
    headings = {p.text.strip() for p in doc.paragraphs if p.style.name.startswith("Heading") and p.text.strip()}
    for number, lines in enumerate(bodies[:-1], start=1):
        if lines and lines[-1] in headings:
            findings.append((FIX, f"heading {lines[-1][:40]!r} is the last line of page {number}, move it to the next page"))
    if count > 1 and not headings and not doc.tables and sum(len(b) for b in bodies) > 60:
        findings.append((NOTE, "long document without headings"))
    return findings


def page_problems(doc, pages: list[str], max_pages: int | None) -> list[str]:
    return [message for level, message in page_findings(doc, pages, max_pages) if level == FIX]


def count_pdf_pages_without_text_tool(pdf_path: str) -> int:
    data = Path(pdf_path).read_bytes()
    return len(re.findall(rb"/Type\s*/Page(?![a-zA-Z])", data))


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Check a .docx for structure and page problems.")
    parser.add_argument("docx")
    parser.add_argument("--pdf", help="rendered PDF of the same file; enables page checks")
    parser.add_argument("--max-pages", type=int)
    args = parser.parse_args(argv)
    doc = Document(args.docx)
    findings = structure_findings(doc)
    if args.pdf:
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        from render_pages import RenderError, pdf_page_texts

        try:
            pages = pdf_page_texts(args.pdf)
            findings += page_findings(doc, pages, args.max_pages)
            print(f"PAGES {len(pages)}")
        except RenderError as error:
            pages_count = count_pdf_pages_without_text_tool(args.pdf)
            print(f"PAGES {pages_count} (text checks skipped: {error})")
            if args.max_pages is not None and pages_count > args.max_pages:
                findings.append((FIX, f"{pages_count} pages, limit is {args.max_pages}"))
    else:
        print("PAGES unknown (no --pdf given)")
    for level, message in findings:
        print(f"{level} {message}")
    fixes = [m for level, m in findings if level == FIX]
    if not fixes:
        print("OK no fixes needed")
    return 1 if fixes else 0


if __name__ == "__main__":
    sys.exit(main())
