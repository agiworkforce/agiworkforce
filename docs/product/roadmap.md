# Product roadmap past launch: 2027 H1

Status: Current
Owner: Founder + platform lead
Last updated: 2026-12-26

What comes after the public Free launch, built only from recorded decisions, open product choices
and the capability-gaps register. It is a planning view, not a commitment: no date, scope or
feature here is promised to anyone, and the owners it cites win on detail. It does not own the order of
engineering work before launch (`audit/plan/waves.md`), the plan of record (`PLAN.md`) or the launch
steps (`docs/runbooks/public-launch.md`).

The decisions up to 2026-12-25 and the progress of every capability-gap row named here were read on
2026-12-26.

## How to read this page

- **Status of each item.** _Decided_ means a dated record (a D-, R- or E- ID) settles what to
  build. _Approved_ means the register's tracking column records the founder's approval with no
  decision ID. _Proposed_ means a register row asks for the work with neither. _Open_ means
  nobody has decided; the founder or a decision record must settle it first.
- **Progress of each item.** A second word says how far the work is: Implemented on main, Partially
  implemented, In progress, Planned, or Not implemented, with "switched off", "awaiting migration" or
  "not deployed" where true. "Implemented on main" never means that people have it: production on
  2026-12-26 serves pull request 732 of 2026-12-21, and later work waits for a release. An item with a
  CAP number and no progress word has the status `Open` in the register: some code may exist, and the
  acceptance in its row is not met.
- **Quarters are this page's proposal.** The register's Phase 1, Phase 2 and Phase 3
  (`audit/registers/capability-gaps.csv`, lane column) carry no calendar. This page places
  Phase 1 in Q1 2027, Phase 2 in Q2 2027 and Phase 3 after H1. A decided item has a decided
  scope, not a decided quarter. Phase 1 rows that are release blockers or launch work sit under
  Before launch instead, because they cannot wait for a quarter.
- **Owners.** Each CAP row's scope and progress live in the register; open choices live in
  `knowledge-base/10-requirements/open-product-choices.md` and
  `audit/decisions/open-questions.md`; decisions in `docs/decisions/`. Engineering order before
  launch is `audit/plan/waves.md`. Plan numbers are owned by
  `packages/contracts/types/src/billing-catalog.ts` and
  `packages/contracts/types/src/managed-usage-limits.ts`; this page states none.

## How work is ranked

Three rules set the order, and each has an owner.

1. **Release first** (`AGENTS.md` section 13). Release blockers come first, then the demo journeys, then
   parity, then polish and refactoring. `PLAN.md`, "Order of work", states it for the current phase.
2. **Some defects block.** A Critical or High defect stops a release. So does a security, privacy,
   authorization, billing or data-integrity defect of any severity (D-2026-11-28-31). `scripts/check-audit-progress.mjs`
   applies this to every row of `audit/registers/known-flaws.md` and every file in `audit/blockers/`. A
   row is taken out only by an entry in `audit/registers/release-classification.csv` that gives the
   reason, who approved it and the date. Only the founder can waive a Critical or High row, and a security,
   privacy, authorization, billing or data-integrity defect cannot be waived: its entry must show that the
   defect is not of that kind (`not-protected:`).
3. **Everything else is compared on four questions**:

| Question   | What it asks                                                                                     | Where the answer comes from                                                                        |
| ---------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| Impact     | Does it block a demo journey, a launch gate line or a surface? How many people meet it?          | `docs/product/demo-journeys.md`; `docs/product/requirements.md` section 23.4                       |
| Risk       | What happens if we leave it, and can it be undone? Security, privacy, money and data come first. | The defect's row or blocker file                                                                   |
| Effort     | How much work is it? An estimate read from the code is marked "inferred".                        | `effort` column (S, M, L) in `audit/registers/capability-gaps.csv`; the spec's `plan.md`           |
| Dependency | What must exist first: a decision, a migration, an outside approval, or another item?            | `audit/decisions/founder-actions.md`, `audit/decisions/open-questions.md`, the spec's dependencies |

No formula or weighting is recorded, so the order is a judgement with a written reason. An item that
waits for a dependency does not go into the wave before it. Between two items of equal impact and risk
take the smaller. Risk is never lowered to make an item fit.

The classes a defect can have are demo-blocking, release-blocking, important, post-release and optional
(`CLASSES` in the same script). To see what blocks now, run `node scripts/check-audit-progress.mjs`, and
with `--demo` for the demo set. `audit/plan/waves.md` groups all open audit items into waves; it is
generated by `scripts/audit-worklist.mjs`, so change the ledger, not the page.

