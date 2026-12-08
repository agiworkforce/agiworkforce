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
  triggers already make append-only for the app role.
- **D-2026-12-08-06 Only the CEO promotes or rolls back a model family slot.** Engineering may
  propose. The slot's active model lives in the compiled catalog (`model-families.json`), which a
  running server cannot edit, so the console records a proposal and the CEO's approval, and the
  existing `pnpm models:families:*` commands and a deploy execute it. No second routing mechanism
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

The founder's instruction for the security and access choices not listed here: apply established
best practice (least privilege, step-up, tamper-resistant audit, two-person approval for the
riskiest changes where warranted) and record it here instead of asking. He is asked only about
business preferences that cannot be inferred, new recurring cost and irreversible actions.
