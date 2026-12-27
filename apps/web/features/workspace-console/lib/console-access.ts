import {
  expandOrganizationPermissions,
  isOrganizationAdminRole,
  type CanonicalOrganizationPermission,
  type OrganizationRole,
} from '@agiworkforce/types';

/**
 * The permissions that open each console page, matching what the page's own API asks for. This
 * only decides what is shown: every API checks the caller again.
 */
const CONSOLE_PAGE_PERMISSIONS: Readonly<
  Record<string, readonly CanonicalOrganizationPermission[]>
> = {
  '/workspace': ['admin.audit.view'],
  '/workspace/people': ['admin.members.view'],
  '/workspace/roles': ['admin.roles.view', 'admin.groups.view'],
  '/workspace/identity': ['admin.identity.view'],
  '/workspace/policy': ['admin.policy.view'],
  '/workspace/models': ['admin.policy.view'],
  '/workspace/connectors': ['admin.policy.view'],
  '/workspace/code': ['admin.policy.view'],
  '/workspace/mcp': ['admin.policy.view'],
  '/workspace/plugins': ['admin.policy.view'],
  '/workspace/sharing': ['feature.sharing.manage'],
  '/workspace/audit': ['admin.audit.view'],
  '/workspace/data': ['admin.audit.view', 'admin.policy.view', 'feature.content.govern'],
  '/workspace/usage': ['admin.billing.view'],
  '/workspace/billing': ['admin.billing.view'],
};

/** The console pages a member may use, in the order the console lists them. Empty means none. */
export function consolePagesFor(role: OrganizationRole, permissions: Iterable<string>): string[] {
  const pages = Object.keys(CONSOLE_PAGE_PERMISSIONS);
  if (isOrganizationAdminRole(role)) return pages;
  const held = expandOrganizationPermissions(permissions);
  return pages.filter((page) =>
    CONSOLE_PAGE_PERMISSIONS[page]!.some((permission) => held.has(permission)),
  );
}
