#!/usr/bin/env python3
"""Static checks on a .pptx: bounds, overlap, text fit, size floor, contrast, placeholders, notes. Standard library only."""
from __future__ import annotations

import argparse
import json
import os
import posixpath
import re
import sys
import zipfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import deckkit  # noqa: E402
import safexml  # noqa: E402

A = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
P = "{http://schemas.openxmlformats.org/presentationml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
C = "{http://schemas.openxmlformats.org/drawingml/2006/chart}"
REL_NS = "{http://schemas.openxmlformats.org/package/2006/relationships}"
LEFTOVER = re.compile(r"click to (add|edit)|lorem ipsum|\bTODO\b|\bTBD\b|\bXXX+\b|\[(insert|your|add|name|date)[^\]]*\]|\{\{|your text here",
                      re.I)
EDGE_WARN = 0.4 * deckkit.EMU
SCHEME_MAP = {"bg1": "lt1", "tx1": "dk1", "bg2": "lt2", "tx2": "dk2"}


class Package:
    def __init__(self, path):
        self.zip = zipfile.ZipFile(path)
        self.names = set(self.zip.namelist())
        self._xml = {}

    def xml(self, name):
        if name not in self._xml:
            self._xml[name] = safexml.fromstring(self.zip.read(name))
        return self._xml[name]

    def rels(self, part):
        folder, base = posixpath.split(part)
        rel_name = posixpath.join(folder, "_rels", base + ".rels")
        if rel_name not in self.names:
            return {}
        out = {}
        for rel in self.xml(rel_name):
            target = rel.get("Target", "")
            if rel.get("TargetMode") == "External":
                continue
            path = target.lstrip("/") if target.startswith("/") else posixpath.normpath(posixpath.join(folder, target))
            out[rel.get("Id")] = (rel.get("Type", "").rsplit("/", 1)[-1], path)
        return out

    def bytes(self, name):
        return self.zip.read(name)


def ph_of(shape):
    for tag in ("nvSpPr", "nvPicPr", "nvGraphicFramePr"):
        nv = shape.find(P + tag)
        if nv is not None:
            ph = nv.find(P + "nvPr/" + P + "ph")
            return ph
    return None


def cnv_of(shape):
    for tag in ("nvSpPr", "nvPicPr", "nvGraphicFramePr"):
        nv = shape.find(P + tag)
        if nv is not None:
            return nv.find(P + "cNvPr")
    return None


def family(ph):
    kind = ph.get("type", "obj")
    if kind in ("title", "ctrTitle"):
        return "title"
    if kind in ("ftr", "sldNum", "dt", "pic"):
        return kind
    return "body"


def match_ph(ph, candidates):
    idx = ph.get("idx")
    if idx is not None:
        for cand in candidates:
            cph = ph_of(cand)
            if cph is not None and cph.get("idx") == idx and family(cph) == family(ph):
                return cand
    for cand in candidates:
        cph = ph_of(cand)
        if cph is not None and family(cph) == family(ph) and (idx is None or cph.get("idx") is None or family(ph) != "body"):
            return cand
    return None


def shapes_of(root):
    tree = root.find(P + "cSld/" + P + "spTree")
    if tree is None:
        return []
    return [c for c in tree if c.tag in (P + "sp", P + "pic", P + "graphicFrame", P + "grpSp", P + "cxnSp")]


def xfrm_of(shape):
    node = shape.find(P + "spPr/" + A + "xfrm")
    if node is None:
        node = shape.find(P + "xfrm")
    if node is None:
        return None
    off, ext = node.find(A + "off"), node.find(A + "ext")
    if off is None or ext is None:
        return None
    return int(off.get("x")), int(off.get("y")), int(ext.get("cx")), int(ext.get("cy"))


