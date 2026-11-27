from __future__ import annotations

import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

REQUIRED_TOOLS = ("soffice", "pdftoppm", "pdftotext")
FONT_CHECKS = {"Arial": "Liberation Sans", "Times New Roman": "Liberation Serif", "Courier New": "Liberation Mono"}


def report(ok: bool, message: str) -> bool:
    print(f"{'PASS' if ok else 'FAIL'} {message}")
    return ok


def main() -> int:
    failures = 0
    try:
        import docx
        import lxml

        report(True, f"python-docx {getattr(docx, '__version__', 'unknown')} and lxml {lxml.__version__} import")
    except ImportError as error:
        report(False, f"python library missing: {error}")
        return 1
    rendering = True
    for tool in REQUIRED_TOOLS:
        found = shutil.which(tool)
        if not report(found is not None, f"{tool} on PATH"):
            rendering = False
    if shutil.which("fc-match"):
        for font, twin in FONT_CHECKS.items():
            answer = subprocess.run(["fc-match", font], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True).stdout
            failures += not report(twin in answer, f"{font} resolves to {twin}: {answer.strip()}")
        for language in ("hi", "ar", "zh"):
            listed = subprocess.run(["fc-list", f":lang={language}", "family"], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True).stdout.strip()
            print(f"INFO fonts covering {language}: {len(listed.splitlines()) if listed else 0}")
    else:
        report(False, "fc-match missing, font mapping unchecked")

    import example_agenda
    import inspect_docx
    from docx import Document

    with tempfile.TemporaryDirectory() as work:
        output = example_agenda.build(str(Path(work) / "agenda.docx"), check=False)["file"]
        problems = inspect_docx.structure_problems(Document(output))
        failures += not report(not problems, f"agenda fixture structure: {problems or 'clean'}")
        if rendering:
            import render_pages

            pdf = render_pages.render_pdf(output, work)
            pages = render_pages.pdf_page_texts(pdf)
            failures += not report(len(pages) == 1, f"agenda renders to {len(pages)} page(s)")
            found = inspect_docx.page_problems(Document(output), pages, 1)
            failures += not report(not found, f"agenda page checks: {found or 'clean'}")
        else:
            print("SKIP render checks, tools missing")
    return 1 if failures or not rendering else 0


if __name__ == "__main__":
    sys.exit(main())
