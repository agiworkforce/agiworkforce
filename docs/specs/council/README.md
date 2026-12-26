# Council

Status: Current
Owner: Web lead
Last updated: 2026-12-26

Several models work on one request as a team, and the person gets one answer. Decisions behind it:
`docs/decisions/2026-12-26-council.md`. Shapes on the wire:
`packages/contracts/cloud-contracts/src/council.ts`. Tables: migration 0489.

## What a person sees

1. In the composer's + menu, **Council**, marked **Very high cost**. It arms the next message, like
   Deep Research, and is never chosen for anyone. While it is armed, the composer says what it usually
   uses and where it stops, and names no model, because the council chooses its own.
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

- **The request is never rewritten.** Every agent gets the person's own words, code and markup included.
  They stand in a tag with a mark only the server knows, and that mark is taken out of everything else, so
  no page and no agent can pass for the person. The plan sits beside them.
- **Standing instructions bind.** What the person set for their account, the project or the chat stands
  apart from the chat's material, in a tag of the same kind. Every agent is told today's date, and what an
  earlier chat was about when this one goes on from it.
- **A chat's own limits hold.** A project that cannot be read refuses the council, as it refuses a message.
  A chat with health or connected account data gets only models that do not train on it. In Lockdown mode
  nobody searches the web or runs code, and the estimate and the report say so.
- **A judge did not write what it judges**, as far as the models allow. An answer no critic could examine
  because the only critic uses the same model is named in the report.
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
  run with a tool, or read by another model. A page a search only listed is not a page that was read, and a
  figure whose sign or scale cannot be told, or that cannot be compared, is `not_checked`, never `failed`.
- **A result with a note is kept.** Only work that delivered nothing is blocked. What an agent wrote after
  its last tool shows whether it did. What a member says is still missing goes with its result to everybody
  who reads it, and into the report.
- **What is cut or missing is said.** An answer that stopped at its length is marked for those who judge it
  and in the report. A final answer without its list of figures says that they were not checked.
- **Failure is said.** A council that lost an agent, a review or a check ends `partial` with the reason.
- **Only one workflow drives a council.** Every start has a launch id, stored on the council. A workflow
  whose id is not the stored one gives its work back. A start that was not heard is tried once more under
  a new id; when that fails too, the council is held as it was and the person is told.
- **Pressing and holding cannot miss each other.** Whether to hold, and what a press does, are decided
  under the council's lock with what they are decided on.
- **A final answer that was written is delivered,** also when the council is stopped or lost in the same
  moment, and what did not hold in it is said whatever the outcome.
- **An answer the person has is never taken away.** A council that goes on from another writes into the
  same message only once it has decided. Stopped or failed before that, it leaves the answer that is there.
- **A refused press leaves nothing behind.** What it changes and whether the council may run are one
  transaction.
- **A call whose process went away is settled.** Before a council is closed, by a stop or by the sweep, each
  open hold is ended and what its tools had used is counted. The hourly sweep closes councils nobody read.
- **An answer is told once.** The outcome is stored first, then the message in the chat and the end of the
  run together, then `closed_at`. A council with an outcome and no `closed_at` is told again when it is
  next read.
- **What a page says cannot reach out.** An agent that has the chat, a file or an attached page in its
  context opens only addresses it found by searching or was given, by the same rule as a chat turn. The
  account's custom instructions do not count as such, as in a chat.
- **A tool that was left out is named.** A call that was meant to search, open pages or run code and could
  not is told so, and the report says which work it was.
- **The person's words are screened once.** The question, seat names and instructions, later messages and
  attached text pass the same policy and secret handling as a chat message before they are stored.
- **The same gates as a chat.** Age, terms, the workspace's countries, apps and highest reasoning, and the
  switch that stops managed work apply to a start and to every action that spends. Between two steps the
  workspace is asked again, without the country and the app, which were judged at the start.
- **The next turn knows.** A council's answer is kept as text that came from outside, so a later turn asks
  before it acts on what it says.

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
finished results. A message from the person reaches every later turn word for word, until the final
answer is being written.

Pausing and finishing take effect when the calls that run are done; until then `asked` on the council
says what was asked, and a pause can be taken back. Resuming a council that waits for paused agents sets
them to work again.

A continued council is a new run. It keeps every finished result that nothing missing would have
changed, already paid for: when an answer was missing, the reviews and the decision are made again, and
when only a check was missing, only the check is. A plan whose examination was cut off is examined first. Work built on missing work is done again with it, and a
call that would read exactly the same as one already paid for is answered from that one. When its limit is
too small for what is missing, it waits for a higher limit instead of leaving the same thing out again.
Where there is an answer, every app that can continue asks first, because a new answer replaces it.

