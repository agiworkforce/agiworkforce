# Authentication and authorization

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-26

Who a Managed Cloud request acts for, which workspace it acts in, and what it may do there. The
database half of tenant isolation (the `app_rls` role and row policies) is in `database.md`; which
data may leave a device at all is owned by `trust-boundaries.md`; plan and entitlement semantics
are owned by `billing-and-pricing.md`. Which credential each public endpoint takes is in
`docs/standards/http-api-surface.md`.

## What owns what

| Concern                                         | Owner                                                                                                           |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Identity provider port (`IdentityProvider`)     | `packages/platform/identity/src/types.ts`                                                                       |
| Provider selection (`AGI_IDENTITY_PROVIDER`)    | `packages/platform/identity/src/factory.ts` (`resolveIdentityProvider`)                                         |
| The one provider adapter today (Clerk)          | `packages/platform/identity/src/adapters/clerk.ts`, `packages/platform/identity/src/adapters/clerk-sessions.ts` |
| Provider subject to product account mapping     | `packages/platform/identity/src/identities.ts`, `apps/web/lib/server/identity-account.ts`                       |
| The web app's single provider instance          | `apps/web/lib/server/identity.ts` (`getIdentityProvider`)                                                       |
| Authorized parties (accepted token origins)     | `apps/web/lib/clerk-authorized-parties.ts`                                                                      |
| Routing middleware, protected and public routes | `apps/web/proxy.ts` (exports `proxy`)                                                                           |
| Credential verification and account gates       | `apps/web/lib/api-auth.ts` (`getClerkAuthUser`, `getCookieSessionAuthUser`, `assertAccountActive`)              |
| Request to user-scoped database handle          | `apps/web/lib/server/rls-db.ts`                                                                                 |
| Active workspace selection                      | `apps/web/lib/services/active-workspace-service.ts` (`resolveActiveOrganizationId`)                             |
| Workspace permissions                           | `apps/web/lib/services/organization-permission-service.ts` (`requireOrganizationPermission`)                    |
| Platform administrators                         | `apps/web/lib/auth-guards.ts` (`requirePlatformAdmin`)                                                          |
| Company staff in the staff console              | `apps/web/lib/auth-guards.ts` (`requireStaffCapability`), roles read by `apps/web/lib/server/staff-access.ts`   |
| Callers that are not people                     | `packages/contracts/types/src/route-authentication.json` (`machine`), see "Machine and service credentials"     |
| Entitlement (plan, seat, status)                | `apps/web/lib/services/entitlement-resolution.ts` (`resolveEntitlementBundle`)                                  |
| Plan tier vocabulary and predicates             | `packages/contracts/types/src/billing-catalog.ts`                                                               |
| API key scopes                                  | `apps/web/lib/api-key-scopes.ts`, `apps/web/lib/services/api-key-service.ts`                                    |
| CSRF for cookie requests                        | `apps/web/lib/csrf.ts`                                                                                          |

Server-side verification and account management go through the port. Vendor SDK use outside the
adapter is confined to the browser sign-in wrappers (`apps/web/lib/identity/` and
`apps/web/features/auth/IdentityAuthAdapter.tsx`) and enterprise SSO connection management
(`apps/web/lib/server/sso/clerk-enterprise-connections.ts`); a second provider has to replace those
as well as add an adapter and a case in `resolveIdentityProvider`.

## Credentials the server accepts

`getClerkAuthUser` in `apps/web/lib/api-auth.ts` classifies the credential before anything else.

