/**
 * What each staff role may do in the founder console, and which capability every
 * admin route and operator view or action needs. Design:
 * docs/specs/ceo-dashboard/staff-roles.md; decisions:
 * docs/decisions/2026-12-08-staff-console-roles.md.
 *
 * A platform admin (the CEO) holds every capability and needs no row here. A
 * route or action with no entry in ROUTE_CAPABILITIES resolves to
 * `platform_admin_only`, so a new route is closed to staff until someone maps it.
 */

import { STAFF_CONSOLE_ROLES } from '@agiworkforce/cloud-contracts/staff-console';

export const STAFF_ROLES = STAFF_CONSOLE_ROLES;

export type StaffRole = (typeof STAFF_ROLES)[number];

export function isStaffRole(value: unknown): value is StaffRole {
  return typeof value === 'string' && (STAFF_ROLES as readonly string[]).includes(value);
}

/** What an audit record and a response filter call the actor: a staff role, or the CEO. */
export const PLATFORM_ADMIN_ACTOR_ROLE = 'platform_admin';

/** The actor's name in an audit record: the staff role, or `platform_admin` for the CEO. */
export function staffActorRole(
  staff: { kind: 'platform_admin' } | { kind: 'staff'; role: StaffRole },
): string {
  return staff.kind === 'platform_admin' ? PLATFORM_ADMIN_ACTOR_ROLE : staff.role;
}

/**
 * Each capability is one entry, so metadata that does not depend on who is asking
 * (a label, an owner, a grouping) can be added to every entry here later without
 * touching the role grid or the routes.
 */
export interface CapabilityDefinition {
  /** The staff roles that hold it. A platform admin holds every capability regardless. */
  readonly roles: readonly StaffRole[];
  readonly description: string;
}

function capability(roles: readonly StaffRole[], description: string): CapabilityDefinition {
  return { roles, description };
}

/**
 * Scoped cells of the role matrix are separate capabilities, read apart from
 * write: a route requires the broadest one a role needs to reach it, and the
 * server narrows the response to the narrower capabilities the role holds.
 */
