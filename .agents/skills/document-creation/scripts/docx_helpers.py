from __future__ import annotations

import re
import sys
from pathlib import Path

from docx import Document
from docx.enum.section import WD_ORIENT
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_TAB_ALIGNMENT, WD_TAB_LEADER
from docx.image.image import Image as DocxImage
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Inches, Pt, RGBColor, Twips
from docx.text.paragraph import Paragraph

sys.path.insert(0, str(Path(__file__).resolve().parent))

import docstyle  # noqa: E402

FONT_TWINS = {
    "Arial": "Liberation Sans",
    "Times New Roman": "Liberation Serif",
    "Courier New": "Liberation Mono",
}
LETTER_REGIONS = frozenset(
    {"US", "CA", "MX", "PH", "CL", "CO", "VE", "CR", "DO", "GT", "PA", "PR", "BO", "SV", "HN", "NI"}
)
LETTER_LANGUAGES = frozenset({"en", "es", "fil", "tl"})
PAGE_SIZES_IN = {"letter": (8.5, 11.0), "a4": (8.27, 11.69)}
TEXT_COLOR = "1F1F1F"
MUTED_COLOR = "595959"
RULE_COLOR = "BFBFBF"
ZEBRA_FILL = "F2F2F2"
HEADING_SIZE_STEPS = {"Title": 15, "Heading 1": 5, "Heading 2": 2, "Heading 3": 0}
HEADING_SPACING_PT = {"Heading 1": (16, 6), "Heading 2": (12, 4), "Heading 3": (10, 2)}
TOC_MARK = "agi_toc"
TOC_BOOKMARK_FIRST_ID = 9100
TOC_BOOKMARK_NAME_BASE = 400000000
ALIGNMENTS = {
    "left": WD_ALIGN_PARAGRAPH.LEFT,
    "center": WD_ALIGN_PARAGRAPH.CENTER,
    "right": WD_ALIGN_PARAGRAPH.RIGHT,
    "justify": WD_ALIGN_PARAGRAPH.JUSTIFY,
}
COLUMN_ALIGNMENTS = {"l": "left", "c": "center", "r": "right"}
MARKUP = re.compile(r"\*\*(?!\s)(.+?)(?<!\s)\*\*|\*(?!\s)(.+?)(?<!\s)\*")


def page_for_locale(locale: str | None) -> str:
    if not locale:
        return "letter"
    parts = [part for part in re.split(r"[-_]", locale.strip()) if part]
    region = next((p.upper() for p in parts[1:] if len(p) == 2 and p.isalpha()), None)
    if region is not None:
        return "letter" if region in LETTER_REGIONS else "a4"
    return "letter" if parts[0].lower() in LETTER_LANGUAGES else "a4"


def language_tag(locale: str | None) -> str:
    if not locale:
        return "en-US"
    return locale.strip().replace("_", "-")


def text_width_in(doc) -> float:
    section = doc.sections[0]
    return (section.page_width - section.left_margin - section.right_margin) / 914400


def text_height_in(doc) -> float:
    section = doc.sections[0]
    return (section.page_height - section.top_margin - section.bottom_margin) / 914400


def _rgb(hex_color: str) -> RGBColor:
    return RGBColor.from_string(hex_color.upper())


def _set_fonts(element_owner, font: str) -> None:
    rfonts = element_owner.get_or_add_rFonts()
    for attribute in ("ascii", "hAnsi", "eastAsia", "cs"):
        rfonts.set(qn(f"w:{attribute}"), font)
    for attribute in list(rfonts.attrib):
        if attribute.endswith("Theme"):
            del rfonts.attrib[attribute]


def _strip_theme_fonts(doc) -> None:
    for rfonts in list(doc.styles.element.iter(qn("w:rFonts"))):
        for attribute in list(rfonts.attrib):
            if attribute.endswith("Theme"):
                del rfonts.attrib[attribute]
        if not rfonts.attrib:
            rfonts.getparent().remove(rfonts)


def _style_text(style, *, size=None, bold=None, italic=None, color=None) -> None:
    if size is not None:
        style.font.size = Pt(size)
    if bold is not None:
        style.font.bold = bold
    if italic is not None:
        style.font.italic = italic
    if color is not None:
        style.font.color.rgb = _rgb(color)


def _style_spacing(style, *, before=None, after=None, line=None, keep_next=None) -> None:
    pf = style.paragraph_format
    if before is not None:
        pf.space_before = Pt(before)
    if after is not None:
        pf.space_after = Pt(after)
    if line is not None:
        pf.line_spacing = line
    if keep_next is not None:
        pf.keep_with_next = keep_next
        pf.keep_together = keep_next


def _drop(parent, tag: str) -> None:
    for node in parent.findall(qn(tag)):
        parent.remove(node)


