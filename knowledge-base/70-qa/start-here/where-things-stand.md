---
id: 'DOC-70-qa-start-here-where-things-stand'
type: 'qa-method'
title: 'Where things stand'
last_reviewed: '2026-12-12'
revision: '16bb58ce3b'
---

# Where things stand (2026-11-28, checked 2026-12-12)

Every line says which build it refers to. This is the single entry point: what has been seen working lives in one tracked record, and a tool says which rows a change has put in doubt.

## Checked 2026-12-12

Read against `audit/registers/known-flaws.md`, `audit/blockers/`, `origin/main` (`241fadb64b`) and the code. What is different from the text below:

- **The record has grown.** `audit/ledger/verification-records.jsonl` has 362 lines: 187 person-style records (Web 91, CLI 25, Mobile 22, Chrome 18, Desktop 16, VS Code 15) and 175 test records. All are local builds; nothing is seen working in production. The count of 178 below was true on 2026-12-05.
- **Visual QA is no longer Web only.** Records dated 2026-12-06 exist for Desktop, Mobile, Chrome, CLI and VS Code (build `628f2cbcc9` for most). They show screens from screenshots, many on Free accounts, not whole journeys; the engineering-org log says the screenshot work of the other five apps was not re-checked, so treat their findings as open rows in the register until each is read.
- **"Other apps" below is out of date.** Free-plan records exist for every app now, on local builds (see the Free launch page). The 0 of 14, 0 of 56, 0 of 24 and 0 of 14 basics counts are from 2026-11-24 and no later basics run is recorded.
- **The Web counts are unchanged.** `stale-verifications.mjs --counts` on 2026-12-12 prints the same 637 rows and the same status counts as the table below, because `results/web/verifications.csv` was last committed on 2026-12-04. That means the table is a record of what was seen then, not proof that the 14 `failed_recheck` and 14 `not_fixed` rows are still failing; the later web fixes (#685 and earlier) were not rechecked row by row.
- **Production.** Deployed by hand from main on 2026-12-21, with migrations applied through 0486 (`scripts/config/production-migrations-applied.json`). `/api/version` on the production origin reports the commit and migration it serves. The deploy workflow is still disabled by hand.
- **Blocked or waiting.** The CLI 0.0.11 release awaits the founder (blocker 14); Desktop has never been released (blocker 38); Chrome Store release is blocked on the stable key and a clean-profile sign-in (blocker 35); Android store screenshots (blocker 36).
- **Still waiting on the owner.** The three decisions in `rules.md` were not found answered in `audit/decisions/`.

## Update of 2026-12-05

The counts below are Web-only and dated 2026-11-28. Newer results for all six apps are in `audit/ledger/verification-records.jsonl` (178 lines on 2026-12-05, local builds only; nothing is seen working in production). The visual QA program of 2026-12-05 finished Web; the other five apps were run on 2026-12-06 (see the check above). Method, hooks and CI: `docs/standards/qa-governance.md`.

## Read these, in this order

1. [results/web/verifications.csv](../results/web/verifications.csv): the verification record for the Web app, 637 rows. Columns and rules: [README](../README.md#verification-record).
2. `node knowledge-base/70-qa/tools/stale-verifications.mjs`: lists the rows whose evidence a later change may have invalidated, the smoke pack to rerun first, and the rows that cannot be judged. Self-test: `node --test knowledge-base/70-qa/tools/stale-verifications.test.mjs`.
3. The parity gap ledger, `evidence/web/2026-11-26-parity-sol/GAPS-LEDGER.md`: local to the machine that ran the side-by-side passes (the evidence folder is not tracked). It keeps the gap text and screenshots; its status column is superseded by `verifications.csv`.
4. [results/web/coverage.md](../results/web/coverage.md): the 51 screens and states, as checked by hand on 24 to 26 November.
5. Open defects of the product: `audit/registers/known-flaws.md`, Web section. Eight rows were added on 2026-11-27 for blocker and major problems seen in the browser that had no row.

## Counts per status (Web, 637 rows)

| Status                | Rows | Meaning                                                                                   |
| --------------------- | ---- | ----------------------------------------------------------------------------------------- |
| `verified`            | 483  | Seen working. 133 passed on 2026-11-28 (rechecks E to K, 44 of them new `R28:` rows) and 91 on 2026-11-27, read against `16bb58ce3b`. Three more closed on 2026-12-04 against `e41c8a720b`: G78 and G116 from CI on main (tests and guards, not the browser) and G110 from the env files |
| `not_fixed`           | 14   | Seen failing and not fixed, not reproduced and left open, or (B128) waiting for a prompt version that is not released; B133 is counted here but its expectation, a paid-plan pointer for a Free Drive request, was withdrawn by D-2026-12-07-04 |
| `environment_blocked` | 47   | Cannot be checked on the local kit (human check at sign-up, no GitHub App, no real inbox, fake microphone) |
| `needs_setup`         | 43   | Needs an account, plan or usage level the test browser did not have, or was never retested |
| `owner_decision`      | 23   | The code is as designed or the answer is a product choice for the owner                   |
| `failed_recheck`      | 14   | Fixed in code, then failed or only partly passed when rechecked on 2026-11-27 or 2026-11-28 |
| `parity`              | 10   | A difference from the leaders that is a design choice, not a defect                       |
| `fixed_unverified`    | 3    | Decided and in the code, not yet seen in the browser: G8, G96 and G122, the move of customers off chat prompt version 6 |

Regenerate with `node knowledge-base/70-qa/tools/stale-verifications.mjs --counts`. Rows that were `cannot_tell` in the reconciliation (33) were placed by their evidence text and say so in `limits`.

## Which build the evidence is from

- The rechecks of 2026-11-27 (86 rows; two were left to the lead's test run) were taken on a build made from the `qa/web` working tree at 21:12 on top of `16bb58ce3b`. That tree held fixes not yet committed, so those rows carry `16bb58ce3b` as their commit. After the lead commits the tree, run `stale-verifications.mjs --restamp 16bb58ce3b <new commit>`; until then the tool shows them fresh although part of their code is not in any commit.
- The rechecks of 2026-11-28 (rounds E to K, builds from 01:40 to 06:39 the same morning, 108 earlier rows and 51 new `R28:` rows; 4 more new rows come from rounds C and D) were also taken on `qa/web` working-tree builds on top of `16bb58ce3b`; each row's `conditions` names its build time, account and round. The same re-stamp applies. Rounds C and D (23:16 build) are dated 2026-11-27.
- Older rows carry the latest fix commit as a lower bound, or no commit. Without a commit the tool guesses a base from `last_checked` and says so.
- 207 verified rows have no `depends_on`: nothing can invalidate them, so the tool lists them as `unscoped`, never as fresh. Fill `depends_on` when their fix files are known.

## What a person has not yet seen

- The sign-up form, email verification and code autofill (human check needs a real inbox), connecting an outside app (OAuth needs HTTPS locally), cloud coding sessions (no GitHub App locally), voice with a real microphone.
- Lapsed-plan notice, the five-hour limit refusal, the terms-updated toast (needs an account on an older terms version) and a locked-model pill at 390 wide: no account in that state. Free-plan paths were checked in round E on the new account `agi-web-e5a`; the second Free pass (round F2) has no results file.
- Still failing after the rechecks of 2026-11-28 (`failed_recheck`): B22 (new chat inherits the last model on Free), B86 (sidebar meter does not visibly move after images), B157 and B160 (title not renewed after editing the first message), B210 and B217 (partial on Free, Work not available there), B228 (CSP error from the Cloudflare frame), G27 (fast fling not tested), G40 (exact prompt gives no thought lines), `R28:C2-live-thinking-row`, `R28:C10-planned-step-line-stays`, `R28:header-names-running-step` (opening Thinking runs 1 to 2 minutes before a step is named), `R28:usage-banner-load-time`. `R28:free-word-file-refusal` is still `failed_recheck` in the sheet, but its expectation (Free is refused a Word file) was superseded by D-2026-12-07-04: Free makes Word, Excel, PowerPoint and PDF files, so it is not work to fix and the check to run is that a Free Word request returns a .docx. B128 stays `not_fixed` until the prompt version is released. B133 expected a Free Drive request to be told connectors need a paid plan; D-2026-12-07-04 withdrew that (Drive is a released connector and D-2026-12-07-03 has the chat offer Connect inline), so it needs re-stating, not a prompt release.
- Not run (`needs_setup`): the terms toast rows B151, B168, B192, B213, B215; B84; B138 and B232 (need a real network cut or a cloud task); `R28:usage-banner-dismiss-persists` (banner not shown at 4% use); `R28:shared-page-signed-out`; and the A and B ones (Free-only, lapsed plan, GitHub App, paused image rounds).
- Timing caveat: the Browser pane paints nothing while it is hidden, so a splash or skeleton that lasted 15 to 50 seconds after a reload, a slow progress counter or a frozen timer seen in rounds G to K is not a product result unless a screenshot taken in front shows it too; the notes of those rows say when the pane was hidden.
- Image generation rounds are paused until a GPT image family slot can be pinned.

## Free launch

The Free plan on all six apps, line by line against the launch gate, with the level each line has reached and what a Free user can hit today: [free-launch-readiness.md](free-launch-readiness.md) (2026-12-04). Free-plan results from 2026-12-04 on are in `audit/ledger/verification-records.jsonl`, not in `verifications.csv`.

## Other apps

From the runs of 2026-11-24 on an older base: Desktop 0 of 14 basics, Mobile 0 of 56, VS Code 0 of 24, Chrome 0 of 14, CLI 9 of 108 (6 partial, 3 fail). Since then, Free-plan records exist for all six apps on local builds (2026-12-04 to 2026-12-06; checked 2026-12-12); see the Free launch page. The 7,200 plan items and the code reading for each feature page ([20-features](../../20-features/README.md)) are unchanged. All gaps: [80-gaps](../../80-gaps/README.md).

## Waiting on the owner

- Three decisions: [rules.md](rules.md), last section.
- Open product choices: [10-requirements/open-product-choices.md](../../10-requirements/open-product-choices.md).
- The 23 `owner_decision` rows in `verifications.csv`.
