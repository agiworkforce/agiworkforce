# Administration

Status: Current
Owner: Platform lead
Last updated: 2026-12-26

This document owns the picture of every administrative control in the product: who may use it, what
protects it, which code and tables it touches, what it records, and whether it can be undone. Read
it before you use a control, grant somebody access, or build a new control.

It does not own:

- the click-by-click steps, which are in [admin-surfaces.md](../runbooks/admin-surfaces.md);
- the refund, dispute and credit procedures, which are in
  [billing-support-and-refunds.md](../runbooks/billing-support-and-refunds.md);
- what a customer administers in their own workspace, which is in
  [enterprise-operations.md](../compliance/enterprise-operations.md);
- how to run the product improvement engine, which is in
  [product-improvement.md](../runbooks/product-improvement.md);
- the plan for a larger control plane, which is under
  [docs/specs/ceo-dashboard](../specs/ceo-dashboard/README.md).

## State on 2026-12-26

The staff console and its five staff roles are implemented on main (PR 682). Production serves the
merge of PR 732, which contains them, and the migrations they need (`0470` to `0473`) are recorded
as applied in `scripts/config/production-migrations-applied.json`. The recorded runs of the console
are local ones, on 2026-12-08 and 2026-12-09; no recorded run used it in production. Whether a
staff email domain is set in production is unknown; the deployment's settings would answer it.

Where a sentence below starts with "On main", it describes code that is not deployed yet.

The product improvement console (PR 752) is newer. It is on main only, its migrations `0489` and
`0490` are not recorded as applied, and the engine behind it is switched off.

## Two administrations

Three groups of people are easy to confuse. The first two administer our platform. The third
administers one customer's workspace and never reaches ours.

| Group                               | Who decides that you belong                          | Where the check is                                        | What you reach                                             |
| ----------------------------------- | ---------------------------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------- |
| Platform admin (the code says CEO)  | A user id listed in `AGI_PLATFORM_ADMIN_USER_IDS`    | `requirePlatformAdmin` in `apps/web/lib/auth-guards.ts`   | `/admin` and every control in this document                |
| Staff member, one of five roles     | A row in `staff_roles` that a platform admin granted | `requireStaffCapability` in `apps/web/lib/auth-guards.ts` | `/admin/staff/<role>` and the pages that role's work needs |
| Customer's workspace owner or admin | The customer, in their own workspace                 | The workspace permission grid and the workspace's plan    | Settings, Workspace, and the `/workspace` pages            |

`/api/admin/sso` and `/api/admin/directory-sync` serve the third group in spite of their address.
They check the caller's place in the workspace and that workspace's plan
(`administeredOrganizationPlans` in `apps/web/lib/server/sso/sso-access.ts`), never our allowlist. A
personal plan does not open them. Directory sync asks for the owner or admin role
(`WEB-DIRECTORY-SYNC-IGNORES-CUSTOM-ROLES-01`). A change to a single sign-on connection needs the
owner. On main, any role that holds `identity.read` may read the list of connections
(`authorizeSSORead`). Every sign-on route still answers "coming soon".

### What a staff member needs

`resolveStaffContext` in `apps/web/lib/server/staff-access.ts` asks for all of these, and a failure
anywhere means no access:

1. an email domain listed in `AGI_STAFF_EMAIL_DOMAINS` (when it is unset, nobody can be staff);
2. an active row in `staff_roles`, one role per account;
3. an account whose status is active;
4. two-factor sign-in turned on;
5. a primary email address that the identity provider reports as verified, on an allowed domain.

The role, the account status and the domain list are read on every request, so a revoked role stops
at once. The identity facts (4 and 5) may be reused for a short time; the setting
`staff_identity_cache_seconds` bounds it.

### What each role is for

The grid of capabilities and roles is `CAPABILITY_DEFINITIONS`, and the map from route to capability
is `ROUTE_CAPABILITIES`, both in `apps/web/features/admin/lib/staff-capabilities.ts`. A route that is
not in the map is open to the platform admin only.

| Role        | May do                                                                                                                | May only read                                                    |
| ----------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Support     | Answer cases, triage feedback, reset one account's usage, give and use banked resets, grant credits within its limits | Accounts (never chat text), support figures                      |
| Finance     | Refund and decline, clear a credit hold, grant credits, issue and disable upgrade codes, each within its limits       | Revenue and cost, the Free program, the upgrade gate, promotions |
| Operations  | Kill switches and platform levers                                                                                     | Service health, the settings its capabilities name               |
| Engineering | Kill switches, platform levers, feature flags and overrides, test accounts; propose a route change                    | Provider cost, routing, rollout, service health                  |
| Analyst     | Nothing                                                                                                               | Statistics, revenue and cost, feature flags                      |

