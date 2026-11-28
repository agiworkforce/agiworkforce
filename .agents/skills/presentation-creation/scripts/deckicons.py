"""Pictograms drawn as native DrawingML custom geometry on a 24-unit grid. Standard library only."""
from __future__ import annotations

import math
import re

GRID = 24.0
SCALE = 100


def _arc(cx, cy, r, a0, a1, move=True):
    pieces = max(1, int(math.ceil(abs(a1 - a0) / 90.0)))
    step = (a1 - a0) / pieces
    out = []
    a = math.radians(a0)
    x0, y0 = cx + r * math.cos(a), cy + r * math.sin(a)
    if move:
        out.append("M %.3f %.3f" % (x0, y0))
    for i in range(pieces):
        s = math.radians(a0 + i * step)
        e = math.radians(a0 + (i + 1) * step)
        k = 4.0 / 3.0 * math.tan((e - s) / 4.0)
        p0 = (cx + r * math.cos(s), cy + r * math.sin(s))
        p3 = (cx + r * math.cos(e), cy + r * math.sin(e))
        c1 = (p0[0] - k * r * math.sin(s), p0[1] + k * r * math.cos(s))
        c2 = (p3[0] + k * r * math.sin(e), p3[1] - k * r * math.cos(e))
        out.append("C %.3f %.3f %.3f %.3f %.3f %.3f" % (c1 + c2 + p3))
    return " ".join(out)


def _polygon(points):
    return "M " + " L ".join("%.3f %.3f" % p for p in points) + " Z"


def _star(cx, cy, outer, inner, points=5, turn=-90):
    pts = []
    for i in range(points * 2):
        r = outer if i % 2 == 0 else inner
        a = math.radians(turn + i * 180.0 / points)
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return _polygon(pts)


def _gear(cx, cy, outer, inner, teeth, hole):
    pts = []
    span = 360.0 / teeth
    for i in range(teeth):
        base = i * span - 90
        for frac, r in ((0.0, inner), (0.18, outer), (0.5, outer), (0.68, inner)):
            a = math.radians(base + frac * span)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return _polygon(pts) + " O %.3f %.3f %.3f" % (cx, cy, hole)


def _rays(cx, cy, r0, r1, count, turn=0):
    parts = []
    for i in range(count):
        a = math.radians(turn + i * 360.0 / count)
        parts.append("M %.3f %.3f L %.3f %.3f" % (cx + r0 * math.cos(a), cy + r0 * math.sin(a),
                                                  cx + r1 * math.cos(a), cy + r1 * math.sin(a)))
    return " ".join(parts)


def _arrowhead(cx, cy, r, a, size):
    rad = math.radians(a)
    ex, ey = cx + r * math.cos(rad), cy + r * math.sin(rad)
    tx, ty = -math.sin(rad), math.cos(rad)
    nx, ny = math.cos(rad), math.sin(rad)
    return _polygon([(ex + tx * size * 1.1, ey + ty * size * 1.1), (ex + nx * size, ey + ny * size),
                     (ex - nx * size, ey - ny * size)])


def _recycle():
    return [("s", _arc(12, 12, 7.5, 205, 318) + " " + _arc(12, 12, 7.5, 25, 138)),
            ("f", _arrowhead(12, 12, 7.5, 318, 2.6) + " " + _arrowhead(12, 12, 7.5, 138, 2.6))]


