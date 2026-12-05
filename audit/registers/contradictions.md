# Contradictions register

Status: Current
Owner: Principal architect (register); each row names the owner who resolves it
Last updated: 2026-12-04

Every open place where two owners of the same question (AGENTS.md section 2) say different
things: a decision record against code or a product document, two documents describing one
feature differently, a client against its server, two server paths applying one rule two ways,
a registry against the code that enforces the rule, a surface that differs with no
`audit/ledger/feature-surface-map.json` entry, or a plan rule stated two ways. Rows were read on
the tree at `5a92ab1ae6`. All paths are from the repository root.

A row never picks a side. It records both statements, the evidence, the impact, the owner who
resolves it and whether only the founder can. Product questions for the founder stay in
`audit/decisions/open-questions.md`, blockers in `audit/blockers/` and defects in
`audit/registers/known-flaws.md`. When one side of a contradiction is already one of those, the
row stays short: it names both statements and points to that ID, which carries the fix.

The dated register of 2026-09-27, `audit/doc-corrections/contradictions-register.md` (CR-005 to
CR-059), compares documents with the code at `21d4395`. Where an entry there and a row here
cover one contradiction, the row here is the live one: CX-004 for CR-049 and CX-009 for CR-056.
CR-053 is the older, opposite direction of CX-008.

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
next free CX number; numbers are never reused. CX-018 is retired: it was folded into CX-001.

## Summary

| ID     | Subject                                                          | Resolver                             | Founder decision    |
| ------ | ---------------------------------------------------------------- | ------------------------------------ | ------------------- |
| CX-001 | The CLI is released, the site says Coming soon, blocker 14       | Release engineering, web             | No                  |
| CX-002 | No surface held back, and Cloud in CLI and VS Code paid          | Founder (open question 18)           | Yes                 |
| CX-003 | The usage dashboard criterion against Upgrade-only Free          | Product, QA                          | No                  |
| CX-004 | The 30-day purge promise against a purge that is off             | Founder action, web                  | No (action pending) |
| CX-005 | Paid plan project limits                                         | Founder (open question 16)           | Yes                 |
| CX-006 | Chrome Cloud chat on Basic                                       | Founder (open question 17)           | Yes                 |
| CX-007 | Ultra's scheduled task count                                     | Backend                              | Conditional         |
| CX-008 | AGI-branded product names against the names registry             | Contracts, every surface             | No                  |
| CX-009 | One active surface at a time against six-surface parity          | Founder, product                     | Yes                 |
| CX-010 | Security report acknowledgement time                             | Security                             | No                  |
| CX-011 | How price changes are announced and when they apply              | Legal and policy, billing            | No                  |
| CX-012 | Enterprise single sign-on: Coming soon or built                  | Security, web                        | No                  |
| CX-013 | Which plans get Remote Control                                   | Contracts, product                   | No                  |
| CX-014 | The CLI shows usage meters to Free accounts                      | CLI                                  | No                  |
| CX-015 | Mobile's Free usage screen                                       | Founder (open question 14)           | Yes                 |
| CX-016 | Plan usage on Chrome                                             | Chrome; founder for an exception     | Conditional         |
| CX-017 | What a Desktop cell in the feature-surface map means             | Architecture, QA                     | No                  |
| CX-019 | Surface pages in the knowledge base against the release state    | Knowledge-base maintainers           | No                  |
| CX-020 | Upload malware scanning in the knowledge base against D-12-01-10 | Knowledge-base maintainers, security | No                  |
| CX-021 | Chrome says a deleted account chat cannot be recovered           | Chrome                               | No                  |
| CX-022 | A failed tool turn is billed; a failed plain stream is not       | Founder (open question 2), billing   | Yes                 |

## Rows

### CX-001 The CLI is released, the site says Coming soon, and blocker 14 says not yet

- **Statement A.** `docs/decisions/2026-12-01-free-and-plan-limits.md:72` (D-2026-12-01-11): the
  CLI is released; `SURFACE_STATUS.cli` becomes available once it has been exercised in a real
  terminal against localhost.
