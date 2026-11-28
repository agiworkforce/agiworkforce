import argparse
import importlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

CONVERT_TIMEOUT_SECONDS = 120
TOOL_TIMEOUT_SECONDS = 60
MIN_TEXT_CHARS_PER_PAGE = 20
EDGE_MARGIN_POINTS = 14.0
INK_THRESHOLD = 245
OFFICE_FILTERS = {
    ".docx": "writer_pdf_Export",
    ".doc": "writer_pdf_Export",
    ".odt": "writer_pdf_Export",
    ".rtf": "writer_pdf_Export",
    ".txt": "writer_pdf_Export",
    ".html": "writer_web_pdf_Export",
    ".htm": "writer_web_pdf_Export",
    ".xlsx": "calc_pdf_Export",
    ".xls": "calc_pdf_Export",
    ".ods": "calc_pdf_Export",
    ".csv": "calc_pdf_Export",
    ".pptx": "impress_pdf_Export",
    ".ppt": "impress_pdf_Export",
    ".odp": "impress_pdf_Export",
}
TAGGED_OPTION = '{"UseTaggedPDF":{"type":"boolean","value":"true"}}'


class ToolMissing(RuntimeError):
    pass


class Unsupported(RuntimeError):
    pass


def find_tool(*names):
    for name in names:
        path = shutil.which(name)
        if path:
            return path
    raise ToolMissing(f"{names[0]} is not installed in this sandbox")


def run(args, timeout=TOOL_TIMEOUT_SECONDS, check=True, env=None):
    result = subprocess.run(
        [str(a) for a in args], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=timeout, env=env
    )
    if check and result.returncode != 0:
        raise RuntimeError(f"{Path(str(args[0])).name} failed: {result.stderr.strip()[:400]}")
    return result


def work_dir(prefix="pdfwork-"):
    return Path(tempfile.mkdtemp(prefix=prefix))


def inventory():
    binaries = {
        name: bool(shutil.which(name))
        for name in (
            "soffice",
            "libreoffice",
            "pdfinfo",
            "pdftotext",
            "pdftoppm",
            "pdffonts",
            "pdfimages",
            "pdfunite",
            "pdfseparate",
            "pdftocairo",
            "qpdf",
            "fc-list",
            "tesseract",
        )
    }
    modules = {}
    for name in ("docx", "PIL", "pypdf", "reportlab", "pdfplumber", "fitz", "pypdfium2", "openpyxl"):
        try:
            importlib.import_module(name)
            modules[name] = True
        except ImportError:
            modules[name] = False
    return {"binaries": binaries, "python_modules": modules}


def installed_font_families():
    families = set()
    try:
        out = run([find_tool("fc-list"), ":", "family"], check=False).stdout
        for line in out.splitlines():
            for family in line.split(","):
                if family.strip():
                    families.add(family.strip())
    except ToolMissing:
        pass
    if not families:
        for root in ("/usr/share/fonts", "/usr/local/share/fonts", str(Path.home() / ".fonts")):
            for path in Path(root).rglob("*.[to]tf") if Path(root).exists() else []:
                families.add(re.sub(r"[-_ ]?(Regular|Bold|Italic|Oblique|Medium|Light)+.*$", "", path.stem))
    return families


def convert_to_pdf(source, out_pdf, tagged=True, timeout=CONVERT_TIMEOUT_SECONDS):
    office = find_tool("soffice", "libreoffice")
    source = Path(source).resolve()
    out_pdf = Path(out_pdf)
    export = OFFICE_FILTERS.get(source.suffix.lower(), "writer_pdf_Export")
    scratch = work_dir()
    attempts = [True, False] if tagged else [False]
    last_error = "no output produced"
    try:
        for use_tags in attempts:
            outdir = scratch / ("tagged" if use_tags else "plain")
            outdir.mkdir()
            profile = (scratch / f"profile-{int(use_tags)}").as_uri()
            filter_name = f"pdf:{export}:{TAGGED_OPTION}" if use_tags else "pdf"
            result = run(
                [
                    office,
                    f"-env:UserInstallation={profile}",
                    "--headless",
                    "--norestore",
                    "--convert-to",
                    filter_name,
                    "--outdir",
                    outdir,
                    source,
                ],
                timeout=timeout,
                check=False,
                env={**os.environ, "HOME": str(scratch)},
            )
            produced = outdir / f"{source.stem}.pdf"
            if result.returncode == 0 and produced.is_file() and produced.stat().st_size > 0:
                out_pdf.parent.mkdir(parents=True, exist_ok=True)
                shutil.move(str(produced), str(out_pdf))
                return {"pdf": str(out_pdf), "tagged_export": use_tags, "fell_back_to_untagged": tagged and not use_tags}
            last_error = (result.stderr or result.stdout or last_error).strip()[:400]
        raise RuntimeError(f"conversion failed: {last_error}")
    finally:
        shutil.rmtree(scratch, ignore_errors=True)


