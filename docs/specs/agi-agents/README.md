# AGI Agents

Status: Phase 1 built and merged to main (2026-11-30); Phases 2 to 4 not started
Checked: 2026-12-12 against origin/main `241fadb64b`
Owner: Web platform (agent runtime) with product and security review
Last updated: 2026-12-26

The R12 gap was added on 2026-12-26. The rest was last read on
2026-12-13.

Persistent personal and team agents. A person creates and names an agent, gives it a role and
standing responsibilities, and chooses its instructions, tools, permissions and model (Auto by
default). The agent keeps one thread with each person, remembers what it should, works in the
background on schedules and events, asks when it needs a decision, and brings back results. A
general personal assistant is the front door; specialists (research, coding, operations, sales)
take delegated work with one owner per task. Identity, memory, instructions and history belong to
the agent, not to a model or provider.

The founder asked for this on 2026-11-30 (D-2026-11-30-31 in
`docs/decisions/2026-11-30-recorded-founder-instructions.md`). The plan is `tasks.md` in this
directory; the competitor evidence is `docs/research/agent-products-2026-11-30.md`. The cloud
computer in `docs/specs/cloud-computer-agent/README.md` becomes one execution environment of an
agent; this spec owns the agent's identity, thread, presence, Pause, follow-ups, agent-bound
schedules and outputs.

**Scope in one line:** persistent AGI Agents, private or shared inside a workspace, with no public
GPT-style store, directory or marketplace.

Conventions: paths in backticks exist on main at dbd4b74bcf. Files to be created are written in
plain text with their directory, because they do not exist yet. Phase numbers are this spec's
phases unless "Dot phase" is written.

## Status on 2026-12-12

Checked against origin/main `241fadb64b`. The backticked file paths in this spec still exist.
Statements below that name main at `dbd4b74bcf` (the conventions line, section 2's "AGI today" column
and section 5.1) describe the baseline the design started from, not today's main.

- **Phase 1, built and merged (2026-11-30).** The merges are `6e98b1d366` and `d243eb428b`, with
  the work packages merged one by one: WP0 contracts and migration `apps/web/db/neon/0454_agi_agents.sql`;
  WP1 assistant and thread (`d9d26c0f26`, route `apps/web/app/api/custom-agents/assistant`);
  WP2 runs, presence and outputs (`b26f30552b`); WP3 agent-bound schedules (`47d3156812`);
  WP4 agent memory (`dddcb6cc02`); WP5 notifications and thread cards (`1757234886`); WP6 shared
  agent UI (`464ed2a60b`); WP7 exact-action approvals (`81e9e14f91`, migration 0456);
  WP9a cloud computer server (`190a94223f`); WP9b view and take over (`dd8f94cdf2`); WP9c safety
  plane (`227ea273d9`, migration 0455); WP8 web pages at `apps/web/app/chat/agents` (`3aa16776d6`).
  Running-app evidence in the repository is the commit `7ce585e747` (the web journey steps that need
  no provider, on a local build); a full seen-working record of Phase 1 acceptance is not in
  `audit/ledger/verification-records.jsonl`, so Phase 1 is "tested", not "seen working", until one
  is recorded.
  Not met: the connector half of R12. An agent's turn is offered no connector tools until connectors are
  released to everyone (`allowSelective: !processed.agentTurn` in
  `apps/web/app/api/llm/v1/chat/completions/route.ts`; read 2026-12-26).
- **WP10, mobile thread, status and notifications: not built.** `apps/mobile/src/features/agents/`
  holds the older agent list and editor (last changed 2026-11-16 and 2026-12-03); it has no agent
  thread, status pill or notification target.
- **Phases 2, 3 and 4: not started.** Main has no `wait_until` or `post_update` tool, no
  `paused_by_agent_at`, `run_credit_limit` or `share_scope` column, no inbox route and no agent
  catalog beyond the contract file `packages/contracts/cloud-contracts/src/agent-catalog.ts`. The CLI,
  VS Code and Chrome extension still show no account agent (`audit/ledger/feature-surface-map.json`).
- **Open flaws that touch this work:** `WEB-AGENT-APPROVAL-LEVEL-WIRING-01`,
  `WEB-AGENT-RULES-IN-BACKGROUND-RUNS-01`, `MOBILE-AGENT-PUSH-PREFERENCE-LIFETIME-01` in
  `audit/registers/known-flaws.md`. Capability rows: `CAP-026`, `CAP-106`, `CAP-107` in
  `audit/registers/capability-gaps.csv`.
- **Migration numbers.** 0454 to 0456 are taken by this work and later numbers by other features
  (0473 is the latest on main); a Phase 2 migration takes the next free number at merge time.

## 1. Requirements

Every sentence of the founder's request, as a numbered requirement with its acceptance check and
the phase that meets it. "Seen working" means checked in the running app with a seeded local
account (`docs/standards/working-method.md`).

| ID  | Requirement                                                                                                                               | Acceptance check                                                                                                                                                     | Phase |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| R1  | Capability, continuity, autonomy and ease comparable to dots, Grok Bot, Muse, Duet, agentes.chat and comparable products                  | Every tier 1 and tier 2 row of the matrix (section 2) is ✓ for AGI on web, desktop and mobile                                                                        | 1-4   |
| R2  | Agents are persistent personal assistants and team assistants                                                                             | A personal agent and a workspace-shared agent both survive sign-out, a new device and a model change, with thread and memory intact                                  | 1, 3  |
| R3  | An agent understands the user's context                                                                                                   | A fact saved in account memory and one in the agent's memory both shape the agent's next answer; a plain chat sees only the account fact                             | 1     |
| R4  | An agent takes ownership of tasks and follows through over time                                                                           | A task given on day 1 that needs a reply on day 2 produces a follow-up on day 2 without a new message                                                                | 2     |
| R5  | Users create and name an agent                                                                                                            | Create, rename and change the avatar from web and desktop                                                                                                            | 1     |
| R6  | Users give it a role and ongoing responsibilities                                                                                         | Role and responsibilities saved, shown on the agent's profile, and present in its system prompt                                                                      | 2     |
| R7  | Users configure instructions, connected tools, permissions and model preference                                                           | Each field saved and enforced: a removed connector is not offered; a stricter permission asks; a named model runs                                                    | 1     |
| R8  | The agent remembers preferences, decisions, previous work and unfinished tasks across conversations                                       | A decision made in the thread and an unfinished task both appear in the next run's context after a new session                                                       | 1, 2  |
| R9  | Users control what the agent remembers                                                                                                    | View, edit, delete, pin and switch off agent memory; a deleted item is never used again                                                                              | 1, 2  |
| R10 | Users control what is shared with other agents and team members                                                                           | Agent memory is invisible to other agents until promoted; a team member never sees another member's private agent memory                                             | 1, 3  |
| R11 | Agents plan and complete multi-step tasks                                                                                                 | A three-step task (search, write a file, summarise) completes in one run with a visible plan                                                                         | 1     |
| R12 | Agents use connected apps and websites                                                                                                    | A released connector tool and a web fetch both run inside an agent run                                                                                               | 1     |
| R13 | Agents work with files                                                                                                                    | An uploaded file is read and a generated file appears in the agent's Outputs                                                                                         | 1     |
| R14 | Agents reach the browser or computing environment the job needs                                                                           | The agent's cloud computer opens a page (Phase 1); a paired desktop runs a device step for the agent (Phase 2)                                                       | 1, 2  |
| R15 | Background work                                                                                                                           | A run continues and finishes with every client closed                                                                                                                | 1     |
| R16 | Recurring schedules                                                                                                                       | An agent-bound schedule runs as the agent, with its instructions and memory, and posts to its thread                                                                 | 1     |
| R17 | Monitoring                                                                                                                                | A monitor checks a source on a cadence and notifies only when its condition holds                                                                                    | 1     |
| R18 | Actions triggered by relevant events                                                                                                      | A GitHub event trigger bound to an agent starts a run of that agent                                                                                                  | 2     |
| R19 | Agents follow up on unfinished work                                                                                                       | An open task with no activity gets a follow-up at the time the agent set, visible in Upcoming                                                                        | 2     |
| R20 | Agents bring back completed results, meaningful updates and decisions that need the user                                                  | Each kind appears in the Inbox with the right group and notification                                                                                                 | 1, 2  |
| R21 | Easy to see what each agent is working on, has completed and is blocked on                                                                | The Agents page shows each agent's status, current task, last result and blocker in one view                                                                         | 1     |
| R22 | Users pause, resume, redirect or stop an agent                                                                                            | Each control works on an active run and its child runs; Pause also holds schedules until Resume                                                                      | 1, 2  |
| R23 | Agents proceed independently within granted permissions                                                                                   | An allowed action in an unattended run executes without a prompt                                                                                                     | 1     |
| R24 | Agents ask for input when they need a decision, missing information or more authorization                                                 | Each of the three produces a Needs input item that resumes the run when answered                                                                                     | 1     |
| R25 | A general personal assistant                                                                                                              | Every account can create exactly one assistant per workspace; it is the default agent                                                                                | 1     |
| R26 | Specialist agents for research, coding, operations and sales                                                                              | Four templates create working specialists                                                                                                                            | 3     |
| R27 | Specialists delegate and coordinate with clear ownership of tasks                                                                         | A delegated task has one owning agent, shows in both threads and returns its result to the delegator                                                                 | 3     |
| R28 | Appropriate boundaries around shared information between agents                                                                           | A child run receives only its brief and its own agent's memory; a test proves the parent's agent memory is absent                                                    | 3     |
| R29 | Fits the model-, provider- and inference-provider-agnostic architecture                                                                   | Agent model choice resolves only through the registry and routing; no model or provider literal in agent code (`check:model-id-literals`)                            | 1     |
| R30 | Identity, memory, instructions and task history stay consistent across model or provider changes                                          | Switching an agent from Auto to a named model and back keeps its thread, memory, runs and instructions; a test switches mid-thread                                   | 1     |
| R31 | The experience stays connected across the supported apps                                                                                  | The same agent, status and inbox appear on each app in the phase table (section 8); differences are recorded in the feature-surface map                              | 1-3   |
| R32 | Execution is designed around local, BYOK and managed cloud                                                                                | Section 7 holds per data path; `check:trust-boundaries` passes; a Local or BYOK session never reads or writes an account agent's cloud data without an explicit fork | 1, 3  |
| R33 | The shared capabilities are the baseline, the strongest ideas are adopted, and everything is adapted to AGI's existing product and design | Sections 2 and 3; every new screen passes the `agiworkforce-design` pipeline                                                                                         | 1-4   |