- **Statement B.** `apps/web/lib/surface-status.ts:9`: `cli: COMING_SOON_LABEL`.
- **Statement C.** `audit/blockers/14-desktop-and-vscode-need-unpublished-cli.md:6` to `:7`
  (re-checked 2026-12-04): the published 0.0.1 carries a never-run defect and should not be
  announced; the CLI is marked available only after a fixed release, an `install.sh` smoke and
  recorded runs.
- **Evidence.** _code_ for A and B. _runtime_: CLI records against a localhost debug build driven
  by a test harness exist, `audit/ledger/verification-records.jsonl:89` to `:94` and `:97` to
  `:98` (S72.10, S72.18, S78.19, S78.24, 2026-12-04, outcomes pass, partial and fail), while
  blocker 14 line 8 says no CLI runtime record exists. _unknown_: whether those runs meet the
  decision's "real terminal" condition.
- **Impact.** The decision reads as permission to flip the label while the blocker forbids it
  until a fixed release ships. Meanwhile `apps/web/lib/surface-status.ts:11` marks VS Code
  Available now and `apps/extension-vscode/src/core/commandSetup.ts:500` to `:512` offers to
  install the CLI the site calls Coming soon (folded in from the retired CX-018).
- **Resolution.** Release engineering keeps the label as it is until blocker 14 closes, then
  flips `SURFACE_STATUS.cli` with its distribution-state test and records the runs. The decision
  record gains a line that release follows blocker 14; that line amends a founder record, so the
  founder confirms it. Blocker 14 line 8 is corrected to name the existing records.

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
- **Resolution.** Founder answers open question 18 (`audit/decisions/open-questions.md:98`); the
  catalog, the CLI paywall and `commercial.md` then follow.

### CX-003 The usage dashboard criterion against Upgrade-only Free

- **Statement A.** The S4.39 criterion, `audit/ledger/ecosystem-capability-ledger.jsonl:116` and
  `knowledge-base/10-requirements/capabilities/004-signed-in-application-destinations.md:303`:
  a usage dashboard shows usage against plan limits per window "(session/weekly/credits)".
- **Statement B.** `docs/decisions/2026-12-02-founder-decisions.md:37` (D-2026-12-02-06): Free's
  usage screen is Upgrade-only on every surface; `docs/decisions/2026-12-01-free-and-plan-limits.md:57`
  (D-2026-12-01-09): plan usage is never shown in credits.
- **Evidence.** _runtime_: `audit/ledger/verification-records.jsonl:80` (S4.39, web, Free, pass)
  passes against D-2026-12-02-06 and says it does not meet the criterion's meter wording. _code_:
  the ledger's Chrome and VS Code cells cite `buildQuotaWindowRow`, `renderModelUsage` and
  `creditWindowRows`, none of which exist in `apps` or `packages` any more.
- **Impact.** The ledger marks every surface done against a criterion no Free surface may meet, on
  evidence that is partly gone.
- **Resolution.** Product rewrites the criterion as percentage and reset per window, paid plans
  only, Upgrade-only on Free; QA re-audits the Chrome and VS Code cells.

### CX-004 The 30-day purge promise against a purge that is off

- **Statement A.** `apps/web/app/privacy/page.tsx:731`: a deleted conversation can be restored
  for 30 days, then a daily job permanently deletes it.
  `docs/decisions/2026-12-02-founder-decisions.md:70` (D-2026-12-02-16) confirms the purge.
- **Statement B.** `apps/web/app/api/cron/purge-soft-deleted-resources/route.ts:21` to `:26`
  returns "disabled" unless the platform lever is on; `apps/web/lib/feature-flags/platform-levers.ts:75`
  to `:79` makes it off when unset.
- **Evidence.** _code_ for both. _unknown_: the production lever value today. Supersedes CR-049;
  known flaw WEB-RECENTLY-DELETED-PURGE-DISABLED-01 and the founder action at
  `audit/decisions/founder-actions.md:50`.
