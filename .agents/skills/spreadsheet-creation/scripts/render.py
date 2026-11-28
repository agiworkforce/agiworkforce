import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

EXIT_TOOL_MISSING = 3


def find_program(explicit, names):
    if explicit:
        return explicit if Path(explicit).exists() or shutil.which(explicit) else None
    return next((found for found in (shutil.which(name) for name in names) if found), None)


def main(argv=None):
    parser = argparse.ArgumentParser(description="Render every sheet of a workbook to PNG images.")
    parser.add_argument("--input", required=True)
    parser.add_argument("--outdir", required=True)
    parser.add_argument("--workdir", default="/home/user/.work/xlsx")
    parser.add_argument("--soffice", default=None)
    parser.add_argument("--pdftoppm", default=None)
    parser.add_argument("--dpi", type=int, default=70)
    args = parser.parse_args(argv)

    soffice = find_program(args.soffice, ["soffice", "libreoffice"])
    pdftoppm = find_program(args.pdftoppm, ["pdftoppm"])
    if not soffice or not pdftoppm:
        print(json.dumps({"ok": False, "missing": [n for n, p in (("soffice", soffice), ("pdftoppm", pdftoppm)) if not p]}))
        return EXIT_TOOL_MISSING
    outdir, workdir = Path(args.outdir), Path(args.workdir)
    outdir.mkdir(parents=True, exist_ok=True)
    workdir.mkdir(parents=True, exist_ok=True)
    profile = (workdir / "profile").resolve().as_uri()
    convert = [soffice, f"-env:UserInstallation={profile}", "--headless", "--convert-to", "pdf", "--outdir", str(workdir), args.input]
    subprocess.run(convert, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=180, check=True)
    pdf = workdir / (Path(args.input).stem + ".pdf")
    prefix = outdir / Path(args.input).stem
    subprocess.run([pdftoppm, "-r", str(args.dpi), "-png", str(pdf), str(prefix)], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=180, check=True)
    images = sorted(str(path) for path in outdir.glob(Path(args.input).stem + "-*.png"))
    print(json.dumps({"ok": bool(images), "pdf": str(pdf), "images": images}))
    return 0 if images else 1


if __name__ == "__main__":
    sys.exit(main())
