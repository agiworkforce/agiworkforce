# Organization policy lockout recovery

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-26

## First, find out which lock it is

Three different refusals look like "I am locked out of my workspace". The person's
screen or the API answer says which one it is.

| What they see                                                             | Cause                                                                   | What to do                                                                                               |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Their network is not one of those the workspace allows (`ip_not_allowed`) | The workspace's own `ipAllowList`                                       | Connect from an allowed network. If the owner cannot, use the operator recovery below                    |
| They are asked to set up two-factor sign-in                               | The workspace's own `requireMfa`                                        | They enrol in Settings. This is the policy working, not a lockout                                        |
| "This workspace is locked down while an incident is investigated"         | We locked the workspace (`lockdown-tenant`), or its erasure has started | Do not touch its policy. See [administration.md](../architecture/administration.md), People and accounts |

A suspended account is something else again:
[admin-surfaces.md](admin-surfaces.md), "Suspending an account, and answering an
appeal".

## Why this exists

`requireMfa` and `ipAllowList` on an organization's admin policy are enforced
on every authenticated request from that account, in `getClerkAuthUser`
(`apps/web/lib/api-auth.ts`), including the request that would change the
policy itself. Without a safeguard, an owner who turns on `requireMfa` before
enrolling two-factor authentication, or who narrows `ipAllowList` to exclude
their own network, is locked out of their own workspace with no self-service
way back in.

## What the ip allow list trusts

`assertIpAllowList` resolves the caller's address with the same helper the
rest of the app uses for security decisions, `getClientIp`
(`apps/web/lib/security-audit.ts`): the `x-real-ip` header when present,
otherwise the last entry of `x-forwarded-for`. Both are set by the platform's
own edge, not by the client directly, but a deployment that puts an
additional untrusted proxy in front of that edge without stripping or
overwriting these headers would let that proxy's client forge either one.
There is no separate `x-vercel-forwarded-for` reader in this codebase to
reuse or drift from.

**The hop policy is configurable for rate limiting and not for security
decisions, and that divergence is deliberate only in the sense that nobody has
closed it.** `AGI_RATE_LIMIT_CLIENT_IP_SOURCE`
(`apps/web/lib/rate-limit.ts`) selects `x-real-ip`, `xff-rightmost` or
`xff-hop:<n>`, so an operator running an extra proxy can tell the limiter how
many hops to skip. `getClientIp` does not read that setting: it is fixed at
`x-real-ip` then rightmost. On a deployment with one extra proxy in front of
the edge, the limiter can be configured to see the true client while the ip
allow list and the audit trail record the address that proxy presents.

Until both read one policy, a deployment that fronts the platform edge with
its own proxy must strip `x-real-ip` and `x-forwarded-for` from inbound
requests at that proxy and set them itself. An audit record and an allow-list
decision are only as trustworthy as the nearest hop that can rewrite them.

`resolveIpAllowListPolicy`
(`apps/web/lib/services/organization-policy-gate.ts`) keeps the resolved
list in process for a short time per organization (`CACHE_TTL_MS` in
`apps/web/lib/services/organization-ip-allow-list-cache.ts`). The instance that
saves a change drops its copy at once; another instance can take that long to
start enforcing a new list, or to stop enforcing one that was cleared.

## The safeguards that exist

1. **Save-time validation.** The policy PATCH route
   (`apps/web/app/api/settings/organization/policy/route.ts`) refuses to save
   `requireMfa: true` unless the requesting owner or admin already has
   two-factor authentication enrolled, and refuses an `ipAllowList` that would
   exclude the requester's own current network address. Both refusals return a
   plain-copy validation error naming what would happen.

2. **Owner exemption from the MFA gate.** The organization-policy routes
   (`apps/web/app/api/settings/organization/policy/route.ts` and
   `.../policy/code/route.ts`) call `getClerkAuthUser` with
   `mfaGateExemptForOwner: true`. When the caller is confirmed to hold the
   `owner` role on their active organization, the MFA gate is skipped for
   those routes only. The two-factor enrollment routes
   (`apps/web/app/api/settings/2fa/*`) skip the MFA gate for every caller
   through `mfaEnrollment: true` (`apps/web/app/api/settings/2fa/lib/scope.ts`),
   so any member can enroll to meet the policy. An owner can therefore always
   reach the policy screen to turn `requireMfa` back off, and can always reach
   two-factor enrollment to satisfy the policy instead. Every other route, and
   every role other than `owner`, stays fully gated.

3. **The ip allow list has no equivalent exemption.** Unlike the MFA gate, the
   ip allow list is enforced on the policy route with no bypass. A step-up proof
   exists for other actions (`requireStepUp` in
   `apps/web/lib/server/step-up-auth.ts`), and nothing uses one to pass this
   list. Save-time validation (item 1) is the only
   safeguard against an owner locking themselves out this way. It catches the
   common case (the list excludes the ip that saved it) but not every case: an
   owner's ip can change after the save (dynamic ip, VPN, travel, office
   egress change) and reproduce the lockout with no code-level recovery path.

## Operator recovery (database-level)

Reach for these only when an account is locked out and the safeguards above
did not prevent it (for example, the ip changed after a valid save). Run
these against the primary Postgres database, scoped to the affected
organization only. A write to a customer workspace's settings is a break-glass
action: it needs an approved grant covering `workspace_settings` on that
workspace and the ticket in the grant reason, per
`docs/runbooks/break-glass-production-access.md`. A different platform
operator has to approve the grant, so with only one operator this recovery cannot
be done inside that rule. Tell the owner to reach an allowed network instead.

**To find the organization:** the affected user's active workspace is in
`public.user_settings.settings #>> '{workspace,activeOrganizationId}'`, or ask
the user which workspace they administer.

**To clear `requireMfa`:** the flag lives inside the `metadata` jsonb column
on `public.organization_admin_policies`, keyed by `organization_id`. Clear
just that key so every other saved policy field is unaffected:

```sql
update public.organization_admin_policies
   set metadata = metadata - 'requireMfa'
 where organization_id = '<organization-id>';
```

**To clear `ipAllowList`:** same table, same column, different key:

```sql
update public.organization_admin_policies
   set metadata = metadata - 'ipAllowList'
 where organization_id = '<organization-id>';
```

Both operations are additive removals of a single jsonb key. They do not
touch `default_privacy_mode`, `retention_days`, or any other column, and they
do not require reconstructing the rest of the policy row.

A direct update does not clear any instance's cached ip list, so wait for the
cache time above before you test. Then tell the affected owner to sign in again:
the next request re-evaluates the policy from the row just updated. Record the
change under the ticket, and ask the owner to check the policy screen.