def _add_paragraph_style(doc, name: str, base: str = "Normal"):
    style = doc.styles.add_style(name, WD_STYLE_TYPE.PARAGRAPH)
    style.base_style = doc.styles[base]
    style.quick_style = True
    return style


def _configure_styles(doc, font: str, body_pt: float, accent: str, language: str) -> None:
    defaults = doc.styles.element.find(qn("w:docDefaults"))
    default_rpr = defaults.find(qn("w:rPrDefault")).find(qn("w:rPr"))
    for lang in default_rpr.findall(qn("w:lang")):
        default_rpr.remove(lang)
    lang = OxmlElement("w:lang")
    lang.set(qn("w:val"), language)
    lang.set(qn("w:eastAsia"), language)
    lang.set(qn("w:bidi"), "ar-SA")
    default_rpr.append(lang)

    normal = doc.styles["Normal"]
    _set_fonts(normal.element.get_or_add_rPr(), font)
    _style_text(normal, size=body_pt, color=TEXT_COLOR)
    _style_spacing(normal, before=0, after=6, line=1.15)
    normal.paragraph_format.widow_control = True
    _strip_theme_fonts(doc)

    title = doc.styles["Title"]
    _drop(title.element.get_or_add_pPr(), "w:pBdr")
    _drop(title.element.get_or_add_pPr(), "w:contextualSpacing")
    _style_text(title, size=body_pt + HEADING_SIZE_STEPS["Title"], bold=True, color=accent)
    _style_spacing(title, before=0, after=2, line=1.0, keep_next=True)

    subtitle = doc.styles["Subtitle"]
    _drop(subtitle.element.get_or_add_rPr(), "w:spacing")
    _style_text(subtitle, size=body_pt + 2, bold=False, italic=False, color=MUTED_COLOR)
    _style_spacing(subtitle, before=0, after=12, line=1.0, keep_next=True)
    subtitle.font.color.rgb = _rgb(MUTED_COLOR)

    for name, (before, after) in HEADING_SPACING_PT.items():
        style = doc.styles[name]
        _style_text(
            style, size=body_pt + HEADING_SIZE_STEPS[name], bold=True, italic=False, color=accent
        )
        _style_spacing(style, before=before, after=after, line=1.0, keep_next=True)

    caption = doc.styles["Caption"]
    _style_text(caption, size=body_pt - 2, bold=False, italic=True, color=MUTED_COLOR)
    _style_spacing(caption, before=3, after=10, line=1.0)

    for name in ("List Bullet", "List Bullet 2", "List Bullet 3"):
        _prepare_list_style(doc.styles[name])
    for name in ("List Number", "List Number 2", "List Number 3"):
        _prepare_list_style(doc.styles[name])

    width = text_width_in(doc)
    for name in ("Header", "Footer"):
        style = doc.styles[name]
        _style_text(style, size=body_pt - 2, color=MUTED_COLOR)
        _drop(style.element.get_or_add_pPr(), "w:tabs")
        style.paragraph_format.tab_stops.add_tab_stop(Inches(width), WD_TAB_ALIGNMENT.RIGHT)

    table_text = _add_paragraph_style(doc, "Table Text")
    _style_text(table_text, size=body_pt - 0.5)
    _style_spacing(table_text, before=0, after=0, line=1.0)
    letterhead = _add_paragraph_style(doc, "Letterhead")
    _style_text(letterhead, size=body_pt + 5, bold=True, color=TEXT_COLOR)
    _style_spacing(letterhead, before=0, after=2, line=1.0, keep_next=True)
    figure_value = _add_paragraph_style(doc, "Figure Value", "Table Text")
    _style_text(figure_value, size=body_pt + 9, bold=True, color=accent)
    _style_spacing(figure_value, before=6, after=0, line=1.0)
    table_header = _add_paragraph_style(doc, "Table Header", "Table Text")
    _style_text(table_header, bold=True, color="FFFFFF")

    link = doc.styles.add_style("Hyperlink", WD_STYLE_TYPE.CHARACTER)
    link.font.color.rgb = _rgb("0563C1")
    link.font.underline = True

    toc_heading = doc.styles["TOC Heading"]
    _style_text(toc_heading, size=body_pt + HEADING_SIZE_STEPS["Heading 1"], bold=True, color=accent)
    _style_spacing(toc_heading, before=0, after=8, line=1.0, keep_next=True)
    for level in (1, 2, 3):
        style = _add_paragraph_style(doc, f"toc {level}")
        _style_spacing(style, before=0, after=3, line=1.0)
        style.paragraph_format.left_indent = Inches(0.25 * (level - 1))
        style.paragraph_format.tab_stops.add_tab_stop(
            Inches(width), WD_TAB_ALIGNMENT.RIGHT, WD_TAB_LEADER.DOTS
        )


