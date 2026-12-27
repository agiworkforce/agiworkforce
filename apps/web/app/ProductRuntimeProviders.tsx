'use client';

import type { ReactNode } from 'react';
import { CapabilityProvider } from '@agiworkforce/unified-chat/capabilities';
import { AccountStandingGate } from '@/features/auth/AccountStandingGate';
import { SettingsModalProvider } from '@/features/settings/components/SettingsModalProvider';
import { AccountCoverScript } from '@shared/components/AccountCoverScript';
import { LogoutConfirmation } from '@shared/components/layout/LogoutConfirmation';
import { QueryProvider } from '@shared/stores/query-client';
import { useBillingStore } from '@shared/stores/web-auth-store';
import AppRuntimeMounts from './AppRuntimeMounts';

export default function ProductRuntimeProviders({ children }: { children: ReactNode }) {
  const capabilityDocument = useBillingStore((state) => state.capabilityDocument);
  return (
    <CapabilityProvider platform="web" document={capabilityDocument}>
      <QueryProvider>
        <AccountCoverScript />
        <AccountStandingGate>
          <AppRuntimeMounts />
          <SettingsModalProvider>{children}</SettingsModalProvider>
        </AccountStandingGate>
        <LogoutConfirmation />
      </QueryProvider>
    </CapabilityProvider>
  );
}