## 2. Baseline and build order

The founder's rule (2026-11-30, D-2026-11-30-31): compare what everyone offers and build what is
common to everyone first. The matrix is the same as in `docs/research/agent-products-2026-11-30.md`,
which holds the sources: ✓ documented, ◐ partial or limited, ✗ not offered, ? unknown (no source in
the research). The five named products are the first five columns; Perplexity Teammates, Gemini
Tasks and Manus Cue are comparables and do not set the tiers. "AGI today" is main at dbd4b74bcf.

| Capability                             | ChatGPT dots                 | Claude Duet               | Grok Bot                  | Meta Muse               | agentes.chat          | Perplexity Teammates    | Gemini Tasks                | Manus Cue       | AGI today               |
| -------------------------------------- | ---------------------------- | ------------------------- | ------------------------- | ----------------------- | --------------------- | ----------------------- | --------------------------- | --------------- | ----------------------- |
| General personal assistant             | ✓                            | ✓                         | ◐ primary Bot             | ✓                       | ◐ Assistant template  | ?                       | ◐ task, not agent           | ?               | ✗                       |
| Named agent with instructions          | ✓                            | ?                         | ✓                         | ✓                       | ✓                     | ✓                       | ✗                           | ?               | ✓                       |
| Role and standing responsibilities     | ◐ instructions only          | ?                         | ◐ title, description      | ◐ personality, no role  | ✓                     | ✓                       | ✗                           | ?               | ✗                       |
| Several agents per person              | ◐ workspace agents only      | ✗                         | ✓                         | ?                       | ✓                     | ✓                       | ✗                           | ✓               | ✓                       |
| One thread per agent                   | ✓                            | ✓                         | ✓                         | ✓                       | ◐ channels and DMs    | ◐ chat per teammate     | ◐ thread per task           | ◐ group chat    | ◐ no home thread        |
| Model choice per agent                 | ◐ workspace agents only      | ✗                         | ✗                         | ✗                       | ✓                     | ◐ vendor menu           | ◐ Google models only        | ◐ own key, Flex | ✓                       |
| Agent memory                           | ✓                            | ◐ account memory only     | ✓                         | ✓                       | ✓                     | ◐ no controls described | ◐ memory toggle             | ?               | ◐ account memory only   |
| Memory view, edit, delete              | ✗                            | ◐ account memory controls | ◐ chat commands only      | ✓                       | ✓                     | ?                       | ◐ toggle only               | ?               | ◐ account memory only   |
| Memory import                          | ?                            | ◐ account, experimental   | ✓                         | ✓                       | ✓                     | ?                       | ?                           | ?               | ◐ account memory only   |
| Background runs                        | ✓                            | ✓                         | ✓                         | ✓                       | ✓                     | ✓                       | ✓                           | ✓               | ◐ not agent-bound       |
| Recurring schedules                    | ✓                            | ◐ brief; routines unclear | ✓                         | ✓                       | ✓                     | ✓                       | ✓                           | ✓               | ✓                       |
| Event triggers                         | ✓                            | ?                         | ✓                         | ◐ connector pushes only | ✓                     | ✓                       | ✓                           | ✓               | ◐ Gmail, Calendar off   |
| Monitoring, notify on condition        | ✓                            | ◐ polls every few hours   | ◐ event routines          | ◐ watches price drops   | ◐ event routines      | ✓                       | ◐ event example             | ?               | ◐ no monitor template   |
| Follow-ups the agent sets itself       | ✓                            | ◐ press reports only      | ✓                         | ◐ goal check-ins        | ?                     | ✓                       | ?                           | ?               | ◐ not agent-bound       |
| Proactive work without a message       | ✓                            | ✓                         | ✓                         | ✓                       | ?                     | ✓                       | ?                           | ?               | ◐ declined until now    |
| Status view: working, needs you, done  | ◐ Activity, desktop app      | ✓                         | ◐ transcript, live screen | ✓                       | ◐ chat, agent page    | ?                       | ✓                           | ?               | ◐ runs, not agents      |
| Inbox of results and decisions         | ◐ Activity requests          | ◐ task list               | ?                         | ◐ Activity and Upcoming | ◐ waiting-item alerts | ?                       | ◐ Tasks list                | ?               | ◐ approvals inbox only  |
| Pause and resume                       | ◐ main task only             | ?                         | ◐ routines only           | ◐ take control pauses   | ?                     | ?                       | ✓                           | ?               | ◐ per run               |
| Redirect mid-task                      | ✓                            | ✓                         | ✓                         | ✓                       | ✓                     | ✓                       | ✓                           | ?               | ✓                       |
| Stop                                   | ✓                            | ?                         | ◐ by message              | ✓                       | ✓                     | ✓                       | ✓                           | ?               | ◐ per run               |
| Take over the agent's computer         | ✓                            | ?                         | ✓                         | ✓                       | ✓                     | ✓                       | ✓                           | ?               | ◐ desktop computer use  |
| Notifications                          | ✓                            | ✓                         | ✓                         | ◐ Mac notifications     | ✓                     | ◐ credit stop notice    | ?                           | ?               | ✓                       |
| Approval shows the exact action        | ◐ auto-review, approval      | ✓                         | ✓                         | ✓                       | ✓                     | ◐ owner only            | ✓                           | ?               | ✓                       |
| Actions that are never pre-approved    | ✓                            | ✓                         | ◐ some always ask         | ?                       | ✓                     | ?                       | ◐ sensitive actions confirm | ?               | ◐ critical tier only    |
| Credentials kept from the model        | ✓                            | ✓                         | ✓                         | ✓                       | ✓                     | ✓                       | ?                           | ?               | ◐ OAuth connectors only |
| Cloud computer and browser             | ✓                            | ✓                         | ◐ shared across Bots      | ✓                       | ◐ beta                | ✓                       | ◐ remote browser, mobile    | ✓               | ◐ unmerged branch       |
| Local computer or browser access       | ✓                            | ?                         | ✓                         | ✓                       | ✓                     | ?                       | ✓                           | ?               | ✓                       |
| Connected apps                         | ✓                            | ✓                         | ✓                         | ✓                       | ✓                     | ✓                       | ✓                           | ✓               | ◐ released set small    |
| Files in and out                       | ✓                            | ✓                         | ✓                         | ✓                       | ✓                     | ✓                       | ✓                           | ✓               | ✓                       |
| Same agent across apps                 | ✓                            | ◐ iOS, Android, web       | ✓                         | ✓                       | ✓                     | ✓                       | ◐ web, mobile, macOS        | ✓               | ◐ web, desktop, mobile  |
| Voice                                  | ✓                            | ✓                         | ✓                         | ✓                       | ?                     | ?                       | ?                           | ✓               | ✓                       |
| Delegation between agents              | ◐ to background tasks        | ?                         | ✓                         | ?                       | ✓                     | ✓                       | ✗                           | ✓               | ◐ CLI only              |
| Specialist agents                      | ◐ Enterprise pilot           | ?                         | ✓                         | ?                       | ✓                     | ✓                       | ✗                           | ?               | ◐ catalog starters      |
| Team agents and sharing                | ◐ workspace agents, separate | ✗                         | ✓                         | ?                       | ✓                     | ◐ read-only sharing     | ✗                           | ◐ team plan     | ◐ share, no team memory |
| Templates or recipes                   | ◐ shared task links          | ?                         | ✓                         | ?                       | ✓                     | ?                       | ◐ skills                    | ?               | ◐ catalog starters      |
| Chat-app presence (Slack, WhatsApp, X) | ✓                            | ?                         | ✓                         | ✓                       | ✗                     | ✓                       | ◐ texting, US               | ✓               | ◐ Slack turns           |
| Budget per agent or run                | ✗                            | ?                         | ?                         | ?                       | ✓                     | ◐ credit allocation     | ?                           | ◐ wallet budget | ◐ monthly cap only      |
| Payments                               | ◐ Wallet, US Pro             | ✓                         | ◐ saved cards             | ✓                       | ?                     | ?                       | ✓                           | ✓               | ✗                       |
| Own email address                      | ✗                            | ?                         | ✓                         | ✓                       | ?                     | ?                       | ◐ email-to-Gemini           | ✓               | ✗                       |
| Phone number or texting                | ◐ Pro texting beta           | ?                         | ?                         | ◐ calls in plan         | ?                     | ?                       | ◐ texting, calls            | ✓               | ✗                       |
| Teach by demonstration                 | ?                            | ?                         | ✓                         | ?                       | ?                     | ?                       | ?                           | ?               | ✗                       |
| CAPTCHA handling                       | ?                            | ?                         | ◐ user takes over         | ?                       | ?                     | ?                       | ?                           | ?               | ✗                       |

