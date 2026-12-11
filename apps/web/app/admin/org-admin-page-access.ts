import 'server-only';

import { notFound } from 'next/navigation';

import { hasAdminConsoleAccess } from '@/features/admin/lib/admin-console-access';
import {
  PLATFORM_ADMIN_ENV_VAR,
  isPlatformAdmin,
} from '@/features/admin/lib/platform-admin-access';
import { getIdentityUser, getRequestIdentity } from '@/lib/server/identity';

/**
 * The pages under `/admin` that belong to a customer organisation's own admin
 * (directory sync, workspace deletion). The layout also admits a staff member
 * with a console role, and a layout cannot see which page it wraps, so these
 * pages gate themselves: a platform operator or an organisation admin or owner
 * passes, and anyone else, a staff role included, gets a page that does not exist.
 */
export async function requireOrgAdminPage(): Promise<void> {
  const { subject: userId } = await getRequestIdentity();
  if (!userId) notFound();
  if (isPlatformAdmin(userId, process.env[PLATFORM_ADMIN_ENV_VAR])) return;
  const user = await getIdentityUser(userId);
  if (!hasAdminConsoleAccess(user?.publicMetadata)) notFound();
}