class Theme:
    def __init__(self, pkg, master_part):
        self.colors = {}
        self.map = {}
        master = pkg.xml(master_part)
        cmap = master.find(P + "clrMap")
        if cmap is not None:
            self.map = dict(cmap.attrib)
        for rid, (kind, path) in pkg.rels(master_part).items():
            if kind == "theme":
                scheme = pkg.xml(path).find(".//" + A + "clrScheme")
                if scheme is not None:
                    for child in scheme:
                        name = child.tag.replace(A, "")
                        inner = child[0] if len(child) else None
                        if inner is None:
                            continue
                        val = inner.get("val") if inner.tag == A + "srgbClr" else inner.get("lastClr")
                        if val:
                            self.colors[name] = val.upper()

    def resolve(self, fill_parent):
        if fill_parent is None:
            return None
        solid = fill_parent.find(A + "solidFill")
        if solid is None:
            return None
        node = solid[0] if len(solid) else None
        if node is None:
            return None
        if node.tag == A + "srgbClr":
            return node.get("val").upper()
        if node.tag == A + "schemeClr":
            name = node.get("val")
            name = self.map.get(name, name)
            name = SCHEME_MAP.get(name, name)
            return self.colors.get(name)
        return None


def lvl_props(style, lvl, theme):
    out = {}
    if style is None:
        return out
    node = style.find(A + "lvl%dpPr" % (lvl + 1))
    if node is None:
        return out
    for key in ("marL", "indent", "algn"):
        if node.get(key) is not None:
            out[key] = node.get(key)
    spc = node.find(A + "spcBef/" + A + "spcPts")
    if spc is not None:
        out["spcBef"] = int(spc.get("val")) / 100.0
    line = node.find(A + "lnSpc/" + A + "spcPts")
    if line is not None:
        out["lnPts"] = int(line.get("val")) / 100.0
    if node.find(A + "buNone") is not None:
        out["bullet"] = False
    elif node.find(A + "buChar") is not None or node.find(A + "buAutoNum") is not None:
        out["bullet"] = True
    rpr = node.find(A + "defRPr")
    if rpr is not None:
        if rpr.get("sz"):
            out["sz"] = int(rpr.get("sz")) / 100.0
        if rpr.get("b") is not None:
            out["b"] = rpr.get("b") in ("1", "true")
        color = theme.resolve(rpr)
        if color:
            out["color"] = color
        latin = rpr.find(A + "latin")
        if latin is not None and latin.get("typeface"):
            out["font"] = latin.get("typeface")
    return out


class Deck:
    def __init__(self, path):
        self.pkg = Package(path)
        pres = self.pkg.xml("ppt/presentation.xml")
        rels = self.pkg.rels("ppt/presentation.xml")
        self.slides = []
        for sid in pres.findall(P + "sldIdLst/" + P + "sldId"):
            kind, part = rels[sid.get(R + "id")]
            self.slides.append(part)
        self.default_style = pres.find(P + "defaultTextStyle")
        self.width, self.height = deckkit.SLIDE_W, deckkit.SLIDE_H
        size = pres.find(P + "sldSz")
        if size is not None:
            self.width, self.height = int(size.get("cx")), int(size.get("cy"))


def slide_context(deck, slide_part):
    pkg = deck.pkg
    rels = pkg.rels(slide_part)
    layout_part = next((p for k, p in rels.values() if k == "slideLayout"), None)
    master_part = None
    if layout_part:
        master_part = next((p for k, p in pkg.rels(layout_part).values() if k == "slideMaster"), None)
    return rels, layout_part, master_part


def background(pkg, theme, parts):
    for part in parts:
        if not part:
            continue
        bg = pkg.xml(part).find(P + "cSld/" + P + "bg")
        if bg is None:
            continue
        node = bg.find(P + "bgPr")
        if node is None:
            node = bg.find(P + "bgRef")
            if node is not None:
                solid = safexml.Element(A + "solidFill")
                if len(node):
                    solid.append(node[0])
                holder = safexml.Element("x")
                holder.append(solid)
                color = theme.resolve(holder)
                if color:
                    return color
            continue
        color = theme.resolve(node)
        if color:
            return color
    return None