**Tier 1, common to all five** (✓ or ◐ in every named product), built in Phase 1:
General personal assistant; One thread per agent; Agent memory; Background runs; Recurring schedules; Monitoring, notify on condition; Status view: working, needs you, done; Redirect mid-task; Notifications; Approval shows the exact action; Credentials kept from the model; Cloud computer and browser; Connected apps; Files in and out; Same agent across apps.

**Tier 2, common to four of five**, built in Phase 2: Named agent with instructions; Role and standing responsibilities; Memory view, edit, delete; Memory import; Event triggers; Follow-ups the agent sets itself; Proactive work without a message; Inbox of results and decisions; Stop; Take over the agent's computer; Actions that are never pre-approved; Local computer or browser access; Voice; Payments.

**Phase 3** is what three of five offer (delegation, specialists, team agents, templates, chat-app
presence, several agents per person) plus Chrome, VS Code and CLI parity and per-run budgets.
**Phase 4** is the rest (own email address, phone or texting, teach by demonstration). Unknowns do not
count as offered.

Two items move earlier than their tier, each because a tier 1 item cannot ship safely without it:
take over (tier 2) ships in Phase 1 because the cloud computer's sign-in keeps credentials from the
model by handing the screen to the person; and listing, deleting and switching off agent memory
(tier 2) ship in Phase 1 because storing memory a person cannot see or delete would fall below
AGI's existing memory controls. Pause and Resume of a whole agent (three of five) ship in Phase 2
with Stop, because the founder named them and they share Stop's code path.

Unknowns that could change a tier:

- Named agent with instructions: Claude Duet unknown; one ✓ or ◐ moves it to the all-five tier.
- Role and standing responsibilities: Claude Duet unknown; one ✓ or ◐ moves it to the all-five tier.
- Several agents per person: Meta Muse unknown; one offering it moves it to the four-of-five tier.
- Memory import: ChatGPT dots unknown; one ✓ or ◐ moves it to the all-five tier.
- Event triggers: Claude Duet unknown; one ✓ or ◐ moves it to the all-five tier.
- Follow-ups the agent sets itself: agentes.chat unknown; one ✓ or ◐ moves it to the all-five tier.
- Proactive work without a message: agentes.chat unknown; one ✓ or ◐ moves it to the all-five tier.
- Inbox of results and decisions: Grok Bot unknown; one ✓ or ◐ moves it to the all-five tier.
- Pause and resume: Claude Duet, agentes.chat unknown; one of them offering it moves it to the four-of-five tier and both to all five.
- Stop: Claude Duet unknown; one ✓ or ◐ moves it to the all-five tier.
- Take over the agent's computer: Claude Duet unknown; one ✓ or ◐ moves it to the all-five tier.
- Actions that are never pre-approved: Meta Muse unknown; one ✓ or ◐ moves it to the all-five tier.
- Local computer or browser access: Claude Duet unknown; one ✓ or ◐ moves it to the all-five tier.
- Voice: agentes.chat unknown; one ✓ or ◐ moves it to the all-five tier.
- Delegation between agents: Claude Duet, Meta Muse unknown; one of them offering it moves it to the four-of-five tier and both to all five.
- Specialist agents: Claude Duet, Meta Muse unknown; one of them offering it moves it to the four-of-five tier and both to all five.
- Team agents and sharing: Meta Muse unknown; one offering it moves it to the four-of-five tier.
- Templates or recipes: Claude Duet, Meta Muse unknown; one of them offering it moves it to the four-of-five tier and both to all five.
- Chat-app presence (Slack, WhatsApp, X): Claude Duet unknown; one offering it moves it to the four-of-five tier.
- Payments: agentes.chat unknown; one ✓ or ◐ moves it to the all-five tier.

## 3. Adopted ideas

The strongest idea from each product, adopted or rejected with the reason.

