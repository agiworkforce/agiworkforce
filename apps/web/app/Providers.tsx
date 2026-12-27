'use client';

import { I18nextProvider } from 'react-i18next';
import i18n from './i18n';
import { WaitlistModalProvider } from '@/features/marketing/components/WaitlistModal';
import { ScriptNonceProvider } from '@shared/components/AccountCoverScript';
import { ThemeProvider } from '@shared/components/ThemeProvider';
import { SonnerToaster } from '@agiworkforce/ui/sonner';
import { configureArtifactSandboxOrigin } from '@agiworkforce/unified-chat/artifact-sandbox';
import { getSandboxOrigin } from '@/lib/artifact-sandbox';
import { useThemeContext } from '@shared/hooks/useThemeContext';

const TOASTS_CLEAR_OF_APP_HEADER = {
  top: 'max(56px, calc(var(--agi-product-notice-bottom, 0px) + 8px))',
} as const;

function AppToaster() {
  const { actualTheme } = useThemeContext();
  return (
    <SonnerToaster
      position="top-center"
      theme={actualTheme}
      offset={TOASTS_CLEAR_OF_APP_HEADER}
      mobileOffset={TOASTS_CLEAR_OF_APP_HEADER}
      richColors
      closeButton
    />
  );
}

export default function Providers({
  children,
  nonce,
}: {
  children: React.ReactNode;
  nonce?: string;
}) {
  configureArtifactSandboxOrigin(getSandboxOrigin());
  return (
    <ThemeProvider nonce={nonce}>
      <I18nextProvider i18n={i18n}>
        <WaitlistModalProvider>
          <ScriptNonceProvider nonce={nonce}>{children}</ScriptNonceProvider>
          <AppToaster />
        </WaitlistModalProvider>
      </I18nextProvider>
    </ThemeProvider>
  );
}