ICONS = {
    "leaf": dict(layers=[("f", "M 4 20 C 4 10 10 4 20 4 C 20 14 14 20 4 20 Z W 8.2 15.8 14.6 9.4 1.2"),
                         ("f", "W 2.6 21.4 5.2 18.8 1.8")]),
    "sprout": dict(layers=[("f", "R 11 10.5 2 10.5 1"),
                           ("f", "M 11.6 14 C 11.6 8.6 8.4 6 2.5 6 C 2.5 11.4 6 14 11.6 14 Z"),
                           ("f", "M 12.4 11.5 C 12.4 5.6 15.6 3 21.5 3 C 21.5 8.6 18.3 11.5 12.4 11.5 Z"),
                           ("f", "R 5 20 14 2 1")]),
    "recycle": dict(layers=_recycle(), stroke=2.4),
    "bin": dict(layers=[("f", "R 3.5 5 17 2.2 1 R 9 2 6 2.4 0.8"),
                        ("f", "M 5.3 8.6 L 18.7 8.6 L 17.4 20.6 C 17.3 21.4 16.7 22 15.9 22 L 8.1 22 C 7.3 22 6.7 21.4 6.6 20.6 Z "
                              "W 9.4 11.2 9.6 19.2 1.3 W 12 11.2 12 19.2 1.3 W 14.6 11.2 14.4 19.2 1.3")]),
    "home": dict(layers=[("f", "M 12 2.8 L 22.5 11.8 L 19.6 11.8 L 19.6 21 L 14.6 21 L 14.6 15 L 9.4 15 L 9.4 21 "
                               "L 4.4 21 L 4.4 11.8 L 1.5 11.8 Z")]),
    "people": dict(layers=[("f", "O 8.6 7.8 3.3 O 16.9 8.6 2.8"),
                           ("f", "M 2.2 20.5 C 2.2 15.8 4.9 13.4 8.6 13.4 C 12.3 13.4 15 15.8 15 20.5 Z"),
                           ("f", "M 15 14.2 C 15.6 13.9 16.2 13.8 16.9 13.8 C 19.9 13.8 21.9 15.8 21.9 19.6 L 16.4 19.6 "
                                 "C 16.4 17.4 15.9 15.6 15 14.2 Z")]),
    "person": dict(layers=[("f", "O 12 7.2 4.2"),
                           ("f", "M 3.8 21.5 C 3.8 16.4 7.4 13.6 12 13.6 C 16.6 13.6 20.2 16.4 20.2 21.5 Z")]),
    "calendar": dict(layers=[("f", "R 2.5 4.5 19 17.5 2.2 R 4.8 9.8 14.4 9.8 0.8"),
                             ("f", "R 6.6 2 2.4 5 1.2 R 15 2 2.4 5 1.2"),
                             ("f", "R 6.8 11.8 2.6 2.4 0.4 R 10.7 11.8 2.6 2.4 0.4 R 14.6 11.8 2.6 2.4 0.4 "
                                   "R 6.8 15.4 2.6 2.4 0.4 R 10.7 15.4 2.6 2.4 0.4")]),
    "clock": dict(layers=[("f", "O 12 12 10 O 12 12 7.9"), ("s", "M 12 6.6 L 12 12 L 15.8 14.4")], stroke=2.1),
    "pin": dict(layers=[("f", "M 12 22.5 C 12 22.5 4.2 14.6 4.2 9.6 C 4.2 5.3 7.7 1.8 12 1.8 C 16.3 1.8 19.8 5.3 "
                              "19.8 9.6 C 19.8 14.6 12 22.5 12 22.5 Z O 12 9.6 3.1")]),
    "heart": dict(layers=[("f", "M 12 21 C 12 21 2.2 15 2.2 8.4 C 2.2 5.3 4.6 3 7.6 3 C 9.5 3 11.1 3.9 12 5.4 "
                                "C 12.9 3.9 14.5 3 16.4 3 C 19.4 3 21.8 5.3 21.8 8.4 C 21.8 15 12 21 12 21 Z")]),
    "lightbulb": dict(layers=[("f", "M 12 1.8 C 8 1.8 4.9 4.9 4.9 8.9 C 4.9 11.5 6.2 13.4 7.9 14.7 L 7.9 17 L 16.1 17 "
                                    "L 16.1 14.7 C 17.8 13.4 19.1 11.5 19.1 8.9 C 19.1 4.9 16 1.8 12 1.8 Z"),
                              ("f", "R 8.3 18 7.4 1.7 0.7 R 9.6 20.4 4.8 1.7 0.8")]),
    "chart": dict(layers=[("f", "R 3 13 4.4 8.5 0.8 R 9.8 8 4.4 13.5 0.8 R 16.6 3 4.4 18.5 0.8")]),
    "coin": dict(layers=[("f", "O 12 12 10 O 12 12 8.2 O 12 12 6.8 " + _star(12, 12.4, 4.4, 1.9))]),
    "money": dict(layers=[("f", "R 1.5 5.5 21 13 1.8 O 12 12 3.3 O 5.5 12 1.2 O 18.5 12 1.2")]),
    "shield": dict(layers=[("f", "M 12 1.8 L 20.4 5 L 20.4 11 C 20.4 16.2 16.9 20.3 12 22.2 C 7.1 20.3 3.6 16.2 3.6 11 "
                                 "L 3.6 5 Z")]),
    "check": dict(layers=[("s", "M 4.5 12.6 L 9.6 17.6 L 19.6 6.6")], stroke=3.2),
    "cross": dict(layers=[("s", "M 6 6 L 18 18 M 18 6 L 6 18")], stroke=3.2),
    "arrow": dict(layers=[("s", "M 3.5 12 L 19.5 12 M 13.2 5.7 L 19.5 12 L 13.2 18.3")], stroke=2.8),
    "truck": dict(layers=[("f", "R 1.2 4.5 13.6 11.5 1.2 M 16 7.8 L 19.8 7.8 L 22.8 11.8 L 22.8 16 L 16 16 Z"),
                          ("f", "O 6.5 18.2 2.6 O 6.5 18.2 1.1 O 18.4 18.2 2.6 O 18.4 18.2 1.1")]),
    "book": dict(layers=[("f", "M 1.8 4.6 C 4.9 3.7 8.5 4 11 5.8 L 11 20.2 C 8.5 18.5 4.9 18.2 1.8 19.1 Z "
                               "M 22.2 4.6 C 19.1 3.7 15.5 4 13 5.8 L 13 20.2 C 15.5 18.5 19.1 18.2 22.2 19.1 Z")]),
    "phone": dict(layers=[("f", "R 5.8 1.5 12.4 21 2.6 R 8 4.2 8 13.2 0.6 O 12 19.6 1.1")]),
    "mail": dict(layers=[("f", "R 1.8 4.6 20.4 14.8 2 M 3.6 6.9 L 12 12.6 L 20.4 6.9 L 20.4 8.9 L 12 14.7 L 3.6 8.9 Z")]),
    "globe": dict(layers=[("s", "O 12 12 9.2 E 12 12 4 9.2 M 2.8 12 L 21.2 12 M 4.2 7.6 L 19.8 7.6 M 4.2 16.4 L 19.8 16.4")],
                  stroke=1.7),
    "sun": dict(layers=[("f", "O 12 12 4.6"), ("s", _rays(12, 12, 7.4, 10.2, 8))], stroke=2.1),
    "drop": dict(layers=[("f", "M 12 1.8 C 12 1.8 4.8 10 4.8 14.6 C 4.8 18.8 8 22.2 12 22.2 C 16 22.2 19.2 18.8 19.2 14.6 "
                               "C 19.2 10 12 1.8 12 1.8 Z")]),
    "tools": dict(layers=[("f", "W 3.8 20.2 13.6 10.4 3.6"), ("f", "O 16.4 7.6 5.4 O 16.4 7.6 2.3")]),
    "star": dict(layers=[("f", _star(12, 12.8, 10.4, 4.3))]),
    "flag": dict(layers=[("f", "R 3.6 2 2.2 20.5 1.1 M 6.8 3.2 L 20.6 3.2 L 17.4 8 L 20.6 12.8 L 6.8 12.8 Z")]),
    "megaphone": dict(layers=[("f", "M 2.2 9.2 L 7.8 9.2 L 17.6 3.8 L 17.6 20.2 L 7.8 14.8 L 2.2 14.8 Z "
                                    "M 4.8 16 L 8.4 16 L 9.8 21 L 6.2 21 Z"),
                              ("s", "M 20.2 8.6 C 21.6 10.4 21.6 13.6 20.2 15.4")], stroke=1.8),
    "handshake": dict(layers=[("f", "R 0.8 7.4 3 8.6 0.6 R 20.2 7.4 3 8.6 0.6"),
                              ("f", "M 4.6 8.4 L 8.6 6.6 C 9.4 6.3 10.2 6.4 10.9 6.8 L 12 7.4 L 13.1 6.8 "
                                    "C 13.8 6.4 14.6 6.3 15.4 6.6 L 19.4 8.4 L 19.4 14.2 L 14.4 18.2 "
                                    "C 13.6 18.8 12.5 18.8 11.8 18.1 L 4.6 13.8 Z "
                                    "W 8.8 14.2 11 12 0.8 W 11.2 15.8 13.4 13.6 0.8 W 13.8 16.8 15.8 14.8 0.8")]),
    "gear": dict(layers=[("f", _gear(12, 12, 10.2, 7.6, 8, 3.2))]),
    "lock": dict(layers=[("s", "M 7.9 11 L 7.9 7.6 C 7.9 5.3 9.7 3.5 12 3.5 C 14.3 3.5 16.1 5.3 16.1 7.6 L 16.1 11"),
                         ("f", "R 4.6 10.4 14.8 11.6 2 O 12 15.4 1.7")], stroke=2.4),
    "search": dict(layers=[("s", "O 10.2 10.2 6.6 M 15.2 15.2 L 20.8 20.8")], stroke=2.7),
    "cart": dict(layers=[("s", "M 1.8 3.6 L 4.8 3.6 L 7.2 15 L 18.6 15 L 21.2 7.4 L 5.7 7.4"),
                         ("f", "O 8.6 19.4 1.8 O 17.2 19.4 1.8")], stroke=2.1),
    "cap": dict(layers=[("f", "M 12 3.6 L 23 9 L 12 14.4 L 1 9 Z"),
                        ("f", "M 5.8 11.6 L 12 14.6 L 18.2 11.6 L 18.2 16.2 C 18.2 16.2 15.8 18.8 12 18.8 "
                              "C 8.2 18.8 5.8 16.2 5.8 16.2 Z"),
                        ("s", "M 21 9.6 L 21 15.4")], stroke=1.4),
    "target": dict(layers=[("f", "O 12 12 10 O 12 12 7.6 O 12 12 5.2 O 12 12 2.8"), ("f", "O 12 12 1.4")]),
    "bolt": dict(layers=[("f", "M 13.6 1.8 L 4.4 13.6 L 10.9 13.6 L 9.4 22.2 L 19.6 9.6 L 13 9.6 Z")]),
    "cloud": dict(layers=[("f", "O 7.6 14 4.6"), ("f", "O 12.8 10.4 5.6"), ("f", "O 17.6 14.4 4.2"),
                          ("f", "R 7.6 13.4 10 5.2 0")]),
    "tree": dict(layers=[("f", "O 12 7.6 5.6"), ("f", "O 7.8 11.8 4.6"), ("f", "O 16.2 11.8 4.6"),
                         ("f", "R 10.9 13.5 2.2 8.7 0.6")]),
    "utensils": dict(layers=[("s", "M 5.6 2.6 L 5.6 8.6 C 5.6 10.2 6.6 11.2 8 11.2 C 9.4 11.2 10.4 10.2 10.4 8.6 "
                                   "L 10.4 2.6 M 8 2.6 L 8 21.4"),
                             ("f", "M 15.2 2.4 C 18.2 3.4 19.2 7.4 19.2 12.2 L 15.2 12.2 Z"),
                             ("f", "R 15.2 11 2.2 10.6 1.1")], stroke=1.9),
    "briefcase": dict(layers=[("s", "M 8.8 7 L 8.8 4.4 L 15.2 4.4 L 15.2 7"),
                              ("f", "R 1.8 7 20.4 13.6 2 R 10.6 12.4 2.8 2.2 0.5")], stroke=2.0),
    "document": dict(layers=[("f", "M 4.6 1.8 L 14.2 1.8 L 19.4 7 L 19.4 22.2 L 4.6 22.2 Z "
                                   "W 7.8 11.6 16.2 11.6 1.4 W 7.8 15 16.2 15 1.4 W 7.8 18.4 13 18.4 1.4")]),
    "trophy": dict(layers=[("f", "M 6 2.6 L 18 2.6 L 18 8.8 C 18 12.2 15.3 14.8 12 14.8 C 8.7 14.8 6 12.2 6 8.8 Z"),
                           ("s", "M 6 4.6 L 3.4 4.6 C 3.4 8.4 4.6 10.4 6.6 11 M 18 4.6 L 20.6 4.6 C 20.6 8.4 19.4 10.4 17.4 11"),
                           ("f", "R 10.9 14 2.2 4.4 0"), ("f", "R 7.4 18.2 9.2 3.2 1")], stroke=1.8),
    "bell": dict(layers=[("f", "M 12 2.6 C 8.3 2.6 6 5.6 6 9.6 L 6 14.8 L 3.8 18 L 20.2 18 L 18 14.8 L 18 9.6 "
                               "C 18 5.6 15.7 2.6 12 2.6 Z"), ("f", "O 12 20.2 2.1")]),
    "chat": dict(layers=[("f", "M 4.2 3.6 L 19.8 3.6 C 21.1 3.6 22.2 4.7 22.2 6 L 22.2 14.8 C 22.2 16.1 21.1 17.2 19.8 17.2 "
                               "L 10.2 17.2 L 5 21.4 L 5 17.2 L 4.2 17.2 C 2.9 17.2 1.8 16.1 1.8 14.8 L 1.8 6 "
                               "C 1.8 4.7 2.9 3.6 4.2 3.6 Z")]),
    "map": dict(layers=[("f", "M 1.8 5 L 8 2.8 L 8 19 L 1.8 21.2 Z M 9.2 2.8 L 14.8 5 L 14.8 21.2 L 9.2 19 Z "
                              "M 16 5 L 22.2 2.8 L 22.2 19 L 16 21.2 Z")]),
    "bag": dict(layers=[("s", "M 8.6 9.6 L 8.6 6.6 C 8.6 4.7 10.1 3.2 12 3.2 C 13.9 3.2 15.4 4.7 15.4 6.6 L 15.4 9.6"),
                        ("f", "M 4.2 7.8 L 19.8 7.8 L 18.8 21.6 L 5.2 21.6 Z")], stroke=1.9),
    "play": dict(layers=[("f", "O 12 12 10.2 M 9.6 7.4 L 16.8 12 L 9.6 16.6 Z")]),
    "camera": dict(layers=[("f", "R 8 4 8 3.6 1"), ("f", "R 1.8 6.6 20.4 14.2 2 O 12 13.6 4.6 O 12 13.6 2.4")]),
    "bus": dict(layers=[("f", "R 4 2.4 16 16.6 2.6 R 6.2 5 11.6 6.2 0.8 O 8 15.2 1.3 O 16 15.2 1.3"),
                        ("f", "R 5.6 18.4 3.2 3.4 0.9 R 15.2 18.4 3.2 3.4 0.9")]),
    "bike": dict(layers=[("s", "O 5.6 15.4 4 O 18.4 15.4 4 M 5.6 15.4 L 9.6 7.6 L 15.6 7.6 L 18.4 15.4 "
                               "M 9.6 7.6 L 12.4 15.4 L 15.6 7.6 M 8 5.6 L 11.2 5.6")], stroke=1.8),
    "sparkle": dict(layers=[("f", "M 12 1.8 C 12.9 8 16 11.1 22.2 12 C 16 12.9 12.9 16 12 22.2 C 11.1 16 8 12.9 1.8 12 "
                                  "C 8 11.1 11.1 8 12 1.8 Z")]),
    "plus": dict(layers=[("s", "M 12 4.5 L 12 19.5 M 4.5 12 L 19.5 12")], stroke=3.2),
    "info": dict(layers=[("f", "O 12 12 10.2 W 12 10.6 12 17.4 2.2 O 12 7.2 1.4")]),
    "hourglass": dict(layers=[("f", "R 4.6 1.8 14.8 2.4 1 R 4.6 19.8 14.8 2.4 1"),
                              ("f", "M 6.4 4.6 L 17.6 4.6 C 17.6 8.4 14.6 10.6 13.4 12 C 14.6 13.4 17.6 15.6 17.6 19.4 "
                                    "L 6.4 19.4 C 6.4 15.6 9.4 13.4 10.6 12 C 9.4 10.6 6.4 8.4 6.4 4.6 Z "
                                    "M 8.6 6.6 L 15.4 6.6 C 15 8.4 13.2 9.8 12 11 C 10.8 9.8 9 8.4 8.6 6.6 Z")]),
    "key": dict(layers=[("f", "O 7.6 12 5.4 O 7.6 12 2.2"), ("f", "W 12.4 12 22 12 2.6"),
                        ("f", "W 17.4 12 17.4 16.4 2.2 W 20.8 12 20.8 15.4 2.2")]),
}