| Product                  | Idea                                                                                                  | Decision                                                                                                                    |
| ------------------------ | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| ChatGPT dots             | One agent, one thread; the agent writes and edits its own scheduled tasks in the user's schedule list | Adopt (section 4.3, 4.6)                                                                                                    |
| ChatGPT dots             | Pause stops the main task only                                                                        | Reject: users expect Pause to hold everything. AGI's Pause holds runs, child runs and schedules; Stop ends one task         |
| ChatGPT dots             | No per-item memory view                                                                               | Reject: AGI already offers full memory control and extends it to agents                                                     |
| ChatGPT workspace agents | End-user versus agent-owned connections; write actions default to ask                                 | Adopt for team agents (Phase 3)                                                                                             |
| ChatGPT scheduled tasks  | A schedule states what, when, notify on what, deliver where                                           | Adopt; it matches the existing schedule model                                                                               |
| Claude Duet              | Approval shows exact action, destination, full content and every recipient; a never-pre-approved list | Adopt (section 4.11)                                                                                                        |
| Claude Duet              | Checks connected accounts every few hours, not continuously, to protect usage                         | Adopt for monitors (Phase 2)                                                                                                |
| Claude Code              | Status groups Working, Needs input, Ready for review; a blocked item shows how long it has waited     | Adopt (section 4.5)                                                                                                         |
| Claude Code              | Text from a trigger or another agent can never act as approval                                        | Adopt (section 4.11)                                                                                                        |
| Claude Tag               | Personal connectors used only for the asking member; memory owned by the shared scope                 | Adopt for team agents (Phase 3)                                                                                             |
| Managed Agents           | Per-run cost cap; a deployment pauses itself with a stored reason on an unrecoverable error           | Adopt (section 4.12)                                                                                                        |
| Grok Bot                 | A primary Bot as the front door that delegates                                                        | Adopt as the personal assistant                                                                                             |
| Grok Bot                 | Templates as "a recipe, not a clone" (no personal memory or secrets)                                  | Adopt for export and workspace sharing                                                                                      |
| Grok Bot                 | One computer shared by every agent of a user                                                          | Reject: agents must be a boundary; each agent's environment is its own                                                      |
| Grok Bot                 | Agents message each other with no off switch                                                          | Reject: delegation is explicit, budgeted and listed per agent                                                               |
| Meta Muse                | Approval scope steps: once, this task, this site, always, deny                                        | Adopt as once, this task, this agent, deny (section 4.11)                                                                   |
| Meta Muse                | A live status line plus Activity and Upcoming                                                         | Adopt (section 4.5)                                                                                                         |
| Meta Muse                | Identity as editable files                                                                            | Reject as the store (Postgres rows are the owner and sync everywhere); adopt as Markdown export through the existing bridge |
| agentes.chat             | Per-agent memory list with history and an explicit promote-to-team step                               | Adopt (section 4.9)                                                                                                         |
| agentes.chat             | Per-agent model with any provider; budget checked before each call                                    | Adopt; AGI's registry and Auto already provide the routing                                                                  |
| agentes.chat             | Refused approvals become lessons                                                                      | Adopt as an optional reason saved to agent memory (Phase 2)                                                                 |
| Perplexity Teammates     | A teammate is a job description: source, output, schedule, audience                                   | Adopt as the shape of a responsibility                                                                                      |
| Perplexity Teammates     | Out of credits: stop starting new work and tell the owner                                             | Adopt (section 4.12)                                                                                                        |
| Gemini Tasks             | Work panel with completed, current and planned steps; Stop separate from stopping the browser         | Adopt in the run detail                                                                                                     |
| Manus Cue                | Each agent has its own email, phone and wallet                                                        | Reject for now: new paid services need the founder (D-2026-11-30-30); payments stay a hand-off                              |
| Manus Cue                | Group chat of agents with the user as final decision maker                                            | Reject: delegation threads plus the inbox give the same control with clearer ownership                                      |

## 4. Product design

The product UI target is ChatGPT's and Claude's apps (`.agents/skills/agiworkforce-design`):
sidebar rows, one centred column, progress inside the turn, Stop in the send slot, no new design
system. Colours and type come from the token owners only. Customer-facing trust labels say Cloud.

### 4.1 Names

The UI label is **Agents**; "AGI Agents" names the program. Each agent has a name the person
chooses. The personal assistant is created with a default name the person can change (open
question Q1). Product names come from `packages/contracts/types/src/product-names.ts`; adding
`agents` there is a Phase 1 task.

### 4.2 Where Agents live

| App     | Entry                                                                                                                                                                                                                                                                                                       |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web     | The existing sidebar item **Agents** (`apps/web/shared/components/layout/app-nav-items.ts`) gains a count badge when something needs the person. Below New chat, the assistant is pinned as the first sidebar row with its status dot; up to three recent agents follow. `/chat/agents` is the Agents home. |
| Desktop | The hosted web app, so the same as web. No `apps/desktop/src` work.                                                                                                                                                                                                                                         |
| Mobile  | The existing agents route (`apps/mobile/app/(app)/agents`) becomes a tab-level entry with the badge; the assistant thread opens from the home screen (Phase 1).                                                                                                                                             |
| Chrome  | A side-panel section listing agents and the inbox; talk to an agent in the side panel (Phase 3).                                                                                                                                                                                                            |
| VS Code | An Agents tree beside cloud tasks; the coding specialist takes delegated work (Phase 3).                                                                                                                                                                                                                    |
| CLI     | `agi agents` lists, shows status, sends a message and answers inbox items for account agents (Phase 3).                                                                                                                                                                                                     |

### 4.3 Agents home and the agent's thread

- **Agents home** (`/chat/agents`): the Inbox (section 4.7) at the top, then the roster: one row per
  agent with avatar, name, role, status pill, a one-line "now" (current task or last result) and
  age. Rows open the agent. A New agent button sits in the header. Templates from the catalog appear
  under the roster for an account with few agents.
- **One thread per agent per person.** Opening an agent opens its thread, an ordinary conversation
  in the chat route `/chat/[sessionId]` with an agent header: avatar, name, status pill and the
  controls (section 4.6). Results of schedules, follow-ups, delegated tasks and questions land in
  this thread as cards that link to the run detail. A long thread uses the existing context
  management (D-2026-11-30-20); continuity comes from memory and the run record, never from sending
  the whole transcript.
- **Side chats.** "New chat with this agent" stays (`createAgentConversation`), for a topic the
  person wants apart; side chats are listed under the agent. Agent-originated messages always go
  to the home thread.
- **Agent panel.** A right panel (a sheet on narrow screens) with tabs Activity (runs with status),
  Upcoming (schedules, triggers, follow-ups), Memory, Outputs (generated files, newest first) and
  Settings (the editor, which moves from `/chat/agents/[id]` to `/chat/agents/[id]/edit`).

### 4.4 Creating an agent

New agent opens a one-column form, built on the existing editor (`apps/web/features/agents/`):

| Field            | Default                                                  | Notes                                                                                                                                            |
| ---------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Template         | Personal assistant if the person has none, else Blank    | Research, Coding, Operations, Sales, Blank (Phase 3 adds the four specialists to the catalog)                                                    |
| Name and avatar  | From the template                                        | Existing icon and colour pickers                                                                                                                 |
| Role             | From the template                                        | One line, "Tracks competitor launches and briefs me"                                                                                             |
| Responsibilities | From the template                                        | Up to 20 standing duties, each one line; a duty with a cadence or event offers "Add a routine", which creates an agent-bound schedule or trigger |
| Instructions     | From the template                                        | Existing field and limit                                                                                                                         |
| Tools            | Everything the person has                                | Web search, code, images, connectors and skills, as today                                                                                        |
| Permissions      | Same as my account (unattended work asks before changes) | Ask every time, Ask before changes, Act within limits; capped by the workspace (section 4.11)                                                    |
| Model            | Auto                                                     | Auto, or a named model with effort; a named provider when CAP-102 lands                                                                          |
| Memory           | On, uses my memory                                       | Memory on or off; "Use my memory" on or off                                                                                                      |
| Budget           | None beyond the plan                                     | Monthly cap (exists) and a per-task cap                                                                                                          |

"Describe it instead" lets the person write the job in a sentence; the assistant drafts the form
from it for the person to review and save. Nothing is saved without Save.

### 4.5 Status vocabulary

One mapping from the 14 run states (`AgentTaskStateSchema` in
`packages/contracts/cloud-contracts/src/agent-events.ts`) to the words people see. The mapping is a
shared function in the cloud contracts so every app shows the same word.

