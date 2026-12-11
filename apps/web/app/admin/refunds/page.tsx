import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import RefundOperationsPage from '@/features/admin/pages/RefundOperationsPage';
import { roleHasCapability } from '@/features/admin/lib/staff-capabilities';
import { getRequestIdentity } from '@/lib/server/identity';
import { appPageMetadata } from '@/features/chat/lib/conversation-document-title';
import { resolveStaffContext } from '@/lib/server/staff-access';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  ...appPageMetadata('Refunds and disputes'),
  description: 'Refund a payment through Stripe and decide the refund requests customers filed.',
};

export default async function AdminRefundsPage() {
  const { subject: userId } = await getRequestIdentity();
  const staff = await resolveStaffContext(userId, userId);
  if (!staff || (staff.kind === 'staff' && !roleHasCapability(staff.role, 'billing.refund_read'))) {
    notFound();
  }
  return <RefundOperationsPage />;
}
