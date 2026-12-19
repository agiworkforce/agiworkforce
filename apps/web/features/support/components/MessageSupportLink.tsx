'use client';

import type { ReactNode } from 'react';
import { PageAnchor, useEmbeddedPage } from '@shared/components/layout/EmbeddedPage';
import { openSupportMessenger } from '../lib/messenger-store';
import { isSupportWidgetEnabled } from '../lib/widget-flag';
import styles from './MessageSupportLink.module.css';

/**
 * An inline "Message support" control for page copy. It opens the messenger
 * in place; until the widget's script has loaded it is a plain link to /support.
 */
export function MessageSupportLink({
  children = 'Message support',
  className,
  variant,
  omitWhenEmbedded = false,
}: {
  children?: ReactNode;
  className?: string;
  variant?: 'primary' | 'secondary';
  /** Leave the control out of the phone app's embedded help, as the page's other cards are. */
  omitWhenEmbedded?: boolean;
}) {
  // An embedded help page has no messenger of its own; the host app opens support.
  const embedded = useEmbeddedPage();
  const inPlace = !embedded && isSupportWidgetEnabled();
  if (embedded && omitWhenEmbedded) return null;
  return (
    // In the phone app's embedded help this is a plain link to the support
    // page, marked as embedded the way every other link there is.
    <PageAnchor
      href="/support"
      className={className ?? styles['link']}
      data-variant={variant}
      onClick={(event) => {
        if (!inPlace || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        openSupportMessenger({ newConversation: true });
      }}
    >
      {children}
    </PageAnchor>
  );
}
