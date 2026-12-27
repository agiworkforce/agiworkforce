'use client';

import type { ReactNode } from 'react';
import { AccountCoverScript } from '@shared/components/AccountCoverScript';
import { SessionTimeoutGuard } from '@shared/components/SessionTimeoutGuard';
import { QueryProvider } from '@shared/stores/query-client';

/**
 * For a page outside the product that names the signed-in account, shows something of it or acts
 * for it: the inactivity limit holds there as well, and a log out that failed is tried again.
 */
export default function AccountPageProviders({ children }: { children: ReactNode }) {
  return (
    <QueryProvider>
      <AccountCoverScript />
      <SessionTimeoutGuard />
      {children}
    </QueryProvider>
  );
}
