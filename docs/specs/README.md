# docs/specs

Status: Current
Owner: Product manager role, with the owner of each feature
Last updated: 2026-12-27

A spec here is what other companies call a PRD (product requirements document). One directory per
substantial feature or change, named for the feature. This page owns three things:
when a spec is needed, how a spec is written and reviewed, and the list of specs with their true status.
It does not own the requirements of the shipped product (`docs/product/requirements.md`), the decisions
(`docs/decisions/`) or the order of work (`docs/product/roadmap.md`, "How work is ranked").

## What a directory holds

- `spec.md`: what, why, requirements, acceptance criteria, non-goals
- `plan.md`: approach, affected surfaces, migrations, rollout, risks
- `tasks.md`: the executable work

Add `research.md`, `data-model.md` or `contracts/` only when the work needs them. A small feature may
keep all three in one `README.md` until it grows. A cross-platform feature gets one spec, not one per
surface. When the work ships, the spec goes away and git keeps it: its lasting content moves to
`docs/product/`, `docs/architecture/` or `knowledge-base/` first, and its open items move to `audit/`.

## When a feature needs a spec

Write one when any of these is true:

- it adds something a user can see on more than one surface, or changes how an existing thing works;
- it adds or changes a table, a server contract, a permission or a path that data takes;
- it touches money, plans, consent, retention or a trust boundary (Local, Your key, Cloud);
- it takes more than one pull request, or more than one person or role works on it;
- it needs a switch, a staged start or a way back.

Do not write one for a defect fix (a row in `audit/registers/known-flaws.md` is enough), a refactoring
with no visible change, a text correction, or a gap whose row in `audit/registers/capability-gaps.csv`
already holds the acceptance criteria. If two readers could build two different things from your
request, it needs a spec.

## Current specs

Checked against main on 2026-12-26: each spec's own header, the code it names and the merged pull
requests. "Implemented on main" says that the code is there. It does not say that anyone saw it working
in production. The spec holds the detail.

### In progress