export const CAPABILITY_DEFINITIONS = {
  'overview.view': capability(
    ['support', 'finance', 'operations', 'engineering', 'analyst'],
    'Open the overview; the slices below narrow what it returns.',
  ),
  'overview.all': capability(['analyst'], 'Every aggregate statistic.'),
  'overview.support': capability(['support'], 'Support queue statistics.'),
  'overview.money': capability(['finance'], 'Revenue, plans and credit statistics.'),
  'overview.health': capability(['operations', 'engineering'], 'Service health statistics.'),
  'overview.routing': capability(['engineering'], 'Routing statistics.'),
  'account.lookup_billing': capability(
    ['support', 'finance'],
    'Look up an account: plan, billing and usage, never conversation text.',
  ),
  'account.lookup_full': capability(
    ['support'],
    'Account metadata and activity beyond billing, never conversation text.',
  ),
  'usage.reset_one': capability(['support'], "Reset one account's usage, within the daily limit."),
  'usage.reset_all': capability([], "Reset every account's usage."),
  'credits.grant': capability(
    ['support', 'finance'],
    'Grant credits, within the per-action limit.',
  ),
  'billing.refund_read': capability(['finance'], 'Read refund requests.'),
  'billing.refund': capability(['finance'], 'Decide refunds, within the per-action limit.'),
  'economics.read': capability(['finance', 'analyst'], 'Revenue, margin and route economics.'),
  'economics.provider_cost': capability(
    ['finance', 'engineering', 'analyst'],
    'Provider cost, without revenue or margin.',
  ),
  'plans.read': capability(
    ['finance'],
    'Read the Free programme, the upgrade gate and usage promotions.',
  ),
  'plans.manage': capability(
    [],
    'Change the Free programme, the upgrade gate and usage promotions.',
  ),
  'upgrade_codes.manage': capability(
    ['finance'],
    'Issue and disable per-account upgrade codes, within the daily plan-change limit.',
  ),
  'health.read': capability(['operations', 'engineering'], 'Service health and observability.'),
  'levers.manage': capability(['operations', 'engineering'], 'Kill switches and platform levers.'),
  'flags.read': capability(['engineering', 'analyst'], 'Read feature flags and experiments.'),
  'flags.manage': capability(['engineering'], 'Change feature flags, experiments and overrides.'),
  'model_routing.read': capability(['engineering'], 'Read model rollout and routing.'),
  'model_routing.propose': capability(['engineering'], 'Propose a model family slot change.'),
  'model_routing.decide': capability([], 'Promote or roll back a model family slot.'),
  'model_routing.apply': capability(
    [],
    'Change, stage, roll back or stop the route that serves a model, at runtime.',
  ),
  'test_account.manage': capability(
    ['engineering'],
    "Register, remove and read test accounts. A plan override is the CEO's alone.",
  ),
  'feedback.read': capability(['support'], 'Read user feedback.'),
  'feedback.triage': capability(['support'], 'Mark feedback read or resolved.'),
  'tickets.manage': capability(['support'], 'Read, answer and open support tickets.'),
  'improvement.read': capability(
    ['support', 'operations', 'engineering'],
    'Read product problems, their status and the engineering work on them.',
  ),
  'improvement.triage': capability(
    ['support', 'engineering'],
    'Correct how a report was sorted, group problems and add notes.',
  ),
  'improvement.engineer': capability(
    ['engineering'],
    'Start, retry and cancel engineering tasks, and read what runners did.',
  ),
  'improvement.approve': capability(
    ['engineering'],
    'Approve a low or medium risk change to start or merge.',
  ),
  'improvement.approve_high': capability(
    [],
    'Approve a high-risk change, or put a merged change live.',
  ),
  'improvement.configure': capability(
    [],
    'Switch the improvement agents on, set what each may do and spend, and resume a paused area.',
  ),
  'settings.view': capability(
    ['finance', 'operations', 'engineering'],
    'Open the settings registry; each setting names the capability that changes it and who may read it.',
  ),
  'settings.manage_platform': capability(
    [],
    'Change the platform settings that no narrower capability governs.',
  ),
  'ads.view': capability(['analyst'], 'Read the ads panel.'),
  'ads.manage': capability([], 'Change ads settings.'),
  'staff.grant_roles': capability([], 'Grant and revoke staff roles.'),
  'audit.read_full': capability([], 'Read the full audit log.'),
} as const satisfies Record<string, CapabilityDefinition>;

export type Capability = keyof typeof CAPABILITY_DEFINITIONS;

export const CAPABILITIES = Object.keys(CAPABILITY_DEFINITIONS) as Capability[];

export function isCapability(value: unknown): value is Capability {
  return typeof value === 'string' && Object.hasOwn(CAPABILITY_DEFINITIONS, value);
}

/** Role to capabilities, derived from the definitions so the two cannot disagree. */
function capabilitiesOf(role: StaffRole): readonly Capability[] {
  return CAPABILITIES.filter((name) =>
    (CAPABILITY_DEFINITIONS[name].roles as readonly StaffRole[]).includes(role),
  );
}

export const ROLE_CAPABILITIES: Readonly<Record<StaffRole, readonly Capability[]>> = {
  support: capabilitiesOf('support'),
  finance: capabilitiesOf('finance'),
  operations: capabilitiesOf('operations'),
  engineering: capabilitiesOf('engineering'),
  analyst: capabilitiesOf('analyst'),
};

export function roleHasCapability(role: StaffRole, name: Capability): boolean {
  return ROLE_CAPABILITIES[role].includes(name);
}

/** The CEO only: no staff role reaches it. Also what an unmapped route resolves to. */
export const PLATFORM_ADMIN_ONLY = 'platform_admin_only';

/**
 * Customer-organisation admin routes: gated by the organisation's own role, not by
 * a platform or staff role, and untouched by the staff console.
 */
export const ORG_ADMIN = 'org_admin';

export type RouteRequirement = Capability | typeof PLATFORM_ADMIN_ONLY | typeof ORG_ADMIN;

export const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

export type HttpMethod = (typeof HTTP_METHODS)[number];

export const OPERATOR_ROUTE = '/api/operator';

/** `GET /api/admin/economics`, with the route's own dynamic segments as written. */
export function adminRouteKey(method: HttpMethod, route: string): string {
  return `${method} /api/${route.replace(/^\/+/, '')}`;
}

