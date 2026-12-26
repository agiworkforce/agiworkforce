'use client';

import { AppearancePreferences } from '@shared/components/AppearancePreferences';
import { TelemetryConsentSync } from '@shared/components/TelemetryConsentSync';
import { CloudSettingsSync } from '@/features/settings/components/CloudSettingsSync';
import { CommandPaletteProvider } from '@shared/components/CommandPalette/CommandPaletteProvider';
import { SessionTimeoutGuard } from '@shared/components/SessionTimeoutGuard';
import { ConnectorOutcomeAnnouncer } from '@/features/connectors/components/ConnectorOutcomeAnnouncer';
import { DesktopHostMount } from '@/features/desktop-host';
import { OfflineIndicator } from '@shared/components/OfflineIndicator';
import { WebPushOptIn } from '@/features/notifications';
import { PendingCheckoutConfirmation } from '@/features/billing/components/PendingCheckoutConfirmation';
import { ProductNotices } from '@shared/components/ProductNotices';
import { useAccountReadRetry } from '@shared/hooks/use-account-read-retry';

export default function AppRuntimeMounts() {
  useAccountReadRetry();
  return (
    <>
      <AppearancePreferences />
      <TelemetryConsentSync />
      <CloudSettingsSync />
      <CommandPaletteProvider />
      <SessionTimeoutGuard />
      <ConnectorOutcomeAnnouncer />
      <DesktopHostMount />
      <OfflineIndicator />
      <WebPushOptIn />
      <PendingCheckoutConfirmation />
      <ProductNotices />
    </>
  );
}