def _prepare_list_style(style) -> None:
    _drop(style.element.get_or_add_pPr(), "w:contextualSpacing")
    _style_spacing(style, before=0, after=3)


def _level_xml(level: int, kind: str, font: str) -> str:
    left = 720 + 540 * level
    if kind == "bullet":
        fmt, text = "bullet", ("•", "–", "•")[level]
        run_props = f'<w:rPr><w:rFonts w:ascii="{font}" w:hAnsi="{font}" w:cs="{font}" w:hint="default"/></w:rPr>'
    else:
        fmt, text = ("decimal", "lowerLetter", "lowerRoman")[level], f"%{level + 1}."
        run_props = ""
    return (
        f'<w:lvl w:ilvl="{level}"><w:start w:val="1"/><w:numFmt w:val="{fmt}"/>'
        f'<w:lvlText w:val="{text}"/><w:lvlJc w:val="left"/>'
        f'<w:pPr><w:ind w:left="{left}" w:hanging="360"/></w:pPr>{run_props}</w:lvl>'
    )


def _install_list_numbering(doc, font: str) -> None:
    numbering = doc.part.numbering_part.element
    abstract_ids = [int(e.get(qn("w:abstractNumId"))) for e in numbering.findall(qn("w:abstractNum"))]
    num_ids = [int(e.get(qn("w:numId"))) for e in numbering.findall(qn("w:num"))]
    bullet_abstract = max(abstract_ids, default=0) + 1
    number_abstract = bullet_abstract + 1
    bullet_num = max(num_ids, default=0) + 1
    number_num = bullet_num + 1
    first_num = numbering.find(qn("w:num"))
    for abstract_id, kind in ((bullet_abstract, "bullet"), (number_abstract, "number")):
        levels = "".join(_level_xml(level, kind, font) for level in range(3))
        element = parse_xml(
            f'<w:abstractNum {nsdecls("w")} w:abstractNumId="{abstract_id}">'
            f'<w:multiLevelType w:val="hybridMultilevel"/>{levels}</w:abstractNum>'
        )
        if first_num is not None:
            first_num.addprevious(element)
        else:
            numbering.append(element)
    for num_id, abstract_id in ((bullet_num, bullet_abstract), (number_num, number_abstract)):
        numbering.append(
            parse_xml(
                f'<w:num {nsdecls("w")} w:numId="{num_id}"><w:abstractNumId w:val="{abstract_id}"/></w:num>'
            )
        )
    for prefix, num_id in (("List Bullet", bullet_num), ("List Number", number_num)):
        for level, suffix in enumerate(("", " 2", " 3")):
            ppr = doc.styles[prefix + suffix].element.get_or_add_pPr()
            _drop(ppr, "w:numPr")
            num_pr = ppr.get_or_add_numPr()
            num_pr.get_or_add_ilvl().val = level
            num_pr.get_or_add_numId().val = num_id


def _set_compat_mode(doc) -> None:
    for setting in doc.settings.element.iter(qn("w:compatSetting")):
        if setting.get(qn("w:name")) == "compatibilityMode":
            setting.set(qn("w:val"), "15")


def new_document(
    locale: str | None = None,
    *,
    page: str | None = None,
    landscape: bool = False,
    font: str = "Arial",
    body_pt: float = 11,
    accent: str = "1F3864",
    margins_in: float = 1.0,
    title: str | None = None,
    author: str = "",
    palette=None,
):
    if font not in FONT_TWINS:
        raise ValueError(f"font must be one of {sorted(FONT_TWINS)}; got {font!r}")
    page = (page or page_for_locale(locale)).lower()
    if page not in PAGE_SIZES_IN:
        raise ValueError(f"page must be one of {sorted(PAGE_SIZES_IN)}; got {page!r}")
    if palette is not None:
        accent = docstyle.palette(palette)["accent"]
    doc = Document()
    width_in, height_in = PAGE_SIZES_IN[page]
    section = doc.sections[0]
    if landscape:
        section.orientation = WD_ORIENT.LANDSCAPE
        width_in, height_in = height_in, width_in
    section.page_width, section.page_height = Inches(width_in), Inches(height_in)
    for side in ("left_margin", "right_margin", "top_margin", "bottom_margin"):
        setattr(section, side, Inches(margins_in))
    section.header_distance = section.footer_distance = Inches(min(0.5, margins_in / 2))
    _configure_styles(doc, font, body_pt, accent, language_tag(locale))
    _install_list_numbering(doc, font)
    _set_compat_mode(doc)
    props = doc.core_properties
    props.title = title or ""
    props.author = author
    props.last_modified_by = author
    props.comments = ""
    return doc


