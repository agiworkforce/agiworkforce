import type { Metadata } from 'next';
import { requireOrgAdminPage } from '../org-admin-page-access';
import WorkspaceDeletionPage from '@/features/admin/pages/WorkspaceDeletionPage';
import { appPageMetadata } from '@/features/chat/lib/conversation-document-title';

export const metadata: Metadata = {
  ...appPageMetadata('Delete this workspace'),
  description: 'Schedule a workspace for deletion, and cancel it while the grace period runs.',
};

export default async function AdminWorkspaceDeletionPage() {
  await requireOrgAdminPage();
  return <WorkspaceDeletionPage />;
}
