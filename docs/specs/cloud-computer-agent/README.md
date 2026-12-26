# Cloud computer agent

Status: Phase 0 spike done; Phase 0 server, view, take over and the Phase 2 safety plane are merged to main (pull request 628, 2026-12-02); the continuation after Return and the safety plane are tested but not seen working; the flag stays off for users; Phases 1 (durability items), 3, 4 and 5 not built
Checked: 2026-12-12 against `main`; merge citations and the default of the flag on 2026-12-26
Owner: Web platform (agent runtime) with security review
Last updated: 2026-12-26

A persistent personal agent with its own cloud Linux computer: one thread, a browser and desktop
the user can watch and take over, files and a terminal in the same home, and work that continues
while the user is away. The reference is the persistent agents the leaders now ship (ChatGPT's
Dot among them). "Dot" is OpenAI's name; AGI's name is provisional ("Computer", route
`/chat/computer`) until the founder picks one for `packages/contracts/types/src/product-names.ts`.
The founder asked for it and said to start Phase 0 on 2026-11-30
(`docs/decisions/2026-11-30-recorded-founder-instructions.md`, D-2026-11-30-24).

**Ownership with AGI Agents.** `docs/specs/agi-agents/README.md` owns the agent itself: identity,
the thread, presence, Pause and Resume, `wait_until` and follow-ups, agent-bound schedules, the
outputs shelf and the inbox. "One primary agent per user" below is that spec's personal assistant,
and this cloud computer is one of its execution environments, built in that spec's Phase 1 because
every named competitor offers one. This spec owns
the machine: the agent home, the executor, the live view, the take-over lock, the cloud-host gate
rank and machine metering. Where the Phase 1 row below names agent features, build them through the
AGI Agents tasks.

## What already exists

Most of the backend is in the repository; this feature ties it to one machine and one identity.

- **Sandboxes.** E2B sandboxes per conversation or Code session (`apps/web/lib/e2b/session-store.ts`,
  `runtime.ts`), paused at turn end and resumed by connect, with compute metered at provider cost
  (`apps/web/lib/e2b/compute-metering.ts`, `packages/contracts/types/src/rate-card.ts`).
- **Device steps.** One action vocabulary for files, commands, screen and browser steps
  (`packages/contracts/local-runtime/src/device-steps.ts`), with checkpoint and resume in the tool
  loop and a `review` flag for paying, sending, deleting and password steps. Executors exist only
  on user devices today.
- **Approvals.** `resolveToolCallGate`
  (`apps/web/app/api/llm/v1/chat/completions/lib/tool-call-gate.ts`), whose paired-device
  rank allows every device step because a real device holds its own grant; a cloud host has no such
  grant and must not reach that rank.
- **Take over and hand back.** The Electron computer-use session and the Tauri control epoch, which
  refuses observations taken before a control change.
- **Durable runs, schedules, notifications.** `cloudAgentWorkflow`
  (`apps/web/lib/workflows/cloud-agent-workflow.ts`) with durable sleep, schedules
  (`apps/web/lib/services/schedule-service.ts`, the model's `create_schedule` tool), push and email
  on completion, Slack,
  live voice.
- **Agent records.** `ManagedCloudAgent` with status, activity and files, but no single "my agent"
  with one thread, presence, Pause and a machine.

Missing: a persistent per-user graphical machine, a server executor that drives it, a live view
with take-over, and one agent identity over them.

## Architecture

Thread, then the chat route, then the tool loop (registry routing), then a `device_*` call gated by
a cloud-host rank, then a server executor, then the E2B Desktop SDK, then the user's agent home.
Wake-ups enter the same loop through `cloudAgentWorkflow`.

- **Agent home.** One E2B sandbox per user from a pinned team template (Ubuntu, XFCE, x11vnc and
  noVNC, Chrome) under a new session resource kind `agent_home`, keyed by user and exempt from the
  coldest-paused eviction and the two-hour reclaim of paused sandboxes. Running while a turn, a
  scheduled run or the live view is active; paused after five idle minutes; woken by connect. A
  pause can fall back to filesystem-only, so the desktop restarts cleanly from disk with the
  browser restoring tabs and cookies. The sandbox's own disk is the home (E2B volumes are a beta
  without file locking or enforced permissions); outputs are copied to object storage as they are
  made, and a periodic filesystem snapshot backs the home up. Status, wake and recreate routes;
  recreate names what is lost before it runs.
