# Contradictions register

Status: Current
Owner: Principal architect (register); each row names the owner who resolves it
Last updated: 2026-12-26

Every open place where two owners of the same question (AGENTS.md section 2) say different
things: a decision record against code or a product document, two documents describing one
feature differently, a client against its server, two server paths applying one rule two ways,
a registry against the code that enforces the rule, a surface that differs with no
`audit/ledger/feature-surface-map.json` entry, a register the code has overtaken, or a plan rule
stated two ways. This is the only contradiction register. On 2026-12-05 it absorbed the dated
register of 2026-09-27 (CR rows, compared with the code at `21d4395`). Every carried row was
re-read on the documentation working tree of 2026-12-05: commit `1171ee1886` plus other
documentation edits not yet committed. A `file:line` in a file those edits touch is a
working-tree line and is re-pinned when they are committed. All paths are from the repository
root. On 2026-12-26 only CX-010, CX-016, CX-017, CX-025 and the rows from CX-036 on were read; the other
rows keep the dates they state.

A row never picks a side. It records both statements, the evidence, the impact, the owner who
resolves it and whether only the founder can. Product questions for the founder stay in
`audit/decisions/open-questions.md`, blockers in `audit/blockers/` and defects in
`audit/registers/known-flaws.md`. When one side of a contradiction is already one of those, the
row stays short: it names both statements and points to that ID, which carries the fix.

**Evidence marks.** _code_: read in the tree at the cited `file:line`. _runtime_: a record in
`audit/ledger/verification-records.jsonl`, cited by line and item ID. _record_: stated by a
decision record or register, not re-verified. _inferred_: reasoned from the cited evidence.
_unknown_: not established.

**Founder decision.** _Yes_: only the founder can settle it. _No_: the named owner corrects the
wrong side. _Conditional_: No, unless the stated condition holds; any resolution that amends a
record whose header says `Owner: Founder` is the founder's.

**Closing a row.** The owner fixes the side that is wrong, at its root, in its own commit, and
deletes the row in that commit, naming the CX ID. A row that needs the founder closes when the
answer is recorded under `docs/decisions/` and the losing side is corrected. New rows take the
next free CX number; numbers are never reused. Retired: CX-018 (folded into CX-001). Closed 2026-12-12: CX-012, CX-014. Closed
2026-12-26: CX-010, CX-017. Closed on re-check: see the last section.

**CR numbers.** A row carried over from the older register names its CR number, so a citation
of a CR ID elsewhere still leads here. `audit/doc-corrections/contradictions-register.md` keeps
only the map from each CR ID to its CX row or its closure.

## Summary

| ID     | Subject                                                           | Resolver                             | Founder decision    |
| ------ | ----------------------------------------------------------------- | ------------------------------------ | ------------------- |
| CX-001 | The site says the CLI is released; blocker 14 says not yet        | Release engineering, web             | Conditional         |
| CX-002 | No surface held back, and Cloud in CLI and VS Code paid           | Founder (open question 18)           | Yes                 |
| CX-004 | The 30-day purge promise against a purge that is off (CR-049)     | Founder action, web                  | No (action pending) |
| CX-005 | Paid plan project limits                                          | Founder (open question 16)           | Yes                 |
| CX-007 | Ultra's scheduled task count                                      | Backend                              | Conditional         |
| CX-009 | One active surface at a time against six-surface parity (CR-056)  | Founder, product                     | Yes                 |
| CX-011 | How price changes are announced and when they apply               | Legal and policy, billing            | No                  |
| CX-013 | Which plans get Remote Control                                    | Contracts, product                   | No                  |
| CX-015 | Mobile's Free usage screen                                        | Founder (open question 14)           | Yes                 |
| CX-016 | Plan usage on Chrome, and S4.39 cells citing removed code         | Chrome, QA; founder for an exception | Conditional         |
| CX-020 | Upload malware scanning in the knowledge base against D-12-01-10  | Knowledge-base maintainers, security | No                  |
| CX-022 | A failed tool turn is billed; a failed plain stream is not        | Founder (open question 2), billing   | Yes                 |
| CX-023 | The Twilio connector card promises voice calls (CR-005)           | Web (connectors)                     | No                  |
| CX-024 | Wire-or-cut rows that later code and decisions overtook           | Product integration                  | No                  |
| CX-025 | Feature-surface map cells the code contradicts (CR-028, CR-031)   | Architecture, QA                     | No                  |
| CX-026 | The product gaps register lags the code and itself                | Product gaps register owners         | No                  |
| CX-027 | Code reachability inventory entries the code contradicts (CR-045) | Architecture                         | No                  |
| CX-028 | UI and capability gap rows the code has overtaken (CR-048)        | Register owners per row              | No                  |
| CX-029 | The web release audit against the code and itself (CR-046)        | Web                                  | No                  |
| CX-030 | Help says sessions last up to 30 days (CR-051)                    | Support content                      | No                  |
| CX-031 | Production plan names not yet read on the live site (CR-050)      | Release engineering, QA              | No                  |
| CX-032 | Founder decisions of 2026-10-22 without a record (CR-055)         | Founder, decision log                | Yes                 |
| CX-033 | Stale statements inside code and configuration (CR-057)           | Routing, documentation guards        | No                  |
| CX-034 | The attachments help article lists six refusal reasons (CR-058)   | Support content                      | No                  |
| CX-035 | Status and scope lines that disagree with use (CR-059)            | Audit and documentation owners       | No                  |
| CX-036 | The API page promises notice, the two-month rule gives none       | Founder, then web API                | Yes                 |
| CX-037 | Coding sessions on AGI Cloud are copied to account history        | Founder, then CLI or product         | Yes                 |
| CX-038 | MiniMax offered on a person's own key against D-2026-11-30-09     | Founder, then models                 | Yes                 |