| Label            | Run states                                                          | Meaning                                                        |
| ---------------- | ------------------------------------------------------------------- | -------------------------------------------------------------- |
| Working          | queued, planning, running, resuming                                 | Doing something now                                            |
| Needs input      | awaiting_input, awaiting_approval; a schedule run awaiting approval | Waiting on the person; the line says why and since when        |
| Ready for review | ready_for_review                                                    | A deliverable waits; Mark done completes it                    |
| Paused           | paused, or the agent is paused                                      | Held until Resume                                              |
| Idle             | no active run                                                       | Nothing running; "Next: Mon 09:00" when something is scheduled |
| Done             | completed, partial ("Partly done")                                  | Run outcome, shown on the run, not as presence                 |
| Failed           | failed, timed_out                                                   | Run outcome with the reason                                    |
| Stopped          | cancelled                                                           | Run outcome                                                    |

The agent's presence is derived, never stored: Paused if the agent is paused, else the first of
Needs input, Working, Ready for review that any of its runs or schedule runs holds, else Idle.
Rejected: a stored agent status column, which would drift from the runs it summarises.

Where it shows: the sidebar row dot, the agent header, the roster, the Inbox, the task board (which
gains an agent filter), mobile rows, and push text.

### 4.6 Controls

Redirect and Take over ship in Phase 1; agent-wide Pause, Resume and Stop everything in Phase 2.
Per-run Stop, Pause and Resume already exist.

| Control   | Where                                     | What it does                                                                                                                                                                                                                                    |
| --------- | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pause     | Agent header menu, roster row menu        | Sets the agent Paused, requests a pause of every active run and child run at the next step boundary, and holds its schedules and triggers (they do not fire; missed runs follow each schedule's missed-run rule on Resume). No new work starts. |
| Resume    | The Paused pill in the composer, header   | Lifts the hold and resumes runs it paused                                                                                                                                                                                                       |
| Redirect  | The thread composer                       | While a run is active, a message becomes a steer of that run (existing steer queue); otherwise a new turn                                                                                                                                       |
| Stop      | The run card, the send slot while running | Cancels that run and its child runs. "Stop everything" in the header cancels all active runs without touching schedules. The dialog says completed actions are not undone                                                                       |
| Take over | The computer view (Phase 1)               | Hands mouse and keyboard to the person; Return control resumes the waiting run. Closing the view also returns control and resumes                                                                                                               |
| Delete    | Settings                                  | `useConfirmAction` names the loss: its memories and routines are deleted, the thread moves to Recently deleted, finished files and chats are kept, actions in other apps are not undone                                                         |

**Thread cards.** Results of runs and schedules, updates, questions and delegated tasks appear in
the thread as one card type (`AgentThreadCardSchema`: kind, run or schedule run, title, summary,
status, link). One server writer posts them, idempotent per run and kind, so a retry never posts
twice.

### 4.7 Inbox (Phase 2)

In Phase 1, results, updates and questions reach the person through the thread cards and
notifications; the Inbox gathers them in Phase 2.

The Inbox is the top of the Agents home and a badge on the sidebar item. Three groups, newest first:

- **Needs you**: approvals, questions, sign-ins, a budget reached, an expired approval. Each item
  shows the agent, the exact ask, how long it has waited, and the answer controls inline (Approve
  or Deny with the full action, Answer, Raise the cap or Stop).
- **Ready for review**: deliverables, with Open and Mark done.
- **Updates**: results and meaningful changes the agent chose to report, with Open and Dismiss.

An item leaves the Inbox when it is answered, marked done, dismissed or withdrawn by the run.
Answering in the thread or the Inbox is the same action.

### 4.8 Notifications

The existing channels (push, email, in-app) through `notifyAgentRunEvent`. Per agent and person, a
setting: All, Only when it needs me (the default), Off. Needs you always appears in the Inbox.
Defaults: Needs you sends push; Ready for review and failures send push; Updates are in-app only.
No push while the person is viewing that agent's thread: the browser's service worker shows no notification when a focused, visible window is on `/chat/<conversationId>` of the push, and the phone suppresses in the foreground from the same payload (`agentId`, `conversationId`; WP10). It is decided on the client, so `last_seen_at` stays unwritten and costs no database write. An unanswered Needs you item sends one
reminder before its approval expires. Per-schedule rules (on success, failure, approval, condition)
stay as they are.

### 4.9 Memory controls

Phase 1 ships agent memory with list, delete, delete all and the off switch; Phase 2 adds edit, pin,
"Use in all my agents" and import.

- **Two layers.** Account memory (today's, with project scoping) and agent memory (new, keyed by
  agent and person). An agent reads its own memory and, when "Use my memory" is on, account memory.
  A plain chat never reads agent memory.
- **View and change.** The agent panel's Memory tab lists the agent's memories with source and date;
  edit, pin, delete, delete all, export. "Remember this" and "forget that" in the agent's thread act
  on agent memory; "remember this for all my chats" saves to account memory.
- **Off.** "Memory for this agent" off stops reading and writing agent memory and keeps what exists
  until deleted. The account switch and the workspace's memory gate still win.
- **Sharing with other agents.** Agent memory is private to that agent. "Use in all my agents" moves
  an item to account memory, after a confirmation that says every agent and chat will see it.
- **Sharing with teammates** (Phase 3). On a shared agent, what a member teaches stays private to
  that member and the agent. "Share with everyone who uses this agent" promotes an item to the
  agent's team memory, which needs edit rights on the agent; the item shows who shared it and when.
- **Delegation.** A child run receives its brief and its own agent's memory, never the delegator's
  agent memory.
- **Never stored.** Credentials, card and bank numbers and government IDs, as today's memory rules.

### 4.10 Team agents and sharing (Phase 3)

Existing sharing stays: private, chosen people, or the whole workspace; publish versions; transfer.
Added:

- Each member gets a private thread with a shared agent; the owner never reads members' threads.
- A shared agent acts as the asking member: it uses that member's connectors and permissions, and
  that member approves. Agent-owned workspace connections, approved by the agent's person in charge
  (the owner unless named), follow CAP-103.
- Admins see an inventory of workspace agents with status, can pause any of them (an admin pause
  cannot be lifted by a member) and see their audit events.
- Spend counts against the asking member's usage and the agent's monthly cap.
- Sharing outside a workspace is an exported file without memory, files or secrets. There is no
  public link, listing or directory.

### 4.11 Approvals

- **Levels.** An agent's permission level is one of the account's three
  (`TOOL_APPROVAL_POLICIES` in `packages/contracts/types/src/tool-approval-policy.ts`): Ask every
  time, Ask before changes, Act within limits. It only tightens: a turn runs at the strictest of
  the agent's level, the level of the person whose turn it is, and the workspace ceiling
  (`organizationPermitsAutonomousToolApprovals` and the policy layers). A shared agent therefore
  never makes a member's turn more permissive than that member's own account. Unset means "Same as
  my account" for attended turns; for unattended work (schedules, follow-ups, delegated and
  proactive runs) unset resolves to Ask before changes (Q4), and only an explicit agent level of
  Act within limits, still capped by the person's account, lets unattended work act on changes.
- **The card** shows the agent, the action in words, every recipient or destination in full, the
  full content of a send, an amount if any, the reason it asks, and when it expires.
- **Scope steps.** Allow once; Allow for this task (until the run ends); Allow for this agent (a
  saved per-agent rule for that tool, capped by the workspace); Deny with an optional reason. Saved
  account-wide rules stay in connector settings.
- **Never pre-approved.** These always ask, show no scope beyond Allow once, and are refused in an
  unattended run that cannot pause: paying, purchasing or moving money; permanent deletion;
  creating an account; changing a password, security or account setting; accepting terms;
  installing software; publishing publicly. Passwords, one-time codes, payment details and
  CAPTCHAs are a hand-off: the person does them (in the computer view from Phase 1).
- **Consent comes only from the person.** An approval is accepted only through the approve routes
  from the signed-in person who owns the run (or the asking member of a shared agent), bound to
  the checkpoint and the exact action. Text in a schedule prompt, a trigger payload, an email, a web
  page, a tool result or another agent's message is data and never counts as approval or consent.
  A saved schedule prompt is the assignment, not a pre-approval. "Do X when I say so" counts only
  from a message the person wrote in the same thread during the same run, and never for the
  never-pre-approved class.