def add_runs(paragraph, text: str):
    position = 0
    for match in MARKUP.finditer(text):
        if match.start() > position:
            paragraph.add_run(text[position : match.start()])
        if match.group(1) is not None:
            paragraph.add_run(match.group(1)).bold = True
        else:
            paragraph.add_run(match.group(2)).italic = True
        position = match.end()
    if position < len(text):
        paragraph.add_run(text[position:])
    return paragraph


def _last_block_is_table(doc) -> bool:
    body = doc.element.body
    blocks = [child for child in body if child.tag != qn("w:sectPr")]
    return bool(blocks) and blocks[-1].tag == qn("w:tbl")


def _new_paragraph(doc, style: str | None):
    after_table = _last_block_is_table(doc)
    paragraph = doc.add_paragraph(style=style)
    if after_table:
        current = paragraph.style.paragraph_format.space_before
        if current is None or current < Pt(8):
            paragraph.paragraph_format.space_before = Pt(8)
    return paragraph


def para(doc, text: str = "", *, style=None, align=None, keep_with_next=False, before=None, after=None):
    paragraph = _new_paragraph(doc, style)
    add_runs(paragraph, text)
    if align:
        paragraph.alignment = ALIGNMENTS[align]
    if keep_with_next:
        paragraph.paragraph_format.keep_with_next = True
    if before is not None:
        paragraph.paragraph_format.space_before = Pt(before)
    if after is not None:
        paragraph.paragraph_format.space_after = Pt(after)
    return paragraph


def title_block(doc, title: str, subtitle: str | None = None) -> None:
    para(doc, title, style="Title")
    if subtitle:
        para(doc, subtitle, style="Subtitle")


def heading(doc, text: str, level: int = 1, *, new_page: bool = False):
    if level not in (1, 2, 3):
        raise ValueError("heading level must be 1, 2 or 3")
    paragraph = _new_paragraph(doc, f"Heading {level}")
    paragraph.add_run(text)
    if new_page:
        paragraph.paragraph_format.page_break_before = True
    return paragraph


def _list_item(doc, text: str, style: str, num_id: int | None = None, level: int = 0):
    paragraph = _new_paragraph(doc, style)
    add_runs(paragraph, text)
    if num_id is not None:
        num_pr = paragraph._p.get_or_add_pPr().get_or_add_numPr()
        num_pr.get_or_add_ilvl().val = level
        num_pr.get_or_add_numId().val = num_id
    return paragraph


def _close_list(paragraphs) -> None:
    if paragraphs:
        paragraphs[-1].paragraph_format.space_after = Pt(6)


def bullets(doc, items, level: int = 1):
    if level not in (1, 2, 3):
        raise ValueError("bullet level must be 1, 2 or 3")
    created = []
    num_id = _style_num_id(doc, "List Bullet")
    for item in items:
        text, children = (item, ()) if isinstance(item, str) else item
        suffix = "" if level == 1 else f" {level}"
        created.append(_list_item(doc, text, f"List Bullet{suffix}", num_id, level - 1))
        if children:
            created.extend(bullets(doc, children, level + 1))
    if level == 1:
        _close_list(created)
    return created


def _style_num_id(doc, style_name: str) -> int:
    return doc.styles[style_name].element.pPr.numPr.numId.val


def _restart_num(doc, style_name: str) -> int:
    numbering = doc.part.numbering_part.element
    base = _style_num_id(doc, style_name)
    abstract = next(
        n.find(qn("w:abstractNumId")).get(qn("w:val"))
        for n in numbering.findall(qn("w:num"))
        if int(n.get(qn("w:numId"))) == base
    )
    new_id = max(int(n.get(qn("w:numId"))) for n in numbering.findall(qn("w:num"))) + 1
    overrides = "".join(
        f'<w:lvlOverride w:ilvl="{level}"><w:startOverride w:val="1"/></w:lvlOverride>'
        for level in range(3)
    )
    numbering.append(
        parse_xml(
            f'<w:num {nsdecls("w")} w:numId="{new_id}"><w:abstractNumId w:val="{abstract}"/>{overrides}</w:num>'
        )
    )
    return new_id


def numbered(doc, items, *, restart: bool = True):
    num_id = _restart_num(doc, "List Number") if restart else None
    created = []
    for item in items:
        text, children = (item, ()) if isinstance(item, str) else item
        created.append(_list_item(doc, text, "List Number", num_id, 0))
        for child in children:
            created.append(_list_item(doc, child, "List Number 2", num_id, 1))
    _close_list(created)
    return created


