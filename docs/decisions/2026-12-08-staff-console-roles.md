# Staff console roles and access

Status: Current
Owner: Web platform (admin) with security review
Last updated: 2026-12-08

The founder asked for a CEO dashboard with everything and separate dashboards for employees on
the company domain, to control resets, usage, purchases, money, inference provider changes, test
accounts, experiments and feature access, and to see statistics. The design is in
`docs/specs/ceo-dashboard/staff-roles.md`; the founder console it extends is
`docs/specs/ceo-dashboard/README.md`.

## Decisions

- **D-2026-12-08-01 Five staff roles under the CEO.** Support, Finance, Operations, Engineering
  and Analyst (founder: "All five"). The CEO is the existing platform admin
  (`AGI_PLATFORM_ADMIN_USER_IDS`) and keeps every capability; that gate stays the top level and
  needs no company email, because the founder signs in with a personal address.
- **D-2026-12-08-02 Access is domain plus verified email plus a role the CEO granted.** A staff
  member needs a primary email that the identity provider reports as `verified`, on a domain in
  configuration (`AGI_STAFF_EMAIL_DOMAINS`; the founder confirmed `agiworkforce.com` and that the
  mailboxes exist), and an active role row the CEO granted. The domain alone grants nothing.
  `unknown` verification is a denial. Checked on every request, so revoking a role is immediate.
- **D-2026-12-08-03 Default deny and not-found.** A route or operator action that is not mapped to
  a capability stays platform-admin only; anyone without access gets 404. A test enumerates every
  admin route and operator action and fails on an unmapped one. Server responses are filtered to
  the role's capabilities; hiding a control in the UI is not enforcement.
- **D-2026-12-08-04 Limits are configuration.** Conservative, per the founder: Support grants up
  to $50 of credits per action and resets usage 20 times a day; Finance grants up to $500 and
  refunds up to $100; anything larger needs the CEO. They live in the audited settings store, not
  in code, and the server enforces them, the daily count inside the write's transaction.
- **D-2026-12-08-05 Step-up, confirmation and audit on every consequential change.** Money,
  usage, routing, flags, test-account and access changes need a fresh step-up proof
  (`requireStepUp`), a `useConfirmAction` that names the consequence, and an audit record with
  actor, role, action, target, before, after and time in `security_audit_logs`, which database
  triggers already make append-only for the app role. The table's owner, which is the service
  connection, is exempt from that trigger (migration 0123 admits it so the retention and erasure
  purges run), so the audit is tamper-resistant against the customer-session role only; the
  residue is `STAFF-AUDIT-OWNER-MUTABLE-01` in `audit/registers/known-flaws.md`.
- **D-2026-12-08-06 Only the CEO promotes or rolls back a model family slot.** Engineering may
  propose. The slot's active model lives in the compiled catalog (`model-families.json`), which a
  running server cannot edit, so the console records a proposal and the CEO's approval, and the
  existing `pnpm models:families` promote and rollback commands and a deploy execute it. No second routing mechanism
  and no hand-edited model ID; the runtime override in the founder-console spec stays blocked on
  its own owner decisions.
- **D-2026-12-08-07 Plan and model overrides only on registered test accounts.** A registry of
  flagged test accounts (the CEO and Engineering create entries; a real customer cannot be added
  once it has a paid subscription or a purchase) is the only place a plan or model override may
  land, and the server checks the registry on every override. Overrides go through the entitlement
  owner, not a flag.
- **D-2026-12-08-08 Staff never see chat content.** Dashboards show account metadata, usage and
  billing, never conversation text. Feedback, tickets and privacy requests stay readable to the
  roles that answer them, as `apps/web/app/privacy/page.tsx` already says; workspace content only
  under the existing support-access grant. Any change that widens what staff can read changes
  those public pages first.
- **D-2026-12-08-09 Runtime provider and route control for all users (founder, later 2026-12-08).**
  The console changes which provider or route serves a model family for everyone without a deploy.
  Large-product practice: a server-side, audited runtime override layered over the generated
  catalogue and resolved through the one seam (model registry and `packages/ai/provider-runtime`);
  staged rollout (cohort or percentage, then everyone) with health gates from routing health; a
  kill switch; one-step rollback to the prior route; never a hand-edited model ID. An override may
  name only a model or route registered in the compiled catalogue, so the catalogue stays the
  ceiling. CEO applies, Engineering proposes (D-06 stands; this supersedes only its "no runtime
  mechanism" clause). The TypeScript and Rust resolvers must agree; any surface difference goes in
  `audit/ledger/feature-surface-map.json`.
- **D-2026-12-08-10 Targeting on every rule.** Flags, experiments, levers, routing overrides and
  limits can target country and region, surface, device class and operating system, app version,
  plan, cohort or account list, and a stable percentage. The existing flag conditions are the base;
  only missing dimensions are added, derived on the server from facts it already trusts (never
  from a client-claimed value that grants access).
- **D-2026-12-08-11 A governed configuration registry, not free-form editing.** Every
  runtime-tunable value has an owner, type, bounds, default, the roles that may change it, an audit
  record and a rollback, built on the platform levers. Constants that operators plausibly need move
  behind it as they are met.
- **D-2026-12-08-12 Ads are built on the ads branch.** This branch reserves `ads.view` (CEO,
  Analyst) and `ads.manage` (CEO) so that panel maps onto roles when both land.
- **D-2026-12-08-13 A plan override is the CEO's alone, and it ends.** An override serves a paid
  plan with no payment behind it, so a role that may register a test account (Engineering) could
  otherwise hand a paid plan to an account it chose, with a second person only in the audit log. A
  security review of the test-account work found that path. Engineering still registers, removes
  and reads test accounts; only the CEO sets or clears the plan (`PATCH /api/admin/test-accounts`
  is platform-admin only, and an Engineering caller gets the same 404 as anyone else). Every
  override also carries an expiry, so a forgotten one stops being served without anyone acting:
  the length is the staff limit `test_account_override_days` (default 30, 1 to 365, changed only
  by the CEO and audited like every other limit), applied when the override is set or renewed and
  recorded in the audit entry with the old expiry. The entitlement owner ignores an override that
  has no expiry or whose expiry has passed, on the database clock, and the console shows when each
  one ends. The change of the limit never rewrites an override already granted.

The founder's instruction for the security and access choices not listed here: apply established
best practice (least privilege, step-up, tamper-resistant audit, two-person approval for the
riskiest changes where warranted) and record it here instead of asking. He is asked only about
business preferences that cannot be inferred, new recurring cost and irreversible actions.
