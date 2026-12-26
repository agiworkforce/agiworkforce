import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import type { OrganizationPermission } from '@agiworkforce/types';

import { assertAccountActive } from '@/lib/api-auth';
import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';
import { requireAdultEligibility } from '@/lib/server/require-adult-eligibility';
import { requireCurrentTermsAcceptance } from '@/lib/server/require-current-terms';
import { resolveOrganizationPermissions } from '@/lib/services/organization-permission-service';
import { resolveOrgMembership, type OrgRole } from '@/lib/services/org-sharing-service';
import { WorkspaceConsoleShell } from '@/features/workspace-console/components/WorkspaceConsoleShell';
import { getRequestIdentity } from '@/lib/server/identity';
import { sessionExpiredRedirect } from '@/lib/server/session-expired';
import { APP_PAGE_TITLE_METADATA } from '@/features/chat/lib/conversation-document-title';
import ProductRuntimeProviders from '../ProductRuntimeProviders';
import { refusedAccountScreen } from '@/features/auth/RefusedAccountScreen';

export const metadata = APP_PAGE_TITLE_METADATA;

export const dynamic = 'force-dynamic';

/** Each page re-derives authorization from its own API call; the role here only shapes the frame. */
export default async function WorkspaceConsoleLayout({ children }: { children: ReactNode }) {
  const { subject: userId } = await getRequestIdentity();

  if (!userId) {
    redirect(sessionExpiredRedirect('/workspace'));
  }

  const refused = await refusedAccountScreen(userId);
  if (refused) return refused;

  await requireCurrentTermsAcceptance(userId, '/workspace');

  await requireAdultEligibility(userId, '/workspace');

  try {
    await assertAccountActive(userId);
  } catch (error) {
    logger.warn({ error, userId }, 'Workspace console denied: account is not active');
    redirect('/');
  }

  let role: OrgRole | null = null;
  let organizationId: string | null = null;
  let permissions: OrganizationPermission[] = [];
  let membershipUnavailable = false;

  try {
    const membership = await resolveOrgMembership(getNeonDb(), userId);
    role = membership?.role ?? null;
    organizationId = membership?.organizationId ?? null;
    if (membership) {
      permissions = [...(await resolveOrganizationPermissions(membership.organizationId, userId))];
    }
  } catch (error) {
    // A database fault must read as a database fault. Rendering the
    // "you have no workspace" empty state here would tell an administrator
    // their organization had vanished.
    logger.error({ error, userId }, 'Workspace console could not resolve membership');
    membershipUnavailable = true;
  }

  return (
    <ProductRuntimeProviders>
      <WorkspaceConsoleShell
        role={role}
        permissions={permissions}
        organizationId={organizationId}
        membershipUnavailable={membershipUnavailable}
      >
        {children}
      </WorkspaceConsoleShell>
    </ProductRuntimeProviders>
  );
}