def rule(doc):
    paragraph = _new_paragraph(doc, None)
    paragraph.paragraph_format.space_after = Pt(6)
    border = parse_xml(
        f'<w:pBdr {nsdecls("w")}><w:bottom w:val="single" w:sz="6" w:space="1" w:color="{RULE_COLOR}"/></w:pBdr>'
    )
    paragraph._p.get_or_add_pPr().insert_element_before(
        border, "w:shd", "w:tabs", "w:suppressAutoHyphens", "w:spacing", "w:ind", "w:jc", "w:rPr"
    )
    return paragraph


def accent_color(doc) -> str:
    return str(doc.styles["Heading 1"].font.color.rgb)


def accent_rule(doc, *, weight_pt: float = 2.25, after: float = 10):
    paragraph = _new_paragraph(doc, None)
    paragraph.paragraph_format.space_before = Pt(0)
    paragraph.paragraph_format.space_after = Pt(after)
    paragraph.paragraph_format.line_spacing = Pt(4)
    border = parse_xml(
        f'<w:pBdr {nsdecls("w")}><w:bottom w:val="single" w:sz="{int(weight_pt * 8)}" w:space="1" '
        f'w:color="{accent_color(doc)}"/></w:pBdr>'
    )
    paragraph._p.get_or_add_pPr().insert_element_before(
        border, "w:shd", "w:tabs", "w:suppressAutoHyphens", "w:spacing", "w:ind", "w:jc", "w:rPr"
    )
    return paragraph


def info_box(doc, items, *, columns: int = 2, label_in: float = 1.15, fill: str | None = None):
    if not items:
        raise ValueError("info_box needs at least one (label, value) pair")
    rows = [items[i : i + columns] for i in range(0, len(items), columns)]
    tint = fill or docstyle.mix(accent_color(doc), "FFFFFF", docstyle.TINT_WEIGHT)
    value_in = text_width_in(doc) / columns - label_in
    weights = [label_in, value_in] * columns
    grid = table(doc, None, [["" for _ in weights] for _ in rows], weights, borders="none", keep_together=True)
    for row_index, pairs in enumerate(rows):
        for column in range(len(weights)):
            cell = grid.cell(row_index, column)
            _shade(cell, tint)
            paragraph = cell.paragraphs[0]
            paragraph.paragraph_format.space_before = Pt(3)
            paragraph.paragraph_format.space_after = Pt(3)
        for index, (label, value) in enumerate(pairs):
            label_cell, value_cell = grid.cell(row_index, index * 2), grid.cell(row_index, index * 2 + 1)
            label_cell.paragraphs[0].add_run(str(label)).bold = True
            paragraph = value_cell.paragraphs[0]
            if value:
                add_runs(paragraph, str(value))
            else:
                paragraph.paragraph_format.tab_stops.add_tab_stop(
                    Inches(max(value_in - 0.3, 0.5)), WD_TAB_ALIGNMENT.LEFT, WD_TAB_LEADER.LINES
                )
                paragraph.add_run("\t")
    return grid


def figures(doc, items):
    if not 1 <= len(items) <= 4:
        raise ValueError("figures takes one to four (value, label) pairs")
    grid = table(doc, None, [["" for _ in items]], borders="none", keep_together=True)
    tint = docstyle.mix(accent_color(doc), "FFFFFF", docstyle.TINT_WEIGHT)
    for index, (value, label) in enumerate(items):
        cell = grid.cell(0, index)
        _shade(cell, tint)
        top = cell.paragraphs[0]
        top.style = doc.styles["Figure Value"]
        top.add_run(str(value))
        below = cell.add_paragraph(style="Table Text")
        below.paragraph_format.space_after = Pt(6)
        add_runs(below, str(label))
    return grid


def fill_line(doc, label: str, *, to_in: float | None = None):
    paragraph = _new_paragraph(doc, None)
    paragraph.paragraph_format.tab_stops.add_tab_stop(
        Inches(to_in or text_width_in(doc)), WD_TAB_ALIGNMENT.LEFT, WD_TAB_LEADER.LINES
    )
    add_runs(paragraph, label)
    paragraph.add_run("\t")
    return paragraph


def split_line(doc, left: str, right: str, *, style=None):
    paragraph = _new_paragraph(doc, style)
    paragraph.paragraph_format.tab_stops.add_tab_stop(Inches(text_width_in(doc)), WD_TAB_ALIGNMENT.RIGHT)
    add_runs(paragraph, left)
    paragraph.add_run("\t")
    add_runs(paragraph, right)
    return paragraph


def hyperlink(paragraph, text: str, url: str):
    relationship = paragraph.part.relate_to(url, RT.HYPERLINK, is_external=True)
    element = parse_xml(
        f'<w:hyperlink {nsdecls("w", "r")} r:id="{relationship}"><w:r><w:rPr><w:rStyle w:val="Hyperlink"/></w:rPr>'
        f"<w:t xml:space=\"preserve\">{_xml_escape(text)}</w:t></w:r></w:hyperlink>"
    )
    paragraph._p.append(element)
    return paragraph


