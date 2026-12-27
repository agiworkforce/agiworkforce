'use client';

import type { ComponentProps } from 'react';
import { List } from '@agiworkforce/icons';
import { Popover, PopoverContent, PopoverTrigger, useUiTranslation } from '@agiworkforce/ui';
import { WorkSessionPanel } from '../work-session/WorkSessionPanel';
import { HeaderIconButton } from './HeaderIconButton';
import { OVERVIEW_WIDTH } from './side-panel-place';

type OverviewContentProps = Omit<ComponentProps<typeof WorkSessionPanel>, 'onOpened'>;

/**
 * The button and, where a column would leave the chat too narrow, the card
 * under it.
 */
export function OverviewButton({
  asCard,
  open,
  onOpenChange,
  news,
  ...content
}: OverviewContentProps & {
  asCard: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** A file came since the person last looked. */
  news: boolean;
}) {
  const { t } = useUiTranslation('chat');
  const label = t('overview.label', 'Overview');
  const mark = news && !open ? t('overview.newFile', 'New file') : null;
  if (!asCard) {
    return (
      <HeaderIconButton
        icon={List}
        label={label}
        open={open}
        news={mark}
        onClick={() => onOpenChange(!open)}
        data-testid="overview-button"
      />
    );
  }
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <HeaderIconButton
          icon={List}
          label={label}
          open={open}
          news={mark}
          data-testid="overview-button"
        />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label={label}
        data-testid="overview-card"
        className="flex max-h-[min(70vh,var(--radix-popover-content-available-height))] w-[min(320px,calc(100vw-16px))] flex-col rounded-lg border-[var(--chat-border)] bg-[var(--chat-surface-elevated)] p-0"
      >
        <WorkSessionPanel {...content} onOpened={() => onOpenChange(false)} />
      </PopoverContent>
    </Popover>
  );
}

export function OverviewColumn(content: OverviewContentProps) {
  const { t } = useUiTranslation('chat');
  return (
    <aside
      aria-label={t('overview.label', 'Overview')}
      data-testid="overview-column"
      style={{ width: OVERVIEW_WIDTH }}
      className="absolute bottom-0 end-0 top-11 flex flex-col border-s border-[var(--chat-border)] bg-[var(--chat-bg)]"
    >
      <WorkSessionPanel {...content} />
    </aside>
  );
}