## Rows

### CX-001 The site says the CLI is released, and blocker 14 says not yet

- **Statement A.** `docs/decisions/2026-12-01-free-and-plan-limits.md:72` (D-2026-12-01-11): the
  CLI is released; `SURFACE_STATUS.cli` becomes available once it has been exercised in a real
  terminal against localhost.
- **Statement B.** `apps/web/lib/surface-status.ts:9`: `cli: AVAILABLE_NOW_LABEL`, set by
  `131d10bdc9` (2026-12-05), which shows the CLI as released on every public page.
- **Statement C.** `audit/blockers/14-desktop-and-vscode-need-unpublished-cli.md:6` to `:7`: the
  published 0.0.1 carries a never-run defect and should not be announced until a fixed release,
  an `install.sh` smoke and recorded runs. Since 2026-12-05 its Then step leaves the label to
  D-2026-12-01-11 and holds only the announcement, and its line 8 names the existing records.
- **Evidence.** _code_ for A, B and C. The only release tag on the remote is `v-cli-0.0.1`
  (`git ls-remote --tags origin`, read 2026-12-05); `apps/cli/Cargo.toml:4` is 0.0.11, so no
  fixed build is published. `audit/decisions/founder-actions.md:1122` to `:1143` files the tag
  push as a founder action and records 0.0.11 as the next CLI release (founder, 2026-12-04).
  _runtime_: CLI runtime records exist against local builds,
  `audit/ledger/verification-records.jsonl:89` to `:94` and `:97` to `:99` (2026-12-04; `:95`
  and `:96` are Chrome records) and `:148` to `:153` (2026-12-05, release build of 0.0.11;
  `:154` to `:157` are test records), while blocker 14 line 8 says no CLI runtime record
  exists. _unknown_: whether those runs meet the decision's "real terminal" condition.
- **Impact.** Public pages now invite installs of a CLI whose only published build carries the
  defect the blocker names. `apps/extension-vscode/src/core/commandSetup.ts:501` offers the same
  install (folded in from the retired CX-018).