def _xml_escape(text: str) -> str:
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _field_run(paragraph, kind: str):
    run = paragraph.add_run()
    mark = OxmlElement("w:fldChar")
    mark.set(qn("w:fldCharType"), kind)
    run._r.append(mark)
    return run


def add_field(paragraph, instruction: str, cached: str = "1"):
    _field_run(paragraph, "begin")
    code = paragraph.add_run()
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = f" {instruction} "
    code._r.append(instr)
    _field_run(paragraph, "separate")
    result = paragraph.add_run(cached)
    _field_run(paragraph, "end")
    return result


def _fit_picture(doc, path: str, width_in: float | None, max_height_in: float | None):
    image = DocxImage.from_file(path)
    natural = image.px_width / (image.horz_dpi or 96)
    width = min(width_in or natural, text_width_in(doc))
    ratio = image.px_height / image.px_width
    limit = max_height_in or 0.55 * text_height_in(doc)
    if width * ratio > limit:
        width = limit / ratio
    return width


def image(doc, path: str, *, alt: str, width_in=None, caption=None, align="center", max_height_in=None):
    if not alt.strip():
        raise ValueError("alt text is required")
    width = _fit_picture(doc, path, width_in, max_height_in)
    paragraph = _new_paragraph(doc, None)
    paragraph.alignment = ALIGNMENTS[align]
    paragraph.paragraph_format.keep_with_next = bool(caption)
    shape = paragraph.add_run().add_picture(path, width=Inches(width))
    shape._inline.docPr.set("descr", alt)
    shape._inline.docPr.set("title", alt[:80])
    if caption:
        figure = len(doc.element.body.xpath('.//w:instrText[contains(., "SEQ Figure")]')) + 1
        text = para(doc, "Figure ", style="Caption", align=align)
        add_field(text, r"SEQ Figure \* ARABIC", str(figure))
        text.add_run(f". {caption}")
    return paragraph


def _shade(cell, fill: str) -> None:
    properties = cell._tc.get_or_add_tcPr()
    for old in properties.findall(qn("w:shd")):
        properties.remove(old)
    shade = OxmlElement("w:shd")
    shade.set(qn("w:val"), "clear")
    shade.set(qn("w:color"), "auto")
    shade.set(qn("w:fill"), fill)
    width = properties.find(qn("w:tcW"))
    if width is not None:
        width.addnext(shade)
    else:
        properties.insert(0, shade)


def _table_properties(total_twips: int, borders: str):
    edges = {
        "grid": ("top", "left", "bottom", "right", "insideH", "insideV"),
        "rows": ("top", "bottom", "insideH"),
        "none": (),
    }[borders]
    border_xml = "".join(
        f'<w:{edge} w:val="single" w:sz="4" w:space="0" w:color="{RULE_COLOR}"/>' for edge in edges
    )
    border_block = f"<w:tblBorders>{border_xml}</w:tblBorders>" if edges else ""
    return parse_xml(
        f'<w:tblPr {nsdecls("w")}><w:tblW w:w="{total_twips}" w:type="dxa"/>{border_block}'
        '<w:tblLayout w:type="fixed"/>'
        '<w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="100" w:type="dxa"/>'
        '<w:bottom w:w="60" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar>'
        '<w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/>'
        "</w:tblPr>"
    )


