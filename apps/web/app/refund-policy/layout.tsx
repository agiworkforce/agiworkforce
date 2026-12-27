import type { ReactNode } from 'react';
import AccountPageProviders from '@/app/AccountPageProviders';

export default function RefundPolicyLayout({ children }: { children: ReactNode }) {
  return <AccountPageProviders>{children}</AccountPageProviders>;
}
