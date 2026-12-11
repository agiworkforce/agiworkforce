import type { Metadata } from 'next';

import { appPageMetadata } from '@/features/chat/lib/conversation-document-title';
import { requireRoleStaffPage } from '../staff-page-access';
import StaffRoleShell from '../StaffRoleShell';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  ...appPageMetadata('Staff console'),
  description: 'The part of the staff console your role covers.',
  robots: { index: false, follow: false },
};

export default async function AdminStaffRolePage({
  params,
}: {
  params: Promise<{ role: string }>;
}) {
  const { role } = await params;
  return <StaffRoleShell role={await requireRoleStaffPage(role)} />;
}