ALIASES = {
    "trash": "bin", "users": "people", "team": "people", "user": "person", "location": "pin", "idea": "lightbulb",
    "time": "clock", "email": "mail", "world": "globe", "settings": "gear", "security": "shield", "growth": "chart",
    "food": "utensils", "delivery": "truck", "learn": "book", "education": "cap", "water": "drop", "wrench": "tools",
    "message": "chat", "goal": "target", "energy": "bolt", "plant": "sprout", "nature": "leaf", "event": "calendar",
    "award": "trophy", "work": "briefcase", "shop": "bag", "video": "play", "photo": "camera", "transit": "bus",
    "cycle": "recycle", "announce": "megaphone", "partner": "handshake", "alert": "bell", "yes": "check", "no": "cross",
}


class IconError(ValueError):
    pass


def names():
    return sorted(ICONS)


def resolve(name):
    key = str(name).strip().lower().replace(" ", "_").replace("-", "_")
    key = ALIASES.get(key, key)
    if key not in ICONS:
        raise IconError("unknown icon %r; choose from %s" % (name, ", ".join(names())))
    return key


_TOKEN = re.compile(r"[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?")
_ARGS = {"M": 2, "L": 2, "H": 1, "V": 1, "C": 6, "Q": 4, "Z": 0, "O": 3, "E": 4, "R": 5, "W": 5}
KAPPA = 0.5522847498


