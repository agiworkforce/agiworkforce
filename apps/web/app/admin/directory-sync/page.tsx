import type { Metadata } from 'next';
import DirectorySyncAdminPage from '@/features/admin/pages/DirectorySyncAdminPage';
import { appPageMetadata } from '@/features/chat/lib/conversation-document-title';

export const metadata: Metadata = {
  ...appPageMetadata('Directory sync (SCIM)'),
  description: 'Configure SCIM 2.0 provisioning from your identity provider.',
};

export default function AdminDirectorySyncPage() {
  return <DirectorySyncAdminPage />;
}