**Who does it.** The product-prioritization-specialist role proposes the order with one reason a line.
The founder sets the priorities above it, and nobody re-ranks those. An item that should be declined or
deferred needs a decision, recorded in the register's `decision` and `status` columns.

**How an item enters this page.** A gap goes to `audit/registers/capability-gaps.csv` first, a choice to
`audit/decisions/open-questions.md`, a decision to `docs/decisions/`. This page then places it. When the
item needs a spec, `docs/specs/README.md` says how to write and review one. When it is done, remove it
here in the same change that sets its row to Done.

## Launch baseline

- Free is open to every signed-in account (D-2026-12-01-01). Decided.
- No paid plan is sold before 2027-01-01 (R-07). The public release date is to be announced
  (`LAUNCH.publicLabel` in `apps/web/lib/marketing-constants.ts`). Decided.
- Individual plans are Free, Premium, Max and Ultra; Basic is gone (D-2026-12-24-05). Decided.
  Implemented on main, not deployed, awaiting migration 0487 for the default plan of an invite.
- Features that need always-on paid infrastructure (the Remote Control relay and pairing,
  Enterprise SSO on a paid identity tier) say Coming soon and are refused by the server
  (D-2026-12-01-12). Decided. Implemented for Remote Control
  (`packages/contracts/types/src/remote-control-release.ts`); for Enterprise SSO it is a Coming
  soon label on `/enterprise` and a server refusal in
  `apps/web/lib/server/sso/sso-route-guard.ts` (`packages/contracts/types/src/sso-release.ts`).
- Uploads ship with basic checks and no malware scan (D-2026-12-01-10). Decided.

### Home, repository and releases

These change where the product runs and who can read its source, not what a user can do.

- The full stack runs on a Mac Studio, on our own machines and free plans, by 2027-01-01
  (D-2026-12-25-01 and -02). Decided. In progress: the containers, the setup and the way back are written
  and were proven on Linux only, the backup and the recovery with stand-ins for Docker
  (`SELFHOST-BACKUP-UNPROVEN-IN-DOCKER-01`). It was rehearsed on the Mac Studio on 2026-12-29 with made-up data, and production is still on Vercel
  and Neon (`docs/MAC_STUDIO_SETUP.md`, `docs/work/mac-studio-first-run.md`).
- The source repository becomes private once its checks run on our own machines (D-2026-12-24-08, same
  date in D-2026-12-25-02). Decided. Planned: the repository is public, and the runner and download
  switches exist but are off (`docs/runbooks/private-repository.md`).
- The newest models are tested after the deploy, not in a paid run before it (D-2026-12-23-02).
  Decided. The models are implemented on main and not deployed; the test is planned, and the
  certification check stays red until it is done.
- The paused production database returns first, then comes the move to the Mac Studio, and the public
  Free launch follows two calm weeks later (D-2026-12-29-01). Decided. None of the three has happened.

### Before launch, not after it

These are launch work, listed here so the quarters below do not hide them. Their order and gate
are owned by `audit/blockers/`, `scripts/check-audit-progress.mjs` and `audit/plan/waves.md`.

- Release blockers that must close before launch (a security, privacy, authorization, billing or
  data-integrity failure is never waived, D-2026-11-28-31):
  one authoritative billing and usage ledger, a release blocker for managed Cloud
  (D-2026-11-28-10, CAP-079); server-enforced approval on every surface (D-2026-11-28-16,
  CAP-084); trust-boundary enforcement for auxiliary services (D-2026-11-28-34, CAP-096).
  Decided.
- Demo journeys, defined and prepared web first and as early as possible (D-2026-11-28-33 and
  -36, CAP-095, `docs/product/demo-journeys.md`). Decided.

## Q1 2027 (January to March)

### Opening paid plans

- When to open checkout and retire the waitlist. Open: no record names a date; R-07 sets only
  the earliest one, and no checkout opens without the founder's approval (D-2026-11-30-30).
  Gate today: `apps/web/lib/server/billing-waitlist-access.ts` and `docs/product/commercial.md`.
- Revise plan numbers before checkout opens; until then upgrade copy sells models and features
  (D-2026-12-02-05). Decided. Free's new allowance is set (D-2026-12-24-06) and implemented on main, not
  deployed; the numbers are in `packages/contracts/types/src/managed-usage-limits.ts`.