def _ellipse(cx, cy, rx, ry):
    pts = [(cx + rx, cy), (cx, cy + ry), (cx - rx, cy), (cx, cy - ry)]
    ctrl = [((cx + rx, cy + ry * KAPPA), (cx + rx * KAPPA, cy + ry)),
            ((cx - rx * KAPPA, cy + ry), (cx - rx, cy + ry * KAPPA)),
            ((cx - rx, cy - ry * KAPPA), (cx - rx * KAPPA, cy - ry)),
            ((cx + rx * KAPPA, cy - ry), (cx + rx, cy - ry * KAPPA))]
    segs = [("C", ctrl[i][0], ctrl[i][1], pts[(i + 1) % 4]) for i in range(4)]
    return {"start": pts[0], "segs": segs, "closed": True}


def _rrect(x, y, w, h, r):
    r = max(0.0, min(r, w / 2.0, h / 2.0))
    if r == 0:
        pts = [(x + w, y), (x + w, y + h), (x, y + h)]
        return {"start": (x, y), "segs": [("L", p) for p in pts] + [("L", (x, y))], "closed": True}
    k = r * (1 - KAPPA)
    segs = [("L", (x + w - r, y)), ("C", (x + w - k, y), (x + w, y + k), (x + w, y + r)),
            ("L", (x + w, y + h - r)), ("C", (x + w, y + h - k), (x + w - k, y + h), (x + w - r, y + h)),
            ("L", (x + r, y + h)), ("C", (x + k, y + h), (x, y + h - k), (x, y + h - r)),
            ("L", (x, y + r)), ("C", (x, y + k), (x + k, y), (x + r, y))]
    return {"start": (x + r, y), "segs": segs, "closed": True}


