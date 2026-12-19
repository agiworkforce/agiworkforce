#!/usr/bin/env python3
"""Merge the three-leader parity study (started 2026-12-07) into data/raw/competitors.json.

Not part of the rebuild chain: the merged competitors.json is committed, so a rebuild never needs the study
archive. Run this only to repeat the merge from the archive:

    python3 -I tools/07_merge_leader_study.py <study-dir> [<verified-dir>]

<study-dir> holds matrix/matrix-working.json, research/*.jsonl and agi-code/*.jsonl. <verified-dir> holds
verified-*.jsonl: capabilities all three leaders offer that were re-traced against main on 2026-12-12 (these
override the study's AGI status, for study-added capabilities too, matched by topic and position). Without it the study's own status is used for every row.

What it does, per capability of the 31 original topics: adds a "gemini" block (has, product, evidence with
url, says, plans, checked), applies claude_change and chatgpt_change corrections, records an "agi" status and a
"leaders_all_three" flag. It appends the study's new capabilities (new topics where the study made them) with
"study_added": true. Only the one-sentence 'says' lines and addresses already in the study are copied. Running it
again on a merged file gives the same file."""
import collections, glob, json, pathlib, re, sys

KB = pathlib.Path(__file__).resolve().parent.parent
TARGET = KB / "data/raw/competitors.json"
VERIFIED_DATE = "2026-12-12"
NOT_TRACED = "not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it"


def jsonl(path):
    return [json.loads(l) for l in pathlib.Path(path).read_text().splitlines() if l.strip()]


def clean_evidence(evs):
    out = []
    for e in evs or []:
        item = {"url": e["url"].strip(), "says": " ".join(e["says"].split())}
        for k in ("plans", "checked", "via"):
            if e.get(k): item[k] = " ".join(str(e[k]).split())
        out.append(item)
    return out


def block(b):
    out = {"has": b["has"], "product": b.get("product") or "", "evidence": clean_evidence(b.get("evidence"))}
    if b.get("needs_hands_on"): out["needs_hands_on"] = True
    return out


def pick_gemini(entries):
    """entries: research lines for one id, in file order. The latest line with a known value wins; if none is known,
    the evidence of all lines is kept so the reasons for 'unknown' are not lost."""
    known = [e for e in entries if e["gemini"]["has"] != "unknown"]
    if known:
        g = block(known[-1]["gemini"])
        if any(e.get("needs_hands_on") for e in entries[-1:]): g["needs_hands_on"] = True
        return g
    g = block(entries[-1]["gemini"])
    seen, ev = set(), []
    for e in entries:
        for x in clean_evidence(e["gemini"].get("evidence")):
            if (x["url"], x["says"]) not in seen: seen.add((x["url"], x["says"])); ev.append(x)
    g["evidence"] = ev
    if any(e.get("needs_hands_on") for e in entries): g["needs_hands_on"] = True
    return g


def apply_change(cap, side, change):
    """A claude_change or chatgpt_change replaces the recorded value and adds its evidence; earlier evidence stays."""
    cur = cap[side]
    cur["has"] = change["has"]
    have = {(e["url"], e["says"]) for e in cur["evidence"]}
    cur["evidence"] += [e for e in clean_evidence(change.get("evidence")) if (e["url"], e["says"]) not in have]


def title_of(slug):
    return slug.replace("-", " ").capitalize()


def date_in(text):
    m = re.search(r"\d{4}-\d{2}-\d{2}", text or "")
    return m.group(0) if m else None


