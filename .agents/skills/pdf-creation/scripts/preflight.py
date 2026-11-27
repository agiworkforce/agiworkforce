"""Print what this skill needs that the sandbox lacks, then the API the build calls."""
from __future__ import annotations

import ast
import importlib
import shutil
import sys
from pathlib import Path

sys.dont_write_bytecode = True

HERE = Path(__file__).resolve().parent
TOOLS = {"soffice": ("soffice", "libreoffice"), "pdfinfo": ("pdfinfo",), "pdftotext": ("pdftotext",), "pdffonts": ("pdffonts",), "pdftoppm": ("pdftoppm",)}
PACKAGES = {"docx": "python-docx"}
API_MODULES = ("pdfdocs", "pdfbuild")


def missing_tools():
    return [name for name, options in TOOLS.items() if not any(shutil.which(option) for option in options)]


def package_versions():
    found, missing = [], []
    for module, label in PACKAGES.items():
        try:
            imported = importlib.import_module(module)
        except ImportError:
            missing.append(label)
            continue
        found.append(f"{label} {getattr(imported, '__version__', '')}".strip())
    return found, missing


def signature(prefix, node, drop_self=False):
    args = node.args
    if drop_self and args.args and args.args[0].arg in ("self", "cls"):
        args.args = args.args[1:]
    for arg in [*args.posonlyargs, *args.args, *args.kwonlyargs]:
        arg.annotation = None
    if args.vararg:
        args.vararg.annotation = None
    if args.kwarg:
        args.kwarg.annotation = None
    return f"{prefix}({ast.unparse(args)})"


def api_lines(module):
    tree = ast.parse((HERE / f"{module}.py").read_text(encoding="utf-8"))
    lines = []
    for node in tree.body:
        if isinstance(node, ast.FunctionDef) and not node.name.startswith("_") and node.name != "preflight":
            lines.append(signature(f"{module}.{node.name}", node))
        elif isinstance(node, ast.ClassDef) and not node.name.startswith("_"):
            for item in node.body:
                if not isinstance(item, ast.FunctionDef):
                    continue
                if item.name == "__init__":
                    lines.append(signature(f"{module}.{node.name}", item, drop_self=True))
                elif not item.name.startswith("_"):
                    lines.append(signature(f"{module}.{node.name}.{item.name}", item, drop_self=True))
    return lines


def main():
    found, missing_packages = package_versions()
    missing = missing_tools() + missing_packages
    if missing:
        print("MISSING " + ", ".join(missing) + ": use create_office_file and say what was missing")
    else:
        print("READY " + ", ".join([*TOOLS, *found]))
    print(f'API, importable after: import sys; sys.path.insert(0, "{HERE}")')
    for module in API_MODULES:
        print("\n".join(api_lines(module)))


main()