- Pay per use: a person on Free buys credits with no subscription and uses them for 12 months
  (D-2026-12-24-06). Decided. Implemented on main, switched off, awaiting migration 0488 and the
  conditions listed in `docs/runbooks/release-rollback.md`; how it works is in
  `docs/architecture/credits.md`.
- Build the subscriber price-change email before any repricing (D-2026-12-02-21). Decided.
- Downgrades revoke paid services only (D-2026-11-28-28, CAP-093). Decided.
- Open founder questions that touch paid plans: open questions 1, 2, 5, 8, 16 and 18
  in `audit/decisions/open-questions.md` (organization policy over a personal plan, partial output
  billing, Enterprise promotions, two unmapped plan keys, paid project limits, Cloud in the CLI and
  VS Code on Free). Open.

### Trust, safety and privacy hardening (register Phase 1)

- No training for business plans and temporary chats (D-2026-11-28-25 and -26, CAP-091).
  Decided.
- Chrome history and computer-use permission posture (D-2026-11-28-29 and -30, CAP-094).
  Decided.
- App Store privacy labels from a data-flow audit (D-2026-11-28-03, CAP-072); provider privacy
  and retention metadata (D-2026-11-28-05, CAP-074); server-authoritative invitations
  (D-2026-11-28-04, CAP-073). Decided.
- Evidence-backed model registry claims and the chat system prompt gate (D-2026-11-28-18 and
  -24, CAP-086 and CAP-090). Decided.
- Product analytics consent-first, after the provider joins the subprocessor record (E36).
  Decided.
- Restore malware scanning of uploads (`docs/security/upload-scanning.md`). Open: restoring it
  adds a running service, which is a cost decision.

### Models, routing and context

- Cost- and cache-aware context management: Compact, New chat or Continue (D-2026-11-30-20,
  CAP-097). Decided.
- Choose a named inference provider in the picker (D-2026-11-30-03, CAP-102). Decided.
- The newest open-weight models from two named developers (D-2026-12-02-11 and -12). Decided.
  Partially implemented: Moonshot's is on main, not deployed, under the later rule that tests follow the
  deploy (D-2026-12-23-02); Xiaomi's is held out of the catalog (MODELS-HELD-SUCCESSORS-2026-11-30).
- One capability and verification registry (D-2026-11-28-22 and -23, CAP-089, in progress).
  Decided.

### Artifacts and agents (register Phase 1)

- One shared artifact contract and sandboxed renderer, web first, with verified exports and
  documented retention (D-2026-11-28-08 and -11, CAP-077). Decided.
- Proactive personal agent: one thread that briefs the user and follows up, under explicit
  consent (D-2026-11-30-31, CAP-107). Decided. The tiers in `docs/specs/agi-agents/README.md`
  section 2 set the order. Partially implemented: phase 1 of AGI Agents is on main, except the mobile
  part.

### Wire or cut what is already built (register Phase 1)

- Wire: organization plugin governance (CAP-009), synchronized connected files (CAP-018),
  organization browse-domain policy (CAP-019), desktop code-mode panels (CAP-032), branching across
  surfaces (CAP-035), shared mention menu (CAP-041). Proposed.
- Wire or cut: extension directory (CAP-037), navigation tree (CAP-042). Proposed.
- Suppress an irrelevant memory source (CAP-006). Proposed.

### AGI Code

No record sets a quarter for these; they sit here because the first one is built and only its packaging
is missing.

- AGI Code in Desktop is T3 Code's own app with our agent, name and accounts, then the same in the
  browser (D-2026-12-24-02). Decided. Desktop: implemented on main, switched off and not packaged, so no
  installed app shows it (`docs/architecture/desktop.md`, "AGI Code view", Not done). Browser: the website
  has its own coding sessions; T3 Code's app there is planned.
- "Your plan": use a plan the person already pays another company for, in AGI Code on Desktop
  (D-2026-12-24-03). Decided. Planned: nothing in this repository offers it, and release waits for the
  makers' answers (`docs/research/subscription-agents-in-agi-code-2026-12-24.md`).
- AGI plan use in AGI Code starts at Premium (D-2026-12-24-04); the CLI and AGI Code stay closed source
  (D-2026-12-24-07). Decided.

## Q2 2027 (April to June)

### AGI Agents and the cloud computer

- Persistent AGI Agents, built in tiers: what all five named products offer first
  (D-2026-11-30-31; tiers in `docs/specs/agi-agents/README.md` section 2). Decided. Partially
  implemented: phase 1 is on main except the mobile part, and phases 2 to 4 are planned.
