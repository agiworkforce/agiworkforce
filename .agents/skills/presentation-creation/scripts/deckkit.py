"""Build a .pptx with a real slide master, layouts and native shapes. Standard library only."""
from __future__ import annotations

import colorsys
import datetime
import io
import os
import re
import sys
import struct
import zipfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import deckicons  # noqa: E402
from safexml import escape as _escape  # noqa: E402

EMU = 914400
SLIDE_W = 12192000
SLIDE_H = 6858000
MARGIN = 685800
CONTENT_W = SLIDE_W - 2 * MARGIN
SANS = "Arial"
SERIF = "Times New Roman"
HEADING_FACES = {"sans": SANS, "serif": SERIF}
MIN_TEXT_PT = 12
MIN_BODY_PT = 18
LINE_FACTOR = 1.2
MAX_BULLETS = 6
MAX_WORDS = 70
TEXT_ONLY = ("bullets", "two_columns")

NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main"
NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
NS_P = "http://schemas.openxmlformats.org/presentationml/2006/main"
NS_C = "http://schemas.openxmlformats.org/drawingml/2006/chart"
REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
ROOT_NS = 'xmlns:a="%s" xmlns:r="%s" xmlns:p="%s"' % (NS_A, NS_R, NS_P)
XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'

PALETTES = {
    "evergreen": dict(deep="234B33", bg="FFFFFF", surface="EEF3EC", ink="18241C", accent="2F6B44", accent2="A8541C"),
    "soil": dict(deep="3A2A1E", bg="FFFFFF", surface="F1EEE6", ink="241B14", accent="3F6B35", accent2="B5581A"),
    "ocean": dict(deep="0F3554", bg="FFFFFF", surface="EAF1F7", ink="12202D", accent="1C5F96", accent2="B04A12"),
    "midnight": dict(deep="161B33", bg="FFFFFF", surface="EEF0F7", ink="14172A", accent="3D4FC4", accent2="0F7A6E"),
    "graphite": dict(deep="1E2226", bg="FFFFFF", surface="F0F1F2", ink="17191C", accent="0E6466", accent2="B4440C"),
    "terracotta": dict(deep="4A2418", bg="FFFBF6", surface="F6EBE1", ink="2A1C15", accent="A23F22", accent2="2B6B65"),
    "plum": dict(deep="3B1F3F", bg="FFFFFF", surface="F4EEF4", ink="231626", accent="7A3A80", accent2="B0531A"),
    "rosewood": dict(deep="4D1A26", bg="FFFFFF", surface="F7EEEF", ink="2A1418", accent="A3324A", accent2="2D6A73"),
    "saffron": dict(deep="4A3208", bg="FFFDF7", surface="F8F0DC", ink="261C08", accent="8F5A00", accent2="2C6E8F"),
    "slate": dict(deep="1D3349", bg="FFFFFF", surface="EDF1F5", ink="15202B", accent="2F5D86", accent2="B8501C"),
}
PALETTE_KEYS = ("deep", "bg", "surface", "ink", "accent", "accent2")
PALETTE_ALIASES = {"dark": "deep", "soft": "surface"}
CONTRAST_RULES = [
    ("ink", "bg", 7.0), ("ink", "surface", 7.0), ("body", "surface", 7.0), ("ink", "surface2", 7.0), ("ink", "surface1", 7.0),
    ("accent", "surface1", 3.0),
    ("muted", "bg", 4.5), ("muted", "surface", 4.5),
    ("accent", "bg", 4.5), ("accent", "surface", 4.5), ("bg", "accent", 4.5),
    ("accent2", "bg", 3.0), ("accent2", "surface", 3.0), ("accent2", "surface2", 3.0), ("bg", "accent2", 3.0),
    ("bg", "deep", 7.0), ("surface", "deep", 7.0), ("deep_soft", "deep", 4.5),
    ("bg", "deep_card", 7.0), ("deep_soft", "deep_card", 4.5), ("accent3", "bg", 3.0),
]

_HELV = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
         556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015,
         667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722,
         667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333,
         556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333,
         500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584]
_HELV_BOLD = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
              556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975,
              722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722,
              667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333,
              556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389,
              556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584]
_SPECIAL = {0x2014: 1000, 0x2013: 556, 0x2019: 222, 0x2018: 222, 0x201C: 333, 0x201D: 333,
            0x2026: 1000, 0x00A0: 278, 0x2022: 350, 0x00B7: 278, 0x00D7: 584, 0x2192: 1000}


class DeckError(ValueError):
    pass


class FitError(DeckError):
    pass


class PaletteError(DeckError):
    pass


def inch(value):
    return int(round(value * EMU))


def esc(text):
    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", str(text))
    return _escape(cleaned, {'"': "&quot;"})


def char_units(ch, bold):
    code = ord(ch)
    if 32 <= code <= 126:
        return (_HELV_BOLD if bold else _HELV)[code - 32]
    if code in _SPECIAL:
        return _SPECIAL[code]
    return 1000 if code >= 0x2E80 else 600


def text_width(text, size, bold=False):
    return sum(char_units(c, bold) for c in text) * size / 1000.0


def count_lines(text, size, bold, width):
    if width <= 0:
        return 99
    space = text_width(" ", size, bold)
    lines, cur = 1, 0.0
    for word in text.split(" "):
        w = text_width(word, size, bold)
        if w > width:
            if cur > 0:
                lines += 1
            extra = int(w // width)
            lines += extra
            cur = w - extra * width
            continue
        if cur == 0:
            cur = w
        elif cur + space + w <= width:
            cur += space + w
        else:
            lines += 1
            cur = w
    return lines


def stray_last_word(text, size, bold, width):
    space = text_width(" ", size, bold)
    cur, words, lines = 0.0, 0, 1
    for word in text.split(" "):
        w = text_width(word, size, bold)
        if cur == 0:
            cur, words = w, 1
        elif cur + space + w > width:
            cur, words, lines = w, 1, lines + 1
        else:
            cur, words = cur + space + w, words + 1
    return lines > 1 and words == 1 and cur < 0.35 * width


def strip_markup(text):
    return text.replace("**", "")


def hex_to_rgb(value):
    return tuple(int(value[i:i + 2], 16) for i in (0, 2, 4))


def luminance(value):
    def chan(c):
        c = c / 255.0
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (chan(c) for c in hex_to_rgb(value))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a, b):
    la, lb = luminance(a), luminance(b)
    hi, lo = max(la, lb), min(la, lb)
    return (hi + 0.05) / (lo + 0.05)


def mix(a, b, weight):
    ra, rb = hex_to_rgb(a), hex_to_rgb(b)
    return "".join("%02X" % int(round(x * weight + y * (1 - weight))) for x, y in zip(ra, rb))


def redness(value):
    r, g, b = (c / 255.0 for c in hex_to_rgb(value))
    hue = colorsys.rgb_to_hsv(r, g, b)[0] * 360
    return -min(hue, 360 - hue)


def resolve_palette(palette):
    if palette is None:
        palette = "evergreen"
    if isinstance(palette, str):
        if palette not in PALETTES:
            raise PaletteError("unknown palette %r; choose from %s" % (palette, ", ".join(sorted(PALETTES))))
        base = dict(PALETTES[palette])
    elif isinstance(palette, dict):
        base = {}
        for key, value in palette.items():
            key = PALETTE_ALIASES.get(key, key)
            base[key] = str(value).lstrip("#").upper()
        missing = [k for k in PALETTE_KEYS if k not in base]
        if missing:
            raise PaletteError("a custom palette needs six colours: %s (missing %s)"
                               % (", ".join(PALETTE_KEYS), ", ".join(missing)))
    else:
        raise PaletteError("palette is a name or a dict of six hex colours")
    for key, value in base.items():
        if not re.fullmatch(r"[0-9A-F]{6}", str(value).upper()):
            raise PaletteError("palette colour %s must be six hex digits, got %r" % (key, value))
    base = {k: str(v).upper() for k, v in base.items()}
    base.setdefault("muted", mix(base["ink"], base["bg"], 0.68))
    base.setdefault("accent3", mix(base["accent"], base["deep"], 0.5))
    base["body"] = mix(base["ink"], base["bg"], 0.86)
    base["surface1"] = mix(base["accent"], base["bg"], 0.1)
    base["surface2"] = mix(base["accent2"], base["bg"], 0.1)
    base["deep_soft"] = mix(base["bg"], base["deep"], 0.8)
    base["deep_card"] = mix(base["bg"], base["deep"], 0.1)
    base["ring"] = mix(base["bg"], base["deep"], 0.4)
    base["arrow"] = mix(base["muted"], base["bg"], 0.45)
    base["accent5"] = mix(base["accent"], base["bg"], 0.55)
    base["accent6"] = mix(base["accent2"], base["bg"], 0.55)
    failed = []
    for fg, back, need in CONTRAST_RULES:
        got = contrast(base[fg], base[back])
        if got < need:
            failed.append("%s on %s is %.1f, needs %.1f" % (fg, back, got, need))
    if failed:
        raise PaletteError("palette fails projector contrast: " + "; ".join(failed))
    return base


class PH:
    def __init__(self, key, kind, idx, x, y, w, h, size=None, bold=False, italic=False, color="tx1",
                 font="+mn-lt", anchor="t", align="l", bullets=False, ladder=None, name=None):
        self.key, self.kind, self.idx = key, kind, idx
        self.x, self.y, self.w, self.h = x, y, w, h
        self.size, self.bold, self.italic, self.color = size, bold, italic, color
        self.font, self.anchor, self.align, self.bullets = font, anchor, align, bullets
        self.ladder = ladder or ([size] if size else [])
        self.name = name or key

    def ph_attrs(self):
        types = {"title": "title", "ctrTitle": "ctrTitle", "subTitle": "subTitle", "body": "body",
                 "pic": "pic", "ftr": "ftr", "sldNum": "sldNum"}
        attrs = 'type="%s"' % types[self.kind]
        if self.kind in ("ftr", "sldNum") or (self.kind in ("body", "pic") and self.idx != 1):
            attrs += ' sz="quarter"'
        if self.idx:
            attrs += ' idx="%d"' % self.idx
        return attrs

    def resized(self, x=None, y=None, w=None, h=None):
        copy = PH(self.key, self.kind, self.idx, self.x if x is None else x, self.y if y is None else y,
                  self.w if w is None else w, self.h if h is None else h, self.size, self.bold, self.italic,
                  self.color, self.font, self.anchor, self.align, self.bullets, list(self.ladder), self.name)
        return copy


class Layout:
    def __init__(self, name, type_attr, bg, phs):
        self.name, self.type_attr, self.bg, self.phs = name, type_attr, bg, phs
        self.by_key = {p.key: p for p in phs}


