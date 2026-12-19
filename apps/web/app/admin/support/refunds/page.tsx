import type { Metadata } from 'next';

import { appPageMetadata } from '@/features/chat/lib/conversation-document-title';
import RefundReviewDesk from '@/features/support-desk/components/RefundReviewDesk';
import { roleHasCapability } from '@/features/admin/lib/staff-capabilities';
import { getRequestIdentity } from '@/lib/server/identity';
import { resolveStaffContext } from '@/lib/server/staff-access';

import { requireSupportDeskPage } from '../support-page-access';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  ...appPageMetadata('Refund review'),
  description: 'Refund requests support cases are waiting on.',
  robots: { index: false, follow: false },
};

export default async function SupportRefundReviewPage() {
  await requireSupportDeskPage('billing.refund_read');
  const { subject: userId } = await getRequestIdentity();
  const staff = await resolveStaffContext(userId, userId);
  const canDecide =
    staff?.kind === 'platform_admin' ||
    (staff?.kind === 'staff' && roleHasCapability(staff.role, 'billing.refund'));
  return (
    <main id="main-content" className="w-full">
      <RefundReviewDesk canDecide={canDecide} />
    </main>
  );
}