def table(
    doc,
    header,
    rows,
    widths_in=None,
    *,
    align=None,
    borders: str = "grid",
    bold_first_col: bool = False,
    zebra: bool = False,
    header_fill: str | None = None,
    row_height_in: float | None = None,
    keep_together: bool | None = None,
):
    if borders not in ("grid", "rows", "none"):
        raise ValueError("borders must be grid, rows or none")
    rows = [list(row) for row in rows]
    columns = len(header) if header else len(rows[0])
    if any(len(row) != columns for row in rows):
        raise ValueError("every row must have the same number of cells as the header")
    available = text_width_in(doc)
    weights = list(widths_in) if widths_in else [1] * columns
    if len(weights) != columns:
        raise ValueError("widths_in needs one value per column")
    widths = [available * w / sum(weights) for w in weights]
    twips = [round(w * 1440) for w in widths]
    all_rows = ([list(header)] if header else []) + rows
    fill = header_fill or doc.styles["Heading 1"].font.color.rgb.__str__()
    if _last_block_is_table(doc):
        raise ValueError("two tables in a row merge into one in Word; put a heading or paragraph between them")
    grid = doc.add_table(rows=len(all_rows), cols=columns)
    element = grid._tbl
    element.remove(element.tblPr)
    element.insert(0, _table_properties(sum(twips), borders))
    for column, twip in zip(element.tblGrid.findall(qn("w:gridCol")), twips):
        column.set(qn("w:w"), str(twip))
    if keep_together is None:
        keep_together = len(all_rows) <= 15
    last = len(all_rows) - 1
    for index, values in enumerate(all_rows):
        is_header = bool(header) and index == 0
        row = grid.rows[index]
        properties = row._tr.get_or_add_trPr()
        properties.append(OxmlElement("w:cantSplit"))
        if is_header:
            properties.append(OxmlElement("w:tblHeader"))
        if row_height_in and not is_header:
            row.height = Inches(row_height_in)
        for column, value in enumerate(values):
            cell = row.cells[column]
            cell.width = Twips(twips[column])
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            paragraph = cell.paragraphs[0]
            paragraph.style = doc.styles["Table Header" if is_header else "Table Text"]
            add_runs(paragraph, str(value))
            if align:
                paragraph.alignment = ALIGNMENTS[COLUMN_ALIGNMENTS[align[column]]]
            if bold_first_col and column == 0 and not is_header:
                for run in paragraph.runs:
                    run.bold = True
            if is_header:
                _shade(cell, fill)
            elif zebra and (index - (1 if header else 0)) % 2 == 1:
                _shade(cell, ZEBRA_FILL)
            if is_header or (keep_together and index < last):
                paragraph.paragraph_format.keep_with_next = True
    return grid


def header_footer(doc, *, header=None, footer=None, page_numbers=None, skip_first_page=False):
    if page_numbers not in (None, "number", "page_of"):
        raise ValueError("page_numbers must be None, 'number' or 'page_of'")
    section = doc.sections[0]
    section.different_first_page_header_footer = skip_first_page
    if header:
        left, right = (header, "") if isinstance(header, str) else header
        target = section.header
        target.is_linked_to_previous = False
        paragraph = target.paragraphs[0]
        paragraph.style = doc.styles["Header"]
        paragraph.add_run(left)
        if right:
            paragraph.add_run("\t")
            paragraph.add_run(right)
    if footer or page_numbers:
        target = section.footer
        target.is_linked_to_previous = False
        paragraph = target.paragraphs[0]
        paragraph.style = doc.styles["Footer"]
        if footer:
            paragraph.add_run(footer)
        if page_numbers:
            if footer:
                paragraph.add_run("\t")
            else:
                paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
                paragraph.paragraph_format.tab_stops.clear_all()
            if page_numbers == "page_of":
                paragraph.add_run("Page ")
                add_field(paragraph, "PAGE", "1")
                paragraph.add_run(" of ")
                add_field(paragraph, "NUMPAGES", "1")
            else:
                add_field(paragraph, "PAGE", "1")


def toc(doc, *, levels: int = 3, title: str = "Contents"):
    if levels not in (1, 2, 3):
        raise ValueError("levels must be 1, 2 or 3")
    para(doc, title, style="TOC Heading")
    anchor = para(doc, "")
    start = OxmlElement("w:bookmarkStart")
    start.set(qn("w:id"), "9001")
    start.set(qn("w:name"), f"{TOC_MARK}_{levels}")
    end = OxmlElement("w:bookmarkEnd")
    end.set(qn("w:id"), "9001")
    anchor._p.append(start)
    anchor._p.append(end)
    return anchor


def _toc_anchor(doc):
    for bookmark in doc.element.body.iter(qn("w:bookmarkStart")):
        name = bookmark.get(qn("w:name")) or ""
        if name.startswith(f"{TOC_MARK}_"):
            return bookmark.getparent(), int(name.rsplit("_", 1)[1])
    return None, 0


def _toc_headings(doc, levels: int = 3):
    found = []
    for paragraph in doc.paragraphs:
        name = paragraph.style.name
        if name.startswith("Heading ") and name[-1].isdigit() and int(name[-1]) <= levels:
            if paragraph.text.strip():
                found.append((int(name[-1]), paragraph.text.strip(), paragraph))
    return found


def document_headings(doc, levels: int = 3):
    return [(level, text) for level, text, _ in _toc_headings(doc, levels)]


def _bookmark_heading(paragraph, bookmark_id: int, name: str) -> None:
    start = OxmlElement("w:bookmarkStart")
    start.set(qn("w:id"), str(bookmark_id))
    start.set(qn("w:name"), name)
    end = OxmlElement("w:bookmarkEnd")
    end.set(qn("w:id"), str(bookmark_id))
    properties = paragraph._p.pPr
    if properties is None:
        paragraph._p.insert(0, start)
    else:
        properties.addnext(start)
    paragraph._p.append(end)