TITLE_BOX = (MARGIN, inch(0.5), CONTENT_W, inch(1.25))
BODY_BOX = (MARGIN, inch(1.95), CONTENT_W, inch(4.6))
FTR_BOX = (MARGIN, inch(6.9), inch(7.0), inch(0.3))
NUM_BOX = (SLIDE_W - MARGIN - inch(1.0), inch(6.9), inch(1.0), inch(0.3))
COL_GAP = inch(0.5)
COL_W = (CONTENT_W - COL_GAP) // 2
DARK_W = inch(10.6)
HERO_TEXT_W = inch(7.3)
ACTION_TEXT_W = inch(5.8)
HERO_CENTER = (inch(10.35), inch(3.75))
HERO_RING = inch(4.0)
HERO_DISC = inch(3.2)
REGION_TOP = inch(1.6)
CONTENT_GAP = inch(0.5)
REGION_BOTTOM = inch(6.65)
RADIUS = inch(0.12)


def _chrome():
    return [PH("footer", "ftr", 11, *FTR_BOX, size=12, color="accent4", anchor="ctr"),
            PH("slidenum", "sldNum", 12, *NUM_BOX, size=12, color="accent4", anchor="ctr", align="r")]


def _title_ph(**kw):
    base = dict(size=36, bold=True, font="+mj-lt", ladder=[36, 34, 32, 30, 28])
    base.update(kw)
    return PH("title", "title", 0, *TITLE_BOX, **base)


def build_layouts():
    layouts = [
        Layout("Title", "title", "tx2", [
            PH("title", "ctrTitle", 0, MARGIN, inch(0.9), DARK_W, inch(3.2), size=54, bold=True, color="bg1",
               font="+mj-lt", anchor="b", ladder=[54, 50, 46, 42, 40, 36]),
            PH("subtitle", "subTitle", 1, MARGIN, inch(4.3), DARK_W, inch(1.5), size=24, color="bg2",
               ladder=[24, 22, 20])]),
        Layout("Section", "secHead", "tx2", [
            PH("title", "title", 0, MARGIN, inch(1.5), DARK_W, inch(2.6), size=44, bold=True, color="bg1",
               font="+mj-lt", anchor="b", ladder=[44, 40, 36, 32]),
            PH("kicker", "body", 1, MARGIN, inch(4.3), DARK_W, inch(1.3), size=24, color="bg2",
               ladder=[24, 22, 20])]),
        Layout("Title and Content", "obj", "bg1", [
            _title_ph(),
            PH("body", "body", 1, *BODY_BOX, size=28, bullets=True, ladder=[28, 26, 24, 22, 20])] + _chrome()),
        Layout("Two Columns", "twoObj", "bg1", [
            _title_ph(),
            PH("left_head", "body", 13, MARGIN, inch(1.95), COL_W, inch(0.55), size=24, bold=True, color="accent1",
               ladder=[24, 22, 20]),
            PH("left", "body", 1, MARGIN, inch(2.6), COL_W, inch(3.95), size=26, bullets=True,
               ladder=[26, 24, 22, 20]),
            PH("right_head", "body", 14, MARGIN + COL_W + COL_GAP, inch(1.95), COL_W, inch(0.55), size=24,
               bold=True, color="accent1", ladder=[24, 22, 20]),
            PH("right", "body", 2, MARGIN + COL_W + COL_GAP, inch(2.6), COL_W, inch(3.95), size=26, bullets=True,
               ladder=[26, 24, 22, 20])] + _chrome()),
        Layout("Image with Caption", "picTx", "bg1", [
            PH("title", "title", 0, MARGIN, inch(0.75), inch(5.3), inch(2.7), size=36, bold=True, font="+mj-lt",
               ladder=[36, 34, 32, 30, 28]),
            PH("caption", "body", 2, MARGIN, inch(3.7), inch(5.3), inch(2.9), size=22, ladder=[22, 20, 18]),
            PH("picture", "pic", 1, inch(6.667), 0, SLIDE_W - inch(6.667), SLIDE_H),
            PH("slidenum", "sldNum", 12, MARGIN, inch(6.9), inch(1.0), inch(0.3), size=12, color="accent4",
               anchor="ctr")]),
        Layout("Big Number", "cust", "bg1", [
            _title_ph(),
            PH("figure", "body", 13, MARGIN, inch(2.3), inch(5.6), inch(2.6), size=120, bold=True, color="accent2",
               font="+mj-lt", anchor="ctr", ladder=[120, 108, 96, 84, 72, 60]),
            PH("label", "body", 14, inch(7.05), inch(2.5), inch(5.53), inch(1.4), size=30, bold=True, anchor="b",
               ladder=[30, 28, 26, 24]),
            PH("context", "body", 1, inch(7.05), inch(4.1), inch(5.53), inch(2.2), size=22,
               ladder=[22, 20, 18])] + _chrome()),
        Layout("Quote", "cust", "bg2", [
            PH("title", "title", 0, inch(1.4), inch(1.3), inch(10.53), inch(3.6), size=40, italic=True,
               font=SERIF, anchor="b", ladder=[40, 36, 32, 30, 28]),
            PH("attribution", "body", 1, inch(1.4), inch(5.2), inch(10.53), inch(0.9), size=22,
               ladder=[22, 20, 18])] + _chrome()),
        Layout("Closing", "cust", "tx2", [
            PH("title", "title", 0, MARGIN, inch(1.3), DARK_W, inch(2.9), size=48, bold=True, color="bg1",
               font="+mj-lt", anchor="b", ladder=[48, 44, 40, 36, 32]),
            PH("lines", "body", 1, MARGIN, inch(4.45), DARK_W, inch(2.0), size=24, color="bg2",
               ladder=[24, 22, 20])]),
        Layout("Title Only", "titleOnly", "bg1", [_title_ph()] + _chrome()),
        Layout("Figure and Points", "cust", "bg1", [_title_ph()] + _chrome()),
        Layout("Cards", "cust", "bg1", [_title_ph()] + _chrome()),
        Layout("Steps", "cust", "bg1", [_title_ph()] + _chrome()),
        Layout("Yes and No", "cust", "bg1", [_title_ph()] + _chrome()),
    ]
    return layouts


def parse_runs(text):
    out = []
    for part in re.split(r"(\*\*.+?\*\*)", text):
        if not part:
            continue
        if part.startswith("**") and part.endswith("**") and len(part) > 4:
            out.append((part[2:-2], True))
        else:
            out.append((part, False))
    return out


def run_xml(text, size=None, bold=None, italic=None, color=None):
    runs = []
    for chunk, is_bold in parse_runs(text):
        attrs = 'lang="en-US"'
        if size:
            attrs += ' sz="%d"' % int(round(size * 100))
        if bold or is_bold:
            attrs += ' b="1"'
        if italic:
            attrs += ' i="1"'
        attrs += ' dirty="0"'
        inner = '<a:solidFill><a:schemeClr val="%s"/></a:solidFill>' % color if color else ""
        runs.append('<a:r><a:rPr %s>%s</a:rPr><a:t>%s</a:t></a:r>' % (attrs, inner, esc(chunk)) if inner
                    else '<a:r><a:rPr %s/><a:t>%s</a:t></a:r>' % (attrs, esc(chunk)))
    return "".join(runs) or '<a:endParaRPr lang="en-US"/>'


def para_xml(text, lvl=0, size=None, bold=None, italic=None, color=None, align=None, no_bullet=False):
    attrs = ""
    if lvl:
        attrs += ' lvl="%d"' % lvl
    if align:
        attrs += ' algn="%s"' % align
    inner = "<a:buNone/>" if no_bullet else ""
    ppr = "<a:pPr%s>%s</a:pPr>" % (attrs, inner) if (attrs or inner) else ""
    return "<a:p>%s%s</a:p>" % (ppr, run_xml(text, size, bold, italic, color))


def normalize_items(items):
    paras = []
    for item in items:
        if isinstance(item, (list, tuple)):
            head, subs = item[0], item[1] if len(item) > 1 else []
            paras.append((str(head), 0))
            for sub in subs:
                paras.append((str(sub), 1))
        else:
            paras.append((str(item), 0))
    return paras


BULLET_MARL = {0: 274320, 1: 685800}
SPACE_BEFORE = {0: 16.0, 1: 6.0}


def sub_size(base):
    return max(base - 4, MIN_BODY_PT)


def paras_height(paras, base, width_pt, bullets, bold=False):
    total = 0.0
    for i, (text, lvl) in enumerate(paras):
        size = base if lvl == 0 else sub_size(base)
        marl = BULLET_MARL.get(lvl, BULLET_MARL[1]) / 12700.0 if bullets else 0
        lines = count_lines(strip_markup(text), size, bold or "**" in text, width_pt - marl)
        total += lines * size * LINE_FACTOR
        if i > 0 and bullets:
            total += SPACE_BEFORE.get(lvl, 6.0)
    return total


def fit_paras(paras, ph, label, bullets=None, bold=None):
    bullets = ph.bullets if bullets is None else bullets
    bold = ph.bold if bold is None else bold
    width_pt, height_pt = ph.w / 12700.0, ph.h / 12700.0
    need = None
    for size in ph.ladder:
        need = paras_height(paras, size, width_pt, bullets, bold)
        if need <= height_pt:
            return size
    raise FitError("%s does not fit its box at %spt (needs %.0fpt of %.0fpt): cut words or split the slide"
                   % (label, ph.ladder[-1], need, height_pt))


class Para:
    def __init__(self, text, size, bold=False, color="ink", heading=False, align="l", before=0.0):
        self.text, self.size, self.bold, self.color = str(text), size, bold, color
        self.heading, self.align, self.before = heading, align, before

    def height(self, width_pt):
        lines = count_lines(strip_markup(self.text), self.size, self.bold or "**" in self.text, width_pt)
        return lines * self.size * LINE_FACTOR

    def lines(self, width_pt):
        return count_lines(strip_markup(self.text), self.size, self.bold or "**" in self.text, width_pt)


def block_height(paras, width_emu):
    width_pt = width_emu / 12700.0
    total = 0.0
    for i, p in enumerate(paras):
        total += p.height(width_pt) + (p.before if i else 0.0)
    return total * 12700


class _Slide:
    def __init__(self, layout, number, kind):
        self.layout, self.number, self.kind = layout, number, kind
        self.shapes = []
        self.rels = []
        self.notes = ""
        self.next_id = 2
        self.parts = []

    def shape_id(self):
        value = self.next_id
        self.next_id += 1
        return value

    def rel(self, rel_type, target):
        rid = "rId%d" % (len(self.rels) + 2)
        self.rels.append((rid, rel_type, target))
        return rid


def image_size(data):
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return struct.unpack(">II", data[16:24])
    if data[:2] == b"\xff\xd8":
        i = 2
        while i + 9 < len(data):
            if data[i] != 0xFF:
                i += 1
                continue
            marker = data[i + 1]
            if marker in (0xD8, 0x01) or 0xD0 <= marker <= 0xD7:
                i += 2
                continue
            if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
                h, w = struct.unpack(">HH", data[i + 5:i + 9])
                return w, h
            i += 2 + struct.unpack(">H", data[i + 2:i + 4])[0]
    raise DeckError("images must be PNG or JPEG; convert other formats first")