Finance, Operations and Engineering can also open the governed settings and see those their
capabilities name; Engineering may change the length of the test account list. Support, Operations and
Engineering can also open the product improvement console; what each may do there is under
[Product improvement](#product-improvement).

The amounts and daily counts are not constants in code. They are the one row of `staff_limits`; the names are
in `apps/web/features/admin/lib/staff-limit-definitions.ts`. The platform admin has no role limit,
but a single credit grant has a ceiling for everybody (`MAX_GRANT_MICROUSD` in
`apps/web/app/api/operator/route.ts`). A limit that cannot be read refuses the action.

## The path of one change

```mermaid
flowchart TD
  A["Person opens /admin or /admin/staff/role"] --> B["Layout and page checks: who are you"]
  B -->|"not allowed"| N["Page not found"]
  B --> C["Panel sends the change"]
  C --> D["Route: CSRF token, rate limit, capability"]
  D -->|"not allowed"| M["404"]
  D --> E["Body check, target check, limit check, typed phrase"]
  E --> F["Step-up: a fresh proof bound to this action and target"]
  F -->|"missing or old"| G["Confirm it is you, then send again"]
  F --> H["Write, with the audit record"]
  H --> I["Console shows last change and, where one exists, Roll back"]
```

Each safeguard does one job:

- **The page is not the check.** Every route checks again on the server. A signed-in person without
  access gets 404 from the API. A denied page shows the not-found page but answers status 200; the
  reason is in [staff-roles.md](../specs/ceo-dashboard/staff-roles.md), Access model.
- **Step-up** asks the person to prove who they are again, with their second factor when the account
  has one. The proof names one action and one target, so a proof for one refund cannot be used for
  another. The actions, their life in seconds and the consequence shown are `STEP_UP_ACTIONS` in
  `apps/web/lib/server/step-up/actions.ts`; the check is `requireStepUp` in
  `apps/web/lib/server/step-up-auth.ts`. Both outcomes are recorded.
- **Typed phrases** guard the changes that reach everybody. The server checks the phrase.
- **Limits** are counted in `staff_limit_usage`, in the same transaction as the write. A refund and an
  upgrade code cannot share that transaction, so the amount or count is reserved first and given back
  if the write fails.
- **Own accounts are out of reach.** `assertTargetIsNotStaff` in
  `apps/web/lib/server/staff-limits.ts` refuses a staff member's grant, reset or refund aimed at
  their own account, a colleague's or the platform admin's.
- **A second person** approves access to a customer workspace's content. The code and a database
  constraint both refuse self-approval.

## Operations

How to read the tables:

- **Who**: P is the platform admin, S Support, F Finance, O Operations, E Engineering, A Analyst.
- **Proof and limits** names the step-up action in code style, then phrases, limits and approvals.
  Where the table names no step-up, do not rely on one: read the route. Controls that are planned to
  get one are listed in [staff-roles.md](../specs/ceo-dashboard/staff-roles.md), Gaps against today.
- **Record**: "Same transaction" means that without the audit row there is no change. "Required" means
  the request answers with an error when the row cannot be written; a change made by another service,
  such as the flag store, may already have happened, so check it. "Written" means the row does not
  block the change. Rows go to `security_audit_logs` unless another table is named.
- Paths under `/api` are route files under `apps/web/app/api`. "Operator" means a `POST` to
  `/api/operator` with that action name.

### People and accounts

| Operation and route                                                                                      | Who     | Proof and limits                                                                                                                                                                                                                             | Code and tables                                                                                                                                                          | Record                                       | Undo                                                                                                                                                                                  |
| -------------------------------------------------------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Look up an account: `GET /api/operator?view=account`                                                     | P, S, F | Finance gets billing fields only                                                                                                                                                                                                             | `apps/web/features/admin/services/founder-accounts.ts`; `profiles`, `subscriptions`, `token_credits`                                                                     | `data_accessed`                              | Read only                                                                                                                                                                             |
| List recent accounts: `GET /api/operator?view=users`                                                     | P, S    | None                                                                                                                                                                                                                                         | `apps/web/features/admin/services/operator-metrics.ts`                                                                                                                   | `data_accessed`                              | Read only                                                                                                                                                                             |
| Reset one account's usage: operator `reset-usage`                                                        | P, S    | `admin.usage_reset`; Support has a daily count                                                                                                                                                                                               | Same file; `token_credits`                                                                                                                                               | Same transaction                             | No. The cleared amount is in the audit row                                                                                                                                            |
| Reset everyone's usage: operator `reset-all-usage`                                                       | P       | `admin.usage_reset`; phrase `BULK_RESET_CONFIRMATION`; a preview shows the reach                                                                                                                                                             | Same                                                                                                                                                                     | Same transaction                             | No                                                                                                                                                                                    |
| Give banked resets: operator `grant-banked-reset`                                                        | P, S    | `admin.usage_reset`; reason; maximum per grant; daily count                                                                                                                                                                                  | `founder-accounts.ts`; `usage_limit_promotion_grants`                                                                                                                    | Same transaction                             | No control takes one back                                                                                                                                                             |
| Use a banked reset for someone: operator `use-banked-reset`                                              | P, S    | `admin.usage_reset`; daily count                                                                                                                                                                                                             | Same                                                                                                                                                                     | Same transaction                             | No                                                                                                                                                                                    |
| Suspend, ban or restore an account: `POST /api/admin/security`                                           | P       | `admin.account_status`; reason; never your own account. On main, a suspension or ban also stops the renewal of a web plan, with no refund. A plan from an app store keeps charging until the person cancels it there, and the answer says so | `profiles`, `admin_account_actions`; a ban also reaches the identity provider and is retried by a job; `apps/web/lib/server/account-status-plan-renewal.ts` for the plan | Required, before the change                  | Yes, restore. Renewal comes back too, except when the suspension removed a scheduled plan change: that plan ends with its period                                                      |
| Remove a second factor or replace a sign-in email: `POST /api/support/staff/tickets/[ticketId]/recovery` | P       | `admin.account_recovery`; only on an open recovery case; refused with Advanced Account Security on. On main, the new address must already be confirmed on the account                                                                        | `apps/web/lib/support/tickets/recovery.ts`; the identity port                                                                                                            | Required, before the change                  | No. Every session of the account ends. On main, device sign-ins end too, and replacing the address removes every other address and every linked sign-in that does not use the new one |
| Lock a workspace out, or lift it: `POST /api/admin/security` (`lockdown-tenant`, `lift-tenant-lockdown`) | P       | Reason; the request names a second platform admin from the allowlist. Erasing a workspace sets the same lock by itself                                                                                                                       | `apps/web/lib/feature-flags/tenant-lockdown.ts`; `feature_flags`                                                                                                         | Written twice, one of them as `admin_action` | Yes                                                                                                                                                                                   |
| Grant or revoke a staff role: `POST`, `DELETE /api/admin/staff-roles`                                    | P       | `admin.staff_access_change`; one role per account                                                                                                                                                                                            | `apps/web/lib/server/staff-roles-admin.ts`; `staff_roles`                                                                                                                | Same transaction                             | Yes                                                                                                                                                                                   |
| Change what staff may do alone: `POST /api/admin/staff-roles/limits`                                     | P       | `admin.limits_change`                                                                                                                                                                                                                        | `apps/web/lib/server/staff-limits.ts`; `staff_limits`                                                                                                                    | Same transaction                             | Yes, one step                                                                                                                                                                         |
| Register or remove a test account: `POST`, `DELETE /api/admin/test-accounts`                             | P, E    | `admin.test_account_change`; reason                                                                                                                                                                                                          | `apps/web/lib/server/test-accounts-admin.ts`; `test_accounts`                                                                                                            | Same transaction                             | Yes                                                                                                                                                                                   |
| Set or clear a test account's plan: `PATCH /api/admin/test-accounts`                                     | P       | `admin.test_account_change`; ends by itself after `test_account_override_days`                                                                                                                                                               | Same; read by the entitlement owner                                                                                                                                      | Same transaction                             | Yes                                                                                                                                                                                   |

No control moves a real customer to another plan or gives one away; the customer does that in
Settings. One control can end a plan: a refund of a plan payment may also cancel the plan it paid for.
On main, a suspension or ban is the second one, because it stops the renewal. When that person pays for
a team, everyone with a seat loses the plan at the end of the period.

### Money

The procedure for each of these is in
[billing-support-and-refunds.md](../runbooks/billing-support-and-refunds.md).

| Operation and route                                                                             | Who        | Proof and limits                                                                                    | Code and tables                                                                                  | Record                                             | Undo                          |
| ----------------------------------------------------------------------------------------------- | ---------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------- | ----------------------------- |
| Grant goodwill credits: operator `grant-credits`                                                | P, S, F    | `admin.credit_grant`, bound to account and amount; reason; per-grant maximum and daily money total  | `operator-metrics.ts`; `bonus_credit_grants`                                                     | Same transaction                                   | No control takes a grant back |
| Read refund requests: `GET /api/admin/billing-refunds`                                          | P, F       | None                                                                                                | `apps/web/lib/services/billing-refund-service.ts`; `billing_refund_requests`, `billing_disputes` | None                                               | Read only                     |
| Refund a charge: `POST /api/admin/billing-refunds` (`refund`)                                   | P, F       | `admin.refund`; per-refund maximum and daily money total; an idempotency key; may also end the plan | Same, then Stripe                                                                                | Required before Stripe is called, then the outcome | No                            |
| Decline a request: same route (`decline`)                                                       | P, F       | `admin.refund`; written note                                                                        | Same                                                                                             | Required, then the outcome                         | The customer may ask again    |
| Record a refund an app store made: same route (`store_refund`)                                  | P, F       | `admin.refund`; same limits                                                                         | Same; the store pays, we do not                                                                  | Required, then the outcome                         | No                            |
| Clear a hold on bought credits: same route (`release_credit_hold`)                              | P, F       | `admin.refund`; written note; never your own account                                                | `apps/web/lib/services/prepaid-credit-service.ts`                                                | Required, then the outcome                         | No control puts the hold back |
| Decide a refund on a support case: `POST /api/support/staff/refund-reviews/[ticketId]/decision` | P, F       | `admin.refund`; the same limits                                                                     | `apps/web/lib/support/actions/refund-review.ts`                                                  | Required, then the outcome                         | No                            |
| Revenue and margin: `GET /api/admin/economics`, `GET /api/admin/route-economics`                | P, F, A    | None                                                                                                | See [cost-accounting.md](cost-accounting.md)                                                     | None                                               | Read only                     |
| Provider cost: `GET /api/admin/cost-operations`, `GET /api/operator?view=costs`                 | P, F, E, A | Revenue is removed for a role that may not read it                                                  | Same                                                                                             | None                                               | Read only                     |

### Plans, the Free program and promotions

| Operation and route                                                                        | Who         | Proof and limits                                                                                      | Code and tables                                                                    | Record                                       | Undo                                                      |
| ------------------------------------------------------------------------------------------ | ----------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------- | --------------------------------------------------------- |
| Open or close paid upgrades: `POST /api/admin/upgrade-access`                              | P (F reads) | `admin.plan_or_pricing_access`                                                                        | Flag `billing.upgrades_open`; `AGI_BILLING_WAITLIST_OPEN=1` holds upgrades open    | Required                                     | Yes                                                       |
| Create or disable an upgrade code: `POST`, `DELETE /api/admin/upgrade-access/codes`        | P, F        | `admin.plan_or_pricing_access`; Finance has a daily count                                             | `apps/web/features/admin/services/operator-upgrade-access.ts`; `beta_invites`      | Required, with the invite id, never the code | Disabling is one way. Accounts already let in keep access |
| Upgrade access for one account: `PUT`, `DELETE /api/admin/feature-flags/[key]/overrides`   | P           | `admin.flag_change`                                                                                   | An override of `billing.upgrades_open`; `feature_flags`                            | Required                                     | Yes                                                       |
| Free program: size, end, cohort, providers, features: `POST /api/admin/free-program`       | P (F reads) | `admin.plan_or_pricing_access`; phrase `FREE_PROGRAM_PAUSE_PHRASE` when it would refuse Free requests | `apps/web/lib/early-access/free-program-admin.ts`; `free_usage_controls`           | Required                                     | Yes, one step                                             |
| Create or edit a usage promotion: `PUT /api/admin/usage-promotions`                        | P (F reads) | `admin.plan_or_pricing_access`; each promotion carries a cost ceiling                                 | `apps/web/lib/services/usage-limit-promotion-service.ts`; `usage_limit_promotions` | Same transaction                             | Edit again. Resets already given stay                     |
| Turn all usage promotions on or off: `POST /api/admin/usage-promotions`                    | P (F reads) | `admin.plan_or_pricing_access`                                                                        | Flag `billing.usage_promotions`                                                    | Required                                     | Yes                                                       |
| Record that a provider's free quota was checked: `POST /api/models/free-quota/attestation` | P           | The check must be recent and cover at least one model; serving also needs a current terms review      | See [free-quota-models.md](../runbooks/free-quota-models.md)                       | Written                                      | It expires by itself                                      |
| Read or export the waitlists: `GET /api/admin/waitlist`, `GET /api/admin/waitlist/export`  | P           | None                                                                                                  | `waitlist`, consent records                                                        | Required, with the row count                 | Read only                                                 |

### Models, providers and routes

| Operation and route                                                                                                        | Who        | Proof and limits                                                                                                                                                                                                                                                       | Code and tables                                                                                 | Record   | Undo                                               |
| -------------------------------------------------------------------------------------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | -------- | -------------------------------------------------- |
| Switch a capability, model, provider or route off or on: `POST /api/admin/feature-flags/kill-switches`                     | P, O, E    | `admin.kill_switch`; a phrase in both directions (`operator-actions.ts` for off, `kill-switch-phrase.ts` for on, in `apps/web/features/admin/lib`). On main, only an id that the catalog routes by can be switched off, because a switch on any other id stops nothing | `apps/web/lib/feature-flags/kill-switches.ts`; `feature_flag_definitions`                       | Required | Yes                                                |
| Close a capability for a range of client versions, or lift it: `POST`, `DELETE` on the same route                          | P, O, E    | The same, plus a reason and an incident name                                                                                                                                                                                                                           | Same                                                                                            | Required | Yes                                                |
| Hold a model, provider or route for a legal, privacy or security reason: `/api/admin/feature-flags/mandatory-restrictions` | P          | `admin.kill_switch`; lifting needs a phrase. On main, the id is chosen from the catalog. It stops model requests only; web search has its own kill switch                                                                                                              | `apps/web/lib/feature-flags/mandatory-restrictions.ts`; `mandatory_inference_restrictions`      | Written  | Yes, but a restriction in the catalog itself stays |
| Change which provider serves a model: `POST /api/admin/routing`                                                            | P          | `admin.routing_change`, bound to model, provider and stage; phrase; a health gate before it widens                                                                                                                                                                     | `apps/web/lib/server/managed-cloud-routing/route-override-admin.ts`; `feature_flag_definitions` | Required | Yes: `DELETE` restores the last stage              |
| Propose a route change: `POST /api/admin/routing/proposals`                                                                | P, E       | It changes nothing that serves traffic                                                                                                                                                                                                                                 | The audit row is the proposal                                                                   | Required | Not needed                                         |
| Move a model family to a new generation                                                                                    | Repository | `pnpm models:families`, gate evidence, then a deploy; not a console control                                                                                                                                                                                            | [model-lifecycle.md](../runbooks/model-lifecycle.md)                                            | Git      | Yes, by the same command                           |

### Flags, levers and settings

| Operation and route                                                                                                                            | Who                                         | Proof and limits                                                                                                                                                         | Code and tables                                                                                                     | Record                      | Undo                                                     |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- | --------------------------- | -------------------------------------------------------- |
| Create or edit a flag: `POST /api/admin/feature-flags`, `PUT /api/admin/feature-flags/[key]`                                                   | P, E                                        | `admin.flag_change`; staff may not touch a flag another control owns (`apps/web/lib/feature-flags/flag-ownership.ts`)                                                    | `apps/web/lib/feature-flags/flag-admin-service.ts`; `feature_flag_definitions`                                      | Required                    | Edit again                                               |
| Switch one flag off for everybody: `PATCH /api/admin/feature-flags/[key]`                                                                      | P, E                                        | `admin.kill_switch`; phrase to switch off                                                                                                                                | Same                                                                                                                | Required                    | Yes                                                      |
| Set or remove an override for a person or workspace: `/api/admin/feature-flags/[key]/overrides`                                                | P, E                                        | `admin.flag_change`, bound to the person or workspace                                                                                                                    | `feature_flags`                                                                                                     | Required                    | Yes                                                      |
| Archive a flag, or every stale flag: `DELETE /api/admin/feature-flags/[key]`, `POST /api/admin/feature-flags/stale`                            | P, E                                        | `admin.flag_change`; a flag that is switched off is never swept, nor is the switch that opens upgrades. On main, the same holds for ads, usage promotions and guest chat | Same                                                                                                                | Required                    | No control restores one                                  |
| Move a platform lever: `POST /api/admin/platform-levers`                                                                                       | P, O, E                                     | `admin.platform_lever`; turning the purge on needs `SOFT_DELETED_PURGE_PHRASE`; the improvement engine: on by P only                                                     | `apps/web/lib/feature-flags/platform-lever-admin.ts`; `feature_flag_definitions`                                    | Required                    | Yes, one step. What the purge deleted does not come back |
| Change a governed setting: `POST /api/admin/settings`                                                                                          | The capability each setting names, mostly P | `admin.settings_change`, bound to key and value; a phrase for refund policy and for shorter retention                                                                    | `apps/web/lib/server/settings-registry.ts`; `platform_settings`, `staff_limits`                                     | Same transaction            | Yes, one step. Deleted data does not come back           |
| Change who does a paid job (search, the models behind Auto, pictures, videos, speech to text): the same route, keys that start with `service_` | P (E reads)                                 | `admin.settings_change`; a choice without a key on this server is refused                                                                                                | `apps/web/lib/server/platform-services.ts`, [`switchable-services.md`](switchable-services.md); `platform_settings` | Same transaction            | Yes, one step                                            |
| Ads: switch off or on, and the house-ad catalog: `POST /api/admin/ads`, `POST /api/admin/ads/creatives`                                        | P                                           | Phrase to switch ads off; an ad must be reviewed before it is approved                                                                                                   | `ad_house_creatives`, `feature_flag_definitions`                                                                    | Required, before the change | Yes                                                      |

### Safety, privacy, support and content

| Operation and route                                                                                                                                                                              | Who  | Proof and limits                                                                            | Code and tables                                                          | Record                                                                                  | Undo                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- | ----------------------------- |
| Take down a public share or published artifact: `POST /api/admin/takedown`                                                                                                                       | P    | Reason                                                                                      | `shared_sessions`, `published_artifacts`                                 | Required, before the delete                                                             | No. The public row is deleted |
| Decide a content report: `POST /api/admin/content-reports`. On main, a new report and a daily count of overdue ones are mailed to the reviewers (`apps/web/lib/server/content-report-alerts.ts`) | P    | A note to resolve it                                                                        | `content_reports`                                                        | Written                                                                                 | The status can be changed     |
| Decide a rights notice: `POST /api/admin/copyright-notices`                                                                                                                                      | P    | A note                                                                                      | `copyright_notices`                                                      | Written                                                                                 | The status can be changed     |
| Erase the data of a person without an account: `POST /api/admin/privacy/erasures`                                                                                                                | P    | Reason                                                                                      | `apps/web/lib/server/anonymous-erasure.ts`                               | Written after the erasure, with a hash of the address; a failed write is an error       | No                            |
| Request, approve, deny or revoke access to a workspace's content: `POST /api/admin/support-access`                                                                                               | P    | `admin.support_access` to request and approve; a second platform admin approves; it expires | `apps/web/lib/server/support-access-service.ts`; `support_access_grants` | Written, plus the hash-chained `support_access_events`                                  | Yes, revoke                   |
| Work a support case: `/api/support/staff/tickets`, `/api/support/staff/conversations`                                                                                                            | P, S | Cases only; plan, email and password stay the person's own                                  | See [support-operations.md](../runbooks/support-operations.md)           | Every write, and every time a case is opened; reading the list is recorded at intervals | Mostly                        |
| Review the assistant's answers: `/api/support/staff/review`                                                                                                                                      | P, S | None                                                                                        | See [support-operations.md](../runbooks/support-operations.md)           | Same transaction                                                                        | No control reopens an item    |
| Read security events, privacy requests and audit coverage: `GET /api/admin/security`, `/api/admin/privacy/requests`, `/api/admin/audit-coverage`                                                 | P    | None                                                                                        | `security_audit_logs`; the privacy request records                       | None                                                                                    | Read only                     |
| Escalate a case to engineering: `POST /api/support/tickets/[ticketId]/escalate`                                                                                                                  | P    | A summary                                                                                   | `support_ticket_escalations`                                             | The escalation row, and a line in the case history                                      | No                            |
| Triage feedback, or open a case from it: operator `feedback-status`, `feedback-ticket`                                                                                                           | P, S | The status is new, read or resolved                                                         | `apps/web/features/admin/services/founder-feedback.ts`; `feedback`       | Written                                                                                 | The status can be changed     |
| Check a customer's encryption key: `POST /api/admin/security` (`validate-encryption-key`)                                                                                                        | P    | None; it stores nothing                                                                     | See [enterprise-operations.md](../compliance/enterprise-operations.md)   | Written                                                                                 | Not needed                    |
| Run the audit-log retention purge now: `POST /api/admin/security` (`cleanup`)                                                                                                                    | P    | Only rows past the retention window                                                         | `apps/web/lib/server/security-log-retention.ts`                          | A `retention_purge` row with the count                                                  | No                            |

### Operations, releases and plugins

| Operation and route                                                                                           | Who                                                | Proof and limits                                                  | Code and tables                                                                                                       | Record                                  | Undo                                |
| ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ----------------------------------- |
| Retry a dead background job: `POST /api/admin/background-jobs`                                                | P                                                  | Tenant content in the list stays hidden without a workspace grant | See [background-work-and-events.md](background-work-and-events.md)                                                    | Written, `background_job_retried`       | No                                  |
| Mark a workspace's region move complete: `POST /api/admin/data-region`                                        | P                                                  | Only after a workspace asked for the move                         | `apps/web/lib/server/data-region.ts`; `organizations`                                                                 | Written                                 | A new request from the workspace    |
| Announce a release to everyone who opted in: `POST /api/admin/product-updates`                                | P                                                  | Once per release                                                  | A background job sends it                                                                                             | Required, before it starts              | No                                  |
| Refresh the connector or plugin directory: operator `refresh-connector-directory`, `refresh-plugin-directory` | P                                                  | A full rebuild is an option                                       | `apps/web/lib/connectors/directory/ingest.ts`                                                                         | Written                                 | Run it again                        |
| Approve, reject or suspend a plugin submission: `POST /api/admin/plugin-submissions/[id]`                     | P                                                  | Only from the matching state                                      | `apps/web/lib/services/plugin-submission-service.ts`; `plugin_submissions`                                            | Written; the author is notified         | An approved plugin can be suspended |
| Submit, publish, deprecate, suspend or roll back a plugin version: `POST /api/plugins/[id]/lifecycle`         | P                                                  | Names one version; a reason to deprecate or suspend               | `apps/web/lib/services/plugin-registry-service.ts`; `plugin_registry_versions`                                        | Written, plus the registry's own events | Yes, roll back                      |
| Read service health, dashboards and routing health                                                            | P, O, E                                            | Rows about one account or tenant are P only                       | `/api/admin/service-health`, `/api/admin/service-dashboards`, `/api/admin/routing-health`, `/api/admin/observability` | None                                    | Read only                           |
| Read model rollout                                                                                            | P, E                                               | None                                                              | `/api/admin/model-rollout`                                                                                            | None                                    | Read only                           |
| Read statistics                                                                                               | P, A; every role sees its own part of the overview | Counts only, never an account                                     | `/api/admin/product-metrics`, `/api/admin/overview`                                                                   | None                                    | Read only                           |
| Read the release trail                                                                                        | P                                                  | None                                                              | `/admin/releases`; `release_events`                                                                                   | None                                    | Read only                           |

### Product improvement

The page is `/admin/improvement`. It holds the problems behind what people report, the work of the AI
employees on them, and the decisions a person makes. The AI employees are part of the product
(`IMPROVEMENT_AGENTS` in `apps/web/lib/improvement/agents/catalog.ts`), not the agents that work on this
repository. Routes below start at `/api/admin/improvement`, and code at `apps/web/lib/improvement`,
unless they name another place.

| Operation and route                                                                                                                                   | Who                 | Proof and limits                                                                                                                   | Code and tables                                                                                      | Record                        | Undo                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------- |
| Open the page and read it: `GET` on the root, `issues`, `tasks`, `approvals`, `agents`, `areas`                                                       | P, S, O, E          | None                                                                                                                               | `requireImprovementPage` beside the page; `console/`; the `improvement_` tables                      | None                          | Read only                                                     |
| Read what people wrote: `GET /reports`                                                                                                                | P, S                | None                                                                                                                               | `console/reports.ts`; `feedback`, `support_tickets`                                                  | `data_accessed`, at intervals | Read only                                                     |
| Switch the engine on or off: `POST /api/admin/platform-levers`, lever `platform.product_improvement`                                                  | On: P. Off: P, O, E | `admin.platform_lever`. A rollback that would switch it on is P only too                                                           | `needs` in `apps/web/lib/feature-flags/platform-levers.ts`                                           | Required                      | Yes                                                           |
| Set how far agents go and the automatic limits: `POST /api/admin/settings`, keys that start with `improvement_`                                       | P (E reads)         | `admin.settings_change`                                                                                                            | `IMPROVEMENT_SETTING` in `apps/web/features/admin/lib/settings-definitions.ts`; `platform_settings`  | Same transaction              | Yes, one step                                                 |
| Correct a problem, clear the mark that keeps agents off it, or change how a report was sorted: `PATCH /issues/[issueId]`, `PATCH /reports/[reportId]` | P, S, E             | Closing a security or billing problem, taking it or a report out of that, or taking off a part where agents are stopped, is P only | `console/issue-changes.ts`, `console/report-changes.ts`; `improvement_issues`, `improvement_reports` | Same transaction              | Another change corrects it                                    |
| Start, repeat or stop agent work: `PATCH /issues/[issueId]` (`start_task`), `POST /tasks/[taskId]`                                                    | P, E                | A high-risk fix waits for approval before it starts                                                                                | `tasks/queue.ts`; `improvement_tasks`                                                                | Same transaction              | A stopped task can be started again                           |
| Approve or turn down a merge of low or medium risk: `POST /approvals/[approvalId]`                                                                    | P, E                | `admin.improvement_approval` to approve, bound to the commit                                                                       | `delivery/approvals.ts`; `improvement_approvals`                                                     | Same transaction              | No control takes it back. A new commit ends it and asks again |
| Approve or turn down a high-risk start or merge, or any release: the same route                                                                       | P                   | The same                                                                                                                           | The same; `improvement_deployments`                                                                  | Same transaction              | No                                                            |
| Change an AI employee: on or off, model tier, instructions, daily budget: `PATCH /agents/[key]`                                                       | P                   | `admin.improvement_agent`, bound to the values                                                                                     | `agents/agent-service.ts`; `improvement_agents`                                                      | Same transaction              | Edit again                                                    |
| Stop agents in one area, or let them back in: `POST /areas/[area]`                                                                                    | P                   | `admin.improvement_agent` to let them back in                                                                                      | `delivery/areas.ts`; `improvement_area_pauses`                                                       | Same transaction              | Yes                                                           |

`PRODUCT_IMPROVEMENT_ENABLED=0` in the deployment's settings keeps the engine off whatever the console
says. What the engine and its runner do by themselves is recorded in `improvement_issue_events`, not in
`security_audit_logs`.

### Outside the console

| Operation                            | How                                                                                  | Record                              |
| ------------------------------------ | ------------------------------------------------------------------------------------ | ----------------------------------- |
| Add or remove a platform admin       | `AGI_PLATFORM_ADMIN_USER_IDS` in the deployment's settings, then a redeploy          | The deployment platform's own log   |
| Allow a staff email domain           | `AGI_STAFF_EMAIL_DOMAINS`, the same way                                              | Same                                |
| Open the production database by hand | [break-glass-production-access.md](../runbooks/break-glass-production-access.md)     | See that runbook                    |
| Apply a migration                    | A founder action; [migrations.md](../../knowledge-base/60-engineering/migrations.md) | The migration ledger                |
| Change a price                       | Code, tests, Stripe and the stores; [billing-and-pricing.md](billing-and-pricing.md) | Git and Stripe                      |
| Set up an Enterprise contract        | [enterprise-billing.md](../runbooks/enterprise-billing.md)                           | Stripe and the webhook's audit rows |

## Where a runtime value lives, and which value wins

Four general stores hold values that change without a deploy. Pick by the kind of value, and never
add a fifth. A few controls keep records of their own instead: the Free program
(`free_usage_controls`), usage promotions (`usage_limit_promotions`), mandatory restrictions
(`mandatory_inference_restrictions`), and the AI employees and stopped areas of product improvement
(`improvement_agents`, `improvement_area_pauses`).

| Store            | Use it for                                                             | Order of precedence, strongest first                                                                                                                      | When the store cannot be read                                                                                       | Delay                                  |
| ---------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Feature flag     | Who has received a change yet                                          | Kill switch, expiry, the person's override, the workspace's override, the first matching rule, the default                                                | An ordinary read finds no flag, so the built-in default applies; a safety check that reads strictly refuses instead | `FEATURE_FLAG_DEFINITION_CACHE_TTL_MS` |
| Platform lever   | One on or off switch for everybody that also has a deployment variable | A variable that says off, the stored value, the variable, the lever's default (`resolveLever` in `apps/web/lib/feature-flags/platform-levers.ts`)         | The safe side the lever declares                                                                                    | None; read on each request             |
| Governed setting | A number, a list or a choice with bounds, such as a retention period   | The stored value, the deployment variable, the default (`resolveSetting` in `apps/web/lib/server/settings-registry.ts`). A value out of bounds is skipped | The last good value, or the variable or default; `readSettingStrict` answers nothing instead, for code that deletes | `SETTINGS_CACHE_TTL_MS`                |
| Staff limit      | What a staff role may do alone                                         | The `staff_limits` row only                                                                                                                               | The action is refused                                                                                               | None                                   |

Kill switches, route overrides and levers are flags with their own control. Their key prefixes are
listed in `flag-ownership.ts`. The general flag routes refuse levers and route overrides to
everybody, and refuse every owned flag to staff.

Two flag conditions, device class and operating system, come from headers the caller sends. They may steer only an experiment or a `ui.` flag, never access, billing, routing or a kill switch;
`apps/web/lib/feature-flags/advisory-flag-scope.ts` enforces that.

Some values can never be a console control: prices and other contract constants, and every
`NEXT_PUBLIC_*` value, because they are built into the apps. The list with reasons is in
[the founder console spec](../specs/ceo-dashboard/README.md), "What cannot be a dashboard control,
and why". Environment variables are catalogued in
[configuration.md](../../knowledge-base/60-engineering/configuration.md).

**Owners.** A flag that expires must name an owner, and every setting names the capability that
changes it. A flag is temporary: give it an expiry, and archive it when everybody has the change.

## Changes that cannot be taken back

Before any of these, write down why, check the target twice, and read the consequence in the
dialog: a usage reset, a credit grant, a banked reset, a refund, a cleared credit hold, a disabled upgrade code, account recovery, a takedown, an erasure, a release announcement, the purge of soft-deleted data, a shorter
retention period, an archived flag.

## The audit record

Console changes write to `security_audit_logs`. A row made by `auditStaffChange`
(`apps/web/app/api/admin/staff-actor.ts`) holds the person, their role, the action, the target, the
values before and after, the address and the time. Changes to a workspace also go to that
workspace's own trail, `enterprise_audit_events`.

- **How long it is kept.** `SECURITY_AUDIT_LOG_RETENTION_DAYS` in
  `apps/web/lib/server/security-log-retention.ts`; the published row is in
  [RETENTION_MATRIX.md](RETENTION_MATRIX.md). It applies to every row of the table. After it, the
  answer to "who granted this" comes only from the business tables, such as `bonus_credit_grants` and
  `billing_refund_requests`.
- **"Last changed by" and "Roll back" read the same rows**
  (`apps/web/lib/server/audit-last-change.ts`). When the row is gone, the console has nothing to roll
  back to and you set the value directly.
- **What protects it.** Customers' database role cannot change a row. From migration 0520 a statement
  on the service connection cannot either, outside the retention and erasure functions. Someone who
  holds that connection's credential can still turn the guard off by hand:
  `STAFF-AUDIT-OWNER-MUTABLE-01`.
- **Reading it.** Safety shows recent events. The capability `audit.read_full` is reserved, and no
  route uses it yet.

## What a customer administers

A workspace owner or admin works in Settings and on the `/workspace` pages. The plan must include
team administration (`requireTeamAdminAccess`), and the permission grid
(`apps/web/lib/services/organization-permission-service.ts`) decides the rest: `policy.manage`,
`groups.manage`, `roles.manage`, `identity.manage`, `content.govern`, `billing.read`, `audit.read`
and others. On main, a person with a custom role sees the console pages that role covers
(`consolePagesFor` in `apps/web/features/workspace-console/lib/console-access.ts`), and once migration
0502 is applied also the holds, retention runs, audit destinations and keys behind them. The members
page still shows its controls to owners and admins only (`WEB-MEMBERS-DELEGATE-NO-CONTROLS-01`). Role and
group changes, new API keys and directory tokens, key rotation and ownership
transfer ask for step-up. The remaining gap is `WEB-SSO-SCIM-CONFIG-NO-STEP-UP-01`. Changes go to the
workspace's own audit trail. The full matrix is section 1 of
[enterprise-operations.md](../compliance/enterprise-operations.md).

## Built, and only planned

| Subject                                                           | State                                                               | Where it is described                                                               |
| ----------------------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| One console, five roles, limits, test accounts, settings registry | Implemented on main                                                 | This document; [staff-roles.md](../specs/ceo-dashboard/staff-roles.md)              |
| Product improvement console                                       | Implemented on main, not deployed; the engine is off                | [product-improvement.md](../runbooks/product-improvement.md)                        |
| Change the provider that serves a model                           | Implemented on main                                                 | [runtime-routing.md](../specs/ceo-dashboard/runtime-routing.md)                     |
| Change the model generation at runtime                            | Not implemented                                                     | Same                                                                                |
| Ten roles, custom roles, scopes, expiry, general approvals        | Planned                                                             | `staff-roles.md`, Control-plane permission matrix                                   |
| Groups, segments, automations, one page that explains an account  | Planned                                                             | [control-plane.md](../specs/ceo-dashboard/control-plane.md)                         |
| One resolver for plans, grants and complimentary plans            | Planned                                                             | [entitlements-architecture.md](../specs/ceo-dashboard/entitlements-architecture.md) |
| A single wallet and ledger design                                 | Planned                                                             | [wallet-and-resets.md](../specs/ceo-dashboard/wallet-and-resets.md)                 |
| Tester groups and experiments                                     | Partially implemented: test accounts and flags exist, groups do not | [testers-and-experiments.md](../specs/ceo-dashboard/testers-and-experiments.md)     |

## When something goes wrong

- **Nobody can open `/admin`.** `AGI_PLATFORM_ADMIN_USER_IDS` is empty or wrong. The server logs that
  the allowlist is unset. Fix the variable and redeploy.
- **A staff member gets "not found".** Check the five conditions above in order. The page never says
  which one failed; granting the role again does, because the grant checks the same conditions.
- **A lever will not turn on (409).** The deployment variable pins it off. The panel names it.
- **"The route cannot widen."** The health gate refused. Leave it on the cohort until it has enough
  good requests.
- **An action failed after a refund was sent.** Look for the requested row and its outcome row in the
  audit log, then check Stripe before you try again.
- **A credit grant timed out.** Look at the account before you repeat it:
  `STAFF-CONSOLE-GRANT-RETRY-01`.

## Known gaps

Open rows in `audit/registers/known-flaws.md`: `STAFF-AUDIT-OWNER-MUTABLE-01`,
`STAFF-CONSOLE-GRANT-RETRY-01`, `STAFF-CONSOLE-MONEY-MISMATCH-01`, `STAFF-CONSOLE-RAW-IDS-01`,
`STAFF-CONSOLE-NOTICE-COVERS-01`, `WEB-SUPPORT-STAFF-SIGNED-OUT-401-01` and
`WEB-SSO-SCIM-CONFIG-NO-STEP-UP-01`. The step-up actions still to add are in `staff-roles.md`, Gaps
against today.

## Adding a control

1. Look for an existing store and route first. A second owner of the same value is a defect.
2. Add the capability, if none fits, and the route to `staff-capabilities.ts`. A test fails on an
   unmapped route.
3. In the route: capability, CSRF token, rate limit, body check, limit, step-up, then the write and
   its audit record in one transaction.
4. In the panel: `useConfirmAction` with the consequence in words, the last change, and a rollback
   where one is possible.
5. Add the row to this document and the step to `docs/qa/admin/`.

## How it is tested

- Access and roles: `apps/web/app/api/admin/staff-route-guards.test.ts`,
  `apps/web/features/admin/lib/staff-capabilities.test.ts`,
  `apps/web/lib/server/staff-access.test.ts`,
  `apps/web/__tests__/security/platform-admin-routes.test.ts`.
- Limits, settings and levers: `apps/web/lib/server/staff-limits.test.ts`,
  `apps/web/lib/server/settings-registry.test.ts`,
  `apps/web/lib/feature-flags/__tests__/platform-levers.test.ts`.
- Step-up and audit: `apps/web/lib/server/__tests__/step-up-action-coverage.test.ts`,
  `apps/web/lib/server/__tests__/audit-last-change.test.ts`,
  `apps/web/__tests__/security/security-log-retention.test.ts`.
- Product improvement: `routes.test.ts` and `decisions.test.ts` in
  `apps/web/app/api/admin/improvement/__tests__`,
  `apps/web/app/admin/improvement/__tests__/improvement-page-access.test.ts`.
- Guards: `pnpm check:admin-route-guards` reads the routes under `apps/web/app/api/admin` only;
  `pnpm check:unaudited-db-writes`, `pnpm check:audit-immutability` and
  `pnpm check:security-control-reachability` read more widely, each for its own question.
- By hand: the test steps in `docs/qa/admin/`.

## Related documents

- [auth-and-authorization.md](auth-and-authorization.md): sessions, credentials and permissions.
- [provider-routing.md](provider-routing.md) and [model-registry.md](model-registry.md): what a route
  or model change acts on.
- [provider-outage.md](../runbooks/provider-outage.md) and
  [incident-response.md](../runbooks/incident-response.md): when to use a kill switch.
- [staff console decisions](../decisions/2026-12-08-staff-console-roles.md): why the roles, limits
  and proofs are what they are.
