"""Palettes, contrast rules, text metrics and filled-in defaults shared by the document kits.

The same file ships in pdf-creation, document-creation and spreadsheet-creation; the tests keep the copies identical.
"""
from __future__ import annotations

import calendar
import datetime as dt
import re

INK = "1A1F26"
MUTED = "5B6573"
RULE = "D3D8DF"
WHITE = "FFFFFF"
TINT_WEIGHT = 0.1

PALETTES = {
    "graphite": "2B3A4A",
    "ocean": "14466E",
    "evergreen": "245A3C",
    "terracotta": "8C3B22",
    "plum": "5A2D5F",
    "midnight": "1F2A55",
}
PALETTE_TOPICS = {
    "graphite": "business, finance paperwork, legal, anything neutral (the default)",
    "ocean": "health, insurance, travel, trust, public services",
    "evergreen": "environment, gardening, outdoors, sustainability",
    "terracotta": "food, bakery, hospitality, home, local community",
    "plum": "arts, culture, events, wellbeing, celebrations",
    "midnight": "technology, data, engineering, security",
}
DEFAULT_PALETTE = "graphite"
CONTRAST_RULES = (
    ("white", "accent", 7.0),
    ("accent", "white", 7.0),
    ("accent", "tint", 4.5),
    ("ink", "tint", 7.0),
    ("muted", "white", 4.5),
    ("muted", "tint", 4.5),
)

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

TERMS = re.compile(r"^\s*(?:net\s*(\d{1,3})|(\d{1,3})\s*days?|due\s+on\s+receipt|on\s+receipt)\s*$", re.IGNORECASE)


class PaletteError(ValueError):
    pass


def _rgb(value):
    return tuple(int(value[i:i + 2], 16) for i in (0, 2, 4))


def _hex(value):
    text = str(value).lstrip("#").upper()
    if not re.fullmatch(r"[0-9A-F]{6}", text):
        raise PaletteError(f"a colour is six hex digits, got {value!r}")
    return text


def luminance(value):
    def channel(c):
        c = c / 255.0
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4

    r, g, b = (channel(c) for c in _rgb(value))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a, b):
    high, low = sorted((luminance(a), luminance(b)), reverse=True)
    return (high + 0.05) / (low + 0.05)


def mix(a, b, weight):
    return "".join("%02X" % round(x * weight + y * (1 - weight)) for x, y in zip(_rgb(a), _rgb(b)))


def palette(name=None):
    if name is None:
        name = DEFAULT_PALETTE
    if isinstance(name, dict):
        if "accent" not in name:
            raise PaletteError("a custom palette needs an accent colour")
        accent, label = _hex(name["accent"]), "custom"
    elif name in PALETTES:
        accent, label = PALETTES[name], name
    else:
        raise PaletteError(f"unknown palette {name!r}; choose from {', '.join(PALETTES)}")
    colours = {
        "name": label,
        "accent": accent,
        "tint": mix(accent, WHITE, TINT_WEIGHT),
        "ink": INK,
        "muted": MUTED,
        "rule": RULE,
        "white": WHITE,
    }
    failed = [
        f"{fg} on {bg} is {contrast(colours[fg], colours[bg]):.1f}, needs {need}"
        for fg, bg, need in CONTRAST_RULES
        if contrast(colours[fg], colours[bg]) < need
    ]
    if failed:
        raise PaletteError("palette fails contrast: " + "; ".join(failed) + "; pick a darker accent")
    return colours


def text_width_pt(text, size, bold=False):
    table = _HELV_BOLD if bold else _HELV
    units = 0
    for char in str(text):
        code = ord(char)
        units += table[code - 32] if 32 <= code <= 126 else (1000 if code >= 0x2E80 else 600)
    return units * size / 1000.0


def fit_size(text, width_pt, sizes, bold=True):
    for size in sorted(sizes, reverse=True):
        if text_width_pt(text, size, bold) <= width_pt:
            return size
    return None


def as_date(value=None, today=None):
    if value is None:
        return today or dt.date.today()
    if isinstance(value, dt.datetime):
        return value.date()
    if isinstance(value, dt.date):
        return value
    return dt.date.fromisoformat(str(value))


def add_days(value, days):
    return value + dt.timedelta(days=int(days))


def long_date(value, locale=None):
    tag = (locale or "en-US").replace("_", "-")
    month = calendar.month_name[value.month]
    if tag.lower() == "en-us":
        return f"{month} {value.day}, {value.year}"
    if tag.lower().startswith("en"):
        return f"{value.day} {month} {value.year}"
    return value.isoformat()


def terms_days(terms):
    match = TERMS.match(terms or "")
    if not match:
        return None
    number = match.group(1) or match.group(2)
    return int(number) if number else 0


def terms_label(days):
    return "Due on receipt" if days == 0 else f"Net {days}"


def document_number(prefix, on_date, sequence=1):
    return f"{prefix}-{on_date.year}-{int(sequence):03d}"


class Filled:

    def __init__(self):
        self.filled = []
        self.blanks = []

    def fill(self, label, value, why):
        self.filled.append(f"{label}: {value} ({why})")
        return value

    def blank(self, label):
        if label not in self.blanks:
            self.blanks.append(label)
        return label

    def as_dict(self):
        return {"filled": list(self.filled), "blanks": list(self.blanks)}
