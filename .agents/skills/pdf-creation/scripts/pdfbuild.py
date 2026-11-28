import datetime
import re
import shutil
import sys
import unicodedata
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from docx import Document
from docx.enum.section import WD_ORIENT
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK, WD_TAB_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Emu, Inches, Pt, RGBColor

import docstyle
import localefmt
import pdftools

PRINT_DPI = 300
MIN_IMAGE_DPI = 150
MIN_BODY_POINTS = 9.0
LABEL_MIN_POINTS = 9.5
LABEL_TRACKING = 0.6
LINE_SPACING = 1.2
FIT_SCALES = (1.0, 0.95, 0.9, 0.85)
ALIGNMENTS = {
    "l": WD_ALIGN_PARAGRAPH.LEFT,
    "left": WD_ALIGN_PARAGRAPH.LEFT,
    "r": WD_ALIGN_PARAGRAPH.RIGHT,
    "right": WD_ALIGN_PARAGRAPH.RIGHT,
    "c": WD_ALIGN_PARAGRAPH.CENTER,
    "center": WD_ALIGN_PARAGRAPH.CENTER,
}
VERTICAL = {
    "t": WD_CELL_VERTICAL_ALIGNMENT.TOP,
    "c": WD_CELL_VERTICAL_ALIGNMENT.CENTER,
    "b": WD_CELL_VERTICAL_ALIGNMENT.BOTTOM,
}
INLINE_TOKENS = re.compile(r"(\*\*.+?\*\*|\[[^\[\]]+\])")

LATIN_FONTS = ("Liberation Sans", "DejaVu Sans", "Noto Sans")
SERIF_FONTS = ("Liberation Serif", "DejaVu Serif", "Noto Serif")
SCRIPT_RANGES = {
    "devanagari": ((0x0900, 0x097F),),
    "bengali": ((0x0980, 0x09FF),),
    "gurmukhi": ((0x0A00, 0x0A7F),),
    "gujarati": ((0x0A80, 0x0AFF),),
    "tamil": ((0x0B80, 0x0BFF),),
    "telugu": ((0x0C00, 0x0C7F),),
    "kannada": ((0x0C80, 0x0CFF),),
    "malayalam": ((0x0D00, 0x0D7F),),
    "thai": ((0x0E00, 0x0E7F),),
    "hebrew": ((0x0590, 0x05FF),),
    "arabic": ((0x0600, 0x06FF), (0x0750, 0x077F), (0xFB50, 0xFDFF), (0xFE70, 0xFEFF)),
    "cjk": ((0x3040, 0x30FF), (0x3400, 0x4DBF), (0x4E00, 0x9FFF), (0xAC00, 0xD7AF)),
}
SCRIPT_FONTS = {
    "devanagari": ("Noto Sans Devanagari", "Noto Serif Devanagari"),
    "bengali": ("Noto Sans Bengali",),
    "gurmukhi": ("Noto Sans Gurmukhi",),
    "gujarati": ("Noto Sans Gujarati",),
    "tamil": ("Noto Sans Tamil",),
    "telugu": ("Noto Sans Telugu",),
    "kannada": ("Noto Sans Kannada",),
    "malayalam": ("Noto Sans Malayalam",),
    "thai": ("Noto Sans Thai",),
    "hebrew": ("Noto Sans Hebrew", "DejaVu Sans"),
    "arabic": ("Noto Sans Arabic", "Noto Naskh Arabic", "DejaVu Sans"),
    "cjk": ("Noto Sans CJK SC", "Noto Sans CJK JP", "Noto Sans SC", "Noto Sans JP"),
}
RIGHT_TO_LEFT = frozenset({"arabic", "hebrew"})
COMPLEX_SCRIPTS = frozenset(SCRIPT_RANGES) - {"cjk"}


class Theme:
    def __init__(self, palette=None):
        colours = docstyle.palette(palette)
        self.name = colours["name"]
        self.ink = colours["ink"]
        self.muted = colours["muted"]
        self.rule = colours["rule"]
        self.accent = colours["accent"]
        self.tint = colours["tint"]
        self.header_fill = colours["accent"]
        self.header_ink = colours["white"]


def type_scale(base=10.5, ratio=1.25):
    def step(power):
        return round(base * ratio**power * 2) / 2

    return {
        "caption": step(-1),
        "body": base,
        "h3": step(1),
        "h2": step(2),
        "h1": step(3),
        "display": step(4),
    }


