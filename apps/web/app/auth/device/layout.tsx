import type { ReactNode } from 'react';
import AccountPageProviders from '@/app/AccountPageProviders';
import { buildMetadata } from '@/lib/seo/metadata';

export const metadata = buildMetadata({
  title: 'Connect a device',
  description: 'Enter the code an app or a terminal shows to use your account there.',
  path: '/auth/device',
  robots: { index: false },
});

export default function DeviceApprovalLayout({ children }: { children: ReactNode }) {
  return <AccountPageProviders>{children}</AccountPageProviders>;
}
