# Local testing on the Mac Studio

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-26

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

| Address          | What                                                                               | Models                                                                                               |
| ---------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `localhost:3000` | Development server                                                                 | Claude, through the server's own keys                                                                |
| `localhost:3100` | Built site of the commit under test; one network switch per tester on 3111 to 3118 | The test model of `docs/qa/README.md`, for answers that must be the same every time and for failures |

Both use the same practice database, file storage in memory, Stripe's test mode and no mail key.

## Written test flows

| Area                                       | Files              | Run                                                     | State                |
| ------------------------------------------ | ------------------ | ------------------------------------------------------- | -------------------- |
| Chat, projects, billing, sign-in, settings | 18 of 58 web files | 2026-12-26                                              | First wave running   |
| VS Code                                    | 7                  | Journeys of 2026-12-25 and 2026-12-26, not file by file | Partly run           |
| Chrome                                     | 4                  | Journeys of 2026-12-25, not file by file                | Partly run           |
| CLI                                        | 9                  |                                                         | Not run file by file |
| Desktop, local code                        | 7                  |                                                         | Not run              |
| Mobile                                     | 31                 |                                                         | Not run              |
| AGI Code                                   | 21                 | Needs its own repository on this Mac                    | Not run              |

## Found and fixed here

| What                                                                                                       | Branch                             |
| ---------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Messages removed by a rewind stayed in the account                                                         | `fix/cli-account-copy-2026-12-26`  |
| A coding chat lost its project after a change of account, a move, a deletion or an archive                 | `fix/cli-chat-project-2026-12-26`  |
| Long agent tasks stopped at 25 steps without a word; no live to-do list, no `/workflow` in VS Code         | `fix/vscode-agent-runs-2026-12-26` |
| A long task fills the model and fails; a local model's size is unknown; its errors read as an empty answer | `fix/local-models-2026-12-26`      |
| The web app refused the test model, so no written web flow could run                                       | `qa/local-run-2026-12-26`          |
| Four recovery tests of the server failed on macOS                                                          | `qa/local-run-2026-12-26`          |

## Cannot be settled on this Mac without the founder

- Signing, notarizing and publishing AGI Desktop, the CLI and the store builds.
- macOS permission questions for computer use, and a real iPhone.
- The live database, live Stripe and any deploy.
