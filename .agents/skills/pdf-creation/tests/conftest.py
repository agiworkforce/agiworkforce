import os
import stat
import sys
from pathlib import Path

import pytest

sys.dont_write_bytecode = True
SKILL = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(SKILL / "scripts"))
sys.path.insert(0, str(SKILL / "examples"))

FONTS = {"Liberation Sans", "Liberation Serif", "DejaVu Sans", "Noto Sans", "Noto Sans Devanagari", "Noto Sans Arabic"}


@pytest.fixture
def fonts():
    return set(FONTS)


@pytest.fixture
def fake_bin(tmp_path, monkeypatch):
    directory = tmp_path / "bin"
    directory.mkdir()
    monkeypatch.setenv("PATH", f"{directory}{os.pathsep}/usr/bin{os.pathsep}/bin")
    log = tmp_path / "calls.log"

    def install(name, script):
        path = directory / name
        path.write_text("#!/bin/sh\n" + script)
        path.chmod(path.stat().st_mode | stat.S_IEXEC)
        return path

    install.log = log
    install.directory = directory
    return install


@pytest.fixture
def no_tools(tmp_path, monkeypatch):
    empty = tmp_path / "empty-path"
    empty.mkdir()
    monkeypatch.setenv("PATH", str(empty))