| Credential                                | Typical caller                                  | Verified by                                                                                                                                                                                                 |
| ----------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browser session cookie                    | Web, and Desktop showing the hosted web         | the provider's middleware in `apps/web/proxy.ts`, then `getRequestIdentity()`                                                                                                                               |
| Provider session token as `Bearer`        | Surfaces holding a provider session             | `verifySessionToken` with the authorized-party allowlist; a surface proof travels in the surface-token header                                                                                               |
| Native session token as `Bearer`          | Native apps whose tokens carry no origin        | `apps/web/lib/server/native-session-token.ts`, bound through the surface-token header                                                                                                                       |
| Developer token as `Bearer`               | Device-flow clients: the CLI, the Tauri desktop | signature and revocation check in `apps/web/lib/server/developer-token.ts`; issued by the device authorization grant (`apps/web/lib/server/device-codes.ts`, `apps/web/app/api/auth/device/token/route.ts`) |
| API key (`sk_live_` or `sk_test_` prefix) | Developer API                                   | `ApiKeyService.verifyKey`; refused unless the route names a scope the key holds                                                                                                                             |

The authorized-party check is mandatory in the port: `verifySessionToken` cannot be called without
an allowlist, and `apps/web/proxy.ts` refuses to authenticate when the allowlist cannot be
resolved, because an empty list would skip the check. A surface is proved by a second token in
the surface-token header whose subject must match the bearer's; a token that itself carries a
surface claim is refused when sent as the bearer, so a surface token cannot stand in for a general
session.

## Machine and service credentials

Some callers are programs: a scheduler, a payment provider, an identity directory, our own relay.
They never go through `getClerkAuthUser`; each has its own check. A route that only a machine calls and
that never reaches the account gate is named under `machine` in
`packages/contracts/types/src/route-authentication.json` with the reason. The same file lists the routes
that authenticate nobody (`public`) and those that open or close a session (`sessionLifecycle`).
`pnpm check:route-account-gate` fails for a user route that never reaches the account gate, for an
undeclared machine or public route, and for a listed route that no longer needs its place. The
workspace-key routes and the relay's `/api/pair/standing` are not in the list, because they do reach the
gate.

| Credential                         | Caller                                                                       | What it may do                                                | Verified by                                                                                                                                                                                                                                                  |
| ---------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `CRON_SECRET` as `Bearer`          | The scheduler, for every route under `/api/cron/`                            | Start a scheduled job                                         | `verifyCronRequest` in `apps/web/lib/server/cron-auth.ts`: constant-time comparison, and too many wrong secrets from one client are refused for a while. With no secret set, every call is refused                                                           |
| `SIGNALING_INTERNAL_SECRET`        | The web app calling the relay, and the relay calling back                    | Create or claim a pairing; ask whether a pairing may stay     | The relay in `services/signaling-server/src/index.ts` (`presentsInternalSecret`), which refuses to start in production with a weak secret (`internal-secret.ts` beside it); the web app in `isRelayCaller` (`apps/web/lib/device-steps/pairing-standing.ts`) |
| Workspace API key (`agiadm_`)      | A customer's own administration scripts                                      | The workspace routes its scopes name, for one workspace       | `verifyAdminApiKey` in `apps/web/lib/server/admin-api-keys.ts`. Each call also applies the ceiling of the service principal the key belongs to, so narrowing or disabling the principal acts on existing keys at once                                        |
| SCIM token (`scim_`)               | A customer's identity directory, on `/api/scim/v2`                           | Create, change and remove members and groups of one workspace | `authenticateScimRequest` in `apps/web/lib/server/scim/scim-auth.ts`. It also refuses a locked workspace, a disabled connection, a plan without enterprise controls, and a token whose issuer no longer administers                                          |
| Sandbox provider token             | A code sandbox, on its session's provider proxy                              | Model calls for that one code session                         | `verifyProviderProxyToken` in `apps/web/lib/e2b/provider-proxy-token.ts`: signed by us, expires. The platform's provider key never enters the sandbox                                                                                                        |
| Mobile intent token (`agi_it_`)    | One phone installation asking through the system assistant                   | One question to the owner's account                           | `resolveMobileIntentToken` in `apps/web/lib/server/mobile-intent-tokens.ts`: stored as a hash, expires, one live token for each installation, revoked with the session                                                                                       |
| Provider signature or signed token | Stripe, GitHub, Slack, Google, Apple, the video gateway, a connector trigger | Deliver an event                                              | The check for each route is listed in `background-work-and-events.md`. Where a signature covers the body, the route verifies the raw bytes before it parses or trusts anything in them                                                                       |

