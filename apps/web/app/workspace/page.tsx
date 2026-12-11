import type { Metadata } from 'next';
import { appPageMetadata } from '@/features/chat/lib/conversation-document-title';
import { WorkspacePostureOverview } from '@/features/workspace-console/components/WorkspacePostureOverview';

// The layout's template does not reach a page in its own segment, so this title is absolute.
export const metadata: Metadata = {
  ...appPageMetadata('Workspace overview'),
  description: 'Security posture and administration for your workspace.',
};

export default function WorkspaceOverviewPage() {
  return <WorkspacePostureOverview />;
}