- **Resolution.** Release engineering publishes the fixed version through `release-cli.yml`
  (pushing the tag is the founder's), smokes `install.sh`, records the runs and closes blocker
  14; until then web either keeps the label with that release in flight or reverts it. Blocker 14
  line 8 is corrected to name the existing records. Founder decision only for the tag push, which
  is already the filed founder action above.

### CX-002 No surface held back, and Cloud in the CLI and VS Code stays paid

- **Statement A.** `docs/decisions/2026-12-04-engineering-decisions.md:45` to `:50` (E35) grounds
  Chrome Cloud chat on Free on the founder's instruction of 2026-12-03 that no surface is held
  back for paid users.
- **Statement B.** `packages/contracts/types/src/billing-catalog.ts:351` holds
  `developer_surfaces` at `PRO_TIERS` (Premium and up), and
  `apps/web/lib/free-chat-surface-policy.ts:106` to `:108` maps the CLI and VS Code to it, so the
  server refuses Free (`apps/web/app/api/llm/v1/chat/completions/lib/request-surface.ts:68`).
- **Evidence.** _code_ for B. _record_ for the instruction; it has no decision record of its own.
  `docs/product/commercial.md:107` to `:111` states the gap.
- **Impact.** Free users get Cloud on four surfaces and not on two, contrary to the instruction as
  written; added recurring inference cost if opened (_inferred_, figures not in this repository).
- **Resolution.** Founder answers open question 18 (`audit/decisions/open-questions.md`); the
  catalog, the CLI paywall and `commercial.md` then follow.

### CX-004 The 30-day purge promise against a purge that is off

- **Statement A.** `apps/web/app/privacy/page.tsx:731`: a deleted conversation can be restored
  for 30 days, then a daily job permanently deletes it.
  `docs/decisions/2026-12-02-founder-decisions.md:70` (D-2026-12-02-16) confirms the purge.
- **Statement B.** `apps/web/app/api/cron/purge-soft-deleted-resources/route.ts:21` to `:26`
  returns "disabled" unless the platform lever is on; `apps/web/lib/feature-flags/platform-levers.ts:75`
  makes it off when unset.
- **Evidence.** _code_ for both. _unknown_: the production lever value today. Carries CR-049,
  whose history stands: the owner chose on 2026-11-11 to turn the purge on rather than change the
  text, and a throwaway local database run that day showed the purge honouring a legal hold.
  Known flaw WEB-RECENTLY-DELETED-PURGE-DISABLED-01; founder action at
  `audit/decisions/founder-actions.md:49`.
- **Impact.** A published privacy commitment that may not hold; release-blocking class (privacy).
- **Resolution.** The founder turns the lever on after the recovery check the action names; web
  verifies one `soft_deleted_resources_purged` log line. The decision is made; only the action is
  open.

### CX-005 Paid plan project limits

- **Statement A.** The plan table in `docs/product/definition.md`: 25 projects on Premium and Team.
- **Statement B.** `packages/contracts/types/src/billing-catalog.ts:761` and its other paid plan
  entries: no set project limit on Premium or Team (Free is 5, `:744`).
- **Evidence.** _code_ and _record_; `docs/product/definition.md:468` to `:471` names the gap.
- **Impact.** Pricing copy and the enforced limit can disagree once checkout opens.
- **Resolution.** Founder answers open question 16; the losing side is corrected.

### CX-007 Ultra's scheduled task count

- **Statement A.** `docs/decisions/2026-12-01-free-and-plan-limits.md:40` to `:42`
  (D-2026-12-01-05): Ultra's scheduled task count is the one the founder approved.
- **Statement B.** `packages/contracts/types/src/billing-catalog.ts:881` to `:883` holds Ultra at
  `PLATFORM_SCHEDULE_RUNS_PER_SWEEP` (50, `:512`), lower than the approved count, and says so in a comment.
- **Evidence.** _code_.
- **Impact.** Ultra subscribers get fewer schedules than the decision and any copy derived from it.
- **Resolution.** Backend grows the per-sweep ceiling; no founder decision for that. Stating an
  interim limit instead amends a founder-owned record, and a larger sweep that adds recurring
  cost is a cost question: either goes to the founder.

### CX-009 One active surface at a time against six-surface parity

- **Statement A.** `docs/product/requirements.md`, section 2.2, the CX-009 note under Launch Lock in
  `docs/product/definition.md`, and Decision 20 in `docs/decisions/README.md` (founder decision
  2026-09-21): one surface is active at a time; the next begins only after the active one passes its release gates.
- **Statement B.** `docs/decisions/2026-12-02-founder-decisions.md:25` (D-2026-12-02-03): the
  harness works alike on all six surfaces; `apps/web/lib/surface-status.ts:7` to `:12` marks Web,
  CLI, VS Code and Chrome Available now.
- **Evidence.** _code_ and _record_. Carries CR-056 (mobile release work under way while Web had
  not been declared through its gates).
- **Impact.** Agents following the product documents or the decision log may refuse
  cross-surface work the founder now directs.
- **Resolution.** Founder confirms whether the 2026-09-21 serial order is retired (question 87 in
  `audit/decisions/open-questions.md`); product then corrects `requirements.md`, `definition.md` and
  Decision 20 of `docs/decisions/README.md`.

### CX-011 How price changes are announced and when they apply

- **Statement A.** `docs/decisions/2026-12-02-founder-decisions.md:81` (D-2026-12-02-21): price
  changes are announced by email and in the product, apply only at renewal, leave a right to
  cancel first, and the Terms say so.
- **Statement B.** `apps/web/app/terms/page.tsx:107` to `:108`: no emailed notice is promised;
  `:585` to `:594`: pricing changes on 30 days' notice on `/pricing` and `/changelog`, and only an
  annual subscription keeps its price to the end of its term.
- **Evidence.** _code_. The decision also requires a subscriber email to exist before any
  repricing; _unknown_ whether it does.
- **Impact.** Legal text and an approved policy disagree on a consumer right.
- **Resolution.** Legal and policy rewrites the Terms clause; billing builds the subscriber email
  before any repricing.

### CX-013 Which plans get Remote Control

- **Statement A.** `packages/contracts/types/src/feature-registry.json:194`: the Remote Control
  feature is gated on `developer_surfaces` (Premium and up).
- **Statement B.** `packages/contracts/types/src/billing-catalog.ts:344`: `remote_control` is
  `PAID_TIERS` (Premium and up), and the server enforces that
  (`apps/web/lib/feature-flags/remote-control-gate.ts:84`); `docs/product/definition.md:473` to
  `:474` says paid plans.
- **Evidence.** _code_. The registry gate is exposed by `featureGate()`
  (`packages/contracts/types/src/feature-registry.ts:119`), which has no caller in `apps` or
  `packages`; interaction modes read their own `gates.entitlement`
  (`packages/contracts/types/src/interaction-modes.ts:180`). No runtime reader of the registry
  gate (_inferred_ from search).
- **Impact.** Two contracts own one entitlement. Since the Basic plan was removed both give the same plans, so the risk
  is a later change to one of them. The feature itself is Coming soon (E31).
- **Resolution.** Contracts makes one owner for the gate and aligns the other with
  `definition.md`; no founder decision.

### CX-015 Mobile's Free usage screen

- **Statement A.** D-2026-12-02-06: Upgrade-only on every surface.
- **Statement B.** `apps/mobile/src/features/settings/cloud-usage/index.tsx:953`: with purchases
  off, Free sees its plan and reset time and no Upgrade.
- **Evidence.** _code_; `docs/product/commercial.md:51` to `:54` records the difference.
- **Impact.** The rule cannot hold literally on a build that sells nothing.
- **Resolution.** Founder answers open question 14.

### CX-016 Plan usage on Chrome, and S4.39 cells citing removed code

- **Statement A.** `docs/decisions/2026-12-01-free-and-plan-limits.md:57` (D-2026-12-01-09): every
  surface shows a subscription's usage as the percentage used and when it resets.
- **Statement B.** The Chrome row of `docs/product/commercial.md` still says Chrome has no usage
  dashboard on any plan. The code now has a usage row on a paid plan in the More menu: the highest
  window's percent used as a meter, opening `/settings/usage` on the web
  (`apps/extension/src/side_panel.ts`). It shows no reset time itself.
- **Evidence.** _code_ (read on origin/main 2026-12-12). The capability ledger marks S4.39 (usage
  dashboard) `done` on Chrome (`audit/ledger/ecosystem-capability-ledger.jsonl:116`), citing
  `buildQuotaWindowRow` and `renderModelUsage` in `side_panel.ts`. The same S4.39 row marks VS Code `done` citing
  `creditWindowRows` at `apps/extension-vscode/src/core/commandSetup.ts:2144`. None of the three functions exists in
  `apps`, `packages` or `crates` (search, 2026-12-12). VS Code's view itself exists under other
  names (`usageWindowRows` and `summarizeUsageHistory` in `commandSetup.ts`), so only its evidence
  is stale; carried from CX-003.
- **Impact.** `commercial.md` denies Chrome a view it now has, and the ledger cites functions that no
  longer exist. Whether a percent meter without a reset time meets D-2026-12-01-09 is not
  established. The map half is corrected: its `plan-status` Chrome cell names
  `apps/extension/src/features/side-panel/usageWindows.ts` (read 2026-12-26).
- **Resolution.** QA re-audits the S4.39 Chrome and VS Code cells against current code and Chrome
  adds the reset time if the audit finds it missing; then the Chrome row of `commercial.md` is
  corrected. No founder decision for that. Making Chrome an exception to D-2026-12-01-09 is the
  founder's, and is then recorded in the feature-surface map.

### CX-020 Upload malware scanning in the knowledge base against D-2026-12-01-10

- **Statement A.** `docs/decisions/2026-12-01-free-and-plan-limits.md:67` to `:71`
  (D-2026-12-01-10) and `docs/security/upload-scanning.md:24` to `:28`: production runs the
  structural checks only, the malware scanner is not running, and no page may claim malware
  scanning while that holds.
- **Statement B.** `knowledge-base/40-systems/files-artifacts-and-storage.md:19`: every upload
  passes three layers including our own malware scanner.
  `knowledge-base/20-features/095-file-and-library-components/F095-02-safety-checks-on-uploads-content-inspection-and-ma.md:19`:
  the check asks a self-hosted virus scanner and any failure refuses the file.
- **Evidence.** _code_ and _record_. The pages describe what the code can do when configured,
  which is accurate; they do not say that production runs without it.
- **Impact.** The repository is public; a reader takes the pages as the product's current upload
  protection, which the decision says no page may claim.
- **Resolution.** Knowledge-base maintainers state the production status from the decision on the
  pages; security confirms the wording. No founder decision.

### CX-022 A failed tool turn is billed; a failed plain stream is not

- **Statement A.** `apps/web/app/api/llm/v1/chat/completions/lib/stream-transform.ts:318` to
  `:324`: a plain stream that fails after output is charged nothing.
- **Statement B.** `apps/web/app/api/llm/v1/chat/completions/lib/managed-agent-stream.ts:410`
  onward settles a failed tool turn through `finalizeObservedManagedUsage`, which charges the
  observed usage as completed whenever usage was observed
  (`apps/web/lib/services/managed-usage-accounting-service.ts:563` onward).
- **Evidence.** _code_. Known flaw BILLING-FAILED-TOOL-TURN-BILLS-PARTIAL-01 and open question 2
  (`audit/decisions/open-questions.md`).
- **Impact.** The same failure costs a customer something or nothing depending on whether tools
  were on.
- **Resolution.** Founder answers open question 2; billing aligns the losing path.

### CX-023 The Twilio connector card promises voice calls

- **Statement A.** `apps/web/features/connectors/data/connectors.ts:658`: `capabilitySummary:
'SMS, WhatsApp messages, and voice calls'`.
- **Statement B.** The code has no telephony: the Twilio entry is a chat connector, and no route
  places or receives a call (S51.12 and S51.16 missing on every surface in the capability
  ledger).
- **Evidence.** _code_ for A; _record_ for B (CR-005, 2026-09-27, not re-searched in full).
  `knowledge-base/20-features/051-voice-agent-builder-and-telephony-extensions/F051-07-phone-numbers-and-call-routing.md`
  and `F051-08-outbound-calls.md` record the same gap.
- **Impact.** Customer-facing copy promises a capability the product does not have.
- **Resolution.** Web rewrites the summary to what the connector does in chat; no founder
  decision.

### CX-024 Wire-or-cut rows that later code and decisions overtook

- **Statement A.** `docs/decisions/wire-or-cut.md:211` cuts the embedded MCP Apps host;
  `:424` cuts per-project memory scope because it "exists nowhere"; `:487` upholds the
  model-training decline (`GAP-032`) because customer content is never used for training.
- **Statement B.** Web hosts MCP Apps
  (`apps/web/features/chat/components/messages/cards/McpAppCard.tsx`); project memory scope is
  real (`apps/web/features/projects/components/ProjectSettingsDialog.tsx:85`,
  `packages/contracts/cloud-contracts/src/projects.ts:45` and `:114`); and
  `docs/decisions/2026-11-13-founder-decisions.md:52` (D-2026-11-13-03) lets users allow their
  chats to improve models, which `audit/registers/ui-gaps.csv` GAP-032 now records.
- **Evidence.** _code_ and _record_. Carries CR-022, CR-023 and CR-024. `audit/registers/ui-gaps.csv`
  GAP-259 still calls the training toggle an intentional removal (`Not Planned`).
- **Impact.** An agent reading the ledger concludes three working or decided capabilities are cut.
- **Resolution.** Product integration adds dated superseding rows (the ledger keeps its dated
  rows) and corrects GAP-259; no founder decision.

### CX-025 Feature-surface map cells the code contradicts

- **Statement A.** `audit/ledger/feature-surface-map.json`: every cell of `analyze` waits for an
  entry point that names an analyze mode.
- **Statement B.** The interaction-mode registry has no analyze member, and the ledger
  items the `analyze` row names (S29.01 to S29.06) describe a spreadsheet editor, partly declined by
  D-2026-09-27-02.
- **Evidence.** _code_, read 2026-12-26. Six earlier cells of this row are corrected in the map:
  `event-triggers` mobile, `remote-control` web, `video-generation` mobile, `help` mobile and `byok` api, which carried CR-028 and CR-031, and the
  Chrome `plan-status` cell of CX-016. The generated `docs/product/surface-feature-matrix.json`
  repeats every cell.
- **Impact.** The list keeps a feature nobody can trace.
- **Resolution.** Whether `analyze` stays on the list is a founder question in
  `audit/decisions/open-questions.md`.

### CX-026 The product gaps register lags the code and itself

- **Statement A.** `audit/prior-audits/product-gaps-register.md` (last updated 2026-09-27) keeps
  open: PG-WEB-01 (shortcuts only on `/chat`, `:207`), PG-WEB-02 (`:222`), PG-CHAT-03 (no upload
  progress or retry, `:466`), PG-MOB-07 (`:1122`) and PG-CHROME-08 (no `onInstalled`, `:1251`).
- **Statement B.** `apps/web/shared/components/layout/WebAppShell.tsx:465` mounts
  `useKeyboardShortcuts` on every shell route; `OPEN_SEARCH_SHORTCUT` has its own chord
  (`packages/ui/unified-chat/src/lib/shortcutRegistry.ts`);
  `apps/web/features/chat/components/Composer/AttachmentPreview.tsx:21` to `:28` carries retry;
  `apps/mobile/src/ui/theme/__tests__/accessibilityPreferenceCoverage.test.ts` guards reduced
  motion; `apps/extension/src/background.ts:7718` has `onInstalled`, though no first-run surface.
- **Evidence.** _code_. Carries CR-034 to CR-042, including the register's own conflicts: `:1507`
  counts 47 decision rows while listing more; `:158` and `:561` call AGI-20 and AGI-34 fixed while
  `:1511` lists them open; PG-DESK-10 (`:970`) says five `confirm()` sites and PG-SHARED-05
  (`:779`) says seven.
- **Impact.** The register's execution order points engineers at fixed work.
- **Resolution.** The register's owners close the fixed rows and correct the counts.

### CX-027 Code reachability inventory entries the code contradicts

- **Statement A.** `audit/registers/code-reachability-inventory.json`: `apps/cli#mcp-add-command`
  missing; `apps/github-app#pr-open-update` missing ("never" creates pull requests);
  `apps/web#artifact-versioning` built; `apps/web#unsaved-changes-guard` built;
  `packages/platform#ui-primitives` built for every surface;
  `packages/core-agent#usage-attribution-per-agent` missing because `SubagentResult` carries no
  usage; `apps/mobile#long-press-menu` cites an Alert-based menu at `DrawerContent.tsx:266-290`;
  `apps/ide-extensions#accept-hunk` cites `commandSetup.ts:190-191`.
- **Statement B.** `apps/cli/src/lib.rs:5163` has `McpSubcommand::Add`;
  `apps/web/lib/github-app.ts:943` posts to `/pulls` from `openCloudCodeSessionPullRequest`
  (`apps/web/lib/services/cloud-code-session-service.ts:2912`). `SubagentResult` carries a
  `SubagentUsage` with tokens and cost (`apps/cli/src/subagent.rs:183`, `:250` to `:254`), though
  nothing shows it. The drawer's long press opens `useConversationActions`
  (`apps/mobile/src/features/drawer/components/DrawerContent.tsx:331`, `:516`). `acceptDiff` is
  registered at `apps/extension-vscode/src/core/commandSetup.ts:1037`. The other three are
  _record_ (CR-045): server-side versions are never written, the guard covers only the schedule
  draft, and Chrome and VS Code build their own primitives.
- **Evidence.** _code_ for the first two and the last three, _record_ for the rest. Carries
  CR-045 and three of the six `code-inventory` claim rows of the old register's §3.5 (re-read
  2026-12-05; the other three are in the closed table).