What these have in common, and what a new one must do:

- A missing secret refuses every call. It never opens the route.
- The credential names what it may reach: one workspace, one code session, one trigger. The route takes
  the workspace from the stored row behind the credential, never from the request body.
- The secret is compared in constant time or stored only as a hash, and it is never written to a log.
- It is not a user. Work done for a person still checks that person's account state, as the relay's
  recheck and the mobile intent route do.

Staff are people, not machines. `requireStaffCapability` first authenticates the person, refuses a
desktop developer token, reads the staff role on that request and answers 404 to anyone without the
capability, so the console's existence is not confirmed. The roles and what each may do are in
`apps/web/features/admin/lib/staff-capabilities.ts`; the staff console is described in
`administration.md`.

## Data flow: one authenticated request

1. `apps/web/proxy.ts` runs the identity middleware on protected app routes, applies the region
   block and builds the content security policy. Routes in `PUBLIC_API_ROUTE_PATTERNS` skip the
   identity middleware and must not read the caller's identity.
2. The route calls `getClerkAuthUser` (directly, or through `getUserScopedDb` in
   `apps/web/lib/server/rls-db.ts`). It verifies the credential as above and resolves the
   provider subject to the product account id through `resolveAuthenticatedAccount`. For Clerk the
   account id is the subject itself (`subjectIsStoredUserId`); any other provider must resolve
   through the `public.identities` mapping created by `apps/web/db/neon/0174_identities.sql`. An
   erased account resolves to nothing and is logged.
3. The account gates then run in this order for a session credential, cookie or bearer
   (`getCookieSessionAuthUser`, and the bearer branch of `getClerkAuthUser`): the absolute session
   lifetime (a no-op when the credential carries no provider session, as with a developer device
   token), the idle limit the person chose (`assertSessionWithinPickedIdleLimit`), `assertAccountActive` (suspended, erased or reset-required accounts and a workspace in
   incident lockdown are refused), the account security gate (passkey requirements), the
   workspace MFA policy (a workspace owner can be exempt to recover policy), and the workspace IP
   allow list. An API key skips the two session limits and the account security gate and runs the
   rest. The 18 and over gate is not in this list. A route that starts a model call calls
   `buildAdultEligibilityGateResponse` (`apps/web/lib/server/adult-eligibility-gate.ts`) itself, as
   chat does with its own form of the same check.
4. Not every lookup in these gates fails the same way:
   - Fail closed, with a retryable 503: the developer-token revocation lookup
     (`verifyBearerToken`), the account status lookup in `assertAccountLifecycleActive` (one retry,
     each try bounded by a deadline), and the workspace-scope binding for owner-exempt routes
     (`bindOrganizationScope`) and for the scoped database handle in `rls-db.ts`.
   - Fail open by design: the workspace lookup for the incident-lockdown check
     (`assertWorkspaceNotLockedDown`) treats an error or timeout as "not locked", because the
     lockdown switch may only take a workspace down deliberately
     (`apps/web/lib/feature-flags/tenant-lockdown.ts`). A lookup failure is logged as a warning.
   - Fail open when configured: with `ACCOUNT_STATUS_FAIL_OPEN` set, an account status lookup that
     fails twice admits the request and logs an error, so a suspended account can pass while the
     status store is unreachable. Unset, it fails closed as above.
5. The request surface is bound (`bindAuthenticatedSurface`), so later policy reads the client the
   credential proved, not a header the caller chose.
6. The active workspace is resolved. When the request carries the organization header, it is
   validated: the personal value selects no workspace, a malformed value is refused, and a
   workspace the caller is not an active member of is refused with 403. Only when the header is
   absent is the cached or stored selection in `user_settings` used, re-checked against
   `organization_members`.