def _bar(x1, y1, x2, y2, w):
    dx, dy = x2 - x1, y2 - y1
    length = math.hypot(dx, dy) or 1.0
    nx, ny = -dy / length * w / 2.0, dx / length * w / 2.0
    pts = [(x1 + nx, y1 + ny), (x2 + nx, y2 + ny), (x2 - nx, y2 - ny), (x1 - nx, y1 - ny)]
    return {"start": pts[0], "segs": [("L", p) for p in pts[1:]] + [("L", pts[0])], "closed": True}


def parse(data):
    tokens = _TOKEN.findall(data)
    subpaths, cur, pos, i = [], None, (0.0, 0.0), 0
    while i < len(tokens):
        cmd = tokens[i]
        if cmd not in _ARGS:
            raise IconError("bad path command %r" % cmd)
        n = _ARGS[cmd]
        try:
            v = [float(t) for t in tokens[i + 1:i + 1 + n]]
        except ValueError:
            raise IconError("bad number after %r" % cmd)
        if len(v) != n:
            raise IconError("%r needs %d numbers" % (cmd, n))
        i += 1 + n
        if cmd in "OERW":
            shape = {"O": lambda: _ellipse(v[0], v[1], v[2], v[2]), "E": lambda: _ellipse(*v),
                     "R": lambda: _rrect(*v), "W": lambda: _bar(*v)}[cmd]()
            subpaths.append(shape)
            cur = None
            continue
        if cmd == "M":
            cur = {"start": (v[0], v[1]), "segs": [], "closed": False}
            subpaths.append(cur)
            pos = (v[0], v[1])
            continue
        if cur is None:
            raise IconError("path must start with M")
        if cmd == "Z":
            cur["closed"] = True
            pos = cur["start"]
            cur = None
            continue
        if cmd == "L":
            pos = (v[0], v[1])
            cur["segs"].append(("L", pos))
        elif cmd == "H":
            pos = (v[0], pos[1])
            cur["segs"].append(("L", pos))
        elif cmd == "V":
            pos = (pos[0], v[0])
            cur["segs"].append(("L", pos))
        elif cmd == "C":
            cur["segs"].append(("C", (v[0], v[1]), (v[2], v[3]), (v[4], v[5])))
            pos = (v[4], v[5])
        elif cmd == "Q":
            q, end = (v[0], v[1]), (v[2], v[3])
            c1 = (pos[0] + 2.0 / 3.0 * (q[0] - pos[0]), pos[1] + 2.0 / 3.0 * (q[1] - pos[1]))
            c2 = (end[0] + 2.0 / 3.0 * (q[0] - end[0]), end[1] + 2.0 / 3.0 * (q[1] - end[1]))
            cur["segs"].append(("C", c1, c2, end))
            pos = end
    return subpaths


