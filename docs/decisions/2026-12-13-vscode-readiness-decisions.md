# VS Code readiness decisions of 2026-12-13

Status: Current
Owner: Platform lead
Last updated: 2026-12-13

Decisions the lead settled during the AGI Code readiness effort of 2026-12-13 (team board
`docs/work/vscode-readiness/README.md`, evidence in
`agiworkforce-archive/2026-12-13-vscode-readiness/`), from the recorded decisions, the leaders'
documented practice and independent review (AGENTS.md section 10). Each is founder-vetoable.
Models are described in words; the catalog owns their identifiers.

## E55 Developer approval modes are named Ask first, Edit and run, Plan, Bypass permissions

- **Decision.** `DEVELOPER_AGENT_MODE_LABELS` reads Plan, Ask first, Edit and run, Bypass
  permissions (`packages/contracts/local-runtime/src/developer-session.ts`). The model picker keeps
  Auto. AGI Code's edit-only posture stays "Edit automatically" (applies edits, asks before every
  command), so no two modes share a name and none is called Auto.
- **Basis.** E44 says the approvals control is not named Auto and the asking mode reads Ask first.
  "Edit automatically" was the first choice for `auto` but named a different, safer posture in
  AGI Code, so the mode that also runs commands classified safe says so.
- **Where.** The contract label (web Code follows), the AGI Code mode menu, palette and settings.

## E56 Agent commands read the home folder, and Auto asks for outside and secret reads

- **Decision.** `run_command` runs under the full-read profile with the credential deny list, as
  the 2026-10 wire-or-cut decision "The profile a command runs under" required. It ships only
  together with two ask rules in Edit and run: a command naming a path outside the workspace roots
  asks, and a command naming a file that may hold secrets asks; these answers are one-time and a
  session approval cannot give them. Each command's scratch lives under the user cache folder,
  readable and writable only by that command; stale scratch is swept after a day.
- **Basis.** Without the full-read profile no toolchain installed under the home folder could start
  (npm via nvm, cargo, pyenv). Without the ask rules the widening would let Auto read outside the
  workspace silently. The leaders' sandboxes also read broadly and confine writes.

## E57 A turn's changes and its restore cover only what its own tools wrote

- **Decision.** "N files changed", Review changes and Restore code attribute files to the turn whose
  tools wrote them. Restore offers three groups: written by this chat (restored); changed while a
  command turn ran (shown, ticked by default, each untickable); changed after the turn or by another
  chat (shown, unticked, restored only when ticked). Review changes opens VS Code's multi-file diff.
- **Basis.** Two chats in one folder each counted and could restore the other's file, and the old
  rewind reverted later user edits. The leader's checkpoints track the session's own edits.

## E58 The panel shows the account that runs and bills the chat

- **Decision.** When the editor's own session and the CLI's are different accounts, the header and
  Account & Usage show the CLI account, which runs and bills turns. One notice per window offers
  "Use B everywhere" and "Sign chats in as A". Turns are not blocked. Until the person chooses, what
  belongs to the editor's account stays out of turns: the project applied in the workspace, its
  instructions and that account's memory, on Cloud, Local and own-key turns alike. The composer
  shows the project as paused with the reason, its detail says it is applied here but paused,
  applying a project gives the same reason with the two choices, and a typed "remember" or "forget"
  does not run (added 2026-12-20). The same holds until the first comparison for an editor session
  has been made, so a turn sent before the agent answers carries nothing; a turn waits at most three
  seconds for the comparison and then goes by what is known. What is known can be out of date: after
  the agent's account is changed outside the editor, turns still carry the project until a
  comparison succeeds again, so a late comparison costs the turn that waited for it and a failing
  one every turn until one succeeds. A settled comparison is kept with its session across window
  reloads. An agent that cannot say who it is (too old to report its account, or signed in with its
  cloud off) is not waited for: with no mismatch seen in that session, turns carry the project.
