# Engineering decisions of 2026-12-04

Status: Current
Owner: Platform lead
Last updated: 2026-12-05

Decisions the lead settled during the founder's Free launch operation
(`docs/work/engineering-org/README.md`) from research, the leaders' documented practice and
independent review (AGENTS.md section 10). Models are described in words; the catalog owns their
identifiers.

## E33 The CLI's never-run floor is a best-effort tripwire

- **Decision.** The `agi` CLI's never-run floor (`crates/agiworkforce-execpolicy/src/floor.rs`)
  refuses the destructive commands it recognises in every mode, including bypass and full-auto,
  but it does not promise to recognise every spelling. Containment comes from the OS sandbox,
  which is on by default (workspace-write, failing closed when no backend exists), and from
  approval.
- **What the floor matches.** Destructive commands are matched by meaning, not by literal argv:
  `rm` with a recursive flag in any spelling against `/`, `/*`, a top-level directory, the home
  directory in any spelling (`~`, `$HOME`, `/Users/<name>`, `/home/<name>`, `/root`); `dd`
  writing to a device; `mkfs` on a device. Shells, wrappers, `eval`, `xargs` and `find -exec` are
  looked through.
- **Commands the parser cannot read.** A line the shell grammar cannot read with certainty is
  rated Dangerous, so a saved allow rule never waives it, and it is forced to an approval prompt
  only when it will run without the sandbox. Inside the sandbox it runs contained.
- **What remains.** Spellings the floor still misses are one register row,
  CLI-NEVER-RUN-FLOOR-SPELLINGS-01. The `--no-sandbox` help says that without the sandbox the
  checks are best-effort.
- **Basis.** An independent assessment (Fable, 2026-12-04) after three review rounds showed that a
  lexer-based floor cannot be complete: the line runs in the user's own shell with its aliases,
  functions, scripts and run-time values. Claude Code's permissions documentation says a deny rule
  is not a security boundary and points to sandboxing for enforcement; the repository's PowerShell
  tool already states that a denylist cannot be a gate.

## E34 Free keeps five projects

- **Decision.** The Free plan keeps the five projects the billing catalog enforces
  (`packages/contracts/types/src/billing-catalog.ts`); the 2026-07-18 product table that said one
  is superseded for this cell.
- **Basis.** The founder's rule to follow the leaders: Claude's and ChatGPT's free plans both
  include projects (`docs/research/claude-chatgpt-comparison-2026-11-18.md`,
  `docs/research/chatgpt-plans-observed-2026-12-01.md`).

## E35 Chrome cloud chat stays on Free

- **Decision.** Free accounts keep cloud chat in the Chrome extension, as the catalog and the
  pricing page already say; the product table that limited Chrome to Premium and up is superseded
  for this cell.
- **Basis.** The founder's instruction of 2026-12-03 that no surface is held back for paid users.

## E36 Product analytics through PostHog stay consent-first

- **Decision.** The founder chose PostHog (US Cloud) for product analytics and feature flags on
  2026-12-04. Nothing loads and nothing is sent before the person grants analytics consent, with no
  cookieless or anonymous pre-consent capture; only product events are sent, never chat content;
  session replay is off everywhere unless a later record names allowed public pages. PostHog joins
  the subprocessor record before it ships.
- **Basis.** The existing product-analytics gate (`apps/web/lib/server/product-analytics.ts`) and
  the browser analytics consent gate (`apps/web/shared/components/AnalyticsConsentGate.tsx`)
  already require consent first; an AI chat product must not send conversation content or replays
  to a third party.

## E37 Scheduled checks fail when they cannot measure

- **Decision.** A scheduled check whose credential or prerequisite is missing fails with one error
  naming the missing secret and the owner action; it never concludes success while logging NOT
  RUN. Checks that need production read access use a reviewer-free, `main`-only, read-only
  environment (`production-web-readonly`) instead of waiting on the reviewer gate of
  `production-web`.
- **Basis.** AGENTS.md section 9 forbids silent failures; the rollback drill and the weekly live
  eval had concluded success without measuring, and the drift check had not completed since
  2026-10-13.