def main():
    if len(sys.argv) not in (2, 3): raise SystemExit(__doc__)
    study = pathlib.Path(sys.argv[1]); verified_dir = pathlib.Path(sys.argv[2]) if len(sys.argv) == 3 else None
    matrix = json.loads((study / "matrix/matrix-working.json").read_text())
    rows = {r["id"]: r for r in matrix["rows"]}
    research = collections.defaultdict(list); new_rows = []
    for f in sorted(glob.glob(str(study / "research/*.jsonl"))):
        if "merlin" in pathlib.Path(f).name.lower(): continue
        for x in jsonl(f):
            if x.get("new"): continue
            if "id" in x: research[x["id"]].append(x)
    verified = {}
    if verified_dir:
        for f in sorted(glob.glob(str(verified_dir / "verified-*.jsonl"))):
            for x in jsonl(f):
                if "id" in x: verified[x["id"]] = x

    data = json.loads(TARGET.read_text())
    topics = data["result"]["topics"]
    for t in topics:  # drop what an earlier run appended, then append again
        t["trace"]["capabilities"] = [c for c in t["trace"]["capabilities"] if not c.get("study_added")]
    topics[:] = [t for t in topics if not t.get("study_added") or t["trace"]["capabilities"]]
    by_slug = {t["slug"]: t for t in topics}
    stats = collections.Counter()

    def agi_of(cid):
        v = verified.get(cid)
        if v:
            a = {"status": v["status_2026_12_12"], "as_of": VERIFIED_DATE, "basis": f"re-traced against main on {VERIFIED_DATE}", "surfaces": v["surfaces"], "missing": v.get("missing", ""), "evidence": v.get("evidence", []), "entry_point": v.get("entry_point", ""), "size": v.get("size", "")}
            if "changed_since_2026_12_07" in v: a["changed_since_study"] = v["changed_since_2026_12_07"]
            stats["verified"] += 1
            return a
        r = rows[cid]
        a = {"status": r["agi_now"], "as_of": date_in(r["agi_basis"]), "basis": r["agi_basis"]}
        if r.get("agi_web"): a["web_status"] = r["agi_web"]
        stats["study_status"] += 1
        return a

    for t in topics:
        if t.get("study_added"): continue
        for i, c in enumerate(t["trace"]["capabilities"], 1):
            cid = f"CAP-{t['slug']}-{i:02d}"
            if cid not in research: raise SystemExit(f"no research line for {cid}")
            for side, key in (("claude", "claude_change"), ("chatgpt", "chatgpt_change")):
                ch = next((e[key] for e in reversed(research[cid]) if e.get(key)), None)
                if ch: apply_change(c, side, ch); stats[f"{side}_changes"] += 1
            c["gemini"] = pick_gemini(research[cid])
            c["agi"] = agi_of(cid)
            c["leaders_all_three"] = all(c[p]["has"] == "yes" for p in ("claude", "chatgpt", "gemini"))
            r = rows[cid]
            if r["leaders_yes"] != sum(c[p]["has"] == "yes" for p in ("claude", "chatgpt", "gemini")): stats["leaders_yes_differs_from_matrix"] += 1
            if r["gemini"] != c["gemini"]["has"]: stats["gemini_differs_from_matrix"] += 1
            stats["gemini_known" if c["gemini"]["has"] != "unknown" else "gemini_unknown"] += 1
        t["claude_chatgpt_evidence_reviewed"] = "2026-11-22"
        t["gemini_evidence_checked"] = "2026-12-07"

    for n in matrix["new_rows"]:
        slug = n["topic"]
        if slug not in by_slug:
            t = {"slug": slug, "title": title_of(slug), "study_added": True, "trace": {
                "summary": f"Capabilities in this topic that Claude, ChatGPT or Gemini offer and the first catalogue of 2026-11-24 did not list. Added by the three-leader study of 2026-12-07.",
                "scope_notes": "This topic did not exist in the first catalogue. Every capability here is study-added: competitor evidence only, with no AGI requirement or implementation trace yet.",
                "capabilities": [], "unresolved_product_choices": [], "could_not_establish": []}}
            topics.append(t); by_slug[slug] = t
        new_id = f"CAP-{slug}-{len(by_slug[slug]['trace']['capabilities']) + 1:02d}"  # position in the topic, as for the 31 original topics
        cap = {"name": " ".join(n["name"].split()), "what_it_is": " ".join(n["what_it_is"].split()),
               "claude": block(n["claude"]), "chatgpt": block(n["chatgpt"]), "gemini": block(n["gemini"]),
               "study_added": True, "requirement": None, "current": None, "gap": "", "acceptance_criteria": [], "verification": None,
               "agi": agi_of(new_id) if new_id in verified else {"status": "unknown", "as_of": None, "basis": NOT_TRACED}}
        cap["leaders_all_three"] = all(cap[p]["has"] == "yes" for p in ("claude", "chatgpt", "gemini"))
        by_slug[slug]["trace"]["capabilities"].append(cap)
        stats["new_capabilities"] += 1
        stats["gemini_known" if cap["gemini"]["has"] != "unknown" else "gemini_unknown"] += 1

    data["summary"] = "For each capability topic, trace Claude, ChatGPT and Gemini evidence to an AGI requirement, the current implementation, the gap, acceptance criteria and verification"
    data["leader_study"] = {"started": "2026-12-07", "gemini_evidence_checked": "2026-12-07", "agi_retraced_for_all_three_leaders": VERIFIED_DATE if verified else None, "merged_by": "tools/07_merge_leader_study.py"}
    TARGET.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    print(dict(stats), "topics", len(topics))


if __name__ == "__main__":
    main()