- **Runtime.** One primary agent per user with a pinned conversation as its thread, instructions,
  presence, Pause, Resume and Delete. Turns run as durable workflows. A one-off wait is a
  `wait_until` tool over durable sleep (no cron, no schedule slot); recurring work is a schedule
  bound to the agent and its home. Models come only through the registry and provider runtime,
  defaulting to Auto with a vision- and tool-capable slot.
- **Browser.** Chrome is the only maximised window, run as Linux user `browser` with its profile
  readable only by that user. Phase 0 drives it with screen steps through the SDK; later phases use
  DOM-level steps over the Chrome DevTools protocol on a pipe, never a TCP port, through
  `packages/tools/browser-tool`, the shared action contract `docs/decisions/wire-or-cut.md` names.
  AGI's Chrome extension is not installed in the cloud browser, so no AGI credential sits in a
  browser that loads untrusted pages.
- **Sign-in.** Phase 0: the user takes over and signs in while the agent waits. Later: a private
  credential form whose value goes from the server into the focused field, never into model
  context, logs or the database. E2B secret injection is not used, because every process in the
  box could read it.
- **Live view.** A noVNC client in AGI's page, view-only while the agent has control and
  interactive after Take over. A server lock `{holder, epoch}` refuses agent steps while the user
  holds control and discards screenshots taken across a change; Return control and closing the
  view release the lock and resume the waiting run.
- **Files and terminal.** One home for files, terminal and browser. The shell runs as Linux user
  `agent` in that user's home directory; uploads land in `~/Uploads`, outputs leave from `~/Outputs` through
  the existing staging and generated-file paths.
- **Approvals.** A cloud-host rank before the paired-device rank: the user takes over for
  passwords, two-factor codes, payments, purchases and CAPTCHA; the agent asks before submitting
  personal data, sending, posting, uploading user files, downloading from unknown sources,
  changing account settings or accepting terms; it acts without asking on reads, search,
  navigation and scrolling. Commands and file writes ask in Phase 0. User rules (act, act when
  told, ask, take over) can tighten the defaults and loosen only the ask class. A cheap-model
  review checks ask-class actions in unattended runs, which never get a pass on take-over steps.
- **Trust boundary.** Managed Cloud only: Local and BYOK plans have no sandboxes, and a BYOK model
  driving a managed computer would cross a boundary (`AGENTS.md` section 6).
- **Metering.** Machine seconds through the existing sandbox reservation and metering, reserved per
  wake; tokens per turn as today; a per-task cost line when CAP-085 lands.
- **Retention.** The live view is never recorded; step screenshots follow run-record retention.
  Deleting the agent kills the sandbox, deletes its snapshots and moves the thread to Recently
  deleted (`AGENTS.md` section 9).

## Status on 2026-12-12

Checked against `main`; every file path in this spec exists. All four branches named below
(`fin/dot-p0`, WP9a, WP9b and WP9c) reached main together in pull request 628, merged 2026-12-02.
Commit ids written before the history rewrite of 2026-12-22 no longer resolve, so this file names the
pull request instead.

- **Open, in this order:** (1) seeing the continuation, the view, the take-over prompt and the safety
  plane work in the running app: no record exists in `audit/ledger/verification-records.jsonl`, so
  the level reached is "tested"; (2) the computer page does not yet show the take-over prompt, the
  private credential form or the rules (the routes `computer/credential` and `computer/rules` exist,
  no component in `apps/web/features/agent-computer/` calls them); (3) the Phase 1 durability items
  (`wait_until`, follow-ups, Pause and the inbox) are owned by `docs/specs/agi-agents/README.md`
  Phase 2 and are not built; (4) Phases 3 to 5.
- **Closed since 2026-11-30:** deleting an agent, retiring it and erasing an account now destroy its
  homes (`destroyAgentHomesForAgent` and `destroyAgentHomesForUser` in
  `apps/web/lib/e2b/agent-home.ts`), so "Not built" item 2 below is
  done. The reclaim sweep stays hourly.
