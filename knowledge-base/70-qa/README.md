---
id: 'QA-README'
type: 'qa'
title: 'QA: testing the apps like a person'
last_reviewed: '2026-12-25'
---

# QA: testing the apps like a person

The checklist of what each app must do, the results and the defects. **The test steps are in [docs/qa](../../docs/qa/README.md)**: one set for people and for agents that use the screen, one file per screen ([index](../../docs/qa/INDEX.md)). No page here repeats them. A feature counts as working only when it has been used in the real app and seen to work. All testing is on localhost, one app at a time.

## Two jobs

| Job               | Who                                 | What it means                                                                                   |
| ----------------- | ----------------------------------- | ----------------------------------------------------------------------------------------------- |
| Code              | The session working in the terminal | Read and fix the code; keep the knowledge base and `code-status` up to date                     |
| Hands on the apps | A session that controls the apps    | Use each app like a person (click, tap, type, drag, swipe) and record what is seen in `results` |

## Read in this order

1. [start-here/rules.md](start-here/rules.md): the owner's rules.
2. [docs/qa/README.md](../../docs/qa/README.md): how to run a file of steps, the machines, the accounts and the shared steps. [start-here/how-to-test-like-a-human.md](start-here/how-to-test-like-a-human.md) keeps the bar for a pass.
3. [start-here/controlling-apps-on-macos.md](start-here/controlling-apps-on-macos.md): what screen control can and cannot do with each app.
4. [start-here/where-things-stand.md](start-here/where-things-stand.md): what is known today, and the single entry point to the verification record.
   - Design and improvement work: [product-improvement-plan.md](product-improvement-plan.md), current design revision [design-revision-3.md](design-revision-3.md).
   - Frontend audit: [frontend-audit/FRONTEND_AUDIT_AND_FIXES.md](frontend-audit/FRONTEND_AUDIT_AND_FIXES.md) and the competitor screenshots still needed, [frontend-audit/FRONTEND_REFERENCE_REQUESTS.md](frontend-audit/FRONTEND_REFERENCE_REQUESTS.md).
5. [setup/](setup/): how to start each app locally, and the test accounts.
6. [test-plans/](test-plans/README.md): what each app must do, item by item.

## Folders

| Folder        | Holds                                                                                                                                                    |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `start-here`  | Rules, method, macOS control notes, today's status                                                                                                       |
| `setup`       | One page per app, and `accounts.md`                                                                                                                      |
| `test-plans`  | 7,200 items across six apps, one file per app and product area. Each item: what should happen, where the code is and where to find it in the app; the steps are in `docs/qa/` |
| `results`     | `<app>/results.csv` for the tester to fill in; `web/verifications.csv`, the verification record; `basics` links to the scorecards of the 70 basic capabilities |
| `defects`     | `found-by-testing.csv` (testers add here), problems seen in the Web app, root causes, defects found by reading code                                      |
| `code-status` | Per app: what the code audit says is built and whether the code it cited is still there                                                                  |
| `evidence`    | Screenshots, recordings and logs. Existing sets are links to where they are kept outside the project; new evidence goes in `evidence/<app>/`             |
| `tools`       | `build_plans.py` rebuilds plans, result sheets and code status from the capability ledger and keeps what testers filled in                               |

## Verification record

Completed verification must survive sessions and agents, and be invalidated only by a relevant change. [results/web/verifications.csv](results/web/verifications.csv) is the one tracked record for the Web app: one row per defect, gap, test item or screen, with its status, the commit the evidence was taken on, the conditions (plan, model family, effort, prompt version, surface), the repository paths whose change invalidates it, the evidence and its limits.

