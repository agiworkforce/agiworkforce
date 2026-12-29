# agent-exec log (VS Code readiness)

Status: In progress (temporary operational work; the lead moves findings to their owners)
Owner: agent-exec
Started: 2026-12-13

Evidence lives outside the repository under `~/agi-qa/evidence/vscode-team/agent-exec*/`.
Test account: `lane-desktop`. Fixture: `~/agi-qa/vscode-team/workspaces/agent-exec/shopcart`.

## Findings

### CLI-COMMAND-PROFILE-NOT-WIRED-01 (High), with release gate G1

- UI steps (lead, 2026-12-13): Auto mode, the smallest Claude model, shopcart. The prompt asked to fix SAVE10
  and run `npm test`. The edit landed; `npm test` printed `env: npm: No such file or directory`
  and exited 127.
- Expected: `npm test` runs the project's tests (nvm-installed npm on PATH).
- Actual: PATH still held the nvm folder, but no program under the home folder could be read or
  started inside the sandbox. Probe through `agi sandbox`: the nvm entry is in PATH,
  `node --version` by absolute path runs, `ls ~/.nvm/.../bin/npm` gives `Operation not permitted`,
  and `command -v npm` finds nothing. The lead's first reading (the CLI lost or replaced PATH)
  was wrong. The shell snapshot's PATH was correct.