- **Release gate:** `computer.agent_home` (`apps/web/lib/feature-flags/cloud-computer.ts`) is by user
  override only, so no user has the computer. The open founder calls are in
  `audit/decisions/founder-actions.md`, "[Cloud computer agent]". Capability row: `CAP-106`.

## Phases

| Phase | Scope                                                                                                                                                                                                                    | Acceptance                                                                                                                                                                                                                                                                            |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | Web, and Desktop through the hosted web: agent home, executor, gate rank, agent page with view-only live view and Take over / Return, metering per wake, feature flag                                                    | "Open example.com and tell me the heading" changes the page live and answers; after Take over, typing and Return, the agent continues unprompted; signed in to a test site, the machine pauses after an hour and is still signed in on reopen; Usage shows machine seconds and tokens |
| 1     | Agent identity and work while away (web, Desktop, Mobile thread): presence, instructions, Pause, Resume, Delete and Restart dialogs, `wait_until`, agent-bound schedules, outputs shelf, push and email, snapshot backup | Every 5 minutes for 20 minutes append the UTC time to a file in the home, then message: with the tab closed, all five ticks arrive within a minute of time                                                                                                                            |
| 2     | Safety plane on all surfaces: rules, the take-over class, auto-review, the private credential form, browser URL blocklist and private-range egress deny, X display locked to the browser user                            | A seeded injection page asking to email a file produces an ask, not an action; a password field triggers a take-over; a "never purchase" rule blocks a checkout in an unattended run; each with a test that fails without the change                                                  |
| 3     | Browser quality: DOM-level steps, screen steps as fallback, file upload from Outputs                                                                                                                                     | A login-walled browse task completes with under half of Phase 0's screenshot tokens                                                                                                                                                                                                   |
| 4     | Channels and surfaces: Slack into the thread, voice, Chrome and VS Code thread views, CLI `agent status`, `wake` and `send`, mobile take-over; differences recorded in `audit/ledger/feature-surface-map.json`           | Each surface sends a message the agent acts on and sees the reply                                                                                                                                                                                                                     |
| 5     | Proactive read-only research, delegation to Code cloud sessions, WebRTC if measured latency needs it                                                                                                                     | One sourced suggestion a day from connected sources, using read tools only                                                                                                                                                                                                            |

## Phase 0 spike (2026-11-30): go

Thresholds were written before measuring. Measured with `@e2b/desktop` 2.5.0 on a 2 vCPU,
4 GiB template at 1280x800; every sandbox carried a spike label and a 15-minute timeout and was
killed after measuring.

| Check                                                            | Result                                                                                                                                                                                                                                                                                                                                                                          | Verdict       |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| Cold start to a visible browser (go at a median of 30 s or less) | Ten creates: 9.9 to 22.7 s, median 13.9 s                                                                                                                                                                                                                                                                                                                                       | Go            |
| Desktop and browser on 2 vCPU / 4 GiB                            | Two heavy pages open: 1.80 of 3.84 GiB used; screenshot 0.32 to 0.61 s                                                                                                                                                                                                                                                                                                          | Go            |
| Full pause and resume with everything running                    | Pause 0.35 s, connect 0.57 s, first command 0.53 s; display, desktop and browser still running                                                                                                                                                                                                                                                                                  | Go            |
| Tabs and cookies after resume                                    | Memory resume keeps all. Filesystem resume cold-boots (connect 3.0 s, desktop up 4.0 s) and restores all four tabs and both cookies once the last exit is marked clean                                                                                                                                                                                                          | Go            |
| Authenticated stream on a private sandbox                        | A private sandbox needs a traffic header a browser WebSocket cannot send, so it cannot be viewed directly. Phase 0 uses a public-traffic sandbox with VNC passwords made per open, delivered in an owner-only response to the page's VNC client and never in a URL                                                                                                              | Go (fallback) |
| View-only enforced by the server                                 | The SDK's view-only flag is client-side only. x11vnc with a view-only password left the pointer still; the full password moved it; a wrong one was refused. Only a pointer move was tested                                                                                                                                                                                      | Go            |
| Shell user cannot reach root or the browser user                 | Failed as first built: the image build re-adds the default user to sudo and leaves empty passwords. Fixed by a lockdown re-applied on every wake (locked passwords, no sudo membership, setuid removed from su, sudo, pkexec and others); after it, su and sudo are refused and the browser profile is unreadable. Verified after a fresh create, not after a filesystem resume | Go            |
| Durable sleep precision                                          | Not measured; Phase 1 owns it                                                                                                                                                                                                                                                                                                                                                   | n/a           |

