# Council

Status: Current
Owner: Web lead
Last updated: 2026-12-26

Several models work on one request as a team, and the person gets one answer. Decisions behind it:
`docs/decisions/2026-12-26-council.md`. Shapes on the wire:
`packages/contracts/cloud-contracts/src/council.ts`. Tables: migration 0489.

## What a person sees

1. In the composer's + menu, **Council**, marked **Very high cost**. It arms the next message, like
   Deep Research, and is never chosen for anyone.
2. A setup panel with **Default Council** and **Customize Council**: who takes part, with which model,
   what it is estimated to use, and the limit it stops at.
3. Sending the message starts the council. The reply shows it working, and a side panel shows every
   agent, task, message, disagreement and what has been used.
4. The final answer is the reply itself, in the same chat. The panel keeps the report.

## How it works

| Stage       | Who                          | What happens                                                                                                             | Skipped when                         |
| ----------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------ |
| `plan`      | Architect                    | Reads the request, writes the plan, workstreams, completion criteria and what must be checked                            | never                                |
| `challenge` | Second architects, architect | Each criticises the plan alone. The architect revises it only for objections that matter                                 | no second architect sits             |
| `work`      | Specialists and team leads   | The task board: research, design, analysis. Leads review their team and may add specialists                              | the plan needs no workstream         |
| `respond`   | Independent responders       | Each answers alone and at the same time. None sees another answer, or that others exist                                  | never                                |
| `review`    | Critics                      | Each criticises the answers under letters, without knowing which model wrote them                                        | never                                |
| `revise`    | Only the authors objected to | Each gets the objections to its own answer and nothing else. Critics look at the changed ones when another round is left | no major objection, or no round left |
| `decide`    | Adjudicator                  | Weighs arguments and evidence, not votes, and writes the final answer                                                    | never                                |
| `verify`    | Checks, fact checkers        | Sums are recalculated, cited sources compared with what was read, claims tested with tools                               | nothing to check                     |

Rules the engine keeps:

- **The request is never rewritten.** Every agent gets the person's own words. The plan sits beside them.
- **Independence is structural.** A responder's prompt is built from the request, the shared context and
  the research. The code that builds it has no access to other answers, council messages or the plan's
  view of the solution.
- **One writer.** `advanceCouncil` is the only code that adds tasks, moves the stage or ends a council.
  It runs under a lock on the council's row and is safe to repeat.
- **One paid call is one task.** A task's answer and its charge are stored together, then the ledger
  settles. A finished task is never run or paid again: not after a pause, a restart or a new workflow.
- **Money is bounded before it is spent.** A wave starts only when what is used, what is held and the
  most the wave can cost, plus what the final decision needs, fit the council's limit. The limit also
  caps the length of each answer.
- **An agent's text is data.** Answers, research and messages reach other agents fenced, and never carry
  a permission.
- **A model agreeing is not proof.** A check says how it was made: recalculated, compared with a source,
  run with a tool, or read by another model.
- **Failure is said.** A council that lost an agent, a review or a check ends `partial` with the reason.

## Teams

The architect's plan can name teams. A team has a lead and members, each an agent with its own model and
context. Members' work goes `under_review` until the lead accepts it or sends it back once. A lead or the
architect may add specialists; the engine refuses past the agent limit, two levels of depth, the money
limit or the time limit, and says so in the lead's next turn. Agents write to each other through a
mailbox: a message names an agent, a team, the architect or everyone, is limited in number and length,
and reaches its reader in the reader's next turn. Shared work is stored in versions, and a second writer
of the same version is refused, never merged.

## Controls

Pause and resume the council or one agent, stop, finish now with what is there, message one agent or
everyone, raise the limit, approve the plan first, and continue a council that ended early from its
finished results. A message from the person reaches every later turn word for word.

## Cost

- The estimate prices each seat from the catalog's list prices: the typical figure and the most the
  configuration can use. A model with no price gives no figure.
- Plan-funded amounts are a share of the plan's week, never credits (D-2026-12-01-09). Credits are shown
  only where bought credits pay. Each agent and model is shown as its share of the council.
- Savings that are built: one shared context for everyone with the stable part first, provider prompt
  caching where a model is called again, objections instead of whole answers in a revision, reviews of
  changed answers only, an exact match on earlier planning by the same person, no revision without a
  major objection, no challenge or check without a reason.
- Semantic caching is not used. A council's work depends on fresh sources, the person's own context and
  independent answers, and each of those makes a similar question the wrong key.

## On the phone

The phone app asks, shows and controls; it runs nothing. Its plus sheet opens the setup, where the person
picks the Default Council, a ready-made one or a saved one and sees who sits in it and what it may use.
Seats, models and limits are changed on the web. The app reads a council only while its chat is on screen
and the app is in front, reads it again on return, and never stops one by leaving.

## Where it lives

| Layer         | Code                                                                                    |
| ------------- | --------------------------------------------------------------------------------------- |
| Configuration | `apps/web/lib/council/roles.ts`, `lineup.ts`, `settings.ts`, `access.ts`                |
| Orchestration | `apps/web/lib/council/planner.ts` (pure), `advance.ts`                                  |
| Execution     | `apps/web/lib/council/run-task.ts`, `model-call.ts`, `apps/web/lib/workflows/council-*` |
| Review        | `apps/web/lib/council/prompts.ts`, `parse.ts`                                           |
| Checks        | `apps/web/lib/council/checks.ts`                                                        |
| Usage         | `apps/web/lib/council/estimate.ts`, `pricing.ts`, `model-call.ts`                       |
| Persistence   | `apps/web/lib/council/store.ts`, migration 0489                                         |
| API           | `apps/web/app/api/council/**`                                                           |
| Client        | `packages/client/client-runtime/src/council.ts`, shared by every app                    |
| Interface     | `apps/web/features/council/**`                                                          |
| Phone         | `apps/mobile/src/features/council/**`                                                   |

A council is one `cloud_agent_runs` row, stored with work mode `agiwork`, so Tasks on every surface
lists it, follows it, pauses it and stops it with the code that exists.
