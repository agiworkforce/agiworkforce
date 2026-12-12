# Product roadmap past launch: 2027 H1

Status: Current
Owner: Founder + platform lead
Last updated: 2026-12-12

What comes after the public Free launch, built only from recorded decisions, open product choices
and the capability-gaps register. It is a planning view, not a commitment: no date, scope or
feature here is promised to anyone, and the owners it cites win on detail.

## How to read this page

- **Status of each item.** _Decided_ means a dated record (a D-, R- or E- ID) settles what to
  build. _Approved_ means the register's tracking column records the founder's approval with no
  decision ID. _Proposed_ means a register row asks for the work with neither. _Open_ means
  nobody has decided; the founder or a decision record must settle it first.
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

## Launch baseline

- Free is open to every signed-in account (D-2026-12-01-01). Decided.
- No paid plan is sold before 2027-01-01 (R-07). The public release date is to be announced
  (`LAUNCH.publicLabel` in `apps/web/lib/marketing-constants.ts`). Decided.
- Features that need always-on paid infrastructure (the Remote Control relay and pairing,
  Enterprise SSO on a paid identity tier) say Coming soon and are refused by the server
  (D-2026-12-01-12). Decided. Implemented for Remote Control
  (`packages/contracts/types/src/remote-control-release.ts`); for Enterprise SSO it is a Coming
  soon label on `/enterprise` and `/business` and a server refusal in
  `apps/web/lib/server/sso/sso-route-guard.ts` (`packages/contracts/types/src/sso-release.ts`).
- Uploads ship with basic checks and no malware scan (D-2026-12-01-10). Decided.

### Before launch, not after it

These are launch work, listed here so the quarters below do not hide them. Their order and gate
are owned by `audit/blockers/`, `scripts/check-audit-progress.mjs` and `audit/plan/waves.md`.

- Release blockers that must close, or be waived under D-2026-11-28-31, before launch:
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
  (D-2026-12-02-05). Decided.
- Build the subscriber price-change email before any repricing (D-2026-12-02-21). Decided.
- Downgrades revoke paid services only (D-2026-11-28-28, CAP-093). Decided.
- Open founder questions that touch paid plans: open questions 1, 2, 5, 8 and 16 to 18 in
  `audit/decisions/open-questions.md` (organization policy over a personal plan, partial output
  billing, Enterprise promotions, two unmapped plan keys, paid project limits, Chrome on Basic,
  Cloud in the CLI and VS Code on Free). Open.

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
- The newest open-weight models from two named developers ship once release certification
  14C.591 completes (D-2026-12-02-11 and -12). Decided.
- One capability and verification registry (D-2026-11-28-22 and -23, CAP-089, in progress).
  Decided.

### Artifacts and agents (register Phase 1)

- One shared artifact contract and sandboxed renderer, web first, with verified exports and
  documented retention (D-2026-11-28-08 and -11, CAP-077). Decided.
- Proactive personal agent: one thread that briefs the user and follows up, under explicit
  consent (D-2026-11-30-31, CAP-107). Decided. The tiers in `docs/specs/agi-agents/README.md`
  section 2 set the order; the spec status is "Phase 1 not started".

### Wire or cut what is already built (register Phase 1)

- Wire: organization plugin governance (CAP-009), synchronized connected files (CAP-018),
  organization browse-domain policy (CAP-019), spreadsheet viewer (CAP-029), desktop code-mode
  panels (CAP-032), branching across surfaces (CAP-035), shared mention menu (CAP-041).
  Proposed.
- Wire or cut: provider batch tier (CAP-016), meeting transcription (CAP-022), extension
  directory (CAP-037), navigation tree (CAP-042), PDF editing (CAP-043). Proposed.
- Suppress an irrelevant memory source (CAP-006). Proposed.

## Q2 2027 (April to June)

### AGI Agents and the cloud computer

- Persistent AGI Agents, built in tiers: what all five named products offer first
  (D-2026-11-30-31; tiers in `docs/specs/agi-agents/README.md` section 2). Decided. The spec
  status is "Phase 1 not started".
- A persistent agent with its own cloud computer (D-2026-11-30-24, CAP-106, in progress). Built
  on unmerged branches with the flag off for users (`docs/specs/cloud-computer-agent/README.md`).
  Decided.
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
- Electron local-runtime host bridge (CAP-067, wire or cut), deployment topology (CAP-003), flex
  service tier (CAP-021), scored moderation (CAP-024), tenant restrictions (CAP-030), extension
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

- Dedicated deep research product, AGI Work goal intake, desktop dispatch and routines, live
  artifacts (CAP-045, CAP-048 to CAP-050; register lane "Product decision", decision Build).
  Approved: the register records founder approval on 2026-08-05 for each, starting after the
  Class-1 closure the same notes name. The quarter is not decided.
- AI-powered artifacts (CAP-052). Blocked: built and off by default, waiting on a founder action
  recorded in `audit/decisions/founder-actions.md` (AI artifacts, DEF-0333).
- Whether the public Desktop ships for Windows and Linux, and in what order (Apps, install and
  updates). Open.
- When Mobile Remote Control and Dispatch return after v1 (Synchronization and continuity;
  R-02). Open.
- Whether to ever show ads on lower plans (Subscriptions and plans). Open; nothing is decided.
- Annual prices for individual plans (Team plans already have yearly prices in
  `docs/decisions/2026-11-28-global-usd-catalog.md`), a tier above Ultra, education programs, bundled API credits (Subscriptions and
  plans). Open.
- Memory on or off by default on web (Memory and personalization). Open.
- How many interface languages to offer beyond the complete ones (Settings). Open.
- Multiple accounts per connector (Connectors, apps, plugins and skills). Open.