/** `GET /api/operator?view=costs`. The default view is `overview`. */
export function operatorViewKey(view: string): string {
  return `GET ${OPERATOR_ROUTE}?view=${view}`;
}

/** `POST /api/operator#reset-usage`. */
export function operatorActionKey(action: string): string {
  return `POST ${OPERATOR_ROUTE}#${action}`;
}

export const ROUTE_CAPABILITIES: Readonly<Record<string, RouteRequirement>> = {
  // The ads panel arrived with requirePlatformAdmin; it moves to ads.view / ads.manage with a
  // step-up as its own change, and stays the CEO's until then.
  'GET /api/admin/ads': PLATFORM_ADMIN_ONLY,
  'POST /api/admin/ads': PLATFORM_ADMIN_ONLY,
  'GET /api/admin/ads/creatives': PLATFORM_ADMIN_ONLY,
  'POST /api/admin/ads/creatives': PLATFORM_ADMIN_ONLY,
  'GET /api/admin/audit-coverage': PLATFORM_ADMIN_ONLY,
  'GET /api/admin/background-jobs': PLATFORM_ADMIN_ONLY,
  'POST /api/admin/background-jobs': PLATFORM_ADMIN_ONLY,
  'GET /api/admin/billing-refunds': 'billing.refund_read',
  'POST /api/admin/billing-refunds': 'billing.refund',
  'GET /api/admin/content-reports': PLATFORM_ADMIN_ONLY,
  'POST /api/admin/content-reports': PLATFORM_ADMIN_ONLY,
  'GET /api/admin/copyright-notices': PLATFORM_ADMIN_ONLY,
  'POST /api/admin/copyright-notices': PLATFORM_ADMIN_ONLY,
  'GET /api/admin/cost-operations': 'economics.provider_cost',
  'GET /api/admin/council': 'health.read',
  'GET /api/admin/data-region': PLATFORM_ADMIN_ONLY,
  'POST /api/admin/data-region': PLATFORM_ADMIN_ONLY,
  'GET /api/admin/directory-sync': ORG_ADMIN,
  'POST /api/admin/directory-sync': ORG_ADMIN,
  'DELETE /api/admin/directory-sync': ORG_ADMIN,
  'GET /api/admin/directory-sync/groups': ORG_ADMIN,
  'PATCH /api/admin/directory-sync/groups': ORG_ADMIN,
  'GET /api/admin/directory-sync/tokens': ORG_ADMIN,
  'POST /api/admin/directory-sync/tokens': ORG_ADMIN,
  'DELETE /api/admin/directory-sync/tokens/[tokenId]': ORG_ADMIN,
  'GET /api/admin/economics': 'economics.read',
  'GET /api/admin/feature-flags': 'flags.read',
  'POST /api/admin/feature-flags': 'flags.manage',
  'GET /api/admin/feature-flags/[key]': 'flags.read',
  'PUT /api/admin/feature-flags/[key]': 'flags.manage',
  'PATCH /api/admin/feature-flags/[key]': 'flags.manage',
  'DELETE /api/admin/feature-flags/[key]': 'flags.manage',
  'PUT /api/admin/feature-flags/[key]/overrides': 'flags.manage',
  'DELETE /api/admin/feature-flags/[key]/overrides': 'flags.manage',
  'GET /api/admin/feature-flags/kill-switches': 'levers.manage',
  'POST /api/admin/feature-flags/kill-switches': 'levers.manage',
  'DELETE /api/admin/feature-flags/kill-switches': 'levers.manage',
  'GET /api/admin/feature-flags/mandatory-restrictions': PLATFORM_ADMIN_ONLY,
  'POST /api/admin/feature-flags/mandatory-restrictions': PLATFORM_ADMIN_ONLY,
  'DELETE /api/admin/feature-flags/mandatory-restrictions': PLATFORM_ADMIN_ONLY,
  'GET /api/admin/feature-flags/stale': 'flags.read',
  'POST /api/admin/feature-flags/stale': 'flags.manage',
  'GET /api/admin/free-program': 'plans.read',
  'POST /api/admin/free-program': 'plans.manage',
  'GET /api/admin/improvement': 'improvement.read',
  'GET /api/admin/improvement/agents': 'improvement.read',
  'PATCH /api/admin/improvement/agents/[key]': 'improvement.configure',
  'GET /api/admin/improvement/approvals': 'improvement.read',
  'POST /api/admin/improvement/approvals/[approvalId]': 'improvement.approve',
  'GET /api/admin/improvement/areas': 'improvement.read',
  'POST /api/admin/improvement/areas/[area]': 'improvement.configure',
  'GET /api/admin/improvement/issues': 'improvement.read',
  'GET /api/admin/improvement/issues/[issueId]': 'improvement.read',
  'PATCH /api/admin/improvement/issues/[issueId]': 'improvement.triage',
  'GET /api/admin/improvement/reports': 'feedback.read',
  'PATCH /api/admin/improvement/reports/[reportId]': 'improvement.triage',
  'GET /api/admin/improvement/tasks': 'improvement.read',
  'POST /api/admin/improvement/tasks/[taskId]': 'improvement.engineer',
  'GET /api/admin/model-rollout': 'model_routing.read',
  'GET /api/admin/observability': 'health.read',
  'GET /api/admin/observability/explain': PLATFORM_ADMIN_ONLY,
  'GET /api/admin/overview': 'overview.view',
  'GET /api/admin/platform-levers': 'levers.manage',
  'POST /api/admin/platform-levers': 'levers.manage',
  'GET /api/admin/plugin-submissions': PLATFORM_ADMIN_ONLY,
  'GET /api/admin/plugin-submissions/[id]': PLATFORM_ADMIN_ONLY,
  'POST /api/admin/plugin-submissions/[id]': PLATFORM_ADMIN_ONLY,
  'GET /api/admin/plugins': PLATFORM_ADMIN_ONLY,
  'POST /api/admin/privacy/erasures': PLATFORM_ADMIN_ONLY,
  'GET /api/admin/privacy/requests': PLATFORM_ADMIN_ONLY,
  'GET /api/admin/product-metrics': 'overview.all',
  'GET /api/admin/product-updates': PLATFORM_ADMIN_ONLY,
  'POST /api/admin/product-updates': PLATFORM_ADMIN_ONLY,
  'GET /api/admin/releases': PLATFORM_ADMIN_ONLY,
  'GET /api/admin/route-economics': 'economics.read',
  'GET /api/admin/routing': 'model_routing.read',
  'POST /api/admin/routing': 'model_routing.apply',
  'DELETE /api/admin/routing': 'model_routing.apply',
  'POST /api/admin/routing/proposals': 'model_routing.propose',
  'GET /api/admin/routing-health': 'health.read',
  'GET /api/admin/security': PLATFORM_ADMIN_ONLY,
  'POST /api/admin/security': PLATFORM_ADMIN_ONLY,
  'GET /api/admin/service-dashboards': 'health.read',
  'GET /api/admin/service-health': 'health.read',
  'GET /api/admin/sso': ORG_ADMIN,
  'POST /api/admin/sso': ORG_ADMIN,
  'DELETE /api/admin/sso': ORG_ADMIN,
  'GET /api/admin/sso/[id]': ORG_ADMIN,
  'PATCH /api/admin/sso/[id]': ORG_ADMIN,
  'POST /api/admin/sso/verify-domain': ORG_ADMIN,
  'PUT /api/admin/sso/verify-domain': ORG_ADMIN,
  'GET /api/admin/settings': 'settings.view',
  'POST /api/admin/settings': 'settings.view',
  'GET /api/admin/staff-roles': 'staff.grant_roles',
  'POST /api/admin/staff-roles': 'staff.grant_roles',
  'DELETE /api/admin/staff-roles': 'staff.grant_roles',
  'GET /api/admin/staff-roles/limits': 'staff.grant_roles',
  'POST /api/admin/staff-roles/limits': 'staff.grant_roles',
  'GET /api/admin/support-access': PLATFORM_ADMIN_ONLY,
  'POST /api/admin/support-access': PLATFORM_ADMIN_ONLY,
  'GET /api/admin/takedown': PLATFORM_ADMIN_ONLY,
  'POST /api/admin/takedown': PLATFORM_ADMIN_ONLY,
  'GET /api/admin/test-accounts': 'test_account.manage',
  'POST /api/admin/test-accounts': 'test_account.manage',
  'PATCH /api/admin/test-accounts': PLATFORM_ADMIN_ONLY,
  'DELETE /api/admin/test-accounts': 'test_account.manage',
  'GET /api/admin/upgrade-access': 'plans.read',
  'POST /api/admin/upgrade-access': 'plans.manage',
  'GET /api/admin/upgrade-access/codes': 'upgrade_codes.manage',
  'POST /api/admin/upgrade-access/codes': 'upgrade_codes.manage',
  'DELETE /api/admin/upgrade-access/codes': 'upgrade_codes.manage',
  'GET /api/admin/usage-promotions': 'plans.read',
  'PUT /api/admin/usage-promotions': 'plans.manage',
  'POST /api/admin/usage-promotions': 'plans.manage',
  'GET /api/admin/waitlist': PLATFORM_ADMIN_ONLY,
  'GET /api/admin/waitlist/export': PLATFORM_ADMIN_ONLY,

  'GET /api/support/staff/tickets': 'tickets.manage',
  'GET /api/support/staff/tickets/[ticketId]': 'tickets.manage',
  'PATCH /api/support/staff/tickets/[ticketId]': 'tickets.manage',
  'POST /api/support/staff/tickets/[ticketId]/replies': 'tickets.manage',
  'POST /api/support/staff/tickets/[ticketId]/notes': 'tickets.manage',
  'POST /api/support/staff/tickets/[ticketId]/takeover': 'tickets.manage',
  'POST /api/support/staff/tickets/[ticketId]/return-to-assistant': 'tickets.manage',
  // Removing a second factor or replacing an account's email is the CEO's alone.
  'POST /api/support/staff/tickets/[ticketId]/recovery': PLATFORM_ADMIN_ONLY,
  'GET /api/support/staff/conversations': 'tickets.manage',
  'GET /api/support/staff/conversations/[conversationId]': 'tickets.manage',
  'POST /api/support/staff/conversations/[conversationId]/takeover': 'tickets.manage',
  'GET /api/support/staff/refund-reviews': 'billing.refund_read',
  'GET /api/support/staff/refund-reviews/[ticketId]': 'billing.refund_read',
  'POST /api/support/staff/refund-reviews/[ticketId]/decision': 'billing.refund',
  'GET /api/support/staff/metrics': 'overview.support',
  'GET /api/support/staff/review': 'tickets.manage',
  'POST /api/support/staff/review/[itemId]': 'tickets.manage',

  [operatorViewKey('overview')]: 'overview.view',
  [operatorViewKey('kpis')]: 'overview.view',
  [operatorViewKey('costs')]: 'economics.provider_cost',
  [operatorViewKey('users')]: 'account.lookup_full',
  [operatorViewKey('account')]: 'account.lookup_billing',
  [operatorViewKey('feedback')]: 'feedback.read',
  [operatorViewKey('feedback-screenshot')]: 'feedback.read',
  [operatorActionKey('preview-reset-all')]: 'usage.reset_all',
  [operatorActionKey('reset-all-usage')]: 'usage.reset_all',
  [operatorActionKey('reset-usage')]: 'usage.reset_one',
  [operatorActionKey('grant-banked-reset')]: 'usage.reset_one',
  [operatorActionKey('use-banked-reset')]: 'usage.reset_one',
  [operatorActionKey('grant-credits')]: 'credits.grant',
  [operatorActionKey('feedback-status')]: 'feedback.triage',
  [operatorActionKey('feedback-ticket')]: 'tickets.manage',
  [operatorActionKey('refresh-connector-directory')]: PLATFORM_ADMIN_ONLY,
  [operatorActionKey('refresh-plugin-directory')]: PLATFORM_ADMIN_ONLY,
};

/** What a route, view or action needs. Unmapped means the CEO only. */
export function requirementFor(key: string): RouteRequirement {
  return Object.hasOwn(ROUTE_CAPABILITIES, key)
    ? (ROUTE_CAPABILITIES[key] as RouteRequirement)
    : PLATFORM_ADMIN_ONLY;
}
