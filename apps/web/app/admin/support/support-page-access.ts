import 'server-only';

import { notFound } from 'next/navigation';

import type { DeskViewerProps } from '@/features/support-desk/components/desk-viewer';
import { CONSOLE_ACCOUNTS_PAGE, staffAccountsPage } from '@/features/admin/lib/account-links';
import { roleHasCapability, type Capability } from '@/features/admin/lib/staff-capabilities';
import { getRequestIdentity } from '@/lib/server/identity';
import { resolveStaffContext } from '@/lib/server/staff-access';

/**
 * The desk pages admit the CEO and a staff role that holds the page's capability;
 * anyone else gets the page that does not exist. Every route the page calls checks
 * the capability again, so this gate decides only what renders.
 */
export async function requireSupportDeskPage(capability: Capability): Promise<DeskViewerProps> {
  const { subject: userId } = await getRequestIdentity();
  if (!userId) notFound();
  const context = await resolveStaffContext(userId, userId);
  if (!context) notFound();
  if (context.kind === 'staff' && !roleHasCapability(context.role, capability)) notFound();
  return context.kind === 'platform_admin'
    ? { userId, isPlatformAdmin: true, accounts: CONSOLE_ACCOUNTS_PAGE }
    : { userId, isPlatformAdmin: false, accounts: staffAccountsPage(context.role) };
}
