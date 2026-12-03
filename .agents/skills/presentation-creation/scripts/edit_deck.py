#!/usr/bin/env python3
"""Targeted edits to an existing .pptx. Parts the edit does not touch are copied byte for byte."""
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
import deck_check  # noqa: E402
import deckkit  # noqa: E402
from safexml import escape, unescape  # noqa: E402

REL = deckkit.REL
ROOT_NS = deckkit.ROOT_NS
XML_HEAD = deckkit.XML_HEAD
FLAGS = re.DOTALL


class EditError(ValueError):
    pass


class Pkg:
    def __init__(self, path):
        with zipfile.ZipFile(path) as z:
            self.infos = {i.filename: i for i in z.infolist()}
            self.order = [i.filename for i in z.infolist()]
            self.data = {n: z.read(n) for n in self.order}

    def text(self, name):
        return self.data[name].decode("utf-8")

    def put(self, name, value):
        if name not in self.data:
            self.order.append(name)
        self.data[name] = value.encode("utf-8") if isinstance(value, str) else value

    def drop(self, name):
        if name in self.data:
            del self.data[name]
            self.order.remove(name)

    def save(self, out):
        with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
            for name in self.order:
                info = self.infos.get(name)
                if info is None:
                    info = zipfile.ZipInfo(name, date_time=(2024, 1, 1, 0, 0, 0))
                    info.compress_type = zipfile.ZIP_DEFLATED
                z.writestr(info, self.data[name])


def rels_name(part):
    folder, base = posixpath.split(part)
    return posixpath.join(folder, "_rels", base + ".rels")


def attrs_of(tag):
    return dict(re.findall(r'([\w:]+)="([^"]*)"', tag))


def read_rels(pkg, part):
    name = rels_name(part)
    if name not in pkg.data:
        return []
    out = []
    for tag in re.findall(r"<Relationship\b[^>]*?/>", pkg.text(name), FLAGS):
        a = attrs_of(tag)
        if a.get("TargetMode") == "External":
            continue
        target = a["Target"]
        folder = posixpath.dirname(part)
        path = target.lstrip("/") if target.startswith("/") else posixpath.normpath(posixpath.join(folder, target))
        out.append({"id": a["Id"], "type": a["Type"].rsplit("/", 1)[-1], "target": target, "path": path, "tag": tag})
    return out


def reachable(pkg):
    seen, queue = set(), [None]
    while queue:
        part = queue.pop()
        for rel in (_root_rels(pkg) if part is None else read_rels(pkg, part)):
            path = rel["path"]
            if path in seen or path not in pkg.data:
                continue
            seen.add(path)
            queue.append(path)
    return seen


def _root_rels(pkg):
    out = []
    for tag in re.findall(r"<Relationship\b[^>]*?/>", pkg.text("_rels/.rels"), FLAGS):
        a = attrs_of(tag)
        out.append({"id": a["Id"], "type": a["Type"].rsplit("/", 1)[-1], "target": a["Target"], "path": a["Target"].lstrip("/"), "tag": tag})
    return out


def prune(pkg, before):
    after = reachable(pkg)
    for name in sorted(before - after):
        pkg.drop(name)
        pkg.drop(rels_name(name))
    ct = pkg.text("[Content_Types].xml")
    for tag in re.findall(r"<Override\b[^>]*?/>", ct, FLAGS):
        part = attrs_of(tag).get("PartName", "").lstrip("/")
        if part not in pkg.data:
            ct = ct.replace(tag, "")
    pkg.put("[Content_Types].xml", ct)


SECTION_ID = re.compile(r'<p14:sldId\s+id="(\d+)"\s*/>')


def has_sections(pkg):
    return "<p14:sectionLst" in pkg.text("ppt/presentation.xml")


def section_remove(pkg, slide_id):
    pres = pkg.text("ppt/presentation.xml")
    pres = re.sub(r'<p14:sldId\s+id="%d"\s*/>' % slide_id, "", pres)
    pkg.put("ppt/presentation.xml", pres)


def section_add(pkg, new_id, after_id):
    pres = pkg.text("ppt/presentation.xml")
    if "<p14:sectionLst" not in pres:
        return
    tag = '<p14:sldId id="%d"/>' % new_id
    anchor = re.search(r'<p14:sldId\s+id="%d"\s*/>' % after_id, pres) if after_id else None
    if anchor:
        pres = pres[:anchor.end()] + tag + pres[anchor.end():]
    else:
        ends = [m.start() for m in re.finditer(r"</p14:sldIdLst>", pres)]
        pres = pres[:ends[-1]] + tag + pres[ends[-1]:]
    pkg.put("ppt/presentation.xml", pres)


