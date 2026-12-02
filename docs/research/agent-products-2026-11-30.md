# Persistent agent products compared

Status: Current research snapshot
Owner: Product research
Last updated: 2026-11-30
Verified: 2026-11-30
Coverage: official vendor pages and dated press read on 2026-11-30, plus facts carried from `docs/research/claude-chatgpt-comparison-2026-11-18.md` and `docs/research/assistant-comparison-2026-11-11.md` where marked

What the persistent-agent products do on 2026-11-30: ChatGPT's dots, workspace agents and scheduled
tasks; Claude Duet, Cowork, Claude Code's background agents and Claude Tag; xAI's Grok Bot; Meta's
Muse; agentes.chat; Perplexity Teammates; Tasks in Gemini; and Manus Cue. It is the evidence behind
`docs/specs/agi-agents/README.md`. For ChatGPT and Claude outside their agent products,
`docs/research/claude-chatgpt-comparison-2026-11-18.md` stays the record. Product decisions follow
`docs/product/competitive-guidance.md`: reopen the cited page before acting on a single claim.

**How to read it.** Every fact comes from a public page read on 2026-11-30 unless marked. Labels:
**documented** (the vendor's own page says it), **press** (dated third-party coverage, weaker),
**carried** (from the earlier repository research files, with their date), **unknown** (no page
read speaks to it). Nothing here was run in a product, so nothing is labelled observed. Fetch tools
return summaries, so wording is paraphrase. Model names are in words; no model identifier appears.
List prices are the vendors' public prices on the read date, before tax.

## Bottom line

- **The products agree on a shape.** A named agent with one ongoing thread does work in a cloud
  environment while the user is away, uses the user's connected apps, runs schedules and event
  triggers, asks before consequential actions and reports back.
- **They differ on four things.** How many agents a person has (one in Muse and Duet, many in Grok
  Bot, agentes.chat and Perplexity). Whether memory is visible and editable (agentes.chat and Muse
  yes; dots and Grok Bot no per-item screen). Whether agents delegate to each other (Grok Bot,
  agentes.chat, Manus Cue and Perplexity yes; dots only to background tasks). How team agents are
  owned (ChatGPT workspace agents, Claude Tag, Grok team Bots, agentes.chat).
- **Model choice is the open gap.** Only agentes.chat lets each agent use any provider with the
  team's own key. Perplexity offers a per-agent model from its own multi-vendor menu, Manus Flex
  takes a bring-your-own key, and Gemini offers a menu of Google models. Dots, Duet, Grok Bot and
  Muse choose the model for the user.

## Capability matrix

✓ documented; ◐ partial or limited (with a short note); ✗ not offered (a source says so); ? unknown
(no source read speaks to it, including absences that were only "not found"). Each cell rests on
the sources tagged in that product's section below; nothing here comes from a signed-in account.
"AGI today" is the repository at main dbd4b74bcf (see `docs/specs/agi-agents/README.md`, section 2,
for the build tiers derived from this table).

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

## ChatGPT

Sources are listed at the end as O1 to O16. Dots were announced 2026-09-29.

**Dots** (documented, O1 to O5, O8)

- One persistent agent per member with a name, an avatar and one message thread. More dots are
  planned; deleting a dot does not create a replacement, and a new one does not inherit the old
  one's context.
- Custom instructions separate from ChatGPT's cover writing style, check-in frequency and when to
  ask before acting. The docs describe no role field. The vendor chooses the models a dot runs on
  (it added a model on 2026-11-03), and Enterprise model settings do not apply to dots.
- It starts with relevant ChatGPT memory plus its own notes on preferences, decisions and ongoing
  work. Notes are not a transcript and are shared across ChatGPT and Slack. There is **no per-item
  view, edit or delete** of a dot's memories; deleting the dot is the only deletion. Turning
  ChatGPT memory off stops new memories flowing to the dot but keeps what it holds. It does not
  retain credentials, images or screenshots.
- It plans multi-step work, uses connected plugins, a cloud browser with its own sign-ins, its own
  files and a cloud computer that stays on when the user's computer is off. A local computer can
  be connected through the desktop app (off by default, one per thread). Coding goes to the
  vendor's coding agent.
- It keeps working between conversations and can pause and wake later. Fixed-time work needs a
  saved schedule stating what to check, when, which changes merit a notification and where results
  go. Connecting a source does not by itself create a monitoring task. Proactive research without
  a message uses read-only tools.
- Results, updates and questions arrive in the dot's thread. Per task, the user picks push, email
  or both, and can be told only when a condition holds. The dot posts in Slack under its own
  identity; only the owner can direct it. Texting is a Pro-only beta.
- **Activity** (desktop app) lists ongoing and delegated tasks with status, steps, files and
  results; requests waiting for a decision, connection, sign-in or approval are answered there.
- **Controls.** Pause stops the main task only; delegated tasks and schedules keep running.
  "Stopping work and cancelling a schedule are separate actions." Take over gives the user the
  mouse and keyboard on the dot's computer, and Return control gives it back. Deleting a dot is
  the only way to delete its notes; files and chats it created are kept, and changes it made in
  connected apps are not undone.
- **Approvals.** An auto-review checks an action that could affect accounts or share information
  against instructions, permissions, custom rules and safety rules, then proceeds, asks or hands
  off. Users cannot turn it off. Custom rules have four behaviours: act without asking, act when the
  user says so, ask first, hand off. They cannot grant access or remove required confirmations.
  Permanently deleting data and installing software always ask. Changing a password and moving
  money are handed to the user. Credentials go through a private form outside the model. Website,
  email and document content is information, not permission.
- **Delegation.** A dot splits work into parallel background tasks in separate visible threads; a
  new task gets only the context for that work. "A completed run does not prove the result was
  achieved." No source describes dots delegating to other dots (unknown). Specialist dots are an
  Enterprise pilot only.
- **Team.** Dots are personal. Admins see an inventory, can pause or resume (an admin pause blocks
  the owner) and see audit events; local computer access and custom rules are off by default on
  Enterprise.
- **Availability.** Pro, selected Plus users, Business and Enterprise, 18 and over, outside the EEA,
  Switzerland and the UK. Dot chat does not count against plan limits; the Work and coding tasks it
  starts do.

**Workspace agents** (documented, O12): the builder-configured, team-shared product. Name,
description, conversation starters, instructions, model and effort; access levels Can chat, Can
edit and Owner; private, organisation link or organisation directory. Each app connection is
end-user (each person signs in) or agent-owned (shared, service account recommended). Write
actions default to Always ask. Version history with republish. Scheduled and API triggers.

**Scheduled tasks** (documented, O6): one-time or recurring; monitoring tasks notify only when
relevant and stop at an end condition. Active task caps: Free and Go 3, Plus 5, Business and Edu
10, Pro and Enterprise 15. Event triggers (Gmail, Slack, GitHub pull requests) on paid plans, up to
30 runs an hour and 720 a day. A task pauses if it needs action or its chat is archived. Sharing a
task by link carries instructions and schedule, never memories, files or credentials.

**List prices** (documented, O13): Pro tiers at $100, $200 and $500 a month. Business Standard $20
a seat annual or $25 monthly; Premium $100 annual or $125 monthly (carried, 2026-11-18).

## Claude

Sources A1 to A30. Model names in words only.

**Claude Duet** (documented, A1, A2; press A3, A4), announced 2026-10-21 as a research preview:

- A standalone app: one assistant per account with one thread, typed or spoken. It carries the
  account's memory, skills and connected apps. Naming, role and model choice are not described.
  Press adds topic channels, a Tasks tab and a Make tab for finished files, and says only the user
  marks a task finished.
- A short morning brief; it checks connected accounts every few hours, not continuously, to
  protect usage limits, and messages only when something needs attention. The user can say what to
  hear about and how often.
- It runs on its own cloud VM with a separate cloud browser driven through a fixed command set.
  Passwords are typed into a form, encrypted with a key that exists only on the browser machine;
  sign-in tokens never enter the agent machine and are substituted by a proxy.
- **Approvals.** Reads, drafts and prepares alone. Before sending, paying, signing or deleting it
  shows the exact action, destination and full content including every recipient, and waits. An
  automated check outside the working model tests each action against the user's intent. Paying,
  deleting an order and creating an account can never be covered by "don't ask again". Trading,
  moving money between accounts and accessing someone else's account are off-limits even with
  approval. Credentials, card and bank numbers and government IDs are never shared.
- Purchases use a one-time virtual card limited to one merchant and amount.
- US waitlist; Pro, Max and Ultra per the launch article (the release note says Pro and Max).

**Cowork** (documented, A8 to A13): any conversation can become a multi-step task in an isolated
cloud environment that continues with the laptop closed. Approval modes: Manual, Auto (an
automated check blocks unsafe actions) and Skip. Connector tools are Always allow, Needs approval,
Always ask or Blocked. Scheduled tasks run hourly or less often, each run its own session, with
edit, pause, resume, delete and run now. A phone notification arrives when a task finishes or needs
input.

**Claude Code background work** (documented, A15 to A18, A24, A26):

- Agent view: states Working, Needs input, Idle, Completed, Failed and Stopped; rows grouped as
  Pinned, Ready for review, Needs input, Working and Completed; a blocked session shows how long it
  has waited.
- Cloud scheduled tasks: schedule, HTTP and GitHub triggers. Text sent with an API trigger arrives
  labelled as untrusted and **cannot act as approval or consent**. A run's outcome says how the
  session ended, not whether the work was done. 100 scheduled runs an hour per account.
- Projects: threads grouped as Ready for review, Waiting on you, Working, Landing, Idle and
  Resolved; a dot appears when something waits; a project-level Pause stops everything and blocks
  new threads and schedules.
- Subagents are files with name, description, tool allow and deny lists, model, permission mode,
  memory scope and a background flag; up to 3 nested layers and 20 running by default.
- Agent teams (experimental): shared task list and mailbox; a message from another agent cannot
  grant approval or consent.

**Claude Tag** (documented, A19 to A23), the team agent in Slack, public beta since 2026-06-23: it
acts under its own service accounts in channels; what it can do never depends on who asked; a
member's personal connectors are used only for that member's request, after asking. Memory belongs
to the channel, with workspace notes read everywhere; anyone in the channel can list, correct or
delete channel memory. Routines run at most hourly. Usage bills to an organisation balance with an
owner-set spend limit.

**Managed Agents** (documented, A25, A31 to A34), on the developer platform: scheduled deployments
with an optional per-run spend cap (the session pauses at its own cap) that pause themselves on an
unrecoverable error with a stored reason; delegation to up to 20 subagents with tool servers scoped
per agent; versioned memory stores mounted read-write or read-only.

**Memory** (documented, A13): account memory plus per-project memory; a project can stop using
account memory; view, edit, delete, pause and reset; sensitive topics off by default; owners cannot
view members' memories.

**List prices** (documented, A35): Pro $17 a month annual or $20 monthly; Max $100; Ultra $200;
Team Standard $20 annual or $25 monthly and Premium $100 annual or $125 monthly per seat.

## xAI Grok Bot

Sources X1 to X6. Beta 2026-08-11, built with Cursor; the current product page says generally
available for teams.

- **Identity** (documented): many Bots per user, created from "Create a Bot" with a name, shape and
  colour. A personal Bot is changed by telling it in chat; name, title and picture are the fixed
  fields. A **primary Bot** is the main contact that checks in and coordinates the user's other Bots.
  No model picker.
- **Memory** (documented): each Bot has its own memory; facts such as name and time zone are shared
  across a user's Bots; in a group chat a Bot uses what it was told privately but does not share its
  memory with other Bots. Controls are chat commands only. Sharing a Bot as a template copies
  instructions, relevant memories, skills and routines but not personal memories, custom code or
  secrets ("a recipe, not a clone"), with a review of what is included before publishing.
- **Execution** (documented): one cloud computer shared by all of a user's Bots, so files and
  sign-ins are visible across them; the docs say not to use Bots as a security boundary. "Teach a
  task" records up to ten minutes of browser use into a draft skill that must be reviewed and
  tested. Each user gets a Bot email address; mail from others is information, not instructions.
- **Routines** (documented): schedules at least five minutes apart; triggers from Slack, GitHub,
  Linear, Sentry, PagerDuty, email to the Bot and webhooks; up to 50 routines per Bot and 300 runs
  an hour; a Test run. After a long absence the Bot may ask whether to keep routines running.
- **Notifications** (documented): per Bot; the phone is alerted about three minutes after a Bot needs
  input unless the user has already opened it.
- **Control** (documented): the transcript is the status view, with a live screen preview; stop is a
  message; routines have Pause, Resume, Test and Delete; take over for SSO, passkeys and CAPTCHAs.
- **Approvals** (documented): Auto Review is a model that checks each action; the card offers Allow
  once, Always allow (saves a rule) and Deny. Personal rules can only make behaviour stricter.
  Approval cards from background work expire after about 30 minutes.
- **Delegation** (documented): group chats of two to six Bots; the docs advise one owner per stage.
  Bots message each other with no off switch, and each reply uses usage.
- **Team** (documented): team Bots shared with everyone or chosen people; each member's chat stays
  private; admins can enforce Auto Review on Enterprise.
- **List prices** (documented): Premium $30, Super $100 and Ultra $200 a month.

## Meta Muse

Sources M1 to M4. Announced 2026-09-08; Japan 2026-10-23.

- **Identity** (documented): one agent per user; name, personality, tone, avatar and tagline set by
  telling it or by editing three files (Identity, Soul, Memory), revertible to the default. Side
  chats organise topics under the one agent. No model choice.
- **Memory** (documented): built from conversations, patterns and connectors; view by asking or by
  opening the memory file; a forget skill removes a topic "to the best of its ability"; reset
  deletes everything including active tasks; export and import.
- **Execution** (documented): a browser in the chat that both the user and Muse control; a
  persistent isolated Linux VM; a credentials store the model never sees; a Chrome extension and a
  Mac app with per-app Off, Read only and Read and interact; deleted files go to Trash.
- **Status** (documented): a live status line at the top ("Is working", "Is updating memory"), an
  Activity log of actions and permissions granted, and Upcoming for scheduled items.
- **Controls** (documented): Open browser to watch, Take control of the browser (pauses Muse), Stop
  the task. No global pause was found.
- **Approvals** (documented): Allow once, Allow for this task, Allow for this site, Always allow per
  connector, Deny; "See task details" before deciding. A separate system-isolated reviewer agent
  (Sentinel) approves everything that reaches the internet.
- **List prices** (documented): free with a usage limit; Power $20 a month; Maximum $100 a month.

## agentes.chat

Sources C1 to C4. An open-source team workspace (AGPL-3.0) in open beta where agents sit in
channels beside people.

- **Identity** (documented): name, role (templates such as Dev, Ops, Support, Sales, Research,
  Assistant or custom), instructions, a model, a monthly budget and an owner. An optional "person in
  charge" receives approvals; otherwise admins do.
- **Model** (documented): per agent, with the team's own key or plan; many providers.
- **Memory** (documented): a Memory tab per agent; edits keep history; pin, archive, restore and
  confirm; "Make it the team's" promotes a fact to every agent and needs a reviewer role; users see
  only memories from conversations they can read; corrections and refused approvals become
  lessons; credentials are never stored.
- **Approvals** (documented): reading never needs approval; merges, deploys and rollbacks always do;
  each request is a card with the exact action that runs once as approved and expires after 24
  hours; "Always approve" is not offered for merge, deploy or rollback; "Always in this routine"
  scopes it. A refusal can carry a reason.
- **Budget** (documented): a monthly budget checked before every model call; every call records
  tokens and cost against the agent.
- **Delegation** (documented): agents consult each other privately; a visible note shows who picked
  which agent to answer.
- **List prices** (documented): Personal $29, Team $49 for up to 10 people, Business $99 for up to
  25, a month; model usage is paid by the team directly.

## Comparables

**Perplexity Teammates** (documented, P1, P2; research preview since early November 2026): a
teammate is a named job with source, output, schedule or trigger and audience. Model chosen per
teammate. Each has its own isolated computer. It monitors Slack, GitHub and Linear and schedules
its own follow-ups. Only the owner changes instructions, approves actions and connects accounts;
anyone in a monitored Slack channel can stop a task. When the owner's credits run out it stops
starting new work and tells the owner.

**Tasks in Gemini** (documented, G1 to G3): a progress chip opens a work panel listing completed,
current and planned steps and the files read or changed; Pause and Resume on a scheduled task; Stop
cancels the task while "Stop" in the browser stops only browsing; new instructions mid-task keep
progress; View live then Take over task. Up to 15 tasks at once. Confirmation before sending,
deleting, sharing sensitive information, purchases, submitting forms and signing in. Free in six
countries since 2026-11-17.

**Manus Cue** (documented, N1; press N2): each agent has its own email address, phone number,
wallet with a user-set budget, and computer; several agents share a group chat and a goal, with the
user making the final call. Manus Flex takes a bring-your-own inference key. Free plan $0, Pro from
$20 a month. The vendor's corporate status was unsettled in the coverage read.

## Patterns the products share

1. One named agent, one thread, results and questions in that thread.
2. A cloud environment that works while the user is away, plus an optional connected local device.
3. Schedules as explicit contracts (what, when, notify on what, deliver where), and event triggers
   from mail, chat and code hosts.
4. A status surface that separates "needs you" from "working" from "done".
5. Stop, pause and take over as separate controls, and stopping a task separate from cancelling a
   schedule.
6. Approvals that show the exact action and recipients, a class that can never be pre-approved,
   and text from schedules, email, web pages or other agents never counting as consent.
7. Credentials entered outside the model.

## Unknowns and conflicts

- Dots: Activity on web and mobile, plan gating beyond the help pages, usage after the first month.
- Duet: naming, role, model, pause and stop, and where notification preferences live.
- Grok Bot: the product page says each Bot has its own computer; the docs say one per user.
- Muse: the Sentinel help page was not opened; one agent per user is an absence, not a statement.
- agentes.chat: schedule syntax, minimum interval and pause are undocumented.
- Perplexity: status view and approvals are undescribed.
- Manus: Cue approvals, memory and status are undescribed.

## Sources

All read 2026-11-30 unless marked.

| Tag | Source                                                                                                                                                                                                       |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| O1  | https://help.openai.com/en/articles/20001530-getting-started-with-your-dot                                                                                                                                   |
| O2  | https://help.openai.com/en/articles/20001529 (dots privacy, security and safety)                                                                                                                             |
| O3  | https://openai.com/index/introducing-dots/                                                                                                                                                                   |
| O4  | https://learn.chatgpt.com/docs/dots/tasks-and-memory                                                                                                                                                         |
| O5  | https://learn.chatgpt.com/docs/dots/computers-and-apps                                                                                                                                                       |
| O6  | https://help.openai.com/en/articles/10291617-scheduled-tasks-in-chatgpt                                                                                                                                      |
| O7  | https://help.openai.com/en/articles/6825453-chatgpt-release-notes (read in part)                                                                                                                             |
| O8  | https://learn.chatgpt.com/docs/dots/controls                                                                                                                                                                 |
| O9  | https://help.openai.com/en/articles/8590148-memory-in-chatgpt                                                                                                                                                |
| O10 | https://help.openai.com/en/articles/20001275-chatgpt-work-and-codex                                                                                                                                          |
| O11 | https://help.openai.com/en/articles/20001554 (managing dots in workspaces)                                                                                                                                   |
| O12 | https://help.openai.com/en/articles/20001143-chatgpt-business-workspace-agents                                                                                                                               |
| O13 | https://help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers                                                                                                                                          |
| O14 | https://help.openai.com/en/articles/11487775-connected-apps-in-chatgpt                                                                                                                                       |
| O15 | https://siliconangle.com/2026/09/29/openai-launches-dots-always-on-ai-agents-in-chatgpt-with-their-own-cloud-computers/ (press, 2026-09-29)                                                                  |
| O16 | https://learn.chatgpt.com/docs/dots                                                                                                                                                                          |
| A1  | https://www.claude.com/resources/articles/claude-duet                                                                                                                                                        |
| A2  | https://claude.com/resources/articles/claude-duet-safety-privacy-and-security                                                                                                                                |
| A3  | https://techcrunch.com/2026/10/22/claude-duet-app-is-anthropics-bet-on-agents/ (press, 2026-10-22)                                                                                                           |
| A4  | https://9to5mac.com/2026/10/21/anthropic-takes-on-chatgpt-dots-and-meta-muse-with-claude-duet/ (press, 2026-10-21)                                                                                           |
| A5  | https://support.claude.com/en/articles/12138966-release-notes                                                                                                                                                |
| A8  | https://support.claude.com/en/articles/13345190-get-started-with-claude-cowork                                                                                                                               |
| A9  | https://support.claude.com/en/articles/16761823-claude-cowork-and-chat-are-one-claude                                                                                                                        |
| A10 | https://support.claude.com/en/articles/15520349-use-claude-cowork-on-web-desktop-and-mobile                                                                                                                  |
| A11 | https://support.claude.com/en/articles/13854387-schedule-recurring-tasks-in-claude-cowork                                                                                                                    |
| A12 | https://support.claude.com/en/articles/14128542-let-claude-use-your-computer-in-cowork                                                                                                                       |
| A13 | https://support.claude.com/en/articles/11817273-use-claude-s-chat-search-and-memory-to-build-on-previous-context                                                                                             |
| A15 | https://code.claude.com/docs/en/agents.md                                                                                                                                                                    |
| A16 | https://code.claude.com/docs/en/agent-view.md                                                                                                                                                                |
| A17 | https://code.claude.com/docs/en/routines                                                                                                                                                                     |
| A18 | https://code.claude.com/docs/en/sub-agents.md                                                                                                                                                                |
| A19 | https://claude.com/docs/claude-tag/overview                                                                                                                                                                  |
| A20 | https://www.anthropic.com/news/introducing-claude-tag (2026-06-23)                                                                                                                                           |
| A21 | https://claude.com/docs/claude-tag/users/memory.md                                                                                                                                                           |
| A22 | https://claude.com/docs/claude-tag/users/proactivity.md                                                                                                                                                      |
| A23 | https://claude.com/docs/claude-tag/concepts/agent-identity.md                                                                                                                                                |
| A24 | https://code.claude.com/docs/en/agent-teams                                                                                                                                                                  |
| A25 | https://platform.claude.com/docs/en/managed-agents/overview                                                                                                                                                  |
| A26 | https://code.claude.com/docs/en/claude-projects.md                                                                                                                                                           |
| A31 | https://platform.claude.com/docs/en/managed-agents/scheduled-deployments                                                                                                                                     |
| A32 | https://platform.claude.com/docs/en/managed-agents/multi-agent                                                                                                                                               |
| A33 | https://platform.claude.com/docs/en/managed-agents/memory                                                                                                                                                    |
| A34 | https://platform.claude.com/docs/en/managed-agents/dreams                                                                                                                                                    |
| A35 | https://claude.com/pricing                                                                                                                                                                                   |
| X1  | https://x.ai/news/introducing-grok-bot (2026-08-11)                                                                                                                                                          |
| X2  | https://x.ai/bot (product page and prices)                                                                                                                                                                   |
| X3  | https://docs.x.ai/grok-bot/overview and the /bots, /computer-and-apps, /skills-routines-and-automations, /approvals-security-and-privacy, /settings-and-notifications, /faq and /teams-and-enterprises pages |
| X4  | https://x.ai/bot/guides/grok-bot-101                                                                                                                                                                         |
| X5  | https://x.ai/changelog/bot (v1.3.0, 2026-11-24)                                                                                                                                                              |
| X6  | https://x.ai/bot/marketplace                                                                                                                                                                                 |
| M1  | https://about.fb.com/news/2026/09/introducing-muse-personal-ai-agent/ (2026-09-08, updated 2026-11-10)                                                                                                       |
| M2  | https://www.meta.com/help/superintelligence/1303670544995562/ (Muse Help Center and its articles)                                                                                                            |
| M3  | https://www.meta.com/help/subscriptions/1021145227643680/ (plans)                                                                                                                                            |
| M4  | https://about.fb.com/ja/news/2026/10/muse-personal-ai-agent-launches-in-japan/amp/ (2026-10-23)                                                                                                              |
| C1  | https://agentes.chat/about                                                                                                                                                                                   |
| C2  | https://agentes.chat/news/introducing-agentes-chat                                                                                                                                                           |
| C3  | https://agentes.chat/docs.md and the memory, approvals, who-answers, workspace-computer and ai-apps pages                                                                                                    |
| C4  | https://github.com/agentes-chat/agentes-chat (README and NOTICE)                                                                                                                                             |
| P1  | https://www.perplexity.ai/help-center/en/articles/2026102601-perplexity-teammates                                                                                                                            |
| P2  | https://www.perplexity.ai/help-center/en/articles/2026111701-teammates-for-enterprise.md                                                                                                                     |
| G1  | https://blog.google/innovation-and-ai/products/gemini-app/next-evolution-gemini-app/ (2026-05-19)                                                                                                            |
| G2  | https://gemini.google/release-notes/ (read in part)                                                                                                                                                          |
| G3  | https://support.google.com/gemini/answer/17094507                                                                                                                                                            |
| N1  | https://manus.im/blog/introducing-manus-2-0 (2026-09-28)                                                                                                                                                     |
| N2  | https://thenextweb.com/news/manus-2-0-cue-ai-agents-email-phone-wallet (press, 2026-09-29)                                                                                                                   |