def _points(sub):
    pts = [sub["start"]]
    for seg in sub["segs"]:
        pts.extend(seg[1:])
    return pts


def _area(sub):
    pts = _points(sub)
    return sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1]
               for i in range(len(pts))) / 2.0


def _inside(point, sub):
    x, y = point
    pts = _points(sub)
    hit = False
    for i in range(len(pts)):
        (x1, y1), (x2, y2) = pts[i], pts[(i + 1) % len(pts)]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / ((y2 - y1) or 1e-9) + x1:
            hit = not hit
    return hit


def _centroid(sub):
    pts = _points(sub)
    return sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)


def _reverse(sub):
    nodes = [sub["start"]] + [seg[-1] for seg in sub["segs"]]
    segs = []
    for k in range(len(sub["segs"]) - 1, -1, -1):
        seg, back = sub["segs"][k], nodes[k]
        segs.append(("C", seg[2], seg[1], back) if seg[0] == "C" else ("L", back))
    return {"start": nodes[-1], "segs": segs, "closed": sub["closed"]}


def orient(subpaths):
    out = []
    for sub in subpaths:
        if not sub["closed"]:
            out.append(sub)
            continue
        probe = _centroid(sub)
        depth = sum(1 for other in subpaths if other is not sub and other["closed"] and abs(_area(other)) > abs(_area(sub))
                    and _inside(probe, other))
        want_positive = depth % 2 == 0
        out.append(sub if (_area(sub) > 0) == want_positive else _reverse(sub))
    return out


