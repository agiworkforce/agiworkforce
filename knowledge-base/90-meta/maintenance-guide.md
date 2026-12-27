---
id: 'META-maintenance-guide'
type: 'meta'
title: 'Maintenance guide'
last_reviewed: '2026-12-25'
---

# Maintenance guide

How to keep this knowledge base true when the code or the product changes.

## How it is built

Pages are of two kinds.

| Kind            | Examples                                                                                                                                                           | How to change one                                                                                  |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| Built from data | Feature pages, area pages, requirement items, competitor traces, system pages, test plans, gap register, indexes, relationship map, coverage                       | Change the data, then re-run the script. Never edit the page by hand: the next build overwrites it |
| Written by hand | `README.md` (update the counts in its State table from the last line the build prints), `00-start/evidence-and-status.md`, `10-requirements/principles.md`, this guide, `70-qa/start-here/*`, `70-qa/setup/web.md`, `70-qa/setup/accounts.md` | Edit the page                                                                                      |

Data lives in `data/raw/` (what the authoring runs returned, one JSON file each), in `20-features/registry.json` (feature identifiers) and, for requirement items and implementation status, in the project's own capability ledger `audit/ledger/ecosystem-capability-ledger.jsonl`.

## The build, in order

```bash
cd knowledge-base
python3 -I tools/01_build_registry.py      # feature identifiers (keeps existing ones)
python3 -I tools/02_render_features.py     # 20-features
python3 -I tools/03_render_pages.py        # 40-systems, 30-surfaces, 60-engineering, glossary, 50-competitors, requirement items
python3 -I 70-qa/tools/build_plans.py      # a refresh of 70-qa, not part of a rebuild: leave it out (see below)
python3 -I tools/05_add_metadata.py        # metadata header on any page without one
python3 -I tools/04_build_indexes.py       # 80-gaps, graph, folder READMEs, coverage, checks
node tools/06_finalize.mjs                 # model names, home folder paths, line endings
pnpm generate:knowledge-base-index         # index.json and index.md, the only writer of both
```

Every script can be re-run at any time. Result sheets keep what testers filled in. Feature identifiers never change once assigned.

**The three-leader study.** `data/raw/competitors.json` carries a `gemini` block, an `agi` status with its trace date and a `leaders_all_three` flag on every capability, and the capabilities the study added (`study_added: true`). They come from the parity study of 2026-12-07 and the re-trace of 2026-12-12 through `tools/07_merge_leader_study.py <study-dir> [<verified-dir>]` (`python3 -I`, repeatable, not part of the rebuild chain: the merged file is committed). To refresh the competitors, re-run the study, run the script, then steps 3, 5, 4 and 6. The page `50-competitors/build-now.md` lists the capabilities all three leaders have that AGI lacks or has in part; it is built by step 3 and needs no hand edit.

**Hand-maintained input.** A correction made by hand to a page is an input of the build, never left to be overwritten. There are two homes. `data/corrections.json` holds corrections to pages the build renders (steps 2 to 4): each hunk names the lines the build renders and the lines they become, `tools/kb_lib.py` `write()` applies them, and a hunk whose lines are no longer found exactly once stops the build, so a change in the data behind the page is re-reviewed, not overwritten. `data/hand-maintained.json` lists the pages that are edited whole (the six surface pages in `30-surfaces/`, the glossary, and engineering and system pages): `write()` never overwrites one, step 2 does not delete a listed feature page, step 5 gives it no header, and step 6 keeps its text but still applies its scrubs (model names, home paths, credentials, line endings) without marking paths. A missing file, an empty list, a listed page that does not exist, or a page that is both listed and corrected stops the build. To bring a correction back under the build, correct the data in `data/raw/` and delete its entry; for the 11 pages that `data/raw/review-applied.json` carries (SURF-web, SURF-vscode, SURF-cli, SURF-desktop, SYS-execution-boundaries, SYS-subscriptions-entitlements-and-usage, SYS-authentication-and-identity, SYS-local-inference, SYS-model-catalog-and-routing, REF-product-requirements-sources and REF-glossary) correct that file as well, because `tools/03_render_pages.py` renders its text instead of the one in `data/raw/foundations.json` and an edit to `foundations.json` alone changes nothing; delete the file's last entry for a kind of page only together with the tests that name it, since the build stops on an empty list and `tools/rebuild.test.mjs` needs one feature page and one competitor page there. The test needs one listed feature README to stay on the list. Never list a page whose data is current: the list freezes it against later ledger changes, and a hunk does not.