| Directory                | What it is                                                          | Status                                                                                                                                                      |
| ------------------------ | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ads-pilot/`             | The sponsored card under an answer                                  | Implemented on main and in the deployed web build, switched off. The switch-on list in `build-plan.md` is open and needs the founder                        |
| `agi-agents/`            | Persistent personal and team agents                                 | Partially implemented: phase 1 on main except the mobile thread (WP10); phases 2 to 4 planned                                                               |
| `agi-code-cloud-parity/` | AGI Code sessions on the website at the level of Claude's           | In progress; most items open. The sessions' new transcript and composer (pull request 737) are on main, not deployed                                        |
| `ceo-dashboard/`         | The founder console at `/admin` and the staff control plane         | Partially implemented: phase 1 on main, phase 2 partly built, phase 3 planned. The control-plane, entitlement, wallet and tester files are drafts           |
| `chat-home-starters/`    | The first steps under the greeting on the chat home                 | Implemented on main for the web app; not recorded as seen in a running app. Section 1.5 is replaced by a later decision. Ready to be closed                 |
| `chrome-leader-parity/`  | The Chrome extension at the level of the leading browser assistants | In progress: the P0 form work is on main, several requirements in `spec.md` are open or partial                                                             |
| `cloud-computer-agent/`  | An agent with its own cloud computer                                | Partially implemented: phase 0 on main, switched off for users; later phases planned. The founder's answers are open                                        |
| `council/`               | Several models working on one request as a team                     | Implemented in every app; closed in production until migration 0507 is applied. Seen working on a local web app with stand-in models, never with a real one |
| `desktop-global-voice/`  | Dictation from anywhere on the desktop                              | In progress: Quick Write in the Electron app on macOS; the Tauri shell still refuses system-wide dictation                                                  |
| `desktop-parity/`        | The Desktop shell at the level of the Claude and ChatGPT apps       | In progress: the interactive terminal (L3) and a check in a packaged build are open                                                                         |
| `guardian-phase-3/`      | Findings of the code guardian that survive a run                    | Planned: nothing of phase 3 is on main                                                                                                                      |
| `jev-auto-routing/`      | Help from a small model in choosing how Auto answers                | Partially implemented: the response-budget part is on main, switched off; model selection is not implemented                                                |
| `large-file-uploads/`    | Chat files far above the normal size                                | Implemented on main, switched off (`CHAT_LARGE_FILES_ENABLED`); waits for a scanner that takes large files                                                  |
| `native-mobile-apps/`    | The phone apps in Swift and Kotlin                                  | Proposed: a drawn design, values and a study of the leaders; nothing is built and no plan is written                                                        |
| `semantic-decisions/`    | Small yes or no judgements made by a model                          | Partially implemented: the host and evaluation harness are on main; every decision kind is switched off                                                     |
| `tauri-second-app/`      | A small second desktop app that also works without our cloud        | Proposed: audited on 2026-12-30, the first safe repairs are done, three stages are open                                                                     |
| `web-ui-parity/`         | How answers are drawn in the web chat                               | In progress; open items in `tasks.md`                                                                                                                       |

### Built, waiting to be closed

These are done apart from follow-ups. Move what lasts to its owner, move open items to `audit/`, then
delete the directory.

| Directory              | Status                                                                                                                                                                                                                                                 | What is left                                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `mcp-runtime-upgrade/` | Implemented on main and in the deployed web build (pull request 719): background tasks, server skills and code mode on the hosted runtime. Tested, not seen working in a running app. Not implemented on the CLI and desktop's local servers (CAP-110) | A run with a connected server that offers them. The lasting text is already in `docs/architecture/extensions.md` |
| `plan-context-window/` | Implemented on main for web, desktop and mobile. Chrome, VS Code and the CLI do not handle a full chat                                                                                                                                                 | The running check in `tasks.md`, and a home for its rules                                                        |
| `support-ecosystem/`   | Implemented on main and in the deployed web build (pull request 698)                                                                                                                                                                                   | The unverified release actions in its `README.md`                                                                |

### Historical, pending removal

- `website-launch/`: the record of the September 2026 website launch preparation, not a feature in
  progress. It stays until what still cites it points elsewhere: `audit/README.md`,
  `audit/prior-audits/website-launch/`, `audit/live-check/codex-live-verification-queue.md`,
  `docs/architecture/overview.md`, `docs/work/public-readiness-audit-2026-11-22.md`,
  `docs/agent-context/non-md-artifact-status.json`, `scripts/check-non-md-artifacts.mjs` and the evaluation suite
  `tools/evals/semantic-decisions/suites/review_security_gate/`. Its `REFERENCE_INDEX.md` names the current owners.

**Keeping this list true.** Whoever merges work for a spec changes the spec's `Status` line and the row
here in the same pull request. Name the pull request, never a branch or a commit id.

## How a proposal is reviewed

A spec is a technical proposal until somebody decides it. The review happens on a pull request that
holds only the spec, so that the discussion sits beside the text. A pull request with only documents starts
no CI run and cannot join the merge queue; `docs/company/decisions-and-approvals.md`, "Code and
releases", says how it merges.

```mermaid
flowchart LR
  A["Draft: problem and options"] --> B["Owners comment"]
  B --> C{"Does it need the founder?"}
  C -- no --> D["The deciding role decides"]
  C -- yes --> E["Founder decides"]
  D --> F["Decision record, if it binds others"]
  E --> F
  F --> G["Status: Approved. Work starts"]