| Column      | Meaning                                                                                                                                                      |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`        | `G<n>` parity gap, `B<n>` row of [defects/web-problems-seen-in-browser.csv](defects/web-problems-seen-in-browser.csv), `fbt:<id>` found by testing, `S<n.n>` test item, `coverage:<n>` row of [results/web/coverage.md](results/web/coverage.md) |
| `level`     | `code_read`, `unit`, `mock_integration`, `real_provider` or `browser`. Rows not rechecked on 2026-11-27 got their level from the reconciliation text; treat it as provisional |
| `status`    | `verified`, `fixed_unverified`, `not_fixed`, `failed_recheck`, `needs_setup`, `environment_blocked`, `owner_decision`, `parity`                              |
| `commit`    | The commit the evidence was taken on. For older rows it is the latest fix commit, a lower bound, so the stale tool over-flags and never under-flags. Blank means unknown |
| `depends_on`| Semicolon-separated paths or globs, taken from the files of the fix commits (tests, docs and other surfaces' apps removed). Blank means nothing can invalidate the row |

Conditions are `key=value` pairs. OpenAI families are written as slot ids (`family:openai/gpt-balanced`); Anthropic families as tiers (`anthropic-balanced-family`), because the model-ID guard rejects the slot spelling for them.

How to keep it honest:

- **Check what a change invalidated:** `node knowledge-base/70-qa/tools/stale-verifications.mjs`. It lists `verified` rows whose `depends_on` paths changed since their commit (`stale`), rows touched only through hot files such as `WebChatPage.tsx`, `ChatComposerNew.tsx`, `MessageBubble.tsx`, `request-processor.ts` and `tool-loop.ts` (`smoke`, and prints the smoke pack), rows whose conditions name a plan, model family or prompt version when the plan registry, `model-families.json` or `published-prompt-versions.json` changed (`conditions`), rows with no usable base (`no_base`) and rows with no `depends_on` (`unscoped`: they cannot be invalidated, which is not the same as fresh). Options: `--base <commit>`, `--status verified,failed_recheck` or `all`, `--worktree`, `--counts`. Self-test: `node --test knowledge-base/70-qa/tools/stale-verifications.test.mjs`.
- **Rechecks of 2026-11-27 were taken on a build made from the qa-web working tree at 21:12 on top of `16bb58ce3b`, which held uncommitted fixes.** Their `commit` is `16bb58ce3b`, so once that tree is committed every such row would read stale. After the lead commits it, run the tool with `--restamp 16bb58ce3b <new commit>` (moves only rows whose conditions say `working-tree`).
- **Add or change a row when a check is run**, with the commit it ran on; never edit a status without new evidence. A recheck result overrides an older status: pass is `verified` at level `browser`, fail or partial is `failed_recheck`, a missing setup is `needs_setup`.
- **Parity gap ledger:** the side-by-side working list stays at `evidence/web/2026-11-26-parity-sol/GAPS-LEDGER.md`. It is on the local machine only (`evidence/*` is ignored by `knowledge-base/.gitignore`) because it holds private evidence and model names. Its status column is superseded by `verifications.csv`: the `G<n>` rows there carry the status, the commit and what invalidates them; the ledger keeps the gap text and the screenshots.

## How this connects to the rest of the knowledge base

- Test items use the capability ledger's identifiers (`S13.10`). The same identifiers are on the requirement pages ([10-requirements/capabilities](../10-requirements/capabilities/)) and on each feature page ([20-features](../20-features/README.md)), which also gives acceptance criteria, edge cases and test scenarios.
- A defect found by testing becomes a line in the gap register ([80-gaps](../80-gaps/README.md)) on the next build.
- Results recorded here are copied into the capability ledger by the code session, which updates the verification status shown on every feature page.

## Where the results are now

Checked 2026-12-12: the ledger has 362 lines (187 person-style records and 175 test records, all local builds). The folder table and reading order above are unchanged and still correct.

Since 2026-11-28 results from every app go to `audit/ledger/verification-records.jsonl` through `pnpm evidence:record`; `results/web/verifications.csv` stays the older Web record. How the two relate, what CI and the hooks run, and the visual QA program of 2026-12-05 (Web on 2026-12-05; Desktop, Mobile, Chrome, CLI and VS Code have records dated 2026-12-06) are in `docs/standards/qa-governance.md`, sections 10 to 14. Read the records for counts; this page does not repeat them.

The figures below are from 2026-11-24 and are history: 7,200 plan items across six apps, 149 seen working then; Web's 19 basics as Free and Subscribed 1 pass, 30 partial, 2 fail, 5 blocked; other apps' basics not run except 9 of 108 CLI checks.