def para_text(p):
    out = []
    for node in p.iter():
        if node.tag == A + "t" and node.text:
            out.append(node.text)
        elif node.tag == A + "br":
            out.append("\n")
    return "".join(out)


def validate_package(path):
    problems = []
    with zipfile.ZipFile(path) as z:
        names = [n for n in z.namelist() if not n.endswith("/")]
        present = set(names)
        if len(names) != len(present):
            problems.append(("error", "duplicate entries in the archive"))
        if "[Content_Types].xml" not in present:
            return problems + [("error", "[Content_Types].xml is missing")]
        parsed = {}
        for n in names:
            if n.endswith((".xml", ".rels")):
                try:
                    parsed[n] = safexml.fromstring(z.read(n))
                except safexml.ParseError as exc:
                    problems.append(("error", "%s is not well-formed XML: %s" % (n, exc)))
        ct = parsed.get("[Content_Types].xml")
        defaults, overrides = set(), set()
        if ct is not None:
            for node in ct:
                if node.tag.endswith("Default"):
                    defaults.add(node.get("Extension", "").lower())
                elif node.tag.endswith("Override"):
                    overrides.add(node.get("PartName", "").lstrip("/"))
        for n in names:
            if n == "[Content_Types].xml":
                continue
            if n not in overrides and n.rsplit(".", 1)[-1].lower() not in defaults:
                problems.append(("error", "%s has no content type" % n))
        for part in sorted(overrides - present):
            problems.append(("warn", "content type declared for missing part %s" % part))
        for n, root in parsed.items():
            if not n.endswith(".rels"):
                continue
            folder = posixpath.dirname(posixpath.dirname(n))
            for rel in root:
                if rel.get("TargetMode") == "External":
                    continue
                target = rel.get("Target", "")
                path_ = target.lstrip("/") if target.startswith("/") else posixpath.normpath(posixpath.join(folder, target))
                if path_ not in present:
                    problems.append(("error", "%s points to missing part %s" % (n, path_)))
        pres = parsed.get("ppt/presentation.xml")
        if pres is not None:
            ids = [e.get("id") for e in pres.iter(P + "sldId")]
            if len(ids) != len(set(ids)) or any(int(i) < 256 for i in ids):
                problems.append(("error", "slide ids must be unique and at least 256"))
    return problems


class Findings:
    def __init__(self):
        self.errors = []
        self.warnings = []

    def add(self, kind, slide, shape, check, detail):
        item = {"slide": slide, "shape": shape, "check": check, "detail": detail}
        target = self.errors if kind == "error" else self.warnings
        if item not in target:
            target.append(item)


class SlideContext:
    """What one slide inherits from: its layout, master and theme, and the background they resolve to."""

    def __init__(self, deck, slide_part):
        pkg = deck.pkg
        self.rels, layout_part, master_part = slide_context(deck, slide_part)
        self.slide = pkg.xml(slide_part)
        self.layout = pkg.xml(layout_part) if layout_part else None
        self.master = pkg.xml(master_part) if master_part else None
        self.theme = Theme(pkg, master_part) if master_part else Theme.__new__(Theme)
        if not master_part:
            self.theme.colors, self.theme.map = {}, {}
        self.layout_shapes = shapes_of(self.layout) if self.layout is not None else []
        self.master_shapes = shapes_of(self.master) if self.master is not None else []
        self.bg = background(pkg, self.theme, [slide_part, layout_part, master_part])
        self.tx_styles = self.master.find(P + "txStyles") if self.master is not None else None


class Placed:
    """One slide shape with the layout and master shapes it inherits from and its resolved geometry."""

    def __init__(self, shape, name, ph, lshape, mshape, geom):
        self.shape, self.name, self.ph, self.lshape, self.mshape = shape, name, ph, lshape, mshape
        self.x, self.y, self.w, self.h = geom