def _field_xml(kind: str) -> str:
    return f'<w:r><w:fldChar w:fldCharType="{kind}"/></w:r>'


def _write_toc(doc, anchor, levels: int) -> list:
    """Replace the anchor with a Word TOC field whose entries link to their headings.

    Each entry is a hyperlink to a bookmark on its heading, with a PAGEREF field for the page
    number, as Word writes it, so Ctrl+click jumps and F9 rebuilds the whole list. Returns the
    page number text of each entry, in order, for `save` to fill from the render.
    """
    headings = _toc_headings(doc, levels)
    if not headings:
        raise ValueError("toc() needs at least one Heading 1-3 paragraph")
    taken = {int(mark.get(qn("w:id"))) for mark in doc.element.body.iter(qn("w:bookmarkStart"))}
    parent = anchor.getparent()
    page_numbers = []
    for index, (level, text, heading_paragraph) in enumerate(headings):
        bookmark_id = TOC_BOOKMARK_FIRST_ID + index
        while bookmark_id in taken:
            bookmark_id += 1
        taken.add(bookmark_id)
        name = f"_Toc{TOC_BOOKMARK_NAME_BASE + bookmark_id}"
        _bookmark_heading(heading_paragraph, bookmark_id, name)
        opening = ""
        if index == 0:
            opening = (
                _field_xml("begin")
                + f'<w:r><w:instrText xml:space="preserve"> TOC \\o "1-{levels}" \\h \\z \\u </w:instrText></w:r>'
                + _field_xml("separate")
            )
        closing = _field_xml("end") if index == len(headings) - 1 else ""
        entry = parse_xml(
            f'<w:p {nsdecls("w")}><w:pPr><w:pStyle w:val="toc{level}"/></w:pPr>{opening}'
            f'<w:hyperlink w:anchor="{name}" w:history="1">'
            f'<w:r><w:t xml:space="preserve">{_xml_escape(text)}</w:t></w:r><w:r><w:tab/></w:r>'
            f'{_field_xml("begin")}<w:r><w:instrText xml:space="preserve"> PAGEREF {name} \\h </w:instrText></w:r>'
            f'{_field_xml("separate")}<w:r><w:t></w:t></w:r>{_field_xml("end")}'
            f"</w:hyperlink>{closing}</w:p>"
        )
        anchor.addprevious(entry)
        page_numbers.append(entry.xpath(".//w:hyperlink/w:r/w:t")[-1])
    parent.remove(anchor)
    return page_numbers


def _render_module():
    here = str(Path(__file__).resolve().parent)
    if here not in sys.path:
        sys.path.insert(0, here)
    import render_pages

    return render_pages


def _heading_line_pages(pdf_path: str, text: str) -> list[int]:
    needle = re.sub(r"\s+", " ", text).strip()
    pattern = re.compile(rf"^{re.escape(needle)}(?:[\s.\u00b7\u2026]+\d*)?$")
    pages = []
    for number, page in enumerate(_render_module().pdf_page_texts(pdf_path), start=1):
        for line in page.splitlines():
            if pattern.match(re.sub(r"\s+", " ", line).strip()):
                pages.append(number)
    return pages


def _toc_page_numbers(doc, pdf_path: str, headings) -> list:
    totals: dict[str, int] = {}
    for _, text in headings:
        totals[text] = totals.get(text, 0) + 1
    seen: dict[str, int] = {}
    numbers = []
    for _, text in headings:
        occurrence = seen.get(text, 0)
        seen[text] = occurrence + 1
        matches = _heading_line_pages(pdf_path, text)
        index = totals[text] + occurrence
        numbers.append(str(matches[index]) if index < len(matches) else "")
    return numbers


def save(doc, path: str, *, to_pdf=None) -> str:
    destination = Path(path)
    if destination.suffix.lower() != ".docx":
        raise ValueError("output path must end in .docx")
    destination.parent.mkdir(parents=True, exist_ok=True)
    anchor, levels = _toc_anchor(doc)
    entries = _write_toc(doc, anchor, levels) if anchor is not None else []
    doc.save(str(destination))
    if entries:
        if to_pdf is None:
            render_pdf = _render_module().render_pdf
            work_dir = str(destination.parent / ".render")

            def to_pdf(docx_path):
                return render_pdf(docx_path, work_dir)

        try:
            pdf = to_pdf(str(destination))
            numbers = _toc_page_numbers(doc, pdf, document_headings(doc, levels))
        except Exception as error:
            print(f"toc page numbers not filled: {error}", file=sys.stderr)
            numbers = []
        for page_number, number in zip(entries, numbers):
            page_number.text = number
        if numbers:
            doc.save(str(destination))
    Document(str(destination))
    return str(destination)
