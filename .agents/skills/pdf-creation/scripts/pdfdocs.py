import json
import shutil
import sys
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import docstyle
import localefmt
import pdfbuild
import pdftools

BASE_PT = 11.0
FIT_SCALES = (1.0, 0.95, 0.91)
MIN_KIT_BODY_PT = 10.0
TITLE_PT = 30
SERIF = "Liberation Serif"
MONEY_KINDS = {
    "invoice": {
        "title": "Invoice",
        "prefix": "INV",
        "number": "Invoice no.",
        "party": "Bill to",
        "total": "Total due",
    },
    "quote": {
        "title": "Quote",
        "prefix": "Q",
        "number": "Quote no.",
        "party": "Prepared for",
        "total": "Quote total",
    },
    "estimate": {
        "title": "Estimate",
        "prefix": "EST",
        "number": "Estimate no.",
        "party": "Prepared for",
        "total": "Estimated total",
    },
    "receipt": {
        "title": "Receipt",
        "prefix": "R",
        "number": "Receipt no.",
        "party": "Received from",
        "total": "Amount paid",
    },
}
DEFAULT_TERMS_DAYS = 30
DEFAULT_VALID_DAYS = 30


class Missing(RuntimeError):
    pass


def preflight():
    needed = {"soffice": ("soffice", "libreoffice"), "pdfinfo": ("pdfinfo",), "pdftotext": ("pdftotext",), "pdffonts": ("pdffonts",)}
    missing = [name for name, options in needed.items() if not any(shutil.which(option) for option in options)]
    if missing:
        raise Missing("MISSING " + ", ".join(missing) + ": use create_office_file and say what was missing")


def _items(items):
    lines = []
    for item in items:
        if isinstance(item, dict):
            lines.append({"description": item["description"], "quantity": item.get("quantity", 1), "unit_price": item["unit_price"]})
        else:
            description, quantity, unit_price = item
            lines.append({"description": description, "quantity": quantity, "unit_price": unit_price})
    if not lines:
        raise ValueError("at least one line item is required")
    return lines


def _quantity(value, locale):
    return str(int(value)) if value == value.to_integral_value() else localefmt.format_number(value, 2, locale)


def _new(title, scale, locale=None, currency=None, palette=None, margins_in=0.75, base_pt=BASE_PT, size=None, author=""):
    doc = pdfbuild.Doc(
        title,
        locale=locale,
        currency=currency,
        palette=palette,
        margins_in=margins_in,
        base_pt=base_pt,
        scale=scale,
        size=size,
        author=author,
    )
    if doc.base_pt < MIN_KIT_BODY_PT:
        raise ValueError("body text would drop below 10 pt; cut words instead")
    return doc


def _finish(kind, make, out, max_pages, expect, record):
    preflight()
    out = Path(out)
    attempts = []
    for scale in FIT_SCALES:
        try:
            doc = make(scale)
        except ValueError:
            if not attempts:
                raise
            break
        doc.to_pdf(out)
        report = pdftools.check(out, expect_pages=max_pages, expect=expect)
        pages = report["info"]["pages"]
        attempts.append(pages)
        if max_pages is None or pages <= max_pages:
            break
    problems = list(report["problems"])
    if max_pages is not None and pages > max_pages:
        problems.append("still too long at the tightest spacing: cut words, never shrink the type")
    summary = {
        "file": str(out),
        "kind": kind,
        "pages": pages,
        "palette": doc.theme.name,
        "problems": problems,
        **record.as_dict(),
        "warnings": list(doc.warnings),
    }
    print(json.dumps(summary, ensure_ascii=False))
    return summary


def _party(doc, label, name, lines, blank_name, blank_lines):
    cell = [{"label": label}]
    if name:
        cell.append({"text": name, "bold": True, "size": doc.sizes["body"] * 1.1})
        cell += [{"text": line, "color": doc.theme.muted} for line in lines or []]
    else:
        cell.append({"blank": blank_name})
        cell.append({"blank": blank_lines})
    return cell


