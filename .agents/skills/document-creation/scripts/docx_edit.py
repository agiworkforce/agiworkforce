from __future__ import annotations

import copy
import re
from datetime import datetime, timezone

from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.text.paragraph import Paragraph

XML_SPACE = "{http://www.w3.org/XML/1998/namespace}space"


class EditError(RuntimeError):
    pass


def iter_paragraphs(doc):
    yield from _container_paragraphs(doc)
    for section in doc.sections:
        for part in (section.header, section.footer, section.first_page_header, section.first_page_footer):
            if not part.is_linked_to_previous:
                yield from _container_paragraphs(part)


def _container_paragraphs(container):
    yield from container.paragraphs
    for table in container.tables:
        for row in table.rows:
            seen = set()
            for cell in row.cells:
                if id(cell._tc) in seen:
                    continue
                seen.add(id(cell._tc))
                yield from _container_paragraphs(cell)


def _is_simple(run_element) -> bool:
    content = [child for child in run_element if child.tag != qn("w:rPr")]
    return bool(content) and all(child.tag == qn("w:t") for child in content)


def _run_text(run_element) -> str:
    return "".join(child.text or "" for child in run_element if child.tag == qn("w:t"))


def _set_run_text(run_element, text: str) -> None:
    for child in [c for c in run_element if c.tag == qn("w:t")]:
        run_element.remove(child)
    node = OxmlElement("w:t")
    node.set(XML_SPACE, "preserve")
    node.text = text
    run_element.append(node)


def _segments(paragraph):
    position = 0
    segments = []
    for run in paragraph.runs:
        element = run._r
        simple = _is_simple(element)
        text = _run_text(element) if simple else run.text
        segments.append((element, text, simple, position, position + len(text)))
        position += len(text)
    return segments


def _split_at(paragraph, offset: int) -> None:
    for element, text, simple, start, end in _segments(paragraph):
        if start < offset < end:
            if not simple:
                raise EditError("the text sits in a run with tabs, breaks or fields; edit it by hand")
            cut = offset - start
            clone = copy.deepcopy(element)
            _set_run_text(element, text[:cut])
            _set_run_text(clone, text[cut:])
            element.addnext(clone)
            return


def _isolate(paragraph, start: int, end: int):
    _split_at(paragraph, end)
    _split_at(paragraph, start)
    covered = [seg for seg in _segments(paragraph) if seg[3] >= start and seg[4] <= end and seg[4] > seg[3]]
    if any(not seg[2] for seg in covered):
        raise EditError("the text overlaps a run with tabs, breaks or fields; edit it by hand")
    return [seg[0] for seg in covered]


def _matches(paragraph, needle: str):
    full = "".join(seg[1] for seg in _segments(paragraph))
    return [(m.start(), m.end()) for m in re.finditer(re.escape(needle), full)]


def _revision_attributes(element, revision_id: int, author: str, date: str) -> None:
    element.set(qn("w:id"), str(revision_id))
    element.set(qn("w:author"), author)
    element.set(qn("w:date"), date)


def _next_revision_id(doc) -> int:
    ids = [int(v) for v in doc.element.body.xpath("//@w:id") if str(v).isdigit()]
    return max(ids, default=0) + 1


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _inserted_run(template_run, text: str):
    run = OxmlElement("w:r")
    properties = template_run.find(qn("w:rPr"))
    if properties is not None:
        run.append(copy.deepcopy(properties))
    node = OxmlElement("w:t")
    node.set(XML_SPACE, "preserve")
    node.text = text
    run.append(node)
    return run


def replace_text(doc, old: str, new: str) -> int:
    count = 0
    for paragraph in iter_paragraphs(doc):
        for start, end in reversed(_matches(paragraph, old)):
            covered = _isolate(paragraph, start, end)
            if not covered:
                continue
            _set_run_text(covered[0], new)
            for extra in covered[1:]:
                extra.getparent().remove(extra)
            if not new:
                covered[0].getparent().remove(covered[0])
            count += 1
    return count


def tracked_replace(doc, old: str, new: str, author: str, date: str | None = None) -> int:
    stamp = date or _now()
    revision = _next_revision_id(doc)
    count = 0
    for paragraph in iter_paragraphs(doc):
        for start, end in reversed(_matches(paragraph, old)):
            covered = _isolate(paragraph, start, end)
            if not covered:
                continue
            deletion = OxmlElement("w:del")
            _revision_attributes(deletion, revision, author, stamp)
            revision += 1
            covered[0].addprevious(deletion)
            for element in covered:
                deletion.append(element)
                for node in element.findall(qn("w:t")):
                    node.tag = qn("w:delText")
            if new:
                insertion = OxmlElement("w:ins")
                _revision_attributes(insertion, revision, author, stamp)
                revision += 1
                insertion.append(_inserted_run(covered[0], new))
                deletion.addnext(insertion)
            count += 1
    return count


def tracked_delete(doc, old: str, author: str, date: str | None = None) -> int:
    return tracked_replace(doc, old, "", author, date)


def tracked_insert_after(doc, anchor: str, text: str, author: str, date: str | None = None) -> int:
    stamp = date or _now()
    revision = _next_revision_id(doc)
    count = 0
    for paragraph in iter_paragraphs(doc):
        for start, end in reversed(_matches(paragraph, anchor)):
            covered = _isolate(paragraph, start, end)
            if not covered:
                continue
            insertion = OxmlElement("w:ins")
            _revision_attributes(insertion, revision, author, stamp)
            revision += 1
            insertion.append(_inserted_run(covered[-1], text))
            covered[-1].addnext(insertion)
            count += 1
    return count



def insert_paragraph_after(paragraph, text: str = "", style=None):
    element = OxmlElement("w:p")
    paragraph._p.addnext(element)
    created = Paragraph(element, paragraph._parent)
    created.style = style if style is not None else paragraph.style
    if text:
        created.add_run(text)
    return created


def delete_paragraph(paragraph) -> None:
    paragraph._p.getparent().remove(paragraph._p)