**Scheduled runs in flight.** A schedule run is not a cloud run, so the controls reach it through
the schedule executor: Pause and Stop everything end an in-flight scheduled run at its next step
boundary as cancelled (no failure notice); after a Pause, the schedule's missed-run rule decides
whether it runs again on Resume. A scheduled run's result posts to the thread as an update, not as
Ready for review.

### 4.12 Budgets and cost caps

- Per agent: the monthly credit cap (exists) and the daily turn limit (exists).
- Per run: a per-task cap, written into the run's envelope (`cloud_agent_run_budgets`) when the run
  starts; without one the envelope default applies. For a scheduled run the lower of the
  schedule's credit cap and the agent's per-task cap applies. A child run spends from its parent's remaining
  envelope (migration 0258).
- At a cap the run pauses with the reason; the Inbox offers Raise the cap (owner only) or Stop. An
  agent out of plan usage stops starting new work and tells the person.
- Spend shown on the agent page follows the plan rules: no meters on Free usage screens.
- Every operation stays authorised, reserved and settled (D-2026-11-30-25).

## 5. Architecture

Extend the existing owners; no parallel copies. Numbers are migrations in `apps/web/db/neon`.

### 5.1 Facts this design rests on (checked against main dbd4b74bcf)

- Production is applied through migration 0425 (`scripts/config/production-migrations-applied.json`,
  recorded 2026-11-21), so the stale "draft only" headers on 0200, 0201, 0210 and 0237 describe
  tables that exist. Migrations 0426 to 0453 are in the tree but not recorded as applied; 0427 and
  0428 (per-run chats, pausing a schedule when its chat is removed) are a deploy dependency of
  Phase 1.
- The next free number on main is 0454. The Dot branch adds no migration; `fin/ceo-dashboard` also
  proposes 0454, so whichever lands second renumbers. Numbers are allocated at
  merge time; a builder renumbers if main has moved.
- `cloud_agent_runs` (0061) has no agent column; `createCloudAgentRun` is called from
  `apps/web/app/api/llm/v1/chat/completions/lib/conversation-turn-admission.ts`, the Slack task path
  and the Code durable run. Scheduled runs do not create a cloud run; they live in the schedule run
  tables.
- `user_memories` has no agent column; retrieval scope is `MemoryScope` (project and global) in
  `apps/web/lib/services/managed-memory-context-service.ts`.
- `cloud_agent_run_budgets` (0258) has `parent_run_id`, `depth` and `delegation_key`, but only
  `ensureCloudAgentRunBudget` writes rows, always with the default envelope and no parent.
- Agent spend (`app_user_agent_month_spend`, 0374) joins usage through the conversation's or the
  schedule's `agent_id`, so every agent run must carry a conversation or a schedule bound to the
  agent.
- Notifications (0016, 0199, 0309) have a category, a target and a dedupe key; categories include
  `agent_run`.
- The tool-call gate ranks are renumbered on the Dot branch; this spec refers to them by reason code.

### 5.2 The agent entity

`user_agents` stays the one owner. Two kinds of fields:

- **Versioned behaviour** goes into `AgentConfigSchema` (`packages/contracts/cloud-contracts/src/agents.ts`),
  because shared users run the published version: `role`, `responsibilities` (string list),
  `approvalPolicy` (a tool approval policy or null, tighten-only, section 4.11), `runCreditLimit`
  (credits or null), and `delegates` (agent ids or null). Phase 1 adds `approvalPolicy`; Phase 2 adds
  `role` and `responsibilities`; Phase 3 adds `runCreditLimit` and `delegates`.
- **Per-person choices** go on the person's thread row, never in the builder's config, because one
  person's choice must not decide another's privacy: `memory_enabled`, `uses_account_memory` and
  `notify_level`. A builder cannot make an agent read a member's account memory.
- **Identity** stays on the row, outside the config: `kind` (`assistant` or `specialist`) and
  `template_id`. At most one active assistant per person per workspace, and an assistant is always
  private.

Existing custom agents become specialists with no template. An agent with no responsibilities and
no routines behaves exactly as today's custom agent, so nothing a person built changes.

Migration 0454 (Phase 1) adds to `user_agents`: `kind`, `template_id`, `approval_policy` and
`environment` (`cloud` or `computer`), with checks, and a
partial unique index on (`user_id`, `organization_id`) where `kind = 'assistant'` and the agent is
not retired. Rejected: a new `agents` table beside `user_agents`, which would split one concept.

### 5.3 Binding

| Object        | Binding                                                                                                                                                                                                                                       | Change                                                           |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Thread        | New table `user_agent_threads` (`agent_id`, `user_id`, `conversation_id` unique, `notify_level`, `memory_enabled`, `uses_account_memory`, `last_seen_at`), primary key (`agent_id`, `user_id`); the conversation's `agent_id` is set as today | 0454                                                             |
| Runs          | `cloud_agent_runs.agent_id`, set at creation from the conversation or the delegation, never changed; indexed by agent and recency. `cloud_agent_runs.paused_by_agent_at` marks a run that an agent Pause paused, so Resume resumes only those | 0454 (`agent_id`); the Phase 2 pause task (`paused_by_agent_at`) |
| Schedules     | `scheduled_tasks.agent_id` (0370); results post a card to the agent thread                                                                                                                                                                    | none                                                             |
| Triggers      | Event triggers start a schedule, so they inherit the schedule's agent                                                                                                                                                                         | none                                                             |
| Memory        | `user_memories.agent_id`, null for account memory                                                                                                                                                                                             | 0454                                                             |
| Approvals     | Checkpoints belong to runs, so to the run's agent; per-agent saved rules are keyed by agent and tool                                                                                                                                          | Phase 2 migration for per-agent saved rules                      |
| Notifications | `notifications.agent_id`, and target kind `agent`                                                                                                                                                                                             | 0454                                                             |

The thread is keyed by agent and person because a shared agent has many people; memory follows the
same key. Rejected: a single `thread_conversation_id` on `user_agents`, which breaks for shared
agents.

