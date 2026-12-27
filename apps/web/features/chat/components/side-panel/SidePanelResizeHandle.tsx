'use client';

import { type KeyboardEvent, type PointerEvent } from 'react';
import { useUiTranslation } from '@agiworkforce/ui';
import { shareForWidth } from './side-panel-place';
import {
  DEFAULT_SIDE_PANEL_SHARE,
  MAX_SIDE_PANEL_SHARE,
  MIN_SIDE_PANEL_SHARE,
  useSidePanelStore,
} from './side-panel-store';

const KEY_STEP = 0.02;
const percent = (share: number) => Math.round(share * 100);

export function SidePanelResizeHandle() {
  const { t } = useUiTranslation('chat');
  const share = useSidePanelStore((state) => state.share);
  const setShare = useSidePanelStore((state) => state.setShare);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const row = event.currentTarget.parentElement?.parentElement;
    if (event.button !== 0 || !row) return;
    event.preventDefault();
    const { left, right, width } = row.getBoundingClientRect();
    const fromLeft = getComputedStyle(row).direction === 'rtl';
    const onPointerMove = (move: globalThis.PointerEvent) => {
      const wanted = fromLeft ? move.clientX - left : right - move.clientX;
      setShare(shareForWidth(wanted, width, MAX_SIDE_PANEL_SHARE));
    };
    const onPointerUp = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      document.body.style.removeProperty('user-select');
    };
    document.body.style.setProperty('user-select', 'none');
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = {
      Home: MIN_SIDE_PANEL_SHARE,
      End: MAX_SIDE_PANEL_SHARE,
      ArrowLeft: share + KEY_STEP,
      ArrowRight: share - KEY_STEP,
      Enter: DEFAULT_SIDE_PANEL_SHARE,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setShare(next);
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={t('sidePanel.resize', 'Width of the side panel')}
      aria-valuenow={percent(share)}
      aria-valuemin={percent(MIN_SIDE_PANEL_SHARE)}
      aria-valuemax={percent(MAX_SIDE_PANEL_SHARE)}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onDoubleClick={() => setShare(DEFAULT_SIDE_PANEL_SHARE)}
      onKeyDown={onKeyDown}
      className="group absolute inset-y-0 -start-1.5 z-[var(--z-control)] w-3 cursor-col-resize touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--chat-focus-ring)]"
    >
      <span className="absolute inset-y-0 start-1.5 w-px transition-colors group-hover:bg-[var(--chat-border-strong)] motion-reduce:transition-none" />
    </div>
  );
}
