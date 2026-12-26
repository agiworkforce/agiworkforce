# Leadership roles

Status: Current
Owner: founder-chief-of-staff
Last updated: 2026-12-26

Leadership turns the founder's direction into ranked work, a technical plan, ordered steps and one
way of working. It approves nothing for the founder. It is measured by one thing that exists: how
many release blockers and release-blocking defects are open, printed by
`node scripts/check-audit-progress.mjs`. No target number or date for that count is recorded.

This page adds what the agent files do not say. How to read it is in [README.md](README.md). The
general approval and escalation rules are in
[decisions-and-approvals.md](../decisions-and-approvals.md). The five roles are linked below, and each
agent file is the full definition of its role.

There is no agent called CTO, VP or director. The "Founder title map" in
`.agents/skills/agent-workforce/references/roster.md` says which session or role holds the work of
each management title.

## How the five fit together

```mermaid
flowchart LR
  F["Founder: direction"] --> C["Chief of staff: what matters now"]
  C --> T["Program manager: order and milestones"]
  A["Architect: where it belongs, which step first"] --> T
  T --> S["Main session: briefs the specialists"]
  A --> E["Principal engineer: a change nobody else can take whole"]
  P["Process manager: how work is reviewed and called done"] --> S
```

## Roles

| Role                                                                                               | Accountable for                                                                      | Documents it maintains                                                                                                 | Needs from others                                                                                                                                | Done when                                                                                                                                             |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| [founder-chief-of-staff](../../../.claude/agents/leadership/founder-chief-of-staff.md)             | One ranked view of company work, and two founder queues that are current             | `audit/decisions/founder-actions.md`, `audit/decisions/founder-decisions.md`                                           | An item ranking from product-prioritization-specialist; a readiness verdict from release-readiness-auditor; risks from legal-compliance-reviewer | Every priority names one owner and what would close it. Every queue entry really needs the founder, and a decided entry leaves once its record exists |
| [principal-software-architect](../../../.claude/agents/leadership/principal-software-architect.md) | Where a behaviour lives, and the order in which a change crosses packages and apps   | None by default. `ARCHITECTURE.md`, `docs/architecture/` and the three ownership registries when the brief grants them | A settled requirement from product-manager; a review of any trust boundary from application-security-engineer                                    | Each concept in the plan has one named owner, each step has one role, and the rejected options are written down                                       |
| [principal-software-engineer](../../../.claude/agents/leadership/principal-software-engineer.md)   | One change that would leave the code broken if it were split between owners          | None. It returns documentation changes to the owners                                                                   | The architect's plan with this role named in it; exact paths in the brief; a separate migration step from database-engineer                      | The required checks of every touched area pass, each owner has reviewed its part, and the level of proof is named                                     |
| [technical-program-manager](../../../.claude/agents/leadership/technical-program-manager.md)       | The order of the steps, the milestones, and a true picture of where each wave stands | `docs/work/`, except `docs/work/QA_LEDGER.md`; `audit/plan/waves.md` through `pnpm audit:worklist` only                | The ranked list; the architect's step order; ledger changes from test-evidence-analyst; dates from release-manager                               | Every step shows its owner, what it waits for and its proof, and `pnpm check:audit-worklist` passes                                                   |
| [engineering-process-manager](../../../.claude/agents/leadership/engineering-process-manager.md)   | One written way to propose, review, commit and finish work                           | `docs/standards/`, `.github/pull_request_template.md`, `.github/PULL_REQUEST_TEMPLATE/`                                | Findings from engineering-standards-auditor; a guard from devops-engineer                                                                        | The rule stands in one place, contradicting copies are gone, and a guard holds it or is proposed                                                      |

Two notes on the table.

- The program manager owns the folder `docs/work/`, but five other roles may write one named file in it.
  Rule 13 of the roster lists them.
- The architect writes architecture documents only when asked. In normal times
  technical-documentation-engineer keeps them true (see [knowledge.md](knowledge.md)).

## Decisions

Where no source gives a role a decision, the role proposes and the main session decides. That is the
default for every row below.

| Role                         | Decides alone                                                                                                                                                    | Needs approval from                                                                                                                                                                                                | Hands over to                                                                                                                             |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| founder-chief-of-staff       | The proposed order of company work, inside release first (`AGENTS.md` section 13); whether an item belongs in a founder queue or goes back to a role to research | Founder: everything in the queues, and any change of direction                                                                                                                                                     | technical-program-manager for sequencing; technical-decision-recorder for the record; finance-cost-analyst for figures, on a private path |
| principal-software-architect | Which registered owner holds a concept; which placement to recommend; the order of the steps                                                                     | Main session, when more than one placement is reasonable. Founder, for a paid service, a new cost, or a promise about privacy                                                                                      | technical-program-manager to track; the engineers named in the plan; principal-software-engineer for a step that cannot be split          |
| principal-software-engineer  | How to build it inside the granted paths                                                                                                                         | principal-software-architect, to change the placement. The main session, for any path outside the brief. The security role for the area, before a commit that touches sign-in, data separation or outbound traffic | The owner of each path for review; the tester qa-lead names                                                                               |
| technical-program-manager    | Step order, the critical path, milestone and exit evidence, as long as the ranking stays as given                                                                | founder-chief-of-staff, to change the ranking. Founder, to move or publish a launch date                                                                                                                           | sprint-planner for the contents of a sprint; release-manager for release schedules                                                        |
| engineering-process-manager  | The wording and the place of a standard that narrows `AGENTS.md` for one subject                                                                                 | Main session, for `AGENTS.md` and `CLAUDE.md`, which it may not edit. Founder, for branch rules on GitHub                                                                                                          | devops-engineer for guards, hooks and workflows; cloud-security-engineer for `.github/rulesets/`                                          |