def script_of(char):
    code = ord(char)
    for script, spans in SCRIPT_RANGES.items():
        if any(low <= code <= high for low, high in spans):
            return script
    return "latin"


def segments(text):
    out = []
    for char in text:
        category = unicodedata.category(char)
        neutral = category[0] in "ZNPS" or char in "\t\n"
        script = None if neutral else script_of(char)
        if out and (script is None or out[-1][0] == script):
            out[-1][1].append(char)
        elif script is None:
            out.append(["latin", [char]])
        elif out and out[-1][0] == "latin" and all(unicodedata.category(c)[0] in "ZNPS" for c in out[-1][1]):
            out[-1][0] = script
            out[-1][1].append(char)
        else:
            out.append([script, [char]])
    return [(script, "".join(chars)) for script, chars in out]


def pick_font(script, installed, serif=False, preferred=None):
    if script == "latin":
        candidates = ((preferred,) if preferred else ()) + (SERIF_FONTS if serif else LATIN_FONTS) + LATIN_FONTS
    else:
        candidates = SCRIPT_FONTS[script]
    for family in candidates:
        if family in installed:
            return family, None
    fallback = next((f for f in LATIN_FONTS if f in installed), LATIN_FONTS[0])
    return fallback, f"no installed font covers {script} text; it may print as empty boxes"


def hex_color(value):
    return RGBColor.from_string(value.upper().lstrip("#"))


PPR_ORDER = (
    "pStyle keepNext keepLines pageBreakBefore framePr widowControl numPr suppressLineNumbers pBdr shd tabs "
    "suppressAutoHyphens kinsoku wordWrap overflowPunct topLinePunct autoSpaceDE autoSpaceDN bidi adjustRightInd "
    "snapToGrid spacing ind contextualSpacing mirrorIndents suppressOverlap jc textDirection textAlignment "
    "textboxTightWrap outlineLvl divId cnfStyle rPr sectPr pPrChange"
).split()
TCPR_ORDER = "cnfStyle tcW gridSpan hMerge vMerge tcBorders shd noWrap tcMar textDirection tcFitText vAlign hideMark".split()
TBLPR_ORDER = (
    "tblStyle tblpPr tblOverlap bidiVisual tblStyleRowBandSize tblStyleColBandSize tblW jc tblCellSpacing tblInd "
    "tblBorders shd tblLayout tblCellMar tblLook tblCaption tblDescription"
).split()


def _sort_children(element, order):
    rank = {qn(f"w:{name}"): index for index, name in enumerate(order)}
    children = sorted(list(element), key=lambda child: rank.get(child.tag, len(order)))
    for child in children:
        element.remove(child)
    for child in children:
        element.append(child)


def _make_rtl(paragraph):
    properties = paragraph._p.get_or_add_pPr()
    if properties.find(qn("w:bidi")) is None:
        properties.append(OxmlElement("w:bidi"))
        paragraph.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.LEFT
        _sort_children(properties, PPR_ORDER)


def _shade(cell, fill):
    properties = cell._tc.get_or_add_tcPr()
    for old in properties.findall(qn("w:shd")):
        properties.remove(old)
    shade = OxmlElement("w:shd")
    shade.set(qn("w:val"), "clear")
    shade.set(qn("w:color"), "auto")
    shade.set(qn("w:fill"), fill)
    properties.append(shade)
    _sort_children(properties, TCPR_ORDER)


def _borders(cell, **edges):
    properties = cell._tc.get_or_add_tcPr()
    for old in properties.findall(qn("w:tcBorders")):
        properties.remove(old)
    element = OxmlElement("w:tcBorders")
    for edge in ("top", "left", "bottom", "right"):
        spec = edges.get(edge)
        node = OxmlElement(f"w:{edge}")
        if spec:
            node.set(qn("w:val"), "single")
            node.set(qn("w:sz"), str(spec[0]))
            node.set(qn("w:space"), "0")
            node.set(qn("w:color"), spec[1])
        else:
            node.set(qn("w:val"), "nil")
        element.append(node)
    properties.append(element)
    _sort_children(properties, TCPR_ORDER)