A `BEFORE DELETE` trigger on `user_agents` (migration 0454, a `security definer` function with a
fixed search path) cleans up after the agent for every person, before the row goes. It asks every run of the agent that has not ended to stop (`deleteAgent` has already stopped them through the Stop paths, ending those parked on a person, and refuses to delete if one could not be stopped), so no run outlives its agent with no level to hold it to. It tombstones
every person's memory for the agent, with the same assignments as `DELETED_MEMORY_ASSIGNMENTS` (a
test fails if they differ); deletes the agent's schedules as `deleteSchedule` does (shares revoked,
then the row, its runs and triggers cascading); and moves every person's thread conversation to
Recently deleted as the conversation delete route does (`deleted_at` set, the cached summary
cleared, shares and publications of it removed). Side chats that merely carry the agent stay as
kept chats. It is a trigger because the owner's row-level security cannot see a member's rows, and
because other deletes (a workspace going, account erasure) reach `user_agents` without passing
through the service. The foreign keys are `on delete set null`, so without it memory would read as
account memory, the schedules would fire as plain schedules and the thread would be a chat that
past-chat recall reads. `deleteAgent` just deletes the row. Rejected: `on delete cascade` (drops
the tombstones other devices need), a plain `set null` without the cleanup, and a service-side
cleanup (misses members' rows and every other delete path).

### 5.4 Agent memory and sharing scopes

`MemoryScope` gains `agentId` and `usesAccountMemory`, read from the person's thread row. In an
agent turn, retrieval reads rows where `agent_id` is the agent and the person is the row's user,
plus account rows when that person lets the agent use account memory, still under the project, workspace, exclusion and expiry predicates. In any other
turn retrieval reads only `agent_id is null`. `save_memory` in an agent turn writes agent memory
unless the person asked for all chats. Provenance (0285) already records the agent.

Phase 3 adds a `share_scope` on agent memory (`member` or `agent`) for shared agents, with the
promote action and its role check. Rejected: a separate agent-memory table, which would duplicate
the sync, export, purge and control paths `user_memories` already has.

### 5.5 Per-agent permission policy

`loadAgentTurnConfig` (`apps/web/lib/agents/agent-turn-config.ts`) returns the agent's approval
policy. The turn's effective policy is the strictest of the agent's level, the person's account
level and the workspace ceiling (the existing resolution in
`packages/contracts/types/src/enterprise/workspace-controls.ts`); an unset agent level in an
unattended run resolves to Ask before changes.
`resolveToolCallGate` is unchanged in shape: it receives the effective policy. The never-pre-approved
class is tool metadata: the existing critical tier (payments, unrecoverable deletes) gains account
creation, credential entry, security and account settings, terms acceptance, software install and
public publishing, and saved allows never apply to it. Phase 2 adds per-agent saved rules beside
`connector_tool_permissions`, keyed by agent, tool and user, read after a saved deny and before
the account rules. Rejected: a second gate for agents.

### 5.6 Model and route independence

An agent's identity, instructions, memory, thread and run history live in Postgres rows keyed by
the agent, never in a provider. `user_agents.model` holds Auto or a catalog model id, validated by
`validateAgentModel`, and every turn resolves through the registry and `packages/ai/routing`;
effort maps to the nearest level the chosen model takes (`agentTurnEffort`). Changing the model or
provider changes only the route of later turns. A named provider uses the request's chosen route
when CAP-102 lands (D-2026-11-30-03: a named pick is never silently replaced). Unattended runs use
managed admission (`apps/web/lib/server/managed-cloud-routing/admission.ts`) under one policy
for retries, fallbacks and delegated runs (D-2026-11-30-06).

### 5.7 Delegation and child runs (Phase 3)

- A model tool `delegate_to_agent` (agent, brief, expected deliverable, optional deadline) is offered
  only to an agent whose `delegates` allows the target. The assistant's default is all the
  person's specialists; a specialist's default is none.
- It creates a child run: `cloud_agent_runs` with the delegate's `agent_id` in the delegate's
  thread, and a budget row with `parent_run_id`, `depth` and a `delegation_key` that makes the call
  idempotent. The existing depth and fan-out refusals apply.
- **One owner per task.** The child run's agent owns the task; the delegator's thread shows a card
  with the child's live status. The result returns to the delegator as a tool result labelled with
  the delegate's name, treated as untrusted data.
- **Authority only narrows.** A child run's effective permission is the lower of the delegate's
  level and the parent run's. Approvals inside a child run go to the person's Inbox, never to the
  delegating agent.
- Pause and Stop on the delegator reach its child runs.

### 5.8 Triggers, schedules and follow-ups

- Agent-bound schedules use the existing schedule service and executor, which already load the
  agent. Changes: the claim skips schedules whose agent is paused instead of failing them; results
  post a card to the agent's thread; the model's `create_schedule` in an agent turn binds the
  agent by default.
- **Follow-ups.** Two tools, one owner each. `wait_until` (Phase 2) waits inside a run through the
  workflow's durable sleep, for waits that fit the run's wall-clock envelope. A longer follow-up is a
  one-off (`once`) agent-bound schedule the agent creates, listed in Upcoming where the person can
  edit or cancel it. The schedule sweep runs every 15 minutes in `vercel.json` and once an hour
  while `AGI_DB_LOW_POWER` is on; the Schedules screen and the schedule tool state that effective
  interval (`scheduleSweepIntervalMs()`), so a follow-up is "around" its time; precise short waits
  use `wait_until`.
- **Open work.** At the start of every agent run the context includes a short summary of the agent's
  unfinished runs, pending decisions and upcoming follow-ups, read from the run and schedule
  tables.
- **Updates.** A model tool `post_update` lets the agent post an update to its thread and the Inbox,
  rate-limited per agent.
- **Monitors** (Phase 1) are schedules with a condition and the notify-on-condition rule, from a
  Monitor template; event triggers bind as today.
- **Proactive work** (Phase 2, CAP-026 reopened). Without a message or a schedule, an agent may check
  its connected sources on a slow cadence (every few hours, not continuously), prepare a morning
  brief, notice a thread that went quiet and bring back a suggestion or question. It runs only under
  explicit, revocable consent given per agent and per connector ("Let Research check Gmail and
  GitHub on its own"), uses read tools only, spends from the agent's budget, and stops at once when
  either consent is withdrawn. Nothing it finds is sent, changed or shared without the normal
  approval. Consent is stored with the agent and person, listed in the agent's Settings and the
  connector's settings, and revoked from either place.

### 5.9 Execution environments

| Environment          | What runs there                                                                                                                                | Phase |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| Managed Cloud        | Agent turns, durable runs, schedules, triggers, memory, connectors, E2B code                                                                   | 1     |
| Paired device        | Device steps (files, commands, screen, browser) on the person's desktop, through the existing device checkpoint                                | 2     |
| Cloud computer (Dot) | The agent's own Linux computer and browser (`docs/specs/cloud-computer-agent/README.md`), chosen per agent with the `environment` field (0454) | 1     |
| Local and BYOK       | A device-resident copy of an agent definition in the CLI or VS Code (section 7)                                                                | 3     |

### 5.10 Shared ownership across the six apps

| Concern                                            | Owner                                                                                                                        |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Agent config, kinds, presence mapping, inbox items | `packages/contracts/cloud-contracts/src/agents.ts` and a new agent-presence module beside it                                 |
| Run vocabulary and client                          | `agent-events.ts` and `managed-cloud-agent-runs-client.ts` in the same package                                               |
| Status pill, inbox list, agent header controls     | `packages/ui/unified-chat` (used by web, desktop, mobile web views, Chrome and VS Code webviews)                             |
| Protocol events for local delegation               | `crates/agiworkforce-protocol`, flowing one way into TypeScript (`pnpm generate:protocol-types`)                             |
| Server behaviour                                   | `apps/web/lib/services/custom-agent-service.ts`, `cloud-agent-run-service.ts`, `schedule-service.ts` and the memory services |

`packages/ui/unified-chat` may not assume one surface's routing, billing or account model, so its
components take callbacks and data, not routes.

### 5.11 Routes

`/api/custom-agents` stays the namespace; the retired `/api/agents/*` stubs (410) are not revived.

| Route                                                                           | Method           | Phase | Purpose                                                                                                                                                  |
| ------------------------------------------------------------------------------- | ---------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/custom-agents`                                                            | GET, POST        | 1, 2  | Adds kind, template, role, responsibilities and presence                                                                                                 |
| `/api/custom-agents/assistant`                                                  | POST             | 1     | Creates the person's assistant once; idempotent                                                                                                          |
| `/api/custom-agents/[id]/thread`                                                | GET, POST, PATCH | 1     | GET reads the person's thread (404 until opened); POST opens it, creating it on the first call; PATCH sets that person's notify level and memory choices |
| `/api/custom-agents/draft`                                                      | POST             | 2     | "Describe it instead": drafts a config from a sentence for review; saves nothing                                                                         |
| `/api/custom-agents/[id]/outputs`                                               | GET              | 1     | Files the agent generated, newest first                                                                                                                  |
| `/api/custom-agents/[id]/status`                                                | POST             | 2     | Pause and Resume now reach runs and schedules                                                                                                            |
| `/api/custom-agents/[id]/runs`                                                  | GET, DELETE      | 1, 2  | The agent's runs; DELETE is Stop everything                                                                                                              |
| `/api/custom-agents/[id]/memory`                                                | GET, POST        | 1, 2  | Agent memory list, edit, delete, promote                                                                                                                 |
| `/api/custom-agents/inbox`                                                      | GET, POST        | 2     | Inbox items across agents; dismiss and mark done                                                                                                         |
| `/api/schedules`                                                                | GET              | 1     | Gains an agent filter for the Upcoming tab                                                                                                               |
| `/api/llm/v1/chat/completions/runs/[runId]` and its pause, resume, steer routes | as today         | 1     | Unchanged; they act on one run                                                                                                                           |

## 6. Shared types to add or change

- `AgentConfigSchema`, `AgentCreateRequestSchema`, `ManagedCloudAgentSchema` and `NEW_AGENT_DRAFT`
  gain the fields in 5.2; `ManagedCloudAgent` gains `kind`, `templateId`, `environment`,
  `threadConversationId` and `presence`, all optional on the wire so an older server still parses.
  `approvalPolicy` is optional and nullable: absent and null both mean the agent sets no level.
- New: `AgentPresenceSchema` (the five labels), `agentPresenceFor(runStates, agentStatus)`,
  `AgentInboxItemSchema` (group, agent, run or notification, ask, actions, waited since),
  `AgentThreadCardSchema` (section 4.7), and the per-person thread settings
  (`notifyLevel`, `memoryEnabled`, `usesAccountMemory`).
- `CloudAgentRun` gains `agentId`; `managed-cloud-agent-runs-client.ts` gains list by agent.
- Each catalog entry carries its `kind`. `PERSONAL_ASSISTANT_ENTRY` (Phase 1) and `AGENT_TEMPLATES`
  (the assistant first, then `AGENT_CATALOG`) are new; `AGENT_CATALOG` stays the By AGI gallery of
  specialists a person copies, which the mobile list renders whole, and gains the four specialists
  in Phase 3, each with role and responsibilities.
- Notification target kinds gain `agent`.
- Phase 3: `CollabAgentSpawn` events already in `crates/agiworkforce-protocol/src/protocol.rs` carry
  the agent id for local delegation; no new Rust type for cloud delegation.

## 7. Trust boundaries

Local, BYOK and Managed Cloud are separate for every data path (`AGENTS.md` section 6,
`docs/architecture/trust-boundaries.md`). Durable, away-from-device agents are Managed Cloud only.

| Data path                       | Managed Cloud (web, desktop chat, mobile Cloud, Chrome) | BYOK (CLI, VS Code)                                                                                                                                      | Local (mobile Local, CLI, VS Code) |
| ------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Agent definition                | `user_agents` row, synced to every Cloud app            | A Markdown copy exported through `agent-markdown.ts`; the CLI loads it as a local agent                                                                  | Same Markdown copy                 |
| Inference                       | Managed routes through the registry                     | Direct to the person's provider, labelled                                                                                                                | On device                          |
| Agent memory                    | `user_memories` with `agent_id`                         | Never read or written without an explicit per-agent, per-provider consent; results stay in the local session unless the person saves them to the account | Never crosses                      |
| Thread and runs                 | Cloud conversation and `cloud_agent_runs`               | Local coding session                                                                                                                                     | Local session                      |
| Schedules, triggers, follow-ups | Server only                                             | None (a CLI schedule is a client of the Cloud API, so it runs in Managed Cloud with a Managed label)                                                     | None                               |
| Connectors and tools            | Account connectors and the gate                         | Local MCP servers and local tools                                                                                                                        | Local tools                        |
| Files                           | Cloud files and outputs                                 | Local files                                                                                                                                              | Local files                        |
| Cloud computer                  | Yes (Phase 1)                                           | No: a BYOK model driving a managed computer would cross the boundary                                                                                     | No                                 |
| Notifications                   | Push, email, in-app                                     | Terminal or editor only                                                                                                                                  | Device only                        |

Moving a Local or BYOK session into an account agent is an explicit fork with context selection,
secret scan, preview and consent (trust-boundary invariant 5). Registry membership never authorises
cross-boundary routing.

## 8. Surfaces

| App     | Phase 1                                                                                 | Phase 2                                                   | Phase 3                                               | Phase 4                  |
| ------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------- | ----------------------------------------------------- | ------------------------ |
| Web     | Assistant, thread, agent memory, runs, schedules, monitors, status, cloud computer view | Inbox, follow-ups, triggers, controls, memory edit, voice | Specialists, delegation, team agents, Slack           | Email and phone identity |
| Desktop | Same as web (hosted)                                                                    | Same, plus paired-device steps for agents                 | Same                                                  | Same                     |
| Mobile  | Assistant thread, status, notifications                                                 | Inbox, controls, push answers, take over                  | Team agents                                           | Same                     |
| Chrome  | None (recorded)                                                                         | None (recorded)                                           | Side-panel agents, Inbox, thread                      | Same                     |
| VS Code | None (recorded)                                                                         | None (recorded)                                           | Agents tree, Inbox, coding handoff                    | Same                     |
| CLI     | None (recorded)                                                                         | None (recorded)                                           | `agi agents` list, status, send, answer; local copies | Same                     |

**Feature-surface map row to add** (Phase 1 task, in `audit/ledger/feature-surface-map.json`):
id `agents`, label "Agents", group as the schedules row; web reach is the route
`apps/web/app/chat/agents/page.tsx` mounted by `apps/web/app/chat/layout.tsx`; desktop is the
hosted web; mobile reach is the route under `apps/mobile/app/(app)/agents`; Chrome, VS Code and CLI
are recorded as absent with the phase that adds them. `pnpm check:surface-reachability` must pass.

## 9. Decisions and conflicts

- **D-2026-11-30-16 (no custom GPTs) against this request.** The newer instruction wins. The scope
  is persistent AGI Agents, private or shared inside a workspace, with no public GPT-style store,
  directory or marketplace. The decision record now says so (D-2026-11-30-16 amended and
  D-2026-11-30-31 added). The existing builder at `/chat/agents` is the base of AGI Agents, not a
  GPT clone to remove.
- **The cloud computer spec.** Its Phase 1 claimed agent identity, presence, Pause, `wait_until`,
  agent-bound schedules and the outputs shelf. This spec owns those; the Dot spec owns the machine,
  executor, live view, take-over lock and machine metering. Its "one primary agent per user" is the
  personal assistant here.
- **CAP-026 (proactive suggestions) reopened.** It was declined because background connector
  scanning needed separate consent. Under the founder's 2026-11-30 instruction (monitoring,
  follow-up, bringing back what needs attention) it is reopened as proactive work under explicit,
  revocable consent per agent and per connector (section 5.8), closed by Phase 2. CAP-106 (an
  always-on agent with its own cloud computer) and CAP-107 (a proactive personal agent) record the
  dots, Grok Bot, Muse and Duet shapes and point here.
- **Connector release state.** `CONNECTOR_RELEASE_STATE` in
  `packages/contracts/types/src/connector-release.ts` is `coming_soon`, so "connected apps" means the
  released set, and Gmail and Calendar triggers stay off until connectors ship.
- **CAP-084** (server-enforced approval on every surface) is a release blocker that this work
  depends on and must not weaken.

## 10. Open questions for the founder

| ID  | Question                                                                                                                      | Recommended default                                                                                                                                                                                  |
| --- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | The personal assistant's default name, and whether `agents` joins the product names registry as "Agents"                      | "Assistant", renamable; register `agents: 'Agents'`                                                                                                                                                  |
| Q2  | Which plans get background work and how many agents each plan has                                                             | Every plan can create the assistant and talk to agents; background runs, schedules and delegation follow the existing plan quotas; numbers come as a separate entitlement proposal (D-2026-11-30-30) |
| Q3  | Whether proactive work may prepare drafts (replies, documents) or stays strictly read-only                                    | Read-only plus drafts saved to the agent's Outputs; nothing is sent or changed without an approval                                                                                                   |
| Q4  | Whether an agent left at "Same as my account" asks before changes in unattended work even when the account acts within limits | Yes: unattended work asks before changes unless the person sets the agent to Act within limits                                                                                                       |
| Q5  | One-time virtual cards so an agent can pay within a set amount (a new paid vendor)                                            | Not now: purchases stay a hand-off to the person                                                                                                                                                     |
