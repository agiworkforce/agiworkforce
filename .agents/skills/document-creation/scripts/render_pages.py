from __future__ import annotations

import argparse
import difflib
import glob
import os
import shlex
import shutil
import subprocess
import sys
from pathlib import Path

DEFAULT_TIMEOUT_S = 50
DEFAULT_DPI = 80


class RenderError(RuntimeError):
    pass


def render_pdf(docx_path: str, out_dir: str, soffice: str = "soffice", timeout: int = DEFAULT_TIMEOUT_S) -> str:
    source = Path(docx_path).resolve()
    if not source.is_file():
        raise RenderError(f"input not found: {source}")
    destination = Path(out_dir).resolve()
    destination.mkdir(parents=True, exist_ok=True)
    command = shlex.split(soffice)
    if not command or shutil.which(command[0]) is None:
        raise RenderError(f"{soffice!r} is not installed here; the page cannot be rendered")
    profile = destination / "lo-profile"
    pdf = destination / f"{source.stem}.pdf"
    if pdf.exists():
        pdf.unlink()
    try:
        result = subprocess.run(
            command
            + [
                "--headless",
                "--norestore",
                f"-env:UserInstallation=file://{profile}",
                "--convert-to",
                "pdf",
                "--outdir",
                str(destination),
                str(source),
            ],
            stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            text=True,
            timeout=timeout,
        )
    except subprocess.TimeoutExpired as error:
        raise RenderError(f"rendering took longer than {timeout}s; run it again, the first start is slow") from error
    if not pdf.is_file():
        detail = (result.stderr or result.stdout).strip()[-300:]
        raise RenderError(f"no PDF was produced: {detail}")
    return str(pdf)


def pdf_page_texts(pdf_path: str, layout: bool = False) -> list[str]:
    if shutil.which("pdftotext") is None:
        raise RenderError("pdftotext is not installed here")
    command = ["pdftotext"] + (["-layout"] if layout else []) + [pdf_path, "-"]
    result = subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=30)
    if result.returncode != 0:
        raise RenderError(result.stderr.strip()[-300:] or "pdftotext failed")
    pages = result.stdout.split("\f")
    if pages and not pages[-1].strip():
        pages.pop()
    return pages


def text_diff(before_pdf: str, after_pdf: str) -> list[str]:
    def lines(pdf):
        return [f"p{n} {line.strip()}" for n, page in enumerate(pdf_page_texts(pdf), 1) for line in page.splitlines() if line.strip()]

    return [d for d in difflib.unified_diff(lines(before_pdf), lines(after_pdf), "before", "after", lineterm="", n=0) if not d.startswith(("---", "+++", "@@"))]


def page_images(pdf_path: str, out_dir: str, dpi: int = DEFAULT_DPI, pdftoppm: str = "pdftoppm") -> list[str]:
    command = shlex.split(pdftoppm)
    if not command or shutil.which(command[0]) is None:
        raise RenderError(f"{pdftoppm!r} is not installed here; page images cannot be made")
    destination = Path(out_dir)
    for old in destination.glob("page-*.png"):
        old.unlink()
    subprocess.run(
        command + ["-r", str(dpi), "-png", pdf_path, str(destination / "page")],
        check=True,
        stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        timeout=40,
    )
    return sorted(glob.glob(str(destination / "page-*.png")), key=lambda p: (len(p), p))


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Render a .docx to a PDF and page images.")
    parser.add_argument("docx")
    parser.add_argument("out_dir")
    parser.add_argument("--dpi", type=int, default=DEFAULT_DPI)
    parser.add_argument("--soffice", default=os.environ.get("AGI_SOFFICE", "soffice"))
    parser.add_argument("--pdftoppm", default=os.environ.get("AGI_PDFTOPPM", "pdftoppm"))
    parser.add_argument("--pdf-only", action="store_true")
    args = parser.parse_args(argv)
    try:
        pdf = render_pdf(args.docx, args.out_dir, args.soffice)
        print(f"PDF {pdf}")
        print(f"PAGES {len(pdf_page_texts(pdf))}")
        if not args.pdf_only:
            for image in page_images(pdf, args.out_dir, args.dpi, args.pdftoppm):
                print(f"IMAGE {image}")
    except (RenderError, subprocess.CalledProcessError, subprocess.TimeoutExpired) as error:
        print(f"RENDER FAILED: {error}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