def money_document(
    kind,
    out,
    client,
    items,
    *,
    currency="USD",
    locale=None,
    palette=None,
    number=None,
    issue_date=None,
    terms=None,
    due_date=None,
    valid_days=None,
    sender=None,
    sender_lines=None,
    client_lines=None,
    payment=None,
    payment_method=None,
    tax_rate=0,
    tax_label="Tax",
    discount=0,
    unit="Qty",
    notes=None,
    closing=None,
    today=None,
    max_pages=1,
):
    spec = MONEY_KINDS[kind]
    record = docstyle.Filled()
    locale = locale or "en-US"
    issued = docstyle.as_date(issue_date, today)
    if issue_date is None:
        record.fill("Date", docstyle.long_date(issued, locale), "today")
    number = number or record.fill(spec["number"].rstrip("."), docstyle.document_number(spec["prefix"], issued), "a first number in a simple sequence; use your own")
    fields = [(spec["number"], number), ("Paid on" if kind == "receipt" else "Issue date", docstyle.long_date(issued, locale))]
    pay_by = None
    if kind == "invoice":
        if due_date is not None:
            pay_by = docstyle.as_date(due_date)
            terms_text = terms or docstyle.terms_label((pay_by - issued).days)
        else:
            days = docstyle.terms_days(terms) if terms else DEFAULT_TERMS_DAYS
            terms_text = terms or record.fill("Terms", docstyle.terms_label(days), "standard terms; none were given")
            if days is not None:
                pay_by = docstyle.add_days(issued, days)
                record.fill("Due date", docstyle.long_date(pay_by, locale), f"{terms_text} from the issue date")
        due_text = docstyle.long_date(pay_by, locale) if pay_by else {"blank": record.blank("Due date")}
        fields += [("Due date", due_text), ("Terms", terms_text)]
    elif kind in ("quote", "estimate"):
        days = DEFAULT_VALID_DAYS if valid_days is None else valid_days
        pay_by = docstyle.add_days(issued, days)
        if valid_days is None:
            record.fill("Valid until", docstyle.long_date(pay_by, locale), f"{days} days, a common validity period")
        fields += [("Valid until", docstyle.long_date(pay_by, locale))]
    else:
        fields += [("Payment method", payment_method or {"blank": record.blank("Payment method")})]
    totals = localefmt.compute_totals(_items(items), tax_rate=tax_rate, currency=currency, discount=discount)
    money = lambda value: localefmt.format_money(value, currency, locale)
    if not sender:
        record.blank("Your name or business")
        record.blank("Your address and email")
    if kind == "invoice" and not payment:
        record.blank("Payment details")
    title = f"{spec['title']} {number} for {client}"

    def make(scale):
        doc = _new(title, scale, locale, currency, palette)
        doc.para(spec["title"].upper(), size=TITLE_PT * scale, bold=True, tracking=1, after=doc.unit * 2, line_spacing=1.0)
        doc.accent_rule()
        doc.fields(fields, per_row=4, after=doc.unit * 4)
        doc.columns(
            [
                _party(doc, "From", sender, sender_lines, "Your name or business", "Address and email"),
                _party(doc, spec["party"], client, client_lines, "Client name", "Client address"),
            ],
            widths=[1, 1],
            gap_in=0.5,
            after=doc.unit * 5,
        )
        rows = [
            [line["description"], _quantity(line["quantity"], locale), money(line["unit_price"]), money(line["amount"])]
            for line in totals["lines"]
        ]
        doc.table(rows, header=["Description", unit, "Rate" if unit.lower() == "hours" else "Price", "Amount"], widths=[5, 1.1, 1.6, 1.7], align=["l", "r", "r", "r"])
        lines = [("Subtotal", money(totals["subtotal"]))]
        if totals["discount"]:
            lines.append(("Discount", "-" + money(totals["discount"])))
        if totals["tax"]:
            lines.append((tax_label, money(totals["tax"])))
        if len(lines) > 1 or kind != "receipt":
            doc.totals(lines, width_in=3.6, emphasise_last=False)
        doc.total_box(spec["total"], money(totals["total"]), note=f"All amounts in {currency}.")
        if kind == "invoice":
            doc.label("Payment details", before=doc.unit * 4)
            if pay_by:
                doc.para(f"Please pay by {docstyle.long_date(pay_by, locale)}.", after=doc.unit)
            if payment:
                for line in payment if isinstance(payment, (list, tuple)) else [payment]:
                    doc.para(line, after=doc.unit)
            else:
                doc.columns([[{"blank": "Bank or payment details"}]])
        elif kind in ("quote", "estimate"):
            doc.label("Acceptance", before=doc.unit * 4)
            doc.para(f"To go ahead, sign and return this {kind} by {docstyle.long_date(pay_by, locale)}.", after=doc.unit * 2)
            doc.columns([[{"blank": "Name"}], [{"blank": "Signature"}], [{"blank": "Date"}]], gap_in=0.4)
        if notes:
            doc.label("Notes", before=doc.unit * 3)
            doc.para(notes)
        if closing:
            doc.para(closing, color=doc.theme.muted, before=doc.unit * 4)
        return doc

    expect = [money(totals["total"]), number]
    summary = _finish(kind, make, out, max_pages, expect, record)
    summary["total"] = str(totals["total"])
    return summary