- **Impact.** A published privacy commitment that may not hold; release-blocking class (privacy).
- **Resolution.** The founder turns the lever on after the recovery check the action names; web
  verifies one `soft_deleted_resources_purged` log line. The decision is made; only the action is
  open.

### CX-005 Paid plan project limits

- **Statement A.** `docs/product/definition.md:298` to `:302`: Basic 5, Premium 25, Team 25
  projects.
- **Statement B.** `packages/contracts/types/src/billing-catalog.ts:761`, `:780`, `:820`: no set
  project limit on Basic, Premium or Team.
- **Evidence.** _code_ and _record_; `docs/product/definition.md:315` to `:318` names the gap.
- **Impact.** Pricing copy and the enforced limit can disagree once checkout opens.
- **Resolution.** Founder answers open question 16; the losing side is corrected.

### CX-006 Chrome Cloud chat on Basic

- **Statement A.** `docs/product/definition.md:298`: Basic has no managed developer surfaces,
  which the 2026-07-18 table counts Chrome among.
- **Statement B.** `packages/contracts/types/src/billing-catalog.ts:338` gives `managed_chat`
  to every Cloud tier, and `apps/web/lib/free-chat-surface-policy.ts:104` maps Chrome to it, so
  Basic gets Chrome Cloud chat.
- **Evidence.** _code_ and _record_ (`docs/product/definition.md:397`).
- **Impact.** Basic receives what the plan table withholds, while Free receives it by E35.
- **Resolution.** Founder answers open question 17.

### CX-007 Ultra's scheduled task count

- **Statement A.** `docs/decisions/2026-12-01-free-and-plan-limits.md:40` to `:42`
  (D-2026-12-01-05): Ultra's scheduled task count is the one the founder approved.
- **Statement B.** `packages/contracts/types/src/billing-catalog.ts:809` to `:811` holds Ultra at
  `PLATFORM_SCHEDULE_RUNS_PER_SWEEP`, lower than the approved count, and says so in a comment.
- **Evidence.** _code_.
- **Impact.** Ultra subscribers get fewer schedules than the decision and any copy derived from it.
- **Resolution.** Backend grows the per-sweep ceiling; no founder decision for that. Stating an
  interim limit instead amends a founder-owned record, and a larger sweep that adds recurring
  cost is a cost question: either goes to the founder.

### CX-008 AGI-branded product names against the names registry

- **Statement A.** `docs/decisions/2026-12-02-founder-decisions.md:67` to `:69`
  (D-2026-12-02-15): products are AGI Chat, AGI Code, AGI Desktop, AGI Mobile, AGI CLI, AGI
  Extension and AGI Work, superseding the plain-names direction of 2026-11-07.
- **Statement B.** `packages/contracts/types/src/product-names.ts:7` to `:16`: plain names (Chat,
  Mobile, Desktop, CLI, Extension, Code, Work); `scripts/check-product-names.mjs:2` to `:6`
  treats the `AGI` prefix (`PRODUCT_COPYRIGHT_NAME`, `product-names.ts:3`) as store-facing only.
- **Evidence.** _code_. Rendering is mixed: `apps/web/app/chrome-extension/page.tsx:15` and
  `apps/web/lib/device-steps/device-clearance-step.ts:101` to `:102` compose the branded name;
  `apps/web/app/web/page.tsx:29` and `apps/web/app/auth/desktop/DesktopSignInHandoff.tsx:22`
  use the plain one; `apps/extension-vscode/src/core/commandSetup.ts:500` hardcodes "Install
  AGI CLI". 643 of 648 source lines in `apps` that read `PRODUCT_NAMES` add no prefix on the same
  line; composition on another line is not counted, so that is an upper bound.
- **Impact.** The registry and its guard encode the superseded direction, so plain names keep
  shipping wherever a consumer does not compose the prefix itself.