def info(pdf):
    out = run([find_tool("pdfinfo"), "-isodates", pdf]).stdout
    fields = {}
    for line in out.splitlines():
        key, _, value = line.partition(":")
        fields[key.strip()] = value.strip()
    pages = int(fields.get("Pages", "0") or 0)
    return {
        "pages": pages,
        "title": fields.get("Title", ""),
        "author": fields.get("Author", ""),
        "producer": fields.get("Producer", ""),
        "tagged": fields.get("Tagged", "").lower() == "yes",
        "encrypted": fields.get("Encrypted", "").lower().startswith("yes"),
        "page_size": fields.get("Page size", ""),
        "form": fields.get("Form", "none"),
    }


def language(pdf):
    match = re.search(rb"/Lang\s*\(([A-Za-z-]+)\)", Path(pdf).read_bytes())
    return match.group(1).decode() if match else None


def fonts(pdf):
    out = run([find_tool("pdffonts"), pdf]).stdout.splitlines()[2:]
    rows = []
    for line in out:
        tokens = line.split()
        if len(tokens) >= 8 and tokens[-5] in ("yes", "no") and tokens[-4] in ("yes", "no"):
            rows.append(
                {
                    "name": tokens[0],
                    "type": " ".join(tokens[1:-6]),
                    "embedded": tokens[-5] == "yes",
                    "subset": tokens[-4] == "yes",
                }
            )
    return rows


def page_texts(pdf, layout=True, first=None, last=None):
    args = [find_tool("pdftotext")]
    if layout:
        args.append("-layout")
    if first:
        args += ["-f", first]
    if last:
        args += ["-l", last]
    args += [pdf, "-"]
    pages = run(args).stdout.split("\f")
    if pages and pages[-1].strip() == "":
        pages.pop()
    return pages


def image_counts(pdf):
    try:
        out = run([find_tool("pdfimages"), "-list", pdf], check=False).stdout.splitlines()[2:]
    except ToolMissing:
        return {}
    counts = {}
    for line in out:
        parts = line.split()
        if parts and parts[0].isdigit():
            counts[int(parts[0])] = counts.get(int(parts[0]), 0) + 1
    return counts


def text_layer(pdf):
    texts = page_texts(pdf, layout=False)
    chars = [len(re.sub(r"\s", "", t)) for t in texts]
    images = image_counts(pdf)
    per_page = []
    for index, count in enumerate(chars, start=1):
        per_page.append({"page": index, "characters": count, "images": images.get(index, 0)})
    with_text = [p for p in per_page if p["characters"] >= MIN_TEXT_CHARS_PER_PAGE]
    without_text = [p for p in per_page if p["characters"] < MIN_TEXT_CHARS_PER_PAGE]
    if not per_page or not with_text:
        verdict = "scan_without_text_layer" if any(p["images"] for p in per_page) else "no_text"
    elif without_text and any(p["images"] for p in without_text):
        verdict = "partly_scanned"
    else:
        verdict = "text"
    return {"verdict": verdict, "pages": per_page}


def extract_text(pdf, layout=True, first=None, last=None):
    return page_texts(pdf, layout=layout, first=first, last=last)


