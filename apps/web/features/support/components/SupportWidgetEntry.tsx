'use client';

import { useEffect } from 'react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { useEmbeddedPage } from '@shared/components/layout/EmbeddedPage';
import { setMessengerAvailable, useMessengerState } from '../lib/messenger-store';
import { isSupportWidgetVisible } from '../lib/route-visibility';
import { isSupportWidgetEnabled } from '../lib/widget-flag';

const SupportWidgetMount = dynamic(
  () => import('./SupportWidgetMount').then((module) => module.SupportWidgetMount),
  { ssr: false },
);

/**
 * Mounts the launcher on the support routes, and the messenger anywhere once
 * something opens it (the account menu's Get help). An embedded page has no
 * messenger of its own: the app that embeds it already does.
 */
export function SupportWidgetEntry() {
  const pathname = usePathname();
  const embedded = useEmbeddedPage();
  const { open } = useMessengerState();
  const available = isSupportWidgetEnabled() && !embedded;
  useEffect(() => {
    setMessengerAvailable(available);
  }, [available]);
  if (!available) return null;
  const launcher = isSupportWidgetVisible(pathname);
  if (!launcher && !open) return null;
  return <SupportWidgetMount launcher={launcher} />;
}
