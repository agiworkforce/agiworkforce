import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { FounderConsolePage } from '@/features/admin';
import {
  PLATFORM_ADMIN_ENV_VAR,
  isPlatformAdmin,
} from '@/features/admin/lib/platform-admin-access';
import { getRequestIdentity } from '@/lib/server/identity';
import { appPageMetadata } from '@/features/chat/lib/conversation-document-title';
import { resolveStaffContext } from '@/lib/server/staff-access';

export const metadata: Metadata = {
  ...appPageMetadata('Founder console'),
  description: 'Feedback, support, accounts and the levers that run the platform.',
  robots: { index: false, follow: false },
};

export default async function AdminPage() {
  const { subject: userId } = await getRequestIdentity();

  // The panels here drive platform-wide surfaces (security telemetry, account
  // ban, the trust-and-safety queue), so the console must match the API gate:
  // the org admin/owner role this segment's layout accepts is self-service and
  // only earns access to the org-scoped pages under /admin.
  if (!isPlatformAdmin(userId, process.env[PLATFORM_ADMIN_ENV_VAR])) {
    // A staff member holds a role page, never this console.
    if (userId && (await resolveStaffContext(userId, userId))) notFound();
    redirect('/');
  }

  return <FounderConsolePage />;
}