def extract_tables(pdf):
    try:
        import pdfplumber
    except ImportError:
        pdfplumber = None
    found = []
    if pdfplumber:
        with pdfplumber.open(str(pdf)) as document:
            for number, page in enumerate(document.pages, start=1):
                for table in page.extract_tables():
                    found.append({"page": number, "method": "pdfplumber", "rows": table})
        return found
    for number, text in enumerate(page_texts(pdf, layout=True), start=1):
        block = []
        for line in text.splitlines():
            cells = [c for c in re.split(r"\s{2,}", line.strip()) if c]
            if len(cells) >= 2:
                block.append(cells)
            elif block:
                if len(block) >= 2:
                    found.append({"page": number, "method": "layout-heuristic", "rows": block})
                block = []
        if len(block) >= 2:
            found.append({"page": number, "method": "layout-heuristic", "rows": block})
    return found


def parse_ranges(spec, page_count):
    ranges = []
    for part in spec.split(","):
        part = part.strip()
        if not part:
            continue
        low, _, high = part.partition("-")
        first = int(low)
        last = int(high) if high else first
        if not 1 <= first <= last <= page_count:
            raise ValueError(f"page range {part} is outside 1-{page_count}")
        ranges.append((first, last))
    if not ranges:
        raise ValueError("no page ranges given")
    return ranges


def merge(inputs, out_pdf):
    inputs = [str(p) for p in inputs]
    if len(inputs) < 2:
        raise ValueError("merge needs at least two PDFs")
    Path(out_pdf).parent.mkdir(parents=True, exist_ok=True)
    run([find_tool("pdfunite"), *inputs, out_pdf])
    return {"pdf": str(out_pdf), "pages": info(out_pdf)["pages"], "note": "form fields, bookmarks and document title are not carried over"}


def split(pdf, out_dir, ranges=None):
    total = info(pdf)["pages"]
    spans = parse_ranges(ranges, total) if ranges else [(n, n) for n in range(1, total + 1)]
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    stem = Path(pdf).stem
    scratch = work_dir()
    written = []
    try:
        for first, last in spans:
            label = f"{first}" if first == last else f"{first}-{last}"
            target = out_dir / f"{stem}-{label}.pdf"
            run([find_tool("pdfseparate"), "-f", first, "-l", last, pdf, scratch / "p-%d.pdf"])
            parts = [str(scratch / f"p-{n}.pdf") for n in range(first, last + 1)]
            if len(parts) == 1:
                shutil.move(parts[0], target)
            else:
                run([find_tool("pdfunite"), *parts, target])
            for part in parts:
                Path(part).unlink(missing_ok=True)
            written.append(str(target))
    finally:
        shutil.rmtree(scratch, ignore_errors=True)
    return {"files": written}


def _pypdf():
    try:
        import pypdf
    except ImportError as error:
        raise Unsupported(
            "This sandbox has no PDF editing library (pypdf), so this cannot be done here. "
            "Offer a supported route instead: a clean new PDF built from the content, or the file for the person to edit in a PDF editor."
        ) from error
    return pypdf


def rotate(pdf, out_pdf, degrees, pages=None):
    if degrees % 90:
        raise ValueError("rotation must be a multiple of 90")
    pypdf = _pypdf()
    reader = pypdf.PdfReader(str(pdf))
    writer = pypdf.PdfWriter()
    wanted = None
    if pages:
        wanted = {n for first, last in parse_ranges(pages, len(reader.pages)) for n in range(first, last + 1)}
    for number, page in enumerate(reader.pages, start=1):
        if wanted is None or number in wanted:
            page.rotate(degrees)
        writer.add_page(page)
    Path(out_pdf).parent.mkdir(parents=True, exist_ok=True)
    with open(out_pdf, "wb") as handle:
        writer.write(handle)
    return {"pdf": str(out_pdf), "pages": len(reader.pages)}


def form_fields(pdf):
    pypdf = _pypdf()
    reader = pypdf.PdfReader(str(pdf))
    fields = reader.get_fields() or {}
    return [
        {
            "name": name,
            "type": str(field.get("/FT", "")),
            "value": None if field.get("/V") is None else str(field.get("/V")),
            "options": [str(o) for o in field.get("/_States_", [])],
        }
        for name, field in fields.items()
    ]