- **Resolution.** Contracts decides one owner for the branded name (the registry value or one
  composing helper), `check:product-names` enforces it, and surfaces stop hardcoding names
  (AGENTS.md section 4).

### CX-009 One active surface at a time against six-surface parity

- **Statement A.** `docs/product/requirements.md:35` to `:40`, `docs/product/definition.md:50`
  to `:53` and `docs/decisions/README.md:123` to `:127` (item 20, founder decision 2026-09-21):
  one surface is active at a time; the next begins only after the active one passes its release
  gates.
- **Statement B.** `docs/decisions/2026-12-02-founder-decisions.md:25` to `:28` (D-2026-12-02-03):
  the harness works alike on all six surfaces; `apps/web/lib/surface-status.ts:7` to `:12` marks
  Web, VS Code and Chrome Available now.
- **Evidence.** _code_ and _record_. Covers CR-056.
- **Impact.** Agents following the product documents or the decision log may refuse
  cross-surface work the founder now directs.
- **Resolution.** Founder confirms whether the 2026-09-21 serial order is retired; product then
  corrects `requirements.md`, `definition.md` and item 20 of `docs/decisions/README.md`.

### CX-010 Security report acknowledgement time

- **Statement A.** `SECURITY.md:18`: expect an acknowledgement within three business days.
- **Statement B.** `docs/decisions/2026-12-02-founder-decisions.md:84` (D-2026-12-02-22): no
  fixed acknowledgement time on any page; `apps/web/app/security/page.tsx:658` says so.
- **Evidence.** _code_.
- **Impact.** A public commitment the founder withdrew, on the repository's security policy.
- **Resolution.** Security, with legal and policy for the wording, corrects `SECURITY.md`.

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

### CX-012 Enterprise single sign-on: Coming soon or built

- **Statement A.** `docs/decisions/2026-12-01-free-and-plan-limits.md:74` to `:77`
  (D-2026-12-01-12): Enterprise single sign-on on a paid identity tier is labelled Coming soon on
  every surface and refused by the server.
- **Statement B.** `apps/web/app/enterprise/page.tsx:107` to `:117` and
  `apps/web/app/business/page.tsx:120` present single sign-on as built; `apps/web/app/api/admin/sso/route.ts`
  gates on plan and role (`apps/web/lib/server/sso/sso-access.ts:20` to `:22`). No release state
  for it exists in `packages/contracts/types/src`.
- **Evidence.** _code_ and _record_: the dependency on the paid identity tier is established.
  `audit/decisions/founder-actions.md:579` to `:582` says enterprise connections are a paid
  identity-provider feature, and `apps/web/lib/server/sso/clerk-enterprise-connections.ts:139`
  to `:143` turns the vendor's 402 or 403 into `not_entitled`. That refusal is a passthrough of
  a vendor error, not a release state or label.
- **Impact.** Enterprise copy presents as available what the decision says is Coming soon.
- **Resolution.** Security and web add a release state, label and server refusal like Remote
  Control's (`packages/contracts/types/src/remote-control-release.ts`); no founder decision. The
  purchase itself is the founder action already filed at `audit/decisions/founder-actions.md:579`.

### CX-013 Which plans get Remote Control

- **Statement A.** `packages/contracts/types/src/feature-registry.json:194`: the Remote Control
  feature is gated on `developer_surfaces` (Premium and up).
- **Statement B.** `packages/contracts/types/src/billing-catalog.ts:344`: `remote_control` is
  `PAID_TIERS` (Basic and up), and the server enforces that
  (`apps/web/lib/feature-flags/remote-control-gate.ts:84`); `docs/product/definition.md:320` to
  `:321` says paid plans.
- **Evidence.** _code_. The registry gate is exposed by `featureGate()`
  (`packages/contracts/types/src/feature-registry.ts:119`), which has no caller in `apps` or
  `packages`; interaction modes read their own `gates.entitlement`
  (`packages/contracts/types/src/interaction-modes.ts:180`, `:210`). No runtime reader of the
  registry gate (_inferred_ from search).