- **A chat apart from the account (added 2026-12-25).** A chat keeps which account it goes on in, and
  what that account last said of it: that it shows the chat, in which project, or that it does not. A
  turn names the conversation, which is how the server adds the project's instructions and files,
  only when the account keeps it in the project the turn asks for. The editor gives the runtime the
  instructions with every project it names, read again from the account at most every 30 seconds,
  and the runtime adds them to each request that names no conversation, also when the server refuses
  the one it named: a chat it does not know, or a project that is archived or deleted. A runtime of
  before this (0.0.1) gets them in the message text instead, so the person's message in the account
  begins with them. The project strip then says "Instructions only" with the reason, one of
  four: the account does not show the chat, keeps it elsewhere, did not take it, or has no such
  project to work with. One notice after the answer says it, and offers "Continue in a copy" for the
  first two, where a copy helps. The copy is a new chat of the account that runs it, and in its
  project. A chat begun in one account is not saved to another without that choice, even if it never
  reached the first; a chat deleted in the account is not made again; and a chat that somebody moved
  to another project, or took out of one, is not moved back. A chat that this device put in its
  project follows the project the person applies next.
  An account that stops showing a chat, as while another workspace is active, does not undo what it
  said of the project before. A refused project or chat is asked for again when the chat is opened,
  and with the first message sent a minute or more after the refusal, so a restored project comes
  back by itself; a deleted one does not and is not asked for. An editor that sends a project
  without the instructions field does not know these reasons, so with an archived or deleted project
  its turn fails with the server's. A chat the account no longer shows goes on without the project
  there too, because it would otherwise fail for good.
- **Basis.** Showing one account while another is billed misleads; the agent's account is the
  source of truth for chats. A project applied under one account is not another account's choice,
  the rule sign-in and sign-out already follow, so it must not reach turns the other account runs.
  Making a chat of one account again in another would copy its history there without being asked.

## E59 Stop holds queued follow-ups

- **Decision.** Stop ends the turn and does not send queued follow-ups; their text returns to the
  composer with "Stopped. N queued message(s) were not sent." A turn that ends normally still drains
  the queue. After Stop, a background command the turn started is named with Stop it and Keep
  running.
- **Basis.** A user who presses Stop expects the agent to stop.

## E60 AGI Code text, context and code-block presentation

- **Decision.** (1) Body text follows the editor size with a floor of 14 px and captions 13 px
  (option B of VSCODE-TEXT-SIZE-FOLLOWS-EDITOR-01). (2) The context indicator appears from 75% as a
  compact percentage whose accessible name carries the token counts. (3) Code blocks get a header row
  with the language and Copy, Explain and Apply, with no empty band. (4) One settings gear: VS Code's
  view-title gear and Settings in More.
- **Basis.** The founder's 14 px body rule at the default size while honouring the user's setting;
  the leaders' presentation of context and code blocks.

## E61 Open Chat keeps Cmd/Ctrl+Shift+A and gains Cmd/Ctrl+Esc

- **Decision.** Cmd/Ctrl+Shift+A opens AGI Code except where VS Code needs it (accessibility mode,
  the terminal, the browser editor, and once the user has used VS Code's Agents window).
  Cmd/Ctrl+Esc is a second Open Chat binding.
- **Basis.** Keeps documented muscle memory without overriding VS Code's own features; Cmd+Esc is
  the leader's convention and free in VS Code 1.150's defaults.

## E62 The coding agent's skill index is budgeted; catalog defaults wait on a coding-surface field

- **Decision.** The CLI's prompt lists each skill as its name and a one-line hint within about 2,000
  tokens, project and user skills first; any skill still loads by name. The server reports how each
  skill was installed (`installedBy`). Filtering account catalog defaults out of coding sessions
  waits on a catalog field for coding-surface defaults (SKILLS-CODING-SURFACE-DEFAULTS-01), because
  filtering without it dropped coding skills.
- **Basis.** The full catalog put about 8,600 tokens of skill text into every turn; the budgeted
  index cut a one-word turn from 29,570 to 17,805 prompt tokens with more tools declared.

## E63 VS Code turns stay labelled cli until the server offers the vscode surface coding tools

- **Decision.** The per-connection `vscode` surface label is built but not sent; a test pins `cli`.
- **Basis.** Sending `vscode` made the gateway offer no coding tools (seen 2026-12-13 and reverted).
  CLI-SURFACE-LABEL-VSCODE-01 tracks the server change.
