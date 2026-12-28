'use client';

import Link from 'next/link';
import { PRODUCT_COPYRIGHT_NAME } from '@agiworkforce/types';
import { useTranslation } from '@agiworkforce/ui/i18n';

/**
 * The name in the first row of the list. It opens a new chat. A list that lies over the page passes
 * `onPress` to close itself: from a new chat the page stays the same, so nothing else would.
 */
export function SidebarWordmark({ onPress }: { onPress?: () => void }) {
  const { t } = useTranslation('chat');
  return (
    <Link
      href="/chat"
      onClick={onPress}
      aria-label={`${PRODUCT_COPYRIGHT_NAME}, ${t('sidebar.newChatAction', { defaultValue: 'New chat' })}`}
      className="-ms-1 flex h-8 items-center rounded-sm px-1 text-base font-[650] leading-5 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-focus-ring pointer-coarse:h-11"
    >
      {PRODUCT_COPYRIGHT_NAME}
    </Link>
  );
}