def check_notes(pkg, rels, number, require_notes, add):
    notes_part = next((p for k, p in rels.values() if k == "notesSlide"), None)
    notes_text = ""
    if notes_part and notes_part in pkg.names:
        for sp in shapes_of(pkg.xml(notes_part)):
            ph = ph_of(sp)
            if ph is not None and ph.get("type") == "body":
                notes_text = " ".join(para_text(p) for p in sp.iter(A + "p")).strip()
    if not notes_text:
        add("error" if require_notes else "warn", number, "", "notes", "no speaker notes")


def text_style_chain(deck, ctx, placed, tx):
    chain = []
    if placed.ph is not None:
        if ctx.tx_styles is not None:
            chain.append(ctx.tx_styles.find(P + {"title": "titleStyle", "body": "bodyStyle"}.get(family(placed.ph), "otherStyle")))
        for holder in (placed.mshape, placed.lshape):
            if holder is not None and holder.find(P + "txBody/" + A + "lstStyle") is not None:
                chain.append(holder.find(P + "txBody/" + A + "lstStyle"))
    else:
        chain.append(deck.default_style)
    chain.append(tx.find(A + "lstStyle"))
    return chain


def body_insets(placed):
    body_chain = [placed.shape.find(P + "txBody/" + A + "bodyPr")]
    for holder in (placed.lshape, placed.mshape):
        if holder is not None:
            body_chain.append(holder.find(P + "txBody/" + A + "bodyPr"))
    insets = {"lIns": 91440, "tIns": 45720, "rIns": 91440, "bIns": 45720}
    autofit = False
    seen = set()
    for bp in body_chain:
        if bp is None:
            continue
        for key in insets:
            if bp.get(key) is not None and key not in seen:
                insets[key] = int(bp.get(key))
                seen.add(key)
        if bp.find(A + "normAutofit") is not None:
            autofit = True
    return insets, autofit


def paragraph_props(p, chain, theme):
    ppr = p.find(A + "pPr")
    lvl = int(ppr.get("lvl", "0")) if ppr is not None else 0
    props = {}
    for style in chain:
        props.update(lvl_props(style, lvl, theme))
    if ppr is not None:
        for key in ("marL", "indent", "algn"):
            if ppr.get(key) is not None:
                props[key] = ppr.get(key)
        if ppr.find(A + "buNone") is not None:
            props["bullet"] = False
        for tag, key in (("spcBef", "spcBef"), ("lnSpc", "lnPts")):
            node = ppr.find(A + tag + "/" + A + "spcPts")
            if node is not None:
                props[key] = int(node.get("val")) / 100.0
    return props


def run_style(p, props, theme):
    run = p.find(A + "r")
    rpr = run.find(A + "rPr") if run is not None else None
    size = props.get("sz", 18.0)
    bold = props.get("b", False)
    color = props.get("color")
    if rpr is not None:
        if rpr.get("sz"):
            size = int(rpr.get("sz")) / 100.0
        if rpr.get("b") is not None:
            bold = rpr.get("b") in ("1", "true")
        rc = theme.resolve(rpr)
        if rc:
            color = rc
    return size, bold, color


def check_run_style(number, name, size, bold, color, bg_here, is_chrome, add):
    if size < deckkit.MIN_TEXT_PT:
        add("error", number, name, "min_font", "text is %gpt; the floor is %dpt" % (size, deckkit.MIN_TEXT_PT))
    elif size < 16 and not is_chrome and name != "Source":
        add("warn", number, name, "small_text", "text is %gpt; body text should be 18pt or more" % size)
    if color and bg_here:
        ratio = deckkit.contrast(color, bg_here)
        large = size >= 24 or (bold and size >= 18.66)
        need = 3.0 if large else 4.5
        if ratio < need:
            add("error", number, name, "contrast", "text %s on %s is %.1f:1, needs %.1f" % (color, bg_here, ratio, need))