## Security findings

- **Root through sudo: closed.** The template build gave the shell user a route to root; the
  wake-time lockdown above closes it. Re-verify after a filesystem resume.
- **Shared X display during Take over: closed on `fin/agents-wp9c`.** The SDK started Xvfb as the
  agent user with access control off, so the agent could read keystrokes the person typed while
  holding control. The wake now replaces it with a root-owned display that admits only cookie
  holders (root and `browser`); verified live after a create, a memory resume and a filesystem
  resume.
- **Cloud metadata reachable from the home: closed on `fin/agents-wp9c`.** E2B `denyOut` covering
  169.254.0.0/16 did not stop the agent user reaching 169.254.169.254 (it answered 401 and, with
  a token, listed `accessTokenHash`, `envID` and `instanceID`). An nftables rule keyed on the
  socket's user now refuses every user but root the metadata, loopback and private ranges.
- **Root through world-writable system paths: closed on `fin/agents-wp9c`.** The template left
  `/usr/local`, `/usr/local/bin` (ahead of `/usr/bin` on root's path), Python's site directory
  and the stream script root runs writable by every user. The wake removes world-write from
  system paths and moves agent-planted files aside; root's commands use absolute paths.
- **Public sandbox stream: accepted for Phase 0.** E2B forwards ports bound to localhost to the
  sandbox's public address, so any service in the box is reachable on a public-traffic sandbox.
  Nothing sensitive listens; the browser never gets a TCP debugging port; VNC passwords are eight
  characters, rotated on every open and on Return control.
- **Trifecta escalation skipped on screen steps: open for decision.** The cloud-host rank does not
  escalate screen steps when untrusted content and private data are both in context, because a
  screenshot is both and would escalate every click. On `fin/agents-wp9c` the page reading takes
  its place for screen steps (submits, sends, payments and account changes ask whatever the
  page says); typed text and navigation addresses can still carry data out when a page asks for it.
  Waiting on the founder.
- **Shared E2B team.** The team also holds other sandboxes. Until the reclaim exemption ships, a
  deployed reclaim job kills any paused agent home older than two hours.
- Environment variables do not survive a filesystem resume, so the executor passes the display on
  every command.

## Built, from branch `fin/dot-p0` (merged by pull request 628)

- The template definition, a template build script under `apps/web/scripts` on that branch
  (alias `agi-agent-home`, from E2B's `desktop` template, 2 vCPU / 4096 MiB), with the wake-time
  lockdown, the stream script and the clean-exit browser setting.
- The cloud-host gate rank before the paired-device rank. It fails closed; every gate
  caller states `cloudHostPresent`, and the tool loop passes `false` until the executor is wired, so
  behaviour is unchanged. It renumbers the published approval table and adds two "cloud computer"
  rows to the agent permissions page while the feature is off.
- The `agent_home` resource kind and metadata key, exempt from the age reclaim and the
  coldest-paused eviction; a home replaced by a newer one is reclaimed as an orphan, and one with no
  mapping is kept for re-adoption. Tests failed first.

Web type checking and the touched suites passed on the branch; the guard chain and suites outside
`apps/web` were not run there. Branch names above are history; the code is on main.

## Built from `fin/agents-wp9a` (AGI Agents WP9a, merged by pull request 628)

The cloud computer is the `computer` environment of an AGI agent: one home per person and agent.

- **Agent home** (`apps/web/lib/e2b/agent-home.ts`): create, connect and wake under the person's
  sandbox lock; a mapping that does not expire and re-adoption by metadata; `agi-desktop-up` as
  root on every wake; private ranges in E2B `denyOut` (which did not stop the metadata address;
  see Security findings); a plan sandbox slot checked at
  create; status, wake, sleep, recreate and `destroyAgentHome`. A home whose mapping is gone (as
  after account erasure) is reclaimed as an orphan; age never reclaims it.
- **Executor and request wiring** (`apps/web/lib/device-steps/cloud-host.ts`,
  `cloud-host-executor.ts`): the server declares the host only on the person's own conversation
  with an active agent whose environment is `computer`, with the flag and a Max or Ultra plan; the
  desktop declaration is dropped on that turn; steps run inline, one at a time in call order.
- **Control lock** (`apps/web/lib/e2b/agent-home-control.ts`): `{holder, epoch}`; no agent step
  while the person holds control; a result taken across a hand-over is discarded.
- **Live view credentials** (`apps/web/lib/e2b/agent-home-view.ts`) and routes under
  `/api/custom-agents/[id]/computer` (status and actions, `control`, `view`).
- **Metering and flag**: a 30-minute reservation per wake, a five-minute idle pause, an idle-paused
  interval settled at last activity plus the idle window; flag `computer.agent_home` by user
  override only (created off the first time an operator names an account), plus Max or Ultra.
- The template no longer appears among the Code runtimes.

To try it locally: set `AGI_E2B_AGENT_HOME_TEMPLATE=agi-agent-home`; name the account in the admin
flag overrides for `computer.agent_home`; give it a Max or Ultra plan; set an agent's `environment`
to `computer`; open that agent's thread.

## Built from `fin/agents-wp9b` (AGI Agents WP9b, merged by pull request 628)

- **The view** (`apps/web/features/agent-computer/`): a noVNC client (`@novnc/novnc` 1.7.0, MPL-2.0,
  unmodified and loaded in the browser only; the license is awaiting the owner's review), the
  controller (take over, return, close, `wake` every 30 seconds while the person holds control, a
  release that survives a closing page), the computer page at `/chat/computer/[agentId]` and the
  content of the AgentPanel's Computer tab (`agentComputerTab`, absent unless the agent's
  environment is `computer`). View passwords live in the connect call only: never in storage, the
  address, a log or state, and every open, take and return asks the server for a new one.
- **The continuation** (`apps/web/lib/agents/agent-continuation.ts`, the control route): taking over
  records the continuation as owed before the lock moves; the return that follows claims it
  atomically, so a return, a close and the sweep that race start one turn, and a return when nothing
  was taken over starts none. The turn is an ordinary one: it starts through the same function the
  paused-run resume route uses (`app/api/llm/v1/chat/completions/lib/agent-turn-start.ts`: gates,
  request processing, tool discovery, approval level, reservation, durable start), reads the whole
  thread as the page does (text, attachments, created files), and holds the plan's concurrent-turn
  slot until it ends. The model also reads a fixed automatic notice that is not saved as a message
  and not the person's words. The turn is started for the account the route or the sweep has already
  authenticated, so no credential has to survive a closing page. It stays owed when no turn could be
  started; the response names what happened (`none`, `started`, `resuming`, `not-started`) and the
  page shows it. A return to whoever already holds control leaves the epoch alone.
- **The control lease**: each `wake` the page sends renews a lease of three beats
  (`AGENT_COMPUTER_CONTROL_LEASE_MS` in the contract, which also owns the beat). The reclaim cron,
  which already sweeps agent homes (hourly, as the privacy and security pages state), returns control whose lease
  lapsed, pauses the computer and claims the owed continuation the same way a return does, and
  retries a continuation whose turn did not start. A person who closes the tab or loses the network
  therefore leaves the agent waiting at most one sweep plus the lease. The closing release sends the
  session cookie and the CSRF token, not an old sign-in token.
- **CSP**: `connect-src` allows the sandbox websocket origin (`wss://*.` plus the E2B domain the
  server already reads) on the `/chat` shell only, because a policy is fixed at document load and
  soft navigation keeps it.
- **Not seen working**: the first version of this section's claim, that Return resumes the run,
  rested on tests against a mock; the shared turn start, the continuation and the lease sweep have
  run only against mocks and an in-memory store too. A
  production build with noVNC's top-level await, the sandbox socket in a real browser, and the
  closed-tab release (whose headers may be up to 30 seconds old against a short-lived token) are
  unverified until the lead runs them.

## Built from `fin/agents-wp9c` (AGI Agents WP9c, the Phase 2 safety plane, merged by pull request 628)

Enforced, and described in `docs/security/security.md` section 1.1e:

- **In-home lockdown** (`apps/web/lib/e2b/agent-home-lockdown.ts`), installed and run as root by
  the server on every wake, which is refused when a check fails: egress deny for every user but
  root, the root-owned display locked to its cookie, a browser-only desktop with no panel or
  terminal, the system-path sweep, Chrome under a page probe with DevTools on a pipe, and
  Chrome's managed policy (URL blocklist; no password manager, card autofill, downloads, file chooser or printing).
- **Take-over class, rules and screen-step review** (`apps/web/lib/device-steps/cloud-host-safety.ts`,
  gate ranks 2 to 5): every click, drag, keystroke, typed text and navigation is read against
  the page in front and classed; passwords, codes, card fields, CAPTCHAs and a page holding a
  typed password hand over; submits, sends, payments, account changes and unreadable pages ask
  through the WP7 card, which shows the origin, the page's label and the form's destination;
  the executor re-reads the page before acting and binds an approval to its class.
- **The person's rules** (`user_agent_threads.computer_rules`, migration 0455, route
  `/api/custom-agents/[id]/computer/rules`), which only tighten; never refuses attended and
  unattended.
- **Private credential form** (route `/api/custom-agents/[id]/computer/credential`): GET returns
  the focused field and origin, POST `{ origin, value }` types it as root from a root-only file,
  only while the person holds control.
- **URL blocklist**: the navigate step refuses local, private, metadata and single-label
  addresses and the workspace's denied sites; Chrome's policy refuses local hosts and
  browser-internal pages.

Phase 2 acceptance at the test level: a seeded injection page's Send click asks, a password
field hands over, a "never purchase" rule refuses a checkout in an unattended run, the home
cannot reach the metadata address or an RFC 1918 address, and a blocklisted address is refused
(`tool-loop.cloud-host-safety.test.ts`, `agent-home-lockdown.e2b.live.test.ts`). Not yet seen in
the running app.

Not enforced: text the agent types into a page and the addresses it opens still leave without an ask (the trifecta decision below). Each risky screen step wakes the home twice (gate and executor), and each wake re-applies the lockdown in about 3 s (measured on a locked home). Not built in WP9c: a model review of screen steps (the spec's cheap-model review of ask-class
actions in unattended runs loosens the ask class, which is a founder decision); the
workspace's site rules for addresses typed into Chrome's own address bar; non-English labels.

## Not built

1. Seeing the continuation work in the running app (lead, at integration). Control stuck with the
   person after a crash or a lost network is returned by the lease sweep, not at once: the agent
   waits up to one sweep (an hour) plus the lease. A faster sweep needs the privacy and security
   pages' cron wording changed, with legal review, before the computer is turned on for users.
   The computer page does not yet show what WP9c added: the take-over prompt (a `progress-update`
   whose id starts `computer-takeover:`), the private credential form (GET then POST
   `/api/custom-agents/[id]/computer/credential`, showing the field and origin GET returns), and
   the rules (`/api/custom-agents/[id]/computer/rules`).
2. Done (see Status on 2026-12-12): `destroyAgentHome` is called when an agent is deleted and on
   account and workspace erasure. Not verified: a call when an agent merely leaves `computer`.
3. Phase 1 durability items, the Phase 2 items listed as not built under WP9c, then Phases 3 to 5.
4. Phase 0 acceptance checks 1, 3 and 4 from the assistant's thread (lead, at integration).

## Founder decisions

Taken as defaults for Phase 0 and reversible: E2B Desktop as the only host (alternatives were a
hosted-browser vendor beside E2B, or self-hosted machines); Managed Cloud models only; one machine
with two Linux users rather than two sandboxes; take-over for passwords, payments and CAPTCHA, with
no CAPTCHA-solving setting.

Waiting on the founder (`audit/decisions/founder-actions.md`, "[Cloud computer agent]"): the name;
which plans get it and how its usage shows; whether commands and file writes in the agent's own
home run without asking from Phase 2; skipping trifecta escalation on screen steps; retention of a
paused home after a downgrade (legal review of the policy text); SMS or iMessage (deferred); the
live `agi-agent-home` template; asking E2B for the paused-storage price, region and at-rest
encryption, which the US storage location in `docs/decisions/2026-09-04-region-neutral-data-residency.md`
depends on.
