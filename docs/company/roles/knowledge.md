# Knowledge roles

Status: Current
Owner: project-knowledge-manager
Last updated: 2026-12-26

Knowledge keeps what the company knows findable and true, so that nobody has to learn the same thing
twice. This matters more here than in most companies: an AI specialist starts each task with no memory,
so only what is written down exists for it. Health is checked, not scored. `pnpm docs:check` and
`pnpm check:doc-freshness` pass or fail, and `knowledge-base/90-meta/coverage.md` counts what has been
documented and seen. No target is recorded.

This page adds what the agent files do not say. How to read it is in [README.md](README.md). The
general approval and escalation rules are in
[decisions-and-approvals.md](../decisions-and-approvals.md). The writing rules are in
`docs/standards/documentation.md`, and `AGENTS.md` section 11 says where each kind of knowledge lives.
Titles such as "technical writer" are mapped in the "Founder title map" of
`.agents/skills/agent-workforce/references/roster.md`.

## Who keeps which documents

Five roles write documents here, and other departments write theirs. Start with this split:

| Document                                 | Kept by                                                                                                                               |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| How the system is built                  | technical-documentation-engineer                                                                                                      |
| What was decided                         | technical-decision-recorder                                                                                                           |
| How to set up and work in the repository | developer-experience-engineer                                                                                                         |
| What the product is, feature by feature  | project-knowledge-manager                                                                                                             |
| The rules the code follows               | engineering-process-manager writes them ([leadership.md](leadership.md)); engineering-standards-auditor checks that they are followed |
| What the product must do                 | product-manager ([product.md](product.md))                                                                                            |
| How to carry out an operation            | The role the roster names for each runbook (rule 16)                                                                                  |
| Help and API pages for users             | documentation-specialist ([support.md](support.md)) and developer-advocate ([marketing.md](marketing.md))                             |

## Roles

| Role                                                                                                      | Accountable for                                                              | Documents it maintains                                                                                                                                                                                 | Needs from others                                                                                                     | Done when                                                                                                                                         |
| --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| [project-knowledge-manager](../../../.claude/agents/knowledge/project-knowledge-manager.md)               | The product reference, and that work can resume after an interruption        | `knowledge-base/`, except the parts of `knowledge-base/70-qa/` that the quality roles own                                                                                                              | Status changes in the capability ledger; test results from test-evidence-analyst; corrections from the engineers      | Each rebuilt page traces to its data, the build reports no failure, and each promoted note is found in its new home before the old one is deleted |
| [technical-documentation-engineer](../../../.claude/agents/knowledge/technical-documentation-engineer.md) | That architecture documents describe the code as it is today                 | `ARCHITECTURE.md`; `docs/architecture/`, except `docs/architecture/trust-boundaries.md`; `docs/generated/` through `pnpm generate:doc-matrices`; package and service READMEs when the brief names them | The architect's decision; the engineer who changed the code; application-security-engineer for trust boundary wording | Every changed statement points to the code, contract or decision that makes it true, and `pnpm docs:check` passes                                 |
| [technical-decision-recorder](../../../.claude/agents/knowledge/technical-decision-recorder.md)           | That no decision lives only in a chat                                        | `docs/decisions/`, with its index                                                                                                                                                                      | A decision that somebody with the right to make it has made, with its date and evidence                               | The record has an ID, the older record it replaces is marked, the index lists it, and each follow-up has an owner                                 |
| [developer-experience-engineer](../../../.claude/agents/knowledge/developer-experience-engineer.md)       | That a fresh clone becomes a working setup, and that known traps are written | `CONTRIBUTING.md`; `docs/development/`, except `docs/development/ci-and-deploys.md`                                                                                                                    | Reports of what failed, with the exact error; changes to root commands from devops-engineer                           | The documented step was run and worked, or the report says it was only checked as text                                                            |
| [engineering-standards-auditor](../../../.claude/agents/knowledge/engineering-standards-auditor.md)       | An honest answer to "does this change follow our rules?"                     | None. It writes nothing                                                                                                                                                                                | A fixed scope: a diff, a range or a folder                                                                            | Each finding cites the rule and the code, and each check it relies on is proven to have read those files                                          |

Three details save time:

- **Most of `knowledge-base/` is built from data.** Change the data and rebuild. Only the pages in
  `knowledge-base/data/hand-maintained.json` and the few named in
  `knowledge-base/90-meta/maintenance-guide.md` are edited by hand.
- **Work state is shared.** `docs/work/` belongs to technical-program-manager. The knowledge manager writes
  only the state file its brief names.
- **The auditor's read-only rule is a promise, not a lock.** It has a shell, so the main session checks the
  tree after each run (roster, note above "Write-scope precedence").

## Decisions

Where no source gives a role a decision, the role proposes and the main session decides. That is the
default for every row below.

