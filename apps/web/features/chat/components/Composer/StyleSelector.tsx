'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Palette } from '@agiworkforce/icons';
import { cn } from '@shared/lib/utils';
import { DEFAULT_RESPONSE_LENGTH, useStyleStore } from '@features/chat/stores/style-store';
import { StyleMenu, useActiveStyleName } from './StyleMenu';

export function StyleSelector() {
  const length = useStyleStore((state) => state.length);
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const activeName = useActiveStyleName();
  const { t } = useTranslation('chat');
  const isActive = activeName !== null || length !== DEFAULT_RESPONSE_LENGTH;
  const activeLabel = !isActive
    ? t('composer.style', { defaultValue: 'Style' })
    : (activeName ?? t('composer.styles.default', { defaultValue: 'Default' }));
  const closeMenu = React.useCallback(() => setOpen(false), []);

  return (
    <div className="relative" ref={ref}>
      <button
        ref={triggerRef}
        onClick={() => setOpen(!open)}
        className={cn(
          'flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors sm:text-sm',
          isActive
            ? 'bg-[var(--chat-accent-primary)]/10 text-[var(--chat-accent-primary-text)] ring-1 ring-[var(--chat-accent-primary)]/30'
            : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
        )}
        aria-label="Response style"
        title={isActive ? `Response style: ${activeLabel}` : 'Response style'}
        aria-expanded={open}
      >
        <Palette className="h-4 w-4" />
        <span className="@max-md/composer:hidden">{activeLabel}</span>
      </button>
      <StyleMenu open={open} anchorRef={triggerRef} onClose={closeMenu} outsideIgnoreRef={ref} />
    </div>
  );
}