def inside(p, q):
    slack = 0.02 * deckkit.EMU
    return (p[1] >= q[1] - slack and p[2] >= q[2] - slack and p[1] + p[3] <= q[1] + q[3] + slack
            and p[2] + p[4] <= q[2] + q[4] + slack)


def overlaps_badly(a, b):
    ix = min(a[1] + a[3], b[1] + b[3]) - max(a[1], b[1])
    iy = min(a[2] + a[4], b[2] + b[4]) - max(a[2], b[2])
    if ix <= 0 or iy <= 0:
        return False
    inter = ix * iy
    small = min(a[3] * a[4], b[3] * b[4])
    if small <= 0 or inter / float(small) < 0.1:
        return False
    return not (inside(a, b) or inside(b, a))


class SlideChecker:
    def __init__(self, deck, number, ctx, add, titles):
        self.deck, self.number, self.ctx, self.add, self.titles = deck, number, ctx, add, titles
        self.boxes = []
        self.underlays = []
        self.has_title = False

    def run(self, require_notes):
        check_notes(self.deck.pkg, self.ctx.rels, self.number, require_notes, self.add)
        for shape in shapes_of(self.ctx.slide):
            self.check_shape(shape)
        if not self.has_title:
            self.add("warn", self.number, "", "title", "slide has no title placeholder with text")
        self.check_overlaps()

    def check_shape(self, shape):
        ctx = self.ctx
        cnv = cnv_of(shape)
        name = cnv.get("name", "") if cnv is not None else ""
        ph = ph_of(shape)
        lshape = match_ph(ph, ctx.layout_shapes) if ph is not None else None
        mshape = match_ph(ph, ctx.master_shapes) if ph is not None else None
        geom = xfrm_of(shape) or (xfrm_of(lshape) if lshape is not None else None) or (xfrm_of(mshape) if mshape is not None else None)
        if geom is None:
            return
        x, y, w, h = geom
        deck = self.deck
        if x < -0.01 * deck.width or y < -0.01 * deck.height or x + w > 1.01 * deck.width or y + h > 1.01 * deck.height:
            self.add("error", self.number, name, "out_of_bounds", "shape extends past the slide edge")
        if shape.tag == P + "pic":
            self.check_picture(shape, cnv, name, geom)
        elif shape.tag == P + "graphicFrame":
            self.check_frame(shape, name, geom)
        elif shape.tag == P + "sp":
            self.check_shape_text(Placed(shape, name, ph, lshape, mshape, geom))

    def check_picture(self, shape, cnv, name, geom):
        x, y, w, h = geom
        number = self.number
        blip = shape.find(P + "blipFill/" + A + "blip")
        descr = cnv.get("descr", "") if cnv is not None else ""
        if not descr.strip():
            self.add("warn", number, name, "alt_text", "picture has no alt text")
        if blip is not None and blip.get(R + "embed") in self.ctx.rels:
            media = self.ctx.rels[blip.get(R + "embed")][1]
            try:
                iw, ih = deckkit.image_size(self.deck.pkg.bytes(media))
                src = shape.find(P + "blipFill/" + A + "srcRect")
                l = t = r = b = 0
                if src is not None:
                    l, t, r, b = (int(src.get(k, "0")) for k in ("l", "t", "r", "b"))
                vis_w = iw * (1 - (l + r) / 100000.0)
                vis_h = ih * (1 - (t + b) / 100000.0)
                if vis_h > 0 and h > 0 and abs((vis_w / vis_h) / (w / float(h)) - 1) > 0.03:
                    self.add("error", number, name, "stretched_image", "picture is stretched: fill and crop it instead")
            except Exception:
                pass
        self.boxes.append((name, x, y, w, h, True))

    def check_frame(self, shape, name, geom):
        x, y, w, h = geom
        self.boxes.append((name, x, y, w, h, False))
        uri = shape.find(".//" + A + "graphicData")
        if uri is not None and uri.get("uri", "").endswith("/chart"):
            self.check_chart(uri, name)
        if uri is not None and uri.get("uri", "").endswith("/table"):
            check_table(shape, self.number, name, self.ctx.theme, self.add)

    def check_chart(self, uri, name):
        number, rels, pkg = self.number, self.ctx.rels, self.deck.pkg
        ch = uri.find(C + "chart")
        rid = ch.get(R + "id") if ch is not None else None
        if rid in rels and rels[rid][1] in pkg.names:
            cx = pkg.xml(rels[rid][1])
            if not list(cx.iter(C + "ser")):
                self.add("error", number, name, "chart", "chart has no series")
            for node in cx.iter(A + "defRPr"):
                if node.get("sz") and int(node.get("sz")) < 1200:
                    self.add("error", number, name, "min_font", "chart text under 12 pt")
                    break
            if cx.find(C + "externalData") is None:
                self.add("warn", number, name, "chart", "chart has no embedded workbook, so Edit Data will not open")

    def underlay_beneath(self, placed):
        cx_, cy_ = placed.x + placed.w / 2.0, placed.y + placed.h / 2.0
        for ux, uy, uw, uh, ucolor in reversed(self.underlays):
            if ux <= cx_ <= ux + uw and uy <= cy_ <= uy + uh:
                return ucolor
        return None

    def check_shape_text(self, placed):
        shape, name, ph = placed.shape, placed.name, placed.ph
        number, theme = self.number, self.ctx.theme
        kind = ph.get("type", "obj") if ph is not None else None
        tx = shape.find(P + "txBody")
        fill = theme.resolve(shape.find(P + "spPr"))
        prst = shape.find(P + "spPr/" + A + "prstGeom")
        beneath = None
        if not fill:
            beneath = self.underlay_beneath(placed)
        if fill and prst is not None and prst.get("prst") in ("rect", "roundRect"):
            self.underlays.append((placed.x, placed.y, placed.w, placed.h, fill))
        text = " ".join(para_text(p) for p in tx.iter(A + "p")).strip() if tx is not None else ""
        is_chrome = kind in ("ftr", "sldNum", "dt")
        if ph is not None and not text and not is_chrome:
            self.add("error", number, name, "empty_placeholder", "placeholder has no content: fill it or delete it")
        if text and LEFTOVER.search(text):
            self.add("error", number, name, "leftover_text", "placeholder wording left in: %r" % LEFTOVER.search(text).group(0))
        if ph is not None and family(ph) == "title" and text:
            self.has_title = True
            self.titles.setdefault(text.lower(), []).append(number)
        if text or fill:
            self.boxes.append((name, placed.x, placed.y, placed.w, placed.h, False))
        if text and not is_chrome and (placed.x < EDGE_WARN or placed.y < EDGE_WARN * 0.5
                                       or placed.x + placed.w > self.deck.width - EDGE_WARN):
            self.add("warn", number, name, "margin", "text box is within 0.4 in of the slide edge")
        if tx is None or not text:
            return
        self.check_text_fit(placed, tx, fill or beneath or self.ctx.bg, is_chrome)

    def check_text_fit(self, placed, tx, bg_here, is_chrome):
        chain = text_style_chain(self.deck, self.ctx, placed, tx)
        insets, autofit = body_insets(placed)
        total_h, first = 0.0, True
        for p in tx.findall(A + "p"):
            ptext = para_text(p)
            if not ptext.strip():
                continue
            height, space_before = self.paragraph_height(p, ptext, chain, placed, insets, bg_here, is_chrome)
            total_h += height + (0 if first else space_before)
            first = False
        avail_h = (placed.h - insets["tIns"] - insets["bIns"]) / 12700.0
        if total_h > avail_h * 1.02:
            over = total_h / avail_h
            severity = "error" if over > 1.1 and not autofit else "warn"
            self.add(severity, self.number, placed.name, "overflow", "text needs about %.0fpt of %.0fpt" % (total_h, avail_h))

    def paragraph_height(self, p, ptext, chain, placed, insets, bg_here, is_chrome):
        props = paragraph_props(p, chain, self.ctx.theme)
        size, bold, color = run_style(p, props, self.ctx.theme)
        check_run_style(self.number, placed.name, size, bold, color, bg_here, is_chrome, self.add)
        marl = int(props.get("marL", 0)) if props.get("bullet", True) or "marL" in props else 0
        avail = (placed.w - insets["lIns"] - insets["rIns"] - marl) / 12700.0
        lines = deckkit.count_lines(ptext.replace("\n", " "), size, bold, avail) + ptext.count("\n")
        return lines * props.get("lnPts", size * deckkit.LINE_FACTOR), props.get("spcBef", 0)

    def check_overlaps(self):
        boxes = self.boxes
        obstacles = [b for b in boxes]
        for s in self.ctx.layout_shapes:
            if ph_of(s) is None and s.tag == P + "sp" and self.ctx.theme.resolve(s.find(P + "spPr")):
                g = xfrm_of(s)
                if g:
                    obstacles.append(("(layout shape)", g[0], g[1], g[2], g[3], True))
        for i in range(len(boxes)):
            for j in range(len(obstacles)):
                a, b = boxes[i], obstacles[j]
                if b in boxes and boxes.index(b) <= i:
                    continue
                if a[5] and b[5]:
                    continue
                if overlaps_badly(a, b):
                    self.add("error", self.number, "%s / %s" % (a[0], b[0]), "overlap", "shapes overlap")