def cover_crop(img_w, img_h, box_w, box_h, focus=(0.5, 0.5)):
    box_ratio, img_ratio = box_w / float(box_h), img_w / float(img_h)
    left = right = top = bottom = 0
    if img_ratio > box_ratio:
        visible = box_ratio / img_ratio
        slack = 1 - visible
        left = int(round(slack * focus[0] * 100000))
        right = int(round(slack * 100000)) - left
    else:
        visible = img_ratio / box_ratio
        slack = 1 - visible
        top = int(round(slack * focus[1] * 100000))
        bottom = int(round(slack * 100000)) - top
    return left, top, right, bottom


def col_letter(n):
    s = ""
    n += 1
    while n:
        n, r = divmod(n - 1, 26)
        s = chr(65 + r) + s
    return s


def build_xlsx(categories, series):
    rows = []
    head = ['<c r="A1" t="inlineStr"><is><t></t></is></c>']
    for j, (name, _) in enumerate(series):
        head.append('<c r="%s1" t="inlineStr"><is><t>%s</t></is></c>' % (col_letter(j + 1), esc(name)))
    rows.append('<row r="1">%s</row>' % "".join(head))
    for i, cat in enumerate(categories):
        cells = ['<c r="A%d" t="inlineStr"><is><t>%s</t></is></c>' % (i + 2, esc(cat))]
        for j, (_, values) in enumerate(series):
            cells.append('<c r="%s%d"><v>%s</v></c>' % (col_letter(j + 1), i + 2, repr(float(values[i]))))
        rows.append('<row r="%d">%s</row>' % (i + 2, "".join(cells)))
    sheet = (XML_HEAD + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
             '<sheetData>%s</sheetData></worksheet>' % "".join(rows))
    parts = {
        "[Content_Types].xml": XML_HEAD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        '</Types>',
        "_rels/.rels": XML_HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="%s/officeDocument" Target="xl/workbook.xml"/></Relationships>' % REL,
        "xl/workbook.xml": XML_HEAD + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="%s"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>' % NS_R,
        "xl/_rels/workbook.xml.rels": XML_HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="%s/worksheet" Target="worksheets/sheet1.xml"/></Relationships>' % REL,
        "xl/worksheets/sheet1.xml": sheet,
    }
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, content in parts.items():
            z.writestr(_zi(name), content)
    return buf.getvalue()


def _zi(name):
    info = zipfile.ZipInfo(name, date_time=(2024, 1, 1, 0, 0, 0))
    info.compress_type = zipfile.ZIP_DEFLATED
    info.external_attr = 0o644 << 16
    return info


def _txpr(size, color="tx1", bold=False):
    return ('<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="%d" b="%d"><a:solidFill>'
            '<a:schemeClr val="%s"/></a:solidFill><a:latin typeface="+mn-lt"/></a:defRPr></a:pPr>'
            '<a:endParaRPr lang="en-US"/></a:p></c:txPr>' % (size * 100, 1 if bold else 0, color))


def _fill(color):
    return '<a:solidFill><a:srgbClr val="%s"/></a:solidFill>' % color


def chart_xml(kind, categories, series, colors, number_format, labels, stacked, ink, grid):
    n = len(categories)
    cat_pts = "".join('<c:pt idx="%d"><c:v>%s</c:v></c:pt>' % (i, esc(c)) for i, c in enumerate(categories))
    sers = []
    for j, (name, values) in enumerate(series):
        col = col_letter(j + 1)
        val_pts = "".join('<c:pt idx="%d"><c:v>%s</c:v></c:pt>' % (i, repr(float(v))) for i, v in enumerate(values))
        tx = ('<c:tx><c:strRef><c:f>Sheet1!$%s$1</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>%s</c:v>'
              '</c:pt></c:strCache></c:strRef></c:tx>' % (col, esc(name)))
        cat = ('<c:cat><c:strRef><c:f>Sheet1!$A$2:$A$%d</c:f><c:strCache><c:ptCount val="%d"/>%s</c:strCache>'
               '</c:strRef></c:cat>' % (n + 1, n, cat_pts))
        val = ('<c:val><c:numRef><c:f>Sheet1!$%s$2:$%s$%d</c:f><c:numCache><c:formatCode>%s</c:formatCode>'
               '<c:ptCount val="%d"/>%s</c:numCache></c:numRef></c:val>'
               % (col, col, n + 1, esc(number_format), n, val_pts))
        color = colors[j % len(colors)]
        if kind == "pie":
            dpts = "".join('<c:dPt><c:idx val="%d"/><c:bubble3D val="0"/><c:spPr>%s<a:ln w="19050">%s</a:ln></c:spPr></c:dPt>'
                           % (i, _fill(colors[i % len(colors)]), _fill("FFFFFF")) for i in range(n))
            dl = ('<c:dLbls><c:numFmt formatCode="0%%" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>%s'
                  '<c:dLblPos val="outEnd"/><c:showLegendKey val="0"/><c:showVal val="0"/><c:showCatName val="0"/>'
                  '<c:showSerName val="0"/><c:showPercent val="1"/><c:showBubbleSize val="0"/><c:showLeaderLines val="0"/></c:dLbls>'
                  % _txpr(16, "tx1", True))
            sers.append('<c:ser><c:idx val="%d"/><c:order val="%d"/>%s%s%s%s%s</c:ser>' % (j, j, tx, dpts, dl, cat, val))
            continue
        pos = "ctr" if (stacked and kind in ("column", "bar")) else ("t" if kind == "line" else "outEnd")
        lbl_color = "bg1" if (stacked and kind in ("column", "bar")) else "tx1"
        dl = ""
        if labels:
            dl = ('<c:dLbls><c:numFmt formatCode="%s" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>%s'
                  '<c:dLblPos val="%s"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/>'
                  '<c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>'
                  % (esc(number_format), _txpr(16, lbl_color, True), pos))
        if kind == "line":
            sp = '<c:spPr><a:ln w="38100" cap="rnd">%s<a:round/></a:ln></c:spPr>' % _fill(color)
            marker = ('<c:marker><c:symbol val="circle"/><c:size val="8"/><c:spPr>%s<a:ln w="9525">%s</a:ln></c:spPr></c:marker>'
                      % (_fill(color), _fill(color)))
            sers.append('<c:ser><c:idx val="%d"/><c:order val="%d"/>%s%s%s%s%s%s<c:smooth val="0"/></c:ser>'
                        % (j, j, tx, sp, marker, dl, cat, val))
        else:
            sp = '<c:spPr>%s</c:spPr>' % _fill(color)
            sers.append('<c:ser><c:idx val="%d"/><c:order val="%d"/>%s%s<c:invertIfNegative val="0"/>%s%s%s</c:ser>'
                        % (j, j, tx, sp, dl, cat, val))
    cat_ax_id, val_ax_id = "111111111", "222222222"
    horizontal = kind == "bar"
    if kind == "pie":
        plot = '<c:pieChart><c:varyColors val="1"/>%s<c:firstSliceAng val="0"/></c:pieChart>' % "".join(sers)
        axes = ""
    else:
        if kind in ("column", "bar"):
            grouping = "stacked" if stacked else "clustered"
            overlap = '<c:overlap val="100"/>' if stacked else ""
            plot = ('<c:barChart><c:barDir val="%s"/><c:grouping val="%s"/><c:varyColors val="0"/>%s'
                    '<c:gapWidth val="60"/>%s<c:axId val="%s"/><c:axId val="%s"/></c:barChart>'
                    % ("bar" if horizontal else "col", grouping, "".join(sers), overlap, cat_ax_id, val_ax_id))
        else:
            plot = ('<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>%s<c:marker val="1"/>'
                    '<c:axId val="%s"/><c:axId val="%s"/></c:lineChart>' % ("".join(sers), cat_ax_id, val_ax_id))
        line = '<c:spPr><a:ln w="12700">%s</a:ln></c:spPr>' % _fill(grid)
        cat_pos, val_pos = ("l", "b") if horizontal else ("b", "l")
        cat_orient = "maxMin" if horizontal else "minMax"
        hide_val = labels
        gridlines = "" if hide_val else '<c:majorGridlines><c:spPr><a:ln w="9525">%s</a:ln></c:spPr></c:majorGridlines>' % _fill(grid)
        crosses = "max" if (horizontal and not hide_val) else "autoZero"
        axes = ('<c:catAx><c:axId val="%s"/><c:scaling><c:orientation val="%s"/></c:scaling><c:delete val="0"/>'
                '<c:axPos val="%s"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/>'
                '<c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>%s%s<c:crossAx val="%s"/><c:crosses val="autoZero"/>'
                '<c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>'
                '<c:valAx><c:axId val="%s"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="%d"/>'
                '<c:axPos val="%s"/>%s<c:numFmt formatCode="%s" sourceLinked="0"/><c:majorTickMark val="none"/>'
                '<c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>%s'
                '<c:crossAx val="%s"/><c:crosses val="%s"/><c:crossBetween val="between"/></c:valAx>'
                % (cat_ax_id, cat_orient, cat_pos, line, _txpr(16), val_ax_id,
                   val_ax_id, 1 if hide_val else 0, val_pos, gridlines, esc(number_format), _txpr(14), cat_ax_id, crosses))
    legend = ""
    if kind == "pie" or len(series) > 1:
        legend = '<c:legend><c:legendPos val="b"/><c:overlay val="0"/>%s</c:legend>' % _txpr(16)
    return (XML_HEAD + '<c:chartSpace xmlns:c="%s" xmlns:a="%s" xmlns:r="%s"><c:date1904 val="0"/><c:roundedCorners val="0"/>'
            '<c:chart><c:autoTitleDeleted val="1"/><c:plotArea><c:layout/>%s%s</c:plotArea>%s<c:plotVisOnly val="1"/>'
            '<c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>%s'
            '<c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData></c:chartSpace>'
            % (NS_C, NS_A, NS_R, plot, axes, legend, _txpr(14)))


def is_number(text):
    return bool(re.fullmatch(r"[\s$€£+\-−(]*[\d.,]+\s*[%)kKmMbB]*\s*", text or ""))


SCHEME_ROLES = {"ink": "tx1", "bg": "bg1", "deep": "tx2", "surface": "bg2", "accent": "accent1",
                "accent2": "accent2", "muted": "accent4"}
LEAD_LADDER = [(24, 20), (22, 20), (22, 18), (20, 18)]
ROW_LADDER = [(22, 20), (22, 18), (20, 18)]
CHECK_LADDER = [(24, 22), (24, 20), (22, 20), (22, 18), (20, 18)]
FIGURE_LADDER = [96, 88, 80, 72, 64, 56]


