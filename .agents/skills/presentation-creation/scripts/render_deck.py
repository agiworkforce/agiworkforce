#!/usr/bin/env python3
"""Render a .pptx to one PNG per slide (LibreOffice, then pdftoppm) and print a JSON report."""
from __future__ import annotations

import argparse
import glob
import json
import os
import shutil
import subprocess
import sys
import tempfile
import zipfile

sys.dont_write_bytecode = True


def slide_count(path):
    with zipfile.ZipFile(path) as z:
        return sum(1 for n in z.namelist() if n.startswith("ppt/slides/slide") and n.endswith(".xml"))


def montage(images, out_path, columns=3, width=640):
    from PIL import Image, ImageDraw

    thumbs = []
    for i, path in enumerate(images, 1):
        im = Image.open(path).convert("RGB")
        height = int(im.height * width / im.width)
        thumbs.append((i, im.resize((width, height))))
    cell_h = thumbs[0][1].height + 28
    rows = (len(thumbs) + columns - 1) // columns
    sheet = Image.new("RGB", (columns * (width + 12) + 12, rows * (cell_h + 8) + 12), "#777777")
    draw = ImageDraw.Draw(sheet)
    for k, (i, im) in enumerate(thumbs):
        x, y = 12 + (k % columns) * (width + 12), 12 + (k // columns) * (cell_h + 8)
        sheet.paste(im, (x, y + 24))
        draw.text((x, y + 6), "slide %d" % i, fill="white")
    sheet.save(out_path)
    return out_path


def render(deck, outdir, dpi, soffice, pdftoppm, timeout, make_montage):
    report = {"deck": deck, "outdir": outdir, "ok": False, "pdf": None, "images": [], "montage": None, "problems": []}
    missing = [t for t in (soffice, pdftoppm) if shutil.which(t) is None]
    if missing:
        report["problems"].append("missing tools: " + ", ".join(missing))
        return report
    os.makedirs(outdir, exist_ok=True)
    for old in glob.glob(os.path.join(outdir, "slide-*.png")):
        os.remove(old)
    profile = tempfile.mkdtemp(prefix="lo-profile-")
    try:
        cmd = [soffice, "-env:UserInstallation=file://" + profile, "--headless", "--convert-to", "pdf", "--outdir", outdir, deck]
        run = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout)
        pdf = os.path.join(outdir, os.path.splitext(os.path.basename(deck))[0] + ".pdf")
        if run.returncode != 0 or not os.path.exists(pdf):
            report["problems"].append("soffice failed: " + (run.stderr or run.stdout).decode("utf-8", "replace")[-400:])
            return report
        report["pdf"] = pdf
        run = subprocess.run([pdftoppm, "-r", str(dpi), "-png", pdf, os.path.join(outdir, "slide")],
                             stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout)
        if run.returncode != 0:
            report["problems"].append("pdftoppm failed: " + run.stderr.decode("utf-8", "replace")[-400:])
            return report
    except subprocess.TimeoutExpired:
        report["problems"].append("rendering timed out after %d seconds" % timeout)
        return report
    finally:
        shutil.rmtree(profile, ignore_errors=True)
    report["images"] = sorted(glob.glob(os.path.join(outdir, "slide-*.png")))
    expected = slide_count(deck)
    if len(report["images"]) != expected:
        report["problems"].append("rendered %d pages for %d slides" % (len(report["images"]), expected))
    if make_montage and report["images"]:
        try:
            report["montage"] = montage(report["images"], os.path.join(outdir, "contact-sheet.png"))
        except Exception as exc:
            report["problems"].append("contact sheet skipped: %s" % exc)
    report["ok"] = not report["problems"] or all(p.startswith("contact sheet") for p in report["problems"])
    return report


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("deck")
    parser.add_argument("outdir")
    parser.add_argument("--dpi", type=int, default=80)
    parser.add_argument("--soffice", default="soffice")
    parser.add_argument("--pdftoppm", default="pdftoppm")
    parser.add_argument("--timeout", type=int, default=180)
    parser.add_argument("--no-montage", action="store_true")
    args = parser.parse_args(argv)
    report = render(args.deck, args.outdir, args.dpi, args.soffice, args.pdftoppm, args.timeout, not args.no_montage)
    print(json.dumps(report, indent=1))
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