def _pt(p):
    return '<a:pt x="%d" y="%d"/>' % (int(round(p[0] * SCALE)), int(round(p[1] * SCALE)))


def _path_xml(subpaths):
    out = []
    for sub in subpaths:
        out.append("<a:moveTo>%s</a:moveTo>" % _pt(sub["start"]))
        for seg in sub["segs"]:
            if seg[0] == "L":
                out.append("<a:lnTo>%s</a:lnTo>" % _pt(seg[1]))
            else:
                out.append("<a:cubicBezTo>%s%s%s</a:cubicBezTo>" % (_pt(seg[1]), _pt(seg[2]), _pt(seg[3])))
        if sub["closed"]:
            out.append("<a:close/>")
    return "".join(out)


def geometry(name):
    icon = ICONS[resolve(name)]
    size = int(GRID * SCALE)
    paths = []
    for layer in icon["layers"]:
        mode, data = layer[0], layer[1]
        subs = parse(data)
        if mode == "f":
            paths.append('<a:path w="%d" h="%d" stroke="0">%s</a:path>' % (size, size, _path_xml(orient(subs))))
        else:
            paths.append('<a:path w="%d" h="%d" fill="none">%s</a:path>' % (size, size, _path_xml(subs)))
    xml = ('<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/>'
           '<a:pathLst>%s</a:pathLst></a:custGeom>' % "".join(paths))
    has_stroke = any(layer[0] == "s" for layer in icon["layers"])
    return xml, (icon.get("stroke", 2.0) if has_stroke else None)
