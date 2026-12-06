"""Shared helpers for the knowledge-base build scripts. Everything is rebuilt from
data/raw (workflow outputs), the project's capability ledger and the code; nothing here
edits the project outside knowledge-base/."""
import csv, datetime, json, pathlib, re, subprocess

KB = pathlib.Path(__file__).resolve().parent.parent
REPO = KB.parent
RAW = KB / "data/raw"
LEDGER = REPO / "audit/ledger/ecosystem-capability-ledger.jsonl"
LEDGER_META = json.loads((REPO / "audit/ledger/ecosystem-capability-ledger.meta.json").read_text())
APPS = [("web", "Web"), ("desktop", "Desktop"), ("mobile", "Mobile"), ("cli", "CLI"), ("vscode", "VS Code"), ("chrome", "Chrome")]
APP_KEYS = [k for k, _ in APPS]
BUILT_ON = datetime.date.today().isoformat()
_authored_file = KB / "data/authored.json"
_authored = json.loads(_authored_file.read_text()) if _authored_file.exists() else {}
# Page headers carry the date and commit the content was read against, not the date of the last rebuild.
TODAY = _authored.get("date", BUILT_ON)


def git(*args):
    return subprocess.run(["git", "-C", str(REPO), *args], capture_output=True, text=True).stdout.strip()


BUILT_AT = git("rev-parse", "--short=10", "HEAD")
HEAD = _authored.get("revision", BUILT_AT)


def slugify(text, limit=60):
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:limit].strip("-")


def area_slug(sec):
    return f"{int(sec):03d}-" + slugify(LEDGER_META["sections"].get(str(sec), f"section {sec}"))


def area_title(sec):
    return LEDGER_META["sections"].get(str(sec), f"Section {sec}")


def ledger_items():
    return [json.loads(l) for l in LEDGER.read_text().splitlines() if l.strip()]


def load_raw(name):
    """Workflow output saved as data/raw/<name>.json; returns its `result` object."""
    f = RAW / f"{name}.json"
    if not f.exists():
        return None
    data = json.loads(f.read_text())
    return data.get("result", data)


def one_line(text):
    return re.sub(r"\s+", " ", str(text or "")).strip()


def yaml_value(v):
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        return str(v)
    if isinstance(v, (list, tuple)):
        return "[" + ", ".join(yaml_value(x) for x in v) + "]"
    if isinstance(v, dict):
        return "{" + ", ".join(f"{k}: {yaml_value(x)}" for k, x in v.items()) + "}"
    s = one_line(v)
    return '"' + s.replace("\\", "\\\\").replace('"', '\\"') + '"'


def front_matter(**fields):
    lines = ["---"]
    for k, v in fields.items():
        if v is None:
            continue
        lines.append(f"{k}: {yaml_value(v)}")
    lines += ["---", ""]
    return "\n".join(lines)


def path_of(ref):
    """'apps/web/x.ts:120-140 (note)' -> 'apps/web/x.ts'"""
    ref = ref.strip().strip("`").strip("()")
    ref = re.split(r"[\s,;]", ref, maxsplit=1)[0]
    return re.split(r":\d", ref, maxsplit=1)[0].strip("`").strip()


def exists(ref):
    p = path_of(ref)
    return bool(p) and not p.startswith("http") and (REPO / p).exists()


def _hand_maintained():
    """Pages the build treats as input. Fails closed: a missing list would let a rebuild revert every page on it."""
    f = KB / "data/hand-maintained.json"
    if not f.exists(): raise SystemExit("data/hand-maintained.json is missing; without it a rebuild reverts the hand-corrected pages")
    pages = json.loads(f.read_text()).get("pages")
    if not pages: raise SystemExit("data/hand-maintained.json lists no pages")
    missing = [p for p in pages if not (KB / p).is_file()]
    if missing: raise SystemExit(f"data/hand-maintained.json lists pages that do not exist: {missing}")
    return set(pages)


HAND_MAINTAINED = _hand_maintained()


def _corrections():
    """Hand corrections to rendered pages (data/corrections.json). Fails closed like the page list."""
    f = KB / "data/corrections.json"
    if not f.exists(): raise SystemExit("data/corrections.json is missing; without it a rebuild reverts the hand corrections to rendered pages")
    pages = json.loads(f.read_text()).get("pages")
    if not pages: raise SystemExit("data/corrections.json lists no pages")
    for rel, entry in pages.items():
        if rel in HAND_MAINTAINED: raise SystemExit(f"data/corrections.json corrects {rel}, which data/hand-maintained.json already keeps whole")
        if not entry.get("hunks") or not all(h.get("from") and "to" in h for h in entry["hunks"]): raise SystemExit(f"data/corrections.json: {rel} has an empty or malformed hunk")
    return {rel: entry["hunks"] for rel, entry in pages.items()}


CORRECTIONS = _corrections()


def apply_corrections(rel, text):
    """Replace each correction's rendered lines with its corrected lines. Every hunk must match exactly once in the rendered text."""
    hunks = CORRECTIONS.get(rel)
    if not hunks: return text
    lines = text.split("\n"); spans = []
    for h in hunks:
        n = len(h["from"]); at = [i for i in range(len(lines) - n + 1) if lines[i:i + n] == h["from"]]
        if len(at) != 1: raise SystemExit(f"data/corrections.json is out of date for {rel}: {len(at)} places render {h['from'][0][:80]!r}; the data behind the page changed, re-review the correction")
        spans.append((at[0], at[0] + n, h["to"]))
    spans.sort()
    if any(a[1] > b[0] for a, b in zip(spans, spans[1:])): raise SystemExit(f"data/corrections.json: corrections of {rel} overlap")
    for start, end, to in reversed(spans): lines[start:end] = to
    return "\n".join(lines)


def write(rel, text):
    """Write a built page. A page listed in data/hand-maintained.json is an input, not an output: it is left as it is. Corrections in data/corrections.json are applied to what the build rendered."""
    f = KB / rel
    if rel in HAND_MAINTAINED: return f
    text = apply_corrections(rel, text)
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(text if text.endswith("\n") else text + "\n")
    return f


def read_csv(path):
    with open(path, newline="") as f:
        return list(csv.DictReader(f))


def cell_status(cells, app):
    c = (cells or {}).get(app)
    return c["s"] if c else "n/a"


def roll_up(statuses):
    """Implementation status of a feature on one app, from the statuses of its items."""
    real = [s for s in statuses if s != "n/a"]
    if not real:
        return "n/a"
    if all(s == "done" for s in real):
        return "built"
    if all(s == "missing" for s in real):
        return "missing"
    return "partial"


def live_result(cells, app):
    lv = ((cells or {}).get(app) or {}).get("live")
    return lv.get("result") if isinstance(lv, dict) else None


RESOLUTION_BASIS = "capability ledger as read on 2026-12-05, rolled up from its cells; where the feature page's reading of 2026-11-24 differs on whether the feature exists on an app, existence_resolution in catalog.json names the side the catalog follows and why"


def load_existence_resolution():
    """The hand-maintained resolution of catalog-versus-ledger existence disagreements."""
    f = KB / "data/existence-resolution.json"
    if not f.exists(): raise SystemExit("data/existence-resolution.json is missing; without it a rebuild drops the existence review from the registry and catalog")
    r = json.loads(f.read_text())
    for key in ("review", "closed_classes", "cells", "ledger_unverified", "readme"):
        if not r.get(key): raise SystemExit(f"data/existence-resolution.json has no {key}")
    return {key: r[key] for key in ("review", "closed_classes", "cells", "ledger_unverified", "readme")}
