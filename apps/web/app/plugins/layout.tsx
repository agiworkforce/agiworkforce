import type { ReactNode } from 'react';
import AccountPageProviders from '@/app/AccountPageProviders';

export default function PluginsLayout({ children }: { children: ReactNode }) {
  return <AccountPageProviders>{children}</AccountPageProviders>;
}
