import 'server-only';

import { notFound } from 'next/navigation';

import { isStaffRole, type StaffRole } from '@/features/admin/lib/staff-capabilities';
import { getRequestIdentity } from '@/lib/server/identity';
import { resolveStaffContext, type StaffContext } from '@/lib/server/staff-access';

/**
 * The admin layout admits anyone with a staff console role, because a layout
 * cannot see which page it wraps. These two gates are what keep a role on its
 * own page: everything else answers as a page that does not exist.
 */
async function currentStaffContext(): Promise<StaffContext> {
  const { subject: userId } = await getRequestIdentity();
  const context = await resolveStaffContext(userId, userId);
  if (!context) notFound();
  return context;
}

/** `/admin/staff`: the CEO's page for roles, limits and test accounts. */
export async function requireCeoStaffPage(): Promise<void> {
  const context = await currentStaffContext();
  if (context.kind !== 'platform_admin') notFound();
}

/**
 * `/admin/staff/<role>`: a staff member sees only their own role's page; the
 * CEO may open any of them.
 */
export async function requireRoleStaffPage(role: string): Promise<StaffRole> {
  const context = await currentStaffContext();
  if (!isStaffRole(role)) notFound();
  if (context.kind === 'staff' && context.role !== role) notFound();
  return role;
}