- **Impact.** `check:audit-inventory` reads this file, so wrong statuses steer reachability work.
- **Resolution.** Architecture corrects or regenerates the entries; no founder decision.

### CX-028 UI and capability gap rows the code has overtaken

- **Statement A.** `audit/registers/ui-gaps.csv`: GAP-297 and GAP-298 are Open (no VS Code
  balance, single usage bar) while their own evidence says shipped; GAP-190 is Open (no mobile
  Plugins or Skills entry) while its evidence cites a `skills` drawer item.
  `audit/registers/capability-gaps.csv` CAP-034: the workspace switcher is Deferred.
- **Statement B.** `apps/web/shared/components/layout/AccountMenuItems.tsx:84` to `:87` renders a
  workspace section with `WorkspaceMenuItems`.
- **Evidence.** _code_ for CAP-034; _record_ from each row's own evidence for the rest. Carries
  CR-048; GAP-274 is now `Not Planned` with a stale-claim note, and GAP-155, GAP-161, GAP-177,
  GAP-193 and GAP-283 were corrected on 2026-11-11.
- **Impact.** Gap counts and plans include closed work.
- **Resolution.** Each row's owner sets the status in place; GAP-297 is then re-read against
  D-2026-12-01-09 (plan usage is never shown in credits).

### CX-029 The web release audit against the code and itself