def fill_form(pdf, values, out_pdf):
    pypdf = _pypdf()
    reader = pypdf.PdfReader(str(pdf))
    known = set((reader.get_fields() or {}).keys())
    if not known:
        raise Unsupported(
            "This PDF has no fillable fields. Say so, and offer to place the text on the page as a visible overlay only if the person wants that."
        )
    unknown = sorted(set(values) - known)
    if unknown:
        raise ValueError(f"no such field: {', '.join(unknown)}")
    writer = pypdf.PdfWriter(clone_from=reader)
    for page in writer.pages:
        writer.update_page_form_field_values(page, values, auto_regenerate=False)
    writer.set_need_appearances_writer(True)
    Path(out_pdf).parent.mkdir(parents=True, exist_ok=True)
    with open(out_pdf, "wb") as handle:
        writer.write(handle)
    return {"pdf": str(out_pdf), "filled": sorted(values)}


def render(pdf, out_dir, dpi=110, first=None, last=None):
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    args = [find_tool("pdftoppm"), "-r", dpi, "-png"]
    if first:
        args += ["-f", first]
    if last:
        args += ["-l", last]
    run(args + [pdf, out_dir / "page"], timeout=120)
    return sorted(str(p) for p in out_dir.glob("page-*.png"))


def ink_report(png, dpi):
    from PIL import Image

    with Image.open(png) as image:
        grey = image.convert("L").point(lambda v: 255 if v < INK_THRESHOLD else 0)
        box = grey.getbbox()
        width, height = image.size
    if box is None:
        return {"blank": True}
    margins = {
        "left": box[0] / dpi,
        "top": box[1] / dpi,
        "right": (width - box[2]) / dpi,
        "bottom": (height - box[3]) / dpi,
    }
    edge = EDGE_MARGIN_POINTS / 72
    return {
        "blank": False,
        "margins_in": {k: round(v, 2) for k, v in margins.items()},
        "touches_edge": sorted(k for k, v in margins.items() if v < edge),
        "filled_height_pct": round(100 * (box[3] - box[1]) / height),
    }


def words_outside_page(pdf):
    out = run([find_tool("pdftotext"), "-bbox", pdf, "-"], timeout=90).stdout
    problems = []
    page = 0
    width = height = 0.0
    for line in out.splitlines():
        match = re.search(r'<page width="([\d.]+)" height="([\d.]+)"', line)
        if match:
            page += 1
            width, height = float(match.group(1)), float(match.group(2))
            continue
        word = re.search(r'xMin="([\d.\-]+)" yMin="([\d.\-]+)" xMax="([\d.\-]+)" yMax="([\d.\-]+)">(.*?)</word>', line)
        if word:
            x0, y0, x1, y1 = (float(word.group(i)) for i in range(1, 5))
            if x0 < 0 or y0 < 0 or x1 > width or y1 > height:
                problems.append({"page": page, "word": word.group(5)[:30]})
    return problems


def missing_text(pdf, needles):
    def squash(text):
        return re.sub(r"[\s\u00a0\u202f]+", " ", text)

    haystack = squash(" ".join(page_texts(pdf, layout=False)))
    return [needle for needle in needles if squash(needle) not in haystack]


def check(pdf, expect_pages=None, render_dir=None, dpi=110, expect=()):
    problems = []
    notes = []
    details = info(pdf)
    if details["encrypted"]:
        problems.append("PDF is encrypted")
    if expect_pages is not None and details["pages"] > expect_pages:
        problems.append(f"{details['pages']} pages, wanted at most {expect_pages}")
    if not details["title"]:
        problems.append("document title is empty")
    if not details["tagged"]:
        notes.append("not a tagged PDF (headings are not marked for screen readers); the converter ignored the option, nothing to fix in the script")
    unembedded = [f["name"] for f in fonts(pdf) if not f["embedded"]]
    if unembedded:
        problems.append("fonts not embedded: " + ", ".join(unembedded))
    layer = text_layer(pdf)
    if layer["verdict"] != "text":
        problems.append(f"text layer: {layer['verdict']}")
    absent = missing_text(pdf, expect)
    if absent:
        problems.append("expected text not found: " + "; ".join(absent))
    outside = words_outside_page(pdf)
    if outside:
        problems.append(f"{len(outside)} words run past the page edge, first on page {outside[0]['page']}")
    pages = []
    if render_dir:
        for number, png in enumerate(render(pdf, render_dir, dpi), start=1):
            ink = ink_report(png, dpi)
            pages.append({"page": number, "image": png, **ink})
            if ink.get("blank"):
                problems.append(f"page {number} is blank")
            elif ink["touches_edge"]:
                problems.append(f"page {number}: content touches the {', '.join(ink['touches_edge'])} edge")
    return {
        "ok": not problems,
        "problems": problems,
        "notes": notes,
        "info": details,
        "language": language(pdf),
        "pages": pages,
    }