def slide_entries(pkg):
    pres = pkg.text("ppt/presentation.xml")
    lst = re.search(r"<p:sldIdLst>(.*?)</p:sldIdLst>", pres, FLAGS)
    if not lst:
        raise EditError("the deck has no slides")
    tags = re.findall(r"<p:sldId\b[^>]*?/>", lst.group(1), FLAGS)
    rels = {r["id"]: r for r in read_rels(pkg, "ppt/presentation.xml")}
    entries = []
    for tag in tags:
        a = attrs_of(tag)
        entries.append({"tag": tag, "id": int(a["id"]), "rid": a["r:id"], "part": rels[a["r:id"]]["path"]})
    return entries


def check_slide(pkg, n):
    entries = slide_entries(pkg)
    if not 1 <= n <= len(entries):
        raise EditError("slide %d does not exist; the deck has %d slides" % (n, len(entries)))
    return entries


def set_sld_list(pkg, entries):
    pres = pkg.text("ppt/presentation.xml")
    body = "".join(e["tag"] for e in entries)
    pres = re.sub(r"(<p:sldIdLst>).*?(</p:sldIdLst>)", lambda m: m.group(1) + body + m.group(2), pres, count=1, flags=FLAGS)
    pkg.put("ppt/presentation.xml", pres)


def next_rid(pkg, part):
    used = [int(r["id"][3:]) for r in read_rels(pkg, part) if r["id"][3:].isdigit()]
    return "rId%d" % (max(used + [0]) + 1)