- **Statement A.** `audit/prior-audits/web-public-release-audit.md:1047`: no Code entry in the
  rail (founder decision 2026-09-06); `:164` and `:193` mark Projects and Memory complete.
- **Statement B.** `packages/ui/ui/src/sidebar/Sidebar.tsx:80` and `:178` take `onOpenCode`,
  which renders a Code rail button; Projects and Memory had open defects at the audit's last check
  (_record_, CR-046).
- **Evidence.** _code_ for the rail; _record_ for the rest, including the document's internal
  conflicts (rows that contradict its own fixes, reused WEB IDs, summary counts that do not match).
  Carries CR-046.
- **Impact.** A living release audit misstates the shipped web app.
- **Resolution.** Web edits the audit in place; no founder decision.

### CX-030 Help says sessions last up to 30 days

- **Statement A.** `apps/web/content/support/account-security.md:137`: "The maximum is 30 days."
- **Statement B.** R-10 (`docs/decisions/2026-11-28-recorded-founder-instructions.md:48` to
  `:52`, founder, 2026-11-11): the identity provider's current plan ends sessions seven days
  after sign-in, the server's absolute cap stays as is, and raising any session lifetime needs
  the founder's approval; `scripts/check-session-lifetime-enforcement.mjs` guards it.
- **Evidence.** _record_ (R-10; carries CR-051). The identity provider's plan setting itself was
  not re-read (_unknown_). The server's own cap is 30 days.