## E38 Each plan has a context cap; a full Free chat continues in a new chat with a summary

- **Decision.**
  - **The cap.** Every plan carries a per-chat context cap in the billing catalog
    (`chatContext` in `BillingPlanProductLimits`, `packages/contracts/types/src/billing-catalog.ts`):
    - Free: 32,000 input tokens, provisional until the turn-one measurement in the spec passes;
    - Basic: 128,000;
    - Premium and Team: 256,000;
    - Max, Ultra, Team Premium and Enterprise: the model's own window.
  - **The resolver.** One resolver takes the smallest of the model's window, the plan cap and, on
    Free, Basic, Premium and Team, the model's lowest long-context price threshold, so those plans
    never pay the long-context rate. The top plans may cross a threshold, and their usage pays for
    it.
  - **Free at the cap.** The turn is refused before any provider call with `context_window_full`.
    A one-line card above the composer offers New chat and Upgrade, and there is no automatic
    compaction. New chat opens a conversation headed "Continued from <title>" with a link back.
    It carries a summary written by the compaction summariser and stored on the new conversation's
    own row (migration 0464). A Free request that names no conversation (the CLI, the API) is
    trimmed to the cap instead of refused.
  - **Paid plans** keep automatic compaction in the same chat.
  - **The rest** (the copy, the API, the per-surface scope and the acceptance criteria) is in
    `docs/specs/plan-context-window/`.
- **Basis.**
  - **The founder's request.** In a capture the brief dates 2026-12-05, he showed ChatGPT Free's context-full card and asked
    for the same by plan, with cost-saving behaviour as the default.
  - **The leaders.** They agree that windows grow with the plan (ChatGPT, Gemini). ChatGPT Free
    blocks with this card. Claude's paid plans compact in place and charge it to usage. What
    ChatGPT's paid plans show and what Claude Free does are unknown
    (`docs/research/context-window-limits-2026-12-04.md`).
  - **Cost.** Two models Free can reach charge more past 100K and 272K input tokens, and nothing
    bounded a Free chat before this.
  - **Prior decisions.**
    - The card shows no meter, count or reset time (D-2026-12-02-06).
    - New chat is always a way on, so Upgrade is never the only one (D-2026-12-01-06).
    - The cap is a per-chat feature limit, not a usage amount, so it does not touch D-2026-12-02-05,
      which keeps Free's usage above Basic's until 2027-01-01. Upgrade sells longer chats as a
      feature, as ChatGPT's card does.

## E39 Whole-repository agent-context indexes are rendered, not committed

- **Decision.** `docs/agent-context/generated/` (contract registry, dependency graph, module
  summaries and the knowledge graph over every tracked file) is gitignored and rendered on
  demand. `scripts/lib/agent-context-graph.mjs` records in each render's manifest the HEAD, the
  index, the unstaged diff and the untracked entries under `apps`, `crates`, `packages` and
  `services` it rests on; `evidence:affected`, `evidence:record` and
  `scripts/query-knowledge-graph.mjs` render again when that key no longer matches, and a
  checkout from before this decision uses its committed copy. A tracked file deleted without
  `git rm` is a record marked `missing`, not a failed render. `check:agent-context-indexes` no
  longer compares with committed output: it renders in memory and fails when the generator
  breaks, a tracked path is in no shard record or folded count, a record names an untracked
  path, no import resolves, the manifest disagrees with the render, or any of the render is
  tracked again. The canonical graph named by the 2026-11-28 founder decisions is now this
  generator's output.