- A persistent agent with its own cloud computer (D-2026-11-30-24, CAP-106). Decided.
  Partially implemented: the first phase is on main and switched off for users; the later phases are
  planned (`docs/specs/cloud-computer-agent/README.md`). Switching it on waits for the founder's answers
  under "[Cloud computer agent]" in `audit/decisions/founder-actions.md`.
- Unprompted proactive suggestions under explicit consent (D-2026-11-30-31, CAP-026). Decided.
- Condition-triggered monitoring tasks (CAP-007) and cloud-triggered tasks (CAP-044). Proposed.

### Platform and surfaces (register Phase 2)

- Mobile local inference with downloadable model packs (D-2026-11-28-01, CAP-070). Decided.
- VS Code BYOK setup inside the extension (D-2026-11-28-02, CAP-071). Decided.
- Protected local storage on every platform (D-2026-11-28-06, CAP-075). Decided.
- Provider-independent memory import and scoped memory egress (D-2026-11-28-07 and -27, CAP-076
  and CAP-092). Decided.
- One versioned host protocol (D-2026-11-28-09, CAP-078). Decided.
- Auto ranked by total cost (D-2026-11-30-04, CAP-104). Decided.
- Split resolvers with shared conformance, deterministic registry identity, service vocabulary,
  shared verifier, task identity and cost per task (D-2026-11-28-12 to -15, -17 and -19, CAP-080
  to CAP-083 and CAP-085). Decided.
- Guardian shadow-mode review and free-inference terms revalidation (D-2026-11-28-20 and -21,
  CAP-087 and CAP-088). Decided.
- MCP background tasks, server skills and code mode on the CLI and the desktop's local MCP (CAP-110); the
  hosted half is implemented on main (`docs/specs/mcp-runtime-upgrade/README.md`). Proposed.
- Deployment topology (CAP-003), flex service tier (CAP-021), scored moderation (CAP-024), tenant restrictions (CAP-030), extension
  access enforcement (CAP-036), retrying job queue (CAP-039). Proposed.

## After H1 (register Phase 3)

- Enterprise: mandatory SSO for a verified domain (CAP-098), spend limits per group and user
  (CAP-099), shared connectors on each member's credential (CAP-103), policy-only premiums
  charged to the requiring organization (D-2026-11-30-04, CAP-105, decided), compliance export
  (CAP-017, in progress). The rest proposed.
- Deferred by the register: customer-managed keys, IP allowlist, skill policies, regional
  residency, fraud rules, organization feature enablement, workspace switcher (CAP-001, -004,
  -010, -012, -013, -025, -034).

## Open product choices with no quarter

Each needs a decision, a founder action or a sequencing call before it can be placed.

- Dedicated deep research product, goal intake for tasks (the register still says AGI Work, a choice
  that D-2026-12-24-01 removed), desktop dispatch and routines, live artifacts (CAP-045, CAP-048 to CAP-050; register lane "Product decision", decision Build).
  Approved: the register records founder approval on 2026-08-05 for each, starting after the
  Class-1 closure the same notes name. The quarter is not decided.
- AI-powered artifacts (CAP-052). Blocked: built and off by default, waiting on a founder action
  recorded in `audit/decisions/founder-actions.md` (AI artifacts, DEF-0333).
- Whether the public Desktop ships for Windows and Linux, and in what order (Apps, install and
  updates). Open.
- When Mobile Remote Control and Dispatch return after v1 (Synchronization and continuity;
  R-02). Open.
- Whether to ever switch ads on, and for which plans. Open. Building the pilot with every switch off was
  decided (D-2026-12-08-01) and is implemented on main, switched off (`docs/specs/ads-pilot/README.md`).
- When to switch on the product improvement engine, which sorts what people report and can have agents
  write fixes, and how far those agents may go alone. Open. Implemented on main, switched off, not
  deployed, awaiting migrations 0489 and 0490 (`docs/specs/product-improvement-engine/README.md`).
- Annual prices for individual plans (Team plans already have yearly prices in
  `docs/decisions/2026-11-28-global-usd-catalog.md`), a tier above Ultra, education programs, bundled API credits (Subscriptions and
  plans). Open.
- Memory on or off by default on web (Memory and personalization). Open.
- How many interface languages to offer beyond the complete ones (Settings). Open.
- Multiple accounts per connector (Connectors, apps, plugins and skills). Open.