def invoice(out, client, items, **options):
    return money_document("invoice", out, client, items, closing=options.pop("closing", "Thank you for your business."), **options)


def quote(out, client, items, **options):
    return money_document("quote", out, client, items, **options)


def estimate(out, client, items, **options):
    return money_document("estimate", out, client, items, **options)


def receipt(out, client, items, **options):
    return money_document("receipt", out, client, items, closing=options.pop("closing", "Thank you for your business."), **options)


def _sender_block(doc, sender, sender_lines, record):
    if sender:
        doc.para(sender, size=doc.sizes["h2"], bold=True, after=doc.unit, line_spacing=1.0)
        if sender_lines:
            doc.para("  \N{MIDDLE DOT}  ".join(sender_lines), color=doc.theme.muted, after=doc.unit * 2)
    else:
        doc.columns([[{"blank": record.blank("Your name")}], [{"blank": record.blank("Your address, phone and email")}]], widths=[1, 1.6], gap_in=0.4, after=doc.unit)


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
    max_pages=1,
):
    record = docstyle.Filled()
    locale = locale or "en-US"
    dated = docstyle.as_date(date, today)
    if date is None:
        record.fill("Date", docstyle.long_date(dated, locale), "today")
    greeting = salutation or f"Dear {recipient},"
    if not sender:
        record.blank("Your name")
        record.blank("Your address, phone and email")
    title = subject or f"Letter to {recipient}"

    def make(scale):
        doc = _new(title, scale, locale, palette=palette, margins_in=1.0, base_pt=11.5)
        _sender_block(doc, sender, sender_lines, docstyle.Filled())
        doc.accent_rule(after=doc.unit * 6)
        doc.para(docstyle.long_date(dated, locale), after=doc.unit * 5)
        doc.para(recipient, bold=True, after=doc.unit if recipient_lines else doc.unit * 5)
        if recipient_lines:
            for index, line in enumerate(recipient_lines):
                doc.para(line, after=doc.unit * 5 if index == len(recipient_lines) - 1 else 0)
        if subject:
            doc.para(subject, bold=True, after=doc.unit * 4)
        doc.para(greeting, after=doc.unit * 3)
        for text in paragraphs:
            doc.para(text, after=doc.unit * 3, line_spacing=1.3)
        doc.para(closing, before=doc.unit * 3, after=doc.unit * 10, keep_with_next=True)
        if sender:
            doc.para(sender, bold=True)
        else:
            doc.columns([[{"blank": "Your name and signature"}]], widths=[1], after=0)
        return doc

    return _finish("letter", make, out, max_pages, [docstyle.long_date(dated, locale)], record)


