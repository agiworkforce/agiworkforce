# Documentation standard

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-31

How documents in this repository are written, kept true, replaced and removed. It is for everybody who
changes a document or changes code that a document describes.

The table below gives each kind of knowledge its home. Which document owns one subject is in
`docs/company/documentation-map.md`. It does not own the words a user reads in the product
([`product-copy.md`](product-copy.md)) or the way the knowledge base is built
(`knowledge-base/90-meta/maintenance-guide.md`).

## Where each kind of knowledge lives

Do not create arbitrary Markdown: update the owner. Delete a stale or contradictory copy once any
finding, decision, evidence or open issue it holds is in its owner. A new document that fits no row
needs an owner first.

| Kind of knowledge                                              | Home                                                                                         |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Permanent agent rule                                           | `AGENTS.md`                                                                                  |
| Tool-specific agent behavior                                   | `CLAUDE.md` (and pointers in `.claude/rules/`)                                               |
| Company: organization, roles, decision rights, document map    | `docs/company/`                                                                              |
| Architecture                                                   | `docs/architecture/`                                                                         |
| Product requirements                                           | `docs/product/`                                                                              |
| Decision record                                                | `docs/decisions/`                                                                            |
| Standards, path-scoped rules                                   | `docs/standards/`                                                                            |
| Setup, commands, testing, CI                                   | `docs/development/`; test steps for people and computer-use agents in `docs/qa/`             |
| Security                                                       | `docs/security/security.md`                                                                  |
| Platform and legal policy                                      | `docs/compliance/`                                                                           |
| Operational procedure                                          | `docs/runbooks/`; production on the Mac Studio in `docs/MAC_STUDIO_SETUP.md`                 |
| Marketing, content, search and AI visibility                   | `docs/marketing/`                                                                            |
| Feature under development                                      | a directory under `docs/specs/`                                                              |
| Dated external research                                        | `docs/research/`                                                                             |
| Generated from the repo                                        | `docs/generated/`                                                                            |
| Machine-readable agent context                                 | `docs/agent-context/`; query with `pnpm kg`                                                  |
| Temporary operational work                                     | `docs/work/`                                                                                 |
| Audits, gaps, contradictions, open work; verification evidence | `audit/` only, read `audit/README.md`; evidence in `audit/ledger/verification-records.jsonl` |
| Product and feature reference                                  | `knowledge-base/`; read its README                                                           |
| Released user-facing change                                    | `CHANGELOG.md`                                                                               |

An agent's memory or session is never the only home of a rule, a decision or a state.

## Why this page exists

Five decision records written between 2026-12-13 and 2026-12-25 were merged without a row in
`docs/decisions/README.md`. Two of them remove a plan and move production to another home. No check
compares the folder with its index, so none failed. A reader who started at the index would have
worked from replaced decisions. The gap was found by reading, not by a machine.

Two rules follow. A document changes **in the same change** as the thing it describes. And a green check
proves form (a header, a link, a date), never that a sentence is true.

## What every document must have

1. **A header.** `# Title`, a blank line, `Status:`, `Owner:`, `Last updated:`. The owner is a role, not a
   person. Folder indexes (`README.md`) may leave the header out unless they are registered as a source of
   truth in `docs/agent-context/doc-status.json`.
2. **An opening that sets the limits.** Two or three sentences: what this document owns, and what it does
   not own, with a link to the owner of that.
3. **One owner for each fact.** Link to a fact that lives elsewhere. Do not repeat it. A copy is right on
   the day it is made and wrong on a day nobody notices.
4. **Proof within reach.** A statement about behaviour names the path and the symbol that make it true.
   What was not verified is marked unknown, with what would settle it.
5. **An honest date.** Change `Last updated` when you read the content again against the code. If you
   corrected only some statements, say under the header which part was read and from when the rest dates.
6. **A reader who was not here.** Say what the thing is, how it works, who is responsible, how to do the
   job and what can go wrong.

A useful order for a system page: scope, how it works, rules or contract, dependencies, failure and
recovery, known gaps, how it is tested, related documents. Leave out what does not apply.

A page about a limit, about something that ends, or about a person's data answers three more questions:
what happens at the edge, what the reader can do then, and what the page does **not** cover. Write the
answer for Cloud, for a person's own key and for Local when the three differ.

## How to write

- Plain English, short sentences, sentence case headings. Explain a term once or link to the glossary
  (`knowledge-base/00-start/glossary.md`).