7. The route receives a database handle bound to that account and workspace (see `database.md`).
   Workspace-scoped mutations then ask `requireOrganizationPermission`, which reads the permission
   grid (`public.organization_member_permissions`, first defined in
   `apps/web/db/neon/0200_organization_permission_grid.sql` and redefined by later migrations), never
   a role sent by the client.
8. Entitlement questions go to `resolveEntitlementBundle`: an account is entitled through its own
   subscription, through a seat in a workspace, or not at all, and a lapsed paid plan reads as Free.
   Surfaces render plan state; they never compute it (`ARCHITECTURE.md`, "Data ownership across
   surfaces").

Cookie-authenticated mutations also pass the CSRF check. Rate limits come from
`apps/web/lib/rate-limit.ts`; the chat route, for example, limits by network address before
authentication and by account after it (`chat-turn-pipeline.md`).

## Invariants and their guards

| Invariant                                                                                  | Enforced by                                                       |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| Every user-authenticating API route reaches the account and tenant gate                    | `pnpm check:route-account-gate`                                   |
| Identity routes throttle, record, use the port, and set no script-readable session cookie  | `pnpm check:auth-surface`, `pnpm check:session-cookie-attributes` |
| Every credential class has an enforced lifetime                                            | `pnpm check:session-lifetime-enforcement`                         |
| A suspended, scheduled-for-deletion or erased account loses every credential               | `pnpm check:identity-account-revocation`                          |
| The device authorization grant matches its schema                                          | `pnpm check:device-auth-grant`                                    |
| Entitlement is resolved in one place, so seat holders are not read as Free                 | `pnpm check:entitlement-entry-point`                              |
| Plan tiers are compared only through the catalog's predicates                              | `pnpm check:plan-tier-predicates`                                 |
| Workspace mutations ask the permission grid server side                                    | `pnpm check:org-permissions`                                      |
| Admin-role tests use the shared helper; newer migrations check permissions, not role names | `pnpm check:org-role-checks`                                      |
| Membership SQL names its organization                                                      | `pnpm check:membership-isolation`                                 |
| Admin routes authorize, rate limit, and audit writes                                       | `pnpm check:admin-route-guards`                                   |
| No authorization decision is taken from a client-supplied value                            | `pnpm check:client-trusted-authz`                                 |
| Local, BYOK and Managed Cloud credentials never cross                                      | `pnpm check:trust-boundaries`                                     |

## Known gaps

- `WEB-SURFACE-ALLOWLIST-UNKNOWN-01`: once a workspace sets a client allow-list, a request whose
  surface is `api` or unknown is refused (`surfaceIsPermittedByControls` in
  `apps/web/lib/services/organization-policy-evaluator.ts`), so API keys stop working there. Still
  open: a turn the server continues by itself is read as unknown and loses schedules, plugins and
  skills, and whether an administrator may allow API keys is not decided.
- `WEB-IDENTITY-POLICY-NAMESPACE-01`, `WEB-WORKSPACE-CACHE-ACCOUNT-IDENTITY-01`: some MFA,
  compromise-recovery and workspace-selection consumers still mix the provider subject with the
  product account id.
- `WEB-ORG-VIEWER-ROLE-UNUSED-01`: the `viewer` role is assignable and no code path reads it.
- `WEB-SSO-SCIM-CONFIG-NO-STEP-UP-01`: changing an SSO connection or a service principal needs only a
  session, no fresh factor. Minting a SCIM token or a workspace API key does ask for one
  (`requireStepUp`).

## Not verified here

Written from source on 2026-12-04. On 2026-12-26 the machine credentials, the staff guard and the known
gaps were read against the code; the rest was not reread. Whether `0174_identities.sql` is applied in a given
environment is answered by `pnpm db:migrate -- status`, not by this page. No sign-in flow was run and
no machine credential was sent to a running server.