def analyse(path, expect_slides=None, require_notes=False):
    deck = Deck(path)
    findings = Findings()
    add = findings.add
    for kind, detail in validate_package(path):
        add(kind, 0, "", "package", detail)
    if expect_slides is not None and len(deck.slides) != expect_slides:
        add("error", 0, "", "slide_count", "deck has %d slides, %d were asked for" % (len(deck.slides), expect_slides))
    titles = {}
    layouts_used = []
    for number, slide_part in enumerate(deck.slides, 1):
        ctx = SlideContext(deck, slide_part)
        if ctx.layout is not None:
            layouts_used.append(ctx.layout.find(P + "cSld").get("name", ""))
        SlideChecker(deck, number, ctx, add, titles).run(require_notes)
    for text, where in titles.items():
        if len(where) > 1:
            add("warn", where[1], "", "duplicate_title", "same title as slide %d" % where[0])
    return {"file": os.path.basename(path), "slides": len(deck.slides), "layouts": layouts_used,
            "ok": not findings.errors, "errors": findings.errors, "warnings": findings.warnings}


def check_table(shape, number, name, theme, add):
    for tc in shape.iter(A + "tc"):
        fill = theme.resolve(tc.find(A + "tcPr"))
        for run in tc.iter(A + "r"):
            rpr = run.find(A + "rPr")
            if rpr is None:
                continue
            size = int(rpr.get("sz", "1800")) / 100.0
            if size < 14:
                add("warn", number, name, "small_text", "table text is %gpt; 14pt or more reads from the back of a room" % size)
            color = theme.resolve(rpr)
            if color and fill and deckkit.contrast(color, fill) < 4.5:
                add("error", number, name, "contrast", "table text %s on %s is under 4.5:1" % (color, fill))
                return


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("deck")
    parser.add_argument("--expect-slides", type=int)
    parser.add_argument("--require-notes", action="store_true")
    args = parser.parse_args(argv)
    try:
        result = analyse(args.deck, args.expect_slides, args.require_notes)
    except (zipfile.BadZipFile, KeyError, safexml.ParseError) as exc:
        result = {"file": os.path.basename(args.deck), "ok": False, "errors": [{"slide": 0, "shape": "", "check": "package", "detail": str(exc)}],
                  "warnings": []}
    print(json.dumps(result, indent=1))
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