- **Impact.** Two contracts own one entitlement. The risk is latent: the first consumer of the
  registry gate would refuse Basic. The feature itself is Coming soon (E31).
- **Resolution.** Contracts makes one owner for the gate and aligns the other with
  `definition.md`; no founder decision.

### CX-014 The CLI shows usage meters to Free accounts

- **Statement A.** D-2026-12-02-06 (`docs/decisions/2026-12-02-founder-decisions.md:37`): Free's
  usage screen is Upgrade-only on every surface.
- **Statement B.** `apps/cli/src/usage_summary.rs:609` to `:663`: `render_account_usage` prints
  percentage windows, a purchased-credits line and an "Add credits" link with no Free branch.
- **Evidence.** _code_. _runtime_: `audit/ledger/verification-records.jsonl:98` (S72.18, cli,
  Free, partial, 2026-12-04). The fix is known flaw CLI-FREE-ACCOUNT-CREDIT-METERS-01, whose
  symptom and `docs/product/commercial.md:55` call them credit meters; they are percentage meters.
- **Impact.** Free CLI users see meters the decision forbids.
- **Resolution.** The CLI adds the Free branch under the flaw ID; the flaw row's wording is
  corrected.

### CX-015 Mobile's Free usage screen

- **Statement A.** D-2026-12-02-06: Upgrade-only on every surface.
- **Statement B.** `apps/mobile/src/features/settings/cloud-usage/index.tsx:953` to `:956`: with
  purchases off, Free sees its plan and reset time and no Upgrade.
- **Evidence.** _code_; `docs/product/commercial.md:51` to `:54` records the difference.
- **Impact.** The rule cannot hold literally on a build that sells nothing.
- **Resolution.** Founder answers open question 14.

### CX-016 Plan usage on Chrome

- **Statement A.** `docs/decisions/2026-12-01-free-and-plan-limits.md:57` (D-2026-12-01-09): every
  surface shows a subscription's usage as the percentage used and when it resets.
- **Statement B.** `docs/product/definition.md:124` and `docs/product/commercial.md:98`: Chrome
  has no usage dashboard on any plan. `apps/extension/src/side_panel.ts:13426` to `:13434` shows
  only a warning banner near a limit.
- **Evidence.** _code_; no percentage view found in `apps/extension/src` (_inferred_ from
  search). No feature in `audit/ledger/feature-surface-map.json` lists S4.39; the nearest,
  `plan-status`, has an unsettled Chrome cell (`:1313`) saying nothing was found rendering the
  plan.
- **Impact.** A paid Chrome user cannot see usage the decision promises everywhere.
- **Resolution.** Chrome builds the view; no founder decision for that. Making Chrome an exception
  to D-2026-12-01-09 is the founder's, and is then recorded in the feature-surface map.

### CX-017 What a Desktop cell in the feature-surface map means

- **Statement A.** `.agents/skills/agent-workforce/SKILL.md:24`: the desktop cell means the public
  Electron app; `AGENTS.md:98`: a change to `apps/desktop/src` never reaches the Electron window.
- **Statement B.** `audit/ledger/feature-surface-map.json:15`: a present desktop cell may describe
  internal Tauri reachability. 27 of 54 desktop cells name an entry under `apps/desktop/src`
  (for example `:256`).
- **Evidence.** _code_ (count by script over the map).
- **Impact.** Parity reads and the generated surface matrix can credit the public Desktop with
  code it never runs.
- **Resolution.** Architecture and QA re-point those cells at the hosted web entry the Electron
  window loads, or mark them as internal; then align the skill and the map note.

### CX-019 Surface pages in the knowledge base against the release state

- **Statement A.** `apps/web/lib/surface-status.ts:7` to `:12`: Web, VS Code and Chrome are
  Available now; `audit/blockers/14-desktop-and-vscode-need-unpublished-cli.md:5`: `v-cli-0.0.1`
  was published on 2026-11-21.
