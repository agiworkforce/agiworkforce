from __future__ import annotations

import json
import re
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from docx import Document  # noqa: E402
from docx.shared import Pt  # noqa: E402

import docstyle  # noqa: E402
import docx_helpers as dh  # noqa: E402
import inspect_docx  # noqa: E402
import render_pages  # noqa: E402

WORK_DIR = "/home/user/.work/docx"
DOT = "  \N{MIDDLE DOT}  "
EN_DASH = "\N{EN DASH}"
NUMERIC = re.compile(r"^[+\-]?[^\d\s]{0,3}\s?\d[\d,. ]*\s?(?:%|[A-Za-z]{1,3})?$")


class Missing(RuntimeError):
    pass


def preflight():
    missing = [name for name in ("soffice", "pdftotext") if not shutil.which(name)]
    if missing:
        raise Missing("MISSING " + ", ".join(missing) + ": use create_office_file and say what was missing")


def _finish(kind, make, out, max_pages, record, work_dir=None, check=True):
    out = str(out)
    attempts = (False, True) if max_pages else (False,)
    summary = {"file": out, "kind": kind}
    if check:
        preflight()
    for tight in attempts:
        doc = make(tight)
        dh.save(doc, out)
        if not check:
            break
        pdf = render_pages.render_pdf(out, work_dir or WORK_DIR)
        pages = render_pages.pdf_page_texts(pdf)
        findings = inspect_docx.structure_findings(Document(out)) + inspect_docx.page_findings(Document(out), pages, max_pages)
        summary["pages"] = len(pages)
        summary["pdf"] = pdf
        summary["problems"] = [message for level, message in findings if level == inspect_docx.FIX]
        summary["notes"] = [message for level, message in findings if level == inspect_docx.NOTE]
        if not max_pages or len(pages) <= max_pages:
            break
    if check and max_pages and summary["pages"] > max_pages:
        summary["problems"].append("still too long with tight spacing: cut words, never shrink the type")
    summary.update(record.as_dict())
    print(json.dumps(summary, ensure_ascii=False))
    return summary


def _new(title, locale, palette, tight, margins_in=1.0, body_pt=11):
    doc = dh.new_document(locale, title=title, palette=palette or docstyle.DEFAULT_PALETTE, margins_in=margins_in, body_pt=body_pt)
    if tight:
        doc.styles["Normal"].paragraph_format.space_after = Pt(3)
        for name in ("Heading 1", "Heading 2"):
            doc.styles[name].paragraph_format.space_before = Pt(8)
    return doc


def _meta(doc, parts):
    paragraph = dh.para(doc, DOT.join(part for part in parts if part), style="Subtitle")
    paragraph.paragraph_format.space_after = Pt(8)
    return paragraph


def _body(doc, body):
    if isinstance(body, str):
        dh.para(doc, body)
    else:
        dh.bullets(doc, list(body))


def letter(
    out,
    recipient,
    paragraphs,
    *,
    salutation=None,
    recipient_lines=None,
    sender=None,
    sender_lines=None,
    subject=None,
    closing="Sincerely,",
    date=None,
    locale=None,
    palette=None,
    today=None,
    check=True,
    work_dir=None,
):
    record = docstyle.Filled()
    dated = docstyle.as_date(date, today)
    if date is None:
        record.fill("Date", docstyle.long_date(dated, locale), "today")
    if not sender:
        record.blank("Your name")
        record.blank("Your address, phone and email")

    def make(tight):
        doc = _new(subject or f"Letter to {recipient}", locale, palette, tight)
        if sender:
            dh.para(doc, sender, style="Letterhead")
            if sender_lines:
                dh.para(doc, DOT.join(sender_lines), style="Subtitle")
        else:
            dh.fill_line(doc, "Your name ", to_in=4.5)
            dh.fill_line(doc, "Your address, phone and email ", to_in=4.5)
        dh.accent_rule(doc, after=18)
        dh.para(doc, docstyle.long_date(dated, locale), after=14)
        dh.para(doc, f"**{recipient}**", after=0 if recipient_lines else 14)
        for index, line in enumerate(recipient_lines or []):
            dh.para(doc, line, after=14 if index == len(recipient_lines) - 1 else 0)
        if subject:
            dh.para(doc, f"**{subject}**", after=10)
        dh.para(doc, salutation or f"Dear {recipient},")
        for text in paragraphs:
            dh.para(doc, text)
        dh.para(doc, closing, before=8, after=36, keep_with_next=True)
        if sender:
            dh.para(doc, sender)
        else:
            dh.fill_line(doc, "Your name and signature ", to_in=4.0)
        return doc

    return _finish("letter", make, out, 1, record, check=check, work_dir=work_dir)


def memo(
    out,
    to,
    subject,
    sections,
    *,
    sender=None,
    cc=None,
    date=None,
    locale=None,
    palette=None,
    today=None,
    max_pages=1,
    check=True,
    work_dir=None,
):
    record = docstyle.Filled()
    dated = docstyle.as_date(date, today)
    if date is None:
        record.fill("Date", docstyle.long_date(dated, locale), "today")
    if not sender:
        record.blank("From")

    def make(tight):
        doc = _new(f"Memo: {subject}", locale, palette, tight)
        dh.title_block(doc, "Memo")
        dh.accent_rule(doc, after=8)
        rows = [("To", to), ("From", sender), ("Date", docstyle.long_date(dated, locale)), ("Subject", subject)]
        if cc:
            rows.insert(2, ("Cc", cc))
        dh.info_box(doc, rows, columns=1)
        for heading, body in sections:
            if heading:
                dh.heading(doc, heading, 2)
            _body(doc, body)
        return doc

    return _finish("memo", make, out, max_pages, record, check=check, work_dir=work_dir)


