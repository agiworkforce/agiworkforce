import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { appPageMetadata } from '@/features/chat/lib/conversation-document-title';
import { WorkspacePostureOverview } from '@/features/workspace-console/components/WorkspacePostureOverview';
import { consolePagesFor } from '@/features/workspace-console/lib/console-access';
import { getRequestIdentity } from '@/lib/server/identity';
import { resolveActiveOrganizationAccess } from '@/lib/services/organization-permission-service';

// The layout's template does not reach a page in its own segment, so this title is absolute.
export const metadata: Metadata = {
  ...appPageMetadata('Workspace overview'),
  description: 'Security posture and administration for your workspace.',
};

export default async function WorkspaceOverviewPage() {
  const { subject } = await getRequestIdentity();
  // The layout reports a failed membership read; here it only means there is nowhere to send them.
  const access = subject ? await resolveActiveOrganizationAccess(subject).catch(() => null) : null;
  const pages = access ? consolePagesFor(access.role, access.permissions) : [];
  if (pages[0] && !pages.includes('/workspace')) redirect(pages[0]);

  return <WorkspacePostureOverview />;
}