def _emit(payload):
    json.dump(payload, sys.stdout, indent=2, default=str)
    sys.stdout.write("\n")


def main(argv=None):
    parser = argparse.ArgumentParser(prog="pdftools")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("tools")
    for name in ("info", "text", "tables", "layer", "fields"):
        item = sub.add_parser(name)
        item.add_argument("pdf")
        if name == "text":
            item.add_argument("--first")
            item.add_argument("--last")
            item.add_argument("--raw", action="store_true")
    item = sub.add_parser("check")
    item.add_argument("pdf")
    item.add_argument("--max-pages", type=int)
    item.add_argument("--render-dir")
    item.add_argument("--dpi", type=int, default=110)
    item.add_argument("--expect", action="append", default=[])
    item = sub.add_parser("render")
    item.add_argument("pdf")
    item.add_argument("--out", required=True)
    item.add_argument("--dpi", type=int, default=110)
    item.add_argument("--first")
    item.add_argument("--last")
    item = sub.add_parser("merge")
    item.add_argument("inputs", nargs="+")
    item.add_argument("--out", required=True)
    item = sub.add_parser("split")
    item.add_argument("pdf")
    item.add_argument("--out-dir", required=True)
    item.add_argument("--ranges")
    item = sub.add_parser("rotate")
    item.add_argument("pdf")
    item.add_argument("--out", required=True)
    item.add_argument("--degrees", type=int, required=True)
    item.add_argument("--pages")
    item = sub.add_parser("fill")
    item.add_argument("pdf")
    item.add_argument("--values", required=True)
    item.add_argument("--out", required=True)
    item = sub.add_parser("convert")
    item.add_argument("source")
    item.add_argument("--out", required=True)
    item.add_argument("--plain", action="store_true")
    args = parser.parse_args(argv)
    try:
        if args.command == "tools":
            _emit(inventory())
        elif args.command == "info":
            _emit({**info(args.pdf), "language": language(args.pdf), "fonts": fonts(args.pdf)})
        elif args.command == "text":
            pages = extract_text(args.pdf, layout=not args.raw, first=args.first, last=args.last)
            _emit({"pages": pages})
        elif args.command == "tables":
            _emit(extract_tables(args.pdf))
        elif args.command == "layer":
            _emit(text_layer(args.pdf))
        elif args.command == "fields":
            _emit(form_fields(args.pdf))
        elif args.command == "check":
            report = check(args.pdf, args.max_pages, args.render_dir, args.dpi, args.expect)
            _emit(report)
            return 0 if report["ok"] else 1
        elif args.command == "render":
            _emit({"images": render(args.pdf, args.out, args.dpi, args.first, args.last)})
        elif args.command == "merge":
            _emit(merge(args.inputs, args.out))
        elif args.command == "split":
            _emit(split(args.pdf, args.out_dir, args.ranges))
        elif args.command == "rotate":
            _emit(rotate(args.pdf, args.out, args.degrees, args.pages))
        elif args.command == "fill":
            raw = args.values if args.values.lstrip().startswith("{") else Path(args.values).read_text()
            _emit(fill_form(args.pdf, json.loads(raw), args.out))
        elif args.command == "convert":
            _emit(convert_to_pdf(args.source, args.out, tagged=not args.plain))
    except (ToolMissing, Unsupported, ValueError, RuntimeError, subprocess.TimeoutExpired) as error:
        _emit({"error": type(error).__name__, "message": str(error)})
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