def agenda_rows(items, start_minute=0):
    rows, clock = [], start_minute
    for item in items:
        minutes, topic, lead, note = (list(item) + ["", ""])[:4]
        end = clock + int(minutes)
        rows.append([f"{clock // 60}:{clock % 60:02d}{EN_DASH}{end // 60}:{end % 60:02d}", f"**{topic}**", lead, note])
        clock = end
    return rows, clock - start_minute


def agenda(
    out,
    title,
    items,
    *,
    duration=None,
    subtitle=None,
    purpose=None,
    details=None,
    action_rows=3,
    note_lines=4,
    locale=None,
    palette=None,
    check=True,
    work_dir=None,
):
    record = docstyle.Filled()
    rows, total = agenda_rows(items)
    if duration is not None and total != int(duration):
        raise ValueError(f"agenda items add up to {total} minutes, the meeting is {duration}")
    fields = details or [("Date", None), ("Time", None), ("Facilitator", None), ("Note-taker", None)]
    for label, value in fields:
        if not value:
            record.blank(label)

    def make(tight):
        doc = _new(title if "agenda" in title.lower() else f"{title} Agenda", locale, palette, tight)
        dh.title_block(doc, title, subtitle or f"Agenda{DOT}{total} minutes")
        dh.accent_rule(doc, after=10)
        dh.info_box(doc, fields, columns=2)
        if purpose:
            dh.para(doc, f"**Purpose.** {purpose}")
        dh.heading(doc, "Agenda", 2)
        dh.table(doc, ["Time", "Topic", "Lead", "Notes"], rows, widths_in=[1.05, 2.1, 1.25, 2.1], borders="rows")
        if action_rows:
            dh.heading(doc, "Action items", 2)
            dh.table(doc, ["Action", "Owner", "Due"], [["", "", ""] for _ in range(action_rows)], widths_in=[3.6, 1.7, 1.2], borders="rows", row_height_in=0.34)
        if note_lines:
            dh.heading(doc, "Notes", 2)
            for _ in range(note_lines):
                dh.fill_line(doc, "")
        return doc

    return _finish("agenda", make, out, 1, record, check=check, work_dir=work_dir)


def report(out, title, sections, **options):
    return _report("report", out, title, sections, **options)


def brief(out, title, sections, **options):
    options.setdefault("max_pages", 1)
    return _report("brief", out, title, sections, **options)


def _report(
    kind,
    out,
    title,
    sections,
    *,
    subtitle=None,
    author=None,
    prepared_for=None,
    date=None,
    summary=None,
    figures=None,
    contents=False,
    locale=None,
    palette=None,
    today=None,
    max_pages=None,
    check=True,
    work_dir=None,
):
    record = docstyle.Filled()
    dated = docstyle.as_date(date, today)
    if date is None:
        record.fill("Date", docstyle.long_date(dated, locale), "today")

    def make(tight):
        doc = _new(title, locale, palette, tight)
        dh.title_block(doc, title, subtitle)
        _meta(doc, [f"Prepared for {prepared_for}" if prepared_for else None, author, docstyle.long_date(dated, locale)])
        dh.accent_rule(doc)
        if figures:
            dh.figures(doc, figures)
        if contents:
            dh.toc(doc)
        if summary:
            dh.heading(doc, "Summary", 1)
            dh.para(doc, summary)
        for section in sections:
            heading, body = section[0], section[1]
            dh.heading(doc, heading, 1)
            _body(doc, body)
            if len(section) > 2 and section[2]:
                header, rows = section[2][0], section[2][1]
                align = "".join("r" if all(_numeric(r[i]) for r in rows) else "l" for i in range(len(header)))
                widths = [2.2] + [1.3] * (len(header) - 1)
                dh.table(doc, header, rows, widths, align=align, borders="rows", zebra=len(rows) > 4)
                if len(section) > 3 and section[3]:
                    dh.para(doc, section[3], style="Caption")
        dh.header_footer(doc, footer=title, page_numbers="page_of")
        return doc

    return _finish(kind, make, out, max_pages, record, check=check, work_dir=work_dir)


def _numeric(text):
    return bool(NUMERIC.match(str(text).strip()))


def resume(
    out,
    name,
    sections,
    *,
    headline=None,
    contact=None,
    summary=None,
    locale=None,
    palette=None,
    check=True,
    work_dir=None,
):
    record = docstyle.Filled()
    if not contact:
        record.blank("Contact details")

    def make(tight):
        doc = _new(f"{name} resume", locale, palette, tight, margins_in=0.75, body_pt=10.5)
        dh.para(doc, name, style="Title")
        if headline:
            dh.para(doc, headline, style="Subtitle").paragraph_format.space_after = Pt(2)
        if contact:
            dh.para(doc, DOT.join(contact))
        else:
            dh.fill_line(doc, "Email, phone and city ")
        dh.accent_rule(doc, after=4)
        if summary:
            dh.para(doc, summary)
        for heading, entries in sections:
            dh.heading(doc, heading, 2)
            for entry in entries:
                if isinstance(entry, str):
                    dh.para(doc, entry)
                    continue
                place = entry.get("place")
                dh.split_line(doc, f"**{entry.get('title', '')}**" + (f"{DOT}{place}" if place else ""), entry.get("dates", ""))
                if entry.get("points"):
                    dh.bullets(doc, entry["points"])
        return doc

    return _finish("resume", make, out, 1, record, check=check, work_dir=work_dir)