- **Impact.** Help copy overstates how long a sign-in lasts.
- **Resolution.** Support content corrects the article and its entry in
  `apps/web/content/support/support-claims.json` together, from R-10. No founder decision: R-10
  already settles it.

### CX-031 Production plan names not yet read on the live site

- **Statement A.** The tree names the plans Premium, Max and Ultra
  (`packages/contracts/types/src/billing-catalog.ts:75`, `:190`).
- **Statement B.** Production showed the retired names before the 2026-11-13 release (CR-050);
  no record shows the live pricing page since.
- **Evidence.** _record_; no entry in `audit/ledger/verification-records.jsonl` reads the live
  pricing page (_unknown_).
- **Impact.** Low: expected resolved by deployment, unconfirmed.
- **Resolution.** QA reads the live pricing page and records it with `pnpm evidence:record`; the
  row closes on that record.

### CX-032 Founder decisions of 2026-10-22 without a decision record

- **Statement A.** `audit/decisions/founder-decisions.md` marks items 2, 9, 17, 18 and 30
  "Decided 2026-10-22", each "Remove once recorded under `docs/decisions/`".
- **Statement B.** No record under `docs/decisions/` states those five answers (search for the
  date and subjects, 2026-12-05).
- **Evidence.** _code_ (search). Carries CR-055.
- **Impact.** AGENTS.md section 11 puts decisions in `docs/decisions/`; agents reading only the
  decision log miss five settled calls.
- **Resolution.** The decision log records them in the founder's wording, then the items close.
  The wording is the founder's.

### CX-033 Stale statements inside code and configuration

- **Statement A.** `packages/ai/model-registry/schema/registry.schema.json:2129`: the task-family
  stage is off unless `AGI_ROUTING_TASK_FAMILY_STAGE=1`. `tools/skill-vetting/README.md:29` cites
  `docs/strategy/PORTING-TRACKER.md`.
- **Statement B.** `packages/ai/routing/src/task-family-routing.ts:73` to `:81`: the stage is on
  unless turned off. The porting tracker does not exist (the README path is allowlisted at
  `scripts/config/reference-integrity-allowlist.json:96`). The doc registry no longer names
  `docs/launch/QA_LEDGER.md`; `scripts/check-documentation-guards.test.mjs:192` keeps the path on
  purpose, as the case the registry must refuse.
