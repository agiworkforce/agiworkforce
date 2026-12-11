import type { Metadata } from 'next';

import StaffAccessPanel from '@/features/admin/components/StaffAccessPanel';
import TestAccountsPanel from '@/features/admin/components/TestAccountsPanel';

import { requireCeoStaffPage } from './staff-page-access';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Staff access',
  description: 'Staff roles, what each role may do on its own, and test accounts.',
  robots: { index: false, follow: false },
};

export default async function AdminStaffPage() {
  await requireCeoStaffPage();
  return (
    <main id="main-content" className="mx-auto flex w-full max-w-5xl flex-col gap-10 px-6 py-10">
      <StaffAccessPanel />
      <TestAccountsPanel />
    </main>
  );
}
