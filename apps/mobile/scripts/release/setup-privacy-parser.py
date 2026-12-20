import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import venv

# The install below uses pip options (--keyring-provider) that need pip 23.1,
# which ensurepip first bundles with Python 3.12; Xcode's python3 is older.
MINIMUM_PYTHON = (3, 12)
NEWER_PYTHONS = ("python3.14", "python3.13", "python3.12")


def newer_python():
    for name in NEWER_PYTHONS:
        found = shutil.which(name)
        if found:
            return found
    return None


def rerun(interpreter):
    os.execv(interpreter, [interpreter, "-I", "-S", str(Path(__file__).resolve())])


def main():
    if sys.argv[1:]:
        raise ValueError("privacy parser setup takes no arguments")
    if sys.version_info < MINIMUM_PYTHON:
        found = newer_python()
        if not found:
            raise SystemExit(
                "privacy parser setup needs Python %d.%d or newer; %s is Python %s. "
                "Install one (for example `uv python install 3.12`) and put it on PATH."
                % (MINIMUM_PYTHON[0], MINIMUM_PYTHON[1], sys.executable, sys.version.split()[0])
            )
        rerun(os.path.realpath(found))
    # A venv built from a symlinked interpreter (uv's ~/.local/bin/python3.12)
    # records the link's folder as its home and then cannot find its stdlib.
    if os.path.realpath(sys.executable) != sys.executable:
        rerun(os.path.realpath(sys.executable))
    release_root = Path(__file__).resolve().parent
    environment = release_root.parents[1] / ".cache" / "privacy-parser"
    # Rebuilt each run: an environment left by an older Python keeps its old pip.
    venv.create(environment, with_pip=True, clear=True)
    interpreter = environment / ("Scripts/python.exe" if os.name == "nt" else "bin/python3")
    with tempfile.TemporaryDirectory(prefix="install-", dir=environment) as home:
        subprocess.run(
            [str(interpreter), "-I", "-m", "pip", "--isolated", "install", "--disable-pip-version-check",
             "--no-cache-dir", "--keyring-provider", "disabled", "--no-deps", "--only-binary=:all:",
             "--require-hashes", "--no-index", "-r", str(release_root / "privacy-parser-requirements.txt")],
            env={"PATH": os.defpath, "HOME": home, "USERPROFILE": home, "APPDATA": home,
                 "LOCALAPPDATA": home, "PIP_CONFIG_FILE": os.devnull,
                 **({"SYSTEMROOT": os.environ["SYSTEMROOT"]} if "SYSTEMROOT" in os.environ else {})},
            check=True,
            timeout=120,
        )


if __name__ == "__main__":
    main()
