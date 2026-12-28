'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { onDemand } from '@shared/components/OnDemand';
import { useEmbeddedPage } from '@shared/components/layout/EmbeddedPage';
import {
  closeSupportMessenger,
  openSupportMessenger,
  setMessengerAvailable,
  showMessengerView,
  useMessengerState,
} from '../lib/messenger-store';
import { isSupportWidgetVisible } from '../lib/route-visibility';
import { takeViewToReturnTo } from '../lib/sign-in-return';
import { isSupportWidgetEnabled } from '../lib/widget-flag';

const SupportWidgetMount = onDemand(
  () => import('./SupportWidgetMount').then((module) => module.SupportWidgetMount),
  { Failed: () => null },
);

/**
 * Mounts the launcher on the support routes, and the messenger anywhere once
 * something opens it (the account menu's Get help, or the way back from signing
 * in). An embedded page has no messenger of its own: the app that embeds it
 * already does.
 */
export function SupportWidgetEntry({ nonce = '' }: { nonce?: string }) {
  const pathname = usePathname();
  const embedded = useEmbeddedPage();
  const { open } = useMessengerState();
  const available = isSupportWidgetEnabled() && !embedded;
  useEffect(() => {
    setMessengerAvailable(available);
  }, [available]);
  useEffect(() => {
    if (!available) return;
    const view = takeViewToReturnTo();
    if (!view) return;
    showMessengerView(view);
    openSupportMessenger();
  }, [available, pathname]);
  if (!available) return null;
  const launcher = isSupportWidgetVisible(pathname);
  if (!launcher && !open) return null;
  return (
    <SupportWidgetMount
      launcher={launcher}
      nonce={nonce}
      {...(open ? { onPartFailed: closeSupportMessenger } : {})}
    />
  );
}