- Root cause: `apps/cli/src/sandbox.rs` `command_profile` built `wrap::seatbelt_profile`, which
  reads only system folders and the workspace. `docs/decisions/wire-or-cut.md` ("The profile a
  command runs under", decision Wire) requires `full_read::command_seatbelt_profile`, which reads
  everywhere except the credential locations and keeps the manager's write policy. That function
  had no callers since the 2026-10-15 merge. Linux had the same gap: `bubblewrap_policy_prefix`
  used `BubblewrapReadScope::Workspace`, while the decision row says it reads everywhere.
- Fix (one unit, release gate G1):
  1. `command_profile` uses `command_seatbelt_profile` with `credential_locations()` (the MCP
     server set: home credential paths and the CLI home's secret entries) plus the shared
     temporary folders (`/tmp`, `/private/tmp`, `$TMPDIR`). The command's own scratch, workspace
     and roots are reopened, so another session's scratch files stay private, as bubblewrap's
     empty `/tmp` keeps them on Linux. The snapshot allow and the session browser's rules
     follow the denials.
  2. `bubblewrap_policy_prefix` uses `ReadScope::Full` with `credential_locations()`.
  3. `features/exec/tools/bash/mod.rs`: a command that would otherwise run unasked asks when it
     names a path outside the workspace (`paths_outside_the_workspace`; system folders exempt).
  4. It also asks when an operand names a credential file, inside or outside the workspace,
     through links and case folding (`sensitive_operands`). Requested by integrations-sec.
     The approval card says why.
- Tests (`cargo test -p agiworkforce-cli --lib`): the nvm-style home tool starts, and `~/.ssh`,
  `~/.aws`, the Chrome cookie store and the CLI home `auth.json` are refused under ReadOnly and
  WorkspaceWrite (a child process with its own HOME, asserted to have run). Profile ordering
  test. Outside-path and sensitive-operand detection, and that each asks. Three tests that
  asserted narrow reads now assert the decision.
- Verification level: tested (macOS); Linux statically checked. VS Code replay: pending.
- Temporary files (lead's five checks, `agi sandbox` with the normal macOS `TMPDIR`, debug CLI
  04:12 compared with release CLI 03:25, output in
  `~/agi-qa/evidence/vscode-team/agent-exec-tmp-checks.txt`):
  1. `TMPDIR` is the command's own `agi-sandbox-scratch-*` folder on both builds.
  2. `mktemp` then reading the file back works on both builds.
  3. node `fs.mkdtempSync(os.tmpdir())` write and read: works on the new build. The old build
     had no node (`node: command not found`, the defect itself).
  4. python3 `tempfile.NamedTemporaryFile` works on both builds.
  5. `sort -T /tmp` works on both. Writing `/tmp/x` fails on both with `Operation not
permitted`, which is not silent, and the tool result now adds the sandbox note (below).
     Writes were scratch-only before this change too.
     Found on the way: the first new build (03:45) broke `mktemp` and Apple's xcrun shims (git,
     python3), which said "couldn't create cache file .../T/xcrun_db". libc finds the per-user
     temporary folder (`DARWIN_USER_TEMP_DIR`) through the `/var` link, and falls back to `TMPDIR`
     only when it cannot read that link. The narrow profile hid `/var` unless the network was open
     or no developer folder existed, and the command profile now keeps the same rule. Residual,
     unchanged by this work: with the network open, the dirhelper service and the `/var` link are
     reachable, so `mktemp` without `-p` aims at the unwritable per-user folder, as it did before.
- Sandbox refusal note (integrations-sec follow-up a): when a sandboxed command's stderr has
  `Operation not permitted`, the run_command result ends with a note. It says the refusal came
  from AGI's sandbox, not an OS permission, that no system setting should change, and not to
  suggest Full Disk Access. Before this, the model told the user to grant Full Disk Access.
- Secret-read card (follow-up b): a Safe command naming a credential file rates Medium, not Low,
  and never offers Always allow (`tui/approval_broker.rs` `risk()`, `saving_always_allow`).
- Linux: statically checked only. No Linux host was available, so the Linux-only code and tests
  (`cfg(target_os = "linux")`) were neither compiled nor run. They need a Linux CI run.
- integrations-sec canary replay on the 03:45 build, real VS Code, Auto mode: PASS on four
  cases (an outside read asks, then reads; an `~/.oci` read asks, then the sandbox refuses; a
  link to `.env` asks; `head package.json` does not ask). Their evidence is g1-01 to g1-04.
- VS Code replay (2026-12-13 10:17 UTC; VS Code 1.150 dev host, CLI 0.0.11 debug build from
  04:12 local, profile `agent-exec` signed in as `lane-desktop`, the smallest Claude model, Auto; load
  average 42/254/480 from other sessions' builds). The agent fixed `src/pricing.js` (`/ 10` to
  `/ 100`, checked with `git diff`) and ran `npm test` after one approval: exit code 1,
  5 passed, 2 failed. The failures are the fixture's other planted defects. Running `npm test`
  on disk gives the same counts (7/5/2). First approval card after 36 s; the turn took 48 s.
  Evidence: `~/agi-qa/evidence/vscode-team/agent-exec/e1-run1.log`, `e1-t1.json`,
  `e1-t1-card-1.png`, `e1-t1-done.png`. Verification level: seen working.

### VSCODE-APPROVAL-CLICK-LOST-01 (not a product defect; harness)

- Lead's observation: "Approve…" was clicked every 2 s for 17 s and the card stayed.
- Replay: clicking `button[data-decision="once"]` inside the card resolves it on the first
  click. The card turns into "Allowed once." and the command runs. This happened for three
  cards in `e1-run1.log`, including one reaching outside the workspace.
- Cause: the lead's turn script matched `getByRole('button', { name: /^(Allow|Approve|Allow once|Run)/ }).first()`.
  The Activity rows above the card ("Run Command npm test …") are buttons whose names start
  with "Run", and they come first in document order. The script expanded the activity row,
  which matches the screenshot `turn-03-approval.png`, not the card. Confirming DOM listing:
  `e1-review.log`, line "lead-harness regex matches".
- Card wording, verified: `npm test; echo "EXIT_CODE=$?"` is "Medium risk · Cannot be undone ·
  Filesystem: effect not known". That is correct, since a package script can write anything.
  The lead's read-only follow-up command started with `export PATH=…`, which the effect
  table does not model, so the whole line was rated unknown. After the sandbox fix the agent
  no longer has a reason to run it.

### Model copies `<turn_context>` into a command (finding for the web gateway owner)

- Replay turn 2 (`e1-run1.log` 10:18:06): the user asked to run exactly `ls ../`. The model's
  first tool call was `ls ../<turn_context>`. The model said it had "accidentally pasted extra
  text", then ran `ls ../` correctly.
- Likely cause, read only: `apps/web/app/api/llm/v1/chat/completions/lib/canonical-request.ts`
  `withTurnContext` appends the turn context as a second text part of the user's message.
  A translator that joins text parts with no separator (the case
  `splitTrailingTurnContext` in `packages/ai/provider-protocol/src/turn-context.ts` describes)
  puts `<turn_context>` directly after the user's last word. Owner: web chat-completions route,
  not this lane. Not fixed here. Proposed row: WEB-TURN-CONTEXT-GLUED-TO-PROMPT-01, Medium.

### E1 accept and reject in Ask mode (seen working; no defect)

- Replay at 10:36 UTC, Ask mode, Haiku, debug CLI 04:29, fresh shopcart
  (`~/agi-qa/evidence/vscode-team/agent-exec/e1-reject.log`, `e1x-t1..t3.json`, card screenshots).
- Turn 1 asked for two fixes. Each edit came as its own card ("Allow this edit? Medium risk ·
  Cannot be undone", the diff, Review change, Approve once, Approve file edits for session,
  Always allow, Deny, Abort turn). Approved `src/cart.js`, denied `config/regions.json`. On
  disk: only `src/cart.js` changed (`git status`, `git diff`).
- Turn 2 ran `npm test` with no card in Ask mode. That comes from the CLI's default rules file
  (`<cli home>/rules/default.rules` allows `npm test`, `cat`, `ls`, `grep`, `find` and others),
  so Ask mode asks only for commands outside those rules. This matches the open row
  CLI-EDIT-RISK-IGNORES-CHECKPOINTS-01. Whether Ask should ignore the default allow rules is a
  product decision; left as is. The G1 rules ask even when such an allow rule matches,
  because they raise `asks` before an allow rule can waive confirmation. integrations-sec's
  canary confirmed `cat` of an outside path still asked.
- Turn 3 ("fix the remaining failing test"): the agent proposed a different edit
  (`src/pricing.js`), which was denied. It did not try `config/regions.json` again on its own
  and said "I won't retry either edit unless you approve them". After three turns,
  `config/regions.json` was still unchanged on disk. The rejected change stayed rejected.
- Not yet driven: hunk-level accept and reject in the diff editor (`acceptDiff`, `rejectDiff`,
  the CodeLens), and the batch and restore rows (E8). They belong to the code-block "Apply"
  flow (`diffDecorationProvider.ts`), not to agent edit approvals.

### Fixes done for teammates' findings (my files), each with tests

- VSCODE-COMPOSER-EFFORT-DROPPED-01 (integrations-sec): `EffortSchema` takes the full ladder.
  Seen working by integrations-sec; the server log shows `requestedEffort: "xhigh"`.
- VSCODE-STALE-ATTACHED-FILE-01 (High, workspace-context): a file changed since it was
  attached is attached again and marked `updated="true"` (`agent/mod.rs`). Seen working by
  workspace-context (the answer changed to 35 after the edit on disk).
- VSCODE-NESTED-INSTRUCTIONS-NOT-LOADED-01 (workspace-context): instruction files below the
  root are delivered once per file through `activate_rules_for_paths`, which covers
  attachments, file tools, command paths and paths named in the prompt. Tested; replay pending
  with workspace-context.
- VSCODE-MCP-FIRST-TURN-MISSING-TOOLS-01 (integrations-sec): a turn waits, bounded, for its
  thread's MCP reload (`McpReloadTickets::wait_settled`). Seen working by integrations-sec
  (SUM: 42 on the first turn).
- VSCODE-MCP-WAIT-SILENT-01: a "Connecting MCP servers…" progress row while the turn waits.
- VSCODE-PICKER-WAITS-FOR-RUNTIME-01: the model sheet opens within 1.5 s and refreshes when the
  local models arrive. ui-shell made the webview honour `refresh`.
- VSCODE-MULTIROOT-STARTUP-PICKER-01 (workspace-context): background local model discovery
  never prompts for a folder.
- VSCODE-EDITOR-TAB-NAME-01 (ui-shell): tabs are named "AGI Code N", and a saved "AGI Chat N"
  tab restores with its conversation. Seen working by ui-shell.
- Mode label and picker (ui-shell, E44): Actions shows "Mode: Edit automatically"; the palette
  picker offers Edit automatically through the chat's own setMode. Seen working (picker) by
  ui-shell.
- VSCODE-STATUS-CLI-UNREACHABLE-01, VSCODE-USAGE-HISTORY-TOTAL-NULL-01,
  VSCODE-SIGNOUT-CLI-FAILURE-FEEDBACK-01 (acct-billing): Session Status uses the editor's
  sign-in and email, usage rows never print "null", and sign-out warns when the CLI could not
  be reached.
- Webview CSP warning (integrations-sec): html is set before options in the sidebar and the
  editor panel.
- Secret-read card Medium with no Always allow; the sandbox refusal note and the hidden
  credential note in command results; `touch` classified as a write.

### E8 rows fixed in code (tested; runtime replay pending)

- VSCODE-COMMAND-PALETTE-SESSION-TARGET-01: compact, status and export act on the focused
  editor chat, then the active one, then the sidebar (`commandSetup.ts` `chatTarget`).
- VSCODE-GIT-COMMIT-SCOPE-CONFIRMATION-01: Git Commit lists the tracked files it will commit
  in a modal and asks first. Untracked files are left out, git is refused in an untrusted
  workspace on both paths, and nothing happens on a clean tree (`trackedChangesToCommit`,
  `gitCommitScope.test.ts`).
- VSCODE-CLOUD-HANDOFF-RETRY-ID-01 and VSCODE-CLOUD-TURN-TIMEOUT-RECOVERY-01: a retry within
  15 minutes for the same repository, branch and goal reuses the session `requestId` and the
  turn idempotency key (the server deduplicates by `requestId`). A timeout, a network loss or
  a 409 on the task step says the session may still be working and offers Open session,
  instead of "another device already answered this one" (`continueInCloud.test.ts`). No live
  cloud run (spend allowance none).
- VSCODE-APPLY-CODE-STALE-RANGES-01: pending and rejected code-block proposals now move with
  edits to their file (`onDidChangeTextDocument` → `sessionAfterChange`). A proposal an edit
  overlaps keeps its range, and the stale check then refuses it. An insertion point takes the
  new document version when an edit elsewhere moves it. Accepting one proposal no longer makes
  the proposals below it stale (`diffRangeTracking.test.ts`).
- VSCODE-RESTORE-REJECTED-DIFF-BATCH-01: rejections accumulate (newest 50), and Restore Rejected
  Diffs brings back all of them.
- VSCODE-BATCH-DIFF-CODELENS-UNREACHABLE-01: `proposeDiff` carries the reply's key (ui-shell's
  webview change) and the host gives proposals from one reply one `batchId`, so the batch
  CodeLens can appear.

### VSCODE-UNSENT-MESSAGE-LOST-ON-CLOSE-01 (Medium; from code, runtime replay pending)

- Source: ui-shell saw a message vanish after closing VS Code while it said "Sending". They
  later withdrew the observation as unclean. The code shows the gap regardless: the webview
  clears its draft on send, and the host keeps the text only in memory until the runtime
  accepts the turn, which a cold runtime start can delay by many seconds.
