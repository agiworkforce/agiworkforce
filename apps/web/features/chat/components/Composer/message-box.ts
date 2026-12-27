import { cn } from '@shared/lib/utils';
import { PHONE_TOUCH_HIT_AREA_CLASS } from './touchHitArea';

export const MESSAGE_BOX_CONTAINER_CLASS =
  'chat-composer-container @container/composer relative w-full pb-3 safe-area-bottom-additive sticky bottom-0 z-[var(--z-content-sticky)] bg-[var(--chat-bg)] md:static md:bg-transparent';

export const MESSAGE_BOX_CLASS =
  'chat-composer-focus @container relative z-[var(--z-control)] rounded-[var(--corner-bubble)] border border-solid border-[var(--chat-border)] bg-[var(--chat-input-bg)]';

export interface MessageBoxShape {
  /** The box of the start page, which has two rows from the first moment. */
  start: boolean;
  /** The text stands above the buttons. */
  stacked: boolean;
}

export function messageBoxBodyClass({ start, stacked }: MessageBoxShape): string {
  return cn('flex flex-col px-[5px] pb-[5px]', start ? 'pt-3' : stacked ? 'pt-2' : 'pt-[5px]');
}

export function messageBoxRowClass({ start, stacked }: MessageBoxShape): string {
  return cn(
    'chat-composer-row min-w-0 flex-row flex-wrap items-center gap-x-1',
    start ? 'gap-y-[13px]' : stacked && 'gap-y-1',
  );
}

export function messageBoxFieldClass(stacked: boolean): string {
  return cn(
    'chat-composer-field relative min-h-8 min-w-0 flex-1',
    stacked ? 'order-first basis-full px-0.5' : 'order-2 basis-0',
  );
}

export const MESSAGE_BOX_START_CLASS = 'order-1 flex shrink-0 items-center';
export const MESSAGE_BOX_END_CLASS = 'order-3 ms-auto flex shrink-0 items-center gap-1';
export const MESSAGE_BOX_SEND_CLASS =
  'chat-composer-send flex min-w-[2.125rem] shrink-0 flex-row items-center justify-end gap-1 pe-0.5';

export const MESSAGE_BOX_BUTTON_CLASS = cn(
  'relative flex h-8 min-h-0 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors not-disabled:hover:bg-muted not-disabled:hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] disabled:cursor-not-allowed disabled:opacity-50',
  PHONE_TOUCH_HIT_AREA_CLASS,
);

export const BOX_ROW_CLASS =
  'chat-composer-footer @container mt-2 flex min-w-0 px-[var(--chat-composer-row-inset)]';
export const BOX_ROW_CONTROLS_CLASS =
  'chat-composer-controls flex min-h-7 w-full min-w-0 flex-row flex-nowrap items-center gap-x-1 gap-y-1';
export const BOX_ROW_START_CLASS =
  'chat-composer-leading-end flex min-w-0 shrink flex-row items-center gap-1';
export const BOX_ROW_END_CLASS = 'ms-auto flex min-w-0 shrink-0 items-center gap-1';
export const BOX_ROW_ITEM_CLASS =
  'flex h-7 min-h-0 shrink-0 items-center gap-1.5 rounded-md px-[var(--chat-composer-control-pad-x)] text-[13px] leading-5 text-muted-foreground transition-colors not-disabled:hover:bg-muted not-disabled:hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:min-h-11';
export const BOX_ROW_GLYPH_CLASS = 'h-4 w-4 shrink-0';

export const START_PAGE_CLASS =
  'items-center overflow-y-auto overscroll-contain [scrollbar-width:thin]';
export const START_PAGE_ABOVE_BOX_CLASS =
  'flex w-full shrink-0 grow flex-col items-center justify-center py-6 md:grow-0 md:basis-[calc(42%-1.5rem)] md:justify-end';