A branch of the chat does not take an open council along. It goes on where it was asked.

## Cost

- The estimate prices each seat from the catalog's list prices: the typical figure and the most the
  configuration can use. A model with no price gives no figure. The limit is stated rounded up, so a
  council never passes what it was said to stop at. An app sends the limit it showed with the start, and
  the council gets no more than that. Without a limit of the person's own it is never above the plan's week.
- The estimate counts the project's files of a chat that is not saved yet, and a question in Chinese,
  Japanese or Korean by its characters.
- When the five-hour window, the week or the share for proprietary models would not last, the estimate says
  which one, and whether the council would wait or bought credits would pay the rest. Credits count only
  while they are on, not on hold, and enough. The plan's month is looked at as well. Once the share is
  spent, the council chooses open models for the seats nobody chose a model for, and for members it adds.
- When what is sent needs more than the limit the app showed, the start is refused with
  `council_limit_outdated`. The phone, Chrome and VS Code then ask with the new estimate. The web and the CLI
  give the reason, and the web shows the new figures above the message box.
- A share per agent that is too small for what a seat has to do is refused before the start.
- Searches and sandbox time count towards the council and its limit, also when their call failed.
- A call that gave nothing usable is not charged. It is tried again within its tries; waiting for usage
  to come back is not a try.
- An agent that verifies an answer already paid for may finish in a full week, as the later steps of a
  chat turn may.
- Plan-funded amounts are a share of the plan's week, never credits (D-2026-12-01-09). Credits are shown
  only where bought credits pay, which the spent share for proprietary models alone does not cause. Each agent and model is shown as its share of the council.
- Savings that are built: one shared context for everyone with the stable part first, provider prompt
  caching where the same prompt is sent again, objections instead of whole answers in a revision, reviews of
  changed answers only, an exact match on earlier planning by the same person, no revision without a
  major objection, no challenge or check without a reason.
- Semantic caching is not used. A council's work depends on fresh sources, the person's own context and
  independent answers, and each of those makes a similar question the wrong key.

## Attached text

Text a person attaches from a page is sent beside the question in `attached`, with its title and address.
It becomes part of what every agent reads, fenced as material, and never part of the person's message.
VS Code sends the selected code this way, Chrome the page, and the CLI with `--stdin` what it is given there.
What a person pastes into their message stays in it.

## A start that got no answer

No reply, or a server error, does not say that nothing started. An app asks once more under the same request
id, which returns the council that may have begun, and keeps the chat. The web then goes on asking for a few
tries. The phone and Chrome keep the id for the next press, and VS Code and the CLI name the chat to look in.
Only a refusal gives the words back at once, and a closed Council is one. After a Stop the web asks with
`onlyIfStarted`, which finds a council that began and never begins one.

## On the phone

The phone app asks, shows and controls; it runs nothing. Its plus sheet opens the setup, where the person
picks the Default Council, a ready-made one or a saved one and sees who sits in it and what it may use.
Seats, models and limits are changed on the web. The app reads a council only while its chat is on screen
and the app is in front, reads it again on return, and never stops one by leaving.

## Where it lives

| Layer         | Code                                                                                    |
| ------------- | --------------------------------------------------------------------------------------- |
| Configuration | `apps/web/lib/council/roles.ts`, `lineup.ts`, `settings.ts`, `access.ts`                |
| Orchestration | `apps/web/lib/council/planner.ts` (pure), `advance.ts`, `launch.ts`, `carry.ts`         |
| Execution     | `apps/web/lib/council/run-task.ts`, `model-call.ts`, `apps/web/lib/workflows/council-*` |
| Review        | `apps/web/lib/council/prompts.ts`, `parse.ts`                                           |
| Checks        | `apps/web/lib/council/checks.ts`, `calculate.ts`                                        |
| Screening     | `apps/web/lib/council/screen.ts`                                                        |
| Usage         | `apps/web/lib/council/estimate.ts`, `pricing.ts`, `model-call.ts`                       |
| Persistence   | `apps/web/lib/council/store.ts`, migration 0489                                         |
| API           | `apps/web/app/api/council/**`                                                           |
| Client        | `packages/client/client-runtime/src/council.ts`, shared by every app                    |
| Interface     | `apps/web/features/council/**`                                                          |
| Phone         | `apps/mobile/src/features/council/**`                                                   |
| CLI           | `apps/cli/src/cloud/council/**`, `agi council`                                          |
| VS Code       | `apps/extension-vscode/src/features/council/**`                                         |
| Chrome        | `apps/extension/src/features/side-panel/council*.ts`, `src/lib/councilTurn.ts`          |

A council is one `cloud_agent_runs` row, stored with work mode `agiwork`, so Tasks on every surface
lists it, follows it, pauses it and stops it with the code that exists.
