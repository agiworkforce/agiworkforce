# Staff console roles and access

Status: Current
Owner: Web platform (admin) with security review
Last updated: 2026-12-10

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

- **D-2026-12-08-14 Device class and operating system are advisory dimensions (completes
  D-10's targeting list).** The server reads a coarse device class (desktop, mobile, tablet) and an
  operating-system family (windows, macos, linux, ios, android, chromeos), never a version, model
  or screen, from the default low-entropy client hints (`Sec-CH-UA-Platform`, `Sec-CH-UA-Mobile`)
  and, where a browser sends none, a User-Agent read bounded to 512 characters
  (`apps/web/lib/server/request-context-dimensions.ts`). An automated client reads as unknown. The
  caller sets every one of those headers, so the result is a hint: it may steer a rollout or an
  experiment and fill a statistic, and it never decides an entitlement, a price, a limit, an
  access check or any security control. What makes that true in code, not only in prose: the types
  and the module are named advisory; a test lists every source file that may mention them and
  fails on any other, so no billing, entitlement, credit, auth or routing path can import them;
  the flag evaluator withholds both dimensions from every flag another control owns (billing,
  platform levers, routing, rollout, capability, model, provider and route kill switches, the
  tenant lockdown, and the inference kill switches) and the flag service refuses to save such a
  condition on one; a rule cannot name `unknown`, so a request whose device could not be told
  matches no rule that names a device or system; and nothing is read from an event body.
  - **Research (read 2026-12-08; findings stated as the pages state them).** LaunchDarkly's
    client-side SDK documentation says a client-side SDK "can be compromised by end users who
    unpack a mobile app" and that its evaluation is limited to the current context for that
    reason (https://launchdarkly.com/docs/sdk/concepts/client-side-server-side, "Security and
    privacy"); its targeting rules select device and application context attributes the same way
    as any other attribute (https://launchdarkly.com/docs/home/flags/target-rules). Statsig infers
    browser, operating system and device from the user agent and lets a caller set `deviceOS`
    and similar fields explicitly (https://docs.statsig.com/feature-flags/conditions); its page
    does not discuss spoofing. Unleash treats the context as caller-provided fields and says
    nothing on trusting them (https://docs.getunleash.io/concepts/unleash-context). GrowthBook's
    Auto-Attributes plugin sets `deviceType` and `browser` locally in the browser for targeting
    (https://docs.growthbook.io/lib/js). PostHog stores `$browser`, `$os` and `$initial_device_type`
    as best-effort defaults and does not document how they are derived
    (https://posthog.com/docs/product-analytics/person-properties). MDN states that both client
    hints are low-entropy, sent by default without `Accept-CH`, and forbidden for page scripts to set
    (https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Sec-CH-UA-Platform and
    `Sec-CH-UA-Mobile`), which constrains a browser's script, not a command-line or native client,
    and that detecting a device from the User-Agent "is very hard to do reliably"
    (https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Browser_detection_using_the_user_agent).
    Not established from these pages: that any of the five vendors states "never use these for
    entitlement or security" for device or operating-system attributes. That rule is this
    decision's, reached from the facts above (the caller supplies the value) and the repository's
    own trust rule (AGENTS.md section 6); the vendors agree only that client-side data is not
    trusted. Not verified: how iPadOS Safari identifies itself (this record treats an iPad that
    asks for the desktop site as a Mac, a known limit).
  - **Storage.** Two nullable labels per analytics event, written by the server at ingestion from
    the request that carried the event (migration 0473, `product_analytics_events.client_device_class`
    and `client_os`, closed lists, null for unknown). Nothing else is stored: no version string,
    model, screen size, language, address or identifier. Only events written after the account
    granted product analytics carry them, as the rest of the row. An event raised on the server
    without a request (the cost meter, the audit trail, derived milestones) and every row written
    before the migration stores null and counts as unknown. The labels are not added to the cost
    ledger, a billing table.
  - **Statistics.** The overview shows people and events by device class and by operating system
    to the roles that read all statistics (CEO, Analyst), labelled as consented analytics events
    only, since its population differs from the usage breakdowns that read the cost ledger.
  - **Deliberately not done.** The dimensions are not added to the facts a run may fail to
    establish (`unknownFacts`): a background run has no request, so its device is null and a rule
    that names one does not match, which is already the safe answer, and the "off wins" reading of
    that mechanism would let a device rule switch something off on a guess.

- **D-2026-12-08-15 The governed settings registry (carries out D-11; storage differs from its
  wording).** One registry module (`apps/web/lib/server/settings-registry.ts`, definitions in
  `apps/web/features/admin/lib/settings-definitions.ts`) holds every runtime-tunable value: key,
  type (integer, decimal, boolean, enum, string list), unit, bounds, default, the capability that
  changes it, the capability that may read it, step-up, the audit label and what reads it. A value
  resolves as the stored override, then the deployment variable the definition names, then the
  declared default; a stored or environment value outside its definition is ignored and the next
  one stands. Server consumers call `readSetting(key)`: a 15-second cache, never throws, falls back
  to the last good read and then the default, so a request is never refused because the settings
  could not be read. The routes are `GET` and `POST /api/admin/settings`: a change is checked
  against the definition and the owner capability before any proof is asked for, needs a fresh
  step-up bound to the key and value, and writes its audit record with the actor's role and the
  value before and after in the same transaction (required); a rollback restores the value the
  last change replaced, from that audit record, which must have been written by the registry. The
  CEO changes every setting; a staff role changes only a setting whose definition names a
  capability it holds, and reads only the settings its capabilities name (Finance reads its own
  limits, Engineering and Operations read the routing gate), filtered on the server.
  - **Why storage is a new table, not the levers' store.** D-11 says "built on the platform
    levers". The levers store a variant name in the flag tables, which cannot hold a decimal such
    as 1.25 or a list, and a flag route would let `flags.manage` write the keys; `staff_limits`
    has one typed column per limit and needs a migration for each new setting. Migration 0472
    adds `platform_settings`, one row per overridden key (service connection only). What the levers
    set that the registry keeps is the behaviour: an environment variable beside the value, a
    source label, an audited rollback, a typed phrase for a change that cannot be undone. The
    staff limits stay in `staff_limits`, because the limit checks read them inside the write they
    guard and must refuse, not default, when they cannot be read; the registry lists them from
    `staff-limit-definitions.ts` and writes them through `staff-limits.ts`, so there is one
    source and one audit shape, and the existing limits route keeps working beside it.
  - **Registered first.** The staff limits (CEO only to change; a role reads the limits that bound
    it), the test-account override length (already a staff limit), the route health gate's three
    thresholds (CEO only, since only the CEO applies a route), the ads caps and classifier limits
    as definitions with no reader yet (names, defaults and bounds from the ads branch's
    `.env.example`), the product analytics retention (1 to 3650 days, as the variable always allowed any positive
    number; a typed phrase to shorten it, on a rollback too), the staff access cache window (0 to 60 seconds,
    never longer than the 60 it was, so the registry can only tighten how fast a revoked identity
    state is seen), and the test-account and staff-role list sizes.

### 2026-12-10: the control plane (requirements phase)

On 2026-12-10 the founder asked for one control panel over every account, group, plan, model,
feature, credit, reset and experiment. He then widened it to the analytics and control system for
the whole product, and asked that the requirements be written before anything is built. The
specification set is indexed in `docs/specs/ceo-dashboard/control-plane.md`.

- **D-2026-12-10-01 One resolver, eight layers, configuration over code.** One server function
  decides what an account may do, and returns its explanation chain. It does so in eight layers:
  - global restrictions, account state and the release gate, none of which can add;
  - the base plan, plan overrides, group grants and account grants;
  - workspace narrowing, last.

  Defaults stay in code, and routine changes are data. Clients display the server's answer and
  never decide it. Credits and banked resets, paid and complimentary plans, and entitlement and
  release stay separate kinds.

- **D-2026-12-10-02 Complimentary plans for any account (supersedes D-07 for plans; amends
  D-13).**
  - **Scope and effect.** A complimentary plan may be given to any account, paying or not, with
    an expiry. The effective plan is the higher of the paid and complimentary plans. A
    complimentary plan never creates a payment, invoice or revenue, and never applies inside a
    workspace request.
  - **Who sets it.** D-13's risk (a paid plan with no payment, handed out by one person) stays
    closed: only the CEO sets one directly. Billing and the Tester Manager may propose one, and it
    takes effect when the CEO approves it.
  - **Test accounts.** The test-account registry stays as it is for test accounts.
- **D-2026-12-10-03 Tester grants above the plan.** An account or group may be granted a model
  its plan lacks, or a higher limit, in the first wave. This supersedes D-07's limit to test
  accounts for models. The grant needs an expiry and stays inside a cost ceiling that admission
  charges against, as the usage-promotion counter does today. Only the Tester Manager, within
  their groups, and the CEO may make such grants. The ceiling's size is the founder's decision.
- **D-2026-12-10-04 Joining a group is receiving its grants.** Adding an account to a group
  needs every capability the group's grants need, and counts toward approval thresholds.
  Automations and dynamic-group syncs are held to the same check, with the rule's creator as the
  actor.
- **D-2026-12-10-05 The founder's ten roles map onto the matrix.** The permission matrix in
  `docs/specs/ceo-dashboard/staff-roles.md` replaces D-01's list. It keeps the five roles under
  new names, splits Engineering into three, and adds User Management and a read-only Auditor.
  Engineering stays as a bundle, so no one loses access. D-02's access rule and D-04's limits
  stand. The matrix is the only place that says which role may do what.
- **D-2026-12-10-06 One scheduler, one key, separate ledgers.**
  - **Scheduler.** Reset policies, scheduled grants, bulk operations and automations run as jobs
    on `apps/web/lib/jobs`. A segment is frozen at each run, and missed runs catch up once.
  - **Key.** Every per-account effect is keyed `job:<operation>:<account>:<action>`. Retries
    reuse the key, and a different body under the same key is refused.
  - **Ledgers.** Credits and banked resets never share a table.
- **D-2026-12-10-07 Safety limits on the control plane.**
  - Emergency actions are resets only, by the CEO alone.
  - Feedback and ticket text, which may quote a chat, is shown only to Support and the CEO.
  - Restricting an account means account denials, not a new status.
  - No grant, tester status or plan reopens a suspension, a kill switch or a mandatory
    restriction.
  - The audit record gains structured fields and a hash chain, which closes
    STAFF-AUDIT-OWNER-MUTABLE-01 when built.
- **D-2026-12-10-08 Who owns analytics data.** Our database is the system of record for every
  business number. Product usage comes from `product_analytics_events`; cost comes from the cost
  events. PostHog is for deeper exploration only and is never the source of a number the console
  shows. Customers see plan usage only as percent of allowance and the reset time, including the
  new usage-by-app breakdown. Free accounts see only Upgrade.

The founder's instruction for the security and access choices not listed here: apply established
best practice (least privilege, step-up, tamper-resistant audit, two-person approval for the
riskiest changes where warranted) and record it here instead of asking. He is asked only about
business preferences that cannot be inferred, new recurring cost and irreversible actions.