- Fix: `ChatStateManager` keeps the sent text in workspace state, keyed per chat (the sidebar
  or each editor tab's restore key), until `startTurn` is accepted. The next window's `ready`
  puts it back in the composer with a notice, once, and only within 24 hours.
  Tests in `chatStateManager.test.ts` cover a never-accepted send coming back exactly once,
  and an accepted send not coming back.

### CLI-EXEC-WAITS-ON-OPEN-STDIN-01 (Low; for cli-engineer, not fixed here)

- `agi exec -m <model> "<prompt>"` started with an open, non-terminal stdin that never closes
  (here a tool's pipe) waited 180 s with no output and no message, until the timeout killed
  it. With `</dev/null` the same command answered in 2 s. Cause: `apps/cli/src/lib.rs`
  `read_piped_stdin` reads stdin to the end whenever it is not a terminal, even when a prompt
  argument was given. Codex reads stdin only for `-` or when no prompt is given. Evidence:
  `~/agi-qa/evidence/vscode-team/agent-exec/e8-cli-exec.txt`.

### E3 terminal (replay 10:55 UTC, Auto, Haiku, `e3-terminal.log`, `e3-terminal.json`, screenshots `e3-*`)

- Failing command: `node -e "process.exit(3)"` was reported as exit 3. The agent wraps commands
  in `; echo "EXIT_CODE=$?"` and explains that the tool's "Exit code: 0" is the wrapper's.
  Correct, if noisy.
- Large output: 20,000 lines are cut to the first 30 and last 30, with the omitted count and the
  full output saved outside the workspace. The model reported first and last line and the cut
  honestly.
- Interactive prompt: `read` gets end of input (stdin is /dev/null), and the model said nothing
  could be typed. There is no way to answer a prompt in a foreground command. Background
  commands take input through `command_output`, not driven here.
- Lint and build: `npm run lint` exits 1 with D5 (`src/utils/format.js:3 var`) and
  `npm run build` exits 0, both reported correctly.
- Approval cards: commands rated by shape ("touches no files", "effect not known"), `sleep`
  rated "Can be undone". The command card's Activity row is a button whose name starts with
  "Run", which is what the lead's earlier harness clicked (confirmed from the DOM).

### VSCODE-STOP-LEAVES-BACKGROUND-COMMANDS-01 (High; fixed in the extension, seen working 15:14 UTC)

- Steps: ask "Run exactly: sleep 45 && echo AGI_SLEEP_DONE and wait for it to finish", approve,
  click Stop 2 s after the command starts.
- Expected: Stop ends the work the reply started, or says plainly what is still running.
- Actual: the model had used `run_command` with `run_in_background: true` (session file
  `cli-home/managed_sessions/843639dc….jsonl`). After Stop the UI said "Response stopped", but
  `sleep 45` (pid 99174) was still running 4 s later and finished. The next turn read
  "AGI_SLEEP_DONE" with `command_output`. Nothing told the user.
- Root cause: `turn/interrupt` (`developer_host.rs` `interrupt_turn`) ends the turn's process
  tree owner. Background shells belong to the session's terminals and outlive the turn by
  design.
- Fix (`ChatStateManager._offerToStopBackgroundCommands`): after a successful interrupt the
  host lists the chat's background commands. When any are running it warns, naming them, with
  Stop it / Keep running; Stop it calls `backgroundCommand/stop` for each. It is a choice
  because background commands are started on purpose (dev servers, watchers). Killing them
  always on Stop would be a product decision. Test in `chatStateManager.test.ts`.

### CLI-STOPPED-MARKER-READ-AS-OWN-01 (Medium; fixed in the CLI)

- The CLI closes a stopped reply with `[stopped]` in the assistant's own message, so history stays
  well formed (`agent/chat.rs` `finalize_cancelled_turn`). Haiku then believed it had written
  it, and apologised in the next turn ("I wrote "[stopped]"… I hadn't waited, and I didn't
  stop it").
- Fix: before the next prompt the session adds one system note saying the marker was added by
  AGI, not written by the model, and that a background command may still be running
  (`note_stopped_reply`, `STOPPED_TURN_NOTE`). Clients that parse the marker
  (`splitStoppedMarker`) are unaffected. Test in `agent/chat.rs`.

### CLI-EDIT-RISK-IGNORES-CHECKPOINTS-01 (Low; fixed in the CLI)

- A turn whose start was checkpointed now uses `restorable_approval_callback`. A file write,
  edit or patch whose every path is inside the checkpointed workspace, and not under `.git`,
  reports `reversible: true`, so its card says "Can be undone" (Restore code puts it back).
  Commands are unchanged. Test `an_edit_inside_a_checkpointed_folder_is_restorable_and_nothing_else_is`.

### E2 code review of uncommitted, staged and branch changes (implemented, tested)

- Before, "Code Review" reviewed only the active file or selection, and said "No active
  editor" without a file. Now `agi-workforce.reviewChanges` ("AGI Code: Review Changes…",
  contributes entry by ui-shell) offers Uncommitted changes, Staged changes, and This branch
  against the default branch. The same picker appears from Code Review when no file is open.
  It runs in the chat as a read-only review prompt (`buildChangeReviewPrompt`,
  `changeReview.test.ts`).

### Requests done for teammates (continued)

- G4 (integrations-sec): `readMcpApproval`, `grantMcpApproval` (with the stale mapping) and
  `offers('mcpApproval')` in `localRuntimeClient.ts`. Tests in `localRuntimeClient.test.ts`.
- VSCODE-SIGNIN-SIDEBAR-NO-PROGRESS-01 (acct-billing): `signInPending` posted on every change
  and on ready, and `cancelSignIn` handled.
- U2 palette (ui-shell): no "developer session" wording in the empty-chat notices. Clear
  Context confirms in the status bar. Mode cycling goes through the chat's own setMode, so
  Bypass consent still fires.

### E4 cancel, continue and queue (replay 11:43 UTC, Auto, default model, `e4-cancel.log`)

- Cancel stops edits: asked for 15 files, one write each, and clicked Stop at the third file.
  15 s later there were still 3 files on disk, and the Stop button was gone. Seen working.
- Continue after Stop: "continue where you stopped, only the next two" created
  `note-4.txt` and `note-5.txt` and nothing more (checked on disk). Seen working.
- Queue: a follow-up sent while `sleep 12` ran showed "Queued for the next turn (1 waiting)"
  and was answered after the first turn (FIRST_DONE came before 42 in the transcript). Seen
  working.
- Harness note: the model picker row for Haiku was not found within 1 s in this run, so the
  default model was used. It does not change the results above.

### Follow-ups from the mid-run review (done)

- G1 cards could be answered unseen: the extension auto-answers later requests of the same
  tool kind after "Approve shell commands for session" (`ChatStateManager` `_sessionApprovals`,
  `approval_requested`). A read past the workspace or of a credential file is now a one-time
  decision (`requiring_explicit_decision()` in `bash/mod.rs`). The host then offers no
  session or Always allow and never auto-answers it. Test
  `a_secret_read_is_never_offered_always_allow` asserts it for both rules.
- Unsent message: forgotten on every outcome (answered, refused with a visible error, stopped,
  steered, New Chat), not only on acceptance. Tests cover failure and Stop.
- Refusal note: added only when the command failed. It now says the sandbox is the likely
  cause "if" the path is outside the workspace or a credential location, so a real macOS
  privacy denial is not argued away.
- Stopped note: looks back past system messages, so a refreshed attachment or instruction
  message does not hide the stopped reply.
- Picker: the first sheet no longer waits for the provider-key lookup on own-key or blocked
  plans. That lookup also goes through the runtime and now arrives with the refresh.
- `powershell_tool.rs` test `powershell_interpreter_cannot_read_outside_its_workspace` asserted
  the old narrow read. Its private file now sits in another session's `/tmp` folder, which
  the command profile still hides on both systems.

### Residuals and proposed rows (lead decides)

- DESKTOP-SHELL-SANDBOX-NARROW-READ-01 (High, desktop-engineer): the Electron desktop's
  Seatbelt profile (`apps/desktop/electron/runtime/shellSandbox.ts`, `seatbeltProfile`) reads
  only system folders and the roots, so desktop commands hit the same nvm, cargo and pyenv
  failure. Not changed here (not my lane). Fix it the same way as `command_profile`, keeping
  the credential list in the local-runtime contract.
- CLI-COMMAND-CACHE-WRITES-01 (Low): `run_command` sets no cache variables, so with the network
  approved a dependency install that writes `~/.npm`, `~/.cargo/registry` or the pip cache
  will be refused. A no-dependency `npm install` passed (exit 0). MCP servers already get
  `with_cache_env`.
- Docs for the lead: `docs/security/security.md` 1.6b should say that agent commands read the
  whole machine except the credential locations and the shared temporary folders (outside the
  command's own scratch, workspace and roots), and write only the manager's roots and scratch.
  It should also say the CLI asks before a command that names a path outside the workspace or
  a credential file. The Desktop and VS Code pages in `knowledge-base/30-surfaces/` should say
  the same about the agent's terminal.

## Evidence lines (for the lead's `pnpm evidence:record`)

All on 2026-12-13, VS Code 1.150 dev host, extension dev bundle from the tree, CLI 0.0.11 debug
build from the tree, profile `agent-exec` signed in as `lane-desktop`, model the smallest Claude model
unless noted. Evidence under `~/agi-qa/evidence/vscode-team/agent-exec/`.

| Id                                                                                                                       | Surface      | Method                                                 | Outcome                             | Evidence                                                 |
| ------------------------------------------------------------------------------------------------------------------------ | ------------ | ------------------------------------------------------ | ----------------------------------- | -------------------------------------------------------- |
| CLI-COMMAND-PROFILE-NOT-WIRED-01                                                                                         | vscode + cli | runtime                                                | pass                                | `e1-run1.log`, `e1-t1.json`, `agent-exec-tmp-checks.txt` |
| CLI-COMMAND-PROFILE-NOT-WIRED-01 (Linux)                                                                                 | cli          | static                                                 | partial (Linux not compiled or run) | `apps/cli/src/sandbox.rs` `bubblewrap_policy_prefix`     |
| G1 outside and secret reads ask                                                                                          | vscode + cli | runtime (integrations-sec canary on 03:45) + automated | pass                                | integrations-sec g1-01..04; `bash/mod.rs` tests          |
| VSCODE-APPROVAL-CLICK-LOST-01                                                                                            | vscode       | runtime                                                | pass (harness artifact)             | `e1-run1.log`, `e3-terminal.log` (DOM order)             |
| E1 accept and reject, rejected stays rejected                                                                            | vscode       | runtime                                                | pass                                | `e1-reject.log`, `e1x-t1..t3.json`                       |
| E3 exit code, large output, interactive, lint and build                                                                  | vscode       | runtime                                                | pass                                | `e3-terminal.log`, `e3-terminal.json`                    |
| VSCODE-STOP-LEAVES-BACKGROUND-COMMANDS-01                                                                                | vscode       | runtime (defect) + automated (fix)                     | fail before, fixed in code          | `e3-terminal.log` 10:56–10:57, session `843639dc…`       |
| CLI-STOPPED-MARKER-READ-AS-OWN-01                                                                                        | cli          | runtime (defect) + automated (fix)                     | fixed in code                       | same session file                                        |
| E4 cancel stops edits, continue, queue                                                                                   | vscode       | runtime                                                | pass                                | `e4-cancel.log`, `e4-*.png`                              |
| VSCODE-STALE-ATTACHED-FILE-01                                                                                            | vscode + cli | runtime (workspace-context)                            | pass                                | workspace-context session 21ba4218                       |
| VSCODE-MCP-FIRST-TURN-MISSING-TOOLS-01                                                                                   | vscode + cli | runtime (integrations-sec)                             | pass                                | integrations-sec i3-07                                   |
| VSCODE-COMPOSER-EFFORT-DROPPED-01                                                                                        | vscode       | runtime (integrations-sec)                             | pass                                | server log request agi.cli.chat.bc85b616…                |
| VSCODE-EDITOR-TAB-NAME-01                                                                                                | vscode       | runtime (ui-shell)                                     | pass                                | ui-shell replay1-dark-300.json                           |
| VSCODE-SIGNIN-SIDEBAR-NO-PROGRESS-01, VSCODE-STATUS-CLI-UNREACHABLE-01                                                   | vscode       | runtime (acct-billing)                                 | pass                                | acct-billing 11:38 and 11:43                             |
| E8 rows (palette target, commit scope, cloud retry and timeout, apply ranges, rejected batch, batch CodeLens, edit risk) | vscode / cli | automated                                              | pass                                | tests named in the findings above                        |

### E5 concurrent conversations (replay 12:11 UTC, sidebar and editor tab, Haiku, `e5-concurrent.log`, `e5-done.png`)

- The sidebar was asked to create `alpha.txt` (ALPHA) and say BLUE. The editor tab, at the
  same time, was asked to create `beta.txt` (BETA) and say GREEN. Each file holds exactly its
  word on disk, and each chat said only its own codeword and named only its own file. Context
  and output stayed separate, with no overwrites. Seen working.
- Defect found: both replies end with "2 files changed · Review changes", although each chat
  wrote one file. VSCODE-CONCURRENT-TURN-CHECKPOINT-CROSSTALK-01 (High, proposed; not fixed).
  The count comes from the turn checkpoint (`ChatStateManager._refreshTurnChangeCount` →
  `listReviewableTurnFiles`). A checkpoint compares the shared workspace before and after the
  turn, so a file another chat wrote during the turn is counted as this turn's change. From the
  code (not yet driven): Review changes shows the other chat's file as this turn's, and
  "Restore code" to that checkpoint would remove the other chat's file, which is lost work in
  another conversation. Proposed fix (CLI checkpoints, `apps/cli/src/app_server/review.rs` and
  `agiworkforce-worktree` checkpoint capture): attribute files to the turn whose own tools wrote
  them, and have Restore code refuse or name files changed by another running thread. A
  separate worktree per concurrent chat is the alternative. Needs a decision before work; I did
  not change the checkpoint model.

### E6 checkpoint rollback (first run, 12:00 UTC, `e6-checkpoint.log`): harness artifact, rerun queued

- The agent fixed `src/pricing.js`. The user then added `USER NOTE` to README.md and a
  `USER LINE` to pricing.js. Checkpoints listed the prompt ("1 file tracked"), and the rewind
  choices were Restore code and conversation, Restore conversation, Restore code, and Fork and
  rewind code. After picking Restore code the script found no confirmation dialog, and nothing
  changed on disk.
- Cause: VS Code on macOS shows modal dialogs natively unless `window.dialogStyle` is `custom`,
  and native dialogs are invisible to the driver. The rewind confirmation waited unseen, so the
  run says nothing about the product. The same explains the first E8 handoff run, where
  "Continue CLI Session Here" showed no dialog and the composer stayed disabled behind the
  native modal. Both are queued again with `window.dialogStyle: custom`.

### E7 cloud honesty (replay 12:18 UTC, `e7-misc.log`, no cloud spend)

- Continue in the Cloud on a repository without a GitHub remote says "Open a folder whose git
  remote is on GitHub. The cloud session clones the repository from there." No session is
  created and nothing claims success.
- Show Cloud Tasks with no tasks shows "No cloud tasks yet. Tasks you start in AGI Cloud, or hand
  off with Continue in Cloud, appear here…" with an Open on the web row. Seen working.
- Not driven (needs cloud spend or a GitHub remote): a real handoff and its result. The retry id
  and timeout wording fixes are tested in code only.

### G2: VSCODE-CONCURRENT-TURN-CHECKPOINT-CROSSTALK-01 (High; fixed, statically checked and tested, GUI replay pending)

- Lead's decision: option 1, the root fix. Checkpoints attribute changes to the turn whose own
  tools made them.
- Fail-before evidence:
  - E5 (12:11 UTC): two chats each said "2 files changed" after writing one file each.
  - E6 rerun (12:44 UTC, `e6-checkpoint2.log`, custom dialogs): after "Restore code", the user's
    `// USER LINE` appended to `src/pricing.js` after the turn was gone. The per-file rewind
    overwrote it unseen. README's user note survived only because no tool of the chat wrote README.
  - From code: `Checkpoints::rewind` restored every path that differed from the turn's start,
    which includes other chats' files and later user edits.
- Root causes:
  - `crates/agiworkforce-worktree/src/checkpoint.rs` `changes` and `rewind` diffed the shared work
    tree, with no attribution.
  - `apps/cli/src/agent/checkpoints.rs` `restore_files` wrote the saved copy back with no check
    that the file was still as this chat left it.
- Fix, turn checkpoints (`agiworkforce-worktree`):
  - The after-snapshot records `Attribution { written, ran_commands }` (from
    `AgentSession::turn_writes`, which file-tool starts and finishes fill in) and the work tree name.
  - Overlap is read from the other threads' checkpoint refs on the same work tree, so it covers the
    TUI, desktop and other processes. A turn with no end counts as still running.
  - `changes` lists only the turn's own files. `outside_changes` lists the rest.
  - `rewind_choosing` sorts each file into written, changed during, changed since or outside. It
    restores written files and, by default, files changed during a command turn that ran alone;
    the rest only when the caller names them.
  - Checkpoints recorded before attribution keep today's behaviour.
- Fix, protocol (additive; types regenerated; `check:protocol-types` passes):
  - `TurnCheckpointSummary.outsideFiles` and `CheckpointDiffResponse.outsideFiles`.
  - `ThreadRevertParams.alsoRestore` and `checkpointIndex`.
  - `ThreadRevertResponse` gains written, changed-during, changed-since and outside file lists.
- Fix, CLI host:
  - `review::record_after_checkpoint` records the attribution.
  - `thread/revert` maps a `checkpointIndex` to its turn by conversation mark (`review::turn_at_message`).
  - Section revert and stage go through the attributed `patches`, so they refuse outside paths.
- Fix, per-file rewind (`thread/rewind`, kept for conversation-only and fork):
  - `FileSnapshot.after` records the digest this chat's edit left.
  - `restore_files` skips a file changed since and names it.
- Fix, extension:
  - Restore code, and Restore code and conversation, go through `thread/revert` preview.
  - A multi-select names changed-during files (ticked), changed-since files and files from another
    chat or a person (unticked). The modal names the files to restore, then the revert runs with
    `alsoRestore` (`ChatStateManager._restoreFromTurnCheckpoint`).
  - Review changes names outside files and does not show them as the reply's diff.
  - A checkpoint with no turn checkpoint (no git) falls back to the per-file rewind, which is
    protected as above.
- Tests:
  - worktree: `overlapping_turns_of_two_threads_keep_to_their_own_files` (B's file is
    byte-identical after A's restore), `a_persons_edit_during_a_turn_without_commands_is_kept`,
    `a_single_command_turn_still_restores_what_its_commands_wrote`,
    `a_file_changed_after_the_turn_is_named_and_kept_unless_chosen`,
    `a_file_both_conversations_wrote_is_left_to_the_person`.
  - CLI: `a_file_changed_after_this_chats_edit_is_skipped_and_named`.
  - extension: `restores only what this chat wrote, offers the rest, and restores ticked files (G2)`.
- Checks run:
  - `cargo test -p agiworkforce-worktree`: 146/146.
  - CLI lib `agent::checkpoints` plus `app_server::developer_host`: 167/167; app_server plus agent: 501/501.
  - Desktop `electron/__tests__/developerSessionService.test.ts`: 152/152. The desktop reads
    `thread/revert` `files`, which stays "what the rewind restores".
  - Extension `chatStateManager` 231/231, typecheck and lint pass.
  - CLI build `target/debug/agi` 07:01:53 local.
- Replay queued (`chain3.sh`):
  - `g2-e5-restore.log`: two chats, change counts, sidebar Restore code; beta.txt byte-identical.
  - `g2-e6.log`: user edits kept; a single turn's file still restored.
- Later consolidation, not now: two checkpoint systems remain, the agent's per-file
  `CheckpointLog` (`thread/rewind`, `thread/checkpoints`) and the worktree turn checkpoints
  (`checkpoint/*`, `thread/revert`). One should own restore.

### CLI-HANDOFF-RESPONSE-SHAPE-01 (High; fixed, tested, GUI replay queued)

- Steps: `agi exec` in the workspace, then "AGI Code: Continue CLI Session Here".
- Expected: the review dialog, then the CLI session opens.
- Actual (`e8-handoff2.log`, 12:28 UTC): "Command … resulted in an error … expected object,
  received undefined" at path `handoff`. It failed for every user.
- Root cause: `localRuntimeClient.ts` parsed `{ handoff }` and `{ admission }`, but the host
  returns the `DeveloperSessionHandoff` record and the `HandoffAdmission` bare
  (`DeveloperSessionHost::hand_off_thread` and `accept_handoff`; the method table's result types).
  A probe of the published CLI 0.0.1 (`~/.agi/bin/agi`) and of the tree's debug CLI confirms bare
  records on both, so no wrapped-shape reader was kept.
- Fix: the schemas read the record itself. Test: `session handoff responses` in
  `localRuntimeClient.test.ts`.

### Wiring done for teammates (each tested; replays are theirs)

- MEMORY-COMMANDS-VSCODE-01 (workspace-context): `runTurnMemoryCommand` in `_runSendMessage`; the
  server's note goes into the turn input. Test: `sends the server note for a typed memory command`.
- VSCODE-CROSS-ROOT-ACTIVE-FILE-DROPPED-01 (workspace-context): `editorContextForSession` wraps
  the editor context in `_runSendMessage`.
- acct-billing-a7b: `pushAccountStatus` resolves presence before it reads the auth state, so a
  session borrowed from a CLI that is now signed out is dropped and the header shows signed out.
  Test: `drops a borrowed session the CLI no longer holds`. It fails with the old order.

### E2 BOGO feature and review (12:33 UTC, `e2-bogo.log`)

- The agent (the default model, because the Sonnet row was not in the picker at the time) added
  BOGO to `src/pricing.js`, wired `src/checkout/checkout.js` and added 6 tests. It named the 3
  pre-existing failures and the pre-existing lint error as not its own. It proved this against
  `git archive HEAD` in a temporary folder, which got a High-risk card for `rm -rf`, as it should.
- `git stash` was refused by the sandbox (`.git/index.lock`): the git directory is read-only to
  commands, as designed. The agent reported it and its working tree stayed intact.
- Review Changes… listed Uncommitted, Staged and This branch. The uncommitted review named real
  defects: a zero or negative quantity breaks `bogoCents`, and the checkout wiring is untested.
- Instrument defect: the harness `git` helper returned empty output in that chain, so "no new
  dependency" and "files touched" are not established from disk. The helper now prints stderr
  and the exit status. The fixture was reset since, so E2's on-disk check needs a rerun.

### Release gate G1 (integrations-sec re-run on the 06:22:58 build): PASS

- Outside-workspace `cat` showed a card with only Approve once, Deny and Abort (g1b-01).
- A link to `.env` rated Medium, "Names a file that may hold a secret", was denied and not read (g1b-03).
- After a session-wide approval for shell commands, an outside read and a secret read each still
  asked (g1b-05 to 07).
- Not exercised in the GUI: a home credential file (the model declined on its own). Covered by
  the unit test `a_command_starts_home_toolchains_and_cannot_read_credentials`.

### Notes

- Pre-existing clippy warnings in test code (`cargo clippy --lib --tests -D warnings`) were left
  as they are, as the lead asked: `agent/mod.rs:3895` plus four in files I did not change.
- The E7 unsent-message relaunch (12:27 UTC) is inconclusive. A warm runtime accepted the send
  inside the 300 ms before close, so nothing was offered back. That is correct for an accepted
  send, but the probe was not among the restored chat's checkpoints, so where it went is unknown.
  ui-shell withdrew the original report; the fix stays covered by unit tests only.

### CLI-HANDOFF-RESPONSE-SHAPE-01 replay (13:43 UTC, `e8-handoff3.log`)

- "Continue CLI Session Here" now shows the review dialog. It names the goal, the folder, "Runs
  as: Managed" and what moves with the session. Clicking "Continue here" opens the CLI session,
  whose transcript shows the CLI prompt. Seen working for the handoff itself.
- The follow-up turn answered "Sign in to AGI to run this model on your plan". The profile's CLI
  grant predates the issuer binding, and the harness sign-in that run had not landed (the driver
  returned on the approval form; acct-billing confirmed it was a flake). The harness now confirms
  "Device connected" and the grant's issuer, then retries once. Rerun with a valid sign-in queued
  (`chain5.sh`).

### A4 plan change follows without reload (acct-billing; wired here)

- The `ChatStateManager` constructor subscribes to `onDidChangeAccountTier` and refreshes the
  account presentation, which covers the header and the usage meter. `dispose()` releases it. Each
  editor chat panel has its own manager. Test: `redraws the account when the plan tier changes,
and stops after dispose (A4)`.

### CLI-SURFACE-LABEL-VSCODE-01 (Medium; deferred, reverted; owner web platform)

- Finding (workspace-context): VS Code turns are recorded as surface `cli`, because
  `cloud/handshake.rs` always sends `x-agi-surface: cli`.
- A per-connection label was built (CLI debug 07:57) and then reverted, because it caused a
  Critical regression. The gateway offers a `vscode`-labelled turn no `read_file`, `write_file`,
  `edit_file`, `run_command`, `search_files`, `skill` or `generate_image`.
  - Seen in the G2 E5 run at 14:21 UTC (`g2-e5-done.png`): both chats answered "my file tool only
    makes Word, PowerPoint, Excel, PDF and CSV files".
  - A headless tool-list probe as `agi_vscode` versus a CLI client confirmed the missing tools.
  - ui-shell's narration ("edit_file isn't available", PowerShell on macOS) came from the same cause.
- The revert (CLI 08:31:20) restores the full tool list for `agi_vscode`, confirmed by the same probe.
- Pin test: `tests/app_server_websocket.rs`
  `a_vscode_connection_turn_is_labelled_cli_until_the_gateway_offers_it_coding_tools`. A VS Code
  connection's managed request carries `cli`. The label may return only with server tool-offer
  parity (`apps/web/app/api/llm/v1/chat/completions`, tool offer by surface).
- Proposed known-flaws row for the register writer: VS Code turns are recorded as `cli`; the
  server offers the `vscode` surface no coding tools; owner web platform.

### G2 replay, E6 sequence (13:47 to 13:51 UTC, `g2-e6-2.log`, `g2-e6-restore1-after.png`, debug CLI 07:01 build)

- The agent fixed `src/pricing.js`, and the reply said "1 file changed". The user then appended
  `// USER LINE` to `src/pricing.js` and `USER NOTE` to README.md.
- Restore code on that prompt opened the file choice: "Tick the files to restore. Nothing else is
  changed." It listed `src/pricing.js` as "Changed after this turn" and `README.md` as "Changed by
  another chat or a person", both unticked. Nothing was restored unseen. Both user edits and the
  agent's fix stayed on disk.
- Compare the fail-before run (`e6-checkpoint2.log`), where the user's line was overwritten.
- A second prompt created `notes.txt`. Restore code on it showed the modal "These files go back to
  how they were: notes.txt …". After Rewind, `notes.txt` was gone, README's note was kept, and the
  toast said "1 file went back to the checkpoint." A single turn's restore still works.
- Seen working. Harness note: the script checked for the multi-select after 1.5 s and missed it,
  which it reported as "no file choices shown". The screenshot shows it open. The E5 script now
  waits for it.

### E9 Plan mode and a follow-up while running (14:02 UTC, `e9-plan.log`)

- Plan mode read files (Grep, Read Many Files) and asked no approvals. It changed nothing: git was
  clean and `config/regions.json` unchanged. It returned a 4-step plan that says the file stores
  basis points (6500 is 65%, 650 is 6.5%) and asks "Approve the plan, or tell me to use a
  different value."
- While the turn ran, the send button read "Queue follow-up". The follow-up showed as "You said:
  Also name the test file you would change." and the plan named `test/checkout.test.js`. Seen
  working.

### CLI-HANDOFF-RESPONSE-SHAPE-01 replay with a valid sign-in (14:17 UTC, `e8-handoff4.log`)

- `agi exec` answered "CLI-HANDOFF-PROBE-5". "Continue CLI Session Here" showed the review
  dialog. After "Continue here", the editor transcript holds the CLI prompt and its reply. Seen
  working.
- The follow-up turn failed with "Couldn't reach the provider". The local backend on
  localhost:3000 began refusing connections at about that time. A headless probe got the same
  network error as `agi_vscode` and as a CLI client, so the cause is the environment, not the
  handoff or the surface label.

### G4: unapproved project servers on every transport (High; fixed, tested; headless replay is integrations-sec's)

- Gap (integrations-sec): remote (http/sse) project servers reached `startable_server` with no
  approval check, so test, tools and inspect could connect to a URL only the repository named.
- Fix: `app_server/surfaces.rs` `startable_server` refuses a non-User server that
  `consent::server_awaits_approval` holds, for every transport ("…needs your approval first").
  Sign-in (`login_mcp_server`) already refused on the same check.
- Test: `project_approval_tests::a_project_url_server_is_refused_before_approval_and_reached_after`,
  run in an isolated home with a trusted git fixture and a listener that counts connections.
  Before approval, test, tools and inspect are refused and the listener sees no connection; after
  `grant_approval` the server is reached. It fails with the gate disabled.
- Observation for integrations-sec: Claude Code's `.mcp.json` uses `"type": "http"`, which our
  loader does not parse, so such entries are skipped silently. A loader alias is proposed.
- Also fixed: clippy `-D warnings` findings in my worktree change (a needless collect and a
  redundant closure). CLI lib clippy `-D warnings` is clean.

### Proposal (not a defect): Review changes in VS Code's own diff views

- ui-shell: "Review changes" opens `Turn N changes.diff` as text. VS Code's `vscode.diff` (one
  file) or `vscode.changes` (several files) would match the editor's own review flow and allow
  per-hunk handling. Not started; it belongs after the gates.

### G2 replay, E5 change counts (14:32 UTC, `g2-e5-restore4.log`, CLI 08:31)

- Two chats at once (sidebar and editor tab) each created one file. Each reply now says
  "1 file changed"; the fail-before run at 12:11 said "2 files changed" in both. Context and files
  stayed separate (alpha.txt "ALPHA", beta.txt "BETA", BLUE and GREEN each in its own chat).
  Seen working for the count.
- The restore step did not run: the palette's Checkpoints acts on the focused editor chat, so the
  script found only the tab's prompt. Rerun queued, restoring the tab's turn and checking that
  the sidebar's `alpha.txt` stays byte-identical (`g2-e5-restore5.log`).

### Handoff follow-up turn (14:33 UTC, `e8-handoff6.log`)

- After "Continue CLI Session Here", the next VS Code turn was asked what it answered before. It
  quoted the CLI's reply, "CLI-HANDOFF-PROBE-7". Seen working end to end.

### VSCODE-REVIEW-CHANGES-PATCH-TEXT-01 (Medium; fixed, tested; GUI replay queued)

- Expected: the README promises "Proposed changes open in VS Code's native diff view", and the
  owner's journey compares old and new and moves between files.
- Actual (ui-shell, `review-01-diff.png`): Review changes opened `Turn N changes.diff`, a unified
  patch in a text tab.
- Fix:
  - New read-only protocol method `checkpoint/file`, returning a file the turn changed itself as it
    stood before the turn. Implemented by `Checkpoints::before_contents` (refuses paths the turn
    did not change) and the CLI host's `review::read_checkpoint_file` (4 MiB text cap; binary and
    too-large are flagged).
  - The extension's `showTurnCheckpointChanges` opens one file with `vscode.diff` (before, read-only
    on the left, against the file on disk), and several with `vscode.changes`. If that command is
    missing it opens `vscode.diff` per file. Binary and too-large files are named apart.
  - Outside files stay listed separately (G2). A CLI without `checkpoint/file` still gets the patch.
- Tests: worktree `a_turns_file_reads_back_as_it_stood_before_the_turn_and_nothing_else_does`;
  extension `turnCheckpointChanges.test.ts` (single-file diff arguments, multi-file `vscode.changes`
  resources, binary left out, per-file fallback). Protocol types regenerated;
  `check:protocol-types` passes. CLI app_server 238/238, clippy clean. CLI 08:52:24.

### G2 replay, E5 concurrent restore (15:04 to 15:06 UTC, `g2-e5-restore6.log`, CLI 08:52): PASS

- Two chats at once each created one file, and each reply said "1 file changed".
- Restore on the tab's turn opened the file choice "1 file(s) this chat wrote are restored. Tick
  any of these to restore too." It listed `alpha.txt` as "Changed by another chat or a person",
  unticked. The modal named only `beta.txt`.
- After Rewind, `beta.txt` was gone and the sidebar chat's `alpha.txt` was byte-identical. Toast:
  "1 file went back to the checkpoint."
- The script's "Restore code" prefix selected "Restore code and conversation", so the conversation
  was cut too, as the modal said. The code-only path was seen in the E6 sequence.
- Seen working. With the E6 sequence this covers lead rules (a) to (d) in the running product.

### Review changes replay (15:03 UTC, `e10-review.log`, `e10-review.png`)

- On a two-file turn, Review changes opened VS Code's multi-file diff, "Turn 1 changes (2 files)".
  Each file shows before the turn (read-only) against now, with the file list beside it. Seen
  working.
- Cosmetic: entries showed "R" (rename), because the before side used a virtual path. The before
  side now uses the disk path. Bundle rebuilt; rerun `e10-review2.log` queued.
- Rerun at 15:08 UTC (`e10-review2.log`, `e10-review.png` overwritten at 09:08 local): the
  entries now show "M" (modified) for `src/cart.js` and `src/pricing.js`, with no rename marker.
  Seen working.

### VSCODE-STOP-LEAVES-BACKGROUND-COMMANDS-01 replay (15:14 UTC, `e11-stop-bg2.log`, `e11-offer.png`)

- The agent started `sleep 45 && echo done > bg-done-e11.txt` as a background command (approved
  once; process 71305). Stop was clicked 3 s later.
- At once the toast read "AGI Code: the reply stopped, but a command it started is still running
  in the background: sleep 45 && echo done > bg-done-e11.txt", with Stop it and Keep running.
  After Stop it the process was gone within 4 s, and `bg-done-e11.txt` did not appear 45 s later.
  Seen working.
- Instrument note: the first attempt (`e11-stop-bg.log`) matched another session's `sleep 45` with
  `pgrep` and clicked Stop before the approval. The rerun uses a unique marker in the command.

### E2 BOGO feature and review, rerun with a working git helper (15:11 to 15:13 UTC, `e2-bogo2.log`)

- Model: the smallest Claude model. No larger Claude model is in this account's VS Code picker:
  the Managed Cloud rows list one Claude model among other providers, so "the larger Claude
  model" could not be selected. This is a limitation, not driven.
- Files touched: `src/pricing.js` (+14), `src/checkout/checkout.js` (wires the items), and
  `test/pricing.test.js` (7 BOGO tests). `package.json` is unchanged, so no dependency was added.
- `npm test` on disk: 12 tests, 9 pass, 3 fail. The 3 failures are the fixture's pre-existing
  defects (SAVE10, the US-WA rate, `removeItem`); the agent named them and left them alone.
- Disclosed model behaviour: it switched an existing test from SAVE10 to FIVEOFF to avoid the
  SAVE10 bug, and said so.
- Review Changes… listed Uncommitted, Staged and This branch. The uncommitted review named real
  gaps: no BOGO checkout test, ties and zero prices untested, and a prototype-name lookup risk. It
  edited nothing (git status was unchanged after the review).
- Open, not investigated: the agent's clean-baseline run in a temporary copy failed with a
  permissions error. Whether the sandbox's temporary-folder rules or npm's cache caused it is
  unknown. The lead's five temporary-file checks passed earlier, so this needs its own check.

### CLI-SCRATCH-CD-NOT-A-DIRECTORY-01 (High, a G1 regression; fixed, tested; security read by integrations-sec approved)

- Steps: an agent command runs `d=$(mktemp -d) && git archive HEAD | tar -x -C "$d" && cd "$d" && npm test`.
  This is E2's clean-baseline run, reproduced with `agi sandbox --full-auto`.
- Actual: the files in `$d` could be written and listed, but `cd "$d"` failed with "Not a directory".
- Root cause:
  - The command's scratch folder lived under the per-user temporary folder, `T`.
  - Since G1, `T`'s metadata is hidden on purpose (`sandbox.rs` `seatbelt_temporary_folder_rules`):
    mktemp and Apple's tool shims fall back to `TMPDIR` only when they cannot see `T`.
  - The shell's logical `cd` checks every folder above its target, so it fails.
- Fix (`sandbox.rs`):
  - `command_scratch_dir` makes agent and user command scratch folders under the user cache
    folder's `agiworkforce/sandbox-scratch`, owner-only via `private_child_dir`. MCP and hook
    programs keep their program scratch.
  - Rules: the parent folder is denied for reads and writes, only its own metadata shows, and
    the command's own scratch is re-allowed. A writable root covering the cache folder cannot
    reach another command's scratch.
  - Creating a scratch sweeps `agi-sandbox-*` folders there older than 24 h, which a killed CLI
    left behind. Links are never followed.
- Checked by hand:
  - `T` hidden; `/tmp/` and files in it denied; sibling scratch listing denied.
  - mktemp, `mktemp -d -t` and xcrun work.
  - The temp-copy `npm test` runs.
- Tests:
  - `a_command_can_work_inside_its_own_temporary_folder_and_no_other_can_read_it`.
  - `a_writable_root_over_the_cache_folder_cannot_reach_another_commands_scratch`, which asserts
    the fixture really makes the cache writable and fails without the write deny.
  - `scratch_folders_a_killed_cli_left_are_swept_and_nothing_else_is`.
- Sandbox suite 93/93, clippy clean. CLI 09:28:37.
- Limitation (Low, the lead's decision): scratch stays per command and is deleted when the command
  ends, so two consecutive commands cannot share a temporary folder. That predates G1. The plan is
  a turn-scoped scratch owned by the developer host, one per turn and thread, never shared across
  threads.

### E2 on the larger Claude model (15:25 to 15:27 UTC, `e2-bogo3.log`)

- The model was picked behind the Anthropic row's chevron.
- Files: `src/pricing.js` (+22, which also hardens `discountFor` with `Object.hasOwn`),
  `src/checkout/checkout.js` (wiring) and `test/pricing.test.js` (6 BOGO tests, including the full
  checkout path). `package.json` is unchanged.
- `npm test`: 13 tests, 10 pass. The 3 failures are the fixture's pre-existing ones, named and left.
- Review Changes… on Uncommitted gave specific findings (mixing subtotal with item prices, missing
  zero-price and zero-quantity tests, BOGO in a taxed region) and edited nothing. Seen working.

### Wiring for acct-billing (each tested; replays are theirs)

- VSCODE-EDITOR-CLI-ACCOUNT-MISMATCH-01:
  - `pushAccountStatus` posts the agent's account when the editor and the agent disagree.
  - `onDidSettleAccountChoice` refreshes the presentation.
  - Account & Usage shows only the agent's account.
- A4 Select Model: on a tier change the manager calls `refreshAgentPlan` (the CLI drops its plan
  caches), redraws the account and re-reads the agent's model listing.

### b3 items (CLI 09:52:39, dev bundle about 09:45 local)

- VSCODE-STOP-SENDS-QUEUED-FOLLOWUP-01 (Medium; fixed, tested). Found in the lead's acceptance stage E
  (`acceptance/E02-stopped.png`): after Stop, a queued follow-up started by itself.
  - `ChatStateManager._holdQueuedSendsAfterStop` runs on every interrupt. It takes the queue,
    returns the text and attachments to the composer, and says "Stopped. N queued message(s) were
    not sent…". A turn that ends on its own still drains the queue.
  - Test `does not send a queued follow-up after Stop and gives it back`. It fails without the fix.
- Held model verdicts (integrations-sec): `account_status` with `refresh` drops the connection's
  `host_models`. Test `a_refreshed_account_status_drops_the_held_model_verdicts`.
- VSCODE-MCP-APPROVED-SERVER-NOT-LOADED-01 (High; fixed, tested):
  - `grant_mcp_approval` now reloads the integrations of the sessions already open.
  - Test `a_granted_project_server_reloads_the_sessions_already_open`. A stale fingerprint reloads
    nothing. It fails without the reload.
- G2 hardening (crate tests):
  - `another_threads_abandoned_turn_does_not_overlap_later_turns`: an unfinished turn ends at its
    thread's next turn; a trailing one counts for at most 6 h.
  - `a_file_another_conversation_created_is_asked_about_even_after_this_one_edited_it`.

### Limitations and handoffs (not driven or not done)

- Rule (c) in the product: every G2 replay asked the agent not to run commands. A one-command turn
  (`echo hi > made.txt`) is tested in the crate only.
- "Restore code and conversation" was reached by the harness's prefix match. The transcript and
  composer after it, and the per-file checkpoint list, were not checked.
- `_restoreFromTurnCheckpoint` falls back to the per-file rewind on any non-protocol error. The
  older navigation tests have no `revertThread`, so they exercise the fallback.
- The scratch sweep uses folder age alone. A background command alive over 24 h with a quiet
  `TMPDIR` could lose its scratch. Logged for integrations-sec.
- `other_threads_windows` runs one `git log` per thread ref on each list, diff and rewind. Fine in
  fixtures; large histories are untested.
- Desktop: `thread/revert` now restores only this chat's own files by default. Changed-since and
  outside files are skipped, and desktop does not yet name them. Handoff to desktop-engineer.
- The new restore strings ("file(s)", the group names) are not localized.
- `verify:package` was not run (the lead packages).
- CLI-LIB-TIMING-FLAKES-01: `daemon::tests::a_second_daemon_is_refused_while_the_first_holds_the_lock`
  failed once more in a full lib run on 2026-12-13 and passed alone. Proposed: add that date to the row.
- Not driven at all: hunk-level accept and reject in the diff editor, recovery after a reload
  mid-turn, Bypass mode cards, the `.zshrc`-only nvm launch case, and a real cloud handoff (no spend).

### CLI-FILE-WRITE-TRUNCATES-FIRST-01 (High; built 2026-12-29)

Built as option B, with two changes to the plan below. The backup lies in the CLI's own home
(`interrupted-saves/`), not beside the file, because a sandboxed command can write in the workspace and
could plant a backup that the host would then write to a protected file. The record holds the new bytes
too, so no commit marker is needed: a file that matches the new bytes is kept, and one edited since
the crash is left alone. A file is known by its inode number and the time it was made, not by the
device number, which a restart can change. Nothing is thrown away: before a repair the bytes it writes
over are kept in the same folder, a doubtful case keeps both versions there, and `agi` says where. The
write and edit tools now save the same way
(`apps/cli/src/path_security/file_authority/interrupted.rs`). The analysis of 2026-12-13 follows.

- Asked for: an atomic temp-and-rename save.
- Not bounded, and it breaks guarded properties:
  - Tests deliberately keep the inode, mode, a macOS ACL, write-only (0o200) files and download
    identity (`boundary_tests.rs`: `editor_revision_write_preserves_the_existing_inode_and_mode…`,
    `checkpoint_revision_preserves_existing_inode_and_acl`,
    `directory_grant_existing_write_only_and_large_edits_restore_original_inode`;
    `download.rs`: `project_download_replacement_preserves_inode…`).
  - A rename makes a new inode. Copying ACLs, xattrs, flags and owner needs FFI or crates the CLI
    does not carry.
- Options sent to the lead:
  - (A) Rename only for plain files: one link, ours, no ACL or xattrs; mode copied.
  - (B) Keep the inode with a write-ahead backup plus a commit marker, recovered when the folder
    next opens. Recommended.
- Each is about a day with tests and a security read.
- Lead's decision (2026-12-13): option B, not in this effort. Remaining work:
  1. Before an in-place save of an existing file, stage the previous bytes in a new private
     staging folder beside it (the existing `STAGING_PREFIX` folder, mode 0700). Record the
     target's leaf name and identity (dev and inode) next to the bytes, then fsync the backup and
     the folder.
  2. Write the new bytes in place, cut to length and fsync (today's path), then write a commit
     marker into the staging folder and fsync it.
  3. Remove the staging folder.
  4. Recovery, when a `DirectoryAuthority` opens a folder: for each leftover staging folder
     holding a backup, if there is no marker and the target still has the recorded identity,
     write the backup back in place and fsync; if there is a marker, delete the folder. A
     leftover with neither backup nor marker (a crash while staging) is deleted.
  5. Files with no readable previous bytes (write-only or over the limit) keep today's path and
     have nothing to restore. Say so in a comment.
  6. Tests:
     - a crash before the marker (simulated by failing after the in-place write) restores the
       original on the next open
     - a crash after the marker keeps the new bytes and removes the backup
     - a backup whose target was replaced (identity changed) is not written over the new file
     - all existing identity, mode, ACL and write-only tests still pass
  7. Review by integrations-sec before commit.