def _table_properties(table, widths_emu, cell_margin_twips, pad_twips=50):
    properties = table._tbl.tblPr
    for tag in ("w:tblW", "w:tblLayout", "w:tblCellMar", "w:tblBorders", "w:tblInd"):
        for old in properties.findall(qn(tag)):
            properties.remove(old)
    indent = OxmlElement("w:tblInd")
    indent.set(qn("w:w"), str(cell_margin_twips))
    indent.set(qn("w:type"), "dxa")
    properties.append(indent)
    total = OxmlElement("w:tblW")
    total.set(qn("w:w"), str(int(sum(widths_emu) / 635)))
    total.set(qn("w:type"), "dxa")
    properties.append(total)
    layout = OxmlElement("w:tblLayout")
    layout.set(qn("w:type"), "fixed")
    properties.append(layout)
    margins = OxmlElement("w:tblCellMar")
    for edge, value in (("top", pad_twips), ("left", cell_margin_twips), ("bottom", pad_twips), ("right", cell_margin_twips)):
        node = OxmlElement(f"w:{edge}")
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")
        margins.append(node)
    properties.append(margins)
    none = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        node = OxmlElement(f"w:{edge}")
        node.set(qn("w:val"), "nil")
        none.append(node)
    properties.append(none)
    _sort_children(properties, TBLPR_ORDER)


def _bottom_border(paragraph, color, weight_pt):
    properties = paragraph._p.get_or_add_pPr()
    for old in properties.findall(qn("w:pBdr")):
        properties.remove(old)
    border = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), str(max(2, int(weight_pt * 8))))
    bottom.set(qn("w:space"), "1")
    bottom.set(qn("w:color"), color)
    border.append(bottom)
    properties.append(border)
    _sort_children(properties, PPR_ORDER)


def _row_flags(row, header=False):
    properties = row._tr.get_or_add_trPr()
    properties.append(OxmlElement("w:cantSplit"))
    if header:
        properties.append(OxmlElement("w:tblHeader"))


def _add_field(paragraph, instruction):
    for kind, text in (("begin", None), (None, instruction), ("separate", None), (None, "1"), ("end", None)):
        run = paragraph.add_run()
        if kind:
            node = OxmlElement("w:fldChar")
            node.set(qn("w:fldCharType"), kind)
        elif text == instruction:
            node = OxmlElement("w:instrText")
            node.set(qn("xml:space"), "preserve")
            node.text = f" {instruction} "
        else:
            node = OxmlElement("w:t")
            node.text = text
        run._r.append(node)


def _style_fonts(style, family):
    properties = style.element.get_or_add_rPr()
    fonts = properties.find(qn("w:rFonts"))
    if fonts is None:
        fonts = OxmlElement("w:rFonts")
        properties.insert(0, fonts)
    for attribute in list(fonts.attrib):
        fonts.attrib.pop(attribute)
    for attribute in ("ascii", "hAnsi", "eastAsia", "cs"):
        fonts.set(qn(f"w:{attribute}"), family)


