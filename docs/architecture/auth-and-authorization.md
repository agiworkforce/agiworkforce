# Authentication and authorization

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-04

Who a Managed Cloud request acts for, which workspace it acts in, and what it may do there. The
database half of tenant isolation (the `app_rls` role and row policies) is in `database.md`; which
data may leave a device at all is owned by `trust-boundaries.md`; plan and entitlement semantics
are owned by `billing-and-pricing.md`.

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
   token), `assertAccountActive` (suspended, erased or reset-required accounts and a workspace in
   incident lockdown are refused), the account security gate (passkey requirements), the
   workspace MFA policy (a workspace owner can be exempt to recover policy), and the workspace IP
   allow list. An API key skips the session lifetime and account security gates and runs the
   rest.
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

- `WEB-SURFACE-ALLOWLIST-UNKNOWN-01`: a workspace client allow-list does not apply when the
  request surface resolves to `api` or unknown, which includes media, voice, embeddings and
  API-key chat.
- `WEB-IDENTITY-POLICY-NAMESPACE-01`, `WEB-WORKSPACE-CACHE-ACCOUNT-IDENTITY-01`: some MFA,
  compromise-recovery and workspace-selection consumers still mix the provider subject with the
  product account id.
- `WEB-ORG-VIEWER-ROLE-UNUSED-01`: the `viewer` role is assignable and no code path reads it.
- `WEB-SSO-SCIM-CONFIG-NO-STEP-UP-01`: SSO connection and SCIM token changes need only a session,
  no fresh factor.
- `WEB-CODE-PULL-REQUEST-ACCESS-01`: opening a pull request skips the subscription and workspace
  Code policy check the other Code actions apply.

## Not verified here

Written from source at this commit. Whether `0174_identities.sql` is applied in a given
environment is answered by `pnpm db:migrate -- status`, not by this page. No sign-in flow was run.
