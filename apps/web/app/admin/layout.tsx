import { notFound, redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { assertAccountActive } from '@/lib/api-auth';
import { getIdentityUser, getRequestIdentity } from '@/lib/server/identity';
import { sessionExpiredRedirect } from '@/lib/server/session-expired';
import { logger } from '@/lib/logger';
import { requireAdultEligibility } from '@/lib/server/require-adult-eligibility';
import { requireCurrentTermsAcceptance } from '@/lib/server/require-current-terms';
import { resolveStaffContext } from '@/lib/server/staff-access';
import { hasAdminConsoleAccess } from '@/features/admin/lib/admin-console-access';
import {
  PLATFORM_ADMIN_ENV_VAR,
  isPlatformAdmin,
} from '@/features/admin/lib/platform-admin-access';
import { BackToChatRow } from '@shared/components/BackToChatRow';
import ProductRuntimeProviders from '../ProductRuntimeProviders';
import { refusedAccountScreen } from '@/features/auth/RefusedAccountScreen';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const { subject: userId } = await getRequestIdentity();

  if (!userId) {
    return redirect(sessionExpiredRedirect('/admin'));
  }

  const refused = await refusedAccountScreen(userId);
  if (refused) return refused;

  await requireCurrentTermsAcceptance(userId, '/admin');

  await requireAdultEligibility(userId, '/admin');

  // Three populations share this segment: a platform operator, who holds no org
  // role at all and owns the console at `/admin`; a staff member the CEO gave a
  // role, who is admitted here and then only to `/admin/staff/<their role>`; and
  // an org admin/owner, whose self-service role earns only the org-scoped pages
  // (directory sync). Anyone else gets a 404, not a redirect, so the console's
  // existence is not confirmed. A layout cannot see the path, so each page gates
  // itself on top of this admission.
  if (!isPlatformAdmin(userId, process.env[PLATFORM_ADMIN_ENV_VAR])) {
    const user = await getIdentityUser(userId);
    if (
      !hasAdminConsoleAccess(user?.publicMetadata) &&
      !(await resolveStaffContext(userId, userId))
    ) {
      notFound();
    }
  }

  let accountActive = true;
  try {
    await assertAccountActive(userId as string);
  } catch (error) {
    accountActive = false;
    logger.warn({ error, userId }, 'Admin console denied: account is not active');
  }

  if (!accountActive) {
    redirect('/');
  }

  return (
    <ProductRuntimeProviders>
      <BackToChatRow />
      {children}
    </ProductRuntimeProviders>
  );
}