- **Statement B.** `knowledge-base/30-surfaces/cli.md:176`: only web is Available now;
  `knowledge-base/30-surfaces/cli.md:208`: no published release;
  `knowledge-base/30-surfaces/vscode.md:255`: VS Code is Coming soon;
  `knowledge-base/30-surfaces/chrome.md:193`: Chrome's public status is still Coming soon, and
  `:241` asks whether it is in the Chrome Web Store, while the same page at `:155` reports the
  listing and Available now.
- **Evidence.** _code_. At the pages' review revision `f51d16e747` every surface except web was
  Coming soon, so the pages were true then and are stale now (_code_, `git show`).
- **Impact.** Agents told to read the knowledge base before source (AGENTS.md section 13) start
  from a release state two surfaces out of date.
- **Resolution.** Knowledge-base maintainers correct the three pages from `surface-status.ts` and
  blocker 14, citing them instead of restating the labels.

### CX-020 Upload malware scanning in the knowledge base against D-2026-12-01-10

- **Statement A.** `docs/decisions/2026-12-01-free-and-plan-limits.md:67` to `:71`
  (D-2026-12-01-10) and `docs/security/upload-scanning.md:24` to `:28`: production runs the
  structural checks only, the malware scanner is not running, and no page may claim malware
  scanning while that holds.
- **Statement B.** `knowledge-base/40-systems/files-artifacts-and-storage.md:19`: every upload
  passes three layers including our own malware scanner; `:169`: cloud uploads are scanned on our
  servers. `knowledge-base/20-features/095-file-and-library-components/F095-02-safety-checks-on-uploads-content-inspection-and-ma.md:19`
  and `:40`: the check asks a self-hosted virus scanner and any failure refuses the file.
- **Evidence.** _code_ and _record_. The pages describe what the code can do when configured,
  which is accurate; they do not say that production runs without it.
  `knowledge-base/40-systems/security-and-privacy.md:204` marks the production setting unknown,
  which the decision now answers.
- **Impact.** The repository is public; a reader takes the pages as the product's current upload
  protection, which the decision says no page may claim.
- **Resolution.** Knowledge-base maintainers state the production status from the decision on the
  three pages; security confirms the wording. No founder decision.

### CX-021 Chrome says a deleted account chat cannot be recovered

- **Statement A.** `apps/extension/_locales/en/messages.json:304` (used at
  `apps/extension/src/side_panel.ts:12561`): deleting a chat from the device and the account
  "cannot be recovered".
- **Statement B.** `apps/web/app/privacy/page.tsx:731` and D-2026-12-02-16
  (`docs/decisions/2026-12-02-founder-decisions.md:70`): a deleted conversation can be restored
  for 30 days.
- **Evidence.** _code_ for both statements. _record_: known flaw EXT-CHAT-DELETE-RECOVERY-COPY-01
  says the server moves it to Recently deleted, which carries the fix.
- **Impact.** A client tells the user the opposite of the server and the privacy policy; a user
  who would have restored the chat believes it is gone.
- **Resolution.** Chrome corrects the copy under the flaw ID; no founder decision.

### CX-022 A failed tool turn is billed; a failed plain stream is not

- **Statement A.** `apps/web/app/api/llm/v1/chat/completions/lib/stream-transform.ts:318` to
  `:324`: a plain stream that fails after output is charged nothing.
- **Statement B.** `apps/web/app/api/llm/v1/chat/completions/lib/managed-agent-stream.ts:410` to
  `:423` settles a failed tool turn through `finalizeObservedManagedUsage`, which charges the
  observed usage as completed whenever usage was observed
  (`apps/web/lib/services/managed-usage-accounting-service.ts:563` to `:631`).
- **Evidence.** _code_. Recorded as known flaw BILLING-FAILED-TOOL-TURN-BILLS-PARTIAL-01 and open
  question 2 (`audit/decisions/open-questions.md:36` to `:38`).
- **Impact.** The same failure costs a customer something or nothing depending on whether tools
  were on.
- **Resolution.** Founder answers open question 2; billing aligns the losing path.
