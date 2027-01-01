# docs/work

Temporary operational material that is not a feature spec, such as store listing drafts and the
state of a long task.

Everything here is expected to become stale and be deleted. Nothing here is a source of truth: if a
fact needs to outlive the work, move it to its owner in `docs/standards/documentation.md` first. How to retire a
page is in `docs/standards/documentation.md`, "Retiring a document".

Read on 2026-12-26 from each file's own header, not from a full read:

| Entry                                                                          | What it is                                                                                                 | When it goes                                                                                                        |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| [`mac-studio-first-run.md`](mac-studio-first-run.md)                           | What only the founder's Mac Studio can do: the server, the full test runs, packaging, the switch           | An item goes in the commit that settles it; the file when it is empty                                               |
| [`documentation-program/`](documentation-program/)                             | State of the documentation program of 2026-12-26: open branches, coverage and what to reopen after a merge | When every row of "Open again after a merge" is done                                                                |
| [`connectors-readiness/`](connectors-readiness/README.md)                      | Connectors, skills and plugins: what was proven, the proving session that is not finished, the Google demo | When Notion, Sentry and Todoist are proven or off the release list and Google has verified the app                  |
| [`cloudflare-readiness.md`](cloudflare-readiness.md)                           | Running the web app on Cloudflare Workers, paused at a size limit                                          | The home of production was decided without it (D-2026-12-25-02), so it can go once its findings are in their owners |
| [`chrome-extension-readiness.md`](chrome-extension-readiness.md)               | Team board of the Chrome readiness work of 2026-12-13                                                      | When its open items are in `audit/`                                                                                 |
| [`vscode-readiness/`](vscode-readiness/README.md)                              | Team board of the VS Code readiness work of 2026-12-13                                                     | The same                                                                                                            |
| `mobile-readiness/`                                                            | Team board, brief and devices of the mobile readiness work                                                 | The same                                                                                                            |
| [`app-store-listing.md`](app-store-listing.md)                                 | Text prepared for the first App Store submission                                                           | After the submission                                                                                                |
| [`engineering-org/`](engineering-org/README.md)                                | Coordination state of the Free launch operation of 2026-12-04; its tables are a record of 2026-12-05       | Its own header says when the operation ends. Move what is still true first                                          |
| [`public-readiness-audit-2026-11-22.md`](public-readiness-audit-2026-11-22.md) | A dated launch audit whose reading never closed                                                            | When its findings are in `audit/`                                                                                   |
| [`QA_LEDGER.md`](QA_LEDGER.md)                                                 | The one ledger the founder requires here. A historical log of November with a status section at its top    | It stays until the founder says otherwise                                                                           |

Open work does not live here. Every open item, including the founder action queue and the
cross-surface status ledger, is under `audit/`: start with `audit/README.md` and
`audit/plan/waves.md`.

A file named `*status.md`, `*progress.md` or `*todo.md` is refused here by
`scripts/check-doc-registry.mjs`, because a status page is wrong the day after it is written.