Three limits are easy to miss:

- **A defect cannot be ranked away.** Waiving a Critical or High defect in release scope needs the
  founder and a recorded risk. Security, privacy, authorization, billing and data-integrity defects are
  never waived to ship sooner (D-2026-11-28-31,
  `docs/decisions/2026-11-28-founder-decisions.md`).
- **An engineering question is not a founder question.** Engineering settles it and records it under
  `docs/decisions/` (D-2026-11-28-00). The chief of staff sends such an entry back.
- **"Go" is not theirs to say.** release-readiness-auditor gives the verdict and the founder approves
  the release ([release.md](release.md)).

## Escalation

Only what differs from the general rule:

| Situation                                                 | Stop and go to                                                                                      |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Two priorities conflict and both have evidence            | founder-chief-of-staff ranks; the founder decides if it is a choice of direction                    |
| No registry names an owner for a concept                  | principal-software-architect proposes one before anybody writes code                                |
| The code shows that the planned placement does not work   | Back to principal-software-architect. The principal engineer does not choose a new one              |
| A milestone slips because a step waits for the founder    | founder-chief-of-staff puts the exact step in the action queue; the program manager plans around it |
| A figure for the dashboard cannot be read from its source | Show it as unknown. Never estimate it                                                               |
| A standard contradicts `AGENTS.md`                        | `AGENTS.md` wins today; engineering-process-manager corrects the standard                           |

## If a person takes over

What follows is a suggestion. No hiring plan is recorded. The general steps are in
[organization.md](../organization.md#when-a-person-takes-over-a-role).

**Which roles to combine.** Two hires cover the department.

- An engineering lead can take architect, principal engineer and process manager. Another reviewer must
  then read the code this person writes, because the owner of a design misses its faults.
- An operations or program lead can take chief of staff and program manager. The founder still answers
  the queues.

**Access.** The engineering lead needs write access to the repository. The Engineering staff role fits
if the person also handles feature flags and test accounts. The operations lead can start with no
console role; the Operations role adds service health and kill switches, and the Analyst role adds
totals, revenue and margin included. The matrix is in `docs/specs/ceo-dashboard/staff-roles.md`.
Whether staff access is set up in production is not recorded
([organization.md](../organization.md#staff-roles-for-people)). Nobody here needs platform
administrator access, customer content or production secrets.

**Read in the first week, in this order.**

1. `AGENTS.md`, whole, then `PLAN.md`.
2. `docs/product/definition.md`, the Launch Lock and the open founder questions.
3. `audit/README.md`, then every file in `audit/blockers/`.
4. `docs/decisions/README.md`, then the newest records it lists.
5. Engineering lead: `ARCHITECTURE.md`, `docs/architecture/overview.md` and
   `docs/architecture/trust-boundaries.md`. Operations lead: `docs/development/agent-workflow.md` and
   `docs/runbooks/public-launch.md`.
6. The agent file of the role taken over, whole, and the roster's write-scope rules.

**First tasks.** Each is small and teaches one part of the system.

1. Run `node scripts/check-audit-progress.mjs`. It exits with an error while blockers are open; that is
   correct. Explain each blocker file to the founder in one sentence.
2. Go through `audit/decisions/founder-decisions.md`. Some entries already carry "Decided" and a date.
   Confirm that each has a record in `docs/decisions/`, then remove it from the queue.
3. `docs/work/engineering-org/README.md` was last checked on 2026-12-12. Find what is still true, move it
   to its owner, and say whether the folder can go.
4. Take one step of the current wave and check its listed owner and proof against the code.

**What an agent keeps doing.** Reading the registers and preparing the ranking; finding the owner of a
concept; drafting the step table; regenerating the wave plan; checking standards for contradictions.
The person decides, answers for the result, and reviews what the agents return.

## Known gaps

- No capacity or speed of work is measured, so a plan has an order but no reliable dates.
- Lanes in `docs/agent-context/lanes.json` are advisory. Nothing stops two roles from writing the same
  file; the main session checks the diff.
- Every path in `.github/CODEOWNERS` names the founder, the only human reviewer. GitHub does not require
  an approving review today, so a missing review does not stop a merge
  ([decisions-and-approvals.md](../decisions-and-approvals.md)).

## Related documents

- [organization.md](../organization.md): the ownership matrix for every subject.
- [product.md](product.md): the roles that supply requirements and the item ranking.
- `docs/standards/working-method.md`: how any task is carried out.
- `docs/development/agent-workflow.md`: how work is split, reviewed and integrated.
