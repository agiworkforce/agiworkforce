import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import PluginModerationPage from '@/features/admin/pages/PluginModerationPage';
import {
  PLATFORM_ADMIN_ENV_VAR,
  isPlatformAdmin,
} from '@/features/admin/lib/platform-admin-access';
import { getRequestIdentity } from '@/lib/server/identity';
import { appPageMetadata } from '@/features/chat/lib/conversation-document-title';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  ...appPageMetadata('Plugin moderation'),
  description:
    'Review community plugin submissions and registry plugins, and publish, deprecate, suspend or roll back their versions.',
};

export default async function AdminPluginsPage() {
  const { subject: userId } = await getRequestIdentity();
  if (!userId || !isPlatformAdmin(userId, process.env[PLATFORM_ADMIN_ENV_VAR])) {
    notFound();
  }
  return <PluginModerationPage />;
}
