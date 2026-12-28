import type { Metadata } from 'next';
import { ConsolePage } from '@/features/workspace-console/components/ConsolePage';
import { WorkspaceAuditSection } from '@/features/settings/sections/WorkspaceAuditSection';
import { WorkspaceSupportAccess } from '@/features/workspace-console/components/WorkspaceSupportAccess';
import { WorkspaceAuditStreaming } from '@/features/workspace-console/components/WorkspaceAuditStreaming';
import { WorkspaceApiKeys } from '@/features/workspace-console/components/WorkspaceApiKeys';

export const metadata: Metadata = {
  title: 'Audit trail',
  description:
    'Administrative and policy events for this workspace, with export and SIEM streaming.',
};

export default function WorkspaceAuditPage() {
  return (
    <ConsolePage
      help={{ docId: 'enterprise-security', label: 'How audit evidence works' }}
      title="Audit"
      description="Administrative, policy, and access events for this workspace. This record cannot be edited or deleted from the app."
    >
      <div className="flex flex-col gap-6">
        <WorkspaceAuditSection />
        <WorkspaceSupportAccess />
        <WorkspaceAuditStreaming />
        <WorkspaceApiKeys />
      </div>
    </ConsolePage>
  );
}