- No em or en dashes. No marketing words. No filler that a reader could delete without loss.
- No "TBD", no empty section. If something is unknown, write that it is unknown.
- **Cite a path and a symbol**, such as `connectorReleased` in
  `packages/contracts/types/src/connector-release.ts`. A line number moves with the next edit, so use one
  only for a passage that has no name.
- **Cite a pull request number, not a commit id.** History was rewritten on 2026-12-22 and older ids do
  not resolve (`docs/development/agent-workflow.md`, "Commit Ids").
- **Do not copy a number the code owns**: prices, limits, quotas, model names, provider addresses. Name
  the file and the exported symbol. A count may appear only with the command or file that proves it.
- **Diagrams** are Mermaid blocks in the document, so that a change to one can be reviewed. Use one when
  the order of steps, a set of states or the boundary between parts is hard to say in words. Quote a label that contains
  punctuation. For a system, a context view and a container view are usually enough ([C4
  model](https://c4model.com/diagrams), read 2026-12-26).
- **History is in Git.** No change log inside a document. `CHANGELOG.md` is only for changes that reached
  users.

### What never goes in

The repository is public today, and the move to a private one does not make old text disappear.

| Never write                                                            | Instead                                                                                |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| A cost, margin or revenue figure, or a vendor bill (D-2026-12-02-18)   | Say that the review happened. Figures live in the founder's private archive            |
| A credential, or where a secret value can be read                      | The name of the setting                                                                |
| A home folder path, a private account, customer data                   | A path inside the repository, or a seeded test account                                 |
| How to exploit a weakness that is not fixed                            | Its public ID and title in `audit/registers/known-flaws.md`                            |
| A legal conclusion, a certificate or a compliance claim we do not hold | What the code does, and the obligation's row in `docs/compliance/compliance-matrix.md` |
| Text copied from another company                                       | Our own words, with the address and the date it was read                               |

If one of these is already in a document, tell the coordinator. Deleting the line does not remove it
from Git history.

## Status words

A capability is described with these words and no others. They answer "how far is it", which is a
different question from "has anyone seen it work".

| Word                         | Use it when                                                        | Level in `AGENTS.md` section 13                                          |
| ---------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| Implemented on main          | The code is on `main` and a real entry point reaches it            | "implemented", "statically checked" or "tested"; say which if it matters |
| Implemented on branch (PR n) | The code exists in an open pull request                            | None on `main` yet                                                       |
| In progress                  | Somebody is working on it now, and part of it exists               | None                                                                     |
| Partially implemented        | Some paths or surfaces work and others do not. Name both           | The level of the part that exists                                        |
| Planned                      | It was decided and not started. Cite the decision                  | None                                                                     |
| Not implemented              | Somebody looked and it is not there. Not a promise                 | None                                                                     |
| Unverified                   | The answer could not be established. Say what would settle it      | Unknown                                                                  |
| Deprecated                   | It works and is being withdrawn. Link the date and the replacement | Its level until it is removed                                            |

Add **"switched off"**, **"awaiting migration"** or **"not deployed"** when true. Merged, migrated,
deployed and switched on are separate facts, and each has a place where it can be read
(`docs/development/agent-workflow.md`, "Merged, migrated, deployed, switched on").

"Seen working", "deployed" and "seen in production" are evidence levels. Use them only with a record:
`audit/ledger/verification-records.jsonl`, or for a deployment `/api/version` on the live site. Code that
exists is not "seen working". A passing test is not "seen working". The knowledge base uses its own
labels for the same idea: `knowledge-base/00-start/evidence-and-status.md`.

## Kinds of document

[Diataxis](https://diataxis.fr/compass/) (read 2026-12-26) sorts documents by two questions: does the
reader want to act or to know, and are they learning or working? Mixing kinds is the usual reason why a
page is hard to use. Folders here are arranged by subject, so this table says which kind to expect.
Do not move files to fit it.

| Kind        | The reader wants to    | Where                                                                                                                                                                                   |
| ----------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tutorial    | Learn by doing         | `apps/web/content/docs/get-started/`, `CONTRIBUTING.md`, `docs/MAC_STUDIO_SETUP.md`                                                                                                     |
| How-to      | Finish a job           | `docs/runbooks/`, `docs/qa/`, most of `docs/development/`, help articles in `apps/web/content/support/`                                                                                 |
| Reference   | Look something up      | `docs/standards/`, `docs/generated/`, `docs/agent-context/`, `docs/company/`, registers in `docs/compliance/`, API pages in `apps/web/content/docs/api/`, `knowledge-base/20-features/` |
| Explanation | Understand how and why | `docs/architecture/`, `docs/decisions/`, `docs/product/`, `docs/security/`, `knowledge-base/40-systems/`                                                                                |

`docs/research/` is dated evidence, `docs/specs/` is a plan until the feature ships and `docs/work/` is
temporary. None of the three settles a question.

## When something changes

Update the documents in the same pull request. The check in the last column finds the forms of drift it
was built for and no others.

| When this changes                       | Update                                                                                                                                            | Run                                                                                        |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Behaviour a user can see                | The help article; the surface page in `knowledge-base/30-surfaces/`; the test steps in `docs/qa/`; `CHANGELOG.md` when it ships                   | `pnpm check:support-claims`, `pnpm check:help-feature-map`, `pnpm check:qa-coverage`       |
| A help article                          | Its entry in `apps/web/content/support/support-claims.json`, then rebuild the assistant's corpus                                                  | `pnpm --filter @agiworkforce/web build:support-corpus`                                     |
| A public API route or error             | `apps/web/content/docs/api/`, `apps/web/public/openapi.json`, `docs/standards/http-api-surface.md`                                                | The test `openapi-coverage.test.ts` in `apps/web/lib/server/service-principals/__tests__/` |
| The database                            | `docs/architecture/database.md`; retention in `apps/web/lib/services/deletion-manifest.ts`, which renders `docs/architecture/RETENTION_MATRIX.md` | `pnpm check:neon-migrations`, `pnpm check:retention-graph`                                 |
| What data is collected, sent or kept    | `docs/security/security.md`; the privacy page and its version. Legal text has its own approval (`docs/company/decisions-and-approvals.md`)        | `pnpm check:security-claims`, `pnpm check:privacy-claims`, `pnpm check:policy-versions`    |
| A plan, price or limit                  | The code that owns it, then `docs/product/commercial.md` for its meaning                                                                          | `pnpm check:retired-plan-keys`                                                             |
| A model or a route                      | The catalog (`AGENTS.md` section 4). Documents name no model                                                                                      | `pnpm sync:models:check`, `pnpm check:model-id-literals`                                   |
| A setting (environment variable)        | `apps/web/.env.example` or the app's own example file; the runbook that uses it                                                                   | `pnpm check:env-contract`, `pnpm check:runbook-commands`                                   |
| A program, port or outside service      | `docs/MAC_STUDIO_SETUP.md`, `docs/architecture/services-and-dependencies.md`, the recovery table in `docs/runbooks/business-continuity.md`        | `pnpm check:service-inventory`, `pnpm check:dr-recovery-table`                             |
| A command or a workflow                 | `docs/agent-context/commands.json`, `docs/development/ci-and-deploys.md`                                                                          | `pnpm check:agent-docs`, which reads only `commands.json`                                  |
| A path that documents cite              | Every citation: `git grep -n "<old path>"`                                                                                                        | `pnpm check:reference-integrity`, `pnpm check:retired-paths`                               |
| A decision                              | A record and its row in `docs/decisions/README.md`; every document that now says the opposite                                                     | None. Compare the folder with the index by hand                                            |
| A defect is found or fixed              | Its row in `audit/registers/known-flaws.md`, never a sentence somewhere else                                                                      | The `commit-msg` hook                                                                      |
| A document is added, renamed or removed | The index of its folder, `docs/company/documentation-map.md`, and `docs/agent-context/doc-status.json` if it is a source of truth                 | `pnpm check:doc-registry`, `pnpm check:doc-status`                                         |

The knowledge base has its own table of what to update, in `knowledge-base/90-meta/maintenance-guide.md`.

### When each step happens

| Moment            | Who                                       | What                                                                                                                                                                                                                            |
| ----------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| In a pull request | The author                                | The table above. State in the description which documents changed, or that none needed to                                                                                                                                       |
| At merge          | Whoever merges                            | The six steps under "After a merge" in `docs/development/agent-workflow.md`                                                                                                                                                     |
| At deployment     | Whoever deploys, on the founder's request | `scripts/config/production-migrations-applied.json`; "Where each surface stands" in `docs/architecture/release-architecture.md`; remove "not deployed" where it stopped being true                                              |
| At release        | The release's runbook owner               | `CHANGELOG.md`; the release state in `apps/web/lib/surface-status.ts` and the texts that follow it                                                                                                                              |
| Weekly            | Platform lead                             | The scheduled-run triage of `docs/runbooks/post-launch-maintenance.md`. A document found false on the way is corrected or gets a row in `audit/`                                                                                |
| Monthly           | Repository maintainers                    | Read again the rows of `docs/company/documentation-map.md` whose code moved that month; compare `docs/decisions/` with its index; delete what has expired in `docs/work/`; follow the refresh rule of `docs/research/README.md` |

## Generated files

Never edit one by hand. Change its source and run its command. Where there is a drift check, it
compares the committed copy with a new render.

| File                                                   | Source                                           | Command                                                | Drift check                                                       |
| ------------------------------------------------------ | ------------------------------------------------ | ------------------------------------------------------ | ----------------------------------------------------------------- |
| `docs/generated/*.md`                                  | Harness data, feature catalog and ledgers        | `pnpm generate:doc-matrices`                           | `pnpm check:doc-matrices`                                         |
| `docs/generated/web-frontend/`                         | The web app's code and the page notes            | `pnpm generate:web-frontend-docs`                      | `pnpm check:web-frontend-docs`                                    |
| `docs/product/surface-feature-matrix.md` and its JSON  | `audit/ledger/`                                  | `pnpm generate:surface-feature-matrix`                 | `pnpm check:surface-feature-matrix`                               |
| `docs/architecture/RETENTION_MATRIX.md`                | `apps/web/lib/services/deletion-manifest.ts`     | `renderRetentionMatrixMarkdown` in that file           | `apps/web/lib/services/__tests__/deletion-manifest.test.ts`       |
| `docs/qa/INDEX.md`                                     | `scripts/qa/modules.json` and the test steps     | `node scripts/qa/write-index.mjs`                      | None: run it and read the diff                                    |
| `knowledge-base/index.json`, `knowledge-base/index.md` | The knowledge-base pages                         | `pnpm generate:knowledge-base-index`                   | `pnpm check:knowledge-base-index`                                 |
| Most other knowledge-base pages                        | `knowledge-base/data/`                           | The numbered scripts in `knowledge-base/tools/`        | `pnpm test:knowledge-base`                                        |
| Open-work lists in `audit/`                            | `audit/ledger/ecosystem-capability-ledger.jsonl` | `pnpm audit:worklist`                                  | `pnpm check:audit-worklist`                                       |
| `apps/web/lib/support/agent/corpus.generated.json`     | `apps/web/content/support/`                      | `pnpm --filter @agiworkforce/web build:support-corpus` | `corpus-drift.test.ts` in `apps/web/lib/support/agent/__tests__/` |
| `docs/agent-context/generated/` (not committed, E39)   | The repository                                   | `pnpm kg` renders it when it is needed                 | `pnpm check:agent-context-indexes`                                |

## The checks that hold documentation

`pnpm docs:check` runs the short set. `pnpm check:llm-operability` runs everything and lists every
failure at its end; to diagnose, run the single guard.

| Check                                                                   | Proves                                                                                                  | Does not prove                                            |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `check:doc-registry`                                                    | A document sits in a registered folder, and nobody added a status, progress or to-do page               | That it is in an index                                    |
| `check:doc-status`                                                      | A registered source of truth has one status, owner and valid date                                       | That the owner reads it                                   |
| `check:doc-freshness`                                                   | A registered document's date is at most 120 days behind its last commit                                 | That it was read again, or anything about other documents |
| `check:reference-integrity`, `check:retired-paths`                      | Cited repository paths and links exist                                                                  | That the cited code still does what the text says         |
| `check:readme-facts`                                                    | Versions and counts in the root `README.md` match the code                                              | Other pages                                               |
| `check:security-claims`, `check:privacy-claims`, `check:support-claims` | Each indexed sentence names a proof that exists                                                         | Sentences in documents without a claims index             |
| `check:policy-versions`                                                 | A policy's text cannot change without a dated version. The chain runs it inside `check:guard-inventory` | Legal correctness                                         |
| `check:em-dash`, `check:developer-paths`, `check:secrets`               | Punctuation, home folder paths and credentials in the files each one covers                             | Figures, and folders a guard leaves out                   |

A pull request that changes only `docs/`, Markdown files in the root or issue templates starts no `CI`
run (`paths-ignore` in `.github/workflows/ci.yml`). The guard chain still runs for it in
`.github/workflows/repo-operability.yml`, but that is not the required check. So the pull request never
gets `CI complete`, cannot join the merge queue, and is merged by the founder through the window in
`.github/rulesets/README.md`. Read the result of Repo Operability before you ask for that.

A mistake made twice belongs in a guard. The index gap described at the top is a candidate: a check that
every file in `docs/decisions/` has a row in the index.

## Decision records

Who may decide is in `docs/company/decisions-and-approvals.md`. This section is about the record. It
follows the common form of an architecture decision record: one decision, with its reason and its
consequences ([adr.github.io](https://adr.github.io/), read 2026-12-26).

**Write one** when a choice is hard to reverse, changes what a user gets, spends money, or replaces an
earlier decision.

1. **File:** `docs/decisions/YYYY-MM-DD-<subject>.md`, one decision or one session of decisions.
2. **Identifier:** `D-YYYY-MM-DD-NN` for the founder, `E<n>` when engineering settled it. Search the
   folder for the date first. For `E<n>`, take the number after the highest one:
   `grep -rhoE "\bE[0-9]+\b" docs/decisions | sort -V | tail -1`. Parallel sessions have given the same number to different decisions before
   (`docs/decisions/README.md`, "Identifiers that name more than one decision").
3. **Content:** what was asked, what was chosen, why, what was rejected, what follows, and how anyone can
   tell that it holds: a guard, a test or a path. Date every outside source.
4. **Index:** a row in `docs/decisions/README.md` in the same change.
5. **Consequences:** correct the documents that now say the opposite, or list them as open work in `audit/`.

**Supersede one** by adding, never by rewriting:

1. The new record names what it replaces, down to the clause.
2. The old record gets a dated line, "Superseded by D-..." at the clause, or in the status line when
   the whole record is replaced. Its own words stay as they were.
3. The index row changes from "Current" to "Superseded" or "Superseded in part", with the clause.

A decision that was made and not carried out is still current. Say "Decided, not done", so that nobody
reads the plan as the state.

## Retiring a document

Delete a document when what it describes is gone, when another document owns its content, or when its
work is finished. There is no archive folder: Git is the archive.

1. List what is still true in it: facts, decisions, evidence, open issues.
2. Move each item to its home in the table above, and check that it is there.
3. Find who cites it: `git grep -n "<file name>"`. Point each citation at the new home.
4. Remove its index rows and its entry in `docs/agent-context/doc-status.json`.
5. Delete the file in the same change and run `pnpm check:reference-integrity`.

A dated research note is not deleted for being old. It is marked as replaced in
`docs/research/README.md`. A legal text is never edited after it was published; its versions are kept by
`docs/compliance/policy-versions.json`.

## Review checklist

Before you ask for a review, and again as the reviewer:

- [ ] The document has a header, one owner and an opening that says what it does not own.
- [ ] Three statements, chosen at random, are true in the code today.
- [ ] Every status uses the words above, and none is higher than its evidence.
- [ ] No fact is copied from another owner. Numbers are replaced by the symbol that owns them.
- [ ] Nothing from "What never goes in" is there, including inside a quotation or an example.
- [ ] Every link and path exists. No commit id. External pages have a read date.
- [ ] Indexes are updated. Anything that now contradicts it is corrected or recorded.
- [ ] A person who joined today could do the job or explain the subject after reading it.

## Related documents

- `AGENTS.md` sections 2, 11 and 13: sources of truth, homes and evidence.
- `docs/company/documentation-map.md`: which documents each department keeps.
- `docs/development/agent-workflow.md`: branches, merges and the state of a change.
- `docs/research/README.md`: outside sources and how to refresh them.
- `docs/research/documentation-benchmark-2026-12-26.md`: what was compared before this standard was written.

## External references

Read on 2026-12-26. They support the method above. None of them describes what our product does.

- [Diataxis compass](https://diataxis.fr/compass/): the four kinds of document.
- [Architectural decision records](https://adr.github.io/) and the [MADR template](https://adr.github.io/madr/):
  the form of a record and its states.
- [C4 model diagrams](https://c4model.com/diagrams): which views of a system are worth drawing.
- [GitLab handbook usage](https://handbook.gitlab.com/handbook/about/handbook-usage/): a handbook says what
  is done now, and a process changes by changing its page.