- **Why.** The render changes with any tracked file, so every update-branch and every merge
  queue group made the committed copy stale and turned CI red until someone regenerated locally
  and reran the 40-minute pre-push hook (#653, 2026-12-05). A committed copy of an index that
  every change invalidates can only be right by coordination, and every reader is a local script
  that can render it itself.
- **Alternatives.** A bot that commits the regeneration: it adds a commit, and a CI rerun, to
  every pull request and queue group, needs a write token in CI, and still races the next
  update. Excluding the check on `merge_group`: the queue would merge a stale copy into main,
  where the next pull request inherits the red.
- **Stays committed.** Input-scoped renders whose guard compares with a fresh render of their own
  inputs: `docs/product/surface-feature-matrix.{json,md}`, `audit/registers/ui-gaps.md`,
  `audit/plan/waves.md` with `audit/{missing,partial,live-check}/`, the model catalog, the
  protocol types and `docs/generated/`. They change only when a pull request changes their
  inputs, which then conflict visibly. The three with totals (the matrix, `ui-gaps.md`,
  `waves.md`) can still merge clean and stale when two pull requests change their inputs and
  make the same edit to a total; that rarer case is fixed by regenerating, as before.
- **Consequences.** A fresh clone or cloud session has no graph until a reader first needs it,
  and that reader pays for the render (8 seconds warm on 2026-12-05, about 100 seconds on the
  first run after an install). The render needs `pnpm install` and `cargo` in the checkout it
  describes, so the three readers fail in a checkout without them, including
  `evidence:record --tested-checkout` pointed at a worktree that was never installed, where the
  committed copy used to answer. `evidence:affected` is no longer write-free: it writes the
  ignored directory, and read-only agent briefs say so. Open pull requests that carry edits under the directory
  hit a modify/delete conflict once and resolve it with `git rm -r --cached`. Model-ID masking
  of the graph in `check:model-id-literals` and the directory's exclusion in
  `check:developer-paths` are removed, since neither guard scans ignored files.

## E40 Chrome on Free chats with page context and no browser tools

- **Decision.** A Free account in the Chrome side panel chats with the page's text as context, but
  the panel sends no caller tool definitions on its chat turns, so no `read_page` or `browser_task`
  tool reaches the model. Browser tools in chat need a paid plan. An unread plan sends no tools
  either, and the composer stays closed until the plan is read
  (`planAllowsChatBrowserTools` in `apps/extension/src/features/computer-use/chatBrowserTools.ts`,
  used by `callerToolsAllowedForPlan` in `side_panel.ts`). The extension changes to match the
  server, not the other way round.
- **Founder-vetoable.** This narrows E35 and sits against the founder's instruction of 2026-12-03
  that no surface is held back for paid users: cloud chat stays on Free, browser tools do not. The
  founder may veto it; the alternative is a server exemption for first-party browser tools on Free
  (below).
- **Basis.** The server already refuses any `tools` on a Free turn
  (`apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts`, the "require a paid plan"
  refusal), so before this change every Free chat on a web page failed: the panel attached browser
  tools to every turn on a web tab (visual QA of 2026-12-05, build `fb4d364d8a`, local server).
  Claude in Chrome is offered on paid plans only (Anthropic's "Get started with Claude in Chrome"
  support article, read 2026-12-05; `docs/research/claude-chrome-ui-reference-2026-10-13.md`).
- **Alternative not taken.** Free browser actions through a server exemption for first-party browser
  tools: browser agents use far more inference per turn than chat, so it adds recurring cost
  against the shared daily Free stop (open question 20), and it widens a shared server policy for
  one surface.
- **Follow-up.** `docs/product/commercial.md` (Free On Each Surface, Chrome row) says "Cloud chat in
  the side panel" and should name the missing browser actions. Whether the panel offers Upgrade on
  a browser-task request from Free was not verified.

## E41 Chrome's near-limit notice offers View usage until sales open

- **Decision.** The Chrome panel's usage warning below the limit (the 95 percent notice) offers
  View usage, not Add credits, until sales open on 2027-01-01. When purchases open, the top-up
  action returns for the plans that can buy it. Red stays for 100 percent.
- **Basis.** No subscription is sold before 2027-01-01 (R-07 in
  `docs/decisions/2026-11-28-recorded-founder-instructions.md`), and D-2026-12-01-06 says a limit
  notice names when it resets and never leaves Upgrade as the only way on. A button that offers a
  purchase that cannot be made is a dead control (AGENTS.md section 9). The date is the earliest
  sales date, not a promise that sales open then; the action returns when purchases do.
- **Where.** `planQuotaRecovery` in `apps/extension/src/features/side-panel/usageWindows.ts` returns
  `top_up` for self-serve plans. The shared warning (`selectUsageWarning`) also serves other
  surfaces; change it only after reading their use. Tracked as CHROME-NEAR-LIMIT-ACTION-TOP-UP-01.

## E42 The editor tab of AGI Code is named AGI Code

- **Decision.** The editor chat tab and window title of the VS Code extension read
  `PRODUCT_NAMES.code` ("AGI Code", and "AGI Code 2" for further panels), not `PRODUCT_NAMES.chat`.
- **Basis.** D-2026-12-02-15 names each app: AGI Chat is the web chat app and AGI Code is this
  extension. The tab already reads the registry (`chatEditorPanel.ts`), so the defect is the key it
  reads, not a typed literal. Founder-vetoable if the founder prefers the chat name inside the
  editor.
- **Consequence.** The panel restore key is built from the title, so the change needs a one-time
  mapping of saved panels titled "AGI Chat". Tracked as VSCODE-EDITOR-TAB-NAME-01.

## E43 A signed-out AGI Code panel offers three ways in and stays usable for Local and own key

- **Decision.** When the editor has no signed-in account, no own provider key and no local model,
  the sidebar's empty state is a panel with Sign in as the primary action, Use your own key and Use
  a local model, replacing the small "Sign in" link. The composer is not gated: Local models and the
  person's own key need no AGI account, and a Cloud send that is refused keeps the prompt in the
  composer and shows one line (the refused-send path of the same change). The four-screen intro is
  replaced by this panel and a dismissible checklist.
- **Basis.** Claude Code's VS Code page (code.claude.com/docs/en/vs-code, read 2026-12-05) opens on
  a sign-in screen, but it needs a paid plan or a Console account; AGI Code does not, because Free
  keeps Local and own-key use (`docs/product/commercial.md`, Free On Each Surface;
  `knowledge-base/30-surfaces/vscode.md`, Sign-in). Copying a hard gate would lock out the owner
  minimum of 2026-11-22.
- **Open.** Whether Free gets Cloud turns in the editor is open question 18 and is not settled
  here. Tracked as VSCODE-SIGNED-OUT-EMPTY-STATE-NO-SIGNIN-01 and VSCODE-FOUR-STEP-INTRO-01.

## E54 Request admission keeps the documented fail-open for the workspace lockdown

- **Decision.** The incident lockdown check on request admission (`assertTenantNotLockedDown`,
  `isTenantLockedDown` and the workspace lookup in `assertWorkspaceNotLockedDown`) fails open: an
  unreadable override table or a failed or slow workspace lookup admits the request and is logged.
  Fail-closed stays where an irreversible path depends on the state: organization erasure creates
  the lockdown override before it deletes anything and stops, with the workspace retained, when it
  cannot (`lockdownTenantForErasure`).
- **Basis.** `docs/architecture/auth-and-authorization.md` (the gates' failure modes, "Fail open by
  design") and the header of `apps/web/lib/feature-flags/tenant-lockdown.ts` state that the switch
  may only take a workspace down deliberately. Failing closed would turn a flag-store outage or a
  2-second workspace lookup into a 503 for every authenticated account, personal Free accounts with
  no workspace included, to guard against a manual operator action on one workspace. The strict
  `failClosed` read stays in the flag store for the consumers that need it. Founder-vetoable lead
  decision: if the founder prefers a closed gate, the change is the `failClosed` option in
  `isTenantLockedDown` plus a bounded retry on the workspace lookup, with the document and its two
  pinning tests in `api-auth.test.ts` changed in the same commit.
- **Consequence.** During a flag-store outage an operator-locked workspace is not refused until the
  store is readable again; the outage is logged at error level by the flag store and each failed
  or timed-out workspace lookup at warning level. Tracked as WEB-WORKSPACE-ERASURE-LOCKDOWN-01.
