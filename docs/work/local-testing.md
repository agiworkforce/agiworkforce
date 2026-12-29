# Local testing on the Mac Studio

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-29

What the session on the founder's Mac tests, what it found and what is left. Defects live in
`audit/registers/known-flaws.md`, results in `audit/ledger/verification-records.jsonl`; this page only
says where the work stands. Delete it when every line is settled.

## Who does what

Agreed on 2026-12-26 between the sessions that work at the same time.

| Session                    | Changes                                                                                                                          | Leaves alone                                                   |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Mac Studio (this one)      | Behaviour of the six apps, admin and support pages with their APIs, `docs/qa`, `CHANGELOG.md`, the evidence records, `docs/work` | Colours, spacing, icons, dependency versions, the Expo version |
| Documentation (cloud)      | `docs/` except `docs/qa`, hand-kept `knowledge-base` pages, `audit/blockers`, the document scripts                               | Application code                                               |
| Company operations (cloud) | Security monitoring, incident alerts, operating jobs                                                                             | Admin and support pages                                        |
| Look of the apps (cloud)   | Styles, icons, wording; Mobile to Expo SDK 58                                                                                    | Behaviour                                                      |

## The stacks on this Mac

| Address          | What                                                                                                         | Models                                                                                               |
| ---------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `localhost:3000` | Development server                                                                                           | Claude, through the server's own keys                                                                |
| `localhost:3101` | Built site of the commit under test; one network switch per tester on 3111 to 3118 (Normal, Slow and broken) | The test model of `docs/qa/README.md`, for answers that must be the same every time and for failures |
| `localhost:3300` | The site the unpackaged Desktop app opens                                                                    | The same test model                                                                                  |

All use the same practice database, a local file store, Stripe's test mode and no mail key.

## Live runs of the joined web app and Desktop

Five testers at a time (sign-in and sign-out, support and console, chat, lists and projects, Desktop),
each with its own account. A fault is repaired with a test that failed before, checked by somebody else,
and looked for again in the next run.

| Run | Date       | Commit       | Earlier points gone or right | New faults                  |
| --- | ---------- | ------------ | ---------------------------- | --------------------------- |
| 2   | 2026-12-27 | `8939cc553a` | 26 of 31                     | 4 high, 8 medium and 13 low |
| 3   | 2026-12-27 | `d22acedbe1` | 35 of 42                     | 1 high, 5 medium and 19 low |
| 4   | 2026-12-27 | `8c2b84a565` | 33 of 48                     | 0 high, 6 medium and 23 low |

The rest of each count stood on "partly", "still there" or "not possible on this stack". The repairs of
runs 2 and 3 and two of run 4 are in pull request 777, the other repairs of run 4 follow in the next one.
The types and builds of the six apps passed on the joined commit `d5855add1e`, and so did their unit and
component tests but for one phone test that timed out under load and passes alone. Of the signed-out browser
tests of CI, 1,092 passed on `be6ceea946` and one ran out of time.

## Not seen yet

- What support staff can read under an open access: it needs a failed background job of the workspace.
- The packaged Desktop app, the phone app on a simulator, the Chrome extension's sign-out and the VS Code
  extension on the joined commit.
- Answers of a real Claude model on the joined commit, but for one account of the chat tester: the runs
  above used the test model.
- The repair of a broken web page in an answer: the test model cannot write one.
- CLI flows file by file (9 files), Desktop local code (7), Mobile (31) and AGI Code (21). AGI Code itself is
  on this Mac since 2026-12-29 (`~/agi-code`), and its main journey was seen inside AGI Desktop; the 21 files
  were written from an older copy, so their list of screens is taken again first
  (`node scripts/qa/inventory.mjs --snapshot-agi-code`).

## Cannot be settled on this Mac without the founder

- Signing, notarizing and publishing AGI Desktop, the CLI and the store builds.
- macOS permission questions for computer use, and a real iPhone.
- The live database, live Stripe and any deploy.