def brief(
    out,
    title,
    sections,
    *,
    subtitle=None,
    eyebrow=None,
    prepared_for=None,
    author=None,
    summary=None,
    figures=None,
    table=None,
    date=None,
    locale=None,
    palette=None,
    today=None,
    max_pages=1,
):
    record = docstyle.Filled()
    locale = locale or "en-US"
    dated = docstyle.as_date(date, today)
    if date is None:
        record.fill("Date", docstyle.long_date(dated, locale), "today")
    meta = [part for part in (f"Prepared for {prepared_for}" if prepared_for else None, author, docstyle.long_date(dated, locale)) if part]

    def make(scale):
        doc = _new(title, scale, locale, palette=palette, margins_in=0.9)
        if eyebrow:
            doc.label(eyebrow, color=doc.theme.accent, after=doc.unit * 2)
        doc.para(title, size=26 * scale, bold=True, after=doc.unit * 2, line_spacing=1.05)
        if subtitle:
            doc.para(subtitle, size=doc.sizes["h3"], color=doc.theme.muted, after=doc.unit * 2)
        doc.para("  \N{MIDDLE DOT}  ".join(meta), color=doc.theme.muted, after=doc.unit * 2)
        doc.accent_rule(after=doc.unit * 5)
        if figures:
            doc.figures(figures)
        if summary:
            doc.para(summary, size=doc.sizes["body"] * 1.1, after=doc.unit * 4, line_spacing=1.3)
        for section in sections:
            heading, body = section[0], section[1]
            doc.heading(heading, 2, size=doc.sizes["h3"] * 1.05)
            if isinstance(body, str):
                doc.para(body, line_spacing=1.3)
            else:
                doc.bullets(body)
        if table:
            header, rows = table[0], table[1]
            doc.table(rows, header=header)
        return doc

    return _finish("brief", make, out, max_pages, [title], record)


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
    max_pages=1,
):
    record = docstyle.Filled()
    if not contact:
        record.blank("Contact details")

    def make(scale):
        doc = _new(f"{name} resume", scale, locale, palette=palette, margins_in=0.7, base_pt=10.5)
        doc.para(name, size=26 * scale, bold=True, after=doc.unit, line_spacing=1.0)
        if headline:
            doc.para(headline, size=doc.sizes["h3"], color=doc.theme.accent, after=doc.unit)
        if contact:
            doc.para("  \N{MIDDLE DOT}  ".join(contact), color=doc.theme.muted, after=doc.unit * 2)
        else:
            doc.columns([[{"blank": "Email, phone and city"}]], widths=[1], after=doc.unit)
        doc.accent_rule(after=doc.unit * 3)
        if summary:
            doc.para(summary, line_spacing=1.25, after=doc.unit * 3)
        for heading, entries in sections:
            doc.label(heading, color=doc.theme.accent, before=doc.unit * 3, after=doc.unit)
            doc.rule(after=doc.unit * 2)
            for entry in entries:
                if isinstance(entry, str):
                    doc.para(entry, after=doc.unit * 2)
                    continue
                left, right = entry.get("title", ""), entry.get("dates", "")
                place = entry.get("place")
                doc.split(f"**{left}**" + (f"  \N{MIDDLE DOT}  {place}" if place else ""), right, after=doc.unit)
                if entry.get("points"):
                    doc.bullets(entry["points"])
                doc.space(doc.unit)
        return doc

    return _finish("resume", make, out, max_pages, [name], record)


def certificate(
    out,
    recipient,
    achievement,
    *,
    heading="Certificate of completion",
    intro="This certifies that",
    issuer=None,
    signer=None,
    date=None,
    locale=None,
    palette=None,
    today=None,
):
    record = docstyle.Filled()
    locale = locale or "en-US"
    dated = docstyle.as_date(date, today)
    if date is None:
        record.fill("Date", docstyle.long_date(dated, locale), "today")
    if not signer:
        record.blank("Signature and signer's name")
    page = (11.0, 8.5) if localefmt.page_size_for(locale) == localefmt.LETTER else (11.69, 8.27)

    def make(scale):
        doc = _new(f"{heading}: {recipient}", scale, locale, palette=palette, margins_in=1.0, size=page)
        doc.page_border(weight_pt=3, inset_pt=28)
        width_pt = doc.text_width_in * 72 - 36
        name_pt = docstyle.fit_size(recipient, width_pt, [56, 52, 48, 44, 40, 36, 32, 28]) or 28
        doc.space(64 * scale)
        if issuer:
            doc.para(issuer, size=doc.sizes["h3"], bold=True, color=doc.theme.muted, align="c", after=doc.unit * 4)
        doc.para(heading.upper(), size=17, bold=True, color=doc.theme.accent, align="c", tracking=3, after=doc.unit * 8)
        doc.para(intro, size=14, color=doc.theme.muted, align="c", after=doc.unit * 3)
        doc.para(recipient, size=name_pt, bold=True, align="c", after=doc.unit * 2, line_spacing=1.0, family=SERIF)
        doc.rule(doc.theme.accent, 1.0, after=doc.unit * 5, indent_in=doc.text_width_in / 2 - 2.0)
        doc.para(achievement, size=15, align="c", after=doc.unit * 22, line_spacing=1.3)
        doc.columns(
            [
                [{"text": docstyle.long_date(dated, locale), "bold": True, "align": "c"}, {"blank": "Date", "align": "c", "height": 2}],
                [""],
                [{"text": signer or "", "bold": True, "align": "c"}, {"blank": "Signature" if not signer else "Signed by", "align": "c", "height": 2}],
            ],
            widths=[1, 0.6, 1],
            gap_in=0.1,
            after=0,
        )
        return doc

    return _finish("certificate", make, out, 1, [recipient], record)