```

1. **The author** states the problem, at least two real options with their cost and way back, and a
   recommendation. "Do nothing" is one of the options.
2. **Who must comment:** the owner of every subject the proposal changes, from
   `packages/contracts/types/src/shared-ownership.json` and `docs/company/organization.md`. Always
   the qa-lead role for whether the acceptance criteria can be tested. For access, secrets or a trust
   boundary the application-security-engineer; for personal data the privacy-engineer; for a table or a
   migration the database-engineer; for plans, credits or prices the billing-subscription-engineer.
   A comment says what would go wrong and what would fix it. An owner with no objection says so in
   writing: silence is not a review.
3. **Who decides:** one role. The product-manager role decides what the product does, the
   principal-software-architect role how it is built and which package owns it. Neither may be the
   proposal's author; then the main session decides. The founder decides what
   `docs/company/decisions-and-approvals.md` lists. An objection that is not followed is answered
   in the text, not deleted.
4. **How it becomes a decision record.** When the choice binds work outside this feature, is hard to
   undo, or replaces an earlier decision, it goes to `docs/decisions/` with a dated ID, the options that
   were refused and why, and the record it replaces. The technical-decision-recorder role writes it. The
   spec then cites the ID. A choice inside the feature stays in the spec.
5. **Afterwards** the spec's status is Approved and the work may start. If the work shows that the
   decision was wrong, change the decision first, then the code.

The record itself follows the common shape of an architecture decision record: one decision, its
reasons, and a status that says when a later one replaced it (<https://adr.github.io/>, read
2026-12-26).

## Template

Copy this into `spec.md`. The first three sections alone are the **brief**: one page that is enough to
ask whether the work is worth doing. Fill in the rest once the answer is yes. Delete a section only when
it truly does not apply, and say why in one line. Write "unknown" and what would settle it rather than a
guess.

```markdown
# <Feature name>

Status: Draft | In review | Approved | In progress | Implemented on main
Owner: <role>
Last updated: <date>
Decision: <D- ID, or "none yet">

## Problem

What a person cannot do today, or does badly, and how we know: a feedback item, a known-flaws ID, a gap
ID, or a dated observation of a leading product. No solution in this section.

## Who it is for

The persona from `docs/product/requirements.md` section 5, and what they are trying to get done.

## Proposal in one paragraph

What will be different, on which surfaces, and what we will not do (non-goals).

## User stories

As a <persona>, I want <action>, so that <result>. One line each, in the order a person meets them.

## Requirements

| ID   | Requirement                     | Acceptance                                                  | Owner            |
| ---- | ------------------------------- | ----------------------------------------------------------- | ---------------- |
| XX-1 | One behaviour, in present tense | What a tester does and sees. Pass or fail without judgement | Decision or code |

Include the empty state, the error, the refusal, the offline case and what a plan without the feature
shows. An ID is never reused.

## Limits that are not features

Speed, size, load, availability, accessibility, languages and cost ceiling. Name the owner of each
number (`docs/product/non-functional-requirements.md`), do not copy it.

## Surfaces

| Surface | Offers it | Difference and why |
| ------- | --------- | ------------------ |

Web, Desktop, Mobile, Chrome, VS Code, CLI. A difference is also recorded in
`audit/ledger/feature-surface-map.json`.

## Security and privacy

What data is read, stored or sent, to whom, under which mode (Local, Your key, Cloud). Who may use it.
What untrusted text reaches a model or a tool. How long data stays and how a person deletes it.

## Dependencies

Decisions, migrations, other specs, outside approvals, paid services.

## Options considered

Each option with its cost, its risk and its way back, and why it was refused.

## Metrics

What will show that it worked, the event or record that measures it, and the value before we start. If
nothing measures it, say so.

## Risks

What could go wrong, how likely, what it costs a user, and what we do about it.

## Rollout and rollback

The switch and who may turn it. Order of migration, deploy and switch. Who gets it first. What to watch.
How to turn it off, and what happens then to the data people already created.

## Open questions

Each with who can answer it. A question for the founder also goes to
`audit/decisions/open-questions.md`.
```

Where the parts live afterwards: test steps for people go to `docs/qa/` (`docs/qa/TEMPLATE.md`), the
metrics follow `docs/product/success-metrics.md`, and a feature that replaces another follows
`docs/standards/deprecation-policy.md`.

## Limits of this page

- No check compares the status rows with the code. They are true on the date above.
- The review rule was written on this page on 2026-12-26; no decision record sets it. GitHub does not enforce it: the branch rule asks for
  no approving review (`.github/rulesets/README.md`).