| Role                             | Decides alone                                                                               | Needs approval from                                                                                                                                 | Hands over to                                                                                                     |
| -------------------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| project-knowledge-manager        | Which pages need a new reading after a change; where a loose note belongs                   | The register writer of the wave, for ledger cells and defect rows. Founder, through the main session, to run an authoring workflow                  | technical-decision-recorder for a decision found in a note; qa-lead for a test result                             |
| technical-documentation-engineer | Which statement is wrong when the document misdescribes correct code, and how to correct it | principal-software-architect, when the text would change the architecture. Main session, for `docs/agent-context/doc-status.json`, a shared path    | A proposed defect row, when the code is the wrong side                                                            |
| technical-decision-recorder      | The ID, the form of the record, and what it supersedes                                      | Whoever owns the decision: the founder, the architect or the product manager. It records and never decides                                          | The owner of each document that now disagrees; founder-chief-of-staff for a question the founder has not answered |
| developer-experience-engineer    | How a development script or a setup document is repaired                                    | infrastructure-engineer's scope for the `.env.example` files, unless the brief grants them. Main session, for shared paths in `docs/agent-context/` | devops-engineer for guards, hooks and workflows; backend-engineer for the test account scripts                    |
| engineering-standards-auditor    | Whether something breaks a rule, and how severe it is                                       | Nobody, for its opinion. It has no power to stop a change: the main session decides                                                                 | The engineer who owns the path; engineering-process-manager to change a standard; devops-engineer for a new guard |

Never edit a document so that wrong code looks right (`AGENTS.md` section 2). When code and document
disagree, first find out which one follows the approved decision.

## Escalation

Only what differs from the general rule:

| Situation                                                                     | Stop and go to                                                                                                    |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| The code contradicts an approved decision                                     | The engineer who owns the code, with a proposed defect row. Leave the document as it is                           |
| Somebody asks for a record of a decision nobody made                          | founder-chief-of-staff or the owning role, as a question with options                                             |
| Two decision records conflict                                                 | The newer one holds. If the dates do not settle it, ask the one who decided                                       |
| A document contains a cost or revenue figure, a private path or personal data | Remove it from the text and tell the main session at once: Git keeps the old version, so a deletion is not enough |
| Two standards contradict each other                                           | The auditor reports both. engineering-process-manager settles it                                                  |
| A setup problem cannot be reproduced on this machine                          | Say so, with the machine assumptions. Do not write a fix nobody ran                                               |

## If a person takes over

What follows is a suggestion. No hiring plan is recorded. The general steps are in
[organization.md](../organization.md#when-a-person-takes-over-a-role).

**Which roles to combine.** One technical writer can take project-knowledge-manager,
technical-documentation-engineer and technical-decision-recorder. The developer experience work fits an
engineer better, as a part of another job. The standards auditor should stay separate from whoever wrote
the change under review; an agent does this well.

**Access.** Write access to the repository. No console role is needed, and no production access. The
writer needs a way to ask the founder and the engineers, because the hardest part is learning which side
of a contradiction is true.

**Read in the first week, in this order.**

1. `AGENTS.md` sections 1, 2, 11 and 13.
2. `docs/README.md` and [documentation-map.md](../documentation-map.md).
3. `docs/standards/documentation.md`.
4. `knowledge-base/README.md`, `knowledge-base/00-start/evidence-and-status.md`, then
   `knowledge-base/90-meta/maintenance-guide.md`.
5. `docs/decisions/README.md` and three of its newest records, to learn the form.
6. `CONTRIBUTING.md` and `docs/development/troubleshooting.md`. Follow the setup yourself and note every
   place where you got stuck.

**First tasks.**

1. Send the notes from your own setup to `CONTRIBUTING.md` or `docs/development/troubleshooting.md`. You are
   the last person who can see them with new eyes.
2. Take five entries of `knowledge-base/90-meta/outdated-documents.md` and check each against today's code.
   That list was last reviewed on 2026-11-24, so some entries may be settled.
3. Pick one architecture page and test ten statements against the code. Correct what is wrong.
4. Read the newest founder decisions and search `docs/` for text that still says the opposite.

**What an agent keeps doing.** Searching for contradictions; checking links and paths; rebuilding the
knowledge base; drafting records; comparing a change with the standards. The person judges what a new
reader needs, removes what is not needed, and decides which of two sources to trust after asking.

## Known gaps

- Many knowledge-base pages show the date and revision of their last reading, and some are weeks older than
  `main`. A page's own date is the one to trust.
- Git history was rewritten on 2026-12-22. Commit ids written before that day do not resolve. Cite a pull
  request, a decision ID or a path instead.
- The checks find a missing header, a dead path or an old date. They cannot tell whether a sentence is true.

## Related documents

- `docs/README.md`: the index of all documentation.
- `audit/README.md`: where unfinished work is recorded, instead of in documents.
- `docs/agent-context/README.md`: how an agent finds the right owner.
- `docs/architecture/code-knowledge-graph.md`: how to query the repository's own graph.