class Doc:
    def __init__(
        self,
        title,
        locale=None,
        currency=None,
        size=None,
        margins_in=1.0,
        base_pt=10.5,
        scale=1.0,
        serif=False,
        family=None,
        author="",
        subject="",
        theme=None,
        palette=None,
        workdir=None,
        installed_fonts=None,
    ):
        if not title or not title.strip():
            raise ValueError("a document title is required")
        self.locale = localefmt.normalize_locale(locale)
        self.currency = currency
        self.theme = theme or Theme(palette)
        self.scale = scale
        self.base_pt = round(base_pt * scale * 2) / 2
        if self.base_pt < MIN_BODY_POINTS:
            raise ValueError(f"body text below {MIN_BODY_POINTS} pt is too small to read; shorten the content")
        self.unit = 3.0 * scale
        self.sizes = type_scale(self.base_pt)
        self.serif = serif
        self.family = family
        self.installed = set(installed_fonts) if installed_fonts is not None else pdftools.installed_font_families()
        self.warnings = []
        self.placeholders = []
        self.workdir = Path(workdir) if workdir else pdftools.work_dir("pdfbuild-")
        self.workdir.mkdir(parents=True, exist_ok=True)
        self.doc = Document()
        width_in, height_in = size or localefmt.page_size_for(locale, currency)
        section = self.doc.sections[0]
        section.orientation = WD_ORIENT.LANDSCAPE if width_in > height_in else WD_ORIENT.PORTRAIT
        section.page_width = Inches(width_in)
        section.page_height = Inches(height_in)
        for edge in ("left_margin", "right_margin", "top_margin", "bottom_margin"):
            setattr(section, edge, Inches(margins_in))
        self.page_in = (width_in, height_in)
        self.text_width_in = width_in - 2 * margins_in
        self._set_properties(title.strip(), author, subject)
        self._set_language()
        self._set_styles()

    def _latin_family(self):
        family, warning = pick_font("latin", self.installed, self.serif, self.family)
        if warning or family not in self.installed:
            self.warnings.append("no preferred Latin font is installed; the PDF will use the converter's default")
        return family

    def _set_properties(self, title, author, subject):
        core = self.doc.core_properties
        core.title = title
        core.author = author
        core.last_modified_by = author
        core.subject = subject
        core.comments = ""
        core.keywords = ""
        core.category = ""
        now = datetime.datetime.now()
        core.created = now
        core.modified = now

    def _set_language(self):
        defaults = self.doc.styles.element.find(qn("w:docDefaults"))
        properties = defaults.find(qn("w:rPrDefault")).find(qn("w:rPr"))
        for old in properties.findall(qn("w:lang")):
            properties.remove(old)
        lang = OxmlElement("w:lang")
        lang.set(qn("w:val"), self.locale)
        lang.set(qn("w:eastAsia"), self.locale)
        lang.set(qn("w:bidi"), "ar-SA")
        properties.append(lang)

    def _set_styles(self):
        family = self._latin_family()
        self.latin = family
        styles = self.doc.styles
        specs = {
            "Normal": (self.sizes["body"], False, self.theme.ink),
            "Heading 1": (self.sizes["h1"], True, self.theme.ink),
            "Heading 2": (self.sizes["h2"], True, self.theme.ink),
            "Heading 3": (self.sizes["h3"], True, self.theme.ink),
            "List Bullet": (self.sizes["body"], False, self.theme.ink),
            "Footer": (self.sizes["caption"], False, self.theme.muted),
        }
        for name, (size, bold, color) in specs.items():
            style = styles[name]
            _style_fonts(style, family)
            style.font.size = Pt(size)
            style.font.bold = bold
            style.font.italic = False
            style.font.color.rgb = hex_color(color)
        normal = styles["Normal"].paragraph_format
        normal.space_before = Pt(0)
        normal.space_after = Pt(2 * self.unit)
        normal.line_spacing = LINE_SPACING
        for level, (before, after) in {1: (0, 2), 2: (6, 2), 3: (4, 1)}.items():
            fmt = styles[f"Heading {level}"].paragraph_format
            fmt.space_before = Pt(before * self.unit)
            fmt.space_after = Pt(after * self.unit)
            fmt.keep_with_next = True
            fmt.line_spacing = 1.1
        styles["List Bullet"].paragraph_format.space_after = Pt(self.unit)

    def placeholder(self, label):
        text = f"[{label}]"
        if text not in self.placeholders:
            self.placeholders.append(text)
        return text

    def _font_for(self, script):
        if script == "latin":
            return self.latin
        family, warning = pick_font(script, self.installed, self.serif)
        if warning and warning not in self.warnings:
            self.warnings.append(warning)
        return family

    def _style_run(self, run, text, script, size, bold, italic, color, tracking=0):
        family = self._font_for(script)
        properties = run._r.get_or_add_rPr()
        fonts = properties.find(qn("w:rFonts"))
        if fonts is None:
            fonts = OxmlElement("w:rFonts")
            properties.insert(0, fonts)
        for attribute in ("ascii", "hAnsi", "eastAsia", "cs"):
            fonts.set(qn(f"w:{attribute}"), family)
        if script in RIGHT_TO_LEFT:
            properties.append(OxmlElement("w:rtl"))
        if script in COMPLEX_SCRIPTS:
            if bold:
                properties.append(OxmlElement("w:bCs"))
            size_cs = OxmlElement("w:szCs")
            size_cs.set(qn("w:val"), str(int(size * 2)))
            properties.append(size_cs)
        run.font.size = Pt(size)
        run.font.bold = bold
        run.font.italic = italic
        run.font.color.rgb = hex_color(color)
        if tracking:
            spacing = OxmlElement("w:spacing")
            spacing.set(qn("w:val"), str(int(tracking * 20)))
            properties.append(spacing)

    def _runs(self, paragraph, text, size, bold=False, italic=False, color=None, tracking=0):
        color = color or self.theme.ink
        for token in [t for t in INLINE_TOKENS.split(text) if t]:
            tone, weight, slant = color, bold, italic
            if token.startswith("**") and token.endswith("**") and len(token) > 4:
                token, weight = token[2:-2], True
            elif token in self.placeholders:
                tone, slant = self.theme.muted, True
            for script, piece in segments(token):
                run = paragraph.add_run(piece)
                self._style_run(run, piece, script, size, weight, slant, tone, tracking)
                if script in RIGHT_TO_LEFT:
                    _make_rtl(paragraph)

    def para(
        self,
        text="",
        size=None,
        bold=False,
        italic=False,
        color=None,
        align="l",
        after=None,
        before=None,
        keep_with_next=False,
        tracking=0,
        line_spacing=None,
        family=None,
    ):
        paragraph = self.doc.add_paragraph()
        paragraph.alignment = ALIGNMENTS[align]
        if after is not None:
            paragraph.paragraph_format.space_after = Pt(after)
        if before is not None:
            paragraph.paragraph_format.space_before = Pt(before)
        if line_spacing is not None:
            paragraph.paragraph_format.line_spacing = line_spacing
        paragraph.paragraph_format.keep_with_next = keep_with_next
        self._runs(paragraph, text, size or self.sizes["body"], bold, italic, color, tracking)
        if family:
            self._set_family(paragraph, family)
        return paragraph

    def _set_family(self, paragraph, family):
        for run in paragraph.runs:
            fonts = run._r.get_or_add_rPr().find(qn("w:rFonts"))
            for attribute in ("ascii", "hAnsi"):
                fonts.set(qn(f"w:{attribute}"), family)

    @property
    def label_pt(self):
        return max(LABEL_MIN_POINTS, round(self.base_pt * 0.86 * 2) / 2)

    def label(self, text, align="l", after=2, color=None, before=None):
        return self.para(
            text.upper(),
            size=self.label_pt,
            bold=True,
            color=color or self.theme.muted,
            align=align,
            after=after,
            before=before,
            keep_with_next=True,
            tracking=LABEL_TRACKING,
        )

    def heading(self, text, level=1, size=None):
        paragraph = self.doc.add_paragraph(style=f"Heading {level}")
        self._runs(paragraph, text, size or self.sizes[f"h{level}"], bold=True)
        return paragraph

    def title(self, text, size=None):
        return self.heading(text, 1, size or self.sizes["display"])

    def bullets(self, items):
        for item in items:
            paragraph = self.doc.add_paragraph(style="List Bullet")
            self._runs(paragraph, item, self.sizes["body"])

    def numbered(self, items):
        indent = Inches(0.3)
        for number, item in enumerate(items, start=1):
            paragraph = self.doc.add_paragraph()
            paragraph.paragraph_format.left_indent = indent
            paragraph.paragraph_format.first_line_indent = -indent
            paragraph.paragraph_format.tab_stops.add_tab_stop(indent)
            paragraph.paragraph_format.space_after = Pt(self.unit)
            self._runs(paragraph, f"{number}.\t{item}", self.sizes["body"])

    def space(self, points):
        paragraph = self.doc.add_paragraph()
        paragraph.paragraph_format.space_after = Pt(0)
        paragraph.paragraph_format.line_spacing = Pt(max(points * self.scale, 1))
        return paragraph

    def rule(self, color=None, weight_pt=0.75, after=None, indent_in=0):
        paragraph = self.doc.add_paragraph()
        paragraph.paragraph_format.space_after = Pt(self.unit if after is None else after)
        paragraph.paragraph_format.line_spacing = Pt(2)
        if indent_in:
            paragraph.paragraph_format.left_indent = Inches(indent_in)
            paragraph.paragraph_format.right_indent = Inches(indent_in)
        _bottom_border(paragraph, color or self.theme.rule, weight_pt)
        return paragraph

    def accent_rule(self, weight_pt=2.25, after=None):
        return self.rule(self.theme.accent, weight_pt, self.unit * 4 if after is None else after)

    def _blank_line(self, paragraph, cell, caption, align="l", height_pt=22):
        paragraph.paragraph_format.space_after = Pt(0)
        paragraph.paragraph_format.line_spacing = Pt(height_pt)
        paragraph.add_run("")
        _bottom_border(paragraph, self.theme.muted, 0.75)
        note = cell.add_paragraph()
        note.alignment = ALIGNMENTS[align]
        note.paragraph_format.space_before = Pt(2)
        note.paragraph_format.space_after = Pt(self.unit)
        note.paragraph_format.line_spacing = 1.1
        self._runs(note, caption, self.label_pt, color=self.theme.muted)

    def _fill_cell(self, cell, lines):
        first = True
        for line in lines:
            spec = {"text": line} if isinstance(line, str) else dict(line)
            paragraph = cell.paragraphs[0] if first else cell.add_paragraph()
            first = False
            if "blank" in spec:
                self._blank_line(paragraph, cell, spec["blank"], spec.get("align", "l"), spec.get("height", 22))
                continue
            if "label" in spec:
                spec = {
                    "text": spec["label"].upper(),
                    "size": self.label_pt,
                    "bold": True,
                    "color": spec.get("color", self.theme.muted),
                    "tracking": LABEL_TRACKING,
                    "after": spec.get("after", 3),
                    "align": spec.get("align", "l"),
                }
            if spec.get("style"):
                paragraph.style = self.doc.styles[spec["style"]]
            paragraph.paragraph_format.space_after = Pt(spec.get("after", 1))
            paragraph.paragraph_format.line_spacing = spec.get("line_spacing", 1.15)
            paragraph.alignment = ALIGNMENTS[spec.get("align", "l")]
            self._runs(
                paragraph,
                spec.get("text", ""),
                spec.get("size", self.sizes["body"]),
                spec.get("bold", False),
                spec.get("italic", False),
                spec.get("color"),
                spec.get("tracking", 0),
            )
            if spec.get("family"):
                self._set_family(paragraph, spec["family"])

    def page_break(self):
        self.doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)

    def _widths(self, weights, count):
        weights = list(weights) if weights else [1] * count
        if len(weights) != count:
            raise ValueError("one width per column is required")
        total = sum(weights)
        return [int(Inches(self.text_width_in) * w / total) for w in weights]

    def _grid(self, rows, cols, widths_emu, margin_twips, pad_twips=50):
        table = self.doc.add_table(rows=rows, cols=cols)
        table.alignment = WD_TABLE_ALIGNMENT.LEFT
        table.autofit = False
        _table_properties(table, widths_emu, margin_twips, pad_twips)
        for index, width in enumerate(widths_emu):
            table.columns[index].width = Emu(width)
            for cell in table.columns[index].cells:
                cell.width = Emu(width)
        return table

    def _cell(self, cell, text, size, bold=False, italic=False, color=None, align="l", tracking=0):
        paragraph = cell.paragraphs[0]
        paragraph.paragraph_format.space_after = Pt(0)
        paragraph.paragraph_format.line_spacing = 1.15
        paragraph.alignment = ALIGNMENTS[align]
        self._runs(paragraph, str(text), size, bold, italic, color, tracking)

    def table(self, rows, header=None, widths=None, align=None, zebra=False, total_row=False, size=None):
        if not rows and not header:
            raise ValueError("a table needs rows")
        cols = len(header) if header else len(rows[0])
        if any(len(r) != cols for r in rows):
            raise ValueError("every row needs the same number of cells")
        if align is None:
            align = ["r" if rows and all(localefmt.looks_numeric(r[i]) for r in rows) else "l" for i in range(cols)]
        if widths is None:
            widths = [min(max(len(str(c)) for c in [header[i] if header else ""] + [r[i] for r in rows]), 36) + 4 for i in range(cols)]
        widths_emu = self._widths(widths, cols)
        size = size or self.sizes["body"]
        count = len(rows) + (1 if header else 0)
        table = self._grid(count, cols, widths_emu, 110, 90)
        rule = (4, self.theme.rule)
        strong = (8, self.theme.accent)
        offset = 0
        if header:
            _row_flags(table.rows[0], header=True)
            for index, label in enumerate(header):
                cell = table.rows[0].cells[index]
                _shade(cell, self.theme.header_fill)
                _borders(cell)
                self._cell(cell, label, size, bold=True, align=align[index], color=self.theme.header_ink)
            offset = 1
        for number, row in enumerate(rows):
            line = table.rows[number + offset]
            _row_flags(line)
            last = total_row and number == len(rows) - 1
            for index, value in enumerate(row):
                cell = line.cells[index]
                if zebra and number % 2 == 1 and not last:
                    _shade(cell, self.theme.tint)
                _borders(cell, top=strong if last else None, bottom=None if last else rule)
                self._cell(cell, value, size, bold=last, align=align[index])
        self.space(self.unit * 2)
        return table

    def columns(self, cells, widths=None, gap_in=0.3, after=None, valign=None):
        count = len(cells)
        weights = list(widths) if widths else [1] * count
        total = sum(weights)
        usable = Inches(self.text_width_in) - Inches(gap_in) * (count - 1)
        widths_emu = []
        for index, weight in enumerate(weights):
            widths_emu.append(int(usable * weight / total))
            if index < count - 1:
                widths_emu.append(int(Inches(gap_in)))
        table = self._grid(1, len(widths_emu), widths_emu, 0)
        _row_flags(table.rows[0])
        for cell in table.rows[0].cells:
            _borders(cell)
            if valign:
                cell.vertical_alignment = VERTICAL[valign]
        for index, lines in enumerate(cells):
            self._fill_cell(table.rows[0].cells[index * 2], lines)
        self.space(self.unit * 2 if after is None else after)
        return table

    def fields(self, items, per_row=4, gap_in=0.3, after=None):
        rows = [items[i : i + per_row] for i in range(0, len(items), per_row)]
        tables = []
        for row in rows:
            cells = []
            for label, value in row:
                lines = [{"label": label}]
                lines.append({"blank": value["blank"]} if isinstance(value, dict) else {"text": value, "bold": True})
                cells.append(lines)
            cells += [[""] for _ in range(per_row - len(row))]
            tables.append(self.columns(cells, gap_in=gap_in, after=self.unit * 3 if after is None else after))
        return tables

    def total_box(self, label, value, note=None, width_in=3.6, sizes=(22, 20, 18, 16, 14)):
        share = min(width_in / self.text_width_in, 1)
        spacer = (1 - share) / share if share < 1 else 0
        weights = [spacer, 0.45, 0.55] if spacer else [0.45, 0.55]
        offset = 1 if spacer else 0
        table = self._grid(1, len(weights), self._widths(weights, len(weights)), 160, 140)
        _row_flags(table.rows[0])
        row = table.rows[0]
        for cell in row.cells:
            _borders(cell)
        value_width_pt = width_in * 0.55 * 72 - 2 * 160 / 20
        size = docstyle.fit_size(value, value_width_pt, [s * self.scale for s in sizes]) or sizes[-1] * self.scale
        for index in (offset, offset + 1):
            _shade(row.cells[index], self.theme.tint)
            row.cells[index].vertical_alignment = VERTICAL["c"]
        self._cell(row.cells[offset], label.upper(), self.label_pt, bold=True, color=self.theme.ink, align="l", tracking=LABEL_TRACKING)
        self._cell(row.cells[offset + 1], value, size, bold=True, align="r")
        if note:
            self.para(note, size=self.label_pt, color=self.theme.muted, align="r", before=4, after=self.unit * 2)
        else:
            self.space(self.unit * 2)
        return {"table": table, "size": size}

    def split(self, left, right, size=None, bold_left=False, right_color=None, after=None, before=None):
        paragraph = self.doc.add_paragraph()
        paragraph.paragraph_format.tab_stops.add_tab_stop(Inches(self.text_width_in), WD_TAB_ALIGNMENT.RIGHT)
        paragraph.paragraph_format.keep_with_next = True
        if after is not None:
            paragraph.paragraph_format.space_after = Pt(after)
        if before is not None:
            paragraph.paragraph_format.space_before = Pt(before)
        size = size or self.sizes["body"]
        self._runs(paragraph, left, size, bold_left)
        paragraph.add_run("\t")
        self._runs(paragraph, right, size, color=right_color or self.theme.muted)
        return paragraph

    def figures(self, items, gap_in=0.25, sizes=(24, 22, 20, 18, 16)):
        count = len(items)
        if not 1 <= count <= 4:
            raise ValueError("figures takes one to four (value, label) pairs")
        usable = Inches(self.text_width_in) - Inches(gap_in) * (count - 1)
        widths = []
        for index in range(count):
            widths.append(int(usable / count))
            if index < count - 1:
                widths.append(int(Inches(gap_in)))
        table = self._grid(1, len(widths), widths, 140, 120)
        _row_flags(table.rows[0])
        box_pt = self.text_width_in / count * 72 - 2 * 140 / 20
        size = min(docstyle.fit_size(value, box_pt, [s * self.scale for s in sizes]) or sizes[-1] * self.scale for value, _ in items)
        for cell in table.rows[0].cells:
            _borders(cell)
        for index, (value, label) in enumerate(items):
            cell = table.rows[0].cells[index * 2]
            _shade(cell, self.theme.tint)
            self._fill_cell(
                cell,
                [
                    {"text": value, "size": size, "bold": True, "color": self.theme.accent, "after": 2, "line_spacing": 1.0},
                    {"text": label, "color": self.theme.ink, "after": 0},
                ],
            )
        self.space(self.unit * 4)
        return table

    def page_border(self, color=None, weight_pt=3, inset_pt=24, double=True):
        properties = self.doc.sections[0]._sectPr
        for old in properties.findall(qn("w:pgBorders")):
            properties.remove(old)
        borders = OxmlElement("w:pgBorders")
        borders.set(qn("w:offsetFrom"), "page")
        for edge in ("top", "left", "bottom", "right"):
            node = OxmlElement(f"w:{edge}")
            node.set(qn("w:val"), "double" if double else "single")
            node.set(qn("w:sz"), str(int(weight_pt * 8)))
            node.set(qn("w:space"), str(int(inset_pt)))
            node.set(qn("w:color"), color or self.theme.accent)
            borders.append(node)
        anchor = properties.find(qn("w:pgMar"))
        anchor.addnext(borders)

    def totals(self, rows, width_in=3.2, emphasise_last=True):
        share = width_in / self.text_width_in
        spacer = (1 - share) / share * 2 if share < 1 else 0
        weights = [spacer, 1, 1] if spacer else [1, 1]
        offset = 1 if spacer else 0
        table = self._grid(len(rows), len(weights), self._widths(weights, len(weights)), 90)
        for number, (label, value) in enumerate(rows):
            line = table.rows[number]
            _row_flags(line)
            final = emphasise_last and number == len(rows) - 1
            for cell in line.cells:
                _borders(cell, top=(8, self.theme.accent) if final else None)
            size = self.sizes["h3"] if final else self.sizes["body"]
            self._cell(line.cells[offset], label, size, bold=final, color=None if final else self.theme.muted, align="l")
            self._cell(line.cells[offset + 1], value, size, bold=final, align="r")
        self.space(self.unit * 2)
        return table

    def image(self, path, width_in, align="l", alt="", caption=None):
        from PIL import Image

        width_in = min(width_in, self.text_width_in)
        with Image.open(path) as source:
            pixels = source.size[0]
            target = int(width_in * PRINT_DPI)
            prepared = Path(path)
            if pixels > target:
                scaled = source.convert("RGBA" if source.mode in ("RGBA", "LA", "P") else "RGB")
                scaled = scaled.resize((target, max(1, round(source.size[1] * target / pixels))), Image.LANCZOS)
                prepared = self.workdir / f"image-{len(list(self.workdir.glob('image-*')))}.png"
                scaled.save(prepared, dpi=(PRINT_DPI, PRINT_DPI))
                pixels = target
        effective = pixels / width_in
        if effective < MIN_IMAGE_DPI:
            self.warnings.append(f"{Path(path).name} prints at {effective:.0f} dpi; it will look soft")
        paragraph = self.doc.add_paragraph()
        paragraph.alignment = ALIGNMENTS[align]
        shape = paragraph.add_run().add_picture(str(prepared), width=Inches(width_in))
        shape._inline.docPr.set("descr", alt)
        if caption:
            self.para(caption, size=self.sizes["caption"], color=self.theme.muted, align=align)
        return {"dpi": round(effective)}

    def footer(self, text="", page_numbers=False):
        footer = self.doc.sections[0].footer
        footer.is_linked_to_previous = False
        paragraph = footer.paragraphs[0]
        paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
        if text:
            self._runs(paragraph, text, self.sizes["caption"], color=self.theme.muted)
        if page_numbers:
            if text:
                paragraph.add_run("  ·  ")
            _add_field(paragraph, "PAGE")
            paragraph.add_run(" / ")
            _add_field(paragraph, "NUMPAGES")

    def save(self, path):
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        self.doc.save(str(path))
        return str(path)

    def to_pdf(self, out_pdf, keep_docx=None, tagged=True):
        source = self.workdir / (Path(out_pdf).stem + ".docx")
        self.save(source)
        result = pdftools.convert_to_pdf(source, out_pdf, tagged=tagged)
        if keep_docx:
            shutil.copyfile(source, keep_docx)
        shutil.rmtree(self.workdir, ignore_errors=True)
        return {**result, "placeholders": list(self.placeholders), "warnings": list(self.warnings)}


def fit_to_pages(make, out_pdf, max_pages, scales=FIT_SCALES):
    last = None
    for scale in scales:
        try:
            doc = make(scale)
        except ValueError as error:
            last = str(error)
            break
        result = doc.to_pdf(out_pdf)
        pages = pdftools.info(out_pdf)["pages"]
        if pages <= max_pages:
            return {**result, "pages": pages, "scale": scale}
        last = f"{pages} pages at scale {scale}"
    raise OverflowError(f"does not fit in {max_pages} page(s) ({last}); shorten the content instead of shrinking the type")
