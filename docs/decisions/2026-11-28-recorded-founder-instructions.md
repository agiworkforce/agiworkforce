# Founder instructions recorded from agent notes, 2026-11-28

Status: Current
Owner: Founder, recorded by the agent-contract work
Last updated: 2026-11-28

Instructions the founder gave in working sessions between 2026-10-09 and 2026-11-27 that, until
this record, existed only in a coding agent's private notes, which no other agent, clone or reader
can see (D-2026-11-28-35). Each keeps its original date. Where the code or another repository
document already enforces or states it, that owner is named and wins on detail. Account
identifiers, contact addresses and internal cost figures are deliberately left out.

## Releases and infrastructure

- **R-01 Deploys happen only on the founder's word (2026-10-09, 2026-10-18).** Nothing is deployed
  to production or staging, no production migration is applied and no deployment workflow is
  dispatched unless the founder asks for that deploy in the current request. Pushing to `main` is
  not a deploy request. Owner: `AGENTS.md` section 6, `docs/development/ci-and-deploys.md`.
- **R-02 No Remote Control relay deploy until told (2026-11-13).** The relay on Fly is not deployed,
  scaled or reconfigured, and no Fly secret is set, until the founder says so; a web deploy does
  not include the relay, and Remote Control may show an error meanwhile. The phone app hides
  Remote Control and Send to Desktop in version 1 until the relay is up (`companion` and `dispatch`
  in `apps/mobile/lib/v1FeatureFlags.ts`).
- **R-03 Build before migrating.** A production release builds the candidate without promoting it
  first, then takes a database backup branch, applies migrations, probes and promotes, so no
  migration is applied for code that does not build. Owner: `docs/runbooks/release-rollback.md`.
  Later: D-2026-12-03-02 removed the backup branch step. No backup or rehearsal branch is made unless the
  founder asks for one. The rest of the order stands.
- **R-04 A blocked Vercel deploy is an account matter (2026-11-21).** A deploy that prints
  "Building..." and then "Not authorized" is blocked because the commit author's address is not
  verified on the deploying Vercel account; the fix is to verify that address in the account
  settings, never to rewrite commit authorship. Owner: `docs/development/troubleshooting.md`.

## Accounts and plans

- **R-05 Free usage screens show only Upgrade (repeated, recorded 2026-10-22).** A Free account
  sees no meters, balances, allowances or limit lines on any usage screen or widget on any
  surface, only the upgrade action. Owner: `apps/web/features/settings/sections/UsageSection.tsx`,
  held by its test "shows a free account an upgrade prompt and no usage meters".
- **R-06 Plan names (2026-11-08).** The paid plans read Premium, Max and Ultra (internal ids `pro`,
  `max`, `max_15x`). Owner: `packages/contracts/types/src/billing-catalog.ts`.
- **R-07 No subscription sales before 2027-01-01 (2026-11-15).** Owner:
  `docs/product/commercial.md`.
- **R-08 18 and over on every consumer surface (2026-11-20).** Web, desktop, mobile, CLI and
  extensions require 18 or over, superseding the earlier 13+ policy; the decision is held by the
  server, never by a client session alone, no birth date is kept, and stricter regional rules
  still apply. Owner: `ACCOUNT_MINIMUM_AGE` and the age gate in code.
- **R-09 Review accounts can sign in with a password (2026-11-20).** Store review accounts sign in
  with email and password, not only an emailed code; production sign-up requires a password.
- **R-10 Session lifetime (2026-11-11).** A signed-in phone user should never see "Session
  Expired"; when a session does end, a quiet sign-in screen returns them. The identity provider's
  current plan ends sessions seven days after sign-in and the server's absolute cap stays as is;
  raising any session lifetime needs the founder's approval. Guard:
  `scripts/check-session-lifetime-enforcement.mjs`.

## Product

- **R-11 Artifacts follow Claude's presentation (2026-10).** A collapsible activity row, a compact
  artifact card (title, label, Share, Open), an auto-opening side panel and an Outputs list with a
  count; no full-width live widgets.
- **R-12 One fix, every surface.** A defect found on one surface is searched for and fixed on the
  others. Owner: `AGENTS.md` section 3.
- **R-13 Minimal copy and chrome (2026-10-24 to 2026-11-27).** Screen helper text is at most one
  short sentence with details behind a link; in-product notices fit on one line. Owner:
  `docs/product/experience-contract.md` section 2.