def add_rel(pkg, part, rel_type, target):
    name = rels_name(part)
    rid = next_rid(pkg, part)
    tag = '<Relationship Id="%s" Type="%s/%s" Target="%s"/>' % (rid, REL, rel_type, target)
    if name in pkg.data:
        text = pkg.text(name)
        pkg.put(name, text.replace("</Relationships>", tag + "</Relationships>"))
    else:
        pkg.put(name, XML_HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">%s</Relationships>' % tag)
    return rid


def add_override(pkg, part, content_type):
    ct = pkg.text("[Content_Types].xml")
    tag = '<Override PartName="/%s" ContentType="%s"/>' % (part, content_type)
    if 'PartName="/%s"' % part not in ct:
        pkg.put("[Content_Types].xml", ct.replace("</Types>", tag + "</Types>"))


def free_name(pkg, pattern):
    n = 1
    while pattern % n in pkg.data:
        n += 1
    return pattern % n


def relative(from_part, to_part):
    return posixpath.relpath(to_part, posixpath.dirname(from_part))


def delete_slide(pkg, n):
    entries = check_slide(pkg, n)
    before = reachable(pkg)
    gone = entries.pop(n - 1)
    set_sld_list(pkg, entries)
    section_remove(pkg, gone["id"])
    name = "ppt/_rels/presentation.xml.rels"
    rel = next(r for r in read_rels(pkg, "ppt/presentation.xml") if r["id"] == gone["rid"])
    pkg.put(name, pkg.text(name).replace(rel["tag"], ""))
    prune(pkg, before)
    return {"deleted": n, "slides": len(entries)}


def move_slide(pkg, n, to):
    entries = check_slide(pkg, n)
    if has_sections(pkg):
        raise EditError("this deck is organised in sections; reorder slides in PowerPoint's slide sorter so the sections stay right")
    if not 1 <= to <= len(entries):
        raise EditError("target position %d is outside 1..%d" % (to, len(entries)))
    entry = entries.pop(n - 1)
    entries.insert(to - 1, entry)
    set_sld_list(pkg, entries)
    return {"moved": n, "to": to}


def copy_part(pkg, src, pattern, content_type=None):
    dst = free_name(pkg, pattern)
    pkg.put(dst, pkg.data[src])
    if content_type:
        add_override(pkg, dst, content_type)
    return dst


def content_type_of(pkg, part):
    ct = pkg.text("[Content_Types].xml")
    for tag in re.findall(r"<Override\b[^>]*?/>", ct, FLAGS):
        a = attrs_of(tag)
        if a["PartName"].lstrip("/") == part:
            return a["ContentType"]
    return None


def duplicate_slide(pkg, n):
    entries = check_slide(pkg, n)
    src = entries[n - 1]["part"]
    new = free_name(pkg, "ppt/slides/slide%d.xml")
    pkg.put(new, pkg.data[src])
    add_override(pkg, new, content_type_of(pkg, src))
    new_rels = []
    for rel in read_rels(pkg, src):
        target = rel["target"]
        path = rel["path"]
        if rel["type"] == "notesSlide":
            copy = free_name(pkg, "ppt/notesSlides/notesSlide%d.xml")
            pkg.put(copy, pkg.data[path])
            add_override(pkg, copy, content_type_of(pkg, path))
            text = pkg.text(rels_name(path)) if rels_name(path) in pkg.data else ""
            old_slide = relative(path, src)
            text = text.replace(old_slide, relative(copy, new)).replace("/" + src, "/" + new)
            pkg.put(rels_name(copy), text)
            target = relative(new, copy)
        elif rel["type"] == "chart":
            copy = copy_part(pkg, path, "ppt/charts/chart%d.xml", content_type_of(pkg, path))
            for sub in read_rels(pkg, path):
                if sub["type"] == "package":
                    emb = free_name(pkg, "ppt/embeddings/Microsoft_Excel_Sheet%d.xlsx")
                    pkg.put(emb, pkg.data[sub["path"]])
                    pkg.put(rels_name(copy), pkg.text(rels_name(path)).replace(sub["target"], relative(copy, emb)))
            if rels_name(copy) not in pkg.data and rels_name(path) in pkg.data:
                pkg.put(rels_name(copy), pkg.data[rels_name(path)])
            target = relative(new, copy)
        elif rel["type"] == "slideLayout":
            target = relative(new, path)
        else:
            target = relative(new, path)
        new_rels.append((rel["id"], rel["type"], target))
    pkg.put(rels_name(new), XML_HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">%s</Relationships>'
            % "".join('<Relationship Id="%s" Type="%s/%s" Target="%s"/>' % (i, REL, t, g) for i, t, g in new_rels))
    rid = add_rel(pkg, "ppt/presentation.xml", "slide", relative("ppt/presentation.xml", new))
    top = max(e["id"] for e in entries)
    entries.insert(n, {"tag": '<p:sldId id="%d" r:id="%s"/>' % (top + 1, rid), "id": top + 1, "rid": rid, "part": new})
    set_sld_list(pkg, entries)
    section_add(pkg, top + 1, entries[n - 1]["id"])
    return {"duplicated": n, "new_position": n + 1, "slides": len(entries)}


def shape_block(xml, ref):
    for m in re.finditer(r"<p:sp>.*?</p:sp>", xml, FLAGS):
        c = re.search(r"<p:cNvPr\b[^>]*>", m.group(0))
        a = attrs_of(c.group(0)) if c else {}
        if a.get("id") == str(ref) or a.get("name") == str(ref):
            return m
    raise EditError("no shape with id or name %r on that slide" % (ref,))


def paragraphs_xml(sample, paragraphs):
    ppr = re.search(r"<a:pPr\b[^>]*?(?:/>|>.*?</a:pPr>)", sample, FLAGS)
    rpr = re.search(r"<a:rPr\b[^>]*?(?:/>|>.*?</a:rPr>)", sample, FLAGS)
    ppr_text = ppr.group(0) if ppr else ""
    rpr_text = rpr.group(0) if rpr else '<a:rPr lang="en-US" dirty="0"/>'
    out = []
    for item in paragraphs:
        text, lvl = (item["text"], item.get("lvl", 0)) if isinstance(item, dict) else (item, 0)
        p = re.sub(r'\slvl="\d+"', "", ppr_text)
        if lvl:
            p = re.sub(r"<a:pPr\b", '<a:pPr lvl="%d"' % lvl, p, count=1) if p else '<a:pPr lvl="%d"/>' % lvl
        out.append("<a:p>%s<a:r>%s<a:t>%s</a:t></a:r></a:p>" % (p, rpr_text, escape(text)))
    return "".join(out)


def set_text(pkg, n, ref, paragraphs):
    entries = check_slide(pkg, n)
    part = entries[n - 1]["part"]
    xml = pkg.text(part)
    block = shape_block(xml, ref)
    body = re.search(r"(<p:txBody>)(.*?)(</p:txBody>)", block.group(0), FLAGS)
    if not body:
        raise EditError("that shape has no text body")
    inner = body.group(2)
    head = re.match(r"\s*(<a:bodyPr\b[^>]*?(?:/>|>.*?</a:bodyPr>))?\s*(<a:lstStyle\b[^>]*?(?:/>|>.*?</a:lstStyle>))?", inner, FLAGS)
    sample = re.search(r"<a:p>.*?</a:p>", inner, FLAGS)
    new_inner = (head.group(1) or "<a:bodyPr/>") + (head.group(2) or "<a:lstStyle/>") + paragraphs_xml(sample.group(0) if sample else "", paragraphs)
    new_block = block.group(0)[:body.start(2)] + new_inner + block.group(0)[body.end(2):]
    pkg.put(part, xml[:block.start()] + new_block + xml[block.end():])
    return {"slide": n, "shape": ref, "paragraphs": len(paragraphs)}


def replace_text(pkg, mapping):
    counts = {k: 0 for k in mapping}
    parts = [e["part"] for e in slide_entries(pkg)]
    for slide in list(parts):
        for rel in read_rels(pkg, slide):
            if rel["type"] == "notesSlide":
                parts.append(rel["path"])
    for part in parts:
        xml = pkg.text(part)

        def sub(match):
            text = unescape(match.group(2), {"&quot;": '"', "&apos;": "'"})
            changed = text
            for old, new in mapping.items():
                if old in changed:
                    counts[old] += changed.count(old)
                    changed = changed.replace(old, new)
            return match.group(1) + escape(changed) + match.group(3) if changed != text else match.group(0)

        updated = re.sub(r"(<a:t>)(.*?)(</a:t>)", sub, xml, flags=FLAGS)
        if updated != xml:
            pkg.put(part, updated)
    missing = [k for k, v in counts.items() if v == 0]
    return {"replaced": counts, "not_found": missing}


def notes_xml(text):
    paras = "".join('<a:p><a:r><a:rPr lang="en-US" dirty="0"/><a:t>%s</a:t></a:r></a:p>' % escape(line)
                    for line in text.split("\n") if line.strip()) or '<a:p><a:endParaRPr lang="en-US"/></a:p>'
    return paras


def set_notes(pkg, n, text):
    entries = check_slide(pkg, n)
    slide = entries[n - 1]["part"]
    rel = next((r for r in read_rels(pkg, slide) if r["type"] == "notesSlide"), None)
    if rel is not None:
        xml = pkg.text(rel["path"])
        shape = None
        for m in re.finditer(r"<p:sp>.*?</p:sp>", xml, FLAGS):
            if re.search(r'<p:ph\b[^>]*type="body"', m.group(0)):
                shape = m
        if shape is None:
            raise EditError("the notes page has no notes placeholder")
        body = re.search(r"(<p:txBody>.*?(?:<a:lstStyle\s*/>|</a:lstStyle>))(.*?)(</p:txBody>)", shape.group(0), FLAGS)
        block = shape.group(0)[:body.start(2)] + notes_xml(text) + shape.group(0)[body.end(2):]
        pkg.put(rel["path"], xml[:shape.start()] + block + xml[shape.end():])
        return {"slide": n, "notes": "updated"}
    master = next((r for r in read_rels(pkg, "ppt/presentation.xml") if r["type"] == "notesMaster"), None)
    if master is None:
        raise EditError("the deck has no notes master, so notes cannot be added without rebuilding it")
    part = free_name(pkg, "ppt/notesSlides/notesSlide%d.xml")
    group = deckkit.Deck._GROUP
    pkg.put(part, XML_HEAD + '<p:notes %s><p:cSld><p:spTree>%s<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr>'
            '<a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp>'
            '<p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr>'
            '<p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>%s</p:txBody></p:sp>'
            '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>' % (ROOT_NS, group, notes_xml(text)))
    add_override(pkg, part, "application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml")
    pkg.put(rels_name(part), XML_HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="%s/notesMaster" Target="%s"/><Relationship Id="rId2" Type="%s/slide" Target="%s"/></Relationships>'
            % (REL, relative(part, master["path"]), REL, relative(part, slide)))
    add_rel(pkg, slide, "notesSlide", relative(slide, part))
    return {"slide": n, "notes": "created"}


def find_layout(pkg, name):
    for part in sorted(k for k in pkg.data if re.match(r"ppt/slideLayouts/slideLayout\d+\.xml$", k)):
        m = re.search(r'<p:cSld\b[^>]*name="([^"]*)"', pkg.text(part))
        if m and unescape(m.group(1)).lower() == name.lower():
            return part
    names = []
    for part in sorted(k for k in pkg.data if re.match(r"ppt/slideLayouts/slideLayout\d+\.xml$", k)):
        m = re.search(r'<p:cSld\b[^>]*name="([^"]*)"', pkg.text(part))
        names.append(unescape(m.group(1)) if m else part)
    raise EditError("no layout named %r; the deck has: %s" % (name, ", ".join(names)))


def add_slide(pkg, layout_name, fill, after=None):
    entries = slide_entries(pkg)
    layout = find_layout(pkg, layout_name)
    xml = pkg.text(layout)
    position = len(entries) if after is None else after
    shapes, sid, used = [], 2, set()
    body_given = fill.get("body")
    available = []
    filled = 0
    for m in re.finditer(r"<p:sp>.*?</p:sp>", xml, FLAGS):
        block = m.group(0)
        ph = re.search(r"<p:ph\b[^>]*/>", block)
        if not ph:
            continue
        a = attrs_of(ph.group(0))
        kind, idx = a.get("type", "obj"), a.get("idx")
        name = attrs_of(re.search(r"<p:cNvPr\b[^>]*>", block).group(0)).get("name", "Placeholder")
        if kind == "sldNum":
            shapes.append('<p:sp><p:nvSpPr><p:cNvPr id="%d" name="Slide Number"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr>%s</p:nvPr>'
                          '</p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" '
                          'type="slidenum"><a:rPr lang="en-US"/><a:t>%d</a:t></a:fld></a:p></p:txBody></p:sp>' % (sid, ph.group(0), position + 1))
            sid += 1
            continue
        if kind in ("ftr", "dt", "pic"):
            continue
        value = None
        if kind in ("title", "ctrTitle"):
            available.append("title")
            value = fill.get("title")
            used.add("title")
        elif idx is not None and ("idx:%s" % idx) in fill:
            available.append("idx:%s" % idx)
            value = fill["idx:%s" % idx]
            used.add("idx:%s" % idx)
        elif body_given is not None and "body" not in used and kind in ("body", "obj", "subTitle"):
            available.append("body (idx:%s)" % idx)
            value = body_given
            used.add("body")
        elif kind in ("body", "obj", "subTitle"):
            available.append("body (idx:%s)" % idx)
        if value is None:
            continue
        filled += 1
        paras = [value] if isinstance(value, str) else list(value)
        body = "".join(deckkit.para_xml(p if isinstance(p, str) else p["text"], lvl=0 if isinstance(p, str) else p.get("lvl", 0)) for p in paras)
        shapes.append('<p:sp><p:nvSpPr><p:cNvPr id="%d" name="%s"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr>%s</p:nvPr></p:nvSpPr>'
                      '<p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>%s</p:txBody></p:sp>' % (sid, escape(name), ph.group(0), body))
        sid += 1
    unused = [k for k in fill if k not in used]
    if filled == 0 or unused:
        raise EditError("the layout %r cannot take %s; its text placeholders are: %s"
                        % (layout_name, ", ".join(unused) or "that content", ", ".join(available) or "none"))
    new = free_name(pkg, "ppt/slides/slide%d.xml")
    pkg.put(new, XML_HEAD + '<p:sld %s><p:cSld><p:spTree>%s%s</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>'
            % (ROOT_NS, deckkit.Deck._GROUP, "".join(shapes)))
    add_override(pkg, new, "application/vnd.openxmlformats-officedocument.presentationml.slide+xml")
    pkg.put(rels_name(new), XML_HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="%s/slideLayout" Target="%s"/></Relationships>' % (REL, relative(new, layout)))
    rid = add_rel(pkg, "ppt/presentation.xml", "slide", relative("ppt/presentation.xml", new))
    top = max(e["id"] for e in entries)
    entries.insert(position, {"tag": '<p:sldId id="%d" r:id="%s"/>' % (top + 1, rid), "id": top + 1, "rid": rid, "part": new})
    set_sld_list(pkg, entries)
    section_add(pkg, top + 1, entries[position - 1]["id"] if position > 0 else None)
    return {"added": position + 1, "layout": layout_name, "slides": len(entries)}


def inspect(path):
    deck = deck_check.Deck(path)
    pkg = deck.pkg
    out = {"slides": [], "layouts": [], "size_emu": [deck.width, deck.height]}
    seen = set()
    for number, part in enumerate(deck.slides, 1):
        rels, layout_part, master_part = deck_check.slide_context(deck, part)
        layout = pkg.xml(layout_part) if layout_part else None
        lname = layout.find(deck_check.P + "cSld").get("name", "") if layout is not None else ""
        if lname and lname not in seen:
            seen.add(lname)
            out["layouts"].append(lname)
        shapes = []
        for shape in deck_check.shapes_of(pkg.xml(part)):
            cnv = deck_check.cnv_of(shape)
            ph = deck_check.ph_of(shape)
            geom = deck_check.xfrm_of(shape)
            text = [deck_check.para_text(p) for p in shape.iter(deck_check.A + "p")] if shape.tag == deck_check.P + "sp" else []
            shapes.append({"id": cnv.get("id") if cnv is not None else None, "name": cnv.get("name") if cnv is not None else None,
                           "kind": shape.tag.split("}")[1], "placeholder": ph.get("type", "obj") + (":" + ph.get("idx") if ph is not None and ph.get("idx") else "") if ph is not None else None,
                           "box_in": [round(v / deckkit.EMU, 2) for v in geom] if geom else None, "text": [t for t in text if t]})
        notes_rel = next((p for k, p in rels.values() if k == "notesSlide"), None)
        notes = ""
        if notes_rel and notes_rel in pkg.names:
            for sp in deck_check.shapes_of(pkg.xml(notes_rel)):
                ph = deck_check.ph_of(sp)
                if ph is not None and ph.get("type") == "body":
                    notes = " ".join(deck_check.para_text(p) for p in sp.iter(deck_check.A + "p")).strip()
        out["slides"].append({"number": number, "layout": lname, "shapes": shapes, "notes": notes})
    return out


def parse_json_arg(value):
    if os.path.exists(value):
        with open(value, encoding="utf-8") as fh:
            return json.load(fh)
    return json.loads(value)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    p = sub.add_parser("inspect")
    p.add_argument("deck")
    for name in ("replace", "set-text", "set-notes", "delete", "move", "duplicate", "add"):
        p = sub.add_parser(name)
        p.add_argument("deck")
        p.add_argument("out")
        if name in ("set-text", "set-notes", "delete", "move", "duplicate"):
            p.add_argument("--slide", type=int, required=True)
        if name == "replace":
            p.add_argument("--map", required=True)
        if name == "set-text":
            p.add_argument("--shape", required=True)
            p.add_argument("--text")
            p.add_argument("--paragraphs")
        if name == "set-notes":
            p.add_argument("--text", required=True)
        if name == "move":
            p.add_argument("--to", type=int, required=True)
        if name == "add":
            p.add_argument("--layout", required=True)
            p.add_argument("--fill", required=True)
            p.add_argument("--after", type=int)
            p.add_argument("--notes", default="")
    args = parser.parse_args(argv)
    try:
        if args.command == "inspect":
            print(json.dumps(inspect(args.deck), indent=1))
            return 0
        if os.path.abspath(args.deck) == os.path.abspath(args.out):
            raise EditError("write to a new file, not over the original")
        pkg = Pkg(args.deck)
        if args.command == "replace":
            result = replace_text(pkg, parse_json_arg(args.map))
        elif args.command == "set-text":
            paragraphs = parse_json_arg(args.paragraphs) if args.paragraphs else [t for t in (args.text or "").split("\\n")]
            result = set_text(pkg, args.slide, args.shape, paragraphs)
        elif args.command == "set-notes":
            result = set_notes(pkg, args.slide, args.text.replace("\\n", "\n"))
        elif args.command == "delete":
            result = delete_slide(pkg, args.slide)
        elif args.command == "move":
            result = move_slide(pkg, args.slide, args.to)
        elif args.command == "duplicate":
            result = duplicate_slide(pkg, args.slide)
        else:
            result = add_slide(pkg, args.layout, parse_json_arg(args.fill), args.after)
            if args.notes:
                set_notes(pkg, result["added"], args.notes.replace("\\n", "\n"))
        pkg.save(args.out)
        result["ok"] = True
        result["out"] = args.out
        print(json.dumps(result, indent=1))
        return 1 if result.get("not_found") and not any(result["replaced"].values()) else 0
    except (EditError, KeyError, zipfile.BadZipFile) as exc:
        print(json.dumps({"ok": False, "error": str(exc)}, indent=1))
        return 1


if __name__ == "__main__":
    sys.exit(main())