def _triple(item, what):
    if isinstance(item, str):
        return None, item, ""
    item = tuple(item)
    if len(item) == 3:
        return item[0], str(item[1]), str(item[2] or "")
    if len(item) == 2:
        return None, str(item[0]), str(item[1] or "")
    raise DeckError("each %s is (icon, heading, text) or (heading, text)" % what)


class Deck:
    def __init__(self, palette=None, footer="", title="", author="", headings="sans"):
        if headings not in HEADING_FACES:
            raise DeckError("headings is %s" % " or ".join(sorted(HEADING_FACES)))
        self.colors = resolve_palette(palette)
        self.heading_face = HEADING_FACES[headings]
        self.footer = footer
        self.title = title
        self.author = author
        self.layouts = build_layouts()
        self.layout = {l.name: l for l in self.layouts}
        self.slides = []
        self.media = []
        self.charts = []
        self.warnings = []

    def _new(self, layout_name, kind):
        slide = _Slide(self.layout[layout_name], len(self.slides) + 1, kind)
        self.slides.append(slide)
        return slide

    def _next(self):
        return len(self.slides) + 1

    def _clr(self, role):
        if role in SCHEME_ROLES:
            return '<a:schemeClr val="%s"/>' % SCHEME_ROLES[role]
        return '<a:srgbClr val="%s"/>' % self.colors.get(role, role)

    def _solid(self, role):
        return "<a:solidFill>%s</a:solidFill>" % self._clr(role)

    @staticmethod
    def _icon_key(name):
        if name is None or name == "":
            return None
        try:
            return deckicons.resolve(name)
        except deckicons.IconError as exc:
            raise DeckError(str(exc))

    def _ph_sp(self, slide, ph, paras_xml, name=None, place=False):
        sppr = "<p:spPr/>"
        if place:
            sppr = '<p:spPr><a:xfrm><a:off x="%d" y="%d"/><a:ext cx="%d" cy="%d"/></a:xfrm></p:spPr>' % (ph.x, ph.y, ph.w, ph.h)
        return ('<p:sp><p:nvSpPr><p:cNvPr id="%d" name="%s"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr>'
                '<p:nvPr><p:ph %s/></p:nvPr></p:nvSpPr>%s<p:txBody><a:bodyPr/><a:lstStyle/>%s</p:txBody></p:sp>'
                % (slide.shape_id(), esc(name or ph.name), ph.ph_attrs(), sppr, paras_xml))

    def _para_xml(self, p):
        spacing = int(round(p.size * LINE_FACTOR * 100))
        ppr = ('<a:pPr marL="0" indent="0" algn="%s"><a:lnSpc><a:spcPts val="%d"/></a:lnSpc><a:spcBef><a:spcPts val="%d"/>'
               '</a:spcBef><a:buNone/></a:pPr>' % (p.align, spacing, int(round(p.before * 100))))
        font = "+mj-lt" if p.heading else "+mn-lt"
        runs = []
        for chunk, is_bold in parse_runs(p.text):
            runs.append('<a:r><a:rPr lang="en-US" sz="%d" b="%d" dirty="0">%s<a:latin typeface="%s"/></a:rPr><a:t>%s</a:t></a:r>'
                        % (int(round(p.size * 100)), 1 if (p.bold or is_bold) else 0, self._solid(p.color), font, esc(chunk)))
        return "<a:p>%s%s</a:p>" % (ppr, "".join(runs))

    def _sp(self, slide, name, box, geom="rect", fill=None, line=None, line_w=0, paras=None, anchor="t",
            insets=(0, 0, 0, 0), custom=None, text_box=False):
        x, y, w, h = (int(round(v)) for v in box)
        if custom:
            geom_xml = custom
        elif geom == "roundRect":
            adj = int(round(RADIUS * 100000.0 / max(1, min(w, h))))
            geom_xml = '<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val %d"/></a:avLst></a:prstGeom>' % adj
        else:
            geom_xml = '<a:prstGeom prst="%s"><a:avLst/></a:prstGeom>' % geom
        fill_xml = self._solid(fill) if fill else "<a:noFill/>"
        ln = ('<a:ln w="%d" cap="rnd">%s<a:round/></a:ln>' % (line_w, self._solid(line))) if line else "<a:ln><a:noFill/></a:ln>"
        tx = ""
        if paras:
            l, t, r, b = (int(round(v)) for v in insets)
            tx = ('<p:txBody><a:bodyPr wrap="square" lIns="%d" tIns="%d" rIns="%d" bIns="%d" anchor="%s" rtlCol="0">'
                  '<a:noAutofit/></a:bodyPr><a:lstStyle/>%s</p:txBody>'
                  % (l, t, r, b, anchor, "".join(self._para_xml(p) for p in paras)))
        nv = '<p:cNvSpPr txBox="1"/>' if text_box else "<p:cNvSpPr/>"
        slide.shapes.append(
            '<p:sp><p:nvSpPr><p:cNvPr id="%d" name="%s"/>%s<p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="%d" y="%d"/>'
            '<a:ext cx="%d" cy="%d"/></a:xfrm>%s%s%s</p:spPr>%s</p:sp>'
            % (slide.shape_id(), esc(name), nv, x, y, w, h, geom_xml, fill_xml, ln, tx))

    def _text(self, slide, name, box, paras, anchor="t"):
        self._sp(slide, name, box, paras=paras, anchor=anchor, text_box=True)

    def _icon(self, slide, name, cx, cy, size, color, label):
        geom, stroke = deckicons.geometry(name)
        size = int(round(size))
        line_w = int(round(stroke / deckicons.GRID * size)) if stroke else 0
        self._sp(slide, label, (cx - size / 2.0, cy - size / 2.0, size, size), custom=geom, fill=color,
                 line=color if stroke else None, line_w=line_w)

    def _disc(self, slide, label, cx, cy, d, fill, icon=None, number=None, fg="bg"):
        box = (cx - d / 2.0, cy - d / 2.0, d, d)
        if icon:
            self._sp(slide, label, box, geom="ellipse", fill=fill)
            self._icon(slide, icon, cx, cy, d * 0.52, fg, label + " icon")
            return
        size = max(20, min(36, int(round(d / EMU * 28))))
        self._sp(slide, label, box, geom="ellipse", fill=fill, anchor="ctr",
                 paras=[Para(str(number), size, bold=True, color=fg, heading=True, align="ctr")])

    def _hero(self, slide, icon):
        cx, cy = HERO_CENTER
        self._sp(slide, "Hero ring", (cx - HERO_RING / 2.0, cy - HERO_RING / 2.0, HERO_RING, HERO_RING), geom="ellipse",
                 line="ring", line_w=28575)
        self._sp(slide, "Hero circle", (cx - HERO_DISC / 2.0, cy - HERO_DISC / 2.0, HERO_DISC, HERO_DISC),
                 geom="ellipse", fill="accent")
        self._icon(slide, icon, cx, cy, HERO_DISC * 0.5, "bg", "Hero icon")

    def _chrome(self, slide):
        layout = slide.layout
        if "slidenum" not in layout.by_key:
            return
        if self.footer and "footer" in layout.by_key:
            ph = layout.by_key["footer"]
            slide.shapes.append(self._ph_sp(slide, ph, para_xml(self.footer), "Footer"))
        ph = layout.by_key["slidenum"]
        slide.shapes.append(
            '<p:sp><p:nvSpPr><p:cNvPr id="%d" name="Slide Number"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr>'
            '<p:nvPr><p:ph %s/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p>'
            '<a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" type="slidenum"><a:rPr lang="en-US"/><a:t>%d</a:t></a:fld>'
            '</a:p></p:txBody></p:sp>' % (slide.shape_id(), ph.ph_attrs(), slide.number))

    def _single(self, slide, key, text, label, width=None, box=None):
        ph = slide.layout.by_key[key]
        place = (width is not None and width != ph.w) or box is not None
        if place:
            ph = ph.resized(w=width, y=box[0] if box else None, h=box[1] if box else None)
        text = str(text)
        size = fit_paras([(text, 0)], ph, "%s on slide %d" % (label, slide.number), bullets=False)
        if ph.kind in ("title", "ctrTitle"):
            plain, width_pt = strip_markup(text), ph.w / 12700.0
            if stray_last_word(plain, size, ph.bold, width_pt):
                self.warnings.append("slide %d: the title wraps with one word alone on its last line; shorten it" % slide.number)
        override = size if size != ph.size else None
        slide.shapes.append(self._ph_sp(slide, ph, para_xml(text, size=override), label, place))
        return size

    def _text_ph(self, slide, key, items, label, bullets=None, width=None, box=None):
        ph = slide.layout.by_key[key]
        place = (width is not None and width != ph.w) or box is not None
        if place:
            ph = ph.resized(w=width, y=box[0] if box else None, h=box[1] if box else None)
        paras = normalize_items(items) if not isinstance(items, str) else [(p, 0) for p in items.split("\n") if p.strip()]
        use_bullets = ph.bullets if bullets is None else bullets
        if use_bullets and len(paras) > 0:
            top = sum(1 for _, l in paras if l == 0)
            if top > MAX_BULLETS:
                self.warnings.append("slide %d: %d bullets; one idea per slide, aim for 3 to 5" % (slide.number, top))
        size = fit_paras(paras, ph, "%s on slide %d" % (label, slide.number), bullets=use_bullets)
        xml = []
        for text, lvl in paras:
            sz = None
            if lvl > 0:
                sz = sub_size(size)
            elif size != ph.size:
                sz = size
            xml.append(para_xml(text, lvl=lvl, size=sz, no_bullet=not use_bullets and ph.bullets))
        slide.shapes.append(self._ph_sp(slide, ph, "".join(xml), label, place))
        return paras

    def _finish(self, slide, notes, words):
        slide.notes = notes or ""
        slide.words = words
        if words > MAX_WORDS:
            self.warnings.append("slide %d has %d words; one idea per slide" % (slide.number, words))
        if not notes:
            self.warnings.append("slide %d has no speaker notes" % slide.number)
        self._chrome(slide)
        return slide.number

    @staticmethod
    def _words(*texts):
        return sum(len(strip_markup(str(t)).split()) for t in texts if t)

    def _region(self, title):
        ph = self.layout["Title Only"].by_key["title"]
        size = fit_paras([(str(title), 0)], ph, "Title on slide %d" % self._next(), bullets=False)
        lines = count_lines(strip_markup(str(title)), size, True, ph.w / 12700.0)
        top = max(REGION_TOP, ph.y + lines * size * LINE_FACTOR * 12700 + CONTENT_GAP)
        return top, REGION_BOTTOM - top

    @staticmethod
    def _top(height, top, room, bias=0.35):
        return top + max(0.0, room - height) * bias

    def _fit(self, ladder, measure, what):
        for sizes in ladder:
            result = measure(*sizes)
            if result is not None:
                return sizes, result
        raise FitError("%s on slide %d does not fit even at %spt: cut words or split the slide"
                       % (what, self._next(), "/".join(str(s) for s in ladder[-1])))

    def _stack(self, layout_name, title, second_key, second, width):
        layout = self.layout[layout_name]
        tph = layout.by_key["title"].resized(w=width)
        size = fit_paras([(str(title), 0)], tph, "Title on slide %d" % self._next(), bullets=False)
        title_h = count_lines(strip_markup(str(title)), size, True, tph.w / 12700.0) * size * LINE_FACTOR * 12700
        second_h, gap = 0.0, inch(0.25)
        if second:
            sph = layout.by_key[second_key].resized(w=width)
            paras = [(str(t), 0) for t in second]
            ssize = fit_paras(paras, sph, "Text on slide %d" % self._next(), bullets=False)
            second_h = paras_height(paras, ssize, sph.w / 12700.0, False)
            second_h = second_h * 12700
        block = title_h + (gap + second_h if second else 0)
        top = max(inch(0.6), HERO_CENTER[1] - block / 2.0)
        slack = inch(0.1)
        title_box = (int(top - slack), int(title_h + slack))
        second_box = (int(top + title_h + gap), int(second_h + slack))
        return title_box, second_box

    def title_slide(self, title, subtitle="", icon=None, notes=""):
        icon = self._icon_key(icon)
        width = HERO_TEXT_W if icon else DARK_W
        title_box, sub_box = self._stack("Title", title, "subtitle", [subtitle] if subtitle else [], width)
        s = self._new("Title", "title")
        self._single(s, "title", title, "Title", width, title_box)
        if subtitle:
            self._single(s, "subtitle", subtitle, "Subtitle", width, sub_box)
        if icon:
            self._hero(s, icon)
        return self._finish(s, notes, self._words(title, subtitle))

    def section(self, title, kicker="", icon=None, notes=""):
        icon = self._icon_key(icon)
        width = HERO_TEXT_W if icon else DARK_W
        title_box, kick_box = self._stack("Section", title, "kicker", [kicker] if kicker else [], width)
        s = self._new("Section", "section")
        self._single(s, "title", title, "Title", width, title_box)
        if kicker:
            self._single(s, "kicker", kicker, "Kicker", width, kick_box)
        if icon:
            self._hero(s, icon)
        return self._finish(s, notes, self._words(title, kicker))

    def bullets(self, title, items, notes=""):
        if not items:
            raise DeckError("bullets() needs at least one item; use another layout for a slide without bullets")
        s = self._new("Title and Content", "bullets")
        self._single(s, "title", title, "Title")
        paras = self._text_ph(s, "body", items, "Body")
        return self._finish(s, notes, self._words(title, *[t for t, _ in paras]))

    def two_columns(self, title, left, right, notes=""):
        s = self._new("Two Columns", "two_columns")
        self._single(s, "title", title, "Title")
        words = [title]
        for side, (head, items) in (("left", left), ("right", right)):
            self._single(s, side + "_head", head, side.capitalize() + " heading")
            paras = self._text_ph(s, side, items, side.capitalize() + " column")
            words += [head] + [t for t, _ in paras]
        return self._finish(s, notes, self._words(*words))

    def image(self, title, path, caption="", alt="", notes="", focus=(0.5, 0.5)):
        if not alt:
            raise DeckError("image() needs alt text describing the picture")
        with open(path, "rb") as fh:
            data = fh.read()
        iw, ih = image_size(data)
        s = self._new("Image with Caption", "image")
        self._single(s, "title", title, "Title")
        if caption:
            self._text_ph(s, "caption", caption, "Caption", bullets=False)
        ph = s.layout.by_key["picture"]
        ext = "png" if data[:4] == b"\x89PNG" else "jpeg"
        self.media.append((ext, data))
        media_name = "image%d.%s" % (len(self.media), ext)
        rid = s.rel(REL + "/image", "../media/" + media_name)
        l, t, r, b = cover_crop(iw, ih, ph.w, ph.h, focus)
        s.shapes.append(
            '<p:pic><p:nvPicPr><p:cNvPr id="%d" name="Picture" descr="%s"/><p:cNvPicPr><a:picLocks noGrp="1" '
            'noChangeAspect="1"/></p:cNvPicPr><p:nvPr><p:ph %s/></p:nvPr></p:nvPicPr><p:blipFill><a:blip r:embed="%s"/>'
            '<a:srcRect l="%d" t="%d" r="%d" b="%d"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>'
            '<a:xfrm><a:off x="%d" y="%d"/><a:ext cx="%d" cy="%d"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>'
            '</p:spPr></p:pic>' % (s.shape_id(), esc(alt), ph.ph_attrs(), rid, l, t, r, b, ph.x, ph.y, ph.w, ph.h))
        return self._finish(s, notes, self._words(title, caption))

    def big_number(self, title, number, label, context="", notes=""):
        s = self._new("Big Number", "big_number")
        self._single(s, "title", title, "Title")
        self._single(s, "figure", number, "Number")
        self._single(s, "label", label, "Label")
        if context:
            self._text_ph(s, "context", context, "Context", bullets=False)
        return self._finish(s, notes, self._words(title, str(number), label, context))

    def quote(self, text, who="", notes=""):
        s = self._new("Quote", "quote")
        self._single(s, "title", "“%s”" % text.strip().strip("“”\""), "Quote")
        if who:
            self._single(s, "attribution", who, "Attribution")
        return self._finish(s, notes, self._words(text, who))

    def closing(self, title, lines=(), icon=None, actions=(), notes=""):
        icon = self._icon_key(icon)
        if isinstance(lines, str):
            lines = [lines]
        actions = [_triple(a, "action") for a in actions]
        if actions and icon:
            raise DeckError("closing() takes actions or an icon, not both")
        if len(actions) > 3:
            raise DeckError("closing() takes at most three actions")
        for a in actions:
            self._icon_key(a[0])
        plan = self._action_plan(actions) if actions else None
        width = ACTION_TEXT_W if actions else (HERO_TEXT_W if icon else DARK_W)
        title_box, lines_box = self._stack("Closing", title, "lines", list(lines), width)
        s = self._new("Closing", "closing")
        self._single(s, "title", title, "Title", width, title_box)
        if lines:
            self._text_ph(s, "lines", list(lines), "Lines", bullets=False, width=width, box=lines_box)
        if icon:
            self._hero(s, icon)
        if plan:
            self._draw_actions(s, actions, plan)
        return self._finish(s, notes, self._words(title, *lines, *[t for a in actions for t in a[1:]]))

    def _action_plan(self, actions):
        x = MARGIN + ACTION_TEXT_W + inch(0.5)
        w = SLIDE_W - MARGIN - x
        disc, left, right, pad = inch(0.72), inch(1.34), inch(0.3), inch(0.2)
        inner = w - left - right
        gap = inch(0.22)

        def measure(lead, body):
            heights = []
            for _, head, detail in actions:
                paras = [Para(head, lead, bold=True, color="bg", heading=True)]
                if detail:
                    paras.append(Para(detail, body, color="deep_soft", before=4))
                heights.append(max(inch(1.1), block_height(paras, inner) + 2 * pad))
            total = sum(heights) + gap * (len(heights) - 1)
            return (heights, total) if total <= inch(5.6) else None

        (lead, body), (heights, total) = self._fit([(22, 18), (20, 18)], measure, "Actions")
        return dict(x=x, w=w, disc=disc, left=left, right=right, pad=pad, gap=gap, lead=lead, body=body,
                    heights=heights, top=HERO_CENTER[1] - total / 2.0)

    def _draw_actions(self, s, actions, plan):
        y = plan["top"]
        for i, ((icon, head, detail), h) in enumerate(zip(actions, plan["heights"]), 1):
            paras = [Para(head, plan["lead"], bold=True, color="bg", heading=True)]
            if detail:
                paras.append(Para(detail, plan["body"], color="deep_soft", before=4))
            self._sp(s, "Action %d" % i, (plan["x"], y, plan["w"], h), geom="roundRect", fill="deep_card", paras=paras,
                     anchor="ctr", insets=(plan["left"], plan["pad"], plan["right"], plan["pad"]))
            self._disc(s, "Action %d mark" % i, plan["x"] + inch(0.32) + plan["disc"] / 2.0, y + h / 2.0, plan["disc"],
                       "accent2", icon=self._icon_key(icon), number=i)
            y += h + plan["gap"]

    def figure_points(self, title, figure, label, points, notes=""):
        points = [_triple(p, "point") for p in points]
        if not 2 <= len(points) <= 4:
            raise DeckError("figure_points() takes two to four points")
        for p in points:
            self._icon_key(p[0])
        card_x, card_w = MARGIN, inch(4.6)
        rows_x = card_x + card_w + inch(0.6)
        disc = inch(0.82)
        text_x = rows_x + disc + inch(0.3)
        text_w = SLIDE_W - MARGIN - text_x
        region, room = self._region(title)

        def rows(lead, body):
            hs = []
            for _, head, line in points:
                paras = [Para(head, lead, bold=True, heading=True)]
                if line:
                    paras.append(Para(line, body, color="body", before=4))
                hs.append(block_height(paras, text_w))
            row_h = max(max(hs) + inch(0.3), inch(1.05))
            return row_h if row_h * len(points) <= room else None

        (lead, body), row_h = self._fit(ROW_LADDER, rows, "Points")
        pad = inch(0.42)
        inner = card_w - 2 * pad
        fig_size = next((sz for sz in FIGURE_LADDER if count_lines(str(figure), sz, True, inner / 12700.0) == 1), None)
        if fig_size is None:
            raise FitError("figure %r on slide %d is too wide: use a short figure such as 30%% or $4M" % (figure, self._next()))

        def card(size):
            paras = [Para(figure, fig_size, bold=True, color="accent2", heading=True),
                     Para(label, size, color="ink", before=6)]
            need = block_height(paras, inner) + 2 * pad
            return need if need <= room else None

        (label_size,), need = self._fit([(22,), (20,), (18,)], card, "Figure label")
        rows_total = row_h * len(points)
        card_h = min(room, max(rows_total, need, inch(3.2)))
        s = self._new("Figure and Points", "figure_points")
        self._single(s, "title", title, "Title")
        top = self._top(card_h, region, room)
        self._sp(s, "Figure card", (card_x, top, card_w, card_h), geom="roundRect", fill="surface", anchor="ctr",
                 insets=(pad, pad, pad, pad),
                 paras=[Para(figure, fig_size, bold=True, color="accent2", heading=True),
                        Para(label, label_size, color="ink", before=6)])
        row_top = top + (card_h - rows_total) / 2.0
        for i, (icon, head, line) in enumerate(points, 1):
            y = row_top + (i - 1) * row_h
            self._disc(s, "Point %d mark" % i, rows_x + disc / 2.0, y + row_h / 2.0, disc, "accent",
                       icon=self._icon_key(icon), number=i)
            paras = [Para(head, lead, bold=True, heading=True)]
            if line:
                paras.append(Para(line, body, color="body", before=4))
            self._text(s, "Point %d" % i, (text_x, y, text_w, row_h), paras, anchor="ctr")
        return self._finish(s, notes, self._words(title, figure, label, *[t for p in points for t in p[1:]]))

    def cards(self, title, items, notes=""):
        items = [_triple(i, "card") for i in items]
        if not 2 <= len(items) <= 4:
            raise DeckError("cards() takes two to four cards")
        for item in items:
            self._icon_key(item[0])
        n = len(items)
        gap = inch(0.3)
        w = (CONTENT_W - gap * (n - 1)) / float(n)
        pad, disc = inch(0.36), inch(0.9)
        top_ins = inch(0.4) + disc + inch(0.3)
        inner = w - 2 * pad
        region, room = self._region(title)

        def paras_for(head, text, hs, bs):
            paras = [Para(head, hs, bold=True, heading=True)]
            if text:
                paras.append(Para(text, bs, color="body", before=6))
            return paras

        def measure(hs, bs):
            need = max(block_height(paras_for(h, t, hs, bs), inner) for _, h, t in items)
            card_h = max(top_ins + need + inch(0.4), inch(3.0))
            return card_h if card_h <= room else None

        (hs, bs), card_h = self._fit(LEAD_LADDER, measure, "Cards")
        s = self._new("Cards", "cards")
        self._single(s, "title", title, "Title")
        top = self._top(card_h, region, room)
        for i, (icon, head, text) in enumerate(items, 1):
            x = MARGIN + (i - 1) * (w + gap)
            self._sp(s, "Card %d" % i, (x, top, w, card_h), geom="roundRect", fill="surface",
                     paras=paras_for(head, text, hs, bs), insets=(pad, top_ins, pad, inch(0.4)))
            self._disc(s, "Card %d mark" % i, x + pad + disc / 2.0, top + inch(0.4) + disc / 2.0, disc, "accent",
                       icon=self._icon_key(icon), number=i)
        return self._finish(s, notes, self._words(title, *[t for item in items for t in item[1:]]))

    def steps(self, title, items, notes=""):
        items = [_triple(i, "step") for i in items]
        if not 2 <= len(items) <= 5:
            raise DeckError("steps() takes two to five steps")
        for item in items:
            self._icon_key(item[0])
        n = len(items)
        colw = CONTENT_W / float(n)
        d = inch(1.3) if n <= 4 else inch(1.05)
        region, room = self._region(title)
        room -= d + inch(0.3)
        inner = colw - inch(0.3)

        def paras_for(head, text, hs, bs):
            paras = [Para(head, hs, bold=True, heading=True, align="ctr")]
            if text:
                paras.append(Para(text, bs, color="body", align="ctr", before=6))
            return paras

        def measure(hs, bs):
            need = max(block_height(paras_for(h, t, hs, bs), inner) for _, h, t in items)
            return need if need <= room else None

        (hs, bs), need = self._fit(LEAD_LADDER, measure, "Steps")
        s = self._new("Steps", "steps")
        self._single(s, "title", title, "Title")
        disc_top = self._top(d + inch(0.3) + need, region, room + d + inch(0.3), 0.4)
        text_top = disc_top + d + inch(0.3)
        cy = disc_top + d / 2.0
        for i, (icon, head, text) in enumerate(items, 1):
            cx = MARGIN + colw * (i - 0.5)
            self._disc(s, "Step %d mark" % i, cx, cy, d, "accent" if i % 2 else "accent2", icon=self._icon_key(icon), number=i)
            self._text(s, "Step %d" % i, (cx - inner / 2.0, text_top, inner, need + inch(0.1)), paras_for(head, text, hs, bs))
            if i < n:
                aw = min(inch(0.6), colw - d - inch(0.4))
                ah = inch(0.34)
                bx = MARGIN + colw * i
                self._sp(s, "Arrow %d" % i, (bx - aw / 2.0, cy - ah / 2.0, aw, ah), geom="rightArrow", fill="arrow")
        return self._finish(s, notes, self._words(title, *[t for item in items for t in item[1:]]))

    def yes_no(self, title, yes, no, notes=""):
        sides = []
        for which, value in (("yes", yes), ("no", no)):
            try:
                head, entries = value
            except (TypeError, ValueError):
                raise DeckError("%s is (heading, [items])" % which)
            entries = [str(e) for e in ([entries] if isinstance(entries, str) else entries)]
            if not 1 <= len(entries) <= 6:
                raise DeckError("each side of yes_no() takes one to six items")
            sides.append((str(head), entries))
        gap = inch(0.35)
        pw = (CONTENT_W - gap) / 2.0
        pad, hd = inch(0.4), inch(0.62)
        items_left = inch(0.95)
        items_top = pad + hd + inch(0.3)
        items_w = pw - items_left - pad
        head_x = pad + hd + inch(0.22)
        head_w = pw - head_x - pad
        region, room = self._region(title)

        def item_paras(entries, size):
            return [Para(e, size, color="ink", before=10 if k else 0) for k, e in enumerate(entries)]

        def measure(hs, size):
            if any(Para(h, hs, bold=True).lines(head_w / 12700.0) > 1 for h, _ in sides):
                return None
            need = max(block_height(item_paras(entries, size), items_w) for _, entries in sides)
            panel_h = max(items_top + need + pad, inch(3.0))
            return panel_h if panel_h <= room else None

        (hs, size), panel_h = self._fit(CHECK_LADDER, measure, "Yes and no lists")
        s = self._new("Yes and No", "yes_no")
        self._single(s, "title", title, "Title")
        line_h = size * LINE_FACTOR * 12700
        mark = inch(0.3)
        top = self._top(panel_h, region, room)
        c = self.colors
        if redness(c["accent"]) > redness(c["accent2"]):
            tones, fills = ("accent2", "accent"), ("surface", "surface1")
        else:
            tones, fills = ("accent", "accent2"), ("surface", "surface2")
        for k, ((head, entries), fill, tone, glyph) in enumerate(zip(sides, fills, tones, ("check", "cross"))):
            x = MARGIN + k * (pw + gap)
            label = "Yes" if k == 0 else "No"
            self._sp(s, "%s panel" % label, (x, top, pw, panel_h), geom="roundRect", fill=fill)
            self._disc(s, "%s mark" % label, x + pad + hd / 2.0, top + pad + hd / 2.0, hd, tone, icon=glyph)
            self._text(s, "%s heading" % label, (x + head_x, top + pad, head_w, hd),
                       [Para(head, hs, bold=True, heading=True)], anchor="ctr")
            paras = item_paras(entries, size)
            self._text(s, "%s items" % label, (x + items_left, top + items_top, items_w,
                                               panel_h - items_top - pad), paras)
            offset = 0.0
            for j, p in enumerate(paras):
                if j:
                    offset += p.before * 12700
                cy = top + items_top + offset + line_h / 2.0
                self._icon(s, glyph, x + inch(0.45) + mark / 2.0, cy, mark, tone, "%s item %d mark" % (label, j + 1))
                offset += p.lines(items_w / 12700.0) * line_h
        return self._finish(s, notes, self._words(title, *[t for head, entries in sides for t in [head] + entries]))

    def _title_only(self, title, kind="chart"):
        s = self._new("Title Only", kind)
        self._single(s, "title", title, "Title")
        return s

    def _frame_xml(self, slide, name, alt, x, y, w, h, graphic):
        return ('<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="%d" name="%s" descr="%s"/><p:cNvGraphicFramePr>'
                '<a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>'
                '<p:xfrm><a:off x="%d" y="%d"/><a:ext cx="%d" cy="%d"/></p:xfrm><a:graphic>%s</a:graphic></p:graphicFrame>'
                % (slide.shape_id(), esc(name), esc(alt), x, y, w, h, graphic))

    def _source(self, slide, text):
        if not text:
            return
        slide.shapes.append(
            '<p:sp><p:nvSpPr><p:cNvPr id="%d" name="Source"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm>'
            '<a:off x="%d" y="%d"/><a:ext cx="%d" cy="%d"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/>'
            '</p:spPr><p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="ctr"><a:noAutofit/></a:bodyPr>'
            '<a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="1200" dirty="0"><a:solidFill><a:schemeClr val="accent4"/></a:solidFill>'
            '</a:rPr><a:t>%s</a:t></a:r></a:p></p:txBody></p:sp>'
            % (slide.shape_id(), MARGIN, inch(6.55), CONTENT_W, inch(0.3), esc(text)))

    def chart(self, title, kind, categories, series, number_format="General", labels=True, stacked=False,
              source="", alt="", notes=""):
        if kind not in ("column", "bar", "line", "pie"):
            raise DeckError("chart kind is column, bar, line or pie")
        if isinstance(series, dict):
            series = list(series.items())
        series = [(str(n), list(v)) for n, v in series]
        if not categories or not series:
            raise DeckError("chart needs categories and at least one series")
        for name, values in series:
            if len(values) != len(categories):
                raise DeckError("series %r has %d values for %d categories" % (name, len(values), len(categories)))
            for v in values:
                if not isinstance(v, (int, float)) or isinstance(v, bool) or v != v or v in (float("inf"), float("-inf")):
                    raise DeckError("series %r has a non-number value %r" % (name, v))
        if kind == "pie" and (len(series) != 1 or len(categories) > 6):
            raise DeckError("a pie chart takes one series and at most six slices; use a bar chart instead")
        if len(categories) > 12:
            self.warnings.append("chart on slide %d has %d categories; labels may be unreadable" % (len(self.slides) + 1, len(categories)))
        s = self._title_only(title)
        c = self.colors
        palette = [c["accent"], c["accent2"], c["accent3"], c["muted"], c["accent5"], c["accent6"]]
        xml = chart_xml(kind, [str(x) for x in categories], series, palette, number_format, labels, stacked, c["ink"], mix(c["ink"], c["bg"], 0.15))
        self.charts.append((xml, build_xlsx([str(x) for x in categories], series)))
        n = len(self.charts)
        rid = s.rel(REL + "/chart", "../charts/chart%d.xml" % n)
        graphic = ('<a:graphicData uri="%s"><c:chart xmlns:c="%s" r:id="%s"/></a:graphicData>' % (NS_C, NS_C, rid))
        x, y, w, h = BODY_BOX
        s.shapes.append(self._frame_xml(s, "Chart", alt or title, x, y, w, inch(4.5), graphic))
        self._source(s, source)
        return self._finish(s, notes, self._words(title, source))

    def table(self, title, header, rows, col_widths=None, source="", alt="", notes=""):
        header = [str(h) for h in header]
        rows = [[str(v) for v in r] for r in rows]
        for r in rows:
            if len(r) != len(header):
                raise DeckError("every table row needs %d cells" % len(header))
        ncol = len(header)
        total = CONTENT_W
        if col_widths:
            if len(col_widths) != ncol:
                raise DeckError("col_widths needs %d entries" % ncol)
            weights = [float(w) for w in col_widths]
        else:
            weights = [max(text_width(strip_markup(c), 16, True) for c in [header[j]] + [r[j] for r in rows]) + 40
                       for j in range(ncol)]
        widths = [max(inch(1.0), int(total * w / sum(weights))) for w in weights]
        widths[-1] += total - sum(widths)
        pad_x, pad_y = 109728, 54864
        limit = inch(4.5) / 12700.0
        chosen = None
        for size in (20, 18, 16, 14):
            need = 0.0
            for r in [header] + rows:
                lines = max(count_lines(strip_markup(cell), size, r is header, (widths[j] - 2 * pad_x) / 12700.0)
                            for j, cell in enumerate(r))
                need += lines * size * LINE_FACTOR + 2 * pad_y / 12700.0
            if need <= limit:
                chosen = size
                break
        if chosen is None:
            raise FitError("table on slide %d is too tall at 14pt (%.0fpt of %.0fpt): split it or cut rows"
                           % (len(self.slides) + 1, need, limit))
        s = self._title_only(title, "table")
        c = self.colors
        grid_cols = "".join('<a:gridCol w="%d"/>' % w for w in widths)

        def cell(text, j, head, band):
            align = "r" if (not head and is_number(text)) else "l"
            color = "bg1" if head else "tx1"
            fill = c["accent"] if head else (c["surface"] if band else c["bg"])
            return ('<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:pPr algn="%s"><a:buNone/></a:pPr>%s</a:p></a:txBody>'
                    '<a:tcPr marL="%d" marR="%d" marT="%d" marB="%d" anchor="ctr">'
                    '<a:lnL w="0"><a:noFill/></a:lnL><a:lnR w="0"><a:noFill/></a:lnR><a:lnT w="0"><a:noFill/></a:lnT>'
                    '<a:lnB w="9525"><a:solidFill><a:srgbClr val="%s"/></a:solidFill></a:lnB>%s</a:tcPr></a:tc>'
                    % (align, run_xml(text, size=chosen, bold=head, color=color), pad_x, pad_x, pad_y, pad_y,
                       mix(c["ink"], c["bg"], 0.2), _fill(fill)))

        trs = ['<a:tr h="%d">%s</a:tr>' % (int((chosen * LINE_FACTOR + 2 * pad_y / 12700.0) * 12700),
                                           "".join(cell(h, j, True, False) for j, h in enumerate(header)))]
        for i, r in enumerate(rows):
            trs.append('<a:tr h="%d">%s</a:tr>' % (int((chosen * LINE_FACTOR + 2 * pad_y / 12700.0) * 12700),
                                                   "".join(cell(v, j, False, i % 2 == 1) for j, v in enumerate(r))))
        graphic = ('<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl>'
                   '<a:tblPr firstRow="1" bandRow="1"/><a:tblGrid>%s</a:tblGrid>%s</a:tbl></a:graphicData>'
                   % (grid_cols, "".join(trs)))
        x, y, w, h = BODY_BOX
        s.shapes.append(self._frame_xml(s, "Table", alt or title, x, y, w, inch(4.5), graphic))
        self._source(s, source)
        return self._finish(s, notes, self._words(title, source, *header, *[v for r in rows for v in r]))

    def _color(self, role):
        c = self.colors
        return {"dk1": c["ink"], "lt1": c["bg"], "dk2": c["deep"], "lt2": c["surface"], "accent1": c["accent"],
                "accent2": c["accent2"], "accent3": c["accent3"], "accent4": c["muted"], "accent5": c["accent5"],
                "accent6": c["accent6"], "hlink": c["accent"], "folHlink": c["muted"]}[role]

    def _theme_xml(self, name):
        roles = ["dk1", "lt1", "dk2", "lt2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6", "hlink", "folHlink"]
        clr = "".join('<a:%s><a:srgbClr val="%s"/></a:%s>' % (r, self._color(r), r) for r in roles)
        fills = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>' * 3
        lines = "".join('<a:ln w="%d" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'
                        '<a:prstDash val="solid"/></a:ln>' % w for w in (6350, 12700, 19050))
        effects = '<a:effectStyle><a:effectLst/></a:effectStyle>' * 3
        minor = '<a:latin typeface="%s"/><a:ea typeface=""/><a:cs typeface=""/>' % SANS
        major = '<a:latin typeface="%s"/><a:ea typeface=""/><a:cs typeface=""/>' % self.heading_face
        return (XML_HEAD + '<a:theme xmlns:a="%s" name="%s"><a:themeElements><a:clrScheme name="%s">%s</a:clrScheme>'
                '<a:fontScheme name="%s"><a:majorFont>%s</a:majorFont><a:minorFont>%s</a:minorFont></a:fontScheme>'
                '<a:fmtScheme name="%s"><a:fillStyleLst>%s</a:fillStyleLst><a:lnStyleLst>%s</a:lnStyleLst>'
                '<a:effectStyleLst>%s</a:effectStyleLst><a:bgFillStyleLst>%s</a:bgFillStyleLst></a:fmtScheme>'
                '</a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>'
                % (NS_A, name, name, clr, name, major, minor, name, fills, lines, effects, fills))

    @staticmethod
    def _color_ref(name):
        return '<a:solidFill><a:schemeClr val="%s"/></a:solidFill>' % name

    def _lst(self, ph):
        font = ph.font
        latin = '<a:latin typeface="%s"/>' % font
        rpr = '<a:defRPr sz="%d" b="%d" i="%d">%s%s</a:defRPr>' % (
            (ph.size or 12) * 100, 1 if ph.bold else 0, 1 if ph.italic else 0, self._color_ref(ph.color), latin)
        if ph.bullets:
            return '<a:lstStyle><a:lvl1pPr>%s</a:lvl1pPr></a:lstStyle>' % rpr
        return ('<a:lstStyle><a:lvl1pPr marL="0" indent="0" algn="%s"><a:spcBef><a:spcPts val="0"/></a:spcBef><a:buNone/>%s'
                '</a:lvl1pPr></a:lstStyle>' % (ph.align, rpr))

    def _ph_layout_xml(self, ph, sid, sample):
        body = ('<a:bodyPr lIns="0" tIns="0" rIns="0" bIns="0" anchor="%s"><a:noAutofit/></a:bodyPr>' % ph.anchor)
        if ph.kind == "pic":
            return ('<p:sp><p:nvSpPr><p:cNvPr id="%d" name="%s"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr>'
                    '<p:nvPr><p:ph %s/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="%d" y="%d"/><a:ext cx="%d" cy="%d"/></a:xfrm>'
                    '</p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp>'
                    % (sid, esc(ph.name), ph.ph_attrs(), ph.x, ph.y, ph.w, ph.h))
        if ph.kind == "sldNum":
            para = '<a:p><a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" type="slidenum"><a:rPr lang="en-US"/><a:t>‹#›</a:t></a:fld></a:p>'
        else:
            para = '<a:p><a:r><a:rPr lang="en-US"/><a:t>%s</a:t></a:r></a:p>' % esc(sample)
        return ('<p:sp><p:nvSpPr><p:cNvPr id="%d" name="%s"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr>'
                '<p:nvPr><p:ph %s/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="%d" y="%d"/><a:ext cx="%d" cy="%d"/></a:xfrm>'
                '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody>%s%s%s</p:txBody></p:sp>'
                % (sid, esc(ph.name), ph.ph_attrs(), ph.x, ph.y, ph.w, ph.h, body, self._lst(ph), para))

    _GROUP = ('<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/>'
              '<a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>')

    def _bg(self, scheme):
        return '<p:bg><p:bgPr>%s<a:effectLst/></p:bgPr></p:bg>' % self._color_ref(scheme)

    def _layout_xml(self, layout):
        shapes = []
        sid = 2
        samples = {"title": "Click to edit the title", "ctrTitle": "Click to edit the title", "subTitle": "Click to edit the subtitle",
                   "body": "Click to edit the text", "ftr": "Footer"}
        for ph in layout.phs:
            shapes.append(self._ph_layout_xml(ph, sid, samples.get(ph.kind, "")))
            sid += 1
        return (XML_HEAD + '<p:sldLayout %s type="%s" preserve="1"><p:cSld name="%s">%s<p:spTree>%s%s</p:spTree></p:cSld>'
                '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>'
                % (ROOT_NS, layout.type_attr, esc(layout.name), self._bg(layout.bg), self._GROUP, "".join(shapes)))

    def _master_xml(self):
        base = self.layout["Title and Content"]
        title = _title_ph()
        master_phs = [(title, "Click to edit the title"), (base.by_key["body"], "Click to edit the text")] + [
            (p, "Footer") for p in _chrome()]
        shapes = []
        for i, (ph, sample) in enumerate(master_phs):
            xml = self._ph_layout_xml(ph, i + 2, sample)
            if ph.kind in ("title", "body"):
                xml = xml.replace(self._lst(ph), "<a:lstStyle/>")
            shapes.append(xml)
        lvl = []
        marl = [274320, 685800, 1097280, 1508760, 1920240]
        chars = ["•", "–", "•", "–", "•"]
        sizes = [28, 24, 20, 18, 18]
        for i in range(5):
            lvl.append('<a:lvl%dpPr marL="%d" indent="-274320" algn="l"><a:lnSpc><a:spcPct val="100000"/></a:lnSpc>'
                       '<a:spcBef><a:spcPts val="%d"/></a:spcBef><a:buClr><a:schemeClr val="accent1"/></a:buClr>'
                       '<a:buFont typeface="Arial"/><a:buChar char="%s"/><a:defRPr sz="%d" b="0">%s<a:latin typeface="+mn-lt"/>'
                       '</a:defRPr></a:lvl%dpPr>' % (i + 1, marl[i], 1600 if i == 0 else 600, chars[i], sizes[i] * 100,
                                                    self._color_ref("tx1"), i + 1))
        title_style = ('<p:titleStyle><a:lvl1pPr algn="l"><a:lnSpc><a:spcPct val="100000"/></a:lnSpc><a:buNone/>'
                       '<a:defRPr sz="3600" b="1">%s<a:latin typeface="+mj-lt"/></a:defRPr></a:lvl1pPr></p:titleStyle>' % self._color_ref("tx1"))
        other = ('<p:otherStyle><a:lvl1pPr marL="0" algn="l"><a:defRPr sz="1800">%s<a:latin typeface="+mn-lt"/></a:defRPr></a:lvl1pPr></p:otherStyle>'
                 % self._color_ref("tx1"))
        ids = "".join('<p:sldLayoutId id="%d" r:id="rId%d"/>' % (2147483649 + i, i + 1) for i in range(len(self.layouts)))
        return (XML_HEAD + '<p:sldMaster %s><p:cSld>%s<p:spTree>%s%s</p:spTree></p:cSld>'
                '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" '
                'accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>'
                '<p:sldLayoutIdLst>%s</p:sldLayoutIdLst><p:txStyles>%s<p:bodyStyle>%s</p:bodyStyle>%s</p:txStyles></p:sldMaster>'
                % (ROOT_NS, self._bg("bg1"), self._GROUP, "".join(shapes), ids, title_style, "".join(lvl), other))

    def _notes_master_xml(self):
        return (XML_HEAD + '<p:notesMaster %s><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>%s'
                '<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/>'
                '</p:cNvSpPr><p:nvPr><p:ph type="sldImg" idx="2"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="1143000"/>'
                '<a:ext cx="5486400" cy="3086100"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/>'
                '<a:ln w="12700"><a:solidFill><a:prstClr val="black"/></a:solidFill></a:ln></p:spPr></p:sp>'
                '<p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr>'
                '<p:nvPr><p:ph type="body" sz="quarter" idx="3"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="4400550"/>'
                '<a:ext cx="5486400" cy="3600450"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>'
                '<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>Click to edit the notes</a:t></a:r></a:p></p:txBody></p:sp>'
                '</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" '
                'accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>'
                '<p:notesStyle><a:lvl1pPr marL="0" algn="l"><a:defRPr sz="1200">%s<a:latin typeface="+mn-lt"/></a:defRPr></a:lvl1pPr></p:notesStyle>'
                '</p:notesMaster>' % (ROOT_NS, self._GROUP, self._color_ref("tx1")))

    def _notes_xml(self, slide):
        paras = "".join('<a:p><a:r><a:rPr lang="en-US" dirty="0"/><a:t>%s</a:t></a:r></a:p>' % esc(line)
                        for line in slide.notes.split("\n") if line.strip()) or '<a:p><a:endParaRPr lang="en-US"/></a:p>'
        return (XML_HEAD + '<p:notes %s><p:cSld><p:spTree>%s<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/>'
                '<p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr>'
                '<p:spPr/></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr>'
                '<p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>%s</p:txBody></p:sp>'
                '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>' % (ROOT_NS, self._GROUP, paras))

    def _slide_xml(self, slide):
        return (XML_HEAD + '<p:sld %s><p:cSld><p:spTree>%s%s</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>'
                % (ROOT_NS, self._GROUP, "".join(slide.shapes)))

    @staticmethod
    def _rels(items):
        return (XML_HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">%s</Relationships>'
                % "".join('<Relationship Id="%s" Type="%s" Target="%s"/>' % i for i in items))

    def build_parts(self):
        if not self.slides:
            raise DeckError("the deck has no slides")
        parts = {}
        n_layouts = len(self.layouts)
        parts["ppt/theme/theme1.xml"] = self._theme_xml("Deck")
        parts["ppt/theme/theme2.xml"] = self._theme_xml("Notes")
        parts["ppt/slideMasters/slideMaster1.xml"] = self._master_xml()
        parts["ppt/slideMasters/_rels/slideMaster1.xml.rels"] = self._rels(
            [("rId%d" % (i + 1), REL + "/slideLayout", "../slideLayouts/slideLayout%d.xml" % (i + 1)) for i in range(n_layouts)]
            + [("rId%d" % (n_layouts + 1), REL + "/theme", "../theme/theme1.xml")])
        for i, layout in enumerate(self.layouts):
            parts["ppt/slideLayouts/slideLayout%d.xml" % (i + 1)] = self._layout_xml(layout)
            parts["ppt/slideLayouts/_rels/slideLayout%d.xml.rels" % (i + 1)] = self._rels(
                [("rId1", REL + "/slideMaster", "../slideMasters/slideMaster1.xml")])
        parts["ppt/notesMasters/notesMaster1.xml"] = self._notes_master_xml()
        parts["ppt/notesMasters/_rels/notesMaster1.xml.rels"] = self._rels([("rId1", REL + "/theme", "../theme/theme2.xml")])
        for slide in self.slides:
            n = slide.number
            layout_no = self.layouts.index(slide.layout) + 1
            rels = [("rId1", REL + "/slideLayout", "../slideLayouts/slideLayout%d.xml" % layout_no)] + list(slide.rels)
            rels.append(("rId%d" % (len(rels) + 1), REL + "/notesSlide", "../notesSlides/notesSlide%d.xml" % n))
            parts["ppt/slides/slide%d.xml" % n] = self._slide_xml(slide)
            parts["ppt/slides/_rels/slide%d.xml.rels" % n] = self._rels(rels)
            parts["ppt/notesSlides/notesSlide%d.xml" % n] = self._notes_xml(slide)
            parts["ppt/notesSlides/_rels/notesSlide%d.xml.rels" % n] = self._rels(
                [("rId1", REL + "/notesMaster", "../notesMasters/notesMaster1.xml"),
                 ("rId2", REL + "/slide", "../slides/slide%d.xml" % n)])
        for i, (xml, xlsx) in enumerate(self.charts):
            parts["ppt/charts/chart%d.xml" % (i + 1)] = xml
            parts["ppt/charts/_rels/chart%d.xml.rels" % (i + 1)] = self._rels(
                [("rId1", REL + "/package", "../embeddings/Microsoft_Excel_Sheet%d.xlsx" % (i + 1))])
            parts["ppt/embeddings/Microsoft_Excel_Sheet%d.xlsx" % (i + 1)] = xlsx
        for i, (ext, data) in enumerate(self.media):
            parts["ppt/media/image%d.%s" % (i + 1, ext)] = data
        pres_rels = [("rId1", REL + "/slideMaster", "slideMasters/slideMaster1.xml"),
                     ("rId2", REL + "/notesMaster", "notesMasters/notesMaster1.xml")]
        for slide in self.slides:
            pres_rels.append(("rId%d" % (len(pres_rels) + 1), REL + "/slide", "slides/slide%d.xml" % slide.number))
        base = len(pres_rels)
        pres_rels += [("rId%d" % (base + 1), REL + "/presProps", "presProps.xml"),
                      ("rId%d" % (base + 2), REL + "/viewProps", "viewProps.xml"),
                      ("rId%d" % (base + 3), REL + "/theme", "theme/theme1.xml"),
                      ("rId%d" % (base + 4), REL + "/tableStyles", "tableStyles.xml")]
        parts["ppt/_rels/presentation.xml.rels"] = self._rels(pres_rels)
        sld_ids = "".join('<p:sldId id="%d" r:id="rId%d"/>' % (255 + s.number, s.number + 2) for s in self.slides)
        parts["ppt/presentation.xml"] = (
            XML_HEAD + '<p:presentation %s saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/>'
            '</p:sldMasterIdLst><p:notesMasterIdLst><p:notesMasterId r:id="rId2"/></p:notesMasterIdLst><p:sldIdLst>%s</p:sldIdLst>'
            '<p:sldSz cx="%d" cy="%d"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle><a:lvl1pPr marL="0" algn="l">'
            '<a:defRPr sz="1800"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/></a:defRPr></a:lvl1pPr>'
            '</p:defaultTextStyle></p:presentation>' % (ROOT_NS, sld_ids, SLIDE_W, SLIDE_H))
        parts["ppt/presProps.xml"] = XML_HEAD + '<p:presentationPr %s/>' % ROOT_NS
        parts["ppt/viewProps.xml"] = XML_HEAD + '<p:viewPr %s/>' % ROOT_NS
        parts["ppt/tableStyles.xml"] = XML_HEAD + '<a:tblStyleLst xmlns:a="%s" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>' % NS_A
        now = datetime.datetime(2024, 1, 1).strftime("%Y-%m-%dT%H:%M:%SZ")
        parts["docProps/core.xml"] = (
            XML_HEAD + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
            'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" '
            'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>%s</dc:title><dc:creator>%s</dc:creator>'
            '<dcterms:created xsi:type="dcterms:W3CDTF">%s</dcterms:created></cp:coreProperties>'
            % (esc(self.title), esc(self.author), now))
        parts["docProps/app.xml"] = (
            XML_HEAD + '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">'
            '<Slides>%d</Slides><Notes>%d</Notes></Properties>' % (len(self.slides), len(self.slides)))
        parts["_rels/.rels"] = self._rels([
            ("rId1", REL + "/officeDocument", "ppt/presentation.xml"),
            ("rId2", "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties", "docProps/core.xml"),
            ("rId3", REL + "/extended-properties", "docProps/app.xml")])
        overrides = {
            "/ppt/presentation.xml": "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml",
            "/ppt/slideMasters/slideMaster1.xml": "application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml",
            "/ppt/notesMasters/notesMaster1.xml": "application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml",
            "/ppt/theme/theme1.xml": "application/vnd.openxmlformats-officedocument.theme+xml",
            "/ppt/theme/theme2.xml": "application/vnd.openxmlformats-officedocument.theme+xml",
            "/ppt/presProps.xml": "application/vnd.openxmlformats-officedocument.presentationml.presProps+xml",
            "/ppt/viewProps.xml": "application/vnd.openxmlformats-officedocument.presentationml.viewProps+xml",
            "/ppt/tableStyles.xml": "application/vnd.openxmlformats-officedocument.presentationml.tableStyles+xml",
            "/docProps/core.xml": "application/vnd.openxmlformats-package.core-properties+xml",
            "/docProps/app.xml": "application/vnd.openxmlformats-officedocument.extended-properties+xml",
        }
        for i in range(n_layouts):
            overrides["/ppt/slideLayouts/slideLayout%d.xml" % (i + 1)] = "application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"
        for slide in self.slides:
            overrides["/ppt/slides/slide%d.xml" % slide.number] = "application/vnd.openxmlformats-officedocument.presentationml.slide+xml"
            overrides["/ppt/notesSlides/notesSlide%d.xml" % slide.number] = "application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"
        for i in range(len(self.charts)):
            overrides["/ppt/charts/chart%d.xml" % (i + 1)] = "application/vnd.openxmlformats-officedocument.drawingml.chart+xml"
        defaults = ('<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                    '<Default Extension="xml" ContentType="application/xml"/>'
                    '<Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>'
                    '<Default Extension="xlsx" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"/>')
        parts["[Content_Types].xml"] = (
            XML_HEAD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">%s%s</Types>'
            % (defaults, "".join('<Override PartName="%s" ContentType="%s"/>' % kv for kv in overrides.items())))
        return parts

    def save(self, path):
        parts = self.build_parts()
        order = ["[Content_Types].xml", "_rels/.rels"] + sorted(k for k in parts if k not in ("[Content_Types].xml", "_rels/.rels"))
        with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
            for name in order:
                data = parts[name]
                z.writestr(_zi(name), data.encode("utf-8") if isinstance(data, str) else data)
        for a, b in zip(self.slides, self.slides[1:]):
            if a.kind in TEXT_ONLY and b.kind in TEXT_ONLY:
                note = "slides %d and %d are both text only; give one a visual (cards, steps, figure_points, chart)" % (a.number, b.number)
                if note not in self.warnings:
                    self.warnings.append(note)
        for warning in self.warnings:
            sys.stderr.write("deckkit warning: %s\n" % warning)
        return path
