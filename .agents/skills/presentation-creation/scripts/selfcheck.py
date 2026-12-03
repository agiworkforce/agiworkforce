#!/usr/bin/env python3
"""Check the sandbox can run this skill: report tools and fonts, build the fixture deck, check it, render it if possible."""
from __future__ import annotations

import argparse
import importlib
import json
import os
import platform
import shutil
import struct
import subprocess
import sys
import tempfile
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import deck_check  # noqa: E402
import deckkit  # noqa: E402
import render_deck  # noqa: E402

sys.path.insert(0, os.path.join(os.path.dirname(HERE), "references"))
import composting_deck  # noqa: E402

FIXTURE = composting_deck
FIXTURE_LAYOUTS = FIXTURE.LAYOUTS
FIXTURE_TITLES = FIXTURE.TITLES


def build_fixture(path):
    return FIXTURE.build(path)


def png_bytes(width, height, rgb=(120, 160, 110)):
    row = b"\x00" + bytes(rgb) * width
    raw = zlib.compress(row * height)

    def chunk(kind, data):
        body = kind + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)

    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", raw) + chunk(b"IEND", b""))


def build_every_layout(path, photo_path, palette="ocean"):
    with open(photo_path, "wb") as fh:
        fh.write(png_bytes(1600, 900))
    deck = deckkit.Deck(palette=palette, footer="Footer text", title="Every layout")
    notes = "Speaker notes for this slide."
    deck.title_slide("Quarterly review", "What changed and what is next", icon="chart", notes=notes)
    deck.section("Results", "Three things moved", notes=notes)
    deck.bullets("Revenue grew because renewals improved",
                 ["**Renewals** rose across every plan", ("Support", ["Faster replies", "Fewer escalations"]), "Pricing held"], notes=notes)
    deck.two_columns("Keep doing and stop doing", ("Keep", ["Weekly demos", ("Open roadmap", ["Shared monthly"])]),
                     ("Stop", ["Status meetings", "Manual reports"]), notes=notes)
    deck.image("Customers use the product every day", photo_path, "A field of green stripes.", alt="Green stripes", notes=notes)
    deck.big_number("Renewals are the story", "92%", "of customers renewed", "Up from the prior quarter.", notes=notes)
    deck.quote("The fastest way to learn is to ship", "A customer", notes=notes)
    deck.chart("Households grew every quarter", "column", ["Q1", "Q2", "Q3", "Q4"], {"Households": [12, 30, 55, 80]},
               number_format="#,##0", source="Source: sign-up log", notes=notes)
    deck.chart("Revenue by region", "bar", ["North", "South", "East"], {"2025": [4, 5, 6], "2026": [5, 6, 8]}, notes=notes)
    deck.chart("Trend", "line", ["Jan", "Feb", "Mar"], {"A": [1, 2, 3], "B": [2, 2, 4]}, notes=notes)
    deck.chart("Mix", "pie", ["A", "B", "C"], {"Share": [50, 30, 20]}, notes=notes)
    deck.table("Plans at a glance", ["Plan", "Seats", "Price"],
               [["Starter", "5", "$10"], ["Team", "25", "$80"], ["Scale", "100", "$300"]], notes=notes)
    deck.cards("Three reasons customers stay", [("heart", "They feel heard", "Replies arrive within an hour"),
                                                ("shield", "Their data is safe", "Protected by default"),
                                                ("bolt", "It is fast", "Pages load in under a second")], notes=notes)
    deck.steps("How a ticket moves", [(None, "Received", "Lands in the queue"), (None, "Triaged", "Tagged within an hour"),
                                      (None, "Solved", "Reply sent")], notes=notes)
    deck.figure_points("Most customers renew", "92%", "of customers renewed this year",
                       [("check", "Simple pricing", "One plan per team size"), ("chat", "Fast support", "Replies within an hour")],
                       notes=notes)
    deck.yes_no("Do and do not", ("Do", ["Reply within an hour", "Use the customer's name"]),
                ("Do not", ["Close a ticket without a reply", "Share internal notes"]), notes=notes)
    deck.closing("Thank you", ["Questions welcome"], actions=[("mail", "Write to us", "Replies within a day"),
                                                              (None, "Try it", "Start with one team")], notes=notes)
    deck.save(path)
    return deck


EVERY_LAYOUT_SLIDES = 17


def fc_match(name):
    if shutil.which("fc-match") is None:
        return None
    run = subprocess.run(["fc-match", name], stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    return run.stdout.decode("utf-8", "replace").strip() or None


def environment():
    env = {"python": platform.python_version(), "tools": {}, "fonts": {}, "modules": {}}
    for tool in ("soffice", "libreoffice", "pdftoppm", "pdftotext", "fc-match", "node"):
        env["tools"][tool] = shutil.which(tool)
    for name in (deckkit.SANS, deckkit.SERIF):
        env["fonts"][name] = fc_match(name)
    for module in ("PIL", "lxml", "openpyxl", "pptx", "docx"):
        try:
            importlib.import_module(module)
            env["modules"][module] = True
        except Exception:
            env["modules"][module] = False
    return env


def check_and_render(report, key, path, slides, tools, out, dpi, layouts=None):
    result = deck_check.analyse(path, expect_slides=slides, require_notes=True)
    entry = {"ok": result["ok"], "errors": result["errors"], "warnings": result["warnings"], "layouts": result["layouts"]}
    if not result["ok"]:
        report["problems"].append("%s fails its own checks" % key)
    if layouts is not None and result["layouts"] != layouts:
        report["problems"].append("%s layouts are %s" % (key, result["layouts"]))
    soffice = tools["soffice"] or tools["libreoffice"]
    if soffice and tools["pdftoppm"]:
        rendered = render_deck.render(path, os.path.join(out, "render-" + key), dpi, soffice, tools["pdftoppm"], 180, False)
        entry["render"] = {"ok": rendered["ok"], "pages": len(rendered["images"]), "problems": rendered["problems"]}
        if not rendered["ok"]:
            report["problems"].append("rendering %s failed" % key)
    else:
        entry["render"] = "skipped: soffice or pdftoppm not found"
    report[key] = entry


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", default=os.path.join(tempfile.gettempdir(), "deckkit-selfcheck"))
    parser.add_argument("--dpi", type=int, default=50)
    args = parser.parse_args(argv)
    os.makedirs(args.out, exist_ok=True)
    report = {"environment": environment(), "problems": []}
    report["font_warnings"] = [
        "%s resolves to %s: text will wrap differently from PowerPoint" % (name, match)
        for name, match in report["environment"]["fonts"].items()
        if not match or not any(k in match for k in ("Liberation", "Arial", "Times New Roman"))
    ]
    tools = report["environment"]["tools"]
    try:
        fixture = os.path.join(args.out, "composting.pptx")
        build_fixture(fixture)
        check_and_render(report, "fixture", fixture, 5, tools, args.out, args.dpi, FIXTURE_LAYOUTS)
        every = os.path.join(args.out, "every-layout.pptx")
        build_every_layout(every, os.path.join(args.out, "photo.png"))
        check_and_render(report, "every_layout", every, EVERY_LAYOUT_SLIDES, tools, args.out, args.dpi)
    except Exception as exc:
        report["problems"].append("building failed: %s: %s" % (type(exc).__name__, exc))
    report["ok"] = not report["problems"]
    print(json.dumps(report, indent=1))
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