- **Evidence.** _code_. Carries CR-057. The `0212_routing_decision_traces.sql` header ("NOT YET
  APPLIED") is also stale but the migration is immutable, so it stays.
- **Impact.** Operators and agents read the wrong default and a tracker path that leads nowhere.
- **Resolution.** Routing fixes the schema description; the documentation-guard owners fix the
  README and the allowlist entry together.

### CX-034 The attachments help article lists six refusal reasons

- **Statement A.** `apps/web/content/support/files-and-attachments.md:28` to `:36`: six reasons a
  file does not go with the message.
- **Statement B.** `apps/web/lib/chat-attachment-policy.ts:34` onward
  (`CHAT_ATTACHMENT_UNAVAILABLE_NOTES`): nine, adding an empty file, a file this account cannot
  reach and a message that already carries as much file data as it can.
- **Evidence.** _code_. Carries CR-058.
- **Impact.** Help leaves out reasons a user can see.
- **Resolution.** Support content extends the article and indexes the new sentences in
  `apps/web/content/support/support-claims.json` in the same change.

### CX-035 Status and scope lines that disagree with use

- **Statement A.** `audit/prior-audits/parity-implementation-matrix.md:3` says `Status: Current`
  and `docs/agent-context/doc-status.json:15` lists it as a current source of truth.
  `SECURITY.md:23` and `PLAN.md:130` speak of six shipping surfaces.
- **Statement B.** `audit/README.md:96` lists the matrix as a paused or dated register.
  `apps/web/lib/surface-status.ts:8` and `:10` mark Desktop and Mobile Coming soon.
- **Evidence.** _code_. Carries the open parts of CR-059.
- **Impact.** Agents treat a paused matrix as current, and the security scope reads as if every
  surface ships.
- **Resolution.** The audit owners decide whether the matrix is current or paused and align both
  places; security and the plan owner reword "shipping" to "product" surfaces.

### CX-036 The API page promises notice of a leaving model, and the two-month rule gives none

- **Statement A.** `apps/web/app/api-docs/page.tsx` (Deprecations): a model that is leaving is
  announced before it goes, carries a `deprecation_date`, and stays listed until that date.
- **Statement B.** `docs/decisions/2026-12-09-two-month-shutdown-window.md` (D-2026-12-09-01): a
  model whose provider shuts it down within two calendar months leaves the app now, on every
  surface.
- **Evidence.** _code_ for A, _record_ for B. `listScheduledModelRetirements` in
  `apps/web/lib/developer-api/model-retirements.ts` fills the page from models that still have a
  managed route, so a model removed under the rule never appears there.
- **Impact.** An API customer who pins a model can lose it up to two months before the provider's
  date, or with no notice, against a public statement.
- **Resolution.** The founder says whether the rule covers API customers
  (`audit/decisions/open-questions.md`). Then either the page is corrected, or a model stays callable
  by its ID after the apps stop offering it. Known flaw MODELS-LEAVING-NOTICE-UNREACHABLE-01 is the
  same gap in the web picker.

### CX-037 Coding sessions on AGI Cloud are copied to account history, and the requirements say none is

- **Statement A.** `docs/product/requirements.md`, CLI-SYNC-001 and VS-SYNC-001: no CLI or VS Code
  session appears in account history without a handoff that shows a preview and asks. DT-CODE-003
  keeps developer sessions out of Cloud chat.
- **Statement B.** `sync_to_account` in `apps/cli/src/agent/mod.rs`, called after each turn in
  `apps/cli/src/agent/chat.rs`, copies a session that runs on AGI Cloud into the account's chat
  history. VS Code and the Desktop's local coding sessions run the same CLI.
- **Evidence.** _code_, read 2026-12-26. Sessions on a local model or on the person's own key are
  refused inside the client. `apps/cli/README.md` and `apps/extension-vscode/README.md` state the
  copying.
- **Impact.** Workspace content of a coding session reaches the chat history on every signed-in app
  without the consent step the requirements promise.
- **Resolution.** The founder chooses (`audit/decisions/open-questions.md`): the code asks first or
  stops, or the three requirements change. Since pull request 741 a rewind also removes the messages
  from the account, which does not settle whether they may be copied there in the first place.

### CX-038 MiniMax is offered on a person's own key, and the decision says never

- **Statement A.** `docs/decisions/2026-11-30-recorded-founder-instructions.md` (D-2026-11-30-09):
  MiniMax's M3 model is approved for managed inference through an authorized commercial provider or
  gateway, never through a customer's own key.
- **Statement B.** `apps/web/lib/byok-providers.ts` (`CLI_KEY_PROVIDERS`) lists MiniMax for a
  person's own key, `apps/cli/src/models/mod.rs` has the provider, and the compiled registry gives
  its direct routes the trust mode `byok`. `/privacy` and `/subprocessors` say MiniMax models are
  reachable only with your own key.
- **Evidence.** _code_, read 2026-12-26. The gateway routes for MiniMax in
  `packages/ai/model-registry/catalog/model-routes.json` are blocked, so the managed service serves
  none of its models: the code does the reverse of the decision on both halves.
- **Impact.** The product offers a path the founder ruled out and does not offer the one approved.
- **Resolution.** The founder keeps or changes the decision (`audit/decisions/open-questions.md`);
  then the key list, the route modes and the two public pages follow.

## Closed on re-check, 2026-12-05

Each closed because the working tree of 2026-12-05 no longer makes the contradiction, or because
it was never one between current owners. Git keeps the full rows; the old register's full text
is `git show ad4140c127:audit/doc-corrections/contradictions-register.md`.

| ID                                         | Closed because                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CX-003                                     | Its criterion half: the S4.39 criterion now reads by plan, percentage and reset on paid plans and Upgrade only on Free (`audit/ledger/ecosystem-capability-ledger.jsonl:116`). Its evidence half, Chrome and VS Code cells citing functions that no longer exist, is open in CX-016.                                                                                                                                                                                                                                                                                              |
| CX-008                                     | `packages/contracts/types/src/product-names.ts:13` to `:22` holds the AGI-prefixed names and `scripts/check-product-names.mjs` enforces them (`0de8f0bc47`). Residual literal "Install AGI CLI" strings (`apps/extension-vscode/src/core/commandSetup.ts:501`) are a hardcoding matter, not a contradiction.                                                                                                                                                                                                                                                                      |
| CX-019                                     | Conditional: closed only once the knowledge-base surface pages edited on 2026-12-05 are committed. In that working tree `knowledge-base/30-surfaces/cli.md:40`, `chrome.md:21` and `vscode.md:197` match `apps/web/lib/surface-status.ts:5` to `:12`; the committed pages at `1171ee1886` still carry the stale state. Reopen under this ID if those edits do not land.                                                                                                                                                                                                           |
| CR-006                                     | The server saves a user message only when the conversation is not temporary (`apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:5164`), and search excludes temporary chats (`apps/web/app/api/search/route.ts:328`, `:379`). Statically checked, not run.                                                                                                                                                                                                                                                                                                        |
| CR-009 to CR-020                           | Verdicts on untracked security-scan snapshots; each was already Fixed or Classified against code, and no tracked document repeats the old claim. Two residues are not contradictions and have no owner yet; they are proposed as known flaws: CR-019's queued live cascade check (only `apps/web/lib/server/organization-erasure.test.ts` covers migration `0273`, statically) and CR-020's missing maximum age for `automation_audit_events` and `plugin_registry_lifecycle_events` (classed `audit_trail`, `apps/web/lib/services/deletion-manifest.ts:263` to `:275`).         |
| CR-021                                     | Pasted and attached content now raises the untrusted leg (`apps/web/app/api/llm/v1/chat/completions/lib/turn-trust-context.ts:52` onward), and the research loop gates its own calls (`research-loop.ts:2382` onward). Statically checked, not run.                                                                                                                                                                                                                                                                                                                               |
| CR-027                                     | Known flaw WEB-DESKTOP-DEVICES-NEVER-WRITTEN-01 says CLI, VS Code and Chrome appear through `device_registrations`; since 2026-12-05 it also says the Desktop heartbeat is implemented through the hosted page and never seen in a run, and `desktop_devices` still has no writer.                                                                                                                                                                                                                                                                                                |
| CR-030, CR-032, CR-033                     | The matrix now defines the api column as the HTTP surface the apps call (`docs/product/surface-feature-matrix.json:28`); Study sends its CSRF token (`apps/web/features/study/components/StudyPage.tsx:11`) and completions read the active study (`request-processor.ts:68`); history cells cite history screens.                                                                                                                                                                                                                                                                |
| CR-043                                     | The external filled checklist is not in the repository and no tracked file cites it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| CR-044, CR-047                             | Dated snapshots. The enterprise checklist audit's header already says it is superseded and must be re-verified; `audit/README.md:96` lists the mobile release audit as paused. Neither is a current owner.                                                                                                                                                                                                                                                                                                                                                                        |
| CR-053                                     | Fixed 2026-12-04 (the name registry took D-2026-12-02-15).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| CR-054                                     | `docs/decisions/2026-09-15-founder-decisions.md:225` onward now marks D-2026-09-15-18 superseded by `docs/decisions/2026-11-28-global-usd-catalog.md`.                                                                                                                                                                                                                                                                                                                                                                                                                            |
| CR-059, third part                         | AGENTS.md section 6 now cites `trust-boundary.test.ts` in four apps, which exist (web, mobile, Chrome, VS Code).                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Old §3.3, six rows                         | The `surface-matrix` rows for `skills` web, `voice` and `global-voice` CLI, `code-sessions` mobile, `event-triggers` web and `memory` VS Code: each map cell records reachability, which holds; the rows compared it with a ledger grade of partial, which is not a contradiction. `help` mobile and `byok` api are open in CX-025.                                                                                                                                                                                                                                               |
| Old §3.5, three rows                       | The `code-inventory` rows for `voice-selection`, `web-search-tool` and `notification-actions`: the status built still holds for the cited code; the rows compared it with a ledger grade of partial. The other three are open in CX-027.                                                                                                                                                                                                                                                                                                                                          |
| Old §3.6                                   | GAP-190 is open in CX-028.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Old §3.1, §3.2, §3.4, §3.8 to §3.11 and §4 | Claim rows from local-only, external or dated sources (the checklist re-audits, the filled checklist, the superseded enterprise checklist, the paused mobile and developer-surface release audits) and 730 document-pair counts, computed in 2026-09 against `21d4395`. The sources are not current owners; the capability ledger owns item status. The old §3 held 1,148 claim rows in all.                                                                                                                                                                                      |
| CX-012 (closed 2026-12-12)                 | `packages/contracts/types/src/sso-release.ts` holds the Coming soon release state (`e4d6aafc4a`), `apps/web/lib/server/sso/sso-route-guard.ts` refuses every SSO admin route while it is `coming_soon`, and `apps/web/app/enterprise/page.tsx` and `apps/web/app/business/page.tsx` carry the label. Statically checked, not run. The one leftover, SCIM user creation failing for a workspace with no verified domain because the blanket refusal also blocks domain verification, is the flaw row POLICY-SSO-COMING-SOON-01 in `registers/known-flaws.md`, not a contradiction. |
| CX-014 (closed 2026-12-12)                 | The CLI shows a Free account only the plan and Upgrade (`apps/cli/src/usage_summary.rs:582` onward, `e44a776e84`); the flaw row CLI-FREE-ACCOUNT-CREDIT-METERS-01 is gone from `registers/known-flaws.md`.                                                                                                                                                                                                                                                                                                                                                                        |
| CX-010 (closed 2026-12-26)                 | `SECURITY.md` no longer names a time: it says reports are reviewed on a best-effort basis and promises no fixed time to acknowledge or fix, as D-2026-12-02-22 and `apps/web/app/security/page.tsx` do.                                                                                                                                                                                                                                                                                                                                                                           |
| CX-017 (closed 2026-12-26)                 | The map's `surfaceNotes` now define a desktop cell as the public Electron app and the hosted web app its window shows, and `internalRoots` marks a cell that sits only in the retained Tauri code. No desktop cell names such a file as its entry any more (counted by script over the map), and the agent-workforce skill says the same.                                                                                                                                                                                                                                         |