The settlement of the catalog-versus-ledger existence disagreements is `data/existence-resolution.json`: step 1 applies it to `registry.json` and stops if a stored ledger reading, a stored page reading or the set of unverified cells no longer matches the live ledger (re-review that cell, then update the file); step 2 writes it into `catalog.json` and the README of `20-features/`. Edit that file, never the catalog.

**Proof that a rebuild reproduces the committed pages.** `pnpm test:knowledge-base` (through `scripts/dev/light-job.sh`) copies the whole knowledge base, runs steps 1 to 6 over the copy and compares every file with the committed one, ignoring the `built_on` and `built_at_commit` stamps. Any other difference must be listed with its reason in `data/expected-drift.json`, and an entry that no rebuild changes any more also fails, so the list only shrinks: when the test fails because the ledger moved, run the build, review the diff, commit it and delete the cleared entries. Step 4 runs its index and check pass twice because the index, the link count and the coverage pages count pages that the same run writes later. `70-qa/tools/build_plans.py` is left out of the test: it is a snapshot of the code (line numbers, label checks, the count of uncommitted files), so run it only for a deliberate refresh of the plans. `index.json`, `data/built/key-facts.json` and the graph edges of the listed pages still come from the older data until it is corrected.

## What to update when something changes

| What changed                                        | Update                                                                                                                                                                                            |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Code of a feature                                   | Re-read the feature (re-run its authoring job, or correct its entry in `data/raw/features-deep-*.json`), then run steps 2, 5 and 6. Set the page's reviewed revision by rebuilding                |
| A feature was added                                 | Add its requirement items to the capability ledger (the project's own process), re-run the area's authoring job, then the whole build. The new feature gets the next free identifier in its area. When its items already belong to other features, list them in `also_answers` in `data/raw/feature-guide.json` with empty `ids`: the feature takes its status from them and owns none. `reviewed_on` and `revision` in its `features-deep` entry set its own review date  |
| A feature was removed                               | Remove its items from the ledger through the project's process. Keep its identifier retired in `registry.json`; never reuse it                                                                    |
| A requirement or owner decision                     | Record it in its project document first (`docs/product`, `docs/decisions`), then re-run the page `10-requirements/established-requirements.md` and correct `principles.md` if a principle changed |
| A capability's status in the code                   | Change the ledger cell through the project's process, then run steps 1 to 6                                                                                                                       |
| Test steps                                          | Never here. They live in `docs/qa/`; `70-qa/test-plans/` holds what should happen and where to find it                                                                                          |
| A hands-on test result                              | Fill the line in `70-qa/results/<app>/results.csv`; copy passing and failing results into the ledger's live result; run step 6                                                                    |
| A defect was fixed                                  | Remove its line from the source list (`70-qa/defects/*.csv`, or the project's `audit/registers/known-flaws.md`) only after a person has seen the fix work; run step 6                             |
| Competitor products changed                         | Save the current official pages again, rebuild the feature catalogue of the leaders, re-run the competitor trace (or the study merge above), and write the new review date                           |
| A subsystem (providers, subscription, sign-in, ...) | Re-run that page's authoring job in `tools/workflows/foundations.js`, then steps 3 and 6                                                                                                          |
| Names of products, plans or labels                  | Re-run the glossary page                                                                                                                                                                          |

## Two status readings

Each feature shows two readings of the code per app: the page's own (from `data/raw/status-from-pages.json`, derived from the page's text by a cheaper pass and not validated item by item) and the capability ledger's. The ledger decides whether a feature applies to an app at all and is the status shown everywhere, except where the two disagree on whether the feature exists: there the page's reading is shown (`data/status-policy.json`; in a 20-case spot-check the page was right 14 times, the ledger 5). Those cases are listed in `ledger-corrections.md`. After re-reading a feature, re-run `tools/workflows/status-from-pages.js` for its pages, then the build. Correct the ledger through the project's own process; for the cells settled in `data/existence-resolution.json`, step 1 then stops until the stored reading is re-reviewed, so the correction is not hidden.

## Finding stale pages

- Each page header has `last_reviewed` and `revision`: the date and project commit its content was read against. They come from `data/authored.json` and do **not** change on a rebuild. Change that file only after the data behind the pages has been re-read against a newer commit; the index and coverage files carry `built_on` for the date of the last rebuild.
- `corrected_on` in a header is the day single statements of the page were corrected against the code. The rest of the page still dates from `last_reviewed`. For a built page it comes from the `corrected_on` field of the feature or area in `data/raw/`.
- So: `git diff --name-only <revision>..HEAD` lists files changed since. A page whose cited files are in that list needs a re-read.
- `90-meta/checks.json` lists links that do not resolve and cited project files that no longer exist. Fix those first.
- `70-qa/code-status/summary.md` shows, per app, how many requirement items cite code that is no longer where the ledger says.

## Checks to run before trusting a change

`python3 -I tools/04_build_indexes.py` prints: broken links, cited files not found, duplicate identifiers, pages without metadata. All four must be zero or explained in `90-meta/checks.json`.

## Rules for writers, human or LLM

1. Read the code or the document before writing. Cite the file and line.
2. Label every statement: seen in a real run, read in the code, stated requirement, competitor evidence, inferred, proposed, unknown.
3. Keep implementation status and verification status apart.
4. One home per fact. Link, do not copy. The project's own documents stay the home of what they already hold.
5. Record open product choices as open. Do not decide them.
6. Configuration by name and purpose only. Never a secret value. No specific model identifiers: point to the catalog.
7. Plain words. Each section must make sense when read alone.

## Where this folder sits

`knowledge-base/` is a tracked folder at the root of the repository, registered in `scripts/check-repo-organization.mjs` and in the documentation table of `AGENTS.md` section 11. The repository's checks read it like any other folder. Three of their rules shape what may be written here:

| Rule | What it means here | Who enforces it |
| --- | --- | --- |
| No model name or model identifier outside the model catalog | `tools/06_finalize.mjs` replaces each with `(model name)`. To say which model, point to the catalog | `pnpm check:model-id-literals` |
| No trailing spaces, no Windows line endings, one newline at the end of a file | `tools/06_finalize.mjs` cleans every text file | the push check |
| No long dash in text | Write a comma, a colon or two sentences | `scripts/check-em-dash-in-copy.mjs` on commit |

The folder is listed in `.prettierignore`: the build scripts own the layout of the pages they write, so the formatter does not touch them.

Not in the repository, by `.gitignore` in this folder:

- `70-qa/evidence/`: screenshots, recordings and server logs from hands-on runs. They stay on the computer where the run was done.
- `50-competitors/data/leader-pages-saved`: a link to saved copies of third-party pages.
- `50-competitors/data/reverse-engineer-extra.csv` and its readable list: leads from studying the leaders' apps. They never enter the repository.

`90-meta/no-interference.json` records a check made on 2026-11-24, before the folder was tracked. It no longer describes how the checks treat the folder.

After any change here, run the last build step and then `pnpm check:model-id-literals` before committing.

## Outdated project documents

Pages that found a project document out of date list it at their end; the full list is `data/built/outdated-documents.json`. The project's own place for such findings is `audit/doc-corrections/contradictions-register.md`. Corrections to project documents are made on a branch and reviewed by the owner before they are pushed.
